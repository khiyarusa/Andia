// به‌روزرسانی امضاشده‌ی داخلی ابزار (مرحله ۵۰): امضای اجباری، نصب اتمیک و برگشت بی‌خطر
export type UpdateChannel = 'internal' | 'public';

export interface UpdateManifest {
  version: string;
  notes: string;
  artifactUrl: string;
  sha256: string;
  signature: string;
  channel: UpdateChannel;
  publicKey: string;
}

export interface UpdateState {
  phase: 'idle' | 'downloading' | 'verifying' | 'staged' | 'installed' | 'failed' | 'rolled_back';
  currentVersion: string;
  previousVersion: string | null;
  stagedVersion: string | null;
  error: string | null;
  preserved: { projects: boolean; sdkCache: boolean };
}

export interface SignatureVerifier {
  (publicKeyBase64: string, message: string, signatureBase64: string): Promise<boolean>;
}

const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)$/;
const HEX64_RE = /^[0-9a-f]{64}$/i;

function parseVersion(v: string): [number, number, number] | null {
  const m = v.match(VERSION_RE);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) throw new Error('نسخه‌ی بسته یا ابزار معتبر نیست.');
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function validateUpdateManifest(manifest: UpdateManifest, currentVersion: string, allowPublic = false): string[] {
  const issues: string[] = [];
  const version = parseVersion(manifest.version);
  if (!version) issues.push('نسخه‌ی به‌روزرسانی باید مثل 0.1.1 باشد.');
  else {
    try {
      if (compareVersions(manifest.version, currentVersion) <= 0) {
        issues.push('نسخه‌ی به‌روزرسانی باید از نسخه‌ی فعلی جدیدتر باشد.');
      }
    } catch {
      issues.push('نسخه‌ی فعلی ابزار معتبر نیست.');
    }
  }
  if (!manifest.signature || manifest.signature.trim().length < 32) {
    issues.push('بسته‌ی بدون امضای معتبر هرگز نصب نمی‌شود؛ امضای به‌روزرسانی لازم است.');
  }
  if (!HEX64_RE.test(manifest.sha256)) issues.push('هش SHA-256 بسته کامل نیست.');
  if (!/^https:\/\//.test(manifest.artifactUrl)) issues.push('نشانی بسته‌ی به‌روزرسانی باید https باشد.');
  if (!manifest.publicKey || manifest.publicKey.length < 16) issues.push('کلید عمومی تأیید امضا مشخص نیست.');
  if (manifest.channel === 'public' && !allowPublic) {
    issues.push('کانال انتشار بیرونی تا کامل شدن محصول و دستور صریح امین فعال نیست؛ فقط کانال داخلی مجاز است.');
  }
  if (manifest.channel !== 'internal' && manifest.channel !== 'public') {
    issues.push('کانال به‌روزرسانی ناشناخته است.');
  }
  const notes = manifest.notes.trim();
  if (!notes) issues.push('یادداشت نسخه خالی است.');
  else if (notes.length > 220) issues.push('یادداشت نسخه باید کوتاه و انسانی باشد.');
  return issues;
}

export function updateMessage(manifest: Pick<UpdateManifest, 'version' | 'notes'>): string {
  return `نسخه‌ی ${manifest.version}: ${manifest.notes.trim()}`;
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const bin = atob(value);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

/** تأیید واقعی Ed25519 با WebCrypto؛ اگر محیط پشتیبانی نکند بسته رد می‌شود. */
export async function verifyEd25519(publicKeyBase64: string, message: string, signatureBase64: string): Promise<boolean> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return false;
    const key = await subtle.importKey('raw', base64ToBytes(publicKeyBase64), { name: 'Ed25519' }, false, ['verify']);
    return await subtle.verify(
      { name: 'Ed25519' },
      key,
      base64ToBytes(signatureBase64),
      new TextEncoder().encode(message),
    );
  } catch {
    return false;
  }
}

export function updateSigningPayload(manifest: Pick<UpdateManifest, 'version' | 'sha256' | 'artifactUrl'>): string {
  return `${manifest.version}\n${manifest.sha256.toLowerCase()}\n${manifest.artifactUrl}`;
}

export function initialState(currentVersion: string): UpdateState {
  return {
    phase: 'idle',
    currentVersion,
    previousVersion: null,
    stagedVersion: null,
    error: null,
    preserved: { projects: true, sdkCache: true },
  };
}

/** اعمال امن به‌روزرسانی: اول دانلود و تأیید امضا، بعد staging و نصب اتمیک. */
export async function stageAndInstallUpdate(
  state: UpdateState,
  manifest: UpdateManifest,
  verifier: SignatureVerifier = verifyEd25519,
  options: { allowPublic?: boolean; simulateInterruptAt?: 'download' | 'install' } = {},
): Promise<UpdateState> {
  const issues = validateUpdateManifest(manifest, state.currentVersion, options.allowPublic ?? false);
  if (issues.length) {
    return { ...state, phase: 'failed', error: issues[0], stagedVersion: null };
  }
  const downloading: UpdateState = { ...state, phase: 'downloading', error: null };
  if (options.simulateInterruptAt === 'download') {
    return {
      ...downloading,
      phase: 'failed',
      error: 'دریافت وسط راه قطع شد؛ نسخه‌ی قبلی سالم ماند و بعداً از همان‌جا ادامه می‌دهد.',
      stagedVersion: null,
    };
  }
  const verifying: UpdateState = { ...downloading, phase: 'verifying' };
  const ok = await verifier(manifest.publicKey, updateSigningPayload(manifest), manifest.signature);
  if (!ok) {
    return {
      ...verifying,
      phase: 'failed',
      error: 'امضای بسته‌ی به‌روزرسانی معتبر نیست؛ نصب انجام نشد و نسخه‌ی فعلی دست‌نخورده ماند.',
      stagedVersion: null,
    };
  }
  const staged: UpdateState = { ...verifying, phase: 'staged', stagedVersion: manifest.version };
  if (options.simulateInterruptAt === 'install') {
    return {
      ...staged,
      phase: 'failed',
      error: 'نصب وسط راه قطع شد؛ فایل موقت کنار گذاشته شد و نسخه‌ی قبلی سالم است.',
      stagedVersion: null,
    };
  }
  return {
    ...staged,
    phase: 'installed',
    currentVersion: manifest.version,
    previousVersion: state.currentVersion,
    stagedVersion: null,
    preserved: { projects: true, sdkCache: true },
  };
}

export function rollbackUpdate(state: UpdateState): UpdateState {
  if (state.phase !== 'installed' || !state.previousVersion) {
    return { ...state, error: 'نسخه‌ی قبلی برای برگشت ثبت نشده است.' };
  }
  return {
    ...state,
    phase: 'rolled_back',
    currentVersion: state.previousVersion,
    previousVersion: null,
    stagedVersion: null,
    error: null,
    preserved: { projects: true, sdkCache: true },
  };
}
