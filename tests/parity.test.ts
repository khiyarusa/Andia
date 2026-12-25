// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import demoIr from '../src/generated/preview-demo-ir.json';
import { CommandBus } from '../src/ir/bus';
import type { Command, ProjectIr, Transaction } from '../src/ir/types';

const CLI = process.env.ANDIA_CLI_BIN;

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function runCli(args: string[]): { ok: boolean; stdout: string } {
  try {
    const stdout = execFileSync(CLI as string, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { ok: true, stdout };
  } catch (err) {
    const e = err as { stdout?: string; status?: number };
    return { ok: e.status === 0, stdout: e.stdout ?? '' };
  }
}

describe.skipIf(!CLI)('برابری Command Bus Rust و آینه‌ی TypeScript', () => {
  it('زنجیره‌ی تراکنش‌های معتبر همان IR را در هر دو پیاده‌سازی می‌دهد', () => {
    const dir = mkdtempSync(join(tmpdir(), 'andia-parity-'));
    try {
      const rustIrPath = join(dir, 'ir.json');
      const txPath = join(dir, 'tx.json');
      writeFileSync(rustIrPath, JSON.stringify(demoIr));
      const bus = new CommandBus(JSON.parse(JSON.stringify(demoIr)) as ProjectIr);

      const node = {
        id: 'cmp_banner_note',
        type: 'Text',
        name: 'یادداشت تازه',
        props: { textKey: 'home.eyebrow', fontSize: 'sm', weight: 'medium', color: 'ink' },
        children: [],
        events: {},
      };
      const commands: Command[] = [
        { type: 'textSet', key: 'home.title', value: 'چای و خوراکی خانه' },
        { type: 'componentPropSet', pageId: 'page_home', nodeId: 'hero', key: 'radius', value: 'xl' },
        { type: 'themeTokenSet', token: 'primary', value: '#0f5a48', mode: 'light' },
        { type: 'componentAdd', pageId: 'page_home', parentId: 'home_content', index: 0, node },
        { type: 'componentPropSet', pageId: 'page_home', nodeId: 'cmp_banner_note', key: 'maxLines', value: 1 },
        { type: 'componentMove', pageId: 'page_home', nodeId: 'cmp_banner_note', newParentId: 'home_content', index: 2 },
        { type: 'componentDuplicate', pageId: 'page_home', nodeId: 'btn_contact' },
        {
          type: 'behaviorSet',
          pageId: 'page_home',
          nodeId: 'btn_contact',
          event: 'tap',
          action: { type: 'navigate', pageId: 'page_products' },
        },
        { type: 'appSettingsSet', nameFa: 'فروشگاه تازه', nameEn: 'Fresh Shop', versionName: '1.1.0' },
        { type: 'themeModeSet', mode: 'dark' },
        { type: 'templateApply', template: 'shop' },
      ];
      const txs: Transaction[] = commands.map((cmd, i) => ({
        title: `تراکنش آزمایشی ${i + 1}`,
        actor: i % 2 === 0 ? 'human' : 'agent',
        commands: [cmd],
      }));

      txs.forEach((tx, i) => {
        const tsResult = bus.applyTransaction(tx, { confirmed: true });
        expect(tsResult.diff.length).toBeGreaterThan(0);
        writeFileSync(txPath, JSON.stringify(tx));
        const res = runCli(['apply', rustIrPath, txPath, '--confirmed']);
        expect(res.ok, `Rust apply failed for tx ${i + 1}: ${res.stdout}`).toBe(true);
        const parsed = JSON.parse(res.stdout) as { ir: ProjectIr };
        expect(canonical(parsed.ir), `IR divergence after tx ${i + 1}`).toBe(canonical(bus.state));
        writeFileSync(rustIrPath, JSON.stringify(parsed.ir));
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('تراکنش نامعتبر در هر دو پیاده‌سازی رد می‌شود', () => {
    const dir = mkdtempSync(join(tmpdir(), 'andia-parity-invalid-'));
    try {
      const rustIrPath = join(dir, 'ir.json');
      const txPath = join(dir, 'tx.json');
      writeFileSync(rustIrPath, JSON.stringify(demoIr));
      const tx = {
        title: 'رنگ دستی نامعتبر',
        actor: 'human',
        commands: [
          { type: 'componentPropSet', pageId: 'page_home', nodeId: 'hero', key: 'background', value: '#ff0000' },
        ],
      };
      writeFileSync(txPath, JSON.stringify(tx));
      const res = runCli(['apply', rustIrPath, txPath]);
      expect(res.ok).toBe(false);
      expect(res.stdout).toContain('color.notToken');
      const bus = new CommandBus(JSON.parse(JSON.stringify(demoIr)) as ProjectIr);
      expect(() => bus.applyTransaction(tx as Transaction)).toThrow();
      expect(canonical(bus.state)).toBe(canonical(demoIr));
      expect(readFileSync(rustIrPath, 'utf8')).toContain('home.title');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
