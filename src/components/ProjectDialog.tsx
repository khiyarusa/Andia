import { useMemo, useState } from 'react';
import type { ProjectIr } from '../ir/types';
import {
  ProjectStore,
  diffProjects,
  exportBundleText,
  type ProjectMeta,
} from '../project/store';
import { importProjectText } from '../migration/migrate';
import { Icon } from './Icon';

export function ProjectDialog({
  ir,
  meta,
  store,
  onClose,
  onReplace,
  onToast,
}: {
  ir: ProjectIr;
  meta: ProjectMeta | null;
  store: ProjectStore;
  onClose: () => void;
  onReplace: (ir: ProjectIr) => void;
  onToast: (msg: string) => void;
}) {
  const [tab, setTab] = useState<'overview' | 'checkpoints' | 'transfer'>('overview');
  const [cpName, setCpName] = useState('');
  const [exportText, setExportText] = useState('');
  const [importText, setImportText] = useState('');
  const [report, setReport] = useState<string>('');
  const [compareIds, setCompareIds] = useState<[string | null, string | null]>([null, null]);
  const [diffView, setDiffView] = useState<string[]>([]);
  const checkpoints = store.checkpoints();
  const recents = store.recents();
  const recovery = useMemo(() => store.recover(), [store]);
  const currentFingerprint = meta?.fingerprint ?? '';

  const saveNow = () => {
    const m = store.save(ir);
    onToast(`ذخیره شد: ${m.name} · ${m.pages} صفحه`);
  };

  const makeCheckpoint = () => {
    const cp = store.saveCheckpoint(ir, cpName || `چک‌پوینت ${checkpoints.length + 1}`, false);
    setCpName('');
    onToast(`چک‌پوینت «${cp.name}» ساخته شد.`);
  };

  const restore = (id: string) => {
    const cp = store.getCheckpoint(id);
    if (!cp) return;
    onToast(`پروژه به چک‌پوینت «${cp.name}» برگشت.`);
    onReplace(cp.ir);
    onClose();
  };

  const compare = () => {
    const a = compareIds[0] ? store.getCheckpoint(compareIds[0]) : null;
    const b = compareIds[1] ? store.getCheckpoint(compareIds[1]) : null;
    if (!a || !b) {
      setDiffView(['برای مقایسه دو چک‌پوینت را انتخاب کن.']);
      return;
    }
    const diff = diffProjects(a.ir, b.ir);
    setDiffView(
      diff.length
        ? diff.slice(0, 40).map((d) => `${d.title}: ${d.before ?? '—'} ← ${d.after ?? '—'}`)
        : ['دو چک‌پوینت یکسان‌اند.'],
    );
  };

  const doExport = () => {
    try {
      const text = exportBundleText(ir);
      setExportText(text);
      onToast('بسته‌ی پروژه آماده شد؛ بدون راز و کلید.');
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'صادر کردن انجام نشد.');
    }
  };

  const doImport = (text: string) => {
    try {
      const res = importProjectText(text, { store, currentIr: ir });
      setReport(
        `${res.summary}${res.report.steps.length ? ` · مهاجرت از نسخه‌ی ${res.report.fromVersion} به ${res.report.toVersion}` : ''}${res.checkpointId ? ' · چک‌پوینت قبل از واردکردن گرفته شد' : ''}`,
      );
      onReplace(res.ir);
      onToast(res.kind === 'template' ? 'قالب وارد و اعمال شد.' : 'پروژه وارد شد.');
    } catch (e) {
      setReport(e instanceof Error ? e.message : 'وارد کردن انجام نشد.');
      onToast('فایل سالم نبود؛ چیزی تغییر نکرد.');
    }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="project-dialog" role="dialog" aria-modal="true" aria-label="پروژه‌ها" data-testid="project-dialog">
        <header className="project-dialog-head">
          <div>
            <strong>پروژه</strong>
            <span className="project-dialog-sub">
              {meta ? `${meta.name} · ${meta.pages} صفحه · ${meta.components} جزء` : ir.app.nameFa}
            </span>
          </div>
          <button type="button" className="mini-btn" onClick={onClose} data-testid="project-close">
            بستن
          </button>
        </header>

        <div className="project-tabs" role="tablist">
          {(
            [
              ['overview', 'ذخیره و بازیابی'],
              ['checkpoints', 'چک‌پوینت‌ها'],
              ['transfer', 'صادر و وارد'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? 'project-tab active' : 'project-tab'}
              onClick={() => setTab(id)}
              data-testid={`project-tab-${id}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="project-body">
          {tab === 'overview' && (
            <>
              <div className="project-row">
                <span>وضعیت ذخیره</span>
                <strong>
                  {recovery.recovered
                    ? 'از نسخه‌ی موقت بعد از قطع ناگهانی بازیابی شد'
                    : meta
                      ? 'ذخیره‌ی اتمیک سالم'
                      : 'هنوز ذخیره نشده'}
                </strong>
              </div>
              <div className="project-actions">
                <button type="button" className="export-btn" onClick={saveNow} data-testid="project-save">
                  <Icon name="check" size={15} />
                  ذخیره‌ی همین حالا
                </button>
                {recovery.recovered && recovery.ir && (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => onReplace(recovery.ir as ProjectIr)}
                    data-testid="project-recover"
                  >
                    بازگرداندن نسخه‌ی موقت
                  </button>
                )}
              </div>
              <h4>پروژه‌های اخیر</h4>
              {recents.length === 0 ? (
                <p className="project-empty">هنوز پروژه‌ای ذخیره نشده؛ با دکمه‌ی بالا شروع کن.</p>
              ) : (
                <ul className="project-list">
                  {recents.map((r) => (
                    <li key={r.id}>
                      <span>{r.meta.name}</span>
                      <small>{r.meta.components} جزء</small>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {tab === 'checkpoints' && (
            <>
              <div className="project-actions">
                <input
                  className="project-input"
                  value={cpName}
                  onChange={(e) => setCpName(e.target.value)}
                  placeholder="نام چک‌پوینت (اختیاری)"
                  data-testid="project-cp-name"
                />
                <button type="button" className="export-btn" onClick={makeCheckpoint} data-testid="project-cp-add">
                  گرفتن چک‌پوینت
                </button>
              </div>
              {checkpoints.length === 0 ? (
                <p className="project-empty">چک‌پوینتی نیست. قبل از تغییرهای بزرگ یکی بگیر تا راحت برگردی.</p>
              ) : (
                <ul className="project-cp-list">
                  {checkpoints.map((cp) => (
                    <li key={cp.id} className={currentFingerprint === cp.fingerprint ? 'active' : ''}>
                      <div>
                        <strong>{cp.name}</strong>
                        <small>
                          {cp.pages} صفحه · {cp.fingerprint.slice(0, 8)}
                          {cp.auto ? ' · خودکار' : ''}
                        </small>
                      </div>
                      <div className="project-cp-actions">
                        <button
                          type="button"
                          className={compareIds[0] === cp.id ? 'mini-btn active' : 'mini-btn'}
                          onClick={() => setCompareIds([cp.id, compareIds[1]])}
                          data-testid={`project-cp-a-${cp.id}`}
                        >
                          از
                        </button>
                        <button
                          type="button"
                          className={compareIds[1] === cp.id ? 'mini-btn active' : 'mini-btn'}
                          onClick={() => setCompareIds([compareIds[0], cp.id])}
                          data-testid={`project-cp-b-${cp.id}`}
                        >
                          تا
                        </button>
                        <button
                          type="button"
                          className="mini-btn"
                          onClick={() => restore(cp.id)}
                          data-testid={`project-cp-restore-${cp.id}`}
                        >
                          برگرداندن
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="mini-btn" onClick={compare} data-testid="project-cp-compare">
                مقایسه‌ی چک‌پوینت‌های انتخاب‌شده
              </button>
              {diffView.length > 0 && (
                <ul className="project-diff" data-testid="project-diff">
                  {diffView.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {tab === 'transfer' && (
            <>
              <h4>صادر کردن پروژه</h4>
              <p className="project-hint">یک فایل JSON قابل کپی و بکاپ؛ هیچ کلید و رمزی در آن نیست.</p>
              <div className="project-actions">
                <button type="button" className="export-btn" onClick={doExport} data-testid="project-export">
                  <Icon name="download" size={15} />
                  ساخت بسته‌ی پروژه
                </button>
                {exportText && (
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => {
                      navigator.clipboard?.writeText(exportText).catch(() => undefined);
                      onToast('بسته کپی شد.');
                    }}
                  >
                    کپی
                  </button>
                )}
              </div>
              {exportText && (
                <textarea
                  className="project-text"
                  readOnly
                  value={exportText}
                  aria-label="بسته‌ی صادرشده"
                  data-testid="project-export-text"
                />
              )}
              <h4>وارد کردن پروژه</h4>
              <div className="project-actions">
                <input
                  type="file"
                  accept="application/json,.json"
                  aria-label="انتخاب فایل بسته‌ی پروژه"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) doImport(await file.text());
                  }}
                />
              </div>
              <textarea
                className="project-text"
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="یا متن بسته‌ی پروژه را اینجا بچسبان…"
                aria-label="متن بسته‌ی پروژه"
                data-testid="project-import-text"
              />
              <button
                type="button"
                className="export-btn"
                disabled={!importText.trim()}
                onClick={() => doImport(importText)}
                data-testid="project-import"
              >
                وارد کردن و اعمال
              </button>
              {report && (
                <p className="project-report" data-testid="project-report">
                  {report}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
