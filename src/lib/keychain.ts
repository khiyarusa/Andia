// پل کی‌چین سیستم‌عامل (مرحله ۲۸): در برنامه‌ی دسکتاپ Tauri از کی‌چین سیستم‌عامل
// استفاده می‌کند و در مرورگر/تست فقط حافظه‌ی همین نشست است. هیچ کلیدی در
// localStorage، فایل پروژه، لاگ یا پیام خطا نوشته نمی‌شود.

export type KeyStorage = 'os-keychain' | 'session-memory';

export interface SaveSecretResult {
  storage: KeyStorage;
  message: string;
}

interface TauriCore {
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function tauriInvoke(cmd: string, args: Record<string, unknown>): Promise<unknown> {
  const mod = (await import('@tauri-apps/api/core')) as unknown as TauriCore;
  return mod.invoke(cmd, args);
}

function friendlyError(e: unknown): string {
  const text = e instanceof Error ? e.message : typeof e === 'string' ? e : 'کی‌چین سیستم‌عامل در دسترس نیست.';
  return text.replace(/Bearer\s+\S+/gi, 'Bearer ••••').replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-••••');
}

export async function saveSecret(account: string, secret: string): Promise<SaveSecretResult> {
  if (!isTauri()) {
    return { storage: 'session-memory', message: 'کلید فقط در حافظه‌ی امن همین نشست است؛ ابزار دسکتاپ آن را در کی‌چین سیستم‌عامل نگه می‌دارد.' };
  }
  try {
    await tauriInvoke('save_api_key', { account, secret });
    return { storage: 'os-keychain', message: 'کلید در کی‌چین سیستم‌عامل ذخیره شد.' };
  } catch (e) {
    return { storage: 'session-memory', message: friendlyError(e) };
  }
}

export async function loadSecret(account: string): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    const value = await tauriInvoke('load_api_key', { account });
    return typeof value === 'string' && value ? value : null;
  } catch {
    return null;
  }
}

export async function deleteSecret(account: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await tauriInvoke('delete_api_key', { account });
  } catch {
    // نبودن کلید در کی‌چین خطا نیست؛ حافظه‌ی نشست پاک شده است.
  }
}
