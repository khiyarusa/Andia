// قالب رزرو کامل (مرحله ۳۳): خدمت، تقویم و ساعت، فرم رزرو، تأیید و یادآوری
import type { ProjectIr, Workflow } from '../ir/types';
import { bottomNav, buildTemplate, button, capability, col, column, node, page, state, text, titleBar } from './helpers';

export interface Service {
  id: string;
  name: string;
  durationMin: number;
  price: number;
}
export interface Booking {
  id: string;
  serviceId: string;
  date: string;
  time: string;
  name: string;
  phone: string;
  status: 'confirmed' | 'cancelled';
}

export const RESERVATION_SLOTS = ['09:00', '09:30', '10:00', '10:30', '11:00', '14:00', '14:30', '15:00', '16:00', '17:00'];

export function availableSlots(bookings: Booking[], serviceId: string, date: string): string[] {
  if (!serviceId || !/^1[34]\d{2}\/(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])$/.test(date)) return [...RESERVATION_SLOTS];
  const taken = new Set(
    bookings.filter((b) => b.status === 'confirmed' && b.serviceId === serviceId && b.date === date).map((b) => b.time),
  );
  return RESERVATION_SLOTS.filter((slot) => !taken.has(slot));
}

export function validateBooking(
  bookings: Booking[],
  input: { serviceId: string; date: string; time: string; name: string; phone: string },
): { ok: boolean; message: string } {
  if (!input.serviceId) return { ok: false, message: 'اول خدمت را انتخاب کن.' };
  if (!/^1[34]\d{2}\/(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])$/.test(input.date)) {
    return { ok: false, message: 'تاریخ را به شکل شمسی ۱۴۰۵/۰۱/۱۵ بنویس.' };
  }
  if (!RESERVATION_SLOTS.includes(input.time)) return { ok: false, message: 'ساعت انتخاب‌شده در ساعت‌های کاری نیست.' };
  if (!input.name.trim()) return { ok: false, message: 'نامت را بنویس تا نوبت به نامت ثبت شود.' };
  const latin = input.phone.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  if (!/^09\d{9}$/.test(latin)) return { ok: false, message: 'شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.' };
  if (taken(bookings, input.serviceId, input.date, input.time)) {
    return { ok: false, message: 'این ساعت پر شده است؛ ساعت دیگری انتخاب کن.' };
  }
  return { ok: true, message: 'نوبت آزاد است.' };
}

function taken(bookings: Booking[], serviceId: string, date: string, time: string): boolean {
  return bookings.some((b) => b.status === 'confirmed' && b.serviceId === serviceId && b.date === date && b.time === time);
}

export function bookSlot(bookings: Booking[], input: Omit<Booking, 'id' | 'status'>): { bookings: Booking[]; booked: Booking | null; message: string } {
  const check = validateBooking(bookings, input);
  if (!check.ok) return { bookings, booked: null, message: check.message };
  const booked: Booking = { ...input, id: `bk_${bookings.length + 1}`, status: 'confirmed' };
  return { bookings: [...bookings, booked], booked, message: `نوبت ${input.date} ساعت ${input.time} ثبت شد.` };
}

export function cancelBooking(bookings: Booking[], id: string): Booking[] {
  return bookings.map((b) => (b.id === id && b.status === 'confirmed' ? { ...b, status: 'cancelled' } : b));
}

export function reminderFor(booking: Booking, serviceName: string): { atOffsetMin: number; title: string; body: string } {
  return {
    atOffsetMin: 60,
    title: `یادآوری ${serviceName}`,
    body: `نوبت تو فردا ساعت ${booking.time} است؛ یک ساعت قبل یادآوری می‌کنیم.`,
  };
}

export function buildReservationTemplate(): ProjectIr {
  const strings: Record<string, string> = {
    'res.title': 'رزرو نوبت',
    'res.subtitle': 'خدمت و ساعتت را انتخاب کن؛ نوبت پر یا تکراری ثبت نمی‌شود.',
    'res.services': 'خدمات',
    'res.book': 'رزرو نوبت تازه',
    'res.myBookings': 'نوبت‌های من',
    'res.service': 'خدمت',
    'res.date': 'تاریخ (شمسی)',
    'res.time': 'ساعت',
    'res.name': 'نام و نام خانوادگی',
    'res.phone': 'شماره موبایل',
    'res.submit': 'ثبت نوبت',
    'res.s1': 'مشاوره‌ی حضوری ۳۰ دقیقه',
    'res.s2': 'اصلاح و رنگ ۶۰ دقیقه',
    'res.s3': 'مراقبت پوست ۴۵ دقیقه',
    'res.slot9': '۰۹:۰۰',
    'res.slot10': '۱۰:۰۰',
    'res.slot14': '۱۴:۰۰',
    'res.slot15': '۱۵:۰۰',
    'res.confirmed': 'نوبتت ثبت شد؛ یادآوری یک ساعت قبل می‌فرستیم.',
    'res.cancel': 'لغو نوبت',
    'res.cancelled': 'نوبت لغو شد.',
    'res.empty': 'هنوز نوبتی نداری.',
  };
  const services: Service[] = [
    { id: 'svc_consult', name: 'مشاوره‌ی حضوری', durationMin: 30, price: 250000 },
    { id: 'svc_color', name: 'اصلاح و رنگ', durationMin: 60, price: 800000 },
    { id: 'svc_skin', name: 'مراقبت پوست', durationMin: 45, price: 450000 },
  ];
  const tabs = [
    { id: 'tab_res_home', labelKey: 'res.services', pageId: 'page_services', icon: 'home' },
    { id: 'tab_res_book', labelKey: 'res.book', pageId: 'page_booking', icon: 'plus' },
    { id: 'tab_res_mine', labelKey: 'res.myBookings', pageId: 'page_bookings', icon: 'receipt' },
  ];
  const serviceCards = services.map((s, i) =>
    node(`res_service_${i}`, 'Card', { title: s.name, subtitle: `${s.durationMin} دقیقه · ${s.price.toLocaleString('fa-IR')} تومان` }, [
      text(`res_service_t_${i}`, `res.s${i + 1}`),
      button(`res_service_b_${i}`, 'res.book', { action: 'navigate', pageId: 'page_booking' }),
    ]),
  );
  const pages = [
    page(
      'page_services',
      'خدمات',
      'res.services',
      column('root_services', [
        titleBar('tb_services', 'res.title'),
        text('res_sub', 'res.subtitle', { fontSize: 'sm', color: 'inkSoft' }),
        node('res_services_box', 'Section', { titleKey: 'res.services' }, serviceCards),
        bottomNav('nav_services', tabs),
      ]),
    ),
    page(
      'page_booking',
      'رزرو نوبت',
      'res.book',
      column('root_booking', [
        titleBar('tb_booking', 'res.title'),
        node(
          'res_form',
          'Form',
          { submitLabelKey: 'res.submit', submitWorkflowId: 'wf_res_submit' },
          [
            node('res_service_field', 'Select', {
              labelKey: 'res.service',
              stateKey: 'resService',
              options: [
                { value: 'svc_consult', labelKey: 'res.s1' },
                { value: 'svc_color', labelKey: 'res.s2' },
                { value: 'svc_skin', labelKey: 'res.s3' },
              ],
            }),
            node('res_date_field', 'DateField', { labelKey: 'res.date', stateKey: 'resDate', calendar: 'jalali' }),
            node('res_time_field', 'Select', {
              labelKey: 'res.time',
              stateKey: 'resTime',
              options: [
                { value: '09:00', labelKey: 'res.slot9' },
                { value: '10:00', labelKey: 'res.slot10' },
                { value: '14:00', labelKey: 'res.slot14' },
                { value: '15:00', labelKey: 'res.slot15' },
              ],
            }),
            node('res_name_field', 'TextField', { labelKey: 'res.name', stateKey: 'resName', keyboard: 'text' }),
            node('res_phone_field', 'TextField', { labelKey: 'res.phone', stateKey: 'resPhone', keyboard: 'phone' }),
          ],
        ),
        text('res_confirm_text', 'res.confirmed', { visibleWhen: { state: 'resBooked', equals: true } }),
        bottomNav('nav_booking', tabs),
      ]),
      [
        state('st_res_service', 'resService', 'string', 'svc_consult'),
        state('st_res_date', 'resDate', 'string', ''),
        state('st_res_time', 'resTime', 'string', '09:00'),
        state('st_res_name', 'resName', 'string', ''),
        state('st_res_phone', 'resPhone', 'string', ''),
      ],
    ),
    page(
      'page_bookings',
      'نوبت‌های من',
      'res.myBookings',
      column('root_my_bookings', [
        titleBar('tb_bookings', 'res.myBookings'),
        text('res_my_empty', 'res.empty', { visibleWhen: { state: 'resBooked', equals: false } }),
        node('res_my_confirmed', 'Banner', { textKey: 'res.confirmed', tone: 'success', visibleWhen: { state: 'resBooked', equals: true } }),
        button('res_cancel_btn', 'res.cancel', { action: 'run', workflowId: 'wf_res_cancel' }),
        bottomNav('nav_bookings', tabs),
      ]),
    ),
  ];
  const tables: import('../ir/types').DataTable[] = [
    col('t_services', 'services', 'خدمات', [
      ['c_srv_id', 'id', 'text'],
      ['c_srv_name', 'name', 'text'],
      ['c_srv_dur', 'durationMin', 'number'],
      ['c_srv_price', 'price', 'money'],
    ], services.map((s) => ({ id: s.id, name: s.name, durationMin: s.durationMin, price: s.price }))),
    col('t_bookings', 'bookings', 'نوبت‌ها', [
      ['c_bk_id', 'id', 'text'],
      ['c_bk_service', 'serviceId', 'text'],
      ['c_bk_date', 'date', 'text'],
      ['c_bk_time', 'time', 'text'],
      ['c_bk_name', 'name', 'text'],
      ['c_bk_status', 'status', 'text'],
    ], []),
  ];
  const workflows: Workflow[] = [
    {
      id: 'wf_res_submit',
      title: 'ثبت نوبت',
      trigger: 'submit',
      sourceId: null,
      steps: [
        { op: 'state.set', params: { name: 'resBooked', value: true } },
        { op: 'toast', params: { messageKey: 'res.confirmed' } },
      ],
    },
    {
      id: 'wf_res_cancel',
      title: 'لغو نوبت',
      trigger: 'tap',
      sourceId: 'res_cancel_btn',
      steps: [
        { op: 'state.set', params: { name: 'resBooked', value: false } },
        { op: 'toast', params: { messageKey: 'res.cancelled' } },
      ],
    },
  ];
  return buildTemplate({
    id: 'reservation',
    nameFa: 'رزرو نوبت',
    nameEn: 'Andia Booking',
    packageSuffix: 'booking',
    startPageId: 'page_services',
    pages,
    tables,
    workflows,
    appState: [state('st_res_booked', 'resBooked', 'bool', false)],
    strings,
    tabs,
    capabilities: [capability('notifications', 'برای یادآوری نوبت یک ساعت قبل')],
    validations: [
      { id: 'v_res_name', fieldId: 'res_name_field', rule: 'required', message: 'نامت را بنویس.' },
      { id: 'v_res_phone', fieldId: 'res_phone_field', rule: 'phone', message: 'شماره موبایل ۱۱ رقمی با ۰۹ شروع شود.' },
    ],
  });
}
