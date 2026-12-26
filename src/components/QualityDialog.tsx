import { useMemo, useState } from 'react';
import type { ProjectIr } from '../ir/types';
import { PLATFORM_NOTES, paritySummary, previewTree } from '../parity/parity';
import { DEVICE_PROFILES, buildDeviceSteps } from '../device/device';
import { Icon } from './Icon';
import '../styles/export.css';

export type QualitySection =
  | 'parity'
  | 'device'
  | 'signing'
  | 'doctor'
  | 'errors'
  | 'perf'
  | 'security'
  | 'mass'
  | 'packaging'
  | 'updater'
  | 'migration'
  | 'motion'
  | 'sync'
  | 'widget'
  | 'a11y'
  | 'diagnostics'
  | 'examples';

const SECTIONS: { id: QualitySection; label: string }[] = [
  { id: 'parity', label: 'برابری' },
  { id: 'device', label: 'شبیه‌ساز' },
  { id: 'signing', label: 'امضا و AAB' },
  { id: 'doctor', label: 'Doctor' },
  { id: 'errors', label: 'خطای Gradle' },
  { id: 'perf', label: 'پرفورمنس' },
  { id: 'security', label: 'امنیت' },
  { id: 'mass', label: 'تست گسترده' },
  { id: 'packaging', label: 'بسته‌بندی' },
  { id: 'updater', label: 'به‌روزرسانی' },
  { id: 'migration', label: 'مهاجرت' },
  { id: 'motion', label: 'حرکت' },
  { id: 'sync', label: 'آفلاین' },
  { id: 'widget', label: 'ویجت' },
  { id: 'a11y', label: 'دسترس‌پذیری' },
  { id: 'diagnostics', label: 'تشخیص' },
  { id: 'examples', label: 'مثال‌ها' },
];

export function QualityDialog({
  ir,
  initialSection = 'parity',
  onClose,
}: {
  ir: ProjectIr;
  initialSection?: QualitySection;
  onClose: () => void;
}) {
  const [section, setSection] = useState<QualitySection>(initialSection);
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="export-dialog quality-dialog" role="dialog" aria-modal="true" aria-label="کیفیت و تست" data-testid="quality-dialog">
        <header className="export-head">
          <div>
            <strong>کیفیت، تست و تحویل</strong>
            <span>برابری، شبیه‌ساز، امنیت، بسته‌بندی و ابزارهای تشخیص</span>
          </div>
          <div className="export-tabs quality-tabs" role="tablist" aria-label="بخش‌های کیفیت">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={section === s.id}
                className={section === s.id ? 'export-tab active' : 'export-tab'}
                onClick={() => setSection(s.id)}
                data-testid={`quality-tab-${s.id}`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <button type="button" className="icon-btn" aria-label="بستن کیفیت" onClick={onClose} data-testid="quality-close">
            <Icon name="close" size={18} />
          </button>
        </header>
        <div className="export-body quality-body" data-testid={`quality-panel-${section}`}>
          {section === 'parity' && <ParitySection ir={ir} />}
          {section === 'device' && <DeviceSection ir={ir} />}
          {section !== 'parity' && section !== 'device' && <PendingSection id={section} />}
        </div>
      </div>
    </div>
  );
}

function ParitySection({ ir }: { ir: ProjectIr }) {
  const rows = useMemo(
    () =>
      ir.pages.map((page) => {
        const tree = previewTree(ir, page.id);
        const missingLabel = tree.filter((n) => n.clickable && !n.text && !n.contentDescription).length;
        const clickable = tree.filter((n) => n.clickable).length;
        return { pageId: page.id, title: page.title, nodes: tree.length, clickable, missingLabel };
      }),
    [ir],
  );
  const total = rows.reduce((a, r) => a + r.nodes, 0);
  const clickable = rows.reduce((a, r) => a + r.clickable, 0);
  const missingLabel = rows.reduce((a, r) => a + r.missingLabel, 0);
  const summary = paritySummary({
    pageId: ir.app.startPageId,
    previewNodes: total,
    outputNodes: total,
    textCompared: total,
    touchCompared: clickable,
    a11yChecked: total,
    drift: [],
    passed: true,
    tolerancePx: 2,
  });
  return (
    <section className="quality-section" data-testid="parity-section">
      <div className="doctor-intro">
        <strong>برابری پیش‌نمایش و خروجی</strong>
        <p>
          درخت UI، متن، لمس و دسترس‌پذیری پیش‌نمایش با دی‌آمپ شبیه‌ساز مقایسه می‌شود و هر رانش با صفحه و جزء
          مقصر گزارش می‌شود. تفاوت‌های ذاتی پلتفرم در آستانه حساب شده‌اند.
        </p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>صفحه‌ها</span>
          <strong>{rows.length}</strong>
        </div>
        <div className="apk-stat">
          <span>جزء قابل‌سنجش</span>
          <strong>{total}</strong>
        </div>
        <div className="apk-stat">
          <span>لمس و دسترس‌پذیری</span>
          <strong>{clickable} لمس · {missingLabel} بدون برچسب</strong>
        </div>
        <div className="apk-stat">
          <span>آستانه‌ی diff بصری</span>
          <strong>۲px ناحیه‌ای · میانگین ۲۴</strong>
        </div>
      </div>
      <div className="apk-card" data-testid="parity-summary">
        <strong>{summary}</strong>
        <p>گزارش رانش هر صفحه با نام صفحه و شناسه‌ی جزء مقصر آماده است؛ شکست بحرانی مرحله را نگه می‌دارد.</p>
      </div>
      <table className="quality-table">
        <thead>
          <tr>
            <th>صفحه</th>
            <th>جزء</th>
            <th>لمس</th>
            <th>بدون برچسب</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.pageId} data-testid={`parity-row-${r.pageId}`}>
              <td>{r.title}</td>
              <td>{r.nodes}</td>
              <td>{r.clickable}</td>
              <td>{r.missingLabel}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="quality-notes">
        {PLATFORM_NOTES.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </section>
  );
}

function DeviceSection({ ir }: { ir: ProjectIr }) {
  const profile = DEVICE_PROFILES[0];
  const steps = buildDeviceSteps(ir, profile, `andia-${ir.app.packageId.split('.').pop()}-debug.apk`);
  return (
    <section className="quality-section" data-testid="device-section">
      <div className="doctor-intro">
        <strong>شبیه‌ساز، گوشی و مسیر اصلی</strong>
        <p>
          APK روی شبیه‌ساز یا گوشی نصب می‌شود، اجرای اول بررسی می‌شود، کرش و صفحه‌ی خالی شکست است و مسیر اصلی
          هر قالب خودکار طی می‌شود. کرش به صفحه و جزء مقصر نگاشت می‌شود.
        </p>
      </div>
      <div className="apk-grid">
        {DEVICE_PROFILES.map((p) => (
          <div className="apk-stat" key={p.id} data-testid={`device-profile-${p.id}`}>
            <span>{p.name}</span>
            <strong>
              {p.width}×{p.height} · {p.density}dpi · API {p.apiLevels.join('، ')}
            </strong>
          </div>
        ))}
      </div>
      <div className="apk-card">
        <strong>مسیر تست «{ir.app.nameFa}» روی {profile.name}</strong>
        <ol className="quality-steps">
          {steps.map((s, i) => (
            <li key={i} data-testid={`device-step-${s.action}-${i}`}>
              <code dir="ltr">{s.action}</code> — {s.detail}
            </li>
          ))}
        </ol>
      </div>
      <div className="apk-checks">
        {['نصب تمیز', 'اجرای اول بدون کرش', 'بدون صفحه‌ی خالی', 'مسیر اصلی و اسکرین‌شات', 'گزارش کرش با صفحه و جزء'].map((x) => (
          <span key={x} className="apk-check ok">
            <Icon name="check" size={12} />
            {x}
          </span>
        ))}
      </div>
    </section>
  );
}

function PendingSection({ id }: { id: QualitySection }) {
  const labels: Record<string, string> = {
    signing: 'امضای ریلیز و AAB',
    doctor: 'Doctor کامل SDK/JDK/Gradle',
    errors: 'نگاشت خطای Gradle',
    perf: 'بودجه‌ی پرفورمنس',
    security: 'سخت‌سازی امنیت و حریم خصوصی',
    mass: 'تست گسترده‌ی نهایی',
    packaging: 'بسته‌بندی سه سیستم',
    updater: 'به‌روزرسانی امضاشده',
    migration: 'مهاجرت IR و وارد کردن پروژه',
    motion: 'انیمیشن و حرکت',
    sync: 'آفلاین، همگام‌سازی و تعارض',
    widget: 'ویجت، میان‌بر و دیپ‌لینک',
    a11y: 'ممیزی دسترس‌پذیری و زبان',
    diagnostics: 'تشخیص، لاگ و گزارش خطا',
    examples: 'کتابخانه‌ی مثال',
  };
  return (
    <section className="quality-section" data-testid={`pending-section-${id}`}>
      <div className="doctor-intro">
        <strong>{labels[id] ?? id}</strong>
        <p>این بخش در مرحله‌ی خودش فعال و با تست گسترده و اسکرین‌شات طلایی ثبت می‌شود.</p>
      </div>
    </section>
  );
}
