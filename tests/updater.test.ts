// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  initialState,
  rollbackUpdate,
  stageAndInstallUpdate,
  updateMessage,
  updateSigningPayload,
  validateUpdateManifest,
  verifyEd25519,
  type UpdateManifest,
} from '../src/release/updater';

function b64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function keyAndSigner() {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const publicKey = b64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  const sign = async (payload: string) => {
    const sig = await crypto.subtle.sign({ name: 'Ed25519' }, pair.privateKey, new TextEncoder().encode(payload));
    return b64(new Uint8Array(sig));
  };
  return { publicKey, sign };
}

async function signedManifest(overrides: Partial<UpdateManifest> = {}): Promise<UpdateManifest> {
  const { publicKey, sign } = await keyAndSigner();
  const base: UpdateManifest = {
    version: '0.1.1',
    notes: 'رفع چند خطای کوچک و روان‌تر شدن پیش‌نمایش.',
    artifactUrl: 'https://updates.andia.local/releases/0.1.1/Andia_0.1.1_x64-setup.exe',
    sha256: 'b'.repeat(64),
    signature: '',
    channel: 'internal',
    publicKey,
    ...overrides,
  };
  if (overrides.signature === undefined) base.signature = await sign(updateSigningPayload(base));
  return base;
}

describe('به‌روزرسانی امضاشده‌ی ابزار (مرحله ۵۰)', () => {
  it('قرارداد requires: بسته‌ی بدون امضا، امضای غلط، دست‌کاری‌شده و کانال عمومی رد می‌شود', async () => {
    const state = initialState('0.1.0');
    const unsigned = await signedManifest({ signature: '' });
    expect(validateUpdateManifest(unsigned, '0.1.0').some((x) => x.includes('امضا'))).toBe(true);
    expect((await stageAndInstallUpdate(state, unsigned)).phase).toBe('failed');

    const valid = await signedManifest();
    const installed = await stageAndInstallUpdate(state, valid);
    expect(installed.phase).toBe('installed');
    expect(installed.currentVersion).toBe('0.1.1');
    expect(installed.previousVersion).toBe('0.1.0');
    expect(installed.preserved).toEqual({ projects: true, sdkCache: true });

    const tampered = { ...valid, sha256: 'c'.repeat(64) };
    const badHash = await stageAndInstallUpdate(state, tampered);
    expect(badHash.phase).toBe('failed');
    expect(badHash.currentVersion).toBe('0.1.0');
    expect(badHash.error).toContain('امضا');

    const other = await keyAndSigner();
    const wrongKey = await signedManifest({ publicKey: other.publicKey });
    expect((await stageAndInstallUpdate(state, wrongKey)).phase).toBe('failed');

    const publicPkg = await signedManifest({ channel: 'public' });
    const blocked = await stageAndInstallUpdate(state, publicPkg);
    expect(blocked.phase).toBe('failed');
    expect(blocked.error).toContain('کانال');
    expect(validateUpdateManifest(publicPkg, '0.1.0').some((x) => x.includes('کانال'))).toBe(true);
    expect(validateUpdateManifest({ ...valid, version: '0.1.0' }, '0.1.0').some((x) => x.includes('جدیدتر'))).toBe(true);
    expect(validateUpdateManifest({ ...valid, notes: '   ' }, '0.1.0').some((x) => x.includes('یادداشت'))).toBe(true);
    expect(validateUpdateManifest({ ...valid, notes: 'x'.repeat(400) }, '0.1.0').some((x) => x.includes('کوتاه'))).toBe(true);
    expect(validateUpdateManifest({ ...valid, artifactUrl: 'http://insecure' }, '0.1.0').some((x) => x.includes('https'))).toBe(true);
    expect(await verifyEd25519(valid.publicKey, updateSigningPayload(valid), valid.signature)).toBe(true);
    expect(await verifyEd25519(valid.publicKey, updateSigningPayload(valid) + 'x', valid.signature)).toBe(false);
    expect(updateMessage(valid)).toContain('0.1.1');
    expect(compareVersions('0.2.0', '0.1.9')).toBe(1);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
  });

  it('قرارداد ensures: قطع وسط دانلود یا نصب ابزار را خراب نمی‌کند و برگشت به نسخه‌ی قبل ممکن است', async () => {
    const state = initialState('0.1.0');
    const manifest = await signedManifest();
    const cutDownload = await stageAndInstallUpdate(state, manifest, verifyEd25519, { simulateInterruptAt: 'download' });
    expect(cutDownload.phase).toBe('failed');
    expect(cutDownload.currentVersion).toBe('0.1.0');
    expect(cutDownload.stagedVersion).toBeNull();
    expect(cutDownload.preserved).toEqual({ projects: true, sdkCache: true });

    const cutInstall = await stageAndInstallUpdate(state, manifest, verifyEd25519, { simulateInterruptAt: 'install' });
    expect(cutInstall.phase).toBe('failed');
    expect(cutInstall.currentVersion).toBe('0.1.0');
    expect(cutInstall.stagedVersion).toBeNull();

    const installed = await stageAndInstallUpdate(state, manifest);
    const rolled = rollbackUpdate(installed);
    expect(rolled.phase).toBe('rolled_back');
    expect(rolled.currentVersion).toBe('0.1.0');
    expect(rolled.previousVersion).toBeNull();
    expect(rolled.preserved).toEqual({ projects: true, sdkCache: true });
    expect(rollbackUpdate(state).error).toContain('قبلی');
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب نسخه/کانال/امضا/هش/نشانی/یادداشت تصمیم درست می‌گیرد', () => {
    const shaOk = 'd'.repeat(64);
    for (let i = 0; i < 512; i += 1) {
      const valid = i % 2 === 0;
      const manifest: UpdateManifest = {
        version: valid ? `0.${1 + (i % 8)}.${i % 10 === 0 ? 1 : 2}` : `0.0.${i % 3}`,
        notes: i % 7 === 0 ? '' : `نسخه‌ی داخلی ${i} با اصلاح‌های کوچک.`,
        artifactUrl: valid ? `https://updates.andia.local/v/${i}` : `http://local/${i}`,
        sha256: valid ? shaOk : 'xyz',
        signature: valid ? 's'.repeat(40) : '',
        channel: i % 13 === 0 ? 'public' : 'internal',
        publicKey: valid ? 'andia-public-key-sample' : '',
      };
      const current = '0.1.0';
      const issues = validateUpdateManifest(manifest, current);
      const expectValid =
        valid &&
        i % 13 !== 0 &&
        i % 7 !== 0 &&
        parseInt(manifest.version.split('.')[1], 10) > 0;
      expect(issues.length === 0, `seed=${i}: ${issues.join(' | ')}`).toBe(expectValid);
    }
  });
});
