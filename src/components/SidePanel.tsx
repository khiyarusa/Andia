import { fa } from '../i18n/fa';
import type { Json, ProjectIr } from '../ir/types';
import type { BehaviorActionSpec, BehaviorEvent } from '../lib/behavior';
import { AgentPanel, type AgentPanelProps } from './AgentPanel';
import { Icon } from './Icon';
import { InspectorPanel } from './InspectorPanel';

export type SideTab = 'agent' | 'inspector';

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
        <div
          className="agent-slot"
          style={{ display: showInspector ? 'none' : 'flex' }}
          aria-hidden={showInspector ? true : undefined}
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
