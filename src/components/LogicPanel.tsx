import type { ProjectIr } from '../ir/types';
import { BEHAVIOR_TEMPLATES, BLOCK_CATALOG, describeStep, traceSummary } from '../logic/blocks';
import { DSL_GUIDE } from '../logic/dsl';
import { Icon } from './Icon';

export function LogicPanel({
  ir,
  selectedNodeId,
  trace,
  onApplyTemplate,
  onOpenDsl,
}: {
  ir: ProjectIr;
  selectedNodeId: string | null;
  trace: { workflowId: string; stepIndex: number; op: string; params: Record<string, any>; summary: string; timestampMs: number }[];
  onApplyTemplate: (templateId: string) => void;
  onOpenDsl?: () => void;
}) {
  return (
    <div className="logic-panel" data-testid="logic-panel">
      {onOpenDsl && (
        <section className="library-group">
          <h4>منطق با DSL تایپ‌دار</h4>
          <p className="library-intro">
            منطق پیچیده‌تر را با متن خوانا و تایپ‌دار بنویس؛ خطای نوع و ارجاع قبل از بیلد با شماره‌ی خط نشان داده
            می‌شود و راه فرار Kotlin/Compose باز است.
          </p>
          <button type="button" className="mini-btn" onClick={onOpenDsl} data-testid="open-dsl">
            باز کردن ویرایشگر DSL
          </button>
          <details className="dsl-guide">
            <summary>راهنمای ساختارها ({DSL_GUIDE.length})</summary>
            <ul>
              {DSL_GUIDE.map((g) => (
                <li key={g.structure}>
                  <code dir="ltr">{g.example}</code> — {g.description}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
      <section className="library-group">
        <h4>قالب رفتار آماده</h4>
        <p className="library-intro">
          {selectedNodeId
            ? 'روی جزء انتخاب‌شده اعمال کن؛ بعدش در بازرس و لاگ قابل تغییر و برگشت است.'
            : 'اول روی بوم یک دکمه یا جزء انتخاب کن، بعد قالب را بزن.'}
        </p>
        <div className="logic-templates">
          {BEHAVIOR_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="logic-template"
              disabled={!selectedNodeId}
              onClick={() => onApplyTemplate(tpl.id)}
              title={tpl.hint}
              data-testid={`logic-template-${tpl.id}`}
            >
              <Icon name="logic" size={16} />
              <span>
                <strong>{tpl.label}</strong>
                <small>{tpl.hint}</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="library-group">
        <h4>بلوک‌های منطق ({BLOCK_CATALOG.length})</h4>
        <ul className="logic-blocks">
          {BLOCK_CATALOG.map((b) => (
            <li key={b.op}>
              <strong>{b.label}</strong>
              <small>{b.hint}</small>
            </li>
          ))}
        </ul>
      </section>

      <section className="library-group">
        <h4>ورک‌فلوهای برنامه ({ir.logic.workflows.length})</h4>
        <ul className="logic-workflows">
          {ir.logic.workflows.map((wf) => (
            <li key={wf.id}>
              <strong>{wf.title}</strong>
              <small>{wf.trigger} · {wf.steps.length} مرحله</small>
              <ol>
                {wf.steps.map((st, i) => (
                  <li key={i}>{describeStep(st)}</li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      </section>

      <section className="library-group">
        <h4>ردیابی اجرا در حالت بازی</h4>
        <p className="logic-trace" data-testid="logic-trace">
          {traceSummary(trace as any)}
        </p>
      </section>
    </div>
  );
}
