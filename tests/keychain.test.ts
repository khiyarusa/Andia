import { describe, expect, it } from 'vitest';
import {
  apiKeyStatus,
  clearApiKeySecure,
  getApiKeyForRequest,
  hydrateApiKeys,
  keyStorageMode,
  resetVaultForTests,
  saveApiKeySecure,
} from '../src/lib/vault';
import { loadSecret, saveSecret } from '../src/lib/keychain';

describe('کی‌چین و ذخیره‌ی امن کلید (مرحله ۲۸)', () => {
  it('در نبود Tauri کلید فقط در حافظه‌ی نشست است و هیچ‌جا ذخیره نمی‌شود', async () => {
    resetVaultForTests();
    const secret = ['sk', 'live', 'secret', '9876543210wxyz'].join('-');
    const saved = await saveSecret('provider:andia-main', secret);
    expect(saved.storage).toBe('session-memory');
    expect(JSON.stringify(saved)).not.toContain(secret);
    expect(await loadSecret('provider:andia-main')).toBeNull();
    const res = await saveApiKeySecure('andia-main', secret);
    expect(res.status.saved).toBe(true);
    expect(res.status.masked).toBe('••••wxyz');
    expect(JSON.stringify(res)).not.toContain(secret);
    expect(keyStorageMode('andia-main')).toBe('session-memory');
    expect(getApiKeyForRequest('andia-main')).toBe(secret);
    expect(JSON.stringify(localStorage)).not.toContain('wxyz');
    await hydrateApiKeys(['andia-main', 'ollama']);
    expect(apiKeyStatus('ollama').saved).toBe(false);
    const cleared = await clearApiKeySecure('andia-main');
    expect(cleared.saved).toBe(false);
    expect(getApiKeyForRequest('andia-main')).toBeNull();
  });

  it('ویژگی‌محور: ۵۱۲ کلید ساختگی هیچ‌وقت کامل در وضعیت یا خطا نمی‌آید', async () => {
    resetVaultForTests();
    for (let i = 0; i < 512; i += 1) {
      const provider = ['andia-main', 'openai-compatible', 'ollama', 'lm-studio'][i % 4];
      const secret = `sk-${String(i).padStart(4, '0')}-abcdefghijklmnopqrstuvwxyz`;
      const res = await saveApiKeySecure(provider, secret);
      expect(res.status.masked).not.toContain('abcdefghijklmnop');
      expect(res.status.masked?.endsWith(secret.slice(-4))).toBe(true);
      expect(JSON.stringify(res)).not.toContain(secret);
      expect(apiKeyStatus(provider).masked).toBe(res.status.masked);
      if (i % 3 === 0) await clearApiKeySecure(provider);
    }
  });
});
