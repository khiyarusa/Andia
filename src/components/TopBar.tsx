import { fa } from '../i18n/fa';
import { Icon } from './Icon';

export type EditorMode = 'edit' | 'play';
export type ThemeMode = 'light' | 'dark';

export function TopBar({
  mode,
  onModeChange,
  theme,
  onThemeToggle,
  onOpenCode,
  onOpenHistory,
  onOpenExport,
  onOpenProject,
  onOpenQuality,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  mode: EditorMode;
  onModeChange: (mode: EditorMode) => void;
  theme: ThemeMode;
  onThemeToggle: () => void;
  onOpenCode: () => void;
  onOpenHistory: () => void;
  onOpenExport: () => void;
  onOpenProject: () => void;
  onOpenQuality: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}) {
  return (
    <header className="topbar">
      <div className="topbar-start">
        <span className="brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
            <b />
          </span>
          <span className="brand-name" dir="ltr">
            {fa.brand}
          </span>
        </span>
        <span className="topbar-divider" aria-hidden="true" />
        <span
          className="project-chip"
          title="پروژه‌ها: ذخیره، چک‌پوینت و بسته‌ی پروژه"
          role="button"
          tabIndex={0}
          aria-label="پروژه‌ها"
          onClick={onOpenProject}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') onOpenProject();
          }}
          data-testid="project-chip"
        >
          <span className="project-dot" aria-hidden="true" />
          <span className="project-name">{fa.project.name}</span>
          <span className="project-saved">{fa.project.saved}</span>
        </span>
      </div>

      <div className="topbar-center">
        <div className="segmented" role="group" aria-label="حالت کار">
          <button
            type="button"
            className={mode === 'edit' ? 'seg active' : 'seg'}
            aria-pressed={mode === 'edit'}
            onClick={() => onModeChange('edit')}
            data-testid="mode-edit"
          >
            <Icon name="edit" size={15} />
            {fa.topbar.edit}
          </button>
          <button
            type="button"
            className={mode === 'play' ? 'seg active' : 'seg'}
            aria-pressed={mode === 'play'}
            onClick={() => onModeChange('play')}
            data-testid="mode-play"
          >
            <Icon name="play" size={14} />
            {fa.topbar.play}
          </button>
        </div>
        <div className="topbar-divider" aria-hidden="true" />
        <div className="icon-group">
          <button
            type="button"
            className="icon-btn"
            aria-label={fa.topbar.undo}
            title={fa.topbar.undo}
            disabled={!canUndo}
            onClick={onUndo}
            data-testid="undo"
          >
            <Icon name="undo" size={18} />
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={fa.topbar.redo}
            title={fa.topbar.redo}
            disabled={!canRedo}
            onClick={onRedo}
            data-testid="redo"
          >
            <Icon name="redo" size={18} />
          </button>
        </div>
      </div>

      <div className="topbar-end">
        <button type="button" className="icon-btn" aria-label={fa.topbar.code} title={fa.topbar.code} onClick={onOpenCode}>
          <Icon name="code" size={18} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={fa.topbar.history}
          title={fa.topbar.history}
          onClick={onOpenHistory}
        >
          <Icon name="history" size={18} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={fa.topbar.theme}
          title={fa.topbar.theme}
          onClick={onThemeToggle}
          data-testid="theme-toggle"
        >
          <Icon name={theme === 'light' ? 'moon' : 'sun'} size={18} />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="کیفیت و تست"
          title="کیفیت و تست"
          onClick={onOpenQuality}
          data-testid="open-quality"
        >
          <Icon name="check" size={18} />
        </button>
        <button type="button" className="export-btn" aria-label={fa.topbar.export} onClick={onOpenExport} data-testid="open-export">
          <Icon name="download" size={16} />
          {fa.topbar.export}
        </button>
      </div>
    </header>
  );
}
