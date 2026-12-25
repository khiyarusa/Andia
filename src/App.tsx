import { useEffect, useState } from 'react';
import { AgentPanel } from './components/AgentPanel';
import { Icon } from './components/Icon';
import { PhoneFrame } from './components/PhoneFrame';
import { RightRail, type RailSection } from './components/RightRail';
import { StageToolbar, type DeviceSize, type PreviewScenario } from './components/StageToolbar';
import { TopBar, type EditorMode, type ThemeMode } from './components/TopBar';
import { LazyMonaco } from './editor/LazyMonaco';
import { fa } from './i18n/fa';
import { CommandBus } from './ir/bus';
import type { ProjectIr } from './ir/types';
import demoIr from './generated/preview-demo-ir.json';
import { PreviewApp } from './preview/PreviewApp';
import { cssVars, previewTokens, uiTokens } from './theme/tokens';
import './styles/app.css';

const initialProject = demoIr as unknown as ProjectIr;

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
  const [editorOpen, setEditorOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [highlightIds] = useState<string[]>([]);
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
    document.documentElement.lang = 'fa';
    document.documentElement.dir = 'rtl';
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!ir.pages.some((p) => p.id === editingPageId)) {
      setEditingPageId(ir.app.startPageId);
    }
  }, [ir, editingPageId]);

  const onRailSelect = (id: RailSection) => {
    setActiveRail(id);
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
    } else {
      setSelectedNodeId(null);
    }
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
        }}
        theme={theme}
        onThemeToggle={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onOpenCode={() => setEditorOpen(true)}
        onOpenHistory={() => setToast('تاریخچه‌ی فرمان‌ها در گام بوم و ایجنت کامل می‌شود.')}
        canUndo={undoDepth > 0}
        canRedo={redoDepth > 0}
        onUndo={onUndo}
        onRedo={onRedo}
      />

      <div className="workspace">
        <RightRail active={activeRail} onSelect={onRailSelect} />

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
                  }}
                  data-testid={`page-pill-${p.id}`}
                >
                  {p.title}
                </button>
              ))}
              {selectedNodeId && (
                <span className="selection-chip" data-testid="selection-chip">
                  انتخاب: {ir.pages.flatMap((p) => p.root ? [p.root] : []).length ? selectedNodeId : ''}
                </span>
              )}
            </div>
          )}
          <div className="stage">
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

        <AgentPanel />
      </div>

      {editorOpen && <LazyMonaco onClose={() => setEditorOpen(false)} />}
    </div>
  );
}
