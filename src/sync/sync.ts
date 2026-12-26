// آفلاین‌اول، صف نوشتن، تلاش دوباره، تعارض شفاف و کش سقف‌دار (مرحله ۵۳)
import type { Json } from '../ir/types';
import { ResponseCache, resolveConflict } from '../data/connectors';

export type NetworkMode = 'online' | 'offline';
export type SyncStatus = 'idle' | 'offline' | 'queued' | 'syncing' | 'synced' | 'conflict' | 'failed';

export interface SyncWriteInput {
  connectorId: string;
  rowId?: string | null;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  body?: Record<string, Json>;
  localUpdatedAt?: number;
  policy?: 'serverWins' | 'clientWins' | 'latest' | 'manual';
}

export interface SyncWrite extends SyncWriteInput {
  id: string;
  attempts: number;
  nextAttemptAtMs: number;
  status: 'queued' | 'sending' | 'synced' | 'failed' | 'conflict';
  error?: string;
}

export interface SyncConflict {
  id: string;
  writeId: string;
  connectorId: string;
  rowId: string | null;
  policy: string;
  local: Record<string, Json>;
  server: Record<string, Json>;
  localUpdatedAt: number;
  serverUpdatedAt: number;
  resolved: boolean;
  winner: 'local' | 'server' | 'merged' | null;
  chosenRow: Record<string, Json> | null;
  backupRow: Record<string, Json> | null;
  message: string;
}

export interface SyncTransportResult {
  ok: boolean;
  conflict?: boolean;
  serverRow?: Record<string, Json>;
  serverUpdatedAt?: number;
  error?: string;
  permanent?: boolean;
}

export interface SyncStatusReport {
  status: SyncStatus;
  queued: number;
  failed: number;
  synced: number;
  openConflicts: number;
  totalConflicts: number;
  cacheBytes: number;
  cacheCapBytes: number;
  message: string;
}

export class OfflineSync {
  writes: SyncWrite[] = [];
  conflicts: SyncConflict[] = [];
  cache: ResponseCache;
  network: NetworkMode = 'online';
  lastSyncAtMs: number | null = null;
  private seq = 0;

  constructor(cacheCapBytes = 256 * 1024) {
    this.cache = new ResponseCache(cacheCapBytes);
  }

  setNetwork(mode: NetworkMode): void {
    this.network = mode;
  }

  enqueue(input: SyncWriteInput, now = Date.now()): SyncWrite {
    if (!input.connectorId.trim() || !input.url.trim()) throw new Error('نوشتن آفلاین به کانکتور و نشانی نیاز دارد.');
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(input.method)) throw new Error('متد نوشتن آفلاین پشتیبانی نمی‌شود.');
    this.seq += 1;
    const write: SyncWrite = {
      ...input,
      id: `w_${this.seq}`,
      attempts: 0,
      nextAttemptAtMs: now,
      status: 'queued',
      localUpdatedAt: input.localUpdatedAt ?? now,
      policy: input.policy ?? 'latest',
    };
    this.writes.push(write);
    return write;
  }

  due(now = Date.now()): SyncWrite[] {
    return this.writes.filter((w) => w.status === 'queued' && w.nextAttemptAtMs <= now);
  }

  sync(
    now: number,
    transport: (write: SyncWrite) => SyncTransportResult,
  ): { sent: number; synced: number; conflicts: number; failed: number; status: SyncStatusReport } {
    if (this.network === 'offline') {
      return { sent: 0, synced: 0, conflicts: 0, failed: 0, status: this.status() };
    }
    let sent = 0;
    let synced = 0;
    let conflictCount = 0;
    let failed = 0;
    for (const write of this.due(now)) {
      write.attempts += 1;
      write.status = 'sending';
      sent += 1;
      const result = transport(write);
      if (result.ok && !result.conflict) {
        write.status = 'synced';
        write.error = undefined;
        synced += 1;
        continue;
      }
      if (result.conflict && result.serverRow && write.body) {
        const conflict = this.recordConflict(write, result.serverRow, result.serverUpdatedAt ?? now, now);
        conflictCount += 1;
        if (conflict.resolved) {
          write.status = 'synced';
          synced += 1;
        } else {
          write.status = 'conflict';
          write.error = 'تعارض منتظر انتخاب توست؛ هیچ داده‌ای گم نشد.';
        }
        continue;
      }
      write.error = result.error ?? 'ارسال نشد؛ دوباره تلاش می‌شود.';
      if (result.permanent || write.attempts >= 6) {
        write.status = 'failed';
        failed += 1;
      } else {
        write.status = 'queued';
        write.nextAttemptAtMs = now + Math.min(300_000, 1000 * 2 ** write.attempts);
      }
    }
    this.lastSyncAtMs = now;
    return { sent, synced, conflicts: conflictCount, failed, status: this.status() };
  }

  private recordConflict(
    write: SyncWrite,
    serverRow: Record<string, Json>,
    serverUpdatedAt: number,
    now: number,
  ): SyncConflict {
    const local = JSON.parse(JSON.stringify(write.body ?? {})) as Record<string, Json>;
    const server = JSON.parse(JSON.stringify(serverRow)) as Record<string, Json>;
    const policy = write.policy ?? 'latest';
    let resolved = false;
    let winner: SyncConflict['winner'] = null;
    let chosenRow: Record<string, Json> | null = null;
    let backupRow: Record<string, Json> | null = null;
    let message = 'تعارض بین نسخه‌ی محلی و سرور پیدا شد؛ هر دو نسخه نگه داشته شدند.';
    if (policy !== 'manual') {
      const outcome = resolveConflict(policy, local, server, write.localUpdatedAt ?? now, serverUpdatedAt);
      resolved = true;
      winner = outcome.winner === 'client' ? 'local' : outcome.winner === 'server' ? 'server' : 'merged';
      chosenRow = JSON.parse(JSON.stringify(outcome.row));
      backupRow = JSON.parse(JSON.stringify(winner === 'local' ? server : local));
      message = `${outcome.reason} نسخه‌ی دیگر به‌عنوان پشتیبان نگه داشته شد.`;
    } else {
      message = 'تعارض منتظر انتخاب توست: نسخه‌ی محلی یا سرور را انتخاب کن؛ هر دو سالم مانده‌اند.';
    }
    const conflict: SyncConflict = {
      id: `cf_${this.conflicts.length + 1}`,
      writeId: write.id,
      connectorId: write.connectorId,
      rowId: write.rowId ?? null,
      policy,
      local,
      server,
      localUpdatedAt: write.localUpdatedAt ?? now,
      serverUpdatedAt,
      resolved,
      winner,
      chosenRow,
      backupRow,
      message,
    };
    this.conflicts.push(conflict);
    return conflict;
  }

  resolveManual(conflictId: string, choice: 'local' | 'server' | 'merged', mergedRow?: Record<string, Json>): SyncConflict {
    const conflict = this.conflicts.find((c) => c.id === conflictId);
    if (!conflict) throw new Error('تعارض پیدا نشد.');
    if (conflict.resolved) throw new Error('این تعارض قبلاً حل شده است.');
    if (choice === 'merged' && !mergedRow) throw new Error('برای حل ترکیبی باید ردیف نهایی را بدهی.');
    conflict.resolved = true;
    conflict.winner = choice;
    conflict.chosenRow =
      choice === 'local'
        ? { ...conflict.local }
        : choice === 'server'
          ? { ...conflict.server }
          : { ...mergedRow };
    conflict.backupRow = choice === 'server' ? { ...conflict.local } : { ...conflict.server };
    conflict.message = choice === 'local' ? 'نسخه‌ی محلی انتخاب شد؛ نسخه‌ی سرور پشتیبان ماند.' : choice === 'server' ? 'نسخه‌ی سرور انتخاب شد؛ نسخه‌ی محلی پشتیبان ماند.' : 'نسخه‌ی ترکیبی انتخاب شد؛ هر دو نسخه پشتیبان ماندند.';
    const write = this.writes.find((w) => w.id === conflict.writeId);
    if (write) {
      write.status = 'synced';
      write.error = undefined;
    }
    return conflict;
  }

  cacheSet(key: string, value: Json, ttlSecs: number, now = Date.now()): void {
    this.cache.set(key, value, ttlSecs, now);
  }

  cacheGet(key: string, now = Date.now()): Json | null {
    return this.cache.get(key, now);
  }

  status(): SyncStatusReport {
    const queued = this.writes.filter((w) => w.status === 'queued' || w.status === 'sending').length;
    const failed = this.writes.filter((w) => w.status === 'failed').length;
    const synced = this.writes.filter((w) => w.status === 'synced').length;
    const openConflicts = this.conflicts.filter((c) => !c.resolved).length;
    const cacheBytes = this.cache.totalBytes();
    const cacheCapBytes = this.cache.maxBytes;
    let status: SyncStatus = 'idle';
    let message = 'همه‌چیز همگام است؛ صف خالی است.';
    if (this.network === 'offline') {
      status = 'offline';
      message = queued > 0 ? `اینترنت قطع است؛ ${queued} نوشتن در صف می‌ماند و بعد فرستاده می‌شود.` : 'اینترنت قطع است؛ داده‌ی تازه در صف می‌ماند.';
    } else if (openConflicts > 0) {
      status = 'conflict';
      message = `${openConflicts} تعارض منتظر انتخاب توست؛ داده‌ای گم نشده است.`;
    } else if (queued > 0) {
      status = 'queued';
      message = `${queued} نوشتن در صف ارسال است.`;
    } else if (failed > 0) {
      status = 'failed';
      message = `${failed} نوشتن ناموفق ماند؛ جزئیات خطا را ببین و دوباره تلاش کن.`;
    } else if (this.lastSyncAtMs !== null) {
      status = 'synced';
      message = `همگام‌سازی انجام شد؛ ${synced} نوشتن ثبت شد.`;
    }
    return { status, queued, failed, synced, openConflicts, totalConflicts: this.conflicts.length, cacheBytes, cacheCapBytes, message };
  }
}

export function isCacheHealthy(sync: OfflineSync): boolean {
  return sync.cache.totalBytes() <= sync.cache.maxBytes;
}
