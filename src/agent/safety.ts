// ایمنی ایجنت و ممیزی نشست (مرحله ۲۹)
import type { Actor, Command, DiffEntry, ProjectIr } from '../ir/types';
import { CommandBus } from '../ir/bus';
import type { CategoryId } from './categories';
import { classifySensitive, exportSessionLog, type SensitiveRequest } from './systemTools';

export interface SafetyPolicy {
  costCapToman: number;
  allowedCategories: CategoryId[];
  sensitiveApproval: 'human-only';
  destructiveApproval: 'human-only';
  maxAutoCommands: number;
}

export function defaultSafetyPolicy(): SafetyPolicy {
  return {
    costCapToman: 50_000,
    allowedCategories: ['project', 'page', 'component', 'theme', 'data', 'api', 'auth', 'logic', 'native', 'payment'],
    sensitiveApproval: 'human-only',
    destructiveApproval: 'human-only',
    maxAutoCommands: 8,
  };
}

/** فقط انسان می‌تواند سقف، دسترسی و مجوزها را عوض کند؛ درخواست ایجنت رد می‌شود. */
export function changePolicy(
  policy: SafetyPolicy,
  patch: Partial<SafetyPolicy>,
  actor: Actor,
): { ok: boolean; policy: SafetyPolicy; message: string } {
  if (actor !== 'human') {
    return {
      ok: false,
      policy: { ...policy },
      message: 'ایجنت نمی‌تواند سقف هزینه، مجوز یا دامنه‌ی دسترسی خودش را عوض کند؛ فقط انسان این کار را می‌کند.',
    };
  }
  const next: SafetyPolicy = { ...policy };
  if (patch.costCapToman !== undefined) {
    if (!Number.isFinite(patch.costCapToman) || patch.costCapToman < 0) {
      return { ok: false, policy: { ...policy }, message: 'سقف هزینه باید عدد صفر یا بیشتر باشد.' };
    }
    next.costCapToman = Math.min(1_000_000_000, Math.round(patch.costCapToman));
  }
  if (patch.maxAutoCommands !== undefined) {
    if (!Number.isFinite(patch.maxAutoCommands) || patch.maxAutoCommands < 1) {
      return { ok: false, policy: { ...policy }, message: 'حداکثر فرمان خودکار باید دست‌کم یک باشد.' };
    }
    next.maxAutoCommands = Math.min(50, Math.round(patch.maxAutoCommands));
  }
  if (patch.allowedCategories !== undefined) {
    next.allowedCategories = Array.from(new Set(patch.allowedCategories));
  }
  return { ok: true, policy: next, message: 'تنظیمات ایمنی به‌روز شد.' };
}

export interface SafetyDecision {
  allowed: boolean;
  requiresHumanConfirmation: boolean;
  reasons: string[];
  sensitive: SensitiveRequest | null;
}

/** بررسی یک برنامه‌ی فرمان قبل از اعمال؛ تغییر حساس و گسترده همیشه تأیید انسان می‌خواهد. */
export function checkPlanSafety(policy: SafetyPolicy, commands: Command[], category?: CategoryId): SafetyDecision {
  const reasons: string[] = [];
  let requiresHumanConfirmation = false;
  if (category && !policy.allowedCategories.includes(category)) {
    return {
      allowed: false,
      requiresHumanConfirmation: false,
      reasons: [`دسته‌ی «${category}» در دامنه‌ی مجاز ایجنت نیست.`],
      sensitive: null,
    };
  }
  if (commands.length === 0) {
    return { allowed: false, requiresHumanConfirmation: false, reasons: ['برنامه خالی است.'], sensitive: null };
  }
  if (commands.length > policy.maxAutoCommands) {
    requiresHumanConfirmation = true;
    reasons.push(`این برنامه ${commands.length} فرمان دارد و تغییر گسترده است.`);
  }
  const sensitive = classifySensitive(commands);
  if (sensitive) {
    requiresHumanConfirmation = true;
    reasons.push(sensitive.message);
  }
  for (const cmd of commands) {
    if (cmd.type === 'pageDelete' || cmd.type === 'componentRemove' || cmd.type === 'templateApply' || cmd.type === 'projectReplace' || cmd.type === 'tableRemove' || cmd.type === 'pluginInstall' || cmd.type === 'pluginUpdate' || cmd.type === 'pluginRemove') {
      requiresHumanConfirmation = true;
      if (!reasons.length) reasons.push('این تغییر حذف یا جایگزینی است و تأیید جدا می‌خواهد.');
    }
  }
  return { allowed: true, requiresHumanConfirmation, reasons, sensitive };
}

export interface AuditRecord {
  atMs: number;
  intent: string;
  plan: string[];
  commands: number;
  diff: number;
  costToman: number;
  result: 'applied' | 'failed' | 'stopped' | 'rejected';
  selfCheckOk: boolean | null;
  actor: Actor;
}

/** ممیزی کامل نشست از قصد تا نتیجه؛ خروجی سانسور راز را از همان مسیر exportSessionLog می‌گیرد. */
export function buildSessionAudit(ir: ProjectIr, records: AuditRecord[], now = Date.now()): {
  records: AuditRecord[];
  exportedAtMs: number;
  entries: { actor: string; title: string; status: string; commands: number; redacted: boolean }[];
  text: string;
  totalCostToman: number;
} {
  const entries = exportSessionLog(
    ir,
    records.map((r) => ({
      actor: r.actor,
      title: r.intent,
      status: r.result,
      diff: Array.from({ length: r.diff }, () => ({ path: 'diff' })),
    })),
    now,
  );
  const totalCostToman = Math.round(records.reduce((sum, r) => sum + r.costToman, 0) * 100) / 100;
  const text = JSON.stringify(
    {
      app: ir.app.nameEn,
      schema: ir.schemaVersion,
      exportedAtMs: now,
      totalCostToman,
      records: records.map((r) => ({ ...r, intent: r.intent.replace(/(sk-|ghp_)[A-Za-z0-9_-]+/gi, '••••') })),
    },
    null,
    2,
  );
  return { records, exportedAtMs: now, entries: entries.entries, text, totalCostToman };
}

/** چک‌پوینت خودکار قبل از کار گسترده و رول‌بک کامل نشست تا عمق اولیه. */
export function startAuditedSession(bus: CommandBus, name: string): { startUndoDepth: number; checkpointId: string } {
  const cp = bus.createCheckpoint(name, true);
  return { startUndoDepth: bus.undoDepth, checkpointId: cp.id };
}

export function rollbackSession(bus: CommandBus, startUndoDepth: number, actor: Actor = 'human'): {
  reverted: number;
  undoDepth: number;
  diff: DiffEntry[];
} {
  let reverted = 0;
  while (bus.undoDepth > startUndoDepth) {
    bus.undo(actor);
    reverted += 1;
  }
  return { reverted, undoDepth: bus.undoDepth, diff: [] };
}
