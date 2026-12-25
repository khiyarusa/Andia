import { useEffect, useState } from 'react';
import { AgentPanel } from './components/AgentPanel';
import { Icon } from './components/Icon';
import { PhoneFrame } from './components/PhoneFrame';
import { PreviewPlaceholder } from './components/PreviewPlaceholder';
import { RightRail, type RailSection } from './components/RightRail';
import { StageToolbar, type DeviceSize } from './components/StageToolbar';
import { TopBar, type EditorMode, type ThemeMode } from './components/TopBar';
import { LazyMonaco } from './editor/LazyMonaco';
import { fa } from './i18n/fa';
import { cssVars, previewTokens, uiTokens } from './theme/tokens';
import './styles/app.css';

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

export default function App() {
  const [mode, setMode] = useState<EditorMode>(initialMode);
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const [previewTheme, setPreviewTheme] = useState<ThemeMode>(initialPreviewTheme);
  const [device, setDevice] = useState<DeviceSize>(initialDevice);
  const [landscape, setLandscape] = useState(false);
  const [largeFont, setLargeFont] = useState(param('font') === 'large');
  const [safeArea, setSafeArea] = useState(param('safeArea') !== 'off');
  const [activeRail, setActiveRail] = useState<RailSection>('pages');
  const [editorOpen, setEditorOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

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

  const style = {
    ...cssVars(uiTokens[theme]),
    ...cssVars(previewTokens[previewTheme]),
  };

  return (
    <div className="app-shell" style={style} dir="rtl" data-theme={theme} data-testid="app-shell">
      <TopBar
        mode={mode}
        onModeChange={setMode}
        theme={theme}
        onThemeToggle={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onOpenCode={() => setEditorOpen(true)}
        onOpenHistory={() => setToast('تاریخچه‌ی فرمان‌ها در گام بعدی همین‌جا باز می‌شود.')}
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
          />
          <div className="stage">
            <PhoneFrame
              device={device}
              landscape={landscape}
              largeFont={largeFont}
              safeArea={safeArea && mode === 'edit'}
              previewTheme={previewTheme}
            >
              <PreviewPlaceholder />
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
