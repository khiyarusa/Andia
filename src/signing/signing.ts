// امضای ریلیز، کی‌استور امن و AAB (مرحله ۴۲)
import type { ProjectIr } from '../ir/types';

export interface KeystoreRequest {
  alias: string;
  storePath: string;
  password: string;
  confirmPassword: string;
  dname: string;
  validityDays: number;
}

export interface KeystoreValidation {
  ok: boolean;
  issues: string[];
  warnings: string[];
}

export interface SigningPlan {
  keytoolArgs: string[];
  env: Record<string, string>;
  gradleTask: string;
  artifact: string;
  artifactPath: string;
  checks: string[];
  backupWarning: string;
  plainExplanation: string;
}

export interface BundleVerifyReport {
  ok: boolean;
  hasManifest: boolean;
  hasDex: boolean;
  hasResources: boolean;
  signed: boolean;
  human: string;
  missing: string[];
}

const WEAK = new Set(['password', '12345678', '123456789', 'qwerty123', 'andia123', 'admin123', 'letmein1']);

export function validateKeystoreRequest(req: KeystoreRequest): KeystoreValidation {
  const issues: string[] = [];
  const warnings: string[] = [];
  if (!/^[A-Za-z][A-Za-z0-9_-]{2,30}$/.test(req.alias)) issues.push('نام مستعار کی‌استور باید انگلیسی، ۳ تا ۳۱ نویسه و بدون فاصله باشد.');
  if (!/\.(jks|keystore)$/i.test(req.storePath)) issues.push('مسیر کی‌استور باید به .jks یا .keystore ختم شود.');
  if (!req.storePath.startsWith('/') && !/^[A-Za-z]:[\\/]/.test(req.storePath)) issues.push('برای کی‌استور مسیر کامل بده تا از پروژه و کش جدا بماند.');
  if (req.password.length < 12) issues.push('رمز کی‌استور باید دست‌کم ۱۲ نویسه باشد.');
  if (WEAK.has(req.password.toLowerCase())) issues.push('این رمز حدس‌زدنی است؛ رمز قوی‌تر انتخاب کن.');
  if (/\s/.test(req.password)) issues.push('رمز نباید فاصله داشته باشد.');
  if (req.password !== req.confirmPassword) issues.push('رمز و تکرارش یکی نیستند.');
  if (!req.dname.trim()) issues.push('نام صاحب کلید (dname) خالی است.');
  if (!Number.isInteger(req.validityDays) || req.validityDays < 365 || req.validityDays > 36500) {
    issues.push('اعتبار کلید باید بین ۱ تا ۱۰۰ سال باشد.');
  }
  if (!/(^|\/|c=)[^/]*/i.test(req.storePath) || /\/Andia\/|andia\/src|node_modules/i.test(req.storePath)) {
    warnings.push('کی‌استور را بیرون از پوشه‌ی پروژه و ریپو نگه دار و از آن نسخه‌ی پشتیبان امن بگیر.');
  }
  if (req.validityDays > 10000) warnings.push('اعتبار خیلی زیاد است؛ استاندارد فروشگاه‌ها ۲۵ سال یا بیشتر است اما بکاپ رمز حیاتی است.');
  return { ok: issues.length === 0, issues, warnings };
}

/** ساخت فرمان keytool بدون گذاشتن رمز در آرگومان یا لاگ. */
export function planKeystore(req: KeystoreRequest): SigningPlan {
  const check = validateKeystoreRequest(req);
  if (!check.ok) throw new Error(check.issues[0]);
  return {
    keytoolArgs: [
      '-genkeypair',
      '-v',
      '-keystore',
      req.storePath,
      '-alias',
      req.alias,
      '-keyalg',
      'RSA',
      '-keysize',
      '2048',
      '-validity',
      String(req.validityDays),
      '-dname',
      req.dname,
      '-storepass:env',
      'ANDIA_KEYSTORE_PASSWORD',
      '-keypass:env',
      'ANDIA_KEY_PASSWORD',
    ],
    env: { ANDIA_KEYSTORE_PATH: req.storePath, ANDIA_KEY_ALIAS: req.alias },
    gradleTask: 'bundleRelease',
    artifact: 'app-release.aab',
    artifactPath: 'app/build/outputs/bundle/release/app-release.aab',
    checks: ['jarsigner -verify -strict', 'unzip -l سرفصل‌های base/manifest و dex'],
    backupWarning: 'رمز و فایل کی‌استور را جدا و امن نگه دار و از آن نسخه‌ی پشتیبان بگیر؛ گم شدنش یعنی دیگر نمی‌توانی همین اپ را به‌روزرسانی کنی.',
    plainExplanation: 'APK مستقیم روی گوشی نصب می‌شود؛ AAB بسته‌ی تحویل به فروشگاه است و مستقیم نصب نمی‌شود.',
  };
}

export function redactSecrets(text: string, secrets: string[] = []): string {
  let out = text;
  for (const secret of secrets) {
    if (!secret) continue;
    out = out.split(secret).join('•••');
  }
  return out
    .replace(/(password|storePassword|keyPassword|رمز)\s*[:=]\s*\S+/gi, '$1=•••')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '•••');
}

export function planReleaseBundle(ir: ProjectIr, mode: 'debug' | 'release'): SigningPlan {
  if (ir.output.outputType !== 'apk' && ir.output.outputType !== 'aab') {
    throw new Error('نوع خروجی فقط APK یا AAB است.');
  }
  if (mode === 'debug' && ir.output.signing === 'release') {
    throw new Error('امضای دیباگ با تنظیمات ریلیز قاطی نشود.');
  }
  const base = planKeystore({
    alias: 'andia-release',
    storePath: '/secure/andia-release.jks',
    password: 'placeholder-not-used-1234',
    confirmPassword: 'placeholder-not-used-1234',
    dname: `CN=${ir.app.nameEn}, O=Andia`,
    validityDays: 9125,
  });
  if (mode === 'debug') {
    return {
      ...base,
      gradleTask: 'assembleDebug',
      artifact: 'app-debug.apk',
      artifactPath: 'app/build/outputs/apk/debug/app-debug.apk',
      plainExplanation: 'این خروجی دیباگ برای تست و نصب مستقیم است؛ برای فروشگاه باید AAB امضاشده‌ی ریلیز بسازی.',
    };
  }
  return {
    ...base,
    artifact: 'app-release.aab',
    artifactPath: 'app/build/outputs/bundle/release/app-release.aab',
    plainExplanation: 'AAB امضاشده با کی‌استور خودت برای فروشگاه آماده است؛ مستقیم روی گوشی نصب نمی‌شود و فروشگاه از آن APK می‌سازد.',
  };
}

export function verifyBundleEntries(entries: string[], signed: boolean): BundleVerifyReport {
  const normalized = entries.map((e) => e.replace(/^\.?\//, ''));
  const hasManifest = normalized.some((e) => e === 'base/manifest/AndroidManifest.xml');
  const hasDex = normalized.some((e) => /^base\/dex\/classes\d*\.dex$/.test(e));
  const hasResources = normalized.some((e) => e.startsWith('base/res/') || e === 'base/resources.pb');
  const missing: string[] = [];
  if (!hasManifest) missing.push('base/manifest/AndroidManifest.xml');
  if (!hasDex) missing.push('base/dex/classes.dex');
  if (!hasResources) missing.push('base/res');
  if (!signed) missing.push('امضای معتبر');
  const ok = missing.length === 0;
  return {
    ok,
    hasManifest,
    hasDex,
    hasResources,
    signed,
    missing,
    human: ok ? 'بسته‌ی AAB کامل و امضاشده است و برای فروشگاه آماده است.' : `بسته‌ی AAB ناقص است: ${missing.join('، ')}`,
  };
}
