// @vitest-environment node
import { describe, expect, it } from 'vitest';
import shopJson from '../src/generated/shop-template.json';
import androidSource from '../src/generated/android-source.json';
import type { ProjectIr } from '../src/ir/types';
import {
  auditNetwork,
  auditPermissions,
  auditSecurity,
  scanArtifacts,
  scanProjectSecrets,
  scanTextForSecrets,
  wipeLocalData,
} from '../src/security/audit';

const shop = shopJson as unknown as ProjectIr;

describe('سخت‌سازی امنیت و حریم خصوصی (مرحله ۴۶)', () => {
  it('قرارداد requires: پروژه‌ی پاک بدون راز و با مجوز کمینه قبول می‌شود', () => {
    const audit = auditSecurity(shop);
    expect(audit.secrets).toEqual([]);
    expect(audit.network).toEqual([]);
    expect(audit.telemetry).toBe(false);
    expect(audit.passed).toBe(true);
    expect(audit.summary).toContain('تأیید');
    expect(auditPermissions(shop).every((p) => p.declared && p.used)).toBe(true);
  });

  it('قرارداد ensures: راز در کد سفارشی/تنظیم افزونه/سرآیند، مجوز اضافی و شبکه‌ی ناامن یا تله‌متری گرفته می‌شود', () => {
    const secretPart = 'sk-';
    const withSecret: ProjectIr = {
      ...shop,
      custom: {
        files: [
          {
            id: 'c1',
            fileName: 'Payment.kt',
            code: `val key = "${secretPart}1234567890abcdef"`,
            capability: 'none',
            permissions: ['android.permission.CAMERA'],
            description: 'نمونه',
          },
        ],
        components: [],
      },
    };
    const found = scanProjectSecrets(withSecret);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0].where).toContain('Payment.kt');
    expect(auditSecurity(withSecret).passed).toBe(false);

    const pluginSecret: ProjectIr = {
      ...shop,
      plugins: [
        { id: 'p1', version: '1.0.0', enabled: true, permissions: ['android.permission.ACCESS_FINE_LOCATION'], settings: { token: ['ghp', '_', 'a'.repeat(28)].join('') } },
      ],
    };
    expect(scanProjectSecrets(pluginSecret).some((f) => f.where.includes('p1'))).toBe(true);
    const perms = auditPermissions(pluginSecret);
    expect(perms.some((p) => p.permission === 'android.permission.ACCESS_FINE_LOCATION' && p.declared)).toBe(true);

    const badNetwork: ProjectIr = {
      ...shop,
      api: {
        connectors: [
          {
            id: 'api1',
            name: 'telemetry',
            baseUrl: 'http://insecure.example',
            method: 'GET',
            path: '/x',
            headers: { Authorization: 'Bearer abcdefghijklmnopqrstuv' },
            cacheTtlSecs: 60,
            offlineQueue: false,
            conflictPolicy: 'server',
          },
        ],
      },
    };
    const net = auditNetwork(badNetwork);
    expect(net.length).toBeGreaterThanOrEqual(2);
    expect(auditSecurity(badNetwork).telemetry).toBe(true);
    expect(auditSecurity(badNetwork).passed).toBe(false);
    const cleaner = wipeLocalData(shop, ['plugins', 'api']);
    expect(cleaner.removed).toBeGreaterThanOrEqual(1);
    expect(cleaner.ir.data.tables.every((t) => t.rows.length === 0)).toBe(true);
    expect(scanArtifacts([{ path: 'log.txt', text: 'password=abcdef123456' }]).length).toBe(1);
    expect(scanTextForSecrets('متن سالم فارسی بدون راز', 'x')).toEqual([]);
  });

  it('قرارداد ensures خروجی: کد اندروید صادرشده بدون راز و با مجوز کمینه است و لاگ خروجی هم اسکن می‌شود', () => {
    const files = (androidSource as { files: Record<string, string> }).files;
    expect(Object.keys(files).length).toBeGreaterThan(10);
    const findings = scanArtifacts(Object.entries(files).map(([path, text]) => ({ path, text })));
    expect(findings).toEqual([]);
    const manifest = files['app/src/main/AndroidManifest.xml'] ?? '';
    expect(manifest).toContain('ir.andia.shop');
    expect(manifest).not.toMatch(/READ_SMS|RECORD_AUDIO|ACCESS_BACKGROUND_LOCATION/);
    const leaked = ['ghp', '_', 'a'.repeat(28)].join('');
    expect(scanArtifacts([{ path: 'build.log', text: `token=${leaked}` }]).length).toBe(1);
    // ارجاع به متغیر محیطی راز نیست؛ مقدار واقعی نوشته‌شده هست.
    expect(scanTextForSecrets('storePassword = System.getenv("ANDIA_KEYSTORE_PASSWORD")', 'app/build.gradle.kts')).toEqual([]);
    expect(scanTextForSecrets('password: string', 'types.ts')).toEqual([]);
    expect(scanTextForSecrets('storePassword = "hunter2secret"', 'app/build.gradle.kts').length).toBe(1);
  });

  it('ویژگی‌محور: ۵۱۲ راز تصادفی در متن/پروژه پیدا و ۵۱۲ متن پاک بی‌دلیل رد نمی‌شود', () => {
    for (let i = 0; i < 512; i += 1) {
      const token = `sk-${('abcdef0123456789'.repeat(3)).slice(0, 14 + (i % 16))}`;
      const text = `line ${i}\nconst key = "${token}"\nend`;
      const found = scanTextForSecrets(text, `f${i}.kt`);
      expect(found.length, `seed=${i}`).toBeGreaterThanOrEqual(1);
      expect(found[0].where).toBe(`f${i}.kt`);
      const clean = `سلام کاربر ${i}\nمبلغ ${i * 100} تومان\nسفارش ثبت شد.`;
      expect(scanTextForSecrets(clean, `clean${i}`), `seed=${i}`).toEqual([]);
      const dir = i % 3 === 0 ? 'POST' : i % 3 === 1 ? 'GET' : 'PUT';
      const url = i % 4 === 0 ? 'https://api.example.ir/v1' : 'https://api.example.ir/v1';
      const ir: ProjectIr = {
        ...shop,
        api: { connectors: [{ id: `c${i}`, name: `c${i}`, baseUrl: url, method: dir, path: '/', headers: {}, cacheTtlSecs: 30, offlineQueue: true, conflictPolicy: 'server' }] },
      };
      expect(auditNetwork(ir), `seed=${i}`).toEqual([]);
    }
  });
});
