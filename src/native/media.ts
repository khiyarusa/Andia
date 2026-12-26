// دوربین، گالری، فایل و اشتراک‌گذاری (مرحله ۲۱)
import type { Json } from '../ir/types';

export interface MediaAssetInfo {
  id: string;
  name: string;
  kind: 'image' | 'file' | 'audio' | 'video';
  sizeBytes: number;
  width?: number;
  height?: number;
}

export interface CompressionPlan {
  maxDimension: number;
  quality: number;
  format: 'webp' | 'jpeg';
  estimatedBytes: number;
  steps: string[];
}

/** فشرده‌سازی هوشمند عکس: ابعاد نمایش گوشی و کیفیت متناسب با حجم. */
export function planImageCompression(info: MediaAssetInfo, targetMaxKb = 250): CompressionPlan {
  const w = info.width ?? 1080;
  const h = info.height ?? 1080;
  const longest = Math.max(w, h);
  const maxDimension = Math.min(longest, longest > 1600 ? 1280 : longest > 1280 ? 1080 : 720);
  const ratio = Math.min(1, maxDimension / longest);
  const pixels = w * ratio * h * ratio;
  const rawEstimate = pixels * 0.35;
  const quality = info.sizeBytes > targetMaxKb * 1024 * 2 ? 0.72 : 0.84;
  const estimatedBytes = Math.max(12 * 1024, Math.round(rawEstimate * quality));
  return {
    maxDimension,
    quality,
    format: 'webp',
    estimatedBytes,
    steps: [
      `تغییر اندازه تا ضلع بزرگ ${maxDimension} پیکسل`,
      `تبدیل به WebP با کیفیت ${Math.round(quality * 100)}٪`,
      'حذف متادیتای اضافه و چرخش خودکار',
    ],
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} مگابایت`;
}

export interface UploadProgress {
  uploadedBytes: number;
  totalBytes: number;
  percent: number;
  state: 'idle' | 'uploading' | 'done' | 'error' | 'cancelled';
  message: string;
}

/** شبیه‌ساز آپلود رسانه با پیشرفت واقعی و لغو. */
export function createUpload(totalBytes: number): UploadProgress {
  return {
    uploadedBytes: 0,
    totalBytes: Math.max(1, totalBytes),
    percent: 0,
    state: totalBytes > 0 ? 'uploading' : 'idle',
    message: totalBytes > 0 ? 'در حال فرستادن…' : 'فایلی انتخاب نشده',
  };
}

export function advanceUpload(progress: UploadProgress, deltaBytes: number): UploadProgress {
  if (progress.state !== 'uploading') return progress;
  const uploaded = Math.min(progress.totalBytes, progress.uploadedBytes + Math.max(0, deltaBytes));
  const percent = Math.round((uploaded / progress.totalBytes) * 100);
  return {
    ...progress,
    uploadedBytes: uploaded,
    percent,
    state: uploaded >= progress.totalBytes ? 'done' : 'uploading',
    message: uploaded >= progress.totalBytes ? 'فرستادن تمام شد.' : 'در حال فرستادن…',
  };
}

export function failUpload(progress: UploadProgress, message = 'اینترنت قطع شد؛ فایل در صف می‌ماند.'): UploadProgress {
  return { ...progress, state: 'error', message };
}

export function cancelUpload(progress: UploadProgress): UploadProgress {
  return { ...progress, state: 'cancelled', message: 'فرستادن لغو شد.' };
}

export function sharePayload(kind: 'text' | 'file' | 'image', value: string): { mimeType: string; title: string; body: string } {
  if (kind === 'image') return { mimeType: 'image/webp', title: 'عکس', body: value };
  if (kind === 'file') return { mimeType: 'application/octet-stream', title: 'فایل', body: value };
  return { mimeType: 'text/plain', title: 'متن', body: value.slice(0, 2000) };
}

export function pickFileInfo(name: string, sizeBytes: number, mime: string): MediaAssetInfo {
  const kind: MediaAssetInfo['kind'] = mime.startsWith('image/') ? 'image' : mime.startsWith('audio/') ? 'audio' : mime.startsWith('video/') ? 'video' : 'file';
  const safeName = name.replace(/[\\/]/g, '_').slice(0, 80);
  return { id: `asset_${safeName}`, name: safeName, kind, sizeBytes };
}

export function selectionPolicy(accept: string, file: { name: string; mime: string; sizeBytes: number }, maxSizeMb = 10): { ok: boolean; message: string } {
  if (!accept || accept === '*/*') {
    return file.sizeBytes <= maxSizeMb * 1024 * 1024
      ? { ok: true, message: 'فایل انتخاب شد.' }
      : { ok: false, message: `حجم فایل بیشتر از ${maxSizeMb} مگابایت است.` };
  }
  const patterns = accept.split(',').map((p) => p.trim());
  const allowed = patterns.some((p) => {
    if (p.endsWith('/*')) return file.mime.startsWith(p.slice(0, -1));
    if (p.startsWith('.')) return file.name.toLowerCase().endsWith(p.toLowerCase());
    return file.mime === p;
  });
  if (!allowed) return { ok: false, message: 'این نوع فایل مجاز نیست.' };
  if (file.sizeBytes > maxSizeMb * 1024 * 1024) return { ok: false, message: `حجم فایل بیشتر از ${maxSizeMb} مگابایت است.` };
  return { ok: true, message: 'فایل مجاز است.' };
}

export function mergeUploadedJson(prev: Json[], uploaded: { url: string; name: string }): Json[] {
  return [...prev, { url: uploaded.url, name: uploaded.name }];
}
