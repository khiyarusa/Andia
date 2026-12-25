import { useEffect, useState } from 'react';
import type { Json, Node, Page, ProjectIr } from '../ir/types';
import { translateKey } from '../ir/bus';
import {
  COLOR_VAR_OPTIONS,
  FONT_SIZE_LABELS,
  FONT_WEIGHT_LABELS,
  RADIUS_LABELS,
  SPACING_LABELS,
  tokenColorHex,
} from '../theme/tokenLabels';
import { Icon } from './Icon';
import { KIND_LABELS, findParent } from '../lib/componentFactory';
import { decodeBehavior, type BehaviorActionSpec, type BehaviorEvent } from '../lib/behavior';

interface InspectorProps {
  ir: ProjectIr;
  page: Page;
  nodeId: string;
  onClose: () => void;
  onPropSet: (nodeId: string, key: string, value: Json) => void;
  onPropRemove: (nodeId: string, key: string) => void;
  onTextSet: (key: string, value: string) => void;
  onMove: (nodeId: string, parentId: string, index: number) => void;
  onDuplicate: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
  onSetBehavior: (nodeId: string, event: BehaviorEvent, action: BehaviorActionSpec | null) => void;
}

function findNode(root: Node, id: string): Node | null {
  if (root.id === id) return root;
  for (const c of root.children) {
    const f = findNode(c, id);
    if (f) return f;
  }
  return null;
}

function textOf(ir: ProjectIr, key: unknown): string {
  if (typeof key !== 'string') return '';
  const value = translateKey(ir, key);
  return value === key ? '' : value;
}

function selectedBehavior(ir: ProjectIr, node: Node, event: BehaviorEvent) {
  const wfId = node.events[event];
  const wf = ir.logic.workflows.find((w) => w.id === wfId);
  if (!wf) return { wf, action: null as BehaviorActionSpec | null };
  const navigate = wf.steps.find((s) => s.op === 'navigate');
  const pageId = navigate && typeof navigate.params.pageId === 'string' ? navigate.params.pageId : null;
  if (wf.steps.some((s) => s.op === 'selectProduct') && pageId) {
    return { wf, action: { type: 'openProduct', pageId } as BehaviorActionSpec };
  }
  if (wf.steps.some((s) => s.op === 'cart.add')) {
    return { wf, action: { type: 'addToCart' } as BehaviorActionSpec };
  }
  if (pageId) return { wf, action: { type: 'navigate', pageId } as BehaviorActionSpec };
  return { wf, action: null };
}

function EditableText({
  label,
  value,
  multiline,
  onCommit,
}: {
  label: string;
  value: string;
  multiline?: boolean;
  onCommit: (next: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    setDraft(value);
  }, [value]);
  const commit = () => {
    const next = draft.trim();
    if (next && next !== value) onCommit(next);
    else if (!next) setDraft(value);
  };
  return (
    <label className="insp-field">
      <span className="insp-label">{label}</span>
      {multiline ? (
        <textarea
          className="insp-input"
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
      ) : (
        <input
          className="insp-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />
      )}
    </label>
  );
}

function SelectControl({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="insp-field">
      <span className="insp-label">{label}</span>
      <select className="insp-input insp-select" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function ColorSwatches({
  label,
  value,
  colors,
  allowTransparent,
  onChange,
}: {
  label: string;
  value: string;
  colors: Record<string, string>;
  allowTransparent?: boolean;
  onChange: (token: string) => void;
}) {
  const options = COLOR_VAR_OPTIONS.filter((t) => allowTransparent || t !== 'transparent');
  return (
    <div className="insp-field">
      <span className="insp-label">{label}</span>
      <div className="swatches" role="group" aria-label={label}>
        {options.map((token) => {
          const hex = tokenColorHex(token, colors);
          return (
            <button
              key={token}
              type="button"
              className={value === token ? 'swatch active' : 'swatch'}
              style={hex ? { background: hex } : undefined}
              title={token}
              aria-label={token}
              aria-pressed={value === token}
              onClick={() => onChange(token)}
              data-token={token}
            >
              {token === 'transparent' && <i />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function NumericControl({
  label,
  value,
  min,
  max,
  step,
  onCommit,
  onClear,
}: {
  label: string;
  value: number | undefined;
  min: number;
  max: number;
  step?: number;
  onCommit: (n: number) => void;
  onClear?: () => void;
}) {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value));
  useEffect(() => {
    setDraft(value === undefined ? '' : String(value));
  }, [value]);
  const commit = () => {
    if (draft.trim() === '') {
      onClear?.();
      return;
    }
    const n = Number(draft);
    if (Number.isFinite(n) && n >= min && n <= max) onCommit(n);
    else setDraft(value === undefined ? '' : String(value));
  };
  return (
    <label className="insp-field">
      <span className="insp-label">{label}</span>
      <input
        className="insp-input"
        type="number"
        min={min}
        max={max}
        step={step ?? 1}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
    </label>
  );
}

function CheckControl({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="insp-check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function SpacingOptions() {
  return Object.entries(SPACING_LABELS).map(([value, label]) => ({ value, label }));
}

function RadiusOptions() {
  return Object.entries(RADIUS_LABELS).map(([value, label]) => ({ value, label }));
}

function textKeyProps(node: Node): string[] {
  switch (node.type) {
    case 'Text':
      return node.props.textKey ? ['textKey'] : [];
    case 'Button':
      return ['labelKey'];
    case 'TextField':
      return ['labelKey', 'placeholderKey'];
    case 'Select':
      return ['labelKey'];
    case 'Image':
      return ['altKey'];
    case 'TopBar':
      return ['titleKey'];
    case 'Banner':
      return ['textKey'];
    case 'Badge':
      return node.props.labelKey ? ['labelKey'] : [];
    case 'Card':
      return node.props.titleKey ? ['titleKey'] : [];
    case 'Form':
      return ['submitLabelKey'];
    case 'List':
    case 'Grid':
      return ['emptyTextKey'];
    case 'Cart':
      return ['emptyTextKey', 'totalLabelKey', 'checkoutLabelKey'];
    default:
      return [];
  }
}

const KEY_LABELS: Record<string, string> = {
  textKey: 'متن',
  labelKey: 'برچسب',
  placeholderKey: 'راهنمای ورودی',
  altKey: 'متن جایگزین تصویر',
  titleKey: 'عنوان',
  submitLabelKey: 'برچسب دکمه‌ی ارسال',
  emptyTextKey: 'متن حالت خالی',
  totalLabelKey: 'برچسب جمع',
  checkoutLabelKey: 'برچسب ادامه‌ی خرید',
};

function BehaviorForm({
  ir,
  node,
  event,
  onSetBehavior,
}: {
  ir: ProjectIr;
  node: Node;
  event: BehaviorEvent;
  onSetBehavior: (nodeId: string, event: BehaviorEvent, action: BehaviorActionSpec | null) => void;
}) {
  const { wf, action } = selectedBehavior(ir, node, event);
  const kind = action?.type ?? 'none';
  const currentPage =
    action && (action.type === 'navigate' || action.type === 'openProduct')
      ? action.pageId
      : ir.pages[0]?.id ?? '';
  const kindOptions: { value: string; label: string }[] = [
    { value: 'none', label: 'بدون کار' },
    { value: `navigate:${ir.pages[0]?.id ?? ''}`, label: 'رفتن به صفحه…' },
    { value: 'addToCart', label: 'افزودن به سبد' },
  ];
  if (event === 'rowTap') {
    kindOptions.push({ value: `openProduct:${ir.pages[0]?.id ?? ''}`, label: 'انتخاب کالا و رفتن به صفحه…' });
  }
  const selectValue =
    kind === 'none' ? 'none' : kind === 'addToCart' ? 'addToCart' : `${kind}:${currentPage || ir.pages[0]?.id || ''}`;
  const needsPage = kind === 'navigate' || kind === 'openProduct';
  return (
    <div className="insp-section">
      <span className="insp-section-title">رفتار {event === 'rowTap' ? 'ردیف' : 'لمس'}</span>
      <SelectControl
        label="کاری که انجام شود"
        value={selectValue}
        options={kindOptions}
        onChange={(value) => {
          const next = decodeBehavior(value);
          if (!next) onSetBehavior(node.id, event, null);
          else if (next.type === 'navigate' || next.type === 'openProduct') {
            const pageId =
              currentPage && next.pageId !== ir.pages[0]?.id ? currentPage : next.pageId || ir.pages[0]?.id || '';
            onSetBehavior(node.id, event, { ...next, pageId });
          } else onSetBehavior(node.id, event, next);
        }}
      />
      {needsPage && (
        <SelectControl
          label="صفحه‌ی مقصد"
          value={currentPage}
          options={ir.pages.map((p) => ({ value: p.id, label: p.title }))}
          onChange={(pageId) => {
            const next: BehaviorActionSpec =
              kind === 'openProduct' ? { type: 'openProduct', pageId } : { type: 'navigate', pageId };
            onSetBehavior(node.id, event, next);
          }}
        />
      )}
      <p className="insp-note">{wf ? `ورک‌فلو: ${wf.title}` : 'هنوز رفتاری برای این جزء ثبت نشده است.'}</p>
    </div>
  );
}

export function InspectorPanel({
  ir,
  page,
  nodeId,
  onClose,
  onPropSet,
  onPropRemove,
  onTextSet,
  onMove,
  onDuplicate,
  onDelete,
  onSetBehavior,
}: InspectorProps) {
  const node = findNode(page.root, nodeId);
  if (!node) {
    return (
      <div className="inspector-panel">
        <div className="insp-empty">
          <Icon name="components" size={22} />
          <p>این جزء دیگر روی این صفحه نیست.</p>
          <button type="button" className="mini-btn" onClick={onClose}>
            بستن بازرس
          </button>
        </div>
      </div>
    );
  }
  const parent = findParent(page.root, nodeId);
  const index = parent ? parent.children.findIndex((c) => c.id === nodeId) : -1;
  const isRoot = page.root.id === node.id;
  const kindLabel = KIND_LABELS[node.type] ?? node.type;
  const colors = ir.theme.colors.light;
  const keys = textKeyProps(node);
  const isContainer = ['Column', 'Row', 'Box', 'Card', 'Form'].includes(node.type);
  const behaviorEvent: BehaviorEvent | null =
    node.type === 'List' || node.type === 'Grid' ? 'rowTap' : ['Button', 'Card', 'Box', 'Image', 'Banner'].includes(node.type) ? 'tap' : null;

  const fontSizes = Object.entries(FONT_SIZE_LABELS).map(([value, label]) => ({ value, label }));
  const weights = Object.entries(FONT_WEIGHT_LABELS).map(([value, label]) => ({ value, label }));
  const alignOptions = [
    { value: 'start', label: 'شروع' },
    { value: 'center', label: 'وسط' },
    { value: 'end', label: 'انتها' },
  ];

  const setProp = (key: string, value: Json) => onPropSet(node.id, key, value);

  return (
    <div className="inspector-panel" data-testid="inspector-panel">
      <header className="insp-head">
        <div className="insp-title">
          <span className="insp-kind">{kindLabel}</span>
          <strong>{node.name && node.name !== node.id ? node.name : kindLabel}</strong>
          <code dir="ltr">{node.id}</code>
        </div>
        <button type="button" className="icon-btn" aria-label="بستن بازرس" onClick={onClose}>
          <Icon name="close" size={17} />
        </button>
      </header>

      <div className="insp-body">
        <div className="insp-actions">
          <button
            type="button"
            className="mini-btn"
            disabled={isRoot || !parent || index <= 0}
            onClick={() => parent && onMove(node.id, parent.id, index - 1)}
            data-testid="insp-move-up"
          >
            بالا
          </button>
          <button
            type="button"
            className="mini-btn"
            disabled={isRoot || !parent || index >= parent.children.length - 1}
            onClick={() => parent && onMove(node.id, parent.id, index + 1)}
            data-testid="insp-move-down"
          >
            پایین
          </button>
          <button type="button" className="mini-btn" disabled={isRoot} onClick={() => onDuplicate(node.id)} data-testid="insp-duplicate">
            تکثیر
          </button>
          <button type="button" className="mini-btn danger" disabled={isRoot} onClick={() => onDelete(node.id)} data-testid="insp-delete">
            حذف
          </button>
        </div>

        {keys.length > 0 && (
          <div className="insp-section">
            <span className="insp-section-title">متن</span>
            {keys.map((key) => (
              <EditableText
                key={key}
                label={KEY_LABELS[key] ?? key}
                value={textOf(ir, node.props[key])}
                multiline={key === 'textKey' && node.type === 'Text'}
                onCommit={(next) => onTextSet(String(node.props[key]), next)}
              />
            ))}
            {node.props.bind !== undefined && (
              <p className="insp-note">
                این متن از داده‌ی ستون «{String(node.props.bind)}» می‌آید.
              </p>
            )}
          </div>
        )}

        {node.type === 'Text' && (
          <div className="insp-section">
            <span className="insp-section-title">ظاهر متن</span>
            <ColorSwatches label="رنگ" value={String(node.props.color ?? 'ink')} colors={colors} onChange={(t) => setProp('color', t)} />
            <div className="insp-grid-2">
              <SelectControl
                label="اندازه"
                value={String(node.props.fontSize ?? 'md')}
                options={fontSizes}
                onChange={(v) => setProp('fontSize', v)}
              />
              <SelectControl
                label="وزن"
                value={String(node.props.weight ?? 'regular')}
                options={weights}
                onChange={(v) => setProp('weight', v)}
              />
            </div>
            <SelectControl
              label="تراز"
              value={String(node.props.align ?? 'start')}
              options={alignOptions}
              onChange={(v) => setProp('align', v)}
            />
            <NumericControl
              label="بیشترین خط (خالی = بدون محدودیت)"
              value={typeof node.props.maxLines === 'number' ? node.props.maxLines : undefined}
              min={1}
              max={20}
              onCommit={(n) => setProp('maxLines', n)}
              onClear={() => node.props.maxLines !== undefined && onPropRemove(node.id, 'maxLines')}
            />
          </div>
        )}

        {isContainer && (
          <div className="insp-section">
            <span className="insp-section-title">چیدمان و رنگ</span>
            <ColorSwatches
              label="پس‌زمینه"
              value={String(node.props.background ?? 'transparent')}
              colors={colors}
              allowTransparent
              onChange={(t) => setProp('background', t)}
            />
            <div className="insp-grid-2">
              <SelectControl
                label="فاصله‌ی داخلی"
                value={String(node.props.padding ?? 'none')}
                options={SpacingOptions()}
                onChange={(v) => setProp('padding', v)}
              />
              <SelectControl
                label="فاصله‌ی اجزا"
                value={String(node.props.gap ?? 'sm')}
                options={SpacingOptions()}
                onChange={(v) => setProp('gap', v)}
              />
              <SelectControl
                label="گردی گوشه"
                value={String(node.props.radius ?? 'none')}
                options={RadiusOptions()}
                onChange={(v) => setProp('radius', v)}
              />
              <SelectControl
                label="تراز"
                value={String(node.props.align ?? 'stretch')}
                options={[...alignOptions, { value: 'stretch', label: 'کشیده' }]}
                onChange={(v) => setProp('align', v)}
              />
            </div>
            {node.type === 'Column' && (
              <CheckControl
                label="اسکرول عمودی"
                checked={node.props.scroll === true}
                onChange={(v) => (v ? setProp('scroll', true) : onPropRemove(node.id, 'scroll'))}
              />
            )}
          </div>
        )}

        {node.type === 'Button' && (
          <div className="insp-section">
            <span className="insp-section-title">ظاهر دکمه</span>
            <div className="insp-grid-2">
              <SelectControl
                label="سبک"
                value={String(node.props.style ?? 'primary')}
                options={[
                  { value: 'primary', label: 'اصلی' },
                  { value: 'secondary', label: 'فرعی' },
                  { value: 'soft', label: 'نرم' },
                  { value: 'ghost', label: 'بی‌رنگ' },
                  { value: 'danger', label: 'خطر' },
                ]}
                onChange={(v) => setProp('style', v)}
              />
              <SelectControl
                label="آیکون"
                value={String(node.props.icon ?? '')}
                options={[
                  { value: '', label: 'بدون آیکون' },
                  ...['shop', 'cart', 'home', 'plus', 'check', 'share', 'user', 'heart', 'star', 'gift', 'search'].map((v) => ({
                    value: v,
                    label: v,
                  })),
                ]}
                onChange={(v) => (v ? setProp('icon', v) : onPropRemove(node.id, 'icon'))}
              />
            </div>
            <CheckControl
              label="تمام‌عرض"
              checked={node.props.fullWidth === true}
              onChange={(v) => (v ? setProp('fullWidth', true) : onPropRemove(node.id, 'fullWidth'))}
            />
            <CheckControl
              label="فعال"
              checked={node.props.enabled !== false}
              onChange={(v) => (v ? onPropRemove(node.id, 'enabled') : setProp('enabled', false))}
            />
          </div>
        )}

        {node.type === 'Banner' && (
          <div className="insp-section">
            <span className="insp-section-title">نوع اعلان</span>
            <SelectControl
              label="رنگ پیام"
              value={String(node.props.tone ?? 'info')}
              options={[
                { value: 'info', label: 'اطلاع‌رسانی' },
                { value: 'success', label: 'موفقیت' },
                { value: 'warning', label: 'هشدار ملایم' },
                { value: 'danger', label: 'خطا' },
              ]}
              onChange={(v) => setProp('tone', v)}
            />
          </div>
        )}

        {node.type === 'Badge' && (
          <div className="insp-section">
            <span className="insp-section-title">نشان</span>
            <SelectControl
              label="رنگ"
              value={String(node.props.tone ?? 'neutral')}
              options={[
                { value: 'neutral', label: 'خاکستری' },
                { value: 'primary', label: 'سبز اصلی' },
                { value: 'accent', label: 'طلایی' },
                { value: 'success', label: 'موفقیت' },
                { value: 'danger', label: 'خطا' },
              ]}
              onChange={(v) => setProp('tone', v)}
            />
          </div>
        )}

        {node.type === 'TopBar' && (
          <div className="insp-section">
            <span className="insp-section-title">نوار بالا</span>
            <CheckControl
              label="دکمه‌ی برگشت"
              checked={node.props.back === true}
              onChange={(v) => (v ? setProp('back', true) : onPropRemove(node.id, 'back'))}
            />
          </div>
        )}

        {node.type === 'Image' && (
          <div className="insp-section">
            <span className="insp-section-title">تصویر</span>
            <p className="insp-note">
              {node.props.bind
                ? `تصویر از ستون «${String(node.props.bind)}» می‌آید.`
                : `دارایی: ${String(node.props.assetId ?? '—')}`}
            </p>
            <div className="insp-grid-2">
              <SelectControl
                label="برش"
                value={String(node.props.fit ?? 'cover')}
                options={[
                  { value: 'cover', label: 'پر کردن کادر' },
                  { value: 'contain', label: 'کامل در کادر' },
                ]}
                onChange={(v) => setProp('fit', v)}
              />
              <SelectControl
                label="گردی گوشه"
                value={String(node.props.radius ?? 'md')}
                options={RadiusOptions()}
                onChange={(v) => setProp('radius', v)}
              />
            </div>
            <div className="insp-grid-2">
              <NumericControl
                label="نسبت (عرض به ارتفاع)"
                value={typeof node.props.aspect === 'number' ? node.props.aspect : undefined}
                min={0.3}
                max={3.5}
                step={0.05}
                onCommit={(n) => setProp('aspect', n)}
              />
              <NumericControl
                label="عرض (خالی = تمام‌عرض)"
                value={typeof node.props.width === 'number' ? node.props.width : undefined}
                min={16}
                max={480}
                onCommit={(n) => setProp('width', n)}
                onClear={() => node.props.width !== undefined && onPropRemove(node.id, 'width')}
              />
            </div>
          </div>
        )}

        {node.type === 'Spacer' && (
          <div className="insp-section">
            <SelectControl
              label="اندازه‌ی فاصله"
              value={String(node.props.size ?? 'md')}
              options={SpacingOptions()}
              onChange={(v) => setProp('size', v)}
            />
          </div>
        )}

        {node.type === 'Divider' && (
          <div className="insp-section">
            <ColorSwatches
              label="رنگ خط"
              value={String(node.props.color ?? 'outline')}
              colors={colors}
              onChange={(t) => setProp('color', t)}
            />
            <NumericControl
              label="ضخامت"
              value={typeof node.props.thickness === 'number' ? node.props.thickness : 1}
              min={1}
              max={8}
              onCommit={(n) => setProp('thickness', n)}
            />
          </div>
        )}

        {node.type === 'TextField' && (
          <div className="insp-section">
            <span className="insp-section-title">ورودی</span>
            <SelectControl
              label="نوع کیبورد"
              value={String(node.props.keyboard ?? 'text')}
              options={[
                { value: 'text', label: 'متن' },
                { value: 'phone', label: 'شماره موبایل' },
                { value: 'number', label: 'عدد' },
                { value: 'email', label: 'ایمیل' },
              ]}
              onChange={(v) => setProp('keyboard', v)}
            />
            <p className="insp-note">استیت: {String(node.props.stateKey ?? '—')}</p>
            <p className="insp-note">
              قواعد اعتبارسنجی: {ir.logic.validations.filter((r) => r.fieldId === node.id).length} قانون
            </p>
          </div>
        )}

        {(node.type === 'List' || node.type === 'Grid') && (
          <div className="insp-section">
            <span className="insp-section-title">داده</span>
            <p className="insp-note">
              منبع: {ir.data.tables.find((t) => t.id === node.props.dataSource)?.displayName ?? String(node.props.dataSource ?? '—')}
            </p>
            {node.type === 'Grid' && (
              <NumericControl
                label="تعداد ستون"
                value={typeof node.props.columns === 'number' ? node.props.columns : 2}
                min={1}
                max={4}
                onCommit={(n) => setProp('columns', n)}
              />
            )}
            <NumericControl
              label="بیشترین تعداد (خالی = همه)"
              value={typeof node.props.limit === 'number' ? node.props.limit : undefined}
              min={1}
              max={200}
              onCommit={(n) => setProp('limit', n)}
              onClear={() => node.props.limit !== undefined && onPropRemove(node.id, 'limit')}
            />
          </div>
        )}

        {behaviorEvent && (
          <BehaviorForm ir={ir} node={node} event={behaviorEvent} onSetBehavior={onSetBehavior} />
        )}

        {node.type === 'Form' && (
          <div className="insp-section">
            <span className="insp-section-title">فرم</span>
            <p className="insp-note">
              ارسال به: {ir.logic.workflows.find((w) => w.id === node.props.submitWorkflowId)?.title ?? '—'}
            </p>
            <p className="insp-note">
              قواعد اعتبارسنجی داخل فرم: {ir.logic.validations.filter((r) => !!findNode(node, r.fieldId)).length} قانون
            </p>
          </div>
        )}

        {node.type === 'Cart' && (
          <div className="insp-section">
            <span className="insp-section-title">سبد خرید</span>
            <p className="insp-note">
              رفتن به سفارش: {ir.logic.workflows.find((w) => w.id === node.props.checkoutWorkflowId)?.title ?? '—'}
            </p>
          </div>
        )}

        {node.type === 'BottomNav' && (
          <div className="insp-section">
            <span className="insp-section-title">ناوبری پایین</span>
            <p className="insp-note">تب‌ها از بخش ناوبری برنامه می‌آیند و در این نسخه فقط‌خواندنی‌اند.</p>
          </div>
        )}
      </div>
    </div>
  );
}
