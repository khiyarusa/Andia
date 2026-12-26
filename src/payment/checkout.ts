// پرداخت داخل اپ (مرحله ۲۴)
import type { Json } from '../ir/types';

export interface CartLine {
  productId: string;
  name: string;
  priceToman: number;
  qty: number;
}

export interface CartTotals {
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  lines: { productId: string; qty: number; lineTotal: number }[];
}

/** محاسبه‌ی مبلغ به تومان صحیح؛ بدون اعشار و بدون سرریز منفی. */
export function calculateTotals(lines: CartLine[], options: { discountPercent?: number; shippingToman?: number; freeShippingThreshold?: number } = {}): CartTotals {
  const normalized = lines
    .map((l) => ({ ...l, qty: Math.max(0, Math.floor(l.qty)), priceToman: Math.max(0, Math.round(l.priceToman)) }))
    .filter((l) => l.qty > 0);
  const subtotal = normalized.reduce((sum, l) => sum + l.priceToman * l.qty, 0);
  const pct = Math.max(0, Math.min(100, Math.floor(options.discountPercent ?? 0)));
  const discount = Math.floor((subtotal * pct) / 100);
  const threshold = options.freeShippingThreshold ?? 0;
  const shipping = threshold > 0 && subtotal - discount >= threshold ? 0 : Math.max(0, Math.round(options.shippingToman ?? 0));
  return {
    subtotal,
    discount,
    shipping,
    total: Math.max(0, subtotal - discount + shipping),
    lines: normalized.map((l) => ({ productId: l.productId, qty: l.qty, lineTotal: l.priceToman * l.qty })),
  };
}

export function formatToman(amount: number): string {
  const fa = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬').replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
  return `${fa(Math.max(0, amount))} تومان`;
}

export type PaymentStatus = 'created' | 'redirected' | 'pending' | 'paid' | 'failed' | 'cancelled' | 'refunded';

export interface PaymentRecord {
  id: string;
  orderId: string;
  amount: number;
  gatewayId: string;
  status: PaymentStatus;
  attempts: number;
  receiptCode: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GatewayConfig {
  id: string;
  name: string;
  keyRef: string;
  callbackUrl: string;
  enabled: boolean;
}

/** قرارداد: کلید درگاه فقط نام ارجاع گاوصندوق است و هرگز داخل IR/لاگ نیست. */
export function validateGateway(g: GatewayConfig): string[] {
  const errors: string[] = [];
  if (!g.id.trim() || !g.name.trim()) errors.push('درگاه به شناسه و نام نیاز دارد.');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(g.keyRef)) errors.push('نام گاوصندوق کلید درگاه معتبر نیست.');
  if (!/^https:\/\//.test(g.callbackUrl)) errors.push('نشانی بازگشت باید https باشد.');
  return errors;
}

export function startPayment(input: { orderId: string; amount: number; gatewayId: string; now: number }, previousAttempts = 0): PaymentRecord {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error('مبلغ پرداخت باید عدد صحیح مثبت به تومان باشد.');
  if (!input.orderId.trim()) throw new Error('سفارش برای پرداخت مشخص نیست.');
  return {
    id: `pay_${input.orderId}_${previousAttempts + 1}`,
    orderId: input.orderId,
    amount: input.amount,
    gatewayId: input.gatewayId,
    status: 'redirected',
    attempts: previousAttempts + 1,
    receiptCode: null,
    createdAtMs: input.now,
    updatedAtMs: input.now,
  };
}

/** نتیجه‌ی برگشت از درگاه؛ پرداخت نیمه‌کاره سفارش را خراب نمی‌کند و قابل تلاش دوباره است. */
export function applyGatewayCallback(record: PaymentRecord, callback: { status: 'paid' | 'failed' | 'cancelled'; receiptCode?: string; now: number }): PaymentRecord {
  if (record.status === 'paid') return record; // idempotent
  if (callback.status === 'paid') {
    if (!callback.receiptCode || !callback.receiptCode.trim()) {
      return { ...record, status: 'pending', updatedAtMs: callback.now };
    }
    return { ...record, status: 'paid', receiptCode: callback.receiptCode.trim(), updatedAtMs: callback.now };
  }
  return { ...record, status: callback.status, updatedAtMs: callback.now };
}

export function canRetryPayment(record: PaymentRecord): boolean {
  return record.status === 'failed' || record.status === 'cancelled' || record.status === 'pending';
}

export interface OrderState {
  id: string;
  status: 'awaitingPayment' | 'paid' | 'failed' | 'cancelled';
  total: number;
  payments: PaymentRecord[];
  receiptCode: string | null;
}

export function createOrder(id: string, total: number, gatewayId: string, now: number): { order: OrderState; payment: PaymentRecord } {
  const payment = startPayment({ orderId: id, amount: total, gatewayId, now });
  return {
    order: { id, status: 'awaitingPayment', total, payments: [payment], receiptCode: null },
    payment,
  };
}

/** اعمال نتیجه‌ی درگاه روی سفارش؛ سفارش قبلی و رسید قبلی حفظ می‌شوند. */
export function applyPaymentResult(order: OrderState, record: PaymentRecord, callback: { status: 'paid' | 'failed' | 'cancelled'; receiptCode?: string; now: number }): { order: OrderState; payment: PaymentRecord } {
  const updated = applyGatewayCallback(record, callback);
  const payments = order.payments.map((p) => (p.id === updated.id ? updated : p));
  if (!payments.some((p) => p.id === updated.id)) payments.push(updated);
  const paid = payments.find((p) => p.status === 'paid');
  const status: OrderState['status'] = paid ? 'paid' : updated.status === 'cancelled' ? 'cancelled' : updated.status === 'failed' ? 'failed' : 'awaitingPayment';
  return {
    payment: updated,
    order: {
      ...order,
      status,
      payments,
      receiptCode: paid?.receiptCode ?? null,
    },
  };
}

export interface Receipt {
  orderId: string;
  amount: number;
  receiptCode: string;
  paidAtMs: number;
  lines: string[];
}

export function buildReceipt(order: OrderState, payment: PaymentRecord): Receipt | null {
  if (payment.status !== 'paid' || !payment.receiptCode) return null;
  return {
    orderId: order.id,
    amount: payment.amount,
    receiptCode: payment.receiptCode,
    paidAtMs: payment.updatedAtMs,
    lines: [
      `سفارش ${order.id}`,
      `مبلغ: ${formatToman(payment.amount)}`,
      `کد پیگیری: ${payment.receiptCode}`,
    ],
  };
}

export interface OwnerReport {
  paidCount: number;
  failedCount: number;
  totalToman: number;
  rows: { orderId: string; status: OrderState['status']; amount: number; receiptCode: string | null }[];
}

/** گزارش سفارش‌ها برای صاحب اپ (بدون داده‌ی حساس پرداخت). */
export function buildOwnerReport(orders: OrderState[]): OwnerReport {
  const rows = orders.map((o) => ({
    orderId: o.id,
    status: o.status,
    amount: o.total,
    receiptCode: o.receiptCode,
  }));
  const paid = orders.filter((o) => o.status === 'paid');
  return {
    paidCount: paid.length,
    failedCount: orders.filter((o) => o.status === 'failed' || o.status === 'cancelled').length,
    totalToman: paid.reduce((sum, o) => sum + o.total, 0),
    rows,
  };
}

export function cartLinesFromJson(items: Json[], products: Record<string, Json>[]): CartLine[] {
  if (!Array.isArray(items)) return [];
  return items.map((raw) => {
    const item = raw as Record<string, Json>;
    const productId = String(item.productId ?? '');
    const product = products.find((p) => p.id === productId);
    return {
      productId,
      name: typeof product?.name === 'string' ? product.name : productId,
      priceToman: typeof product?.price === 'number' ? product.price : 0,
      qty: typeof item.qty === 'number' ? item.qty : 0,
    };
  });
}
