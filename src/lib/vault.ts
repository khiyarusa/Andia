export interface KeyStatus {
  provider: string;
  saved: boolean;
  masked: string | null;
}

export const PROVIDERS = [
  { id: 'openai-compatible', label: 'سازگار با OpenAI' },
  { id: 'ollama', label: 'Ollama محلی' },
  { id: 'lm-studio', label: 'LM Studio محلی' },
];

// در این مرحله کلید فقط در حافظه‌ی همین نشست می‌ماند و نه در IR، نه در لاگ و نه در
// پیام‌ها نوشته می‌شود. اتصال به کی‌چین سیستم‌عامل در گام بعدی از همین مرز استفاده می‌کند.
const keys = new Map<string, string>();

export function maskKey(key: string): string {
  const clean = key.trim();
  if (!clean) return '';
  const tail = clean.length > 4 ? clean.slice(-4) : '';
  return tail ? `••••${tail}` : '••••';
}

export function saveApiKey(provider: string, key: string): KeyStatus {
  const clean = key.trim();
  if (!clean) {
    keys.delete(provider);
    return apiKeyStatus(provider);
  }
  keys.set(provider, clean);
  return apiKeyStatus(provider);
}

export function clearApiKey(provider: string): KeyStatus {
  keys.delete(provider);
  return apiKeyStatus(provider);
}

export function apiKeyStatus(provider: string): KeyStatus {
  const key = keys.get(provider);
  return {
    provider,
    saved: Boolean(key),
    masked: key ? maskKey(key) : null,
  };
}

/** فقط لایه‌ی درخواست ارائه‌دهنده از این تابع استفاده می‌کند؛ هیچ‌جا چاپ نمی‌شود. */
export function hasApiKey(provider: string): boolean {
  return keys.has(provider);
}

export function resetVaultForTests(): void {
  keys.clear();
}
