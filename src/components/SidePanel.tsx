import { fa } from '../i18n/fa';
import type { Json, ProjectIr } from '../ir/types';
import type { BehaviorActionSpec, BehaviorEvent } from '../lib/behavior';
import { AgentPanel, type AgentPanelProps } from './AgentPanel';
import { Icon } from './Icon';
import { InspectorPanel } from './InspectorPanel';
import { LibraryPanel, type LibraryItem } from './LibraryPanel';
import { ThemePanel } from './ThemePanel';
import { LogicPanel } from './LogicPanel';
import { CustomCodePanel } from './CustomCodePanel';
import { PluginPanel } from './PluginPanel';
import { DataPanel } from './DataPanel';
import { NativePanel } from './NativePanel';
import type { PaletteKind } from '../lib/componentFactory';

export type SideTab = 'agent' | 'inspector' | 'library' | 'theme';

export function SidePanel({
  ir,
  pageId,
  activeTab,
  onTab,
  open,
  onClose,
  selectedNodeId,
  onCloseInspector,
  onPropSet,
  onPropRemove,
  onTextSet,
  onMove,
  onDuplicate,
  onDelete,
  onSetBehavior,
  onAddKind,
  libraryItems,
  onApplyThemePreset,
  onSetFont,
  onApplyTemplate,
  onToggleNative,
  onOpenDsl,
  onCustomAddFile,
  onCustomRemoveFile,
  onCustomAddComponent,
  onCustomRemoveComponent,
  onPluginInstall,
  onPluginUpdate,
  onPluginRemove,
  onPluginSetting,
  trace,
  agent,
}: {
  ir: ProjectIr;
  pageId: string;
  activeTab: SideTab;
  onTab: (tab: SideTab) => void;
  open: boolean;
  onClose: () => void;
  selectedNodeId: string | null;
  onCloseInspector: () => void;
  onPropSet: (nodeId: string, key: string, value: Json) => void;
  onPropRemove: (nodeId: string, key: string) => void;
  onTextSet: (key: string, value: string) => void;
  onMove: (nodeId: string, parentId: string, index: number) => void;
  onDuplicate: (nodeId: string) => void;
  onDelete: (nodeId: string) => void;
  onSetBehavior: (nodeId: string, event: BehaviorEvent, action: BehaviorActionSpec | null) => void;
  onAddKind: (kind: PaletteKind) => void;
  libraryItems: LibraryItem[];
  onApplyThemePreset: (presetId: string) => void;
  onSetFont: (family: string) => void;
  onApplyTemplate: (templateId: string) => void;
  onToggleNative: (kind: string, enabled: boolean) => void;
  onOpenDsl?: () => void;
  onCustomAddFile?: (file: import('../ir/types').CustomFile) => void;
  onCustomRemoveFile?: (id: string) => void;
  onCustomAddComponent?: (component: import('../ir/types').CustomComponent) => void;
  onCustomRemoveComponent?: (id: string) => void;
  onPluginInstall?: (plugin: import('../ir/types').PluginInstance) => void;
  onPluginUpdate?: (plugin: import('../ir/types').PluginInstance) => void;
  onPluginRemove?: (id: string) => void;
  onPluginSetting?: (id: string, key: string, value: Json) => void;
  trace: any[];
  agent: AgentPanelProps;
}) {
  const page = ir.pages.find((p) => p.id === pageId) ?? ir.pages[0];
  const showInspector = activeTab === 'inspector' && selectedNodeId && page;
  return (
    <aside
      className={open ? 'side-panel side-panel-open' : 'side-panel'}
      aria-label={activeTab === 'agent' ? fa.agent.name : 'بازرس'}
      aria-hidden={!open || undefined}
      inert={!open ? true : undefined}
    >
      <div className="side-tabs" role="tablist" aria-label="پنل کنار بوم">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'agent'}
          className={activeTab === 'agent' ? 'side-tab active' : 'side-tab'}
          onClick={() => onTab('agent')}
          data-testid="side-tab-agent"
        >
          <Icon name="sparkles" size={14} />
          ایجنت
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'inspector'}
          className={activeTab === 'inspector' ? 'side-tab active' : 'side-tab'}
          disabled={!selectedNodeId}
          onClick={() => onTab('inspector')}
          data-testid="side-tab-inspector"
        >
          <Icon name="components" size={14} />
          بازرس
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'library'}
          className={activeTab === 'library' ? 'side-tab active' : 'side-tab'}
          onClick={() => onTab('library')}
          data-testid="side-tab-library"
        >
          <Icon name="components" size={14} />
          کتابخانه
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'theme'}
          className={activeTab === 'theme' ? 'side-tab active' : 'side-tab'}
          onClick={() => onTab('theme')}
          data-testid="side-tab-theme"
        >
          <Icon name="moon" size={14} />
          تم
        </button>
        <button
          type="button"
          className="icon-btn side-close"
          aria-label="بستن پنل"
          title="بستن پنل"
          onClick={onClose}
          data-testid="side-close"
        >
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="side-panel-body">
        {activeTab === 'library' && (
          <div className="library-scroll">
            <LibraryPanel items={libraryItems} onAdd={onAddKind} />
            <DataPanel ir={ir} />
            <NativePanel ir={ir} onToggle={onToggleNative} />
            <LogicPanel ir={ir} selectedNodeId={selectedNodeId} trace={trace ?? []} onApplyTemplate={onApplyTemplate} onOpenDsl={onOpenDsl} />
            {onCustomAddFile && onCustomRemoveFile && onCustomAddComponent && onCustomRemoveComponent && (
              <CustomCodePanel
                ir={ir}
                onAddFile={onCustomAddFile}
                onRemoveFile={onCustomRemoveFile}
                onAddComponent={onCustomAddComponent}
                onRemoveComponent={onCustomRemoveComponent}
              />
            )}
            {onPluginInstall && onPluginUpdate && onPluginRemove && onPluginSetting && (
              <PluginPanel
                ir={ir}
                onInstall={onPluginInstall}
                onUpdate={onPluginUpdate}
                onRemove={onPluginRemove}
                onSetting={onPluginSetting}
              />
            )}
          </div>
        )}
        {activeTab === 'theme' && (
          <ThemePanel ir={ir} onApplyPreset={onApplyThemePreset} onSetFont={onSetFont} />
        )}
        <div
          className="agent-slot"
          style={{ display: showInspector || activeTab === 'library' || activeTab === 'theme' ? 'none' : 'flex' }}
          aria-hidden={showInspector || activeTab === 'library' || activeTab === 'theme' ? true : undefined}
        >
          <AgentPanel {...agent} />
        </div>
        {showInspector && selectedNodeId && (
          <InspectorPanel
            ir={ir}
            page={page}
            nodeId={selectedNodeId}
            onClose={onCloseInspector}
            onPropSet={onPropSet}
            onPropRemove={onPropRemove}
            onTextSet={onTextSet}
            onMove={onMove}
            onDuplicate={onDuplicate}
            onDelete={onDelete}
            onSetBehavior={onSetBehavior}
          />
        )}
      </div>
    </aside>
  );
}
