import type { DiffEntry } from '../ir/types';

export interface ConfirmRequest {
  title: string;
  reasons: string[];
  diff: DiffEntry[];
}

const KIND_FA: Record<string, string> = {
  added: 'اضافه',
  removed: 'حذف',
  changed: 'تغییر',
};

export function ConfirmDialog({
  request,
  onConfirm,
  onCancel,
}: {
  request: ConfirmRequest;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <div className="confirm-dialog" role="dialog" aria-modal="true" aria-label="تأیید تغییر" data-testid="confirm-dialog">
        <header>
          <span className="confirm-icon" aria-hidden="true">
            !
          </span>
          <div>
            <strong>{request.title}</strong>
            <p>این تغییر با تأیید تو انجام می‌شود و بعدش هم می‌شود برگرداند.</p>
          </div>
        </header>
        {request.reasons.length > 0 && (
          <ul className="confirm-reasons">
            {request.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {request.diff.length > 0 && (
          <div className="confirm-diff">
            <span className="confirm-diff-title">تغییرهایی که قرار است انجام شود</span>
            <ul>
              {request.diff.slice(0, 12).map((d, i) => (
                <li key={`${d.path}-${i}`} className={`diff-${d.kind}`}>
                  <span className="diff-kind">{KIND_FA[d.kind] ?? d.kind}</span>
                  <span className="diff-title">{d.title}</span>
                  {(d.before || d.after) && (
                    <span className="diff-values">
                      {d.before && <del>{d.before}</del>}
                      {d.before && d.after && <span> ← </span>}
                      {d.after && <ins>{d.after}</ins>}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {request.diff.length > 12 && <span className="diff-more">و {request.diff.length - 12} تغییر دیگر</span>}
          </div>
        )}
        <footer>
          <button type="button" className="confirm-cancel" onClick={onCancel} data-testid="confirm-cancel">
            نه، لغو کن
          </button>
          <button type="button" className="confirm-ok" onClick={onConfirm} data-testid="confirm-ok">
            تأیید و اعمال
          </button>
        </footer>
      </div>
    </div>
  );
}
