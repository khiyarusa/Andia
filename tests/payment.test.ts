// @vitest-environment node
import { describe, expect, it } from 'vitest';
import template from '../src/generated/shop-template.json';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { planAddComponent } from '../src/lib/componentFactory';
import {
  applyGatewayCallback,
  applyPaymentResult,
  buildOwnerReport,
  buildReceipt,
  calculateTotals,
  canRetryPayment,
  cartLinesFromJson,
  createOrder,
  formatToman,
  startPayment,
  validateGateway,
} from '../src/payment/checkout';
import type { CartLine } from '../src/payment/checkout';
import type { ProjectIr } from '../src/ir/types';

const base = () => JSON.parse(JSON.stringify(template)) as ProjectIr;
const lines: CartLine[] = [
  { productId: 'p1', name: 'چای', priceToman: 185000, qty: 2 },
  { productId: 'p2', name: 'عسل', priceToman: 320000, qty: 1 },
];

describe('پرداخت داخل اپ (مرحله ۲۴)', () => {
  it('محاسبه‌ی مبلغ تومان، تخفیف، ارسال رایگان و قالب فارسی', () => {
    const t = calculateTotals(lines, { shippingToman: 45000, freeShippingThreshold: 500000 });
    expect(t.subtotal).toBe(690000);
    expect(t.discount).toBe(0);
    expect(t.shipping).toBe(0);
    expect(t.total).toBe(690000);
    const d = calculateTotals(lines, { discountPercent: 10, shippingToman: 45000, freeShippingThreshold: 700000 });
    expect(d.discount).toBe(69000);
    expect(d.shipping).toBe(45000);
    expect(d.total).toBe(666000);
    expect(calculateTotals([...lines, { productId: 'x', name: 'بی‌کیفیت', priceToman: 1000, qty: 0 }]).lines).toHaveLength(2);
    expect(calculateTotals([], { discountPercent: 500 }).total).toBe(0);
    expect(formatToman(1234567)).toBe('۱٬۲۳۴٬۵۶۷ تومان');
    expect(formatToman(-5)).toBe('۰ تومان');
    const raw = cartLinesFromJson([{ productId: 'p1', qty: 2 }], [{ id: 'p1', name: 'چای', price: 185000 }]);
    expect(raw[0].priceToman).toBe(185000);
  });

  it('درگاه با ارجاع گاوصندوق، پرداخت ناموفق/برگشت/تکراری و رسید', () => {
    expect(validateGateway({ id: 'g1', name: 'درگاه', keyRef: 'pay_key', callbackUrl: 'https://shop.example/callback', enabled: true })).toEqual([]);
    expect(validateGateway({ id: 'g1', name: 'درگاه', keyRef: '../bad', callbackUrl: 'http://insecure', enabled: true }).length).toBe(2);
    const { order, payment } = createOrder('ord_1', 690000, 'g1', 1000);
    expect(order.status).toBe('awaitingPayment');
    expect(payment.status).toBe('redirected');
    expect(payment.amount).toBe(690000);
    expect(payment.id).not.toContain('secret');
    // پرداخت ناموفق سفارش را خراب نمی‌کند و قابل تلاش دوباره است
    const failedRes = applyPaymentResult(order, payment, { status: 'failed', now: 2000 });
    expect(failedRes.order.status).toBe('failed');
    expect(failedRes.order.total).toBe(690000);
    expect(canRetryPayment(failedRes.payment)).toBe(true);
    const retry = startPayment({ orderId: order.id, amount: order.total, gatewayId: 'g1', now: 3000 }, failedRes.order.payments.length);
    expect(retry.id).toMatch(/_2$/);
    const withRetry = { ...failedRes.order, payments: [...failedRes.order.payments, retry] };
    const paidRes = applyPaymentResult(withRetry, retry, { status: 'paid', receiptCode: 'R-991', now: 4000 });
    expect(paidRes.order.status).toBe('paid');
    expect(paidRes.order.receiptCode).toBe('R-991');
    expect(paidRes.order.payments).toHaveLength(2);
    // تکرار کال‌بک تغییری نمی‌دهد
    const again = applyGatewayCallback(paidRes.payment, { status: 'failed', now: 5000 });
    expect(again.status).toBe('paid');
    // پرداخت بدون کد رسید در حالت انتظار می‌ماند
    expect(applyGatewayCallback(retry, { status: 'paid', now: 6000 }).status).toBe('pending');
    const receipt = buildReceipt(paidRes.order, paidRes.payment);
    expect(receipt?.receiptCode).toBe('R-991');
    expect(receipt?.lines.length).toBe(3);
    expect(buildReceipt(failedRes.order, failedRes.payment)).toBeNull();
    const report = buildOwnerReport([paidRes.order, failedRes.order]);
    expect(report.paidCount).toBe(1);
    expect(report.failedCount).toBe(1);
    expect(report.totalToman).toBe(690000);
    expect(() => startPayment({ orderId: 'o', amount: 0, gatewayId: 'g', now: 1 })).toThrow();
    expect(() => startPayment({ orderId: '', amount: 10, gatewayId: 'g', now: 1 })).toThrow();
  });

  it('قرارداد: جزء پرداخت با قابلیت خودکار و اعتبارسنجی', () => {
    const bus = new CommandBus(base());
    const plan = planAddComponent(bus.state, 'PaymentPanel', 'page_home', 'home_content', 0);
    if (!('commands' in plan)) throw new Error('plan');
    bus.applyTransaction({ title: plan.title, actor: 'human', commands: plan.commands }, { confirmed: true });
    expect(validateIr(bus.state)).toEqual([]);
    expect(bus.state.native.capabilities.find((c) => c.kind === 'payment')?.enabled).toBe(true);
    expect(JSON.stringify(bus.state)).not.toContain('secret');
  });

  it('ویژگی‌محور: ۵۱۲ ترکیب سبد و پرداخت', () => {
    const statuses = ['paid', 'failed', 'cancelled'] as const;
    for (let i = 0; i < 512; i += 1) {
      const l: CartLine[] = Array.from({ length: 1 + (i % 5) }, (_, j) => ({ productId: `p${j}`, name: `کالا ${j}`, priceToman: (i * 137 + j * 1000) % 900000, qty: 1 + ((i + j) % 3) }));
      const totals = calculateTotals(l, { discountPercent: i % 30, shippingToman: i % 2 ? 35000 : 0, freeShippingThreshold: 400000 });
      expect(totals.total).toBeGreaterThanOrEqual(0);
      expect(totals.total).toBe(totals.subtotal - totals.discount + totals.shipping);
      if (totals.total <= 0) continue;
      const { order, payment } = createOrder(`o${i}`, totals.total, 'g1', i);
      const res = applyPaymentResult(order, payment, { status: statuses[i % 3], receiptCode: i % 3 === 0 ? `R${i}` : undefined, now: i + 1 });
      expect(res.order.status).toBe(statuses[i % 3] === 'paid' ? 'paid' : statuses[i % 3]);
      expect(res.order.payments).toHaveLength(1);
      expect(buildOwnerReport([res.order]).rows[0].orderId).toBe(`o${i}`);
    }
  });
});
