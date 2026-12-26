import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { planIntent, type AgentPlan, type PlannedTransaction } from '../agent/planner';
import { inspectPreview, type UiTreeReport } from '../agent/eye';
import { planCategoryIntent } from '../agent/categories';
import { applyExample, exportSessionLog, planDataTool, searchExamples } from '../agent/systemTools';
import { CommandBus } from '../ir/bus';
import { fa } from '../i18n/fa';
import type { DiffEntry, ProjectIr, Transaction, TransactionResult } from '../ir/types';
import {
  PROVIDERS,
  apiKeyStatus,
  clearApiKey,
  saveApiKey,
  type KeyStatus,
} from '../lib/vault';
import '../styles/agent.css';

export interface AgentRunResponse {
  ok: boolean;
  result?: TransactionResult;
  error?: string;
  needsConfirmation?: boolean;
  confirmTitle?: string;
  reasons?: string[];
  diff?: DiffEntry[];
  selfCheck?: { ok: boolean; notes: string[] };
}

export interface AgentRunOptions {
  confirmed?: boolean;
}

export interface AgentPanelProps {
  ir: ProjectIr;
  undoDepth: number;
  onRunTransaction: (
    tx: Transaction,
    focus?: { pageId?: string; nodeId?: string },
    options?: AgentRunOptions,
  ) => AgentRunResponse;
  onUndoToDepth: (depth: number) => void;
  onFocus: (pageId?: string, nodeId?: string) => void;
  onCheckpoint: (name: string) => void;
}

interface PendingConfirmation {
  title: string;
  reasons: string[];
  diff: DiffEntry[];
  sensitivePhrase?: string;
}

type StepStatus = 'pending' | 'running' | 'done' | 'stopped' | 'failed';

interface PlanStepView {
  title: string;
  status: StepStatus;
  error?: string;
}

interface ChatMessage {
  id: string;
  role: 'agent' | 'user';
  text: string;
}

interface EyeReport {
  tree: UiTreeReport;
  screenshotDataUrl: string | null;
}

const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export function AgentPanel({
  ir,
  undoDepth,
  onRunTransaction,
  onUndoToDepth,
  onFocus,
  onCheckpoint,
}: AgentPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'hello', role: 'agent', text: fa.agent.hello },
  ]);
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [plan, setPlan] = useState<{
    intent: string;
    reply: string;
    steps: PlanStepView[];
    transactions: PlannedTransaction[];
  } | null>(null);
  const [diff, setDiff] = useState<DiffEntry[]>([]);
  const [appliedCount, setAppliedCount] = useState(0);
  const [reverted, setReverted] = useState(false);
  const [eye, setEye] = useState<EyeReport | null>(null);
  const [eyeLoading, setEyeLoading] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [sessionEntries, setSessionEntries] = useState<
    { actor: string; title: string; status: string; diff: DiffEntry[] }[]
  >([]);
  const [logExportText, setLogExportText] = useState<string | null>(null);
  const [lastSelfCheck, setLastSelfCheck] = useState<{ ok: boolean; notes: string[] } | null>(null);
  const [keyOpen, setKeyOpen] = useState(false);
  const [provider, setProvider] = useState(PROVIDERS[0].id);
  const [keyInput, setKeyInput] = useState('');
  const [keyStatus, setKeyStatus] = useState<KeyStatus>(() => apiKeyStatus(PROVIDERS[0].id));

  const stopRef = useRef(false);
  const runIdRef = useRef(0);
  const undoBeforeRef = useRef<number | null>(null);
  const listEndRef = useRef<HTMLDivElement>(null);
  const messageCounter = useRef(0);

  useEffect(() => {
    listEndRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messages, plan, eye]);

  const nextId = (prefix: string) => {
    messageCounter.current += 1;
    return `${prefix}_${messageCounter.current}`;
  };

  const refreshEye = async () => {
    setEyeLoading(true);
    try {
      const root = document.querySelector('[data-testid="preview-ir"]');
      const report = await inspectPreview(root);
      setEye(report);
    } finally {
      setEyeLoading(false);
    }
  };

  const updateStep = (index: number, patch: Partial<PlanStepView>, runId: number) => {
    if (runIdRef.current !== runId) return;
    setPlan((prev) => {
      if (!prev) return prev;
      const steps = prev.steps.map((s, i) => (i === index ? { ...s, ...patch } : s));
      return { ...prev, steps };
    });
  };

  const buildAgentPlan = (text: string): { reply: string; transactions: PlannedTransaction[]; sensitivePhrase?: string } => {
    const local: AgentPlan = planIntent(text, ir);
    if (local.transactions.length > 0) {
      return { reply: local.reply, transactions: local.transactions };
    }
    if (/مثال|الگو/i.test(text)) {
      const query = text.replace(/مثال|الگو|را|روی|پروژه|بیاور|بگذار|اعمال|کن/g, ' ').trim();
      const matches = searchExamples(query);
      const chosen = matches[0];
      const applied = chosen ? applyExample(chosen.id, ir) : null;
      if (applied) {
        return {
          reply: applied.reply,
          transactions: [{ title: applied.title, commands: applied.commands }],
          sensitivePhrase: applied.sensitive?.confirmationPhrase,
        };
      }
      return { reply: 'الگویی با این نام پیدا نکردم؛ مثلاً «مثال بنر تخفیف» را امتحان کن.', transactions: [] };
    }
    const category = planCategoryIntent(text, ir);
    if (category && category.commands.length > 0) {
      return {
        reply: category.reply,
        transactions: [
          {
            title: category.title,
            commands: category.commands,
            focusPageId: category.focusPageId,
            focusNodeId: category.focusNodeId,
          },
        ],
      };
    }
    const system = planDataTool(text, ir);
    if (system && system.commands.length > 0) {
      return {
        reply: system.reply,
        transactions: [{ title: system.title, commands: system.commands }],
        sensitivePhrase: system.sensitive?.confirmationPhrase,
      };
    }
    const reply = category && category.reply && (!system || system.commands.length === 0)
      ? category.reply
      : local.reply;
    return { reply, transactions: [] };
  };

  const executePlan = async (transactions: PlannedTransaction[], intentText: string, confirmed: boolean) => {
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    stopRef.current = false;
    undoBeforeRef.current = undoDepth;
    setPendingConfirm(null);
    setRunning(true);
    setLastSelfCheck(null);
    onCheckpoint(`قبل از «${intentText.slice(0, 30)}»`);

    let applied = 0;
    const collectedDiff: DiffEntry[] = [];
    for (let i = 0; i < transactions.length; i += 1) {
      if (runIdRef.current !== runId) return;
      if (stopRef.current) {
        updateStep(i, { status: 'stopped' }, runId);
        continue;
      }
      const tx = transactions[i];
      updateStep(i, { status: 'running' }, runId);
      await delay(260);
      if (runIdRef.current !== runId) return;
      if (stopRef.current) {
        updateStep(i, { status: 'stopped' }, runId);
        continue;
      }
      if (tx.focusPageId || tx.focusNodeId) {
        onFocus(tx.focusPageId, tx.focusNodeId);
      }
      const payload = { title: tx.title, actor: 'agent' as const, commands: tx.commands };
      const res = onRunTransaction(payload, { pageId: tx.focusPageId, nodeId: tx.focusNodeId }, { confirmed });
      if (!res.ok) {
        updateStep(i, { status: 'failed', error: res.error ?? 'انجام نشد' }, runId);
        setMessages((prev) => [
          ...prev,
          { id: nextId('agent'), role: 'agent', text: `این قدم انجام نشد: ${res.error ?? 'خطای نامشخص'}` },
        ]);
        setSessionEntries((prev) => [...prev, { actor: 'agent', title: tx.title, status: 'failed', diff: [] }]);
        break;
      }
      applied += 1;
      setAppliedCount(applied);
      if (res.result) {
        collectedDiff.push(...res.result.diff);
        setDiff([...collectedDiff]);
      }
      if (res.selfCheck) setLastSelfCheck(res.selfCheck);
      setSessionEntries((prev) => [
        ...prev,
        { actor: 'agent', title: tx.title, status: 'applied', diff: res.result?.diff ?? [] },
      ]);
      updateStep(i, { status: 'done' }, runId);
      if (tx.focusPageId || tx.focusNodeId) onFocus(tx.focusPageId, tx.focusNodeId);
      await delay(120);
    }

    if (runIdRef.current !== runId) return;
    const wasStopped = stopRef.current;
    setRunning(false);
    setStopped(wasStopped);
    if (wasStopped) {
      setPlan((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          steps: prev.steps.map((s) => (s.status === 'pending' ? { ...s, status: 'stopped' } : s)),
        };
      });
      setMessages((prev) => [
        ...prev,
        {
          id: nextId('agent'),
          role: 'agent',
          text: applied > 0 ? 'وسط کار متوقف شدم؛ هر تغییر انجام‌شده را از همین‌جا می‌توانی برگردانی.' : 'قبل از تغییر چیزی متوقف شدم.',
        },
      ]);
    } else if (transactions.length > 0) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId('agent'),
          role: 'agent',
          text: applied > 0 ? 'انجام شد. نتیجه را در قاب گوشی ببین و اگر خواستی برگردان.' : 'تغییری لازم نبود.',
        },
      ]);
    }
    await refreshEye();
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || running) return;
    setInput('');
    setStopped(false);
    setReverted(false);
    setDiff([]);
    setAppliedCount(0);
    setEye(null);
    setPendingConfirm(null);
    setLastSelfCheck(null);
    setMessages((prev) => [...prev, { id: nextId('user'), role: 'user', text }]);

    const nextPlan = buildAgentPlan(text);
    setMessages((prev) => [...prev, { id: nextId('agent'), role: 'agent', text: nextPlan.reply }]);
    if (nextPlan.transactions.length === 0) {
      setPlan(null);
      return;
    }

    setPlan({
      intent: text,
      reply: nextPlan.reply,
      steps: nextPlan.transactions.map((t) => ({ title: t.title, status: 'pending' })),
      transactions: nextPlan.transactions,
    });

    const previewBus = new CommandBus(ir);
    const reasons: string[] = [];
    const previewDiff: DiffEntry[] = [];
    for (const tx of nextPlan.transactions) {
      const payload = { title: tx.title, actor: 'agent' as const, commands: tx.commands };
      try {
        const preview = previewBus.preview(payload);
        if (preview.requiresConfirmation) reasons.push(...preview.reasons);
        previewDiff.push(...preview.diff);
        previewBus.applyTransaction(payload, { confirmed: true });
      } catch (e) {
        const message = e instanceof Error ? e.message : 'پیش‌نمایش ناموفق بود';
        setMessages((prev) => [
          ...prev,
          { id: nextId('agent'), role: 'agent', text: `این برنامه قابل اجرا نیست: ${message}` },
        ]);
        setPlan(null);
        return;
      }
    }
    if (reasons.length > 0 || nextPlan.sensitivePhrase) {
      setPendingConfirm({
        title: nextPlan.transactions[0].title,
        reasons: reasons.length ? reasons : ['این تغییر حساس است و تأیید جدا می‌خواهد.'],
        diff: previewDiff,
        sensitivePhrase: nextPlan.sensitivePhrase,
      });
      return;
    }
    await executePlan(nextPlan.transactions, text, false);
  };

  const confirmPlan = () => {
    if (!plan || !pendingConfirm) return;
    void executePlan(plan.transactions, plan.intent, true);
  };

  const rejectPlan = () => {
    setPendingConfirm(null);
    setPlan(null);
    setMessages((prev) => [
      ...prev,
      { id: nextId('agent'), role: 'agent', text: 'باشه؛ چیزی تغییر نکرد.' },
    ]);
  };

  const exportLog = () => {
    const out = exportSessionLog(ir, sessionEntries);
    setLogExportText(out.text);
  };

  const stop = () => {
    stopRef.current = true;
  };

  const revert = () => {
    if (undoBeforeRef.current === null || appliedCount === 0) return;
    onUndoToDepth(undoBeforeRef.current);
    setDiff([]);
    setAppliedCount(0);
    setReverted(true);
    setStopped(false);
    setPlan((prev) =>
      prev
        ? {
            ...prev,
            steps: prev.steps.map((s) => (s.status === 'done' ? { ...s, status: 'pending' } : s)),
          }
        : prev,
    );
    setMessages((prev) => [
      ...prev,
      { id: nextId('agent'), role: 'agent', text: 'تغییرهای این کار برگشت داده شد.' },
    ]);
  };

  const handleSaveKey = () => {
    const status = saveApiKey(provider, keyInput);
    setKeyStatus(status);
    setKeyInput('');
  };

  const handleClearKey = () => {
    const status = clearApiKey(provider);
    setKeyStatus(status);
    setKeyInput('');
  };

  const statusLabel = running ? 'در حال کار' : stopped ? 'متوقف شد' : reverted ? 'برگشت داده شد' : fa.agent.ready;
  const showRevert = appliedCount > 0 && undoBeforeRef.current !== null && !running;

  return (
    <div className="agent-panel-content">
      <header className="panel-head">
        <span className="agent-avatar" aria-hidden="true">
          <Icon name="sparkles" size={17} />
        </span>
        <div className="panel-title">
          <strong>{fa.agent.name}</strong>
          <span>{fa.agent.role}</span>
        </div>
        <button
          type="button"
          className="icon-btn key-btn"
          title="کلید API و ارائه‌دهنده"
          aria-label="کلید API و ارائه‌دهنده"
          onClick={() => {
            const status = apiKeyStatus(provider);
            setKeyStatus(status);
            setKeyOpen((v) => !v);
          }}
          data-testid="agent-key-button"
        >
          <Icon name="key" size={17} />
        </button>
        <span className={running ? 'status-pill working' : 'status-pill'} data-testid="agent-status">
          <i aria-hidden="true" />
          {statusLabel}
        </span>
      </header>

      {keyOpen && (
        <div className="agent-key-box" role="region" aria-label="کلید API" data-testid="key-box">
          <label className="insp-field">
            <span className="insp-label">ارائه‌دهنده</span>
            <select
              className="insp-input insp-select"
              value={provider}
              onChange={(e) => {
                setProvider(e.target.value);
                setKeyStatus(apiKeyStatus(e.target.value));
                setKeyInput('');
              }}
              data-testid="key-provider"
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <label className="insp-field">
            <span className="insp-label">کلید API (فقط در حافظه‌ی امن این نشست)</span>
            <input
              className="insp-input"
              type="password"
              autoComplete="off"
              dir="ltr"
              placeholder={keyStatus.saved ? keyStatus.masked ?? '••••' : 'sk-…'}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              data-testid="key-input"
            />
          </label>
          <div className="key-actions">
            <button type="button" className="mini-btn" onClick={handleSaveKey} data-testid="key-save">
              ذخیره‌ی کلید
            </button>
            <button type="button" className="mini-btn danger" onClick={handleClearKey} data-testid="key-clear">
              حذف کلید
            </button>
            <button type="button" className="mini-btn" onClick={() => setKeyOpen(false)}>
              بستن
            </button>
          </div>
          <p className="insp-note" data-testid="key-status">
            {keyStatus.saved
              ? `ذخیره شد برای ${PROVIDERS.find((p) => p.id === keyStatus.provider)?.label} — ${keyStatus.masked}`
              : 'کلید ذخیره نشده؛ ایجنت محلی بدون کلید هم کار می‌کند.'}
          </p>
          <p className="insp-note">
            کلید هرگز در پروژه، IR، لاگ، پیام یا اسکرین‌شات نمی‌آید. اتصال به کی‌چین سیستم‌عامل از همین
            مرز انجام می‌شود.
          </p>
        </div>
      )}

      <div className="panel-body agent-chat" data-testid="agent-messages">
        <div className="agent-message">
          <span className="agent-bubble-mark" aria-hidden="true">
            <Icon name="sparkles" size={14} />
          </span>
          <div>
            <strong>{fa.agent.hello}</strong>
            <p>{fa.agent.intro}</p>
          </div>
        </div>

        {!running && !plan && (
          <div className="suggestions" aria-label="پیشنهادها">
            {fa.agent.suggestions.map((s, i) => (
              <button
                key={s}
                type="button"
                className="suggestion"
                onClick={() => void send(s)}
                data-testid={`agent-suggestion-${i}`}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {messages.length > 1 && (
          <div className="agent-thread">
            {messages.slice(1).map((m) => (
              <div key={m.id} className={`bubble bubble-${m.role}`} data-testid={`agent-message-${m.role}`}>
                {m.role === 'agent' && (
                  <span className="bubble-avatar" aria-hidden="true">
                    <Icon name="sparkles" size={12} />
                  </span>
                )}
                <span>{m.text}</span>
              </div>
            ))}
          </div>
        )}

        {plan && (
          <div className="agent-plan" data-testid="agent-plan">
            <div className="plan-head">
              <span>برنامه‌ی کار</span>
              {running && (
                <button type="button" className="stop-btn" onClick={stop} data-testid="agent-stop">
                  <Icon name="stop" size={13} />
                  توقف
                </button>
              )}
            </div>
            <ol className="plan-steps">
              {plan.steps.map((step, i) => (
                <li key={`${step.title}-${i}`} className={`plan-step ${step.status}`} data-testid="agent-step" data-status={step.status}>
                  <span className="step-mark" aria-hidden="true">
                    {step.status === 'done' ? (
                      <Icon name="check" size={12} />
                    ) : step.status === 'failed' ? (
                      <Icon name="close" size={12} />
                    ) : step.status === 'running' ? (
                      <span className="step-spinner" />
                    ) : step.status === 'stopped' ? (
                      <Icon name="stop" size={10} />
                    ) : (
                      <span className="step-dot" />
                    )}
                  </span>
                  <span className="step-title">{step.title}</span>
                  {step.error && <span className="step-error">{step.error}</span>}
                </li>
              ))}
            </ol>
          </div>
        )}

        {diff.length > 0 && (
          <div className="agent-diff" data-testid="agent-diff">
            <div className="diff-head">
              <strong>تغییرهای این کار</strong>
              {showRevert && (
                <button type="button" className="revert-btn" onClick={revert} data-testid="agent-revert">
                  برگرداندن
                </button>
              )}
            </div>
            <ul>
              {diff.slice(0, 6).map((d, i) => (
                <li key={`${d.path}-${i}`}>
                  <span>{d.title}</span>
                  {(d.before || d.after) && (
                    <small>
                      {d.before ? `${d.before} ` : ''}
                      {d.before && d.after ? '← ' : ''}
                      {d.after ?? ''}
                    </small>
                  )}
                </li>
              ))}
            </ul>
            {diff.length > 6 && <span className="diff-more">و {diff.length - 6} تغییر دیگر</span>}
          </div>
        )}

        {pendingConfirm && (
          <div className="agent-confirm" role="alertdialog" aria-label="تأیید تغییر" data-testid="agent-confirm-box">
            <strong>{pendingConfirm.sensitivePhrase ? 'تأیید حساس جدا لازم است' : 'تأیید تغییر گسترده'}</strong>
            <ul>
              {pendingConfirm.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
            {pendingConfirm.diff.length > 0 && (
              <p className="insp-note">این تغییر {pendingConfirm.diff.length} مورد Diff دارد.</p>
            )}
            <div className="key-actions">
              <button type="button" className="mini-btn danger" onClick={confirmPlan} data-testid="agent-confirm">
                {pendingConfirm.sensitivePhrase ?? 'تأیید و اجرا'}
              </button>
              <button type="button" className="mini-btn" onClick={rejectPlan} data-testid="agent-reject">
                نه، انجام نده
              </button>
            </div>
          </div>
        )}

        {lastSelfCheck && (
          <div className="agent-selfcheck" data-testid="agent-selfcheck" data-ok={lastSelfCheck.ok ? 'true' : 'false'}>
            <strong>{lastSelfCheck.ok ? 'خودبررسی بعد از تغییر: سالم' : 'خودبررسی بعد از تغییر: نیاز به توجه'}</strong>
            {lastSelfCheck.notes.length > 0 && <p>{lastSelfCheck.notes.join(' · ')}</p>}
          </div>
        )}

        {sessionEntries.length > 0 && (
          <div className="agent-log" data-testid="agent-session-log">
            <button type="button" className="mini-btn" onClick={exportLog} data-testid="agent-export-log">
              صدور لاگ نشست
            </button>
            {logExportText && (
              <pre dir="ltr" data-testid="agent-log-export">
                {logExportText}
              </pre>
            )}
          </div>
        )}

        {eye && (
          <div className="agent-eye" data-testid="agent-eye">
            <div className="eye-head">
              <span className="eye-icon" aria-hidden="true">
                <Icon name="eye" size={14} />
              </span>
              <strong>چشم ایجنت</strong>
              <span className="eye-status">
                {eye.tree.count > 0 && (lastSelfCheck?.ok ?? true) ? 'سالم' : 'نیاز به توجه'}
              </span>
            </div>
            {eye.screenshotDataUrl ? (
              <img
                className="eye-shot"
                src={eye.screenshotDataUrl}
                alt="اسکرین‌شات پیش‌نمایش"
                data-testid="agent-eye-shot"
              />
            ) : (
              <p className="insp-note">عکس در این محیط در دسترس نیست؛ درخت UI خوانده شد.</p>
            )}
            <p className="insp-note">
              درخت UI: {eye.tree.count} گره، {eye.tree.textCount} متن در صفحه‌ی {eye.tree.pageId ?? '—'}
            </p>
          </div>
        )}
        {eyeLoading && <p className="agent-soon">چشم ایجنت دارد نتیجه را نگاه می‌کند…</p>}
        <div ref={listEndRef} />
      </div>

      <form
        className="agent-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <input
          type="text"
          placeholder={fa.agent.input}
          aria-label={fa.agent.input}
          value={input}
          disabled={running}
          onChange={(e) => setInput(e.target.value)}
          data-testid="agent-input"
        />
        <button
          type="submit"
          className="send-btn"
          aria-label={fa.agent.send}
          disabled={running || !input.trim()}
          data-testid="agent-send"
        >
          <Icon name="send" size={17} />
        </button>
      </form>
    </div>
  );
}
