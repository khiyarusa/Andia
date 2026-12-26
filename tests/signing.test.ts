// @vitest-environment node
import { describe, expect, it } from 'vitest';
import shopJson from '../src/generated/shop-template.json';
import type { ProjectIr } from '../src/ir/types';
import {
  planKeystore,
  planReleaseBundle,
  redactSecrets,
  validateKeystoreRequest,
  verifyBundleEntries,
  type KeystoreRequest,
} from '../src/signing/signing';

const shop = shopJson as unknown as ProjectIr;

function req(over: Partial<KeystoreRequest> = {}): KeystoreRequest {
  return {
    alias: 'andia_release',
    storePath: '/secure/andia-release.jks',
    password: 'Strong-Release-Pass-2026',
    confirmPassword: 'Strong-Release-Pass-2026',
    dname: 'CN=Andia, O=Amin',
    validityDays: 9125,
    ...over,
  };
}

describe('امضای ریلیز، کی‌استور امن و AAB (مرحله ۴۲)', () => {
  it('قرارداد: کی‌استور معتبر برنامه‌ی keytool بدون رمز در آرگومان و هشدار بکاپ می‌دهد', () => {
    expect(validateKeystoreRequest(req()).ok).toBe(true);
    const plan = planKeystore(req());
    expect(plan.keytoolArgs).toContain('-storepass:env');
    expect(plan.keytoolArgs.join(' ')).not.toContain('Strong-Release-Pass-2026');
    expect(plan.env.ANDIA_KEYSTORE_PATH).toBe('/secure/andia-release.jks');
    expect(plan.backupWarning).toContain('پشتیبان');
    expect(plan.plainExplanation).toContain('AAB');
    expect(planReleaseBundle(shop, 'debug').gradleTask).toBe('assembleDebug');
    const release = planReleaseBundle(shop, 'release');
    expect(release.gradleTask).toBe('bundleRelease');
    expect(release.plainExplanation).toContain('مستقیم روی گوشی نصب نمی‌شود');
  });

  it('خطاها: رمز ضعیف، ناهمخوان، مسیر ناامن و قاطی‌شدن امضا رد می‌شود', () => {
    expect(validateKeystoreRequest(req({ password: 'password', confirmPassword: 'password' })).ok).toBe(false);
    expect(validateKeystoreRequest(req({ confirmPassword: 'other-long-pass-123' })).ok).toBe(false);
    expect(validateKeystoreRequest(req({ storePath: 'relative.jks' })).ok).toBe(false);
    expect(validateKeystoreRequest(req({ storePath: '/tmp/key.p12' })).ok).toBe(false);
    expect(validateKeystoreRequest(req({ alias: 'بده' })).ok).toBe(false);
    expect(validateKeystoreRequest(req({ validityDays: 2 })).ok).toBe(false);
    expect(() => planKeystore(req({ password: 'short', confirmPassword: 'short' }))).toThrow();
    expect(() =>
      planReleaseBundle({ ...shop, output: { ...shop.output, signing: 'release' } }, 'debug'),
    ).toThrow('دیباگ');
  });

  it('بررسی AAB و پاک‌سازی رمز از لاگ', () => {
    const entries = ['base/manifest/AndroidManifest.xml', 'base/dex/classes.dex', 'base/res/values/strings.xml'];
    const ok = verifyBundleEntries(entries, true);
    expect(ok.ok).toBe(true);
    expect(ok.human).toContain('آماده');
    const unsigned = verifyBundleEntries(entries, false);
    expect(unsigned.ok).toBe(false);
    expect(unsigned.missing).toContain('امضای معتبر');
    expect(verifyBundleEntries(['base/manifest/AndroidManifest.xml'], true).ok).toBe(false);
    const keyHead = ['-----BEGIN', 'PRIVATE KEY-----'].join(' ');
    const keyTail = ['-----END', 'PRIVATE KEY-----'].join(' ');
    const red = redactSecrets(`password=abc123\nstorePassword: zzz\n${keyHead}\nxx\n${keyTail}\nhello`, ['abc123']);
    expect(red).not.toContain('abc123');
    expect(red).not.toContain('zzz');
    expect(red).not.toContain('xx');
    expect(red).toContain('hello');
  });

  it('ویژگی‌محور: ۵۱۲ کی‌استور تصادفی یا رد می‌شود یا هرگز رمز را لو نمی‌دهد', () => {
    for (let i = 0; i < 512; i += 1) {
      const pw = `Pass-${i}-${'x'.repeat(i % 16)}`;
      const alias = i % 9 === 0 ? '1bad' : `alias_${i % 50}`;
      const path = i % 11 === 0 ? 'rel.jks' : `/secure/k${i % 7}.jks`;
      const days = 365 + (i % 9000);
      const candidate = req({ alias, storePath: path, password: pw, confirmPassword: i % 13 === 0 ? pw + '!' : pw, validityDays: days });
      const check = validateKeystoreRequest(candidate);
      if (!check.ok) {
        expect(() => planKeystore(candidate)).toThrow();
      } else {
        const plan = planKeystore(candidate);
        expect(plan.keytoolArgs.some((a) => a.includes(pw))).toBe(false);
        expect(redactSecrets(plan.keytoolArgs.join(' '), [pw])).not.toContain(pw);
      }
      const bundle = verifyBundleEntries(
        i % 2 === 0
          ? ['base/manifest/AndroidManifest.xml', 'base/dex/classes.dex', 'base/res/a.xml']
          : ['base/manifest/AndroidManifest.xml'],
        i % 3 !== 0,
      );
      expect(bundle.ok).toBe(i % 2 === 0 && i % 3 !== 0);
    }
  });
});
