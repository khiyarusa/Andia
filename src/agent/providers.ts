// ارائه‌دهنده‌های ایجنت و متر هزینه (مرحله ۲۸)
export type ProviderId = 'andia-main' | 'openai-compatible' | 'ollama' | 'lm-studio';

export interface ProviderDef {
  id: ProviderId;
  label: string;
  kind: 'cloud' | 'local';
  defaultBaseUrl: string;
  requiresKey: boolean;
  defaultModel: string;
  models: string[];
  note: string;
}

export const PROVIDERS: ProviderDef[] = [
  {
    id: 'andia-main',
    label: 'ارائه‌دهنده‌ی اصلی اندیا',
    kind: 'cloud',
    defaultBaseUrl: 'https://api.andia.example/v1',
    requiresKey: true,
    defaultModel: 'andia-agent-1',
    models: ['andia-agent-1', 'andia-agent-1-mini'],
    note: 'اتصال پیشنهادی با سازگاری کامل ابزارها',
    },
  {
    id: 'openai-compatible',
    label: 'سازگار با OpenAI (BYOK)',
    kind: 'cloud',
    defaultBaseUrl: 'https://api.openai.com/v1',
    requiresKey: true,
    defaultModel: 'gpt-class',
    models: ['gpt-class', 'gpt-mini'],
    note: 'هر سرویس سازگار با OpenAI؛ کلید خودت در گاوصندوق سیستم‌عامل',
  },
  {
    id: 'ollama',
    label: 'Ollama محلی',
    kind: 'local',
    defaultBaseUrl: 'http://localhost:11434/v1',
    requiresKey: false,
    defaultModel: 'qwen2.5-coder',
    models: ['qwen2.5-coder', 'llama3.1'],
    note: 'بدون اینترنت روی همین سیستم',
  },
  {
    id: 'lm-studio',
    label: 'LM Studio محلی',
    kind: 'local',
    defaultBaseUrl: 'http://localhost:1234/v1',
    requiresKey: false,
    defaultModel: 'local-model',
    models: ['local-model'],
    note: 'مدل‌های لوکال نصب‌شده در LM Studio',
  },
];

export function providerDef(id: string): ProviderDef | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

export interface Keychain {
  set(account: string, secret: string): void;
  get(account: string): string | null;
  delete(account: string): void;
}

export class MemoryKeychain implements Keychain {
  private map = new Map<string, string>();
  set(account: string, secret: string): void {
    this.map.set(account, secret);
  }
  get(account: string): string | null {
    return this.map.get(account) ?? null;
  }
  delete(account: string): void {
    this.map.delete(account);
  }
}

export interface ProviderConfig {
  provider: ProviderId;
  baseUrl: string;
  model: string;
  maxMonthlyCostToman: number;
}

export const DEFAULT_CONFIG: ProviderConfig = {
  provider: 'andia-main',
  baseUrl: 'https://api.andia.example/v1',
  model: 'andia-agent-1',
  maxMonthlyCostToman: 50_000,
};

export function maskSecret(secret: string): string {
  const clean = secret.trim();
  if (!clean) return '';
  return clean.length <= 4 ? '••••' : `••••${clean.slice(-4)}`;
}

export function normalizeBaseUrl(url: string): string {
  const clean = url.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(clean)) throw new Error('آدرس ارائه‌دهنده باید با http یا https شروع شود.');
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(clean);
  if (clean.startsWith('http://') && !local) throw new Error('ارتباط ابری باید https باشد؛ http فقط برای مدل لوکال مجاز است.');
  return clean;
}

export function validateConfig(cfg: ProviderConfig): string[] {
  const errors: string[] = [];
  const def = providerDef(cfg.provider);
  if (!def) errors.push('ارائه‌دهنده شناخته نشد.');
  try {
    normalizeBaseUrl(cfg.baseUrl);
  } catch (e) {
    errors.push((e as Error).message);
  }
  if (!cfg.model.trim()) errors.push('نام مدل خالی است.');
  if (cfg.maxMonthlyCostToman < 0) errors.push('سقف هزینه نمی‌تواند منفی باشد.');
  return errors;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ProviderRequest {
  url: string;
  headers: Record<string, string>;
  body: { model: string; messages: ChatMessage[]; stream: boolean };
}

/** ساخت درخواست بدون افشای کلید در هیچ رشته‌ی قابل لاگ. */
export function buildChatRequest(cfg: ProviderConfig, messages: ChatMessage[], keychain: Keychain): ProviderRequest {
  const def = providerDef(cfg.provider);
  if (!def) throw new Error('ارائه‌دهنده شناخته نشد.');
  const base = normalizeBaseUrl(cfg.baseUrl);
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (def.requiresKey) {
    const key = keychain.get(`provider:${cfg.provider}`);
    if (!key) throw new Error('کلید این ارائه‌دهنده ذخیره نشده است.');
    headers.Authorization = `Bearer ${key}`;
  }
  return { url: `${base}/chat/completions`, headers, body: { model: cfg.model || def.defaultModel, messages, stream: false } };
}

export function redactForLog(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ••••')
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-••••')
    .replace(/ghp_[A-Za-z0-9]{8,}/g, 'ghp_••••');
}

/** تست اتصال: هیچ‌وقت کلید را برنمی‌گرداند و فقط پیام انسانی می‌دهد. */
export async function testConnection(
  cfg: ProviderConfig,
  keychain: Keychain,
  fetcher: (req: ProviderRequest) => Promise<{ ok: boolean; status: number }>,
): Promise<{ ok: boolean; message: string; provider: ProviderId }> {
  const errors = validateConfig(cfg);
  if (errors.length) return { ok: false, message: errors[0], provider: cfg.provider };
  let req: ProviderRequest;
  try {
    req = buildChatRequest(cfg, [{ role: 'user', content: 'سلام' }], keychain);
  } catch (e) {
    return { ok: false, message: (e as Error).message, provider: cfg.provider };
  }
  try {
    const res = await fetcher(req);
    if (res.ok) return { ok: true, message: `اتصال به ${providerDef(cfg.provider)?.label} برقرار است.`, provider: cfg.provider };
    if (res.status === 401 || res.status === 403) return { ok: false, message: 'کلید پذیرفته نشد؛ دوباره بررسی‌اش کن.', provider: cfg.provider };
    return { ok: false, message: `ارائه‌دهنده پاسخ ${res.status} داد؛ کمی بعد دوباره تلاش کن.`, provider: cfg.provider };
  } catch {
    const local = providerDef(cfg.provider)?.kind === 'local';
    return {
      ok: false,
      message: local ? 'مدل لوکال در دسترس نیست؛ Ollama یا LM Studio را روشن کن. ابزار دستی کار می‌کند.' : 'اتصال قطع است؛ ابزار دستی بدون ایجنت کار می‌کند.',
      provider: cfg.provider,
    };
  }
}

export interface ModelPricing {
  inputPerMillionToman: number;
  outputPerMillionToman: number;
  cacheReadPerMillionToman: number;
}

export const PRICING: Record<string, ModelPricing> = {
  'andia-agent-1': { inputPerMillionToman: 9000, outputPerMillionToman: 27000, cacheReadPerMillionToman: 1500 },
  'andia-agent-1-mini': { inputPerMillionToman: 2500, outputPerMillionToman: 8000, cacheReadPerMillionToman: 500 },
  'gpt-class': { inputPerMillionToman: 12000, outputPerMillionToman: 36000, cacheReadPerMillionToman: 3000 },
  'gpt-mini': { inputPerMillionToman: 1500, outputPerMillionToman: 6000, cacheReadPerMillionToman: 300 },
  'qwen2.5-coder': { inputPerMillionToman: 0, outputPerMillionToman: 0, cacheReadPerMillionToman: 0 },
  'llama3.1': { inputPerMillionToman: 0, outputPerMillionToman: 0, cacheReadPerMillionToman: 0 },
  'local-model': { inputPerMillionToman: 0, outputPerMillionToman: 0, cacheReadPerMillionToman: 0 },
};

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}

export function estimateCostToman(model: string, usage: Usage): number {
  const p = PRICING[model] ?? PRICING['andia-agent-1'];
  const input = (usage.inputTokens / 1_000_000) * p.inputPerMillionToman;
  const cached = (usage.cachedTokens / 1_000_000) * p.cacheReadPerMillionToman;
  const output = (usage.outputTokens / 1_000_000) * p.outputPerMillionToman;
  return Math.round((input + cached + output) * 100) / 100;
}

export function estimatePromptTokens(messages: ChatMessage[]): number {
  return messages.reduce((sum, m) => sum + Math.ceil((m.content.length + m.role.length) / 3.8), 0);
}

export class CostMeter {
  usedToman = 0;
  calls = 0;
  capToman: number;
  constructor(capToman = DEFAULT_CONFIG.maxMonthlyCostToman) {
    this.capToman = capToman;
  }
  estimate(model: string, messages: ChatMessage[], expectedOutputTokens: number): { tokensIn: number; maxToman: number; overCap: boolean; message: string } {
    const tokensIn = estimatePromptTokens(messages);
    const maxToman = estimateCostToman(model, { inputTokens: tokensIn, outputTokens: expectedOutputTokens, cachedTokens: 0 });
    const overCap = this.usedToman + maxToman > this.capToman;
    return {
      tokensIn,
      maxToman,
      overCap,
      message: overCap
        ? `این کار حدود ${Math.round(maxToman)} تومان است و از سقف ماهانه می‌گذرد.`
        : `برآورد این کار حدود ${Math.round(maxToman)} تومان است.`,
    };
  }
  record(model: string, usage: Usage): { costToman: number; totalToman: number; overCap: boolean } {
    const costToman = estimateCostToman(model, usage);
    this.usedToman = Math.round((this.usedToman + costToman) * 100) / 100;
    this.calls += 1;
    return { costToman, totalToman: this.usedToman, overCap: this.usedToman > this.capToman };
  }
  canSpend(estimatedToman: number): boolean {
    return this.usedToman + estimatedToman <= this.capToman;
  }
  remainingToman(): number {
    return Math.max(0, Math.round((this.capToman - this.usedToman) * 100) / 100);
  }
  setCap(cap: number): void {
    this.capToman = Math.max(0, cap);
  }
  reset(): void {
    this.usedToman = 0;
    this.calls = 0;
  }
}

export interface ProviderState {
  config: ProviderConfig;
  lastError: string | null;
  manualToolsAvailable: true;
}

/** قطع ارائه‌دهنده هیچ‌وقت ابزار دستی را از کار نمی‌اندازد. */
export function markProviderDown(state: ProviderState, message: string): ProviderState {
  return { ...state, lastError: message, manualToolsAvailable: true };
}

export function localWorksOffline(provider: ProviderId): boolean {
  return providerDef(provider)?.kind === 'local';
}
