import { deleteSecret, loadSecret, saveSecret, type KeyStorage } from './keychain';

export interface KeyStatus {
  provider: string;
  saved: boolean;
  masked: string | null;
}

export const PROVIDERS = [
  { id: 'andia-main', label: 'ارائه‌دهنده‌ی اصلی اندیا' },
  { id: 'openai-compatible', label: 'سازگار با OpenAI' },
  { id: 'ollama', label: 'Ollama محلی' },
  { id: 'lm-studio', label: 'LM Studio محلی' },
];

// کلید فقط در کی‌چین سیستم‌عامل (در برنامه‌ی Tauri) یا حافظه‌ی همین نشست نگه داشته
// می‌شود و نه در IR، نه در لاگ، نه در localStorage و نه در پیام‌ها نوشته می‌شود.
const keys = new Map<string, string>();
const storageModes = new Map<string, KeyStorage>();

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
    storageModes.delete(provider);
    return apiKeyStatus(provider);
  }
  keys.set(provider, clean);
  storageModes.set(provider, 'session-memory');
  return apiKeyStatus(provider);
}

/** ذخیره‌ی امن: کلید در کی‌چین سیستم‌عامل (Tauri) یا حافظه‌ی همین نشست می‌ماند. */
export async function saveApiKeySecure(
  provider: string,
  key: string,
): Promise<{ status: KeyStatus; storage: KeyStorage; message: string }> {
  const clean = key.trim();
  if (!clean) {
    return { status: clearApiKey(provider), storage: 'session-memory', message: 'کلید حذف شد.' };
  }
  const status = saveApiKey(provider, clean);
  const persisted = await saveSecret(`provider:${provider}`, clean);
  storageModes.set(provider, persisted.storage);
  return { status, storage: persisted.storage, message: persisted.message };
}

export async function clearApiKeySecure(provider: string): Promise<KeyStatus> {
  await deleteSecret(`provider:${provider}`);
  return clearApiKey(provider);
}

export function clearApiKey(provider: string): KeyStatus {
  keys.delete(provider);
  storageModes.delete(provider);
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

export function keyStorageMode(provider: string): KeyStorage | null {
  return storageModes.get(provider) ?? null;
}

/** فقط لایه‌ی درخواست ارائه‌دهنده از این تابع استفاده می‌کند؛ هیچ‌جا چاپ نمی‌شود. */
export function hasApiKey(provider: string): boolean {
  return keys.has(provider);
}

/** خواندن برای ساخت هدر درخواست در همان لایه‌ی مجاز؛ هرگز در UI یا لاگ نمایش داده نمی‌شود. */
export function getApiKeyForRequest(provider: string): string | null {
  return keys.get(provider) ?? null;
}

/** بازیابی نشست از کی‌چین سیستم‌عامل در شروع برنامه (فقط در Tauri). */
export async function hydrateApiKeys(providers: string[]): Promise<void> {
  for (const provider of providers) {
    if (keys.has(provider)) continue;
    const value = await loadSecret(`provider:${provider}`);
    if (value) {
      keys.set(provider, value);
      storageModes.set(provider, 'os-keychain');
    }
  }
}

export function resetVaultForTests(): void {
  keys.clear();
  storageModes.clear();
}
