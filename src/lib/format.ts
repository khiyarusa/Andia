/** تبدیل ارقام لاتین به فارسی برای نمایش‌های رابط و اپ. */
export function toPersianDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

/** جداکننده‌ی هزارگان فارسی. */
export function formatNumberFa(value: number): string {
  return toPersianDigits(Math.round(value).toLocaleString('en-US')).replace(/,/g, '٬');
}

export function formatToman(value: number): string {
  return `${formatNumberFa(value)} تومان`;
}
