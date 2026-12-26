// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  CostMeter,
  DEFAULT_CONFIG,
  MemoryKeychain,
  PRICING,
  PROVIDERS,
  buildChatRequest,
  estimateCostToman,
  estimatePromptTokens,
  localWorksOffline,
  markProviderDown,
  maskSecret,
  normalizeBaseUrl,
  providerDef,
  redactForLog,
  testConnection,
  validateConfig,
} from '../src/agent/providers';

describe('ارائه‌دهنده‌ها و متر هزینه (مرحله ۲۸)', () => {
  it('تنظیم ارائه‌دهنده، کلید در گاوصندوق و تست اتصال بدون چاپ کلید', async () => {
    expect(PROVIDERS.length).toBe(4);
    expect(providerDef('ollama')?.kind).toBe('local');
    expect(maskSecret('abcdef123456')).toBe('••••3456');
    expect(maskSecret('12')).toBe('••••');
    expect(normalizeBaseUrl('https://api.x.com/v1///')).toBe('https://api.x.com/v1');
    expect(() => normalizeBaseUrl('http://api.x.com')).toThrow();
    expect(normalizeBaseUrl('http://localhost:11434/v1')).toContain('localhost');
    expect(validateConfig({ ...DEFAULT_CONFIG, provider: 'nope' as any }).length).toBeGreaterThan(0);
    expect(validateConfig({ ...DEFAULT_CONFIG, baseUrl: 'ftp://x' }).length).toBeGreaterThan(0);
    expect(validateConfig({ ...DEFAULT_CONFIG, maxMonthlyCostToman: -1 }).length).toBeGreaterThan(0);

    const vault = new MemoryKeychain();
    const fakeKey = ['sk', 'abcdefghijklmnopqrstuvwxyz123456'].join('-');
    vault.set('provider:andia-main', fakeKey);
    const req = buildChatRequest(DEFAULT_CONFIG, [{ role: 'user', content: 'سلام' }], vault);
    expect(req.url).toBe('https://api.andia.example/v1/chat/completions');
    expect(req.headers.Authorization).toBe(`Bearer ${fakeKey}`);
    expect(redactForLog(req.headers)).not.toContain(fakeKey);
    expect(redactForLog(fakeKey)).not.toContain(fakeKey);

    const seen: any[] = [];
    const ok = await testConnection(DEFAULT_CONFIG, vault, async (r) => { seen.push(r); return { ok: true, status: 200 }; });
    expect(ok.ok).toBe(true);
    expect(ok.message).toContain('برقرار');
    expect(JSON.stringify(ok)).not.toContain(fakeKey);
    const wrong = await testConnection(DEFAULT_CONFIG, vault, async () => ({ ok: false, status: 401 }));
    expect(wrong.ok).toBe(false);
    const offline = await testConnection({ ...DEFAULT_CONFIG, provider: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5-coder' }, vault, async () => { throw new Error('down'); });
    expect(offline.ok).toBe(false);
    expect(offline.message).toContain('ابزار دستی');
    // مدل لوکال به کلید نیاز ندارد
    expect(buildChatRequest({ ...DEFAULT_CONFIG, provider: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5-coder' }, [], new MemoryKeychain()).headers.Authorization).toBeUndefined();
    expect(() => buildChatRequest(DEFAULT_CONFIG, [], new MemoryKeychain())).toThrow();
    expect(localWorksOffline('ollama')).toBe(true);
    expect(localWorksOffline('andia-main')).toBe(false);
    const down = markProviderDown({ config: DEFAULT_CONFIG, lastError: null, manualToolsAvailable: true }, 'قطع');
    expect(down.manualToolsAvailable).toBe(true);
  });

  it('متر هزینه: برآورد قبل از کار، سقف مصرف و قطع بدون از کار افتادن ابزار دستی', () => {
    expect(PRICING['andia-agent-1'].inputPerMillionToman).toBeGreaterThan(0);
    expect(estimateCostToman('qwen2.5-coder', { inputTokens: 500000, outputTokens: 500000, cachedTokens: 0 })).toBe(0);
    const meter = new CostMeter(1000);
    const msg = [{ role: 'user' as const, content: 'یک فروشگاه کوچک بساز با صفحه‌های خانه و کالا و سبد' }];
    expect(estimatePromptTokens(msg)).toBeGreaterThan(10);
    const est = meter.estimate('andia-agent-1', msg, 200000);
    expect(est.tokensIn).toBeGreaterThan(0);
    expect(est.overCap).toBe(true);
    expect(est.message).toContain('سقف');
    expect(meter.canSpend(est.maxToman)).toBe(false);
    const rec = meter.record('andia-agent-1-mini', { inputTokens: 100000, outputTokens: 50000, cachedTokens: 0 });
    expect(rec.costToman).toBeGreaterThan(0);
    expect(meter.calls).toBe(1);
    expect(meter.remainingToman()).toBeLessThanOrEqual(1000);
    meter.setCap(999999);
    expect(meter.remainingToman()).toBeGreaterThan(900000);
    meter.reset();
    expect(meter.usedToman).toBe(0);
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب مدل/توکن/سقف', () => {
    const models = ['andia-agent-1', 'andia-agent-1-mini', 'gpt-class', 'gpt-mini', 'qwen2.5-coder', 'llama3.1', 'local-model'];
    for (let i = 0; i < 512; i += 1) {
      const model = models[i % models.length];
      const usage = { inputTokens: (i * 137) % 500000, outputTokens: (i * 211) % 200000, cachedTokens: (i * 17) % 50000 };
      const cost = estimateCostToman(model, usage);
      expect(cost).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(cost)).toBe(true);
      const meter = new CostMeter((i % 10) * 5000);
      const est = meter.estimate(model, [{ role: 'user', content: `پیام ${i}` }], i % 30000);
      expect(est.tokensIn).toBeGreaterThan(0);
      expect(est.overCap).toBe(est.maxToman > meter.capToman);
      const res = meter.record(model, usage);
      expect(res.totalToman).toBeGreaterThanOrEqual(res.costToman);
      expect(meter.remainingToman()).toBeGreaterThanOrEqual(0);
    }
  });
});
