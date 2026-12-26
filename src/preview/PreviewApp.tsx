import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, MouseEvent, ReactNode } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { translateKey } from '../ir/bus';
import { resolveRoute, routeForPage } from '../ir/navigation';
import type { Json, Node, Page, ProjectIr } from '../ir/types';
import { findNode, findParent, isContainerKind } from '../lib/componentFactory';
import {
  cartTotal,
  createPreviewState,
  findTableRow,
  formatBound,
  formatMoneyFa,
  normalizeCartItems,
  runWorkflow,
  validateForm,
  saveFormDraft,
  loadFormDraft,
  clearFormDraft,
  type CartItem,
  type PreviewState,
} from './runtime';
import { irColorVar, irPreviewStyle } from './theme';
import { buildOfflineMap, formatDistance, haversineMeters, readSensors } from '../native/location';
import { calculateTotals, formatToman, cartLinesFromJson } from '../payment/checkout';
import './preview-ir.css';
import { visibleRows } from '../perf/budget';
import { resolveMotion } from '../motion/motion';

export type PreviewScenario = 'normal' | 'empty' | 'loading' | 'error';

export type DropPayload =
  | { type: 'palette'; component: string }
  | { type: 'move'; nodeId: string; pageId: string };

export interface DropTarget {
  pageId: string;
  parentId: string;
  index: number;
}

export interface PreviewAppProps {
  ir: ProjectIr;
  mode: 'edit' | 'play';
  editingPageId?: string;
  previewTheme: 'light' | 'dark';
  largeFont: boolean;
  scenario: PreviewScenario;
  onScenarioChange: (scenario: PreviewScenario) => void;
  selectedNodeId: string | null;
  onSelectNode: (pageId: string, nodeId: string | null) => void;
  highlightIds?: string[];
  onDropComponent?: (payload: DropPayload, target: DropTarget) => void;
  onQuickAdd?: (kind: 'Text' | 'Button') => void;
  initialRoute?: string | null;
  onTraceChange?: (trace: import('../logic/blocks').TraceEntry[]) => void;
}

interface RenderCtx {
  ir: ProjectIr;
  mode: 'edit' | 'play';
  page: Page;
  state: PreviewState;
  selectedNodeId: string | null;
  highlightIds: Set<string>;
  scenario: PreviewScenario;
  onScenarioChange: (s: PreviewScenario) => void;
  onSelectNode: (pageId: string, nodeId: string | null) => void;
  setState: (updater: (s: PreviewState) => PreviewState) => void;
  dropTarget: { parentId: string; index: number } | null;
}

const ALIGN: Record<string, CSSProperties['alignItems']> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  stretch: 'stretch',
};
const JUSTIFY: Record<string, CSSProperties['justifyContent']> = {
  start: 'flex-start',
  center: 'center',
  end: 'flex-end',
  between: 'space-between',
};

function pvIcon(name: string | undefined): IconName {
  if (!name) return 'shop';
  if (name === 'back') return 'arrowBack';
  const allowed: IconName[] = [
    'home',
    'shop',
    'cart',
    'receipt',
    'arrowBack',
    'plus',
    'minus',
    'trash',
    'check',
    'close',
    'search',
    'user',
    'phone',
    'location',
    'share',
    'star',
    'heart',
    'tag',
    'gift',
    'sparkles',
  ];
  return allowed.includes(name as IconName) ? (name as IconName) : 'shop';
}

function spaceVar(value: Json | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value === 'none' ? '0px' : `var(--pv-space-${value}, 12px)`;
}

function radiusVar(value: Json | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value === 'none' ? '0px' : `var(--pv-radius-${value}, 12px)`;
}

function sizeVar(value: Json | undefined, fallback = 'md'): string {
  const token = typeof value === 'string' ? value : fallback;
  return `calc(var(--pv-fs-${token}, 15px) * var(--pv-font-scale, 1))`;
}

function tr(ir: ProjectIr, key: string | undefined, fallback = ''): string {
  if (!key) return fallback;
  const value = translateKey(ir, key);
  return value === key ? fallback || key : value;
}

function visibleMatches(node: Node, state: PreviewState): boolean {
  const cond = node.props.visibleWhen;
  if (!cond || typeof cond !== 'object' || Array.isArray(cond)) return true;
  const obj = cond as { state?: string; equals?: Json };
  if (!obj.state) return true;
  return JSON.stringify(state.data[obj.state]) === JSON.stringify(obj.equals);
}

function boundValue(node: Node, ctx: RenderCtx, row?: Record<string, Json>): Json | undefined {
  const bind = node.props.bind;
  if (typeof bind !== 'string') return undefined;
  if (row) return row[bind];
  const ds = node.props.dataSource;
  const itemState = node.props.itemState;
  if (typeof ds === 'string' && typeof itemState === 'string') {
    const rowId = ctx.state.data[itemState];
    if (typeof rowId === 'string') {
      const table = ctx.ir.data.tables.find((t) => t.id === ds);
      const found = table?.rows.find((r) => r.id === rowId);
      return found?.[bind];
    }
  }
  return undefined;
}

function assetSrc(ir: ProjectIr, assetId: string | undefined): string | undefined {
  if (!assetId) return undefined;
  if (assetId.startsWith('/') || assetId.startsWith('data:')) return assetId;
  const asset = ir.assets.find((a) => a.id === assetId);
  if (!asset) return undefined;
  return `/${asset.path.replace(/^\/+/, '')}`;
}

function runEvent(ctx: RenderCtx, workflowId: string | undefined, extra: { rowId?: string; formId?: string } = {}) {
  if (!workflowId || ctx.mode !== 'play') return;
  ctx.setState((s) => runWorkflow(ctx.ir, s, workflowId, extra));
}

function selectNode(ctx: RenderCtx, e: MouseEvent, nodeId: string) {
  if (ctx.mode !== 'edit') return;
  e.stopPropagation();
  ctx.onSelectNode(ctx.page.id, nodeId);
}

function nodeClass(node: Node, ctx: RenderCtx, base: string): string {
  const classes = ['pvc-node', base];
  if (ctx.selectedNodeId === node.id) classes.push('pv-selected');
  if (ctx.highlightIds.has(node.id)) classes.push('pv-highlight');
  if (ctx.dropTarget?.parentId === node.id) classes.push('pv-drop-target');
  return classes.join(' ');
}

function containerStyle(node: Node): CSSProperties {
  const p = node.props;
  return {
    padding: spaceVar(p.padding),
    gap: spaceVar(p.gap),
    backgroundColor: irColorVar(typeof p.background === 'string' ? p.background : undefined),
    borderRadius: radiusVar(p.radius),
    alignItems: ALIGN[String(p.align ?? 'stretch')] ?? 'stretch',
    justifyContent: JUSTIFY[String(p.justify ?? 'start')] ?? 'flex-start',
  };
}

function surfaceClasses(node: Node, row?: Record<string, Json>): string {
  const classes: string[] = [];
  if (node.props.background === 'primary') classes.push('pvc-surface-primary');
  if (node.props.background === 'successSoft') classes.push('pvc-surface-success');
  if (node.type === 'Card' && row) classes.push('pvc-product-card');
  return classes.length ? ` ${classes.join(' ')}` : '';
}

function NodeView({ node, ctx, row }: { node: Node; ctx: RenderCtx; row?: Record<string, Json> }) {
  const [formStep, setFormStep] = useState(0);
  const [chartActive, setChartActive] = useState<number | null>(null);
  const [mediaPlaying, setMediaPlaying] = useState(false);
  useEffect(() => {
    if (node.type !== 'Form' || ctx.mode !== 'play' || node.props.multiStep !== true) return;
    const draft = loadFormDraft(node.id);
    if (!draft) return;
    ctx.setState((s) => ({ ...s, data: { ...s.data, ...draft.data } }));
    // فقط بار اول باز شدن فرم
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id, ctx.mode]);
  if (!visibleMatches(node, ctx.state)) return null;
  const editable = ctx.mode === 'edit';
  const p = node.props;
  const commonClick = (e: MouseEvent) => {
    if (editable) {
      selectNode(ctx, e, node.id);
    } else if (node.events.tap) {
      e.stopPropagation();
      runEvent(ctx, node.events.tap, { rowId: row?.id != null ? String(row.id) : undefined });
    }
  };

  switch (node.type) {
    case 'Column':
    case 'Row':
    case 'Box': {
      const base = `pvc-${node.type.toLowerCase()}`;
      const isScroll = p.scroll === true;
      const classes = nodeClass(node, ctx, `${base}${isScroll ? ' pvc-scroll' : ''}${surfaceClasses(node, row)}`);
      return (
        <div
          className={classes}
          style={containerStyle(node)}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          data-drop-index={ctx.dropTarget?.parentId === node.id ? ctx.dropTarget.index : undefined}
          onClick={commonClick}
        >
          {node.children.map((child) => (
            <NodeView key={child.id} node={child} ctx={ctx} row={row} />
          ))}
        </div>
      );
    }
    case 'Card': {
      const titleKey = typeof p.titleKey === 'string' ? p.titleKey : undefined;
      const isSuccess = p.background === 'successSoft';
      const classes = nodeClass(node, ctx, `pvc-card${surfaceClasses(node, row)}`);
      return (
        <div
          className={classes}
          style={containerStyle(node)}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          data-drop-index={ctx.dropTarget?.parentId === node.id ? ctx.dropTarget.index : undefined}
          onClick={commonClick}
        >
          {isSuccess && (
            <span className="pvc-success-mark" aria-hidden="true">
              <Icon name="check" size={22} />
            </span>
          )}
          {titleKey && <strong className="pvc-card-title">{tr(ctx.ir, titleKey, titleKey)}</strong>}
          {node.children.map((child) => (
            <NodeView key={child.id} node={child} ctx={ctx} row={row} />
          ))}
        </div>
      );
    }
    case 'Form': {
      const submitKey = typeof p.submitLabelKey === 'string' ? p.submitLabelKey : 'ارسال';
      const submitWf = typeof p.submitWorkflowId === 'string' ? p.submitWorkflowId : undefined;
      const multi = p.multiStep === true;
      const childSteps = multi
        ? node.children.map((c) => (typeof c.props.step === 'number' ? c.props.step : 1))
        : [];
      const maxStep = multi ? Math.max(1, ...childSteps) : 1;
      const currentStep = Math.min(formStep, maxStep - 1);
      const childrenToShow = multi
        ? node.children.filter((_c, i) => (childSteps[i] ?? 1) === currentStep + 1)
        : node.children;
      const stepTitle = (step: number) => {
        const key = p.stepTitlesKey;
        if (typeof key !== 'string') return `گام ${toPersianDigitsLocal(step + 1)} از ${toPersianDigitsLocal(maxStep)}`;
        const label = translateKey(ctx.ir, `${key}_${step + 1}`);
        return label === `${key}_${step + 1}` ? `${toPersianDigitsLocal(step + 1)}/${toPersianDigitsLocal(maxStep)}` : label;
      };
      const handleSubmit = (e: MouseEvent) => {
        e.stopPropagation();
        if (editable) {
          selectNode(ctx, e, node.id);
          return;
        }
        const result = validateForm(ctx.ir, ctx.state, node.id);
        if (!result.ok) {
          ctx.setState((s) => ({ ...s, errors: result.errors }));
          if (multi) {
            const firstBad = node.children.find((c) => result.errors[c.id]);
            if (firstBad && typeof firstBad.props.step === 'number') setFormStep(Math.max(0, firstBad.props.step - 1));
          }
          return;
        }
        clearFormDraft(node.id);
        ctx.setState((s) => {
          const cleaned = { ...s, errors: {} };
          return submitWf ? runWorkflow(ctx.ir, cleaned, submitWf, { formId: node.id }) : cleaned;
        });
      };
      const validateStep = (stepIndex: number) => {
        const stepIds = new Set(
          node.children
            .filter((_c, i) => (childSteps[i] ?? 1) === stepIndex + 1)
            .map((c) => c.id),
        );
        const result = validateForm(ctx.ir, ctx.state, node.id);
        const stepErrors: Record<string, string> = {};
        for (const [fid, msg] of Object.entries(result.errors)) if (stepIds.has(fid)) stepErrors[fid] = msg;
        ctx.setState((s) => ({ ...s, errors: { ...s.errors, ...stepErrors } }));
        return Object.keys(stepErrors).length === 0;
      };
      return (
        <div
          className={nodeClass(node, ctx, 'pvc-form')}
          style={containerStyle(node)}
          data-pnode={node.id}
          data-form-step={multi ? currentStep + 1 : undefined}
          data-drop-index={ctx.dropTarget?.parentId === node.id ? ctx.dropTarget.index : undefined}
          onClick={(e) => {
            if (editable) selectNode(ctx, e, node.id);
          }}
        >
          {multi && (
            <div className="pvc-form-steps" data-testid={typeof p.testId === 'string' ? `${p.testId}-steps` : undefined}>
              <span>{stepTitle(currentStep)}</span>
              <div className="pvc-form-progress" aria-hidden="true">
                <i style={{ width: `${((currentStep + 1) / maxStep) * 100}%` }} />
              </div>
            </div>
          )}
          {childrenToShow.map((child) => (
            <NodeView key={child.id} node={child} ctx={ctx} row={row} />
          ))}
          {multi && currentStep > 0 && (
            <button
              type="button"
              className="pvc-btn pvc-btn-secondary pvc-btn-full"
              onClick={(e) => {
                e.stopPropagation();
                if (editable) return selectNode(ctx, e, node.id);
                setFormStep((v) => Math.max(0, v - 1));
              }}
            >
              {tr(ctx.ir, 'form.prev', 'مرحله‌ی قبل')}
            </button>
          )}
          {multi && currentStep < maxStep - 1 ? (
            <button
              type="button"
              className="pvc-btn pvc-btn-primary pvc-btn-full"
              data-testid={typeof p.testId === 'string' ? `${p.testId}-next` : undefined}
              onClick={(e) => {
                e.stopPropagation();
                if (editable) return selectNode(ctx, e, node.id);
                if (validateStep(currentStep)) setFormStep((v) => Math.min(maxStep - 1, v + 1));
              }}
            >
              {tr(ctx.ir, 'form.next', 'مرحله‌ی بعد')}
            </button>
          ) : (
            <button
              type="button"
              className="pvc-btn pvc-btn-primary pvc-btn-full"
              onClick={handleSubmit}
              data-testid={typeof p.testId === 'string' ? `${p.testId}-submit` : undefined}
            >
              {tr(ctx.ir, submitKey, submitKey)}
            </button>
          )}
          {multi && !editable && (
            <button
              type="button"
              className="pvc-btn pvc-btn-ghost pvc-btn-full"
              onClick={(e) => {
                e.stopPropagation();
                saveFormDraft(node.id, ctx.state.data);
                ctx.setState((s) => ({ ...s, toast: tr(ctx.ir, 'form.draftSaved', 'پیش‌نویس ذخیره شد') }));
              }}
            >
              {tr(ctx.ir, 'form.saveDraft', 'ذخیره‌ی پیش‌نویس')}
            </button>
          )}
        </div>
      );
    }
    case 'Text': {
      const textKey = typeof p.textKey === 'string' ? p.textKey : undefined;
      const bind = typeof p.bind === 'string' ? p.bind : undefined;
      const text = textKey
        ? tr(ctx.ir, textKey, textKey)
        : bind
          ? formatBound(boundValue(node, ctx, row), typeof p.format === 'string' ? p.format : undefined) || '—'
          : '';
      const style: CSSProperties = {
        fontSize: sizeVar(p.fontSize ?? 'md'),
        fontWeight: `var(--pv-weight-${typeof p.weight === 'string' ? p.weight : 'regular'}, 400)`,
        color: irColorVar(typeof p.color === 'string' ? p.color : 'ink'),
        textAlign: (p.align as CSSProperties['textAlign']) ?? 'start',
        WebkitLineClamp: typeof p.maxLines === 'number' ? p.maxLines : undefined,
      };
      return (
        <div
          className={nodeClass(node, ctx, `pvc-text pvc-text-${String(p.weight ?? 'regular')}`)}
          style={style}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          onClick={commonClick}
        >
          {text}
        </div>
      );
    }
    case 'Button': {
      const style = typeof p.style === 'string' ? p.style : 'primary';
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      const enabled = p.enabled !== false;
      const icon = typeof p.icon === 'string' ? pvIcon(p.icon) : undefined;
      return (
        <button
          type="button"
          className={nodeClass(node, ctx, `pvc-btn pvc-btn-${style}${p.fullWidth === true ? ' pvc-btn-full' : ''}`)}
          disabled={!enabled && ctx.mode === 'play'}
          aria-label={typeof p.a11yLabelKey === 'string' ? tr(ctx.ir, p.a11yLabelKey, label) : undefined}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          onClick={(e) => {
            e.stopPropagation();
            if (editable) selectNode(ctx, e, node.id);
            else runEvent(ctx, node.events.tap, { rowId: row?.id != null ? String(row.id) : undefined });
          }}
        >
          {icon && <Icon name={icon} size={17} />}
          <span>{label}</span>
        </button>
      );
    }
    case 'TextField': {
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const value = typeof ctx.state.data[stateKey] === 'string' ? (ctx.state.data[stateKey] as string) : '';
      const error = ctx.state.errors[node.id];
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      const placeholder = tr(ctx.ir, typeof p.placeholderKey === 'string' ? p.placeholderKey : undefined, '');
      const kb = String(p.keyboard ?? 'text');
      const inputId = `pv-field-${node.id}`;
      const errorId = `${inputId}-error`;
      return (
        <div
          className={nodeClass(node, ctx, `pvc-field${error ? ' pvc-field-error' : ''}`)}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          onClick={(e) => {
            if (editable) selectNode(ctx, e, node.id);
          }}
        >
          <label className="pvc-field-label" htmlFor={inputId}>
            {label}
          </label>
          <input
            id={inputId}
            className="pvc-input"
            value={value}
            readOnly={editable}
            placeholder={placeholder}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            inputMode={kb === 'phone' ? 'tel' : kb === 'number' ? 'numeric' : kb === 'email' ? 'email' : 'text'}
            type={kb === 'phone' ? 'tel' : kb === 'number' ? 'number' : kb === 'email' ? 'email' : 'text'}
            onChange={(e) => {
              if (editable) return;
              ctx.setState((s) => {
                const errors = { ...s.errors };
                delete errors[node.id];
                return { ...s, data: { ...s.data, [stateKey]: e.target.value }, errors };
              });
            }}
          />
          {error && (
            <span className="pvc-field-error-text" id={errorId}>
              {error}
            </span>
          )}
        </div>
      );
    }
    case 'Select': {
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const value = typeof ctx.state.data[stateKey] === 'string' ? (ctx.state.data[stateKey] as string) : '';
      const options = Array.isArray(p.options) ? p.options : [];
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      const inputId = `pv-select-${node.id}`;
      return (
        <div
          className={nodeClass(node, ctx, 'pvc-field')}
          data-pnode={node.id}
          onClick={(e) => {
            if (editable) selectNode(ctx, e, node.id);
          }}
        >
          <label className="pvc-field-label" htmlFor={inputId}>
            {label}
          </label>
          <select
            id={inputId}
            className="pvc-input pvc-select"
            value={value}
            disabled={editable}
            onChange={(e) =>
              ctx.setState((s) => ({ ...s, data: { ...s.data, [stateKey]: e.target.value } }))
            }
          >
            {options.map((raw, i) => {
              const opt = raw as Record<string, Json>;
              const val = String(opt.value ?? i);
              return (
                <option key={val} value={val}>
                  {tr(ctx.ir, typeof opt.labelKey === 'string' ? opt.labelKey : '', val)}
                </option>
              );
            })}
          </select>
        </div>
      );
    }
    case 'Image': {
      const assetId =
        typeof p.bind === 'string'
          ? (() => {
              const v = boundValue(node, ctx, row);
              return typeof v === 'string' ? v : undefined;
            })()
          : typeof p.assetId === 'string'
            ? p.assetId
            : undefined;
      const src = assetSrc(ctx.ir, assetId);
      const alt = tr(ctx.ir, typeof p.altKey === 'string' ? p.altKey : undefined, '');
      const style: CSSProperties = {
        aspectRatio: typeof p.aspect === 'number' ? String(p.aspect) : '1',
        borderRadius: radiusVar(p.radius ?? 'md'),
        objectFit: (p.fit === 'contain' ? 'contain' : 'cover') as CSSProperties['objectFit'],
        width: typeof p.width === 'number' ? `${p.width}px` : '100%',
      };
      return (
        <div
          className={nodeClass(node, ctx, 'pvc-image-wrap')}
          data-pnode={node.id}
          style={{
            borderRadius: style.borderRadius,
            width: typeof p.width === 'number' ? `${p.width}px` : '100%',
          }}
          onClick={commonClick}
        >
          {src ? (
            <img className="pvc-image" style={style} src={src} alt={alt} draggable={false} />
          ) : (
            <div className="pvc-image pvc-image-placeholder" style={style}>
              <Icon name="image" size={22} />
            </div>
          )}
        </div>
      );
    }
    case 'List':
    case 'Grid': {
      const ds = typeof p.dataSource === 'string' ? p.dataSource : '';
      const table = ctx.ir.data.tables.find((t) => t.id === ds);
      const limit = typeof p.limit === 'number' ? p.limit : undefined;
      const template = node.children[0];
      const windowed = visibleRows(table?.rows ?? [], limit);
      const rows = ctx.scenario === 'empty' ? [] : windowed.rows;
      const isGrid = node.type === 'Grid';
      const cols = typeof p.columns === 'number' ? p.columns : 2;
      const rowTap = node.events.rowTap;
      const wrapStyle: CSSProperties = isGrid
        ? { display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 'var(--pv-space-md, 12px)' }
        : { display: 'flex', flexDirection: 'column', gap: 'var(--pv-space-md, 12px)' };
      let content: ReactNode;
      if (ctx.scenario === 'loading') {
        content = (
          <div className={isGrid ? 'pvc-grid' : 'pvc-list'} style={wrapStyle} data-state="loading">
            {Array.from({ length: isGrid ? 4 : 2 }).map((_, i) => (
              <div className="pvc-skeleton" key={i}>
                <div className="pvc-skeleton-img" />
                <div className="pvc-skeleton-line w70" />
                <div className="pvc-skeleton-line w45" />
              </div>
            ))}
          </div>
        );
      } else if (ctx.scenario === 'error') {
        content = (
          <div className="pvc-state-view" data-state="error">
            <span className="pvc-state-icon">
              <Icon name="close" size={20} />
            </span>
            <strong>{tr(ctx.ir, 'state.error', 'داده‌ها نیامدند')}</strong>
            <p>{tr(ctx.ir, 'state.errorHint', 'اتصال را بررسی کن و دوباره تلاش کن.')}</p>
            <button type="button" className="pvc-btn pvc-btn-secondary" onClick={() => ctx.onScenarioChange('normal')}>
              {tr(ctx.ir, 'state.retry', 'تلاش دوباره')}
            </button>
          </div>
        );
      } else if (!rows.length || !template) {
        content = (
          <div className="pvc-state-view" data-state="empty">
            <span className="pvc-state-icon">
              <Icon name="shop" size={20} />
            </span>
            <strong>{tr(ctx.ir, typeof p.emptyTextKey === 'string' ? p.emptyTextKey : undefined, 'چیزی اینجا نیست')}</strong>
          </div>
        );
      } else {
        content = (
          <div className={isGrid ? 'pvc-grid' : 'pvc-list'} style={wrapStyle} data-state="ready">
            {rows.map((r) => (
              <div
                key={String(r.id)}
                className="pvc-list-row"
                data-row-id={String(r.id)}
                onClick={(e) => {
                  if (editable) return;
                  if (rowTap) {
                    e.stopPropagation();
                    runEvent(ctx, rowTap, { rowId: String(r.id) });
                  }
                }}
              >
                <NodeView node={template} ctx={ctx} row={r} />
              </div>
            ))}
            {windowed.truncated ? (
              <small className="pvc-list-note" data-testid="list-window-note">
                نمایش {rows.length} مورد از {windowed.total} مورد برای روان ماندن گوشی ضعیف
              </small>
            ) : null}
          </div>
        );
      }
      return (
        <div
          className={nodeClass(node, ctx, `pvc-${node.type.toLowerCase()}`)}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              if (editable) selectNode(ctx, e, node.id);
              else if (node.events.tap) runEvent(ctx, node.events.tap);
            }
          }}
        >
          {content}
        </div>
      );
    }
    case 'Badge': {
      const bind = typeof p.bind === 'string' ? p.bind : undefined;
      const label = bind
        ? formatBound(boundValue(node, ctx, row))
        : tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      return (
        <span
          className={nodeClass(node, ctx, `pvc-badge pvc-tone-${typeof p.tone === 'string' ? p.tone : 'neutral'}`)}
          data-pnode={node.id}
          onClick={commonClick}
        >
          {label}
        </span>
      );
    }
    case 'Divider': {
      const thick = typeof p.thickness === 'number' ? p.thickness : 1;
      return (
        <hr
          className={nodeClass(node, ctx, 'pvc-divider')}
          style={{
            height: thick,
            background: irColorVar(typeof p.color === 'string' ? p.color : 'outline'),
          }}
          data-pnode={node.id}
        />
      );
    }
    case 'Spacer': {
      return (
        <div
          className={nodeClass(node, ctx, 'pvc-spacer')}
          style={{ height: spaceVar(p.size ?? 'md') }}
          data-pnode={node.id}
          onClick={commonClick}
        />
      );
    }
    case 'TopBar': {
      const title = tr(ctx.ir, typeof p.titleKey === 'string' ? p.titleKey : '', '');
      return (
        <header
          className={nodeClass(node, ctx, 'pvc-topbar')}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          onClick={commonClick}
        >
          {p.back === true ? (
            <button
              type="button"
              className="pvc-topbar-btn"
              aria-label={tr(ctx.ir, 'common.back', 'برگشت')}
              onClick={(e) => {
                e.stopPropagation();
                if (editable) {
                  selectNode(ctx, e, node.id);
                  return;
                }
                ctx.setState((s) => {
                  const history = [...s.history];
                  const back = history.pop();
                  const pageId = back && ctx.ir.pages.some((pg) => pg.id === back) ? back : ctx.ir.app.startPageId;
                  return { ...s, history, pageId, errors: {}, routeMiss: false };
                });
              }}
            >
              <Icon name="arrowBack" size={20} />
            </button>
          ) : (
            <span className="pvc-topbar-logo" aria-hidden="true">
              <Icon name="shop" size={17} />
            </span>
          )}
          <h1 className="pvc-topbar-title">{title}</h1>
        </header>
      );
    }
    case 'BottomNav': {
      const tabs = Array.isArray(p.tabs) ? p.tabs : [];
      return (
        <nav
          className={nodeClass(node, ctx, 'pvc-bottom-nav')}
          aria-label={tr(ctx.ir, 'common.nav', 'ناوبری برنامه')}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          onClick={(e) => {
            if (editable) selectNode(ctx, e, node.id);
          }}
        >
          {tabs.map((raw) => {
            const tab = raw as Record<string, Json>;
            const pageId = String(tab.pageId ?? '');
            const active = ctx.state.pageId === pageId;
            return (
              <button
                key={String(tab.id ?? pageId)}
                type="button"
                className={`pvc-nav-tab${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  if (editable) {
                    selectNode(ctx, e, node.id);
                    return;
                  }
                  ctx.setState((s) => ({
                    ...s,
                    history: [...s.history, s.pageId],
                    pageId,
                    errors: {},
                    routeMiss: false,
                    route: routeForPage(ctx.ir, pageId),
                  }));
                }}
              >
                <Icon name={pvIcon(typeof tab.icon === 'string' ? tab.icon : undefined)} size={19} />
                <span>{tr(ctx.ir, typeof tab.labelKey === 'string' ? tab.labelKey : '', '')}</span>
              </button>
            );
          })}
        </nav>
      );
    }
    case 'Banner': {
      const text = tr(ctx.ir, typeof p.textKey === 'string' ? p.textKey : '', '');
      const tone = typeof p.tone === 'string' ? p.tone : 'info';
      return (
        <div
          className={nodeClass(node, ctx, `pvc-banner pvc-tone-${tone}`)}
          data-pnode={node.id}
          onClick={commonClick}
        >
          <span className="pvc-banner-icon">
            <Icon name="sparkles" size={15} />
          </span>
          <span>{text}</span>
        </div>
      );
    }
    case 'Cart': {
      const items = normalizeCartItems(ctx.state.data.cartItems);
      const emptyText = tr(ctx.ir, typeof p.emptyTextKey === 'string' ? p.emptyTextKey : undefined, 'سبد خالی است');
      const totalLabel = tr(ctx.ir, typeof p.totalLabelKey === 'string' ? p.totalLabelKey : undefined, 'جمع');
      const checkoutWf = typeof p.checkoutWorkflowId === 'string' ? p.checkoutWorkflowId : undefined;
      const checkoutLabel = tr(ctx.ir, typeof p.checkoutLabelKey === 'string' ? p.checkoutLabelKey : undefined, 'ادامه');
      const cartTitle = typeof p.titleKey === 'string' ? tr(ctx.ir, p.titleKey, '') : '';
      const editableCart = Boolean(checkoutWf);
      const setItems = (updater: (items: CartItem[]) => CartItem[]) => {
        ctx.setState((s) => ({ ...s, data: { ...s.data, cartItems: updater(normalizeCartItems(s.data.cartItems)) as unknown as Json } }));
      };
      if (!items.length) {
        return (
          <div
            className={nodeClass(node, ctx, 'pvc-cart pvc-cart-empty')}
            data-pnode={node.id}
            data-testid={typeof p.testId === 'string' ? p.testId : undefined}
            onClick={commonClick}
          >
            <span className="pvc-state-icon">
              <Icon name="cart" size={22} />
            </span>
            <strong>{emptyText}</strong>
          </div>
        );
      }
      const total = cartTotal(ctx.ir, items);
      return (
        <div
          className={nodeClass(node, ctx, 'pvc-cart')}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          onClick={commonClick}
        >
          {cartTitle && <strong className="pvc-cart-title">{cartTitle}</strong>}
          {items.map((item) => {
            const row = findTableRow(ctx.ir, item.productId);
            const name = row && typeof row.name === 'string' ? row.name : item.productId;
            const price = row && typeof row.price === 'number' ? row.price : 0;
            const src = assetSrc(ctx.ir, row && typeof row.image === 'string' ? row.image : undefined);
            return (
              <div className="pvc-cart-item" key={item.productId} data-cart-item={item.productId}>
                <div className="pvc-cart-thumb">
                  {src ? <img src={src} alt={name} /> : <span>{name.slice(0, 1)}</span>}
                </div>
                <div className="pvc-cart-info">
                  <strong>{name}</strong>
                  <span>{formatMoneyFa(price * item.qty)}</span>
                </div>
                {editableCart ? (
                  <div className="pvc-qty">
                    <button
                      type="button"
                      aria-label="کم کردن"
                      disabled={editable}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (editable) return;
                        setItems((list) =>
                          list
                            .map((i) => (i.productId === item.productId ? { ...i, qty: i.qty - 1 } : i))
                            .filter((i) => i.qty > 0),
                        );
                      }}
                    >
                      <Icon name="minus" size={14} />
                    </button>
                    <span data-testid={`qty-${item.productId}`}>{formatBound(item.qty, 'number')}</span>
                    <button
                      type="button"
                      aria-label="زیاد کردن"
                      disabled={editable}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (editable) return;
                        setItems((list) =>
                          list.map((i) => (i.productId === item.productId ? { ...i, qty: i.qty + 1 } : i)),
                        );
                      }}
                    >
                      <Icon name="plus" size={14} />
                    </button>
                  </div>
                ) : (
                  <span className="pvc-cart-qty-label">× {formatBound(item.qty, 'number')}</span>
                )}
                {editableCart && (
                  <button
                    type="button"
                    className="pvc-cart-remove"
                    aria-label="حذف از سبد"
                    disabled={editable}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (editable) return;
                      setItems((list) => list.filter((i) => i.productId !== item.productId));
                    }}
                  >
                    <Icon name="trash" size={15} />
                  </button>
                )}
              </div>
            );
          })}
          <div className="pvc-cart-total">
            <span>{totalLabel}</span>
            <strong data-testid="cart-total">{formatMoneyFa(total)}</strong>
          </div>
          {checkoutWf && (
            <button
              type="button"
              className="pvc-btn pvc-btn-primary pvc-btn-full"
              data-testid={typeof p.testId === 'string' ? `${p.testId}-checkout` : undefined}
              onClick={(e) => {
                e.stopPropagation();
                if (editable) {
                  selectNode(ctx, e, node.id);
                  return;
                }
                runEvent(ctx, checkoutWf);
              }}
            >
              <Icon name="arrowBack" size={17} />
              <span>{checkoutLabel}</span>
            </button>
          )}
        </div>
      );
    }
    case 'Section': {
      const title = typeof p.titleKey === 'string' ? tr(ctx.ir, p.titleKey, '') : '';
      return (
        <section
          className={nodeClass(node, ctx, 'pvc-section' + surfaceClasses(node, row))}
          style={containerStyle(node)}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          data-drop-index={ctx.dropTarget?.parentId === node.id ? ctx.dropTarget.index : undefined}
          onClick={commonClick}
        >
          {title && <h2 className="pvc-section-title">{title}</h2>}
          {node.children.map((child) => (
            <NodeView key={child.id} node={child} ctx={ctx} row={row} />
          ))}
        </section>
      );
    }
    case 'Stack': {
      return (
        <div
          className={nodeClass(node, ctx, 'pvc-stack' + surfaceClasses(node, row))}
          style={containerStyle(node)}
          data-pnode={node.id}
          data-drop-index={ctx.dropTarget?.parentId === node.id ? ctx.dropTarget.index : undefined}
          onClick={commonClick}
        >
          {node.children.map((child) => (
            <NodeView key={child.id} node={child} ctx={ctx} row={row} />
          ))}
        </div>
      );
    }
    case 'Skeleton': {
      const h = typeof p.height === 'number' ? p.height : 16;
      return (
        <div
          className={nodeClass(node, ctx, 'pvc-skeleton-block')}
          style={{ height: h, borderRadius: radiusVar(typeof p.radius === 'string' ? p.radius : 'md') }}
          data-pnode={node.id}
          aria-hidden="true"
          onClick={commonClick}
        />
      );
    }
    case 'EmptyState': {
      const text = tr(ctx.ir, typeof p.textKey === 'string' ? p.textKey : undefined, 'چیزی اینجا نیست');
      const action = tr(ctx.ir, typeof p.actionLabelKey === 'string' ? p.actionLabelKey : undefined, '');
      return (
        <div
          className={nodeClass(node, ctx, 'pvc-state-view')}
          data-state="empty"
          data-pnode={node.id}
          onClick={(e) => {
            if (editable) selectNode(ctx, e, node.id);
            else if (node.events.tap) runEvent(ctx, node.events.tap);
          }}
        >
          <span className="pvc-state-icon"><Icon name={pvIcon(typeof p.icon === 'string' ? p.icon : 'shop')} size={20} /></span>
          <strong>{text}</strong>
          {action && <button type="button" className="pvc-btn pvc-btn-secondary" disabled={editable}>{action}</button>}
        </div>
      );
    }
    case 'ErrorState': {
      const text = tr(ctx.ir, typeof p.textKey === 'string' ? p.textKey : undefined, 'مشکلی پیش آمد');
      const action = tr(ctx.ir, typeof p.actionLabelKey === 'string' ? p.actionLabelKey : undefined, '');
      return (
        <div
          className={nodeClass(node, ctx, 'pvc-state-view')}
          data-state="error"
          data-pnode={node.id}
          onClick={(e) => {
            if (editable) selectNode(ctx, e, node.id);
            else if (node.events.tap) runEvent(ctx, node.events.tap);
          }}
        >
          <span className="pvc-state-icon"><Icon name={pvIcon(typeof p.icon === 'string' ? p.icon : 'close')} size={20} /></span>
          <strong>{text}</strong>
          {action && <button type="button" className="pvc-btn pvc-btn-secondary" disabled={editable}>{action}</button>}
        </div>
      );
    }
    case 'NumberField': {
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const raw = ctx.state.data[stateKey];
      const value = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw : '';
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      const error = ctx.state.errors[node.id];
      const unit = typeof p.unit === 'string' ? p.unit : '';
      return (
        <label className="pvc-field" data-pnode={node.id} onClick={(e) => editable && selectNode(ctx, e, node.id)}>
          <span className="pvc-field-label">{label}{unit ? ` (${unit})` : ''}</span>
          <input
            className={`pvc-input${error ? ' pvc-input-error' : ''}`}
            inputMode="decimal"
            disabled={editable || p.enabled === false}
            value={toPersianDigitsLocal(value)}
            aria-invalid={Boolean(error)}
            aria-label={label}
            onChange={(e) => {
              const latin = e.target.value
                .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
                .replace(/[^0-9.-]/g, '');
              const num = latin === '' ? 0 : Number(latin);
              ctx.setState((s) => {
                const errors = { ...s.errors };
                delete errors[node.id];
                return { ...s, data: { ...s.data, [stateKey]: Number.isFinite(num) ? num : 0 }, errors };
              });
            }}
          />
          {error && <span className="pvc-field-error" role="alert">{error}</span>}
        </label>
      );
    }
    case 'DateField': {
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const value = typeof ctx.state.data[stateKey] === 'string' ? (ctx.state.data[stateKey] as string) : '';
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      const error = ctx.state.errors[node.id];
      const calendar = p.calendar === 'gregorian' ? 'میلادی' : 'شمسی';
      return (
        <label className="pvc-field" data-pnode={node.id} onClick={(e) => editable && selectNode(ctx, e, node.id)}>
          <span className="pvc-field-label">{label} · {calendar}</span>
          <input
            className={`pvc-input${error ? ' pvc-input-error' : ''}`}
            dir="ltr"
            placeholder={p.calendar === 'gregorian' ? '2026-12-26' : '1404/09/25'}
            disabled={editable || p.enabled === false}
            value={value}
            aria-invalid={Boolean(error)}
            aria-label={label}
            onChange={(e) => {
              const next = e.target.value;
              ctx.setState((s) => {
                const errors = { ...s.errors };
                delete errors[node.id];
                return { ...s, data: { ...s.data, [stateKey]: next }, errors };
              });
            }}
          />
          {error && <span className="pvc-field-error" role="alert">{error}</span>}
        </label>
      );
    }
    case 'Toggle': {
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const on = ctx.state.data[stateKey] === true;
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      return (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          className={`pvc-toggle${on ? ' on' : ''}`}
          disabled={editable || p.enabled === false}
          data-pnode={node.id}
          onClick={(e) => {
            e.stopPropagation();
            if (editable) return selectNode(ctx, e, node.id);
            ctx.setState((s) => ({ ...s, data: { ...s.data, [stateKey]: !on }, errors: { ...s.errors, [node.id]: '' } }));
          }}
        >
          <span className="pvc-toggle-track"><i /></span>
          <span>{label}</span>
          <b>{on ? tr(ctx.ir, 'common.yes', 'بله') : tr(ctx.ir, 'common.no', 'خیر')}</b>
        </button>
      );
    }
    case 'Slider': {
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const min = typeof p.min === 'number' ? p.min : 0;
      const max = typeof p.max === 'number' ? p.max : 100;
      const step = typeof p.step === 'number' ? p.step : 1;
      const cur = typeof ctx.state.data[stateKey] === 'number' ? (ctx.state.data[stateKey] as number) : min;
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      return (
        <label className="pvc-field" data-pnode={node.id} onClick={(e) => editable && selectNode(ctx, e, node.id)}>
          <span className="pvc-field-label">{label} <b>{formatBound(cur, typeof p.format === 'string' ? p.format : undefined)}</b></span>
          <input
            type="range"
            className="pvc-slider"
            min={min}
            max={max}
            step={step}
            disabled={editable || p.enabled === false}
            value={cur}
            aria-label={label}
            onChange={(e) => {
              const num = Number(e.target.value);
              ctx.setState((s) => ({ ...s, data: { ...s.data, [stateKey]: num }, errors: { ...s.errors, [node.id]: '' } }));
            }}
          />
        </label>
      );
    }
    case 'RadioGroup': {
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const cur = typeof ctx.state.data[stateKey] === 'string' ? (ctx.state.data[stateKey] as string) : '';
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      const opts = Array.isArray(p.options) ? p.options : [];
      return (
        <fieldset className="pvc-radio-group" data-pnode={node.id}>
          <legend className="pvc-field-label">{label}</legend>
          {opts.map((raw) => {
            const opt = raw as Record<string, Json>;
            const val = String(opt.value ?? '');
            const optLabel = tr(ctx.ir, typeof opt.labelKey === 'string' ? opt.labelKey : '', val);
            return (
              <label key={val} className={`pvc-radio${cur === val ? ' active' : ''}`}>
                <input
                  type="radio"
                  name={node.id}
                  value={val}
                  checked={cur === val}
                  disabled={editable}
                  onChange={() => {
                    if (editable) return;
                    ctx.setState((s) => ({ ...s, data: { ...s.data, [stateKey]: val }, errors: { ...s.errors, [node.id]: '' } }));
                  }}
                />
                <span>{optLabel}</span>
              </label>
            );
          })}
          {ctx.state.errors[node.id] && <span className="pvc-field-error" role="alert">{ctx.state.errors[node.id]}</span>}
        </fieldset>
      );
    }
    case 'FileField': {
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const value = typeof ctx.state.data[stateKey] === 'string' ? (ctx.state.data[stateKey] as string) : '';
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      return (
        <div className="pvc-field" data-pnode={node.id}>
          <span className="pvc-field-label">{label}</span>
          <label className="pvc-file-field">
            <input
              type="file"
              accept={typeof p.accept === 'string' ? p.accept : undefined}
              disabled={editable}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                ctx.setState((s) => ({
                  ...s,
                  data: { ...s.data, [stateKey]: file.name, [`${stateKey}SizeMb`]: Math.round((file.size / 1048576) * 100) / 100 },
                  errors: { ...s.errors, [node.id]: '' },
                }));
              }}
            />
            <span>{value || tr(ctx.ir, 'form.chooseFile', 'انتخاب فایل')}</span>
          </label>
          {ctx.state.errors[node.id] && <span className="pvc-field-error" role="alert">{ctx.state.errors[node.id]}</span>}
        </div>
      );
    }
    case 'Video': {
      const title = tr(ctx.ir, typeof p.titleKey === 'string' ? p.titleKey : undefined, 'ویدیو');
      const asset = p.assetId ? ctx.ir.assets.find((a) => a.id === p.assetId) : undefined;
      const poster = asset?.kind === 'video' ? undefined : assetSrc(ctx.ir, asset?.id);
      const dur = typeof p.duration === 'string' ? p.duration : '۰:۴۵';
      return (
        <div
          className={`pvc-video${mediaPlaying ? ' playing' : ''}`}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          onClick={(e) => {
            if (editable) selectNode(ctx, e, node.id);
          }}
        >
          {poster && <img className="pvc-video-poster" src={poster} alt="" aria-hidden="true" />}
          <div className="pvc-video-overlay">
            <button
              type="button"
              className="pvc-media-play"
              aria-label={mediaPlaying ? tr(ctx.ir, 'media.pause', 'توقف') : tr(ctx.ir, 'media.play', 'پخش')}
              disabled={editable}
              onClick={(e) => {
                e.stopPropagation();
                if (!editable) setMediaPlaying((v) => !v);
              }}
            >
              <Icon name={mediaPlaying ? 'stop' : 'play'} size={20} />
            </button>
            <span className="pvc-media-title">{title}</span>
            <span className="pvc-media-time">{dur}</span>
          </div>
          <div className="pvc-video-bar"><i style={{ width: mediaPlaying ? '38%' : '8%' }} /></div>
        </div>
      );
    }
    case 'Audio': {
      const title = tr(ctx.ir, typeof p.titleKey === 'string' ? p.titleKey : undefined, 'صدا');
      const dur = typeof p.duration === 'string' ? p.duration : '۲:۱۰';
      return (
        <div
          className={`pvc-audio${mediaPlaying ? ' playing' : ''}`}
          data-pnode={node.id}
          data-testid={typeof p.testId === 'string' ? p.testId : undefined}
          onClick={(e) => {
            if (editable) selectNode(ctx, e, node.id);
          }}
        >
          <button
            type="button"
            className="pvc-media-play"
            aria-label={mediaPlaying ? tr(ctx.ir, 'media.pause', 'توقف') : tr(ctx.ir, 'media.play', 'پخش')}
            disabled={editable}
            onClick={(e) => {
              e.stopPropagation();
              if (!editable) setMediaPlaying((v) => !v);
            }}
          >
            <Icon name={mediaPlaying ? 'stop' : 'play'} size={17} />
          </button>
          <div className="pvc-audio-info">
            <strong>{title}</strong>
            <span className="pvc-audio-waves" aria-hidden="true">
              {[8, 16, 24, 12, 20, 10, 18, 26, 14, 9, 22, 16].map((h, i) => (
                <i key={i} style={{ height: h }} />
              ))}
            </span>
          </div>
          <span className="pvc-media-time">{dur}</span>
        </div>
      );
    }
    case 'Chart': {
      const title = tr(ctx.ir, typeof p.titleKey === 'string' ? p.titleKey : undefined, '');
      const ds = typeof p.dataSource === 'string' ? p.dataSource : '';
      const table = ds ? ctx.ir.data.tables.find((t) => t.id === ds) : undefined;
      const field = typeof p.valueField === 'string' ? p.valueField : undefined;
      let values: number[] = Array.isArray(p.values) ? (p.values as Json[]).map((v) => Number(v) || 0) : [];
      if (!values.length && table && field) {
        values = table.rows.map((r) => Number(r[field]) || 0).slice(0, 12);
      }
      if (!values.length) values = [4, 8, 6, 10, 7];
      const max = Math.max(1, ...values);
      const chartType = p.chartType === 'line' ? 'line' : 'bar';
      const w = 260;
      const h = 110;
      const points = values
        .map((v, i) => {
          const x = values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 20) + 10;
          const y = h - 12 - (v / max) * (h - 24);
          return `${Math.round(x)},${Math.round(y)}`;
        })
        .join(' ');
      return (
        <div className="pvc-chart" data-pnode={node.id} onClick={(e) => editable && selectNode(ctx, e, node.id)}>
          {title && <strong className="pvc-chart-title">{title}</strong>}
          {chartType === 'line' ? (
            <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={title || 'نمودار'}>
              <polyline points={points} fill="none" stroke="var(--pv-primary)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              {values.map((v, i) => {
                const x = values.length === 1 ? w / 2 : (i / (values.length - 1)) * (w - 20) + 10;
                const y = h - 12 - (v / max) * (h - 24);
                return <circle key={i} cx={x} cy={y} r="4" fill="var(--pv-surface)" stroke="var(--pv-primary)" strokeWidth="2.5" />;
              })}
            </svg>
          ) : (
            <div className="pvc-chart-bars" role="img" aria-label={title || 'نمودار'}>
              {values.map((v, i) => (
                <button
                  key={i}
                  type="button"
                  className={`pvc-chart-col${chartActive === i ? ' active' : ''}`}
                  data-active={chartActive === i ? 'true' : 'false'}
                  title={formatBound(v, 'number')}
                  aria-label={`نقطه‌ی ${toPersianDigitsLocal(i + 1)}: ${toPersianDigitsLocal(v)}`}
                  disabled={editable}
                  onClick={(e) => {
                    e.stopPropagation();
                    setChartActive(chartActive === i ? null : i);
                  }}
                >
                  <i style={{ height: `${Math.max(6, (v / max) * 100)}%` }} />
                  <span>{toPersianDigitsLocal(v)}</span>
                </button>
              ))}
            </div>
          )}
          {chartType === 'bar' && chartActive !== null && values[chartActive] !== undefined && (
            <span className="pvc-chart-readout" data-testid="chart-readout">
              مقدار انتخاب‌شده: {formatBound(values[chartActive], 'number')}
            </span>
          )}
        </div>
      );
    }
    case 'Calendar': {
      const title = tr(ctx.ir, typeof p.titleKey === 'string' ? p.titleKey : undefined, '');
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const selected = stateKey && typeof ctx.state.data[stateKey] === 'string' ? (ctx.state.data[stateKey] as string) : '';
      const cal = p.calendar === 'gregorian' ? 'gregorian' : 'jalali';
      const year = typeof p.year === 'number' ? p.year : cal === 'jalali' ? 1404 : 2026;
      const month = typeof p.month === 'number' ? p.month : cal === 'jalali' ? 9 : 12;
      const monthNames = cal === 'jalali'
        ? ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']
        : ['ژانویه', 'فوریه', 'مارس', 'آوریل', 'مه', 'ژوئن', 'ژوئیه', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر'];
      const days = cal === 'jalali' ? (month <= 6 ? 31 : month <= 11 ? 30 : 29) : [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][(month - 1 + 12) % 12];
      const offset = typeof p.startWeekday === 'number' ? p.startWeekday : cal === 'jalali' ? 1 : 2;
      const weekdays = cal === 'jalali' ? ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] : ['س', 'م', 'ت', 'چ', 'پ', 'ج', 'ش'];
      const cells: (number | null)[] = [...Array.from({ length: offset }, () => null), ...Array.from({ length: days }, (_, i) => i + 1)];
      const pad2 = (n: number) => String(n).padStart(2, '0');
      return (
        <div className="pvc-calendar" data-pnode={node.id} data-testid={typeof p.testId === 'string' ? p.testId : undefined} onClick={(e) => editable && selectNode(ctx, e, node.id)}>
          {title && <strong className="pvc-calendar-title">{title}</strong>}
          <div className="pvc-calendar-head">
            <span>{monthNames[Math.max(0, Math.min(11, month - 1))]} {toPersianDigitsLocal(year)}</span>
          </div>
          <div className="pvc-calendar-grid" role="grid">
            {weekdays.map((w, i) => <span key={`w${i}`} className="pvc-cal-weekday">{w}</span>)}
            {cells.map((d, i) => {
              if (d === null) return <span key={`e${i}`} />;
              const value = cal === 'jalali' ? `${year}/${pad2(month)}/${pad2(d)}` : `${year}-${pad2(month)}-${pad2(d)}`;
              const active = selected === value;
              return (
                <button
                  key={`d${d}`}
                  type="button"
                  className={`pvc-cal-day${active ? ' active' : ''}`}
                  disabled={editable}
                  aria-pressed={active}
                  aria-label={value}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (editable) return;
                    if (stateKey) ctx.setState((s) => ({ ...s, data: { ...s.data, [stateKey]: value }, errors: { ...s.errors, [node.id]: '' } }));
                  }}
                >
                  {toPersianDigitsLocal(d)}
                </button>
              );
            })}
          </div>
        </div>
      );
    }
    case 'CameraCapture':
    case 'GalleryPicker':
    case 'FilePicker':
    case 'ShareButton': {
      const label = tr(ctx.ir, typeof p.labelKey === 'string' ? p.labelKey : '', '');
      const stateKey = typeof p.stateKey === 'string' ? p.stateKey : '';
      const picked = stateKey && typeof ctx.state.data[stateKey] === 'string' ? (ctx.state.data[stateKey] as string) : '';
      const capKind = node.type === 'CameraCapture' ? 'camera' : node.type === 'GalleryPicker' ? 'gallery' : node.type === 'FilePicker' ? 'file' : 'share';
      const cap = ctx.ir.native.capabilities.find((c) => c.kind === capKind && c.enabled);
      const simulate = () => {
        if (editable) return;
        if (!cap) {
          ctx.setState((s) => ({ ...s, toast: 'این قابلیت روشن نیست؛ حالت جایگزین فعال است.' }));
          return;
        }
        if (node.type === 'ShareButton') {
          ctx.setState((s) => ({ ...s, toast: 'متن آماده‌ی اشتراک‌گذاری شد.' }));
        } else {
          const fake = node.type === 'CameraCapture' ? `photo_${Date.now() % 10000}.webp` : node.type === 'GalleryPicker' ? 'gallery_image.webp' : 'document.pdf';
          ctx.setState((s) => ({ ...s, data: { ...s.data, [stateKey]: fake }, toast: 'انتخاب شد.' }));
        }
      };
      return (
        <div className="pvc-native" data-pnode={node.id} data-testid={typeof p.testId === 'string' ? p.testId : undefined}>
          <button type="button" className="pvc-btn pvc-btn-secondary pvc-btn-full" disabled={editable} onClick={(e) => { e.stopPropagation(); simulate(); }}>
            <Icon name={node.type === 'ShareButton' ? 'share' : node.type === 'CameraCapture' ? 'image' : node.type === 'GalleryPicker' ? 'image' : 'download'} size={17} />
            <span>{label}</span>
          </button>
          {picked && <span className="pvc-native-picked" dir="ltr"><Icon name="check" size={14} /> {picked}</span>}
          {!cap && <span className="pvc-native-note">{tr(ctx.ir, 'native.fallback', 'دسترسی نیست؛ حالت جایگزین فعال است.')}</span>}
        </div>
      );
    }
    case 'LocationMap': {
      const title = tr(ctx.ir, typeof p.titleKey === 'string' ? p.titleKey : undefined, 'موقعیت');
      const hasLoc = ctx.ir.native.capabilities.some((c) => c.enabled && c.kind === 'location');
      const marker = { lat: 35.7153, lng: 51.4043 };
      const shop = { lat: 35.7219, lng: 51.4105 };
      const map = buildOfflineMap(marker, hasLoc, tr(ctx.ir, 'location.city', 'تهران'));
      return (
        <div className="pvc-map" data-pnode={node.id} data-testid={typeof p.testId === 'string' ? p.testId : undefined} onClick={(e) => editable && selectNode(ctx, e, node.id)}>
          <strong className="pvc-map-title">{title}</strong>
          {map.mode === 'unavailable' ? (
            <div className="pvc-state-view" data-state="empty">
              <span className="pvc-state-icon"><Icon name="location" size={20} /></span>
              <strong>{map.message}</strong>
            </div>
          ) : (
            <>
              <div className="pvc-map-grid" role="img" aria-label="نقشه‌ی آفلاین">
                {map.cells.map((cell) => (
                  <span key={`${cell.row}-${cell.col}`} className={cell.row === 2 && cell.col === 2 ? 'pvc-map-cell marker' : 'pvc-map-cell'}>
                    {cell.row === 2 && cell.col === 2 ? <Icon name="location" size={18} /> : cell.label ? cell.label : ''}
                  </span>
                ))}
              </div>
              <div className="pvc-map-meta">
                <span>{map.message}</span>
                <b>{formatDistance(haversineMeters(marker, shop))} تا فروشگاه</b>
              </div>
            </>
          )}
        </div>
      );
    }
    case 'SensorMonitor': {
      const title = tr(ctx.ir, typeof p.titleKey === 'string' ? p.titleKey : undefined, 'حسگرها');
      const snap = readSensors({ batteryPercent: 82, charging: false, network: 'wifi', lightLux: 320, motion: 'still' });
      return (
        <div className="pvc-sensors" data-pnode={node.id} data-testid={typeof p.testId === 'string' ? p.testId : undefined} onClick={(e) => editable && selectNode(ctx, e, node.id)}>
          <strong>{title}</strong>
          <div className="pvc-sensor-grid">
            <span><b>{toPersianDigitsLocal(snap.batteryPercent)}٪</b> باتری</span>
            <span><b>{snap.network === 'wifi' ? 'وای‌فای' : snap.network === 'cellular' ? 'داده' : 'آفلاین'}</b> شبکه</span>
            <span><b>{toPersianDigitsLocal(snap.lightLux)}</b> نور (لوکس)</span>
            <span><b>{snap.motion === 'still' ? 'ساکن' : snap.motion === 'walking' ? 'در راه' : 'متحرک'}</b> حرکت</span>
          </div>
        </div>
      );
    }
    case 'NotificationPanel': {
      const title = tr(ctx.ir, typeof p.titleKey === 'string' ? p.titleKey : undefined, 'اعلان‌ها');
      const hasCap = ctx.ir.native.capabilities.some((c) => c.enabled && c.kind === 'notifications');
      return (
        <div className="pvc-notification" data-pnode={node.id} data-testid={typeof p.testId === 'string' ? p.testId : undefined} onClick={(e) => editable && selectNode(ctx, e, node.id)}>
          <strong>{title}</strong>
          <div className="pvc-notif-card">
            <span className="pvc-notif-icon"><Icon name="receipt" size={16} /></span>
            <div>
              <b>{tr(ctx.ir, 'notif.sampleTitle', 'سفارش شما آماده شد')}</b>
              <small>{tr(ctx.ir, 'notif.sampleBody', 'برای دیدن جزئیات لمس کن')}</small>
            </div>
          </div>
          {!hasCap && <span className="pvc-native-note">{tr(ctx.ir, 'notif.denied', 'اجازه‌ی اعلان نیست؛ یادآوری داخل برنامه نشان داده می‌شود.')}</span>}
        </div>
      );
    }
    case 'PaymentPanel': {
      const title = tr(ctx.ir, typeof p.titleKey === 'string' ? p.titleKey : undefined, 'پرداخت');
      const hasCap = ctx.ir.native.capabilities.some((c) => c.enabled && c.kind === 'payment');
      const priceField = ctx.ir.data.tables.flatMap((t) => t.columns).find((c) => c.dataType === 'money')?.name ?? 'price';
      const rows = ctx.ir.data.tables.flatMap((t) => t.rows.map((r) => ({ ...r } as Record<string, Json>)));
      const items = Array.isArray(ctx.state.data.cartItems) ? (ctx.state.data.cartItems as Json[]) : [];
      const lines = cartLinesFromJson(items, rows.map((r) => ({ ...r, price: typeof r[priceField] === 'number' ? (r[priceField] as number) : 0 })));
      const totals = calculateTotals(lines, { shippingToman: 45000, freeShippingThreshold: 500000 });
      return (
        <div className="pvc-payment" data-pnode={node.id} data-testid={typeof p.testId === 'string' ? p.testId : undefined} onClick={(e) => editable && selectNode(ctx, e, node.id)}>
          <strong>{title}</strong>
          <div className="pvc-payment-row"><span>جمع کالاها</span><b>{formatToman(totals.subtotal)}</b></div>
          <div className="pvc-payment-row"><span>ارسال</span><b>{totals.shipping === 0 ? 'رایگان' : formatToman(totals.shipping)}</b></div>
          <div className="pvc-payment-total"><span>قابل پرداخت</span><b>{formatToman(totals.total)}</b></div>
          {!hasCap && <span className="pvc-native-note">{tr(ctx.ir, 'payment.fallback', 'درگاه غیرفعال است؛ پرداخت در محل فعال می‌ماند.')}</span>}
          <button type="button" className="pvc-btn pvc-btn-primary pvc-btn-full" disabled={editable || !hasCap || totals.total <= 0} onClick={(e) => {
            e.stopPropagation();
            if (editable) return;
            ctx.setState((s) => ({ ...s, toast: totals.total > 0 ? 'پرداخت با موفقیت انجام شد؛ رسید صادر شد.' : 'سبد خالی است.' }));
          }}>
            پرداخت {formatToman(totals.total)}
          </button>
        </div>
      );
    }
    default:
      return null;
  }
}

function toPersianDigitsLocal(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

export function PreviewApp({
  ir,
  mode,
  editingPageId,
  previewTheme,
  largeFont,
  scenario,
  onScenarioChange,
  selectedNodeId,
  onSelectNode,
  highlightIds = [],
  onDropComponent,
  onQuickAdd,
  initialRoute = null,
  onTraceChange,
}: PreviewAppProps) {
  const [session, setSession] = useState<PreviewState>(() => {
    if (mode === 'play' && initialRoute) {
      const res = resolveRoute(ir, initialRoute);
      return { ...createPreviewState(ir, res.pageId), routeMiss: res.notFound, route: res.route };
    }
    return createPreviewState(ir, mode === 'edit' ? editingPageId : undefined);
  });
  const [dropTarget, setDropTarget] = useState<{ parentId: string; index: number } | null>(null);
  const prevMode = useRef(mode);
  const prevPageId = useRef(editingPageId ?? ir.app.startPageId);

  useEffect(() => {
    if (prevMode.current !== mode) {
      prevMode.current = mode;
      if (mode === 'play') {
        setSession(createPreviewState(ir));
      } else {
        setSession((s) => ({
          ...s,
          pageId: editingPageId && ir.pages.some((p) => p.id === editingPageId) ? editingPageId : ir.app.startPageId,
          history: [],
          errors: {},
        }));
      }
    } else if (mode === 'edit' && editingPageId !== prevPageId.current) {
      prevPageId.current = editingPageId ?? ir.app.startPageId;
      if (editingPageId && ir.pages.some((p) => p.id === editingPageId)) {
        setSession((s) => ({ ...s, pageId: editingPageId, history: [], errors: {} }));
      }
    }
  }, [mode, editingPageId, ir]);

  useEffect(() => {
    if (!ir.pages.some((p) => p.id === session.pageId)) {
      setSession((s) => ({ ...s, pageId: ir.app.startPageId, history: [] }));
    }
  }, [ir, session.pageId]);

  useEffect(() => {
    onTraceChange?.(session.trace ?? []);
  }, [session.trace, onTraceChange]);

  useEffect(() => {
    if (!session.toast) return;
    const timer = window.setTimeout(() => {
      setSession((s) => (s.toast === session.toast ? { ...s, toast: null } : s));
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [session.toast]);

  const page = ir.pages.find((p) => p.id === session.pageId) ?? ir.pages[0];
  if (!page) return null;
  const systemReducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
  const motion = resolveMotion(ir, { systemReducedMotion });
  const goHome = () => {
    setSession((s) => ({ ...s, pageId: ir.app.startPageId, history: [], errors: {}, routeMiss: false }));
  };

  const ctx: RenderCtx = {
    ir,
    mode,
    page,
    state: session,
    selectedNodeId,
    highlightIds: new Set(highlightIds),
    scenario,
    onScenarioChange,
    onSelectNode,
    setState: setSession,
    dropTarget,
  };

  const hasDragPayload = (e: DragEvent) => {
    const types = Array.from(e.dataTransfer.types ?? []);
    return types.includes('application/x-andia-component') || types.includes('application/x-andia-move');
  };

  const computeDrop = (e: DragEvent): DropTarget | null => {
    const targetEl = (e.target as HTMLElement | null)?.closest?.('[data-pnode]') as HTMLElement | null;
    if (!targetEl) return null;
    if (targetEl.closest('.pvc-list-row')) return null;
    let node = findNode(page.root, targetEl.dataset.pnode ?? '');
    if (!node) return null;
    let parent = findParent(page.root, node.id);
    while (node && !isContainerKind(node.type)) {
      node = parent;
      parent = node ? findParent(page.root, node.id) : null;
    }
    if (!node || ['List', 'Grid'].includes(node.type)) return null;
    const containerEl = document.querySelector<HTMLElement>(
      `[data-page="${page.id}"] [data-pnode="${node.id}"]`,
    );
    if (!containerEl) return null;
    if (['List', 'Grid'].includes(node.type)) return null;
    const childEls = Array.from(containerEl.querySelectorAll<HTMLElement>(':scope > [data-pnode]'));
    const rtl = getComputedStyle(containerEl).direction === 'rtl';
    const horizontal = node.type === 'Row';
    let index = childEls.length;
    for (let i = 0; i < childEls.length; i += 1) {
      const rect = childEls[i].getBoundingClientRect();
      if (horizontal) {
        const mid = rect.left + rect.width / 2;
        if (rtl ? e.clientX > mid : e.clientX < mid) {
          index = i;
          break;
        }
      } else {
        const mid = rect.top + rect.height / 2;
        if (e.clientY < mid) {
          index = i;
          break;
        }
      }
    }
    return { pageId: page.id, parentId: node.id, index };
  };

  const onPageDragOver = (e: DragEvent) => {
    if (mode !== 'edit' || !onDropComponent || !hasDragPayload(e)) return;
    e.preventDefault();
    const target = computeDrop(e);
    if (!target) {
      if (dropTarget) setDropTarget(null);
      return;
    }
    if (!dropTarget || dropTarget.parentId !== target.parentId || dropTarget.index !== target.index) {
      setDropTarget({ parentId: target.parentId, index: target.index });
    }
  };

  const onPageDrop = (e: DragEvent) => {
    if (mode !== 'edit' || !onDropComponent) return;
    e.preventDefault();
    const target = computeDrop(e);
    const source = e.dataTransfer.getData('application/x-andia-component');
    const move = e.dataTransfer.getData('application/x-andia-move');
    setDropTarget(null);
    if (!target) return;
    if (source) {
      onDropComponent({ type: 'palette', component: source }, target);
    } else if (move) {
      try {
        const payload = JSON.parse(move) as { nodeId: string; pageId: string };
        onDropComponent({ type: 'move', ...payload }, target);
      } catch {
        /* payload خراب نادیده گرفته می‌شود */
      }
    }
  };

  const contentChildren = page.root.children.filter((c) => c.type !== 'TopBar' && c.type !== 'BottomNav');
  const isEmptyPage = contentChildren.length === 0 && page.root.type !== 'List' && page.root.type !== 'Grid';

  const style = {
    ...irPreviewStyle(ir, previewTheme),
    '--pv-font-scale': largeFont ? '1.16' : '1',
    '--pv-motion-fast': `${motion.durations.fast}ms`,
    '--pv-motion-normal': `${motion.durations.normal}ms`,
    '--pv-motion-slow': `${motion.durations.slow}ms`,
  } as CSSProperties;

  return (
    <div
      className={`pv-page ${mode === 'edit' ? 'pv-edit' : 'pv-play'}${largeFont ? ' pv-large-font' : ''}`}
      style={style}
      data-testid="preview-ir"
      data-page={page.id}
      data-mode={mode}
      data-transition={motion.pageAnimation}
      data-motion={motion.reduced ? 'reduced' : motion.weakDevice ? 'weak' : 'full'}
      dir={ir.i18n.locales.find((l) => l.code === ir.i18n.defaultLocale)?.dir ?? 'rtl'}
      onClick={() => {
        if (mode === 'edit') onSelectNode(page.id, null);
      }}
      onDragOver={onPageDragOver}
      onDrop={onPageDrop}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) setDropTarget(null);
      }}
    >
      {mode === 'play' && session.routeMiss && (
        <div className="pvc-route-miss" role="status" data-testid="route-miss">
          <strong>این مسیر پیدا نشد</strong>
          <span>مسیر «{session.route ?? '/'}» به صفحه‌ای وصل نیست.</span>
          <button type="button" className="pvc-btn pvc-btn-primary" onClick={goHome}>
            {tr(ir, 'nav.goHome', 'رفتن به خانه')}
          </button>
        </div>
      )}
      <div className={`pv-page-body pv-trans-${motion.pageAnimation}`} key={`${page.id}-${session.history.length}`}>
        <NodeView node={page.root} ctx={ctx} />
      </div>
      {mode === 'edit' && isEmptyPage && (
        <div className="pv-empty-guide" data-testid="empty-page-guide" onClick={(e) => e.stopPropagation()}>
          <span className="pv-empty-icon">
            <Icon name="plus" size={22} />
          </span>
          <strong>این صفحه هنوز خالی است</strong>
          <p>از پالت یک جزء بکش اینجا یا با یک کلیک شروع کن.</p>
          <div className="pv-empty-actions">
            <button type="button" className="pvc-btn pvc-btn-primary" onClick={() => onQuickAdd?.('Text')}>
              افزودن متن
            </button>
            <button type="button" className="pvc-btn pvc-btn-secondary" onClick={() => onQuickAdd?.('Button')}>
              افزودن دکمه
            </button>
          </div>
        </div>
      )}
      {session.toast && (
        <div className="pvc-toast" role="status" data-testid="preview-toast">
          {session.toast}
        </div>
      )}
    </div>
  );
}
