// قواعد اعتبارسنجی آماده با پیام فارسی انسانی (مرحله ۱۳)
import type { Json, ValidationRule } from '../ir/types';

export interface PresetDef {
  id: string;
  rule: string;
  label: string;
  param?: Json;
  message: string;
}

export const VALIDATION_PRESETS: PresetDef[] = [
  { id: 'required', rule: 'required', label: 'پر کردن الزامی', message: 'این بخش را پر کن.' },
  { id: 'phone', rule: 'phone', label: 'شماره موبایل', message: 'شماره موبایل را درست بنویس؛ مثل ۰۹۱۲۳۴۵۶۷۸۹.' },
  { id: 'email', rule: 'email', label: 'ایمیل', message: 'ایمیل درست نیست؛ نمونه: name@example.com' },
  { id: 'number', rule: 'number', label: 'عدد', message: 'اینجا فقط عدد بنویس.' },
  { id: 'integer', rule: 'integer', label: 'عدد صحیح', message: 'فقط عدد صحیح بدون اعشار بنویس.' },
  { id: 'min', rule: 'min', label: 'حداقل مقدار', param: 1, message: 'عدد نباید کمتر از ۱ باشد.' },
  { id: 'max', rule: 'max', label: 'حداکثر مقدار', param: 999999, message: 'عدد از حد مجاز بیشتر است.' },
  { id: 'minLength', rule: 'minLength', label: 'حداقل طول', param: 3, message: 'متن کوتاه است؛ دست‌کم ۳ حرف بنویس.' },
  { id: 'maxLength', rule: 'maxLength', label: 'حداکثر طول', param: 80, message: 'متن طولانی است؛ کوتاه‌ترش کن.' },
  { id: 'jalaliDate', rule: 'jalaliDate', label: 'تاریخ شمسی', message: 'تاریخ را درست بنویس؛ مثل ۱۴۰۴/۰۹/۲۵.' },
  { id: 'fileSize', rule: 'fileSize', label: 'حجم فایل (مگابایت)', param: 5, message: 'حجم فایل بیشتر از حد مجاز است.' },
];

export function presetRule(id: string): PresetDef | undefined {
  return VALIDATION_PRESETS.find((p) => p.id === id);
}

export function buildRule(fieldId: string, presetId: string, suffix: string, override?: Partial<PresetDef>): ValidationRule {
  const preset = presetRule(presetId);
  if (!preset) throw new Error(`قانون اعتبارسنجی «${presetId}» شناخته نشد`);
  return {
    id: `rule_${fieldId}_${suffix}`,
    fieldId,
    rule: preset.rule,
    message: override?.message ?? preset.message,
    param: override?.param ?? preset.param ?? null,
  };
}

export function defaultRulesForField(type: string): PresetDef[] {
  if (type === 'NumberField' || type === 'Slider') {
    return VALIDATION_PRESETS.filter((p) => ['required', 'number', 'integer', 'min', 'max'].includes(p.id));
  }
  if (type === 'DateField') return VALIDATION_PRESETS.filter((p) => ['required', 'jalaliDate'].includes(p.id));
  if (type === 'FileField') return VALIDATION_PRESETS.filter((p) => ['required', 'fileSize'].includes(p.id));
  return VALIDATION_PRESETS.filter((p) => ['required', 'phone', 'email', 'minLength', 'maxLength'].includes(p.id));
}
