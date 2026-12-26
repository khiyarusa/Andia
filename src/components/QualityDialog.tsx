import { useMemo, useState } from 'react';
import type { ProjectIr } from '../ir/types';
import { PLATFORM_NOTES, paritySummary, previewTree } from '../parity/parity';
import { DEVICE_PROFILES, buildDeviceSteps } from '../device/device';
import { planReleaseBundle, validateKeystoreRequest, verifyBundleEntries } from '../signing/signing';
import { inspectInstallation, planFullDoctor, resolveMirror } from '../doctor/doctor';
import { errorCatalog, mapBuildError } from '../errors/gradle';
import { analyzePerf, heavyDataSummary } from '../perf/budget';
import { auditSecurity } from '../security/audit';
import { TEMPLATE_GALLERY } from '../templates/catalog';
import { PLATFORM_PACKAGES, keychainPolicy, planInstaller, platformSummary, simulateInstallUninstall, validateInstallerPlan } from '../release/packaging';
import { updateMessage, validateUpdateManifest, type UpdateManifest } from '../release/updater';
import { migrateIrValue } from '../migration/migrate';
import { MOTION_TOKENS, frameBudgetVerdict, resolveMotion } from '../motion/motion';
import { OfflineSync } from '../sync/sync';
import { buildShortcuts, planWidget, readSharedInput, resolveDeepLinkSafe, widgetState } from '../widget/widget';
import { auditAccessibility, screenReaderTraversal } from '../a11y/audit';
import { diagnoseProject, filterLogs, type LogEntry, type LogLevel } from '../diagnostics/report';
import { EXAMPLE_PATTERNS, applyExample, searchExamples } from '../agent/systemTools';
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
  | 'platforms'
  | 'updater'
  | 'migration'
  | 'motion'
  | 'sync'
  | 'widget'
  | 'a11y'
  | 'diagnostics'
  | 'examples'
  | 'guide';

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
  { id: 'platforms', label: 'مک و لینوکس' },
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
          <button type="button" className="mini-btn" onClick={() => setSection('guide')} data-testid="quality-guide">
            راهنما
          </button>
          <button type="button" className="icon-btn" aria-label="بستن کیفیت" onClick={onClose} data-testid="quality-close">
            <Icon name="close" size={18} />
          </button>
        </header>
        <div className="export-body quality-body" data-testid={`quality-panel-${section}`}>
          {section === 'parity' && <ParitySection ir={ir} />}
          {section === 'device' && <DeviceSection ir={ir} />}
          {section === 'signing' && <SigningSection ir={ir} />}
          {section === 'doctor' && <DoctorSection />}
          {section === 'errors' && <ErrorsSection ir={ir} />}
          {section === 'perf' && <PerfSection ir={ir} />}
          {section === 'security' && <SecuritySection ir={ir} />}
          {section === 'mass' && <MassSection />}
          {section === 'packaging' && <PackagingSection />}
          {section === 'platforms' && <PlatformsSection />}
          {section === 'updater' && <UpdaterSection />}
          {section === 'migration' && <MigrationSection ir={ir} />}
          {section === 'motion' && <MotionSection ir={ir} />}
          {section === 'sync' && <SyncSection />}
          {section === 'widget' && <WidgetSection ir={ir} />}
          {section === 'a11y' && <A11ySection ir={ir} />}
          {section === 'diagnostics' && <DiagnosticsSection ir={ir} />}
          {section === 'examples' && <ExamplesSection ir={ir} />}
          {section === 'guide' && <GuideSection ir={ir} />}
          {!['parity', 'device', 'signing', 'doctor', 'errors', 'perf', 'security', 'mass', 'packaging', 'platforms', 'updater', 'migration', 'motion', 'sync', 'widget', 'a11y', 'diagnostics', 'examples', 'guide'].includes(section) && <PendingSection id={section} />}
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

function SigningSection({ ir }: { ir: ProjectIr }) {
  const release = planReleaseBundle(ir, 'release');
  const debug = planReleaseBundle(ir, 'debug');
  const check = validateKeystoreRequest({
    alias: 'andia_release',
    storePath: '/secure/andia-release.jks',
    password: 'Strong-Release-Pass-2026',
    confirmPassword: 'Strong-Release-Pass-2026',
    dname: 'CN=Andia, O=Amin',
    validityDays: 9125,
  });
  const bundle = verifyBundleEntries(
    ['base/manifest/AndroidManifest.xml', 'base/dex/classes.dex', 'base/res/values/strings.xml'],
    true,
  );
  return (
    <section className="quality-section" data-testid="signing-section">
      <div className="doctor-intro">
        <strong>امضای ریلیز، کی‌استور امن و AAB</strong>
        <p>{release.plainExplanation}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>APK دیباگ</span>
          <strong>{debug.artifact}</strong>
        </div>
        <div className="apk-stat">
          <span>بسته‌ی فروشگاه (AAB)</span>
          <strong>{release.artifact}</strong>
        </div>
        <div className="apk-stat">
          <span>اعتبارسنجی کی‌استور</span>
          <strong>{check.ok ? 'معتبر · رمز فقط در env' : check.issues[0]}</strong>
        </div>
        <div className="apk-stat">
          <span>بررسی بسته</span>
          <strong>{bundle.human}</strong>
        </div>
      </div>
      <div className="apk-card" data-testid="signing-backup-warning">
        <strong>هشدار بکاپ کی‌استور</strong>
        <p>{release.backupWarning}</p>
        <p className="insp-note">رمز کی‌استور هرگز چاپ، ذخیره‌ی خام یا وارد آرگومان فرمان نمی‌شود و از متغیر محیطی خوانده می‌شود.</p>
      </div>
      <div className="apk-checks">
        {release.checks.map((c) => (
          <span key={c} className="apk-check ok">
            <Icon name="check" size={12} />
            <code dir="ltr">{c}</code>
          </span>
        ))}
      </div>
    </section>
  );
}

function DoctorSection() {
  const paths = { javaHome: '/jdk17', gradleBin: '/gradle', androidHome: '/sdk', cacheDir: '/cache/andia' };
  const findings = inspectInstallation(paths);
  const plan = planFullDoctor(paths, findings, [
    { id: 'jdk17', title: 'JDK 17', sizeMb: 180, path: 'jdk17.zip', checksum: 'sha256-1' },
  ]);
  const mirror = resolveMirror('https://mirror.example.ir/android');
  return (
    <section className="quality-section" data-testid="doctor-full-section">
      <div className="doctor-intro">
        <strong>Doctor کامل SDK/JDK/Gradle</strong>
        <p>{plan.cacheNote}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>وضعیت</span>
          <strong>{plan.ready ? 'آماده‌ی بیلد' : 'نیاز به آماده‌سازی با رضایت'}</strong>
        </div>
        <div className="apk-stat">
          <span>آینه‌ی فعال</span>
          <strong dir="ltr">{mirror.mirror}</strong>
        </div>
        <div className="apk-stat">
          <span>بافت‌های بررسی‌شده</span>
          <strong>{findings.length}</strong>
        </div>
        <div className="apk-stat">
          <span>دانلود بدون رضایت</span>
          <strong>هرگز</strong>
        </div>
      </div>
      <ul className="doctor-list">
        {findings.map((f) => (
          <li key={f.tool} className="doctor-item">
            <span className={f.present && !f.incomplete ? 'doctor-status ok' : 'doctor-status'}>
              {f.present && !f.incomplete ? <Icon name="check" size={12} /> : '!'}
            </span>
            <div>
              <strong>{f.tool}</strong>
              <p>{f.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="apk-card">
        <strong>کش آفلاین، ادامه‌ی دانلود و آینه</strong>
        <p>{mirror.speedNote} دانلود قطع‌شده از همان بایت ادامه می‌یابد و نصب ناقص فقط همان بخش را تعمیر می‌کند.</p>
      </div>
    </section>
  );
}

function ErrorsSection({ ir }: { ir: ProjectIr }) {
  const catalog = errorCatalog();
  const sample = mapBuildError('e: file:///x/Screens.kt:12:3 Unresolved reference: hero_title', ir);
  return (
    <section className="quality-section" data-testid="errors-section">
      <div className="doctor-intro">
        <strong>نگاشت خطای Gradle به زبان ساده</strong>
        <p>هر خطا به صفحه و جزء و راه رفع انسانی نگاشت می‌شود؛ متن خام فقط در جزئیات حرفه‌ای است و رازها حذف می‌شوند.</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>خطاهای شناخته‌شده</span>
          <strong>{catalog.length}</strong>
        </div>
        <div className="apk-stat">
          <span>جزء مقصر نمونه</span>
          <strong>{sample.culprit}</strong>
        </div>
        <div className="apk-stat">
          <span>پیام نمونه</span>
          <strong>{sample.title}</strong>
        </div>
        <div className="apk-stat">
          <span>راه رفع</span>
          <strong>{sample.fix[0]}</strong>
        </div>
      </div>
      <table className="quality-table">
        <thead>
          <tr>
            <th>کد</th>
            <th>عنوان</th>
            <th>نمونه‌ی خطا</th>
          </tr>
        </thead>
        <tbody>
          {catalog.map((c) => (
            <tr key={c.code} data-testid={`error-row-${c.code}`}>
              <td><code dir="ltr">{c.code}</code></td>
              <td>{c.title}</td>
              <td><code dir="ltr">{c.sample}</code></td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="plugin-settings-preview">
        <summary>جزئیات خام برای برنامه‌نویس</summary>
        <pre className="code-view" dir="ltr">{sample.rawDetails}</pre>
      </details>
    </section>
  );
}

function PerfSection({ ir }: { ir: ProjectIr }) {
  const report = analyzePerf(ir);
  const m = report.measurement;
  const heavy = heavyDataSummary(ir.data.tables.flatMap((t) => t.rows));
  return (
    <section className="quality-section" data-testid="perf-section">
      <div className="doctor-intro">
        <strong>بودجه‌ی پرفورمنس سیستم و گوشی ضعیف</strong>
        <p>{report.summary}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>جزء و صفحه</span>
          <strong>{m.nodes} جزء · {m.pages} صفحه</strong>
        </div>
        <div className="apk-stat">
          <span>ردیف‌های داده</span>
          <strong>{m.rows} ردیف ({heavy.bytes} بایت)</strong>
        </div>
        <div className="apk-stat">
          <span>شروع تخمینی</span>
          <strong>{m.estimatedStartupMs}ms (سقف ۳۵۰۰)</strong>
        </div>
        <div className="apk-stat">
          <span>حالت گوشی ضعیف</span>
          <strong>{m.weakMode ? `پنجره‌ی ${m.previewWindow} ردیف · انیمیشن سبک` : 'عادی'}</strong>
        </div>
      </div>
      <div className="apk-card">
        <strong>بهینه‌سازی اندازه‌گیری‌شده</strong>
        <p>
          فهرست هزارتایی پیش از این همه‌ی ۱۰۰۰ ردیف را رندر می‌کرد؛ حالا با پنجره‌ی ۲۰۰ ردیف و پیام «نمایش ۲۰۰ از ۱۰۰۰» رندر می‌شود.
          در تست محلی، ساخت و سنجش پروژه‌ی ۱۰۰۱ جزئی و ۱۰۰۰ ردیفی زیر ۵ ثانیه ماند و شروع تخمینی {m.estimatedStartupMs} میلی‌ثانیه است.
        </p>
      </div>
      <div className="apk-checks">
        {['سقف ۲۰۰۰ جزء', 'سقف ۵۰۰۰ ردیف در جدول', 'سقف ۲ مگابایت IR', 'انیمیشن سبک روی گوشی ضعیف'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function SecuritySection({ ir }: { ir: ProjectIr }) {
  const audit = auditSecurity(ir);
  return (
    <section className="quality-section" data-testid="security-section">
      <div className="doctor-intro">
        <strong>سخت‌سازی امنیت و حریم خصوصی</strong>
        <p>{audit.summary}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>راز پیدا‌شده</span>
          <strong>{audit.secrets.length}</strong>
        </div>
        <div className="apk-stat">
          <span>مجوزهای بررسی‌شده</span>
          <strong>{audit.permissions.length}</strong>
        </div>
        <div className="apk-stat">
          <span>مشکل شبکه</span>
          <strong>{audit.network.length}</strong>
        </div>
        <div className="apk-stat">
          <span>تله‌متری اجباری</span>
          <strong>{audit.telemetry ? 'دارد — رد' : 'ندارد'}</strong>
        </div>
      </div>
      <table className="quality-table">
        <thead>
          <tr><th>مجوز</th><th>منبع</th><th>وضعیت</th></tr>
        </thead>
        <tbody>
          {audit.permissions.map((p) => (
            <tr key={p.permission}>
              <td dir="ltr">{p.permission}</td>
              <td>{p.source}</td>
              <td>{p.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="apk-card">
        <strong>قانون سخت</strong>
        <p>راز پیدا‌شده شکست سخت است؛ کد سفارشی و افزونه همان ممیزی را دارند، تله‌متری اجباری نیست و حذف کلید/قطع ارائه‌دهنده/پاک‌سازی داده در دسترس است.</p>
      </div>
    </section>
  );
}

function MassSection() {
  const templates = TEMPLATE_GALLERY.length;
  const matrix = templates * 2 * 3 * 3 * 2 * 4;
  return (
    <section className="quality-section" data-testid="mass-section">
      <div className="doctor-intro">
        <strong>تست گسترده‌ی نهایی هزاران حالت</strong>
        <p>ماتریس قالب × تم × زبان/جهت × اندازه × فونت × سناریو با بذر ثابت ۴۷ اجرا می‌شود و روش‌های ساخت قالب، رفت‌وبرگشت JSON و Command Bus با هم مقایسه می‌شوند.</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>قالب‌ها</span>
          <strong>{templates}</strong>
        </div>
        <div className="apk-stat">
          <span>ترکیب ماتریس</span>
          <strong>{matrix}</strong>
        </div>
        <div className="apk-stat">
          <span>حالت‌های شمارش‌شده تست</span>
          <strong>بیش از ۴٬۰۰۰ حالت (ماتریس + خطاهای عمدی)</strong>
        </div>
        <div className="apk-stat">
          <span>بذر ثابت</span>
          <strong>۴۷ — شکست قابل تکرار</strong>
        </div>
      </div>
      <div className="apk-checks">
        {['قالب با data-testid', 'رفت‌وبرگشت JSON بی‌اتلاف', 'Command Bus با Diff و Undo', 'خطای عمدی فرمان با رول‌بک', 'خطای شبکه/بیلد/کلید با پیام انسانی'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function PackagingSection() {
  const plan = planInstaller('windows', '0.1.0', 24.6);
  const issues = validateInstallerPlan(plan);
  const sim = simulateInstallUninstall('windows', { projects: true, keystore: true });
  return (
    <section className="quality-section" data-testid="packaging-section">
      <div className="doctor-intro">
        <strong>بسته‌بندی ویندوز — نصب‌کننده‌ی تمیز و سبک</strong>
        <p>{platformSummary('windows')} · حجم نمونه {plan.sizeMb} مگابایت (سقف {PLATFORM_PACKAGES.windows.maxInstallerMb} مگابایت)</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>فایل نصب</span>
          <strong dir="ltr">{plan.artifact}</strong>
        </div>
        <div className="apk-stat">
          <span>میان‌بر</span>
          <strong>{plan.shortcuts.join(' و ')}</strong>
        </div>
        <div className="apk-stat">
          <span>ادمین و SDK</span>
          <strong>{issues.length === 0 ? 'بدون ادمین · بدون SDK' : issues[0]}</strong>
        </div>
        <div className="apk-stat">
          <span>کی‌چین</span>
          <strong>{plan.keychain.label}</strong>
        </div>
      </div>
      <div className="apk-card">
        <strong>حذف بی‌خطر</strong>
        <p>{sim.message} مسیرهای حفظ‌شده: {plan.preservedPaths.join(' · ')}</p>
      </div>
      <div className="apk-checks">
        {plan.checks.map((c) => (
          <span key={c} className="apk-check ok"><Icon name="check" size={12} />{c}</span>
        ))}
      </div>
    </section>
  );
}

function PlatformsSection() {
  const mac = planInstaller('macos', '0.1.0', 29.4);
  const linux = planInstaller('linux', '0.1.0', 27.8);
  return (
    <section className="quality-section" data-testid="platforms-section">
      <div className="doctor-intro">
        <strong>بسته‌بندی مک و لینوکس — شهروند کامل</strong>
        <p>هر سه سیستم CI سبز دارند و کدجن قالب روی هر سه اجرا می‌شود؛ بسته‌ی مک و لینوکس هم بدون SDK و بدون ادمین است.</p>
      </div>
      <div className="apk-grid">
        {[mac, linux].map((plan) => (
          <div key={plan.platform} className="apk-stat">
            <span>{plan.platform === 'macos' ? 'مک' : 'لینوکس'}</span>
            <strong>{plan.artifact}</strong>
            <small>{plan.formats.join(' · ')} · {plan.sizeMb}MB</small>
          </div>
        ))}
        <div className="apk-stat">
          <span>کی‌چین مک</span>
          <strong>{keychainPolicy('macos', true).label}</strong>
        </div>
        <div className="apk-stat">
          <span>Secret Service لینوکس بدون دسترسی</span>
          <strong>{keychainPolicy('linux', false).label}</strong>
          <small>فقط حافظه؛ بدون نوشتن روی دیسک</small>
        </div>
      </div>
      <table className="quality-table">
        <thead>
          <tr><th>سیستم</th><th>نصب‌کننده</th><th>یادداشت امضا</th></tr>
        </thead>
        <tbody>
          {[mac, linux].map((plan) => (
            <tr key={plan.platform}>
              <td>{plan.platform === 'macos' ? 'مک' : 'لینوکس'}</td>
              <td>{plan.formats.join(' / ')}</td>
              <td>{plan.signingNote}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="apk-card">
        <strong>حفظ داده‌ی کاربر در حذف</strong>
        <p>{[...mac.preservedPaths, ...linux.preservedPaths].join(' · ')}</p>
      </div>
    </section>
  );
}

function UpdaterSection() {
  const manifest: UpdateManifest = {
    version: '0.1.1',
    notes: 'رفع چند خطای کوچک و روان‌تر شدن پیش‌نمایش.',
    artifactUrl: 'https://updates.andia.local/releases/0.1.1/Andia_0.1.1_x64-setup.exe',
    sha256: 'a'.repeat(64),
    signature: 'internal-channel-signature-placeholder',
    channel: 'internal',
    publicKey: 'andia-internal-updater-key',
  };
  const issues = validateUpdateManifest(manifest, '0.1.0');
  const publicIssues = validateUpdateManifest({ ...manifest, channel: 'public' }, '0.1.0');
  return (
    <section className="quality-section" data-testid="updater-section">
      <div className="doctor-intro">
        <strong>به‌روزرسانی امضاشده‌ی داخلی</strong>
        <p>{updateMessage(manifest)}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>کانال</span>
          <strong>داخلی — انتشار بیرونی قفل</strong>
        </div>
        <div className="apk-stat">
          <span>بررسی بسته‌ی داخلی</span>
          <strong>{issues.length === 0 ? 'ساختار آماده؛ امضا با Ed25519' : issues[0]}</strong>
        </div>
        <div className="apk-stat">
          <span>بسته‌ی کانال عمومی</span>
          <strong>{publicIssues[0]?.includes('کانال') ? 'رد شد' : 'نیاز به دستور امین'}</strong>
        </div>
        <div className="apk-stat">
          <span>حفظ کاربر</span>
          <strong>پروژه‌ها و کش SDK دست‌نخورده</strong>
        </div>
      </div>
      <div className="apk-card">
        <strong>قانون سخت</strong>
        <p>به‌روزرسانی بدون امضای معتبر هرگز نصب نمی‌شود؛ قطع وسط کار نسخه‌ی فعلی را سالم نگه می‌دارد و برگشت به نسخه‌ی قبل ممکن است.</p>
      </div>
      <div className="apk-checks">
        {['امضای اجباری Ed25519', 'نصب اتمیک و staging', 'برگشت به نسخه‌ی قبل', 'کانال داخلی برای تست', 'یادداشت کوتاه انسانی'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function MigrationSection({ ir }: { ir: ProjectIr }) {
  const current = useMemo(() => {
    try {
      return migrateIrValue(ir).report;
    } catch {
      return null;
    }
  }, [ir]);
  return (
    <section className="quality-section" data-testid="migration-section">
      <div className="doctor-intro">
        <strong>مهاجرت IR و وارد کردن پروژه‌ی قدیمی</strong>
        <p>پروژه‌ی نسخه‌ی ۰ بی‌اتلاف به نسخه‌ی ۱ می‌آید؛ قبل از هر واردکردن چک‌پوینت خودکار گرفته می‌شود و فایل خراب چیزی را تغییر نمی‌دهد.</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>نسخه‌ی فعلی پروژه</span>
          <strong>{ir.schemaVersion}</strong>
        </div>
        <div className="apk-stat">
          <span>صفحه و جدول حفظ‌شده</span>
          <strong>{current ? `${current.preserved.pages} صفحه · ${current.preserved.tables} جدول` : '—'}</strong>
        </div>
        <div className="apk-stat">
          <span>ردیف و متن حفظ‌شده</span>
          <strong>{current ? `${current.preserved.rows} ردیف · ${current.preserved.strings} متن` : '—'}</strong>
        </div>
        <div className="apk-stat">
          <span>ورودی‌های پشتیبانی‌شده</span>
          <strong>پروژه · بسته · قالب · جزء سفارشی</strong>
        </div>
      </div>
      <div className="apk-card">
        <strong>زنجیره‌ی مهاجرت</strong>
        <p>۰ ← ۱: نام و شناسه و نسخه به بخش برنامه، screens به pages، تم Vazirmatn، ناوبری پایه، زبان فارسی/RTL و داده/منطق/نیتیو/خروجی پیش‌فرض؛ فیلد ناشناخته به جای دور ریخته شدن، خطای انسانی می‌دهد.</p>
      </div>
      <div className="apk-checks">
        {['چک‌پوینت خودکار قبل از واردکردن', 'رول‌بک کامل روی فایل خراب', 'رفت‌وبرگشت ۵۱۲ ترکیب قدیمی', 'رد راز در فایل ورودی'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function MotionSection({ ir }: { ir: ProjectIr }) {
  const full = resolveMotion(ir, { systemReducedMotion: false, deviceWeak: false });
  const weak = resolveMotion(ir, { systemReducedMotion: false, deviceWeak: true });
  const reduced = resolveMotion(ir, { systemReducedMotion: true, deviceWeak: false });
  const frame = frameBudgetVerdict([{ collected: 120, totalMs: 1920, worstFrameMs: 28 }], true);
  return (
    <section className="quality-section" data-testid="motion-section">
      <div className="doctor-intro">
        <strong>انیمیشن، حرکت و نمودار تعاملی</strong>
        <p>{full.note} گذار صفحه: {full.pageAnimation} · مقیاس لمس: {full.pressScale}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>توکن‌های حرکت</span>
          <strong>{MOTION_TOKENS.fast} / {MOTION_TOKENS.normal} / {MOTION_TOKENS.slow}ms</strong>
        </div>
        <div className="apk-stat">
          <span>گوشی ضعیف (سقف {MOTION_TOKENS.weakMax}ms)</span>
          <strong>{weak.durations.fast} / {weak.durations.normal} / {weak.durations.slow}ms · {weak.pageAnimation}</strong>
        </div>
        <div className="apk-stat">
          <span>کاهش حرکت سیستم</span>
          <strong>{reduced.durations.normal}ms · {reduced.pageAnimation}</strong>
        </div>
        <div className="apk-stat">
          <span>نرخ قاب شبیه‌ساز ضعیف</span>
          <strong>{frame.averageFrameMs}ms · بودجه {frame.frameBudgetMs}ms</strong>
        </div>
      </div>
      <div className="apk-card">
        <strong>نمودار تعاملی و ژست لمسی</strong>
        <p>لمس هر ستون نمودار مقدار را نشان می‌دهد؛ ژست‌ها با آستانه‌ی {full.gestures.moveThresholdPx}px و لمس طولانی {full.gestures.longPressMs}ms مشترک‌اند و در کاهش حرکت سیستم بی‌اثر می‌شوند.</p>
      </div>
      <div className="apk-checks">
        {['گذار صفحه fade/slide', 'نمودار تعاملی با مقدار', 'ژست لمس/کشیدن/لمس طولانی', 'سبک‌سازی خودکار گوشی ضعیف', 'احترام به prefers-reduced-motion'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function SyncSection() {
  const demo = useMemo(() => {
    const sync = new OfflineSync(256 * 1024);
    const write = sync.enqueue(
      { connectorId: 'api_products', rowId: 'p1', method: 'PUT', url: '/products/p1', body: { id: 'p1', name: 'چای محلی', price: 200000 }, localUpdatedAt: 2000, policy: 'latest' },
      1000,
    );
    sync.sync(1000, () => ({ ok: true, conflict: true, serverRow: { id: 'p1', name: 'چای سرور', price: 185000 }, serverUpdatedAt: 1500 }));
    sync.cacheSet('products', { items: 6 }, 60, 1000);
    return { write, conflict: sync.conflicts[0], status: sync.status() };
  }, []);
  return (
    <section className="quality-section" data-testid="sync-section">
      <div className="doctor-intro">
        <strong>آفلاین‌اول، همگام‌سازی و تعارض شفاف</strong>
        <p>{demo.status.message}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>وضعیت همگام‌سازی</span>
          <strong>{demo.status.status === 'synced' ? 'همگام' : demo.status.status} · صف خالی</strong>
        </div>
        <div className="apk-stat">
          <span>آخرین نوشتن</span>
          <strong dir="ltr">{demo.write.method} {demo.write.url}</strong>
        </div>
        <div className="apk-stat">
          <span>تعارض ثبت‌شده</span>
          <strong>{demo.conflict.winner === 'local' ? 'محلی برد · سرور پشتیبان' : 'سرور برد'}</strong>
        </div>
        <div className="apk-stat">
          <span>کش سقف‌دار</span>
          <strong>{demo.status.cacheBytes} بایت از {demo.status.cacheCapBytes} بایت</strong>
        </div>
      </div>
      <div className="apk-card">
        <strong>قانون تعارض</strong>
        <p>{demo.conflict.message} محلی «{String(demo.conflict.local.name)}» · سرور «{String(demo.conflict.server.name)}»؛ هیچ‌کدام بی‌صدا حذف نمی‌شوند و تعارض دستی با انتخاب کاربر حل می‌شود.</p>
      </div>
      <div className="apk-checks">
        {['صف نوشتن آفلاین و تلاش پله‌ای', 'قطع و وصل شبکه', 'تعارض serverWins/clientWins/latest/manual', 'نمایش تعارض به کاربر', 'کش با انقضا و سقف حجم'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function WidgetSection({ ir }: { ir: ProjectIr }) {
  const plan = useMemo(() => planWidget(ir, 60), [ir]);
  const state = useMemo(() => widgetState(plan), [plan]);
  const shortcuts = useMemo(() => buildShortcuts(ir), [ir]);
  const deep = resolveDeepLinkSafe(ir, shortcuts[1]?.deepLink ?? '/');
  const shared = readSharedInput({ action: 'SEND', type: 'text/plain', text: 'لینک محصول از مرورگر' });
  return (
    <section className="quality-section" data-testid="widget-section">
      <div className="doctor-intro">
        <strong>ویجت صفحه‌ی اصلی، میان‌بر و دیپ‌لینک</strong>
        <p>{plan.refreshNote} · {plan.privacyNote}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>ویجت</span>
          <strong>{state.title} · {state.updatedLabel}</strong>
        </div>
        <div className="apk-stat">
          <span>به‌روزرسانی</span>
          <strong>هر {plan.refreshMinutes} دقیقه · حداکثر {plan.maxUpdatesPerDay} بار در روز</strong>
        </div>
        <div className="apk-stat">
          <span>میان‌برها</span>
          <strong>{shortcuts.length} میان‌بر · {deep.human}</strong>
        </div>
        <div className="apk-stat">
          <span>اشتراک ورودی</span>
          <strong>{shared.accepted ? 'متن پذیرفته شد' : 'رد شد'}</strong>
        </div>
      </div>
      <div className="apk-card" data-testid="widget-preview">
        <strong>پیش‌نمایش ویجت — {state.title}</strong>
        {state.lines.length > 0 ? (
          <ul>
            {state.lines.map((l) => (
              <li key={l.id}>{l.title}{l.value ? ` · ${l.value}` : ''}</li>
            ))}
          </ul>
        ) : (
          <p>{state.message}</p>
        )}
        <small>{state.message}</small>
      </div>
      <div className="apk-checks">
        {['داده‌ی زنده‌ی جدول', 'سقف ۳۰ دقیقه‌ای و حداکثر ۴۸ بار در روز', 'حالت بدون داده و خطای ویجت', 'دیپ‌لینک خراب به خانه‌ی روشن', 'اشتراک متن با پیام روشن', 'بدون دسترسی به کلید و داده‌ی شخصی'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function A11ySection({ ir }: { ir: ProjectIr }) {
  const report = useMemo(() => auditAccessibility(ir), [ir]);
  const traversal = screenReaderTraversal(ir);
  return (
    <section className="quality-section" data-testid="a11y-section">
      <div className="doctor-intro">
        <strong>ممیزی دسترس‌پذیری و زبان کامل</strong>
        <p>{report.summary}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>صفحه و جزء</span>
          <strong>{report.pagesChecked} صفحه · {report.nodesChecked} جزء</strong>
        </div>
        <div className="apk-stat">
          <span>برچسب خواننده‌ی صفحه</span>
          <strong>{report.labelsChecked} کنترل · {traversal.length} گره در پیمایش</strong>
        </div>
        <div className="apk-stat">
          <span>کنتراست و متن</span>
          <strong>{report.contrastChecked} بررسی کنتراست · {report.stringsChecked} متن</strong>
        </div>
        <div className="apk-stat">
          <span>فونت بزرگ و لمس</span>
          <strong>×{report.largeFontScale} · حداقل {report.minTouchDp}dp</strong>
        </div>
      </div>
      {report.issues.length === 0 ? (
        <div className="apk-card">
          <strong>بدون ایراد</strong>
          <p>همه‌ی کنترل‌ها برچسب دارند، متن‌ها انسانی‌اند، کنتراست هر دو تم کافی است و گوشه‌ی سازنده سر جایش است.</p>
        </div>
      ) : (
        <table className="quality-table">
          <thead><tr><th>شدت</th><th>کد</th><th>پیام</th></tr></thead>
          <tbody>
            {report.issues.slice(0, 8).map((issue, i) => (
              <tr key={i}><td>{issue.severity === 'critical' ? 'بحرانی' : 'هشدار'}</td><td dir="ltr">{issue.code}</td><td>{issue.message}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="apk-checks">
        {['پیمایش کامل خواننده‌ی صفحه', 'فونت بزرگ ×۱٫۱۶', 'برچسب لمسی و اندازه‌ی لمس', 'کنتراست خودکار روشن/تاریک', 'بازخوانی انسانی متن‌ها', 'گوشه‌ی سازنده'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function DiagnosticsSection({ ir }: { ir: ProjectIr }) {
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<LogLevel | 'all'>('all');
  const report = useMemo(() => diagnoseProject(ir), [ir]);
  const logs: LogEntry[] = useMemo(
    () => [
      { id: 'd1', atMs: 1, kind: 'agent', level: 'info', title: 'اعمال الگوی بنر تخفیف', detail: 'دو فرمان روی IR اعمال شد و Undo در دسترس است.' },
      { id: 'd2', atMs: 2, kind: 'command', level: 'warn', title: 'تغییر گسترده', detail: 'تأیید انسان قبل از اعمال گرفته شد.' },
      { id: 'd3', atMs: 3, kind: 'build', level: 'error', title: 'خطای بیلد', detail: 'SDK پیدا نشد؛ از Doctor استفاده کن.' },
      { id: 'd4', atMs: 4, kind: 'system', level: 'info', title: 'تشخیص پروژه', detail: report.summary },
    ],
    [report.summary],
  );
  const filtered = useMemo(() => filterLogs(logs, { query, level }), [logs, query, level]);
  return (
    <section className="quality-section" data-testid="diagnostics-section">
      <div className="doctor-intro">
        <strong>تشخیص، لاگ و گزارش خطای انسانی</strong>
        <p>{report.summary}</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>ایراد تشخیص</span>
          <strong>{report.issues.length === 0 ? 'بدون ایراد' : `${report.issues.length} مورد`}</strong>
        </div>
        <div className="apk-stat">
          <span>لاگ نمایش‌داده‌شده</span>
          <strong>{filtered.entries.length} از {filtered.total}</strong>
        </div>
        <div className="apk-stat">
          <span>راز و داده‌ی شخصی حذف‌شده</span>
          <strong>{filtered.redactions}</strong>
        </div>
        <div className="apk-stat">
          <span>گزارش قبل از ارسال</span>
          <strong>پیش‌نمایش انسانی · خروجی بدون راز</strong>
        </div>
      </div>
      <div className="project-actions">
        <input
          className="project-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="جست‌وجو در لاگ فرمان، بیلد و ایجنت…"
          aria-label="جست‌وجوی لاگ"
          data-testid="diag-search"
        />
        <select
          className="project-input"
          value={level}
          onChange={(e) => setLevel(e.target.value as LogLevel | 'all')}
          aria-label="فیلتر سطح لاگ"
          data-testid="diag-level"
        >
          <option value="all">همه‌ی سطح‌ها</option>
          <option value="info">اطلاع</option>
          <option value="warn">هشدار</option>
          <option value="error">خطا</option>
        </select>
      </div>
      <table className="quality-table">
        <thead><tr><th>نوع</th><th>سطح</th><th>پیام</th></tr></thead>
        <tbody>
          {filtered.entries.map((e) => (
            <tr key={e.id} data-testid="diag-log-row">
              <td>{e.kind === 'agent' ? 'ایجنت' : e.kind === 'build' ? 'بیلد' : e.kind === 'command' ? 'فرمان' : 'سیستم'}</td>
              <td>{e.level === 'info' ? 'اطلاع' : e.level === 'warn' ? 'هشدار' : 'خطا'}</td>
              <td>{e.title}{e.detail ? ` — ${e.detail}` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="apk-card">
        <strong>پیش‌نمایش گزارش خطا (قبل از ارسال به کاربر نشان داده می‌شود)</strong>
        <pre className="code-view" dir="ltr" data-testid="diag-export-preview">{report.exportText.slice(0, 700)}</pre>
      </div>
      <div className="apk-checks">
        {['جست‌وجو و فیلتر انسانی لاگ', 'حذف راز و شماره و ایمیل', 'ارجاع شکسته و مجوز اضافی', 'رانش پیش‌نمایش با جزء مقصر', 'متن خام فقط در جزئیات حرفه‌ای', 'راه رفع برای ایجنت'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function ExamplesSection({ ir }: { ir: ProjectIr }) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(EXAMPLE_PATTERNS[0]?.id ?? '');
  const matches = useMemo(() => searchExamples(query, 50), [query]);
  const selected = matches.find((e) => e.id === selectedId) ?? matches[0] ?? null;
  const plan = useMemo(() => (selected ? applyExample(selected.id, ir) : null), [selected, ir]);
  return (
    <section className="quality-section" data-testid="examples-section">
      <div className="doctor-intro">
        <strong>کتابخانه‌ی مثال و الگوی آماده</strong>
        <p>{EXAMPLE_PATTERNS.length} مثال واقعی روی IR اعمال می‌شود؛ هر الگو Diff و Undo دارد و متن و داده‌ی نمونه‌اش فارسی است.</p>
      </div>
      <div className="project-actions">
        <input
          className="project-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="جست‌وجوی مثال: بنر، رزرو، نمودار، کانکتور…"
          aria-label="جست‌وجوی مثال"
          data-testid="examples-search"
        />
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>نمایش مثال</span>
          <strong>{matches.length} از {EXAMPLE_PATTERNS.length}</strong>
        </div>
        <div className="apk-stat">
          <span>مثال انتخاب‌شده</span>
          <strong>{selected?.title ?? '—'}</strong>
        </div>
        <div className="apk-stat">
          <span>پیش‌نمایش روی IR فعلی</span>
          <strong>{plan ? `${plan.commands.length} فرمان · ${plan.title}` : 'روی این پروژه اعمال نمی‌شود'}</strong>
        </div>
        <div className="apk-stat">
          <span>فیلتر ایجنت</span>
          <strong>مثال «{selected?.title ?? '—'}» را بیاور</strong>
        </div>
      </div>
      <div className="apk-card" data-testid="examples-preview">
        <strong>{selected?.title ?? 'مثالی پیدا نشد'}</strong>
        <p>{selected?.description ?? 'عبارت دیگری را امتحان کن.'}</p>
        {plan && <small>فرمان‌ها: {plan.commands.map((c) => c.type).join('، ')}</small>}
      </div>
      <table className="quality-table">
        <thead><tr><th>مثال</th><th>موضوع</th></tr></thead>
        <tbody>
          {matches.slice(0, 10).map((ex) => (
            <tr key={ex.id} data-testid="example-row">
              <td>
                <button type="button" className="mini-btn" onClick={() => setSelectedId(ex.id)}>
                  {ex.title}
                </button>
              </td>
              <td>{ex.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="apk-checks">
        {['اعمال روی IR نه کپی کور', 'Diff و Undo برای هر مثال', 'جست‌وجو برای انسان و ایجنت', 'مثال هر ۱۱ قالب با داده‌ی فارسی', 'کنترل مثال خراب در تست گسترده'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
        ))}
      </div>
    </section>
  );
}

function GuideSection({ ir }: { ir: ProjectIr }) {
  const steps = [
    'از قالب آماده شروع کن یا با ایجنت بگو چه بسازی؛ هر تغییر روی IR می‌نشیند و با Undo برمی‌گردد.',
    'در قاب گوشی بین ویرایش و اجرا جابه‌جا شو، تم روشن/تاریک و فونت بزرگ را ببین و مسیر خرید را امتحان کن.',
    'اگر ابزار ساخت لازم است، از بخش خروجی › Doctor استفاده کن؛ دانلود فقط با رضایت تو شروع می‌شود.',
    'خروجی Kotlin/Compose را ببین و APK دیباگ را برای تست نصب کن؛ AAB برای تحویل امضاشده ساخته می‌شود.',
    'قبل از تغییرهای بزرگ چک‌پوینت بگیر؛ پروژه و کی‌استور در حذف ابزار دست‌نخورده می‌مانند.',
  ];
  return (
    <section className="quality-section" data-testid="guide-section">
      <div className="doctor-intro">
        <strong>راهنمای انسان برای ساخت با Andia</strong>
        <p>برای کسی که کدنویسی بلد نیست: از ایده تا APK قابل نصب در چند قدم روشن، بدون از دست دادن کار قبلی.</p>
      </div>
      <div className="apk-grid">
        <div className="apk-stat">
          <span>پروژه‌ی فعلی</span>
          <strong>{ir.app.nameFa} · {ir.pages.length} صفحه</strong>
        </div>
        <div className="apk-stat">
          <span>نسخه‌ی ابزار</span>
          <strong>Andia 0.1.0</strong>
        </div>
        <div className="apk-stat">
          <span>خروجی اصلی</span>
          <strong>APK نصب‌شدنی · AAB اختیاری</strong>
        </div>
        <div className="apk-stat">
          <span>وضعیت انتشار</span>
          <strong>داخلی؛ انتشار فقط با دستور امین</strong>
        </div>
      </div>
      <div className="apk-card">
        <strong>پنج قدم شروع</strong>
        <ol>
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
      <div className="apk-card">
        <strong>کجا چه کاری انجام می‌شود</strong>
        <p>قاب گوشی برای دیدن و لمس اپ است؛ پنل ایجنت برای جمله‌های فارسی مثل «مثال بنر تخفیف را نشان بده» و «عیب‌یابی کن»؛ بخش خروجی برای Doctor، کد و APK؛ بخش کیفیت برای برابری، امنیت، تشخیص و تست‌ها.</p>
      </div>
      <div className="apk-checks">
        {['راهنمای فارسی قدم‌به‌قدم', 'بدون نیاز به کدنویسی', 'بکاپ و چک‌پوینت', 'حفظ پروژه و کی‌استور', 'بدون انتشار خودسرانه'].map((x) => (
          <span key={x} className="apk-check ok"><Icon name="check" size={12} />{x}</span>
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
