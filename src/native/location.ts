// موقعیت، نقشه و حسگرها (مرحله ۲۲)
export interface GeoPoint {
  lat: number;
  lng: number;
}

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))));
}

export function formatDistance(meters: number): string {
  const fa = (n: number) => String(Math.round(n)).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  if (meters < 1000) return `${fa(meters)} متر`;
  return `${fa(meters / 1000).replace('۰', '۰')} کیلومتر`;
}

export interface TrackingBudget {
  active: boolean;
  startedAtMs: number | null;
  maxDurationMs: number;
  updates: number;
  stoppedReason: 'user' | 'budget' | 'permission' | null;
}

export const MAX_LIVE_TRACKING_MS = 10 * 60 * 1000;

export function startTracking(now: number, maxDurationMs = MAX_LIVE_TRACKING_MS): TrackingBudget {
  return { active: true, startedAtMs: now, maxDurationMs: Math.min(maxDurationMs, MAX_LIVE_TRACKING_MS), updates: 0, stoppedReason: null };
}

/** موقعیت زنده سقف زمان دارد و بعد از آن خودکار خاموش می‌شود. */
export function tickTracking(budget: TrackingBudget, now: number, granted = true): TrackingBudget {
  if (!budget.active) return budget;
  if (!granted) return { ...budget, active: false, stoppedReason: 'permission' };
  if (budget.startedAtMs === null || now - budget.startedAtMs >= budget.maxDurationMs) {
    return { ...budget, active: false, stoppedReason: 'budget' };
  }
  if (now < budget.startedAtMs) return budget;
  return { ...budget, updates: budget.updates + 1 };
}

export function stopTracking(budget: TrackingBudget): TrackingBudget {
  return { ...budget, active: false, stoppedReason: budget.stoppedReason ?? 'user' };
}

export function backgroundAllowed(ir: { reason?: string; userConfirmed?: boolean }): { allowed: boolean; message: string } {
  if (!ir.reason || ir.reason.trim().length < 8) {
    return { allowed: false, message: 'موقعیت پس‌زمینه دلیل روشن و بلند می‌خواهد.' };
  }
  if (!ir.userConfirmed) return { allowed: false, message: 'موقعیت پس‌زمینه فقط با تأیید صریح سازنده مجاز است.' };
  return { allowed: true, message: 'موقعیت پس‌زمینه با دلیل روشن و تأیید سازنده مجاز است.' };
}

export interface OfflineMapView {
  mode: 'offline' | 'online' | 'unavailable';
  cells: { row: number; col: number; label: string }[];
  marker: GeoPoint | null;
  message: string;
}

/** نقشه‌ی آفلاین: شبکه‌ی ساده‌ی محلی بدون اینترنت با نشانگر. */
export function buildOfflineMap(marker: GeoPoint | null, hasLocationPermission: boolean, cityLabel = 'تهران'): OfflineMapView {
  if (!hasLocationPermission) {
    return {
      mode: 'unavailable',
      cells: [],
      marker: null,
      message: 'دسترسی موقعیت داده نشد؛ شهر را دستی انتخاب کن.',
    };
  }
  const cells: OfflineMapView['cells'] = [];
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      cells.push({ row, col, label: row === 2 && col === 2 ? cityLabel : '' });
    }
  }
  return { mode: 'offline', cells, marker, message: 'نقشه‌ی آفلاین آماده است.' };
}

export interface SensorSnapshot {
  batteryPercent: number;
  charging: boolean;
  network: 'wifi' | 'cellular' | 'offline';
  lightLux: number;
  motion: 'still' | 'walking' | 'moving';
  vibrationSupported: boolean;
}

export function readSensors(input: Partial<SensorSnapshot> = {}): SensorSnapshot {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  return {
    batteryPercent: clamp(Math.round(input.batteryPercent ?? 82), 0, 100),
    charging: input.charging ?? false,
    network: input.network ?? 'wifi',
    lightLux: clamp(Math.round(input.lightLux ?? 320), 0, 100000),
    motion: input.motion ?? 'still',
    vibrationSupported: input.vibrationSupported ?? true,
  };
}

export function batteryAdvice(s: SensorSnapshot): string {
  if (s.batteryPercent <= 15 && !s.charging) return 'باتری کم است؛ موقعیت زنده را خاموش کن.';
  if (s.network === 'offline') return 'اینترنت قطع است؛ نقشه‌ی آفلاین کار می‌کند.';
  if (s.lightLux < 20) return 'نور کم است؛ تم تاریک راحت‌تر است.';
  return 'همه‌چیز عادی است.';
}
