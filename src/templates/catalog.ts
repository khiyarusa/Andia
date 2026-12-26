import type { ProjectIr, Node } from '../ir/types';
import { buildReservationTemplate } from './reservation';
import { buildEducationTemplate } from './education';
import { buildChatTemplate } from './chat';
import { buildHealthTemplate } from './health';
import { buildFinanceTemplate } from './finance';
import { buildMediaTemplate } from './media';
import { buildMapTemplate, buildTasksTemplate, buildSurveyTemplate, buildIotTemplate, buildGameTemplate } from './misc';

export interface TemplateEntry {
  id: string;
  stage: number;
  name: string;
  summary: string;
  keywords: string[];
  build: () => ProjectIr;
}

export const TEMPLATE_GALLERY: TemplateEntry[] = [
  { id: 'reservation', stage: 33, name: 'رزرو نوبت', summary: 'خدمت، تقویم شمسی، ساعت‌های آزاد، جلوگیری از رزرو تکراری و یادآوری.', keywords: ['رزرو', 'نوبت', 'تقویم'], build: buildReservationTemplate },
  { id: 'education', stage: 34, name: 'آموزش و محتوا', summary: 'درس متنی و ویدیویی و صوتی، پیشرفت ماندگار و آزمون کوتاه.', keywords: ['آموزش', 'درس', 'آزمون'], build: buildEducationTemplate },
  { id: 'chat', stage: 35, name: 'گفت‌وگوی سبک', summary: 'گفت‌وگو، پیام، صف آفلاین، جلوگیری از تکرار و حذف پیام.', keywords: ['چت', 'پیام', 'آفلاین'], build: buildChatTemplate },
  { id: 'health', stage: 36, name: 'سلامت و عادت', summary: 'ثبت روزانه، زنجیره‌ی روزها، نمودار روند و یادآوری محلی.', keywords: ['سلامت', 'عادت', 'نمودار'], build: buildHealthTemplate },
  { id: 'finance', stage: 37, name: 'مالی شخصی', summary: 'ثبت خرج و درآمد، بودجه، گزارش ماه، جست‌وجو و خروجی CSV.', keywords: ['مالی', 'خرج', 'بودجه'], build: buildFinanceTemplate },
  { id: 'media', stage: 38, name: 'رسانه و گالری', summary: 'گالری، پخش ویدیو و صدا، علاقه‌مندی و کش LRU سقف‌دار.', keywords: ['رسانه', 'گالری', 'ویدیو'], build: buildMediaTemplate },
  { id: 'map', stage: 39, name: 'نقشه و مکان', summary: 'نقشه‌ی آفلاین با فاصله و موقعیت اختیاری.', keywords: ['نقشه', 'مکان'], build: buildMapTemplate },
  { id: 'tasks', stage: 39, name: 'کارها و بهره‌وری', summary: 'کارها با اولویت، مرتب‌سازی و ثبت ماندگار.', keywords: ['کار', 'بهره‌وری'], build: buildTasksTemplate },
  { id: 'survey', stage: 39, name: 'فرم و نظرسنجی', summary: 'نظرسنجی کوتاه با امتیاز و خلاصه‌ی پاسخ‌ها.', keywords: ['فرم', 'نظرسنجی'], build: buildSurveyTemplate },
  { id: 'iot', stage: 39, name: 'IoT و کنترل دستگاه', summary: 'دستگاه‌های آماده با سقف دمای امن و حسگر.', keywords: ['iot', 'دستگاه'], build: buildIotTemplate },
  { id: 'game', stage: 39, name: 'بازی سبک', summary: 'امتیاز، مرحله و جان با منطق ساده و قابل تغییر.', keywords: ['بازی', 'امتیاز'], build: buildGameTemplate },
];

export function templateEntry(id: string): TemplateEntry | undefined {
  return TEMPLATE_GALLERY.find((t) => t.id === id);
}

export function searchTemplates(query: string): TemplateEntry[] {
  const q = query.trim();
  if (!q) return TEMPLATE_GALLERY;
  return TEMPLATE_GALLERY.filter((t) => [t.name, t.summary, ...t.keywords].some((x) => x.includes(q)));
}

export function templatePreviewNodes(ir: ProjectIr, pageId?: string): Node[] {
  const page = ir.pages.find((p) => p.id === (pageId ?? ir.app.startPageId)) ?? ir.pages[0];
  return page ? [page.root] : [];
}
