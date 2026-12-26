// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CommandBus } from '../src/ir/bus';
import { validateIr } from '../src/ir/validate';
import { RESERVATION_SLOTS, availableSlots, bookSlot, buildReservationTemplate, cancelBooking, reminderFor, validateBooking } from '../src/templates/reservation';
import { summaryOf } from '../src/templates/helpers';
import shop from '../src/generated/shop-template.json';
import type { ProjectIr } from '../src/ir/types';

describe('قالب رزرو (مرحله ۳۳)', () => {
  it('قالب کامل روی IR معتبر است و با Command Bus اعمال و برگشت می‌شود', () => {
    const ir = buildReservationTemplate();
    expect(validateIr(ir)).toEqual([]);
    expect(summaryOf(ir).pages).toBe(3);
    expect(ir.data.tables.length).toBe(2);
    expect(ir.pages.some((p) => p.id === 'page_booking')).toBe(true);
    const bus = new CommandBus(JSON.parse(JSON.stringify(shop)) as ProjectIr);
    // جایگزینی با خود قالب روی Bus مجاز است و Diff و Undo دارد
    const before = JSON.stringify(bus.state);
    const res = bus.applyTransaction({ title: 'اعمال قالب رزرو', actor: 'template', commands: [{ type: 'projectReplace', ir }] }, { confirmed: true });
    expect(res.diff.length).toBeGreaterThan(0);
    bus.undo('human');
    expect(JSON.stringify(bus.state)).toBe(before);
  });

  it('قرارداد: جلوگیری از رزرو تکراری و ساعت پر، لغو و یادآوری', () => {
    const input = { serviceId: 'svc_consult', date: '1405/01/15', time: '09:00', name: 'سارا محمدی', phone: '۰۹۱۲۱۲۳۴۵۶۷' };
    expect(validateBooking([], input)).toEqual({ ok: true, message: 'نوبت آزاد است.' });
    const first = bookSlot([], input);
    expect(first.booked?.status).toBe('confirmed');
    expect(availableSlots(first.bookings, 'svc_consult', '1405/01/15')).not.toContain('09:00');
    expect(availableSlots(first.bookings, 'svc_consult', '1405/01/15').length).toBe(RESERVATION_SLOTS.length - 1);
    const duplicate = bookSlot(first.bookings, input);
    expect(duplicate.booked).toBeNull();
    expect(duplicate.message).toContain('پر شده');
    expect(availableSlots(first.bookings, 'svc_color', '1405/01/15')).toContain('09:00');
    const cancelled = cancelBooking(first.bookings, first.booked!.id);
    expect(availableSlots(cancelled, 'svc_consult', '1405/01/15')).toContain('09:00');
    expect(reminderFor(first.booked!, 'مشاوره').atOffsetMin).toBe(60);
    expect(reminderFor(first.booked!, 'مشاوره').body).toContain('09:00');
  });

  it('خطاها: تاریخ و ساعت و موبایل مرزی رد می‌شوند', () => {
    const base = { serviceId: 'svc_consult', date: '1405/01/15', time: '09:00', name: 'علی', phone: '09121234567' };
    for (const bad of [
      { ...base, serviceId: '' },
      { ...base, date: '2026-01-01' },
      { ...base, date: '1405/13/40' },
      { ...base, time: '03:00' },
      { ...base, name: '   ' },
      { ...base, phone: '123' },
      { ...base, phone: '08121234567' },
    ]) {
      expect(validateBooking([], bad).ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it('ویژگی‌محور: ۵۱۲ رزرو تصادفی بدون تداخل و با ظرفیت درست', () => {
    for (let i = 0; i < 512; i += 1) {
      const date = `1405/${String(1 + (i % 12)).padStart(2, '0')}/${String(1 + (i % 28)).padStart(2, '0')}`;
      const serviceId = ['svc_consult', 'svc_color', 'svc_skin'][i % 3];
      const time = RESERVATION_SLOTS[i % RESERVATION_SLOTS.length];
      const input = { serviceId, date, time, name: `کاربر ${i}`, phone: `0912${String(1000000 + i).slice(-7)}` };
      let bookings = [] as ReturnType<typeof bookSlot>['bookings'];
      for (let k = 0; k < 3; k += 1) {
        const res = bookSlot(bookings, input);
        if (k === 0) {
          expect(res.booked).not.toBeNull();
          bookings = res.bookings;
        } else {
          expect(res.booked).toBeNull();
          expect(res.bookings).toHaveLength(1);
        }
      }
      const slots = availableSlots(bookings, serviceId, date);
      expect(slots).not.toContain(time);
      expect(slots.length).toBe(RESERVATION_SLOTS.length - 1);
      expect(slots.every((s) => RESERVATION_SLOTS.includes(s))).toBe(true);
    }
  });
});
