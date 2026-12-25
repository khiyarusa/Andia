import { useEffect, useMemo, useState } from 'react';
import sourceSnapshot from '../generated/android-source.json';
import buildReport from '../generated/build-report.json';
import { Icon } from './Icon';
import { buildStoreZip } from '../lib/zip';
import '../styles/export.css';

interface SourceSnapshot {
  files: Record<string, string>;
  binaryFiles: string[];
}

interface DoctorCheck {
  id: string;
  title: string;
  status: string;
  detail: string;
  version: string | null;
  path: string | null;
}

interface BuildReport {
  artifact: string;
  artifactPath: string;
  sizeBytes: number;
  sha256: string;
  versionName: string;
  versionCode: number;
  packageId: string;
  appNameFa: string;
  signing: string;
  permissions: string[];
  dependencies: string[];
  buildMs: number;
  tested: boolean;
  builtAtMs: number;
  doctor?: DoctorCheck[];
}

const snapshot = sourceSnapshot as unknown as SourceSnapshot;
const report = buildReport as unknown as BuildReport;

function formatBytesFa(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  const text = mb >= 1 ? mb.toFixed(1).replace('.', '٫') : (bytes / 1024).toFixed(0);
  const unit = mb >= 1 ? 'مگابایت' : 'کیلوبایت';
  return `${text.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])} ${unit}`;
}

function formatDateFa(ms: number): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms));
  } catch {
    return '—';
  }
}

const TABS: { id: 'code' | 'apk' | 'doctor'; label: string }[] = [
  { id: 'code', label: 'کد Kotlin' },
  { id: 'apk', label: 'APK و بیلد' },
  { id: 'doctor', label: 'Doctor' },
];

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'code' | 'apk' | 'doctor'>('code');
  const files = useMemo(() => Object.keys(snapshot.files).sort(), []);
  const defaultFile =
    files.find((f) => f.endsWith('/Screens.kt')) ??
    files.find((f) => f.endsWith('AppState.kt')) ??
    files[0] ??
    '';
  const [selectedFile, setSelectedFile] = useState(defaultFile);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const code = snapshot.files[selectedFile] ?? '';

  const copyCode = async () => {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied('کد کپی شد.');
    } catch {
      setCopied('کپی در این محیط ممکن نشد؛ متن را دستی انتخاب کن.');
    }
  };

  const downloadSource = () => {
    const zip = buildStoreZip(files.map((path) => ({ path, content: snapshot.files[path] })));
    const blob = new Blob([zip as unknown as BlobPart], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'andia-shop-source.zip';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setCopied('کد منبع آماده شد. فونت و تصاویر در صدور کامل نسخه‌ی دسکتاپ کنار فایل‌ها می‌آیند.');
  };

  const doctorChecks: DoctorCheck[] = report.doctor ?? [];

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="export-dialog" role="dialog" aria-modal="true" aria-label="خروجی و بیلد" data-testid="export-dialog">
        <header className="export-head">
          <div>
            <strong>خروجی و بیلد</strong>
            <span>کد Kotlin/Compose، APK دیباگ و وضعیت ابزارها</span>
          </div>
          <div className="export-tabs" role="tablist" aria-label="بخش‌های خروجی">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? 'export-tab active' : 'export-tab'}
                onClick={() => setTab(t.id)}
                data-testid={`export-tab-${t.id}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button type="button" className="icon-btn" aria-label="بستن خروجی" onClick={onClose} data-testid="export-close">
            <Icon name="close" size={18} />
          </button>
        </header>

        {tab === 'code' && (
          <div className="export-body code-layout" data-testid="export-code-panel">
            <aside className="source-files" aria-label="فایل‌های پروژه‌ی اندروید">
              <span className="source-files-title">{files.length} فایل متنی + {snapshot.binaryFiles.length} فایل دودویی</span>
              {files.map((path) => (
                <button
                  key={path}
                  type="button"
                  className={selectedFile === path ? 'source-file active' : 'source-file'}
                  onClick={() => setSelectedFile(path)}
                  title={path}
                  data-testid={`source-file-${path.split('/').pop()}`}
                >
                  <span dir="ltr">{path.split('/').pop()}</span>
                  <small dir="ltr">{path.includes('/generated/') ? 'generated' : path.split('/')[0]}</small>
                </button>
              ))}
            </aside>
            <section className="code-pane">
              <div className="code-toolbar">
                <code dir="ltr">{selectedFile}</code>
                <div className="code-actions">
                  <button type="button" className="mini-btn" onClick={() => void copyCode()} data-testid="copy-code">
                    کپی کد
                  </button>
                  <button type="button" className="export-btn mini-primary" onClick={downloadSource} data-testid="download-source">
                    <Icon name="download" size={15} />
                    دانلود کد منبع
                  </button>
                </div>
              </div>
              <pre className="code-view" dir="ltr" data-testid="code-view">
                <code>{code}</code>
              </pre>
              <p className="export-note">
                کد تولیدشده قطعی است؛ هر صفحه و جزء IR یک Composable خوانا دارد و کد دست‌نویس در پوشه‌ی{' '}
                <code dir="ltr">custom/</code> جدا می‌ماند. فونت و تصاویر در صدور کامل پروژه کنار کد می‌آیند.
              </p>
            </section>
          </div>
        )}

        {tab === 'apk' && (
          <div className="export-body apk-layout" data-testid="export-apk-panel">
            <div className="apk-hero">
              <div className="apk-icon" aria-hidden="true">
                <Icon name="output" size={26} />
              </div>
              <div className="apk-title">
                <strong>{report.appNameFa}</strong>
                <span>
                  نسخه‌ی {report.versionName} ({report.versionCode}) · {report.packageId}
                </span>
              </div>
              <span className={report.tested ? 'apk-badge tested' : 'apk-badge'}>
                {report.tested ? 'تست‌شده روی شبیه‌ساز' : 'ساخته‌شده'}
              </span>
            </div>

            <div className="apk-grid">
              <div className="apk-stat">
                <span>حجم APK</span>
                <strong data-testid="apk-size">{formatBytesFa(report.sizeBytes)}</strong>
              </div>
              <div className="apk-stat">
                <span>نوع امضا</span>
                <strong>دیباگ — مخصوص تست و نصب مستقیم</strong>
              </div>
              <div className="apk-stat">
                <span>زمان بیلد</span>
                <strong>{formatDateFa(report.builtAtMs)}</strong>
              </div>
              <div className="apk-stat">
                <span>مجوزهای اپ</span>
                <strong data-testid="apk-permissions">
                  {report.permissions.length === 0 ? 'بدون مجوز اضافه' : report.permissions.join('، ')}
                </strong>
              </div>
            </div>

            <div className="apk-card">
              <strong>نتیجه‌ی تست خروجی</strong>
              <p>
                {report.tested
                  ? 'APK روی شبیه‌ساز نصب شد، اجرای اول بدون کرش بود و مسیر اصلی خرید از خانه تا جزئیات کالا، سبد، فرم سفارش و ثبت موفق سفارش خودکار طی شد.'
                  : 'این بیلد هنوز روی شبیه‌ساز تست نشده است.'}
              </p>
              <div className="apk-checks">
                {['بیلد موفق', 'نصب روی شبیه‌ساز', 'اجرای اول بدون کرش', 'مسیر خرید تا ثبت سفارش'].map((item) => (
                  <span key={item} className={report.tested ? 'apk-check ok' : 'apk-check'}>
                    <Icon name="check" size={12} />
                    {item}
                  </span>
                ))}
              </div>
            </div>

            <div className="apk-card">
              <strong>وابستگی‌ها و کد</strong>
              <ul className="apk-deps" dir="ltr">
                {report.dependencies.map((dep) => (
                  <li key={dep}>{dep}</li>
                ))}
              </ul>
              <p className="export-note">
                فایل <code dir="ltr">{report.artifact}</code> با هش{' '}
                <code dir="ltr">{report.sha256.slice(0, 16)}…</code> — بدون WebView، بدون ران‌تایم مفسر و بدون کتابخانه‌ی اضافه.
              </p>
            </div>

            <div className="apk-actions">
              <a className="export-btn" href="/andia-shop-debug.apk" download={report.artifact} data-testid="download-apk">
                <Icon name="download" size={16} />
                دریافت APK دیباگ
              </a>
              <span className="apk-build-note">
                بیلد محلی مدیریت‌شده در نسخه‌ی دسکتاپ: Doctor ابزارها را بررسی می‌کند و هر دانلود فقط با
                رضایت تو، با نمایش حجم و منبع، در کش نگه داشته می‌شود.
              </span>
            </div>
          </div>
        )}

        {tab === 'doctor' && (
          <div className="export-body doctor-layout" data-testid="export-doctor-panel">
            <div className="doctor-intro">
              <strong>Doctor — آماده‌باش ابزارهای بیلد</strong>
              <p>
                قبل از هر بیلد، JDK، Gradle قفل‌شده، Android SDK و کش بررسی می‌شوند. اگر چیزی نبود، اول حجم و
                منبع نشان داده می‌شود و بدون رضایت تو هیچ دانلودی شروع نمی‌شود.
              </p>
            </div>
            <ul className="doctor-list">
              {doctorChecks.map((check) => (
                <li key={check.id} className="doctor-item" data-testid={`doctor-${check.id}`}>
                  <span className={check.status === 'ok' ? 'doctor-status ok' : 'doctor-status'}>
                    {check.status === 'ok' ? <Icon name="check" size={12} /> : '!'}
                  </span>
                  <div>
                    <strong>
                      {check.title}
                      {check.version ? <em> · {check.version}</em> : null}
                    </strong>
                    <p>{check.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="doctor-card">
              <strong>خطای Gradle، به زبان ساده</strong>
              <p>
                اگر ساخت اپ خطا بخورد، Andia متن خام Gradle را به پیام کوتاه فارسی با محل مشکل نگاشت می‌کند:
                مثلاً «Android SDK پیدا نشد» با راهنمای Doctor، یا «کد برنامه کامپایل نشد» با اشاره به
                صفحه یا منطق برنامه. متن خام فقط در بخش جزئیات برای برنامه‌نویس می‌ماند و خطوط حاوی راز حذف می‌شوند.
              </p>
            </div>
          </div>
        )}
      </div>
      {copied && (
        <div className="export-toast" role="status" data-testid="export-toast">
          {copied}
        </div>
      )}
    </div>
  );
}
