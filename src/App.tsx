import { useEffect, useState } from 'react';
import { ConfirmDialog, type ConfirmRequest } from './components/ConfirmDialog';
import { ExportDialog } from './components/ExportDialog';
import { QualityDialog } from './components/QualityDialog';
import { Icon } from './components/Icon';
import { PaletteDock } from './components/PaletteDock';
import { INPUT_LIBRARY, LAYOUT_LIBRARY, MEDIA_LIBRARY, NATIVE_LIBRARY } from './components/LibraryPanel';
import { ProjectDialog } from './components/ProjectDialog';
import { PhoneFrame } from './components/PhoneFrame';
import { RightRail, type RailSection } from './components/RightRail';
import { SidePanel, type SideTab } from './components/SidePanel';
import { StageToolbar, type DeviceSize, type PreviewScenario } from './components/StageToolbar';
import { TopBar, type EditorMode, type ThemeMode } from './components/TopBar';
import { LazyMonaco } from './editor/LazyMonaco';
import { fa } from './i18n/fa';
import shopTemplateJson from './generated/shop-template.json';
import { TemplateGallery } from './components/TemplateGallery';
import { CommandBus } from './ir/bus';
import { ProjectStore, type ProjectMeta } from './project/store';
import { templateById } from './logic/blocks';
import { makeCapability, syncCapability } from './native/capabilities';
import type { TraceEntry } from './logic/blocks';
import { colorsFromPrimary, themePreset, themePresetCommands } from './theme/presets';
import type { Command, Json, ProjectIr, Transaction } from './ir/types';
import { BusError } from './ir/types';
import type { AgentRunResponse } from './components/AgentPanel';
import { selfCheckAfterTransaction } from './agent/categories';
import {
  PALETTE_ITEMS,
  defaultDropContainer,
  findNode,
  isContainerKind,
  nextCloneId,
  planAddComponent,
  type PaletteKind,
} from './lib/componentFactory';
import type { BehaviorActionSpec, BehaviorEvent } from './lib/behavior';
import { PreviewApp, type DropPayload, type DropTarget } from './preview/PreviewApp';
import { cssVars, previewTokens, uiTokens } from './theme/tokens';
import './styles/app.css';
import './styles/project.css';

const initialProject = shopTemplateJson as unknown as ProjectIr;

function param(name: string): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(name);
}

function initialTheme(): ThemeMode {
  return param('theme') === 'dark' ? 'dark' : 'light';
}

function initialPreviewTheme(): ThemeMode {
  return param('previewTheme') === 'dark' ? 'dark' : 'light';
}

function initialDevice(): DeviceSize {
  const value = param('device');
  return value === 'small' || value === 'large' ? value : 'medium';
}

function initialMode(): EditorMode {
  return param('mode') === 'play' ? 'play' : 'edit';
}

function initialScenario(): PreviewScenario {
  const value = param('scenario');
  return value === 'empty' || value === 'loading' || value === 'error' ? value : 'normal';
}

interface AfterAction {
  selectNodeId?: string | null;
  highlight?: boolean;
}

interface PendingConfirm {
  request: ConfirmRequest;
  commands: Command[];
  after?: AfterAction;
}

export default function App() {
  const [bus] = useState(() => new CommandBus(initialProject));
  const [ir, setIr] = useState<ProjectIr>(bus.state);
  const [undoDepth, setUndoDepth] = useState(bus.undoDepth);
  const [redoDepth, setRedoDepth] = useState(bus.redoDepth);
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const [previewTheme, setPreviewTheme] = useState<ThemeMode>(initialPreviewTheme);
  const [device, setDevice] = useState<DeviceSize>(initialDevice);
  const [landscape, setLandscape] = useState(false);
  const [largeFont, setLargeFont] = useState(param('font') === 'large');
  const [safeArea, setSafeArea] = useState(param('safeArea') !== 'off');
  const [scenario, setScenario] = useState<PreviewScenario>(initialScenario);
  const [activeRail, setActiveRail] = useState<RailSection>('pages');
  const [sideOpen, setSideOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [qualityOpen, setQualityOpen] = useState(param('quality') !== null);
  const [projectOpen, setProjectOpen] = useState(false);
  const [projectStore] = useState(() => new ProjectStore());
  const [projectMetaState, setProjectMetaState] = useState<ProjectMeta | null>(null);
  const [traceEntries, setTraceEntries] = useState<TraceEntry[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<SideTab>('agent');
  const [highlightIds, setHighlightIds] = useState<string[]>([]);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [initialRoute] = useState<string | null>(() => {
    const r = param('route');
    if (r) return r;
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#/')) return window.location.hash.slice(1);
    return null;
  });
  const [editingPageId, setEditingPageId] = useState<string>(() => {
    const wanted = param('page');
    if (wanted && initialProject.pages.some((p) => p.id === wanted)) return wanted;
    return initialProject.app.startPageId;
  });

  const syncBus = () => {
    setIr(bus.state);
    setUndoDepth(bus.undoDepth);
    setRedoDepth(bus.redoDepth);
  };

  useEffect(() => {
    try {
      const saved = projectStore.save(bus.state);
      setProjectMetaState(saved);
      bus.createCheckpoint('ذخیره‌ی خودکار', true);
    } catch {
      setProjectMetaState(null);
    }
  }, [ir, bus, projectStore]);

  useEffect(() => {
    document.documentElement.lang = 'fa';
    document.documentElement.dir = 'rtl';
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (!sideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSideOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sideOpen]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!highlightIds.length) return;
    const timer = window.setTimeout(() => setHighlightIds([]), 1600);
    return () => window.clearTimeout(timer);
  }, [highlightIds]);

  useEffect(() => {
    if (!ir.pages.some((p) => p.id === editingPageId)) {
      setEditingPageId(ir.app.startPageId);
    }
  }, [ir, editingPageId]);

  useEffect(() => {
    if (selectedNodeId && !ir.pages.some((p) => findNode(p.root, selectedNodeId))) {
      setSelectedNodeId(null);
      setSideTab('agent');
    }
  }, [ir, selectedNodeId]);

  const applyAfter = (after?: AfterAction) => {
    if (!after) return;
    if (after.selectNodeId !== undefined) {
      setSelectedNodeId(after.selectNodeId);
      setSideTab(after.selectNodeId ? 'inspector' : 'agent');
      if (after.selectNodeId) setSideOpen(true);
    }
    if (after.highlight && after.selectNodeId) setHighlightIds([after.selectNodeId]);
  };

  const dispatch = (title: string, commands: Command[], after?: AfterAction): boolean => {
    try {
      bus.applyTransaction({ title, actor: 'human', commands }, { confirmed: false });
      syncBus();
      applyAfter(after);
      return true;
    } catch (e) {
      if (e instanceof BusError) {
        if (e.data.kind === 'confirmationRequired') {
          setPendingConfirm({
            request: {
              title: e.data.title ?? title,
              reasons: e.data.reasons ?? [],
              diff: e.data.diff ?? [],
            },
            commands,
            after,
          });
          return false;
        }
        const msg = e.data.issues?.[0]?.message ?? e.data.message ?? 'انجام نشد؛ ورودی را بررسی کن.';
        setToast(msg);
        return false;
      }
      setToast('انجام نشد؛ دوباره تلاش کن.');
      return false;
    }
  };

  const confirmPending = () => {
    if (!pendingConfirm) return;
    try {
      bus.applyTransaction(
        { title: pendingConfirm.request.title, actor: 'human', commands: pendingConfirm.commands },
        { confirmed: true },
      );
      syncBus();
      applyAfter(pendingConfirm.after);
      setToast('انجام شد.');
    } catch (e) {
      const msg = e instanceof BusError ? e.data.issues?.[0]?.message ?? e.data.message ?? 'انجام نشد' : 'انجام نشد';
      setToast(msg);
    }
    setPendingConfirm(null);
  };

  const onRailSelect = (id: RailSection) => {
    setActiveRail(id);
    if (id === 'templates') {
      setTemplateOpen(true);
      return;
    }
    if (id === 'output') {
      setExportOpen(true);
      return;
    }
    if (id !== 'pages') {
      const names: Record<RailSection, string> = {
        pages: fa.rail.pages,
        components: fa.rail.components,
        data: fa.rail.data,
        logic: fa.rail.logic,
        templates: fa.rail.templates,
        output: fa.rail.output,
      };
      setToast(fa.rail.soon(names[id]));
    }
  };

  const onUndo = () => {
    try {
      bus.undo('human');
      syncBus();
      setToast('آخرین تغییر برگشت داده شد.');
    } catch {
      setToast('چیزی برای برگشت نیست.');
    }
  };

  const onRedo = () => {
    try {
      bus.redo('human');
      syncBus();
      setToast('تغییر دوباره اعمال شد.');
    } catch {
      setToast('چیزی برای از نو نیست.');
    }
  };

  const onSelectNode = (pageId: string, nodeId: string | null) => {
    if (nodeId) {
      setEditingPageId(pageId);
      setSelectedNodeId(nodeId);
      setSideTab('inspector');
      setSideOpen(true);
    } else {
      setSelectedNodeId(null);
      setSideTab('agent');
    }
  };

  const currentPage = ir.pages.find((p) => p.id === editingPageId) ?? ir.pages[0];

  const addComponentAt = (kind: PaletteKind, pageId: string, parentId: string, index?: number | null) => {
    const plan = planAddComponent(ir, kind, pageId, parentId, index);
    if ('error' in plan) {
      setToast(plan.error);
      return;
    }
    dispatch(plan.title, plan.commands, { selectNodeId: plan.nodeId, highlight: true });
  };

  const addKindToSelection = (kind: PaletteKind) => {
    if (!currentPage) return;
    let parentId = defaultDropContainer(currentPage);
    if (selectedNodeId) {
      const selected = findNode(currentPage.root, selectedNodeId);
      if (selected && isContainerKind(selected.type) && !['List', 'Grid'].includes(selected.type)) {
        parentId = selected.id;
      } else {
        // اگر جزء انتخاب‌شده برگ است، در همان ظرف والدش اضافه کن
        let cursor = selected;
        while (cursor) {
          const parent = findParentNode(currentPage.root, cursor.id);
          if (parent && isContainerKind(parent.type) && !['List', 'Grid'].includes(parent.type)) {
            parentId = parent.id;
            break;
          }
          cursor = parent;
        }
      }
    }
    addComponentAt(kind, currentPage.id, parentId, null);
  };

  const onDropComponent = (payload: DropPayload, target: DropTarget) => {
    if (payload.type === 'palette') {
      if (!PALETTE_ITEMS.some((i) => i.kind === payload.component)) return;
      addComponentAt(payload.component as PaletteKind, target.pageId, target.parentId, target.index);
      return;
    }
    if (payload.pageId !== target.pageId) {
      setToast('جابه‌جایی جزء بین دو صفحه پشتیبانی نمی‌شود.');
      return;
    }
    dispatch(
      'جابه‌جایی جزء',
      [
        {
          type: 'componentMove',
          pageId: target.pageId,
          nodeId: payload.nodeId,
          newParentId: target.parentId,
          index: target.index,
        },
      ],
      { selectNodeId: payload.nodeId, highlight: true },
    );
  };

  const onQuickAdd = (kind: 'Text' | 'Button') => {
    if (!currentPage) return;
    addComponentAt(kind, currentPage.id, defaultDropContainer(currentPage), null);
  };

  const runAgentTransaction = (
    tx: Transaction,
    _focus?: { pageId?: string; nodeId?: string },
    options?: { confirmed?: boolean },
  ): AgentRunResponse => {
    try {
      const result = bus.applyTransaction(tx, { confirmed: Boolean(options?.confirmed) });
      syncBus();
      const check = selfCheckAfterTransaction(bus.state);
      return { ok: true, result, selfCheck: check };
    } catch (e) {
      if (e instanceof BusError) {
        if (e.data.kind === 'confirmationRequired') {
          return {
            ok: false,
            needsConfirmation: true,
            confirmTitle: e.data.title,
            reasons: e.data.reasons ?? [],
            diff: e.data.diff ?? [],
            error: 'این تغییر به تأیید جدا نیاز دارد.',
          };
        }
        const message = e.data.issues?.[0]?.message ?? e.data.message ?? e.data.kind;
        return { ok: false, error: message };
      }
      return { ok: false, error: 'انجام نشد' };
    }
  };

  const undoToDepth = (depth: number) => {
    while (bus.undoDepth > depth) {
      try {
        bus.undo('human');
      } catch {
        break;
      }
    }
    syncBus();
  };

  const focusFromAgent = (pageId?: string, nodeId?: string) => {
    setMode('edit');
    if (pageId && bus.state.pages.some((p) => p.id === pageId)) {
      setEditingPageId(pageId);
    }
    if (nodeId) {
      setSelectedNodeId(nodeId);
      setHighlightIds([nodeId]);
    }
  };

  const createAgentCheckpoint = (name: string) => {
    bus.createCheckpoint(name, true);
    syncBus();
  };

  const inspectorHandlers = {
    onPropSet: (nodeId: string, key: string, value: Json) => {
      dispatch('تغییر ظاهر جزء', [
        { type: 'componentPropSet', pageId: editingPageId, nodeId, key, value },
      ]);
    },
    onPropRemove: (nodeId: string, key: string) => {
      dispatch('حذف ویژگی جزء', [
        { type: 'componentPropRemove', pageId: editingPageId, nodeId, key },
      ]);
    },
    onTextSet: (key: string, value: string) => {
      dispatch('ویرایش متن', [{ type: 'textSet', key, value, locale: null }]);
    },
    onMove: (nodeId: string, parentId: string, index: number) => {
      dispatch(
        'جابه‌جایی جزء',
        [{ type: 'componentMove', pageId: editingPageId, nodeId, newParentId: parentId, index }],
        { selectNodeId: nodeId, highlight: true },
      );
    },
    onDuplicate: (nodeId: string) => {
      const cloneId = nextCloneId(ir, nodeId);
      dispatch(
        'تکثیر جزء',
        [{ type: 'componentDuplicate', pageId: editingPageId, nodeId }],
        { selectNodeId: cloneId, highlight: true },
      );
    },
    onDelete: (nodeId: string) => {
      dispatch(
        'حذف جزء',
        [{ type: 'componentRemove', pageId: editingPageId, nodeId }],
        { selectNodeId: null },
      );
    },
    onSetBehavior: (nodeId: string, event: BehaviorEvent, action: BehaviorActionSpec | null) => {
      dispatch(
        'تنظیم رفتار جزء',
        [{ type: 'behaviorSet', pageId: editingPageId, nodeId, event, action }],
        { selectNodeId: nodeId },
      );
    },
  };

  const style = {
    ...cssVars(uiTokens[theme]),
    ...cssVars(previewTokens[previewTheme]),
  };

  return (
    <div className="app-shell" style={style} dir="rtl" data-theme={theme} data-testid="app-shell">
      <TopBar
        mode={mode}
        onModeChange={(m) => {
          setMode(m);
          if (m === 'edit') setSelectedNodeId(null);
          setSideTab('agent');
        }}
        theme={theme}
        onThemeToggle={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onOpenCode={() => setEditorOpen(true)}
        onOpenHistory={() => setToast('تاریخچه‌ی فرمان‌ها در گام ایجنت کامل می‌شود.')}
        onOpenExport={() => setExportOpen(true)}
        onOpenProject={() => setProjectOpen(true)}
        onOpenQuality={() => setQualityOpen(true)}
        canUndo={undoDepth > 0}
        canRedo={redoDepth > 0}
        onUndo={onUndo}
        onRedo={onRedo}
      />

      <div className="workspace">
        <RightRail
          active={activeRail}
          onSelect={onRailSelect}
          panelOpen={sideOpen}
          onTogglePanel={() => setSideOpen((v) => !v)}
        />

        <main className="stage-wrap">
          <StageToolbar
            device={device}
            onDevice={setDevice}
            landscape={landscape}
            onRotate={() => setLandscape((v) => !v)}
            previewTheme={previewTheme}
            onPreviewTheme={() => setPreviewTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            largeFont={largeFont}
            onLargeFont={() => setLargeFont((v) => !v)}
            safeArea={safeArea}
            onSafeArea={() => setSafeArea((v) => !v)}
            scenario={scenario}
            onScenario={setScenario}
          />
          {mode === 'edit' && (
            <div className="page-switcher" role="tablist" aria-label="صفحه‌های برنامه">
              {ir.pages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={editingPageId === p.id}
                  className={editingPageId === p.id ? 'page-pill active' : 'page-pill'}
                  onClick={() => {
                    setEditingPageId(p.id);
                    setSelectedNodeId(null);
                    setSideTab('agent');
                  }}
                  data-testid={`page-pill-${p.id}`}
                >
                  {p.title}
                </button>
              ))}
            </div>
          )}
          <div className="stage">
            {mode === 'edit' && <PaletteDock onAdd={addKindToSelection} />}
            <PhoneFrame
              device={device}
              landscape={landscape}
              largeFont={largeFont}
              safeArea={safeArea && mode === 'edit'}
              previewTheme={previewTheme}
            >
              <PreviewApp
                ir={ir}
                mode={mode}
                editingPageId={editingPageId}
                previewTheme={previewTheme}
                largeFont={largeFont}
                scenario={scenario}
                onScenarioChange={setScenario}
                selectedNodeId={selectedNodeId}
                onSelectNode={onSelectNode}
                highlightIds={highlightIds}
                onDropComponent={onDropComponent}
                onQuickAdd={onQuickAdd}
                initialRoute={initialRoute}
                onTraceChange={setTraceEntries}
              />
            </PhoneFrame>
          </div>
          {mode === 'play' && (
            <div className="mode-banner" role="status">
              <Icon name="play" size={13} />
              حالت اجرا؛ اپ را مثل کاربر نهایی امتحان کن
            </div>
          )}
          {toast && (
            <div className="toast" role="status" data-testid="toast">
              {toast}
            </div>
          )}
        </main>

        <SidePanel
          ir={ir}
          pageId={editingPageId}
          activeTab={sideTab}
          onTab={setSideTab}
          open={sideOpen}
          onClose={() => setSideOpen(false)}
          selectedNodeId={selectedNodeId}
          onCloseInspector={() => {
            setSelectedNodeId(null);
            setSideTab('agent');
          }}
          agent={{
            ir,
            undoDepth,
            onRunTransaction: runAgentTransaction,
            onUndoToDepth: undoToDepth,
            onFocus: focusFromAgent,
            onCheckpoint: createAgentCheckpoint,
          }}
          onAddKind={addKindToSelection}
          libraryItems={[...LAYOUT_LIBRARY, ...INPUT_LIBRARY, ...MEDIA_LIBRARY, ...NATIVE_LIBRARY]}
          onApplyThemePreset={(presetId) => {
            const preset = themePreset(presetId);
            if (!preset) return;
            dispatch(
              `اعمال تم «${preset.name}»`,
              themePresetCommands(colorsFromPrimary(preset.seed)),
              { selectNodeId: null },
            );
          }}
          onSetFont={(family) => {
            dispatch('تغییر فونت برنامه', [{ type: 'themeFontSet', fontFamily: family }]);
          }}
          onApplyTemplate={(templateId) => {
            if (!selectedNodeId) {
              setToast('اول یک جزء روی بوم انتخاب کن.');
              return;
            }
            const tpl = templateById(templateId);
            if (!tpl) return;
            const built = tpl.build(ir, editingPageId, selectedNodeId);
            const commands: Command[] = [];
            const localeStrings = ir.i18n.strings[ir.i18n.defaultLocale] ?? {};
            if (!Object.prototype.hasOwnProperty.call(localeStrings, 'wf_message_text')) {
              commands.push({ type: 'textSet', key: 'wf_message_text', value: 'انجام شد!', locale: null });
            }
            commands.push({ type: 'workflowSet', workflow: built.workflow });
            commands.push({ type: 'eventSet', pageId: editingPageId, nodeId: selectedNodeId, event: 'tap', workflowId: built.workflow.id });
            dispatch(`اعمال رفتار «${tpl.label}»`, commands, { selectNodeId: selectedNodeId, highlight: true });
          }}
          onToggleNative={(kind, enabled) => {
            const existing = ir.native.capabilities.find((c) => c.kind === kind);
            const capability = existing ? syncCapability(existing, enabled) : makeCapability(kind, undefined, enabled);
            dispatch(
              enabled ? `روشن کردن قابلیت نیتیو «${kind}»` : `خاموش کردن قابلیت نیتیو «${kind}»`,
              [{ type: 'nativeCapabilitySet', capability }],
            );
          }}
          trace={traceEntries}
          onOpenDsl={() => setEditorOpen(true)}
          onCustomAddFile={(file) =>
            dispatch('افزودن کد سفارشی Kotlin/Compose', [{ type: 'customCodeSet', file }])
          }
          onCustomRemoveFile={(id) =>
            dispatch('حذف فایل کد سفارشی', [{ type: 'customCodeRemove', id }])
          }
          onCustomAddComponent={(component) =>
            dispatch('افزودن جزء سفارشی', [{ type: 'customComponentSet', component }])
          }
          onCustomRemoveComponent={(id) =>
            dispatch('حذف جزء سفارشی', [{ type: 'customComponentRemove', id }])
          }
          onPluginInstall={(plugin) =>
            dispatch('نصب افزونه', [{ type: 'pluginInstall', plugin }])
          }
          onPluginUpdate={(plugin) =>
            dispatch('به‌روزرسانی افزونه', [{ type: 'pluginUpdate', plugin }])
          }
          onPluginRemove={(id) =>
            dispatch('حذف افزونه', [{ type: 'pluginRemove', id }])
          }
          onPluginSetting={(id, key, value) =>
            dispatch('تنظیم افزونه', [{ type: 'pluginSettingSet', id, key, value }])
          }
          {...inspectorHandlers}
        />
      </div>

      {pendingConfirm && (
        <ConfirmDialog
          request={pendingConfirm.request}
          onConfirm={confirmPending}
          onCancel={() => setPendingConfirm(null)}
        />
      )}
      {templateOpen && (
        <div className="modal-backdrop" role="presentation">
          <div
            className="template-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="قالب‌ها"
            data-testid="template-dialog"
          >
            <header>
              <strong>قالب‌ها</strong>
              <button type="button" className="mini-btn" onClick={() => setTemplateOpen(false)}>
                بستن
              </button>
            </header>
            <div className="template-card">
              <span className="template-badge">آماده</span>
              <h3>فروشگاه کوچک</h3>
              <p>
                پنج صفحه‌ی خانه، کالاها، جزئیات کالا، سبد خرید و ثبت سفارش با داده‌ی نمونه‌ی فارسی. همه‌ی اجزا
                روی بوم قابل تغییرند و هیچ بخشی قفل نیست.
              </p>
              <ul>
                <li>۵ صفحه و ۶ کالای نمونه با تصویر و قیمت تومان</li>
                <li>سبد خرید زنده و فرم سفارش با اعتبارسنجی انسانی</li>
                <li>ناوبری پایین، RTL و تم روشن و تاریک</li>
              </ul>
              <button
                type="button"
                className="export-btn template-apply"
                data-testid="template-apply"
                onClick={() => {
                  setTemplateOpen(false);
                  dispatch(
                    'اعمال قالب فروشگاه',
                    [{ type: 'templateApply', template: 'shop' }],
                    { selectNodeId: null },
                  );
                }}
              >
                <Icon name="check" size={16} />
                اعمال روی پروژه
              </button>
            </div>
            <TemplateGallery
              onApply={(entry, templateIr) => {
                setTemplateOpen(false);
                dispatch(`اعمال قالب «${entry.name}»`, [{ type: 'projectReplace', ir: templateIr }], { selectNodeId: null });
              }}
            />
          </div>
        </div>
      )}
      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
      {qualityOpen && (
        <QualityDialog
          ir={ir}
          initialSection={(param('quality') as 'parity' | null) ?? 'parity'}
          onClose={() => setQualityOpen(false)}
        />
      )}
      {projectOpen && (
        <ProjectDialog
          ir={ir}
          meta={projectMetaState}
          store={projectStore}
          onClose={() => setProjectOpen(false)}
          onReplace={(next) => {
            dispatch(
              'جایگزینی پروژه‌ی انتخاب‌شده',
              [{ type: 'projectReplace', ir: next }],
              { selectNodeId: null },
            );
          }}
          onToast={(msg) => setToast(msg)}
        />
      )}
      {editorOpen && (
        <LazyMonaco
          onClose={() => setEditorOpen(false)}
          ir={ir}
          onApplyDsl={(commands, title) => {
            const ok = dispatch(title, commands, { selectNodeId: null });
            if (ok) setToast('منطق از DSL اعمال شد.');
          }}
        />
      )}
    </div>
  );
}

function findParentNode(root: ProjectIr['pages'][number]['root'], id: string): ProjectIr['pages'][number]['root'] | null {
  for (const c of root.children) {
    if (c.id === id) return root;
    const found = findParentNode(c, id);
    if (found) return found;
  }
  return null;
}
