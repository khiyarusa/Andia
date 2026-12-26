import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { planIntent, type AgentPlan, type PlannedTransaction } from '../agent/planner';
import { inspectPreview, type UiTreeReport } from '../agent/eye';
import { planCategoryIntent } from '../agent/categories';
import { applyExample, exportSessionLog, planDataTool, searchExamples } from '../agent/systemTools';
import { buildSessionAudit, type AuditRecord } from '../agent/safety';
import { diagnoseProject } from '../diagnostics/report';
import { CommandBus } from '../ir/bus';
import { fa } from '../i18n/fa';
import { formatToman } from '../lib/format';
import type { DiffEntry, ProjectIr, Transaction, TransactionResult } from '../ir/types';
import {
  apiKeyStatus,
  clearApiKeySecure,
  getApiKeyForRequest,
  keyStorageMode,
  saveApiKeySecure,
  type KeyStatus,
} from '../lib/vault';
import {
  CostMeter,
  DEFAULT_CONFIG,
  PROVIDERS,
  buildChatRequest,
  estimatePromptTokens,
  markProviderDown,
  providerDef,
  redactForLog,
  testConnection,
  validateConfig,
  type Keychain,
  type ProviderConfig,
  type ProviderId,
  type ProviderRequest,
} from '../agent/providers';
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
  const [auditRecords, setAuditRecords] = useState<AuditRecord[]>([]);
  const [logExportText, setLogExportText] = useState<string | null>(null);
  const [lastSelfCheck, setLastSelfCheck] = useState<{ ok: boolean; notes: string[] } | null>(null);
  const [keyOpen, setKeyOpen] = useState(false);
  const [provider, setProvider] = useState<ProviderId>(DEFAULT_CONFIG.provider);
  const [cfg, setCfg] = useState<ProviderConfig>(DEFAULT_CONFIG);
  const [keyInput, setKeyInput] = useState('');
  const [keyStatus, setKeyStatus] = useState<KeyStatus>(() => apiKeyStatus(DEFAULT_CONFIG.provider));
  const [storageMode, setStorageMode] = useState(() => keyStorageMode(DEFAULT_CONFIG.provider));
  const [connMessage, setConnMessage] = useState<string | null>(null);
  const [connOk, setConnOk] = useState<boolean | null>(null);
  const [payloadPreview, setPayloadPreview] = useState<string | null>(null);
  const [providerDown, setProviderDown] = useState(false);
  const meterRef = useRef(new CostMeter(DEFAULT_CONFIG.maxMonthlyCostToman));
  const [costUsed, setCostUsed] = useState(0);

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
    if (/عیب‌یابی|تشخیص|گزارش خطا/i.test(text)) {
      return { reply: diagnoseProject(ir).humanPreview, transactions: [] };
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
        setAuditRecords((prev) => [
          ...prev,
          {
            atMs: Date.now(),
            intent: intentText,
            plan: [tx.title],
            commands: tx.commands.length,
            diff: 0,
            costToman: 0,
            result: 'failed',
            selfCheckOk: null,
            actor: 'agent',
          },
        ]);
        break;
      }
      applied += 1;
      setAppliedCount(applied);
      const usage = meterRef.current.record(cfg.model, {
        inputTokens: estimatePromptTokens([{ role: 'user', content: intentText }]),
        outputTokens: 160 + tx.commands.length * 80,
        cachedTokens: 0,
      });
      setCostUsed(meterRef.current.usedToman);
      if (usage.overCap) setConnMessage('سقف مصرف ماهانه پر شد؛ برای کار تازه سقف را در تنظیمات بالا ببر.');
      if (res.result) {
        collectedDiff.push(...res.result.diff);
        setDiff([...collectedDiff]);
      }
      if (res.selfCheck) setLastSelfCheck(res.selfCheck);
      setSessionEntries((prev) => [
        ...prev,
        { actor: 'agent', title: tx.title, status: 'applied', diff: res.result?.diff ?? [] },
      ]);
      setAuditRecords((prev) => [
        ...prev,
        {
          atMs: Date.now(),
          intent: intentText,
          plan: [tx.title],
          commands: tx.commands.length,
          diff: res.result?.diff.length ?? 0,
          costToman: usage.costToman,
          result: 'applied',
          selfCheckOk: res.selfCheck?.ok ?? null,
          actor: 'agent',
        },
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

    const estimate = meterRef.current.estimate(cfg.model, [{ role: 'user', content: text }], 800);
    if (estimate.overCap) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId('agent'),
          role: 'agent',
          text: `${estimate.message} سقف مصرف را در تنظیمات کلید بالا ببر یا کار را کوچک‌تر بخواه.`,
        },
      ]);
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
    const out = auditRecords.length > 0
      ? buildSessionAudit(ir, auditRecords)
      : exportSessionLog(ir, sessionEntries);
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

  const handleSaveKey = async () => {
    const result = await saveApiKeySecure(provider, keyInput);
    setKeyStatus(result.status);
    setStorageMode(keyStorageMode(provider));
    setConnMessage(result.message);
    setKeyInput('');
  };

  const handleClearKey = async () => {
    const status = await clearApiKeySecure(provider);
    setKeyStatus(status);
    setStorageMode(null);
    setConnMessage('کلید از حافظه و کی‌چین پاک شد.');
    setKeyInput('');
  };

  const vaultKeychain: Keychain = {
    set(account: string, secret: string) {
      if (account.startsWith('provider:')) {
        const id = account.slice('provider:'.length) as ProviderId;
        void saveApiKeySecure(id, secret);
      }
    },
    get(account: string): string | null {
      return account.startsWith('provider:') ? getApiKeyForRequest(account.slice('provider:'.length)) : null;
    },
    delete(account: string) {
      if (account.startsWith('provider:')) void clearApiKeySecure(account.slice('provider:'.length));
    },
  };

  const handleTestConnection = async () => {
    setConnMessage(null);
    setConnOk(null);
    const errors = validateConfig(cfg);
    if (errors.length) {
      setConnMessage(errors[0]);
      setConnOk(false);
      return;
    }
    let req: ProviderRequest;
    try {
      req = buildChatRequest(cfg, [{ role: 'user', content: 'سلام' }], vaultKeychain);
    } catch (e) {
      setConnMessage((e as Error).message);
      setConnOk(false);
      setPayloadPreview(
        JSON.stringify(
          {
            url: `${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`,
            model: cfg.model,
            messages: [{ role: 'user', content: 'سلام' }],
            headers: { 'Content-Type': 'application/json' },
            note: 'کلید در هدر Authorization می‌رود و هرگز نمایش داده یا لاگ نمی‌شود.',
          },
          null,
          2,
        ),
      );
      return;
    }
    setPayloadPreview(
      JSON.stringify(
        {
          url: req.url,
          model: req.body.model,
          stream: req.body.stream,
          messages: req.body.messages,
          headers: {
            ...req.headers,
            ...(req.headers.Authorization ? { Authorization: 'Bearer ••••' } : {}),
          },
        },
        null,
        2,
      ),
    );
    const fetcher = async (r: ProviderRequest) => {
      if (typeof fetch !== 'function') throw new Error('شبکه در دسترس نیست');
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(r.url, {
          method: 'POST',
          headers: r.headers,
          body: JSON.stringify(r.body),
          signal: controller.signal,
        });
        return { ok: res.ok, status: res.status };
      } finally {
        window.clearTimeout(timer);
      }
    };
    const result = await testConnection(cfg, vaultKeychain, fetcher);
    setConnMessage(result.message);
    setConnOk(result.ok);
    if (!result.ok) {
      const down = markProviderDown({ config: cfg, lastError: result.message, manualToolsAvailable: true }, result.message);
      setProviderDown(Boolean(down.lastError));
    } else {
      setProviderDown(false);
    }
  };

  const handlePayloadPreview = () => {
    if (payloadPreview) {
      setPayloadPreview(null);
      return;
    }
    const def = providerDef(cfg.provider);
    setPayloadPreview(
      redactForLog(
        JSON.stringify(
          {
            provider: def?.label ?? cfg.provider,
            url: `${cfg.baseUrl.replace(/\/+$/, '')}/chat/completions`,
            model: cfg.model,
            messages: [
              { role: 'system', content: 'راهنمای کوتاه ابزار Andia؛ فقط خلاصه‌ی لازم پروژه.' },
              { role: 'user', content: 'درخواست فعلی تو' },
            ],
            headers: { 'Content-Type': 'application/json' },
            note: 'فقط متن درخواست و خلاصه‌ی لازم پروژه فرستاده می‌شود؛ کلید و داده‌ی شخصی کاربر نهایی هرگز.',
          },
          null,
          2,
        ),
      ),
    );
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
                const id = e.target.value as ProviderId;
                const def = providerDef(id);
                setProvider(id);
                setCfg((prev) => ({
                  ...prev,
                  provider: id,
                  baseUrl: def?.defaultBaseUrl ?? prev.baseUrl,
                  model: def?.defaultModel ?? prev.model,
                }));
                setKeyStatus(apiKeyStatus(id));
                setStorageMode(keyStorageMode(id));
                setKeyInput('');
                setConnMessage(null);
                setConnOk(null);
                setPayloadPreview(null);
                setProviderDown(false);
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
          <p className="insp-note">{providerDef(cfg.provider)?.note}</p>
          <label className="insp-field">
            <span className="insp-label">آدرس سرویس</span>
            <input
              className="insp-input"
              dir="ltr"
              value={cfg.baseUrl}
              onChange={(e) => setCfg((prev) => ({ ...prev, baseUrl: e.target.value }))}
              data-testid="provider-base-url"
            />
          </label>
          <label className="insp-field">
            <span className="insp-label">مدل</span>
            <select
              className="insp-input insp-select"
              value={cfg.model}
              onChange={(e) => setCfg((prev) => ({ ...prev, model: e.target.value }))}
              data-testid="provider-model"
            >
              {(providerDef(cfg.provider)?.models ?? [cfg.model]).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="insp-field">
            <span className="insp-label">سقف مصرف ماهانه (تومان)</span>
            <input
              className="insp-input"
              type="number"
              min={0}
              dir="ltr"
              value={cfg.maxMonthlyCostToman}
              onChange={(e) => {
                const cap = Math.max(0, Number(e.target.value) || 0);
                setCfg((prev) => ({ ...prev, maxMonthlyCostToman: cap }));
                meterRef.current.setCap(cap);
              }}
              data-testid="provider-cap"
            />
          </label>
          <p className="insp-note" data-testid="cost-meter">
            مصرف این ماه: {formatToman(costUsed)} از سقف {formatToman(meterRef.current.capToman)}؛ باقی‌مانده{' '}
            {formatToman(meterRef.current.remainingToman())}. برآورد هر کار قبل از اجرا نشان داده می‌شود.
          </p>
          <label className="insp-field">
            <span className="insp-label">
              کلید API ({providerDef(cfg.provider)?.requiresKey === false ? 'برای مدل لوکال لازم نیست' : 'در کی‌چین سیستم‌عامل'})
            </span>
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
            <button type="button" className="mini-btn" onClick={() => void handleSaveKey()} data-testid="key-save">
              ذخیره‌ی کلید
            </button>
            <button type="button" className="mini-btn danger" onClick={() => void handleClearKey()} data-testid="key-clear">
              حذف کلید
            </button>
            <button type="button" className="mini-btn" onClick={() => void handleTestConnection()} data-testid="provider-test">
              تست اتصال
            </button>
            <button type="button" className="mini-btn" onClick={handlePayloadPreview} data-testid="payload-preview-button">
              {payloadPreview ? 'بستن پیش‌نمایش ارسال' : 'نمایش محتوای ارسالی'}
            </button>
            <button type="button" className="mini-btn" onClick={() => setKeyOpen(false)}>
              بستن
            </button>
          </div>
          <p className="insp-note" data-testid="key-status">
            {keyStatus.saved
              ? `ذخیره شد برای ${PROVIDERS.find((p) => p.id === keyStatus.provider)?.label} — ${keyStatus.masked}${
                  storageMode === 'os-keychain' ? ' · کی‌چین سیستم‌عامل' : ' · حافظه‌ی امن نشست'
                }`
              : 'کلید ذخیره نشده؛ ایجنت محلی بدون کلید هم کار می‌کند.'}
          </p>
          {connMessage && (
            <p className="insp-note" data-testid="provider-status" data-ok={connOk === null ? 'unknown' : connOk ? 'true' : 'false'}>
              {connMessage}
            </p>
          )}
          {providerDown && (
            <p className="insp-note" data-testid="provider-down-note">
              ارائه‌دهنده قطع است؛ ساخت دستی روی بوم و مدل لوکال بدون اتصال کار می‌کند.
            </p>
          )}
          {payloadPreview && (
            <pre className="key-payload" dir="ltr" data-testid="payload-preview">
              {payloadPreview}
            </pre>
          )}
          <p className="insp-note">
            کلید هرگز در پروژه، IR، لاگ، پیام یا اسکرین‌شات نمی‌آید. در برنامه‌ی دسکتاپ فقط در کی‌چین
            سیستم‌عامل می‌ماند و در مرورگر تست فقط در حافظه‌ی همین نشست است.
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
