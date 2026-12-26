// سخت‌سازی امنیت و حریم خصوصی (مرحله ۴۶): جست‌وجوی راز، ممیزی مجوز و شبکه، پاک‌سازی داده
import type { Json, ProjectIr } from '../ir/types';
import { walkNodes } from '../templates/helpers';

export interface SecretFinding {
  where: string;
  kind: string;
  line: number;
  message: string;
}

export interface PermissionFinding {
  permission: string;
  source: string;
  declared: boolean;
  used: boolean;
  message: string;
}

export interface NetworkFinding {
  connectorId: string;
  url: string;
  problem: string;
  severity: 'critical' | 'warning';
}

export interface SecurityAudit {
  secrets: SecretFinding[];
  permissions: PermissionFinding[];
  network: NetworkFinding[];
  telemetry: boolean;
  passed: boolean;
  summary: string;
}

const SECRET_PATTERNS: { kind: string; regex: RegExp; label: string }[] = [
  { kind: 'openai', regex: /sk-[A-Za-z0-9_-]{12,}/, label: 'کلید شبیه OpenAI' },
  { kind: 'github', regex: /ghp_[A-Za-z0-9]{20,}/, label: 'توکن GitHub' },
  { kind: 'aws', regex: /AKIA[0-9A-Z]{16}/, label: 'کلید AWS' },
  { kind: 'private-key', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, label: 'کلید خصوصی' },
  {
    kind: 'password',
    regex: /(?:password|storepass|keypass|رمز)\s*[:=]\s*["']?(?!(?:System\.getenv|process\.env|os\.environ|env\(|getenv\(|string|number|boolean)\b)[^\s"',;]{6,}/i,
    label: 'رمز نوشته‌شده',
  },
  { kind: 'bearer', regex: /Bearer\s+[A-Za-z0-9._-]{16,}/, label: 'توکن Bearer' },
  { kind: 'google', regex: /AIza[0-9A-Za-z_-]{30,}/, label: 'کلید Google' },
];

export function scanTextForSecrets(text: string, where: string): SecretFinding[] {
  const out: SecretFinding[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    for (const p of SECRET_PATTERNS) {
      if (p.regex.test(line)) {
        out.push({
          where,
          kind: p.kind,
          line: i + 1,
          message: `${p.label} در ${where} خط ${i + 1} پیدا شد؛ باید فوراً حذف و کلید عوض شود.`,
        });
      }
    }
  }
  return out;
}

export function scanProjectSecrets(ir: ProjectIr): SecretFinding[] {
  const findings: SecretFinding[] = [];
  findings.push(...scanTextForSecrets(JSON.stringify(ir.i18n), 'رشته‌های برنامه'));
  findings.push(...scanTextForSecrets(JSON.stringify(ir.data), 'داده‌ها'));
  findings.push(...scanTextForSecrets(JSON.stringify(ir.logic), 'منطق'));
  findings.push(...scanTextForSecrets(JSON.stringify(ir.pages), 'صفحه‌ها'));
  for (const file of ir.custom?.files ?? []) {
    findings.push(...scanTextForSecrets(file.code, `کد سفارشی ${file.fileName}`));
  }
  for (const plugin of ir.plugins ?? []) {
    findings.push(...scanTextForSecrets(JSON.stringify(plugin.settings), `تنظیمات افزونه ${plugin.id}`));
  }
  for (const connector of ir.api?.connectors ?? []) {
    findings.push(...scanTextForSecrets(JSON.stringify(connector.headers), `سرآیندهای کانکتور ${connector.name}`));
  }
  return findings;
}

function collectNodeTypes(ir: ProjectIr): Set<string> {
  const types = new Set<string>();
  for (const page of ir.pages) {
    for (const node of walkNodes(page.root)) types.add(node.type);
  }
  return types;
}

const NODE_REQUIRED_PERMISSIONS: Record<string, string> = {
  CameraCapture: 'android.permission.CAMERA',
  GalleryPicker: 'android.permission.READ_MEDIA_IMAGES',
  LocationMap: 'android.permission.ACCESS_FINE_LOCATION',
  NotificationPanel: 'android.permission.POST_NOTIFICATIONS',
};

export function auditPermissions(ir: ProjectIr): PermissionFinding[] {
  const types = collectNodeTypes(ir);
  const declared = new Set<string>();
  const used = new Set<string>();
  for (const cap of ir.native.capabilities) {
    if (!cap.enabled) continue;
    for (const p of cap.permissions) declared.add(p);
  }
  for (const file of ir.custom?.files ?? []) for (const p of file.permissions) declared.add(p);
  for (const plugin of ir.plugins ?? []) if (plugin.enabled) for (const p of plugin.permissions) declared.add(p);
  for (const [nodeType, perm] of Object.entries(NODE_REQUIRED_PERMISSIONS)) {
    if (types.has(nodeType)) used.add(perm);
  }
  const CAPABILITY_NODE: Record<string, string> = {
    camera: 'CameraCapture',
    gallery: 'GalleryPicker',
    location: 'LocationMap',
    notifications: 'NotificationPanel',
    share: 'ShareButton',
    file: 'FilePicker',
    payment: 'PaymentPanel',
  };
  for (const cap of ir.native.capabilities) {
    if (!cap.enabled) continue;
    const nodeType = CAPABILITY_NODE[cap.kind];
    const active = !nodeType || types.has(nodeType);
    if (active) for (const p of cap.permissions) used.add(p);
  }
  // کد سفارشی و افزونه‌ی فعال خودشان مصرف‌کننده‌ی مجوز اعلام‌شده‌اند.
  for (const file of ir.custom?.files ?? []) for (const p of file.permissions) used.add(p);
  for (const plugin of ir.plugins ?? []) if (plugin.enabled) for (const p of plugin.permissions) used.add(p);
  const all = new Set([...declared, ...used]);
  const out: PermissionFinding[] = [];
  for (const perm of [...all].sort()) {
    const d = declared.has(perm);
    const u = used.has(perm);
    out.push({
      permission: perm,
      source: d ? 'اعلام‌شده' : 'استفاده‌ی بی‌اعلام',
      declared: d,
      used: u,
      message: d && u ? 'مجوز کمینه و لازم است.' : d && !u ? 'مجوز اضافی اعلام شده و استفاده نمی‌شود.' : 'قابلیت بدون اعلام مجوز استفاده شده است.',
    });
  }
  return out;
}

export function auditNetwork(ir: ProjectIr): NetworkFinding[] {
  const out: NetworkFinding[] = [];
  for (const c of ir.api?.connectors ?? []) {
    if (!c.baseUrl.startsWith('https://')) {
      out.push({ connectorId: c.id, url: c.baseUrl, problem: 'نشانی کانکتور باید https باشد.', severity: 'critical' });
    }
    if (/(telemetry|analytics|tracking|doubleclick)/i.test(c.baseUrl) || /(telemetry|tracking)/i.test(c.name)) {
      out.push({ connectorId: c.id, url: c.baseUrl, problem: 'تله‌متری اجباری مجاز نیست؛ هر ارسال باید اختیاری و شفاف باشد.', severity: 'critical' });
    }
    const rawToken = Object.values(c.headers).some((v) => /sk-|ghp_|Bearer\s/.test(String(v)));
    if (rawToken) {
      out.push({ connectorId: c.id, url: c.baseUrl, problem: 'توکن خام در سرآیند است؛ باید در گاوصندوق باشد.', severity: 'critical' });
    }
  }
  return out;
}

export function auditSecurity(ir: ProjectIr): SecurityAudit {
  const secrets = scanProjectSecrets(ir);
  const permissions = auditPermissions(ir);
  const network = auditNetwork(ir);
  const telemetry = (ir.api?.connectors ?? []).some((c) => /telemetry|analytics|tracking/i.test(c.name));
  const extraPerms = permissions.filter((p) => p.declared && !p.used);
  const passed = secrets.length === 0 && network.every((n) => n.severity !== 'critical') && !telemetry;
  const summary = passed
    ? `امنیت تأیید شد: بدون راز، ${permissions.length} مجوز بررسی‌شده${extraPerms.length ? `، ${extraPerms.length} مجوز اضافی برای حذف` : ''}.`
    : `ممیزی امنیت رد شد: ${secrets.length} راز و ${network.length} مشکل شبکه پیدا شد.`;
  return { secrets, permissions, network, telemetry, passed, summary };
}

/** حذف کلید و داده‌ی محلی و قطع ارائه‌دهنده؛ خروجی یک IR پاک‌سازی‌شده است. */
export function wipeLocalData(ir: ProjectIr, keys: string[]): { ir: ProjectIr; removed: number } {
  let removed = 0;
  const clone = JSON.parse(JSON.stringify(ir)) as ProjectIr;
  for (const key of keys) {
    if (key in (clone as unknown as Record<string, Json>)) {
      delete (clone as unknown as Record<string, Json>)[key];
      removed += 1;
    }
  }
  for (const table of clone.data.tables) {
    removed += table.rows.length;
    table.rows = [];
  }
  return { ir: clone, removed };
}

/** جست‌وجوی متن لاگ/خروجی برای راز (برای تست‌ها و پنل امنیت). */
export function scanArtifacts(artifacts: { path: string; text: string }[]): SecretFinding[] {
  return artifacts.flatMap((a) => scanTextForSecrets(a.text, a.path));
}
