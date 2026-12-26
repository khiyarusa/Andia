// نوتیفیکیشن و کار پس‌زمینه (مرحله ۲۳)
export interface NotificationChannel {
  id: string;
  name: string;
  importance: 'low' | 'default' | 'high';
  description: string;
}

export const DEFAULT_CHANNELS: NotificationChannel[] = [
  { id: 'orders', name: 'سفارش‌ها', importance: 'high', description: 'وضعیت سفارش و ارسال' },
  { id: 'reminders', name: 'یادآوری‌ها', importance: 'default', description: 'یادآوری‌های زمان‌بندی‌شده' },
  { id: 'sync', name: 'همگام‌سازی', importance: 'low', description: 'کارهای پس‌زمینه‌ی بی‌صدا' },
];

export interface ScheduledNotification {
  id: string;
  channelId: string;
  title: string;
  body: string;
  atMs: number;
  pageId: string | null;
  workId: string;
}

export interface NotificationPolicy {
  minGapMs: number;
  maxPerHour: number;
}

export const SPAM_POLICY: NotificationPolicy = { minGapMs: 60_000, maxPerHour: 4 };

/** بررسی اجازه‌ی اعلان اندروید ۱۳+ و حالت رد شدن. */
export function notificationPermission(apiLevel: number, granted: boolean): { allowed: boolean; message: string; canAsk: boolean } {
  if (apiLevel < 33) return { allowed: granted, message: granted ? 'اعلان‌ها روشن است.' : 'اعلان‌ها خاموش است؛ در تنظیمات روشنش کن.', canAsk: false };
  if (granted) return { allowed: true, message: 'اجازه‌ی اعلان داده شد.', canAsk: false };
  return { allowed: false, message: 'اجازه‌ی اعلان داده نشد؛ یادآوری داخل برنامه نمایش داده می‌شود.', canAsk: true };
}

export function normalizeChannel(channel: Partial<NotificationChannel> & { id: string }): NotificationChannel {
  return {
    id: channel.id,
    name: channel.name?.trim() || 'کانال',
    importance: channel.importance ?? 'default',
    description: channel.description?.trim() || '',
  };
}

export function validateSchedule(item: ScheduledNotification, now: number, existing: ScheduledNotification[], policy = SPAM_POLICY): string[] {
  const errors: string[] = [];
  if (!item.id.trim()) errors.push('شناسه‌ی یادآوری خالی است.');
  if (!item.title.trim()) errors.push('عنوان یادآوری خالی است.');
  if (!Number.isFinite(item.atMs) || item.atMs <= now) errors.push('زمان یادآوری باید در آینده باشد.');
  if (existing.some((e) => e.id === item.id)) errors.push('این شناسه‌ی یادآوری تکراری است.');
  if (existing.some((e) => Math.abs(e.atMs - item.atMs) < policy.minGapMs && e.title === item.title)) {
    errors.push('یادآوری مشابه خیلی نزدیک است؛ تکراری فرستاده نمی‌شود.');
  }
  const inHour = existing.filter((e) => Math.abs(e.atMs - item.atMs) <= 3600_000).length;
  if (inHour >= policy.maxPerHour) errors.push('در هر ساعت بیشتر از سقف یادآوری نمی‌فرستیم.');
  return errors;
}

export function scheduleReminder(input: {
  id: string;
  channelId?: string;
  title: string;
  body?: string;
  delayMins: number;
  pageId?: string | null;
  now: number;
  existing?: ScheduledNotification[];
  policy?: NotificationPolicy;
}): { ok: true; item: ScheduledNotification } | { ok: false; errors: string[] } {
  const item: ScheduledNotification = {
    id: input.id,
    channelId: input.channelId ?? 'reminders',
    title: input.title.trim(),
    body: input.body?.trim() ?? '',
    atMs: input.now + Math.max(0, input.delayMins) * 60_000,
    pageId: input.pageId ?? null,
    workId: `work_${input.id}`,
  };
  const errors = validateSchedule(item, input.now, input.existing ?? [], input.policy);
  return errors.length ? { ok: false, errors } : { ok: true, item };
}

/** سقف اسپم: نگه داشتن آخرین اعلان‌های ارسال‌شده. */
export function keepRecentDeliveries(deliveries: { id: string; sentAtMs: number }[], windowMs = 3600_000): { id: string; sentAtMs: number }[] {
  const cutoff = Math.max(0, ...deliveries.map((d) => d.sentAtMs)) - windowMs;
  return deliveries.filter((d) => d.sentAtMs >= cutoff);
}

export interface TapRoute {
  pageId: string;
  notificationId: string;
}

/** مسیر کلیک روی اعلان به صفحه‌ی درست؛ اگر صفحه نیست صفحه‌ی شروع. */
export function routeFromNotification(
  item: ScheduledNotification,
  pageIds: string[],
  startPageId: string,
): TapRoute {
  const target = item.pageId && pageIds.includes(item.pageId) ? item.pageId : startPageId;
  return { pageId: target, notificationId: item.id };
}

export interface WorkSpec {
  uniqueName: string;
  periodicMinutes: number;
  requiresNetwork: boolean;
  requiresCharging: boolean;
  backoff: 'linear' | 'exponential';
  note: string;
}

/** کار پس‌زمینه‌ی درست اندرویدی: بدون سرویس همیشه‌بیدار، فقط WorkManager با محدودیت باتری. */
export function buildSyncWork(input: { intervalMinutes: number; network?: boolean; charging?: boolean }): WorkSpec {
  const minutes = Math.max(15, Math.min(1440, Math.round(input.intervalMinutes)));
  return {
    uniqueName: 'andia_sync',
    periodicMinutes: minutes,
    requiresNetwork: input.network ?? true,
    requiresCharging: input.charging ?? false,
    backoff: 'exponential',
    note: 'همگام‌سازی دوره‌ای با WorkManager؛ بدون سرویس همیشه‌بیدار و با احترام به باتری.',
  };
}

export function isBackgroundServiceAllowed(): { allowed: boolean; reason: string } {
  return {
    allowed: false,
    reason: 'سرویس همیشه‌بیدار باتری‌خور در Andia مجاز نیست؛ WorkManager و JobScheduler جایگزین امن‌اند.',
  };
}
