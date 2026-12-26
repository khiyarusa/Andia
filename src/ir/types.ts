export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export interface ProjectIr {
  schemaVersion: number;
  app: AppInfo;
  theme: Theme;
  pages: Page[];
  navigation: Navigation;
  data: DataModel;
  logic: LogicModel;
  native: NativeModel;
  i18n: I18nModel;
  assets: Asset[];
  output: OutputConfig;
  api?: ApiModel;
  auth?: AuthModel;
  custom?: CustomModel;
  plugins?: PluginInstance[];
}

export interface PluginInstance {
  id: string;
  version: string;
  enabled: boolean;
  permissions: string[];
  settings: Record<string, Json>;
}

export interface CustomModel {
  files: CustomFile[];
  components: CustomComponent[];
}

export interface CustomFile {
  id: string;
  fileName: string;
  code: string;
  capability: string;
  permissions: string[];
  description: string;
}

export interface CustomComponent {
  id: string;
  name: string;
  fileId: string;
  composable: string;
  stateKey?: string | null;
  tableId?: string | null;
}

export interface ApiModel {
  connectors: ApiConnector[];
}

export interface ApiConnector {
  id: string;
  name: string;
  baseUrl: string;
  method: string;
  path: string;
  headers: Record<string, string>;
  responsePath?: string | null;
  tableId?: string | null;
  cacheTtlSecs: number;
  offlineQueue: boolean;
  conflictPolicy: string;
  vaultKey?: string | null;
}

export interface AppInfo {
  nameFa: string;
  nameEn: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  startPageId: string;
  icon?: string | null;
  minSdk: number;
  targetSdk: number;
}

export interface Theme {
  mode: string;
  colors: { light: Record<string, string>; dark: Record<string, string> };
  fontFamily: string;
  spacing: Record<string, number>;
  radius: Record<string, number>;
  fontSizes: Record<string, number>;
  weights: Record<string, number>;
  elevation: Record<string, number>;
}

export interface Page {
  id: string;
  route: string;
  title: string;
  titleKey?: string | null;
  state: StateVar[];
  root: Node;
}

export interface Node {
  id: string;
  type: string;
  name?: string | null;
  props: Record<string, Json>;
  children: Node[];
  events: Record<string, string>;
}

export interface Navigation {
  startPageId: string;
  tabs: NavTab[];
  drawer: NavTab[];
  deeplinks: { id: string; path: string; pageId: string }[];
  notFoundPageId?: string | null;
  transition?: string;
}

export interface NavTab {
  id: string;
  labelKey: string;
  pageId: string;
  icon: string;
}

export interface DataModel {
  tables: DataTable[];
}

export interface DataTable {
  id: string;
  name: string;
  displayName: string;
  columns: DataColumn[];
  rows: Record<string, Json>[];
  migration: { version: number; steps: string[] };
}

export interface DataColumn {
  id: string;
  name: string;
  dataType: string;
  displayName: string;
  relationTableId?: string | null;
}

export interface StateVar {
  id: string;
  name: string;
  kind: string;
  initial: Json;
}

export interface LogicModel {
  appState: StateVar[];
  workflows: Workflow[];
  validations: ValidationRule[];
}

export interface Workflow {
  id: string;
  title: string;
  trigger: string;
  sourceId?: string | null;
  steps: WorkflowStep[];
}

export interface WorkflowStep {
  op: string;
  params: Record<string, Json>;
}

export interface ValidationRule {
  id: string;
  fieldId: string;
  rule: string;
  message: string;
  param?: Json;
}

export interface NativeModel {
  capabilities: NativeCapability[];
}

export interface NativeCapability {
  id: string;
  kind: string;
  enabled: boolean;
  permissions: string[];
  reason: string;
}

export interface I18nModel {
  defaultLocale: string;
  locales: { code: string; name: string; dir: string }[];
  strings: Record<string, Record<string, string>>;
}

export interface Asset {
  id: string;
  name: string;
  kind: string;
  path: string;
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
}

export interface OutputConfig {
  outputType: string;
  signing: string;
  report?: {
    artifact: string;
    sizeBytes: number;
    versionName: string;
    builtAt: string;
    tested: boolean;
  } | null;
}

export type Actor = 'human' | 'agent' | 'template' | 'system';

export type Command =
  | { type: 'pageCreate'; page: Page }
  | { type: 'pageDelete'; pageId: string }
  | { type: 'pageRename'; pageId: string; title?: string | null; titleKey?: string | null }
  | { type: 'pageReorder'; pageId: string; toIndex: number }
  | { type: 'componentAdd'; pageId: string; parentId: string; index?: number | null; node: Node }
  | { type: 'componentRemove'; pageId: string; nodeId: string }
  | {
      type: 'componentMove';
      pageId: string;
      nodeId: string;
      newParentId: string;
      index?: number | null;
    }
  | { type: 'componentDuplicate'; pageId: string; nodeId: string }
  | { type: 'componentPropSet'; pageId: string; nodeId: string; key: string; value: Json }
  | { type: 'componentPropRemove'; pageId: string; nodeId: string; key: string }
  | {
      type: 'behaviorSet';
      pageId: string;
      nodeId: string;
      event: string;
      action: BehaviorAction | null;
    }
  | { type: 'textSet'; key: string; value: string; locale?: string | null }
  | { type: 'themeTokenSet'; token: string; value: string; mode?: string | null }
  | { type: 'themeModeSet'; mode: string }
  | { type: 'themeFontSet'; fontFamily: string }
  | {
      type: 'appSettingsSet';
      nameFa?: string | null;
      nameEn?: string | null;
      versionName?: string | null;
    }
  | { type: 'templateApply'; template: string }
  | { type: 'projectReplace'; ir: ProjectIr }
  | { type: 'navigationSettingsSet'; notFoundPageId?: string | null; transition?: string | null }
  | { type: 'deeplinkSet'; deeplink: { id: string; path: string; pageId: string } }
  | { type: 'deeplinkRemove'; id: string }
  | { type: 'navTabSet'; kind: 'tabs' | 'drawer'; tab: NavTab }
  | { type: 'navTabRemove'; kind: 'tabs' | 'drawer'; id: string }
  | { type: 'stateVarSet'; scope: 'app' | 'page'; pageId?: string | null; stateVar: StateVar }
  | { type: 'stateVarRemove'; scope: 'app' | 'page'; pageId?: string | null; name: string }
  | { type: 'validationSet'; rule: ValidationRule }
  | { type: 'validationRemove'; id: string }
  | { type: 'workflowSet'; workflow: Workflow }
  | { type: 'workflowRemove'; id: string }
  | { type: 'eventSet'; pageId: string; nodeId: string; event: string; workflowId: string | null }
  | { type: 'tableSet'; table: DataTable }
  | { type: 'tableRemove'; id: string }
  | { type: 'tableRowSet'; tableId: string; row: Record<string, Json> }
  | { type: 'tableRowRemove'; tableId: string; rowId: string }
  | { type: 'tableMigrationSet'; tableId: string; version: number; steps: string[] }
  | { type: 'apiConnectorSet'; connector: ApiConnector }
  | { type: 'apiConnectorRemove'; id: string }
  | { type: 'authSet'; auth: AuthModel }
  | { type: 'nativeCapabilitySet'; capability: NativeCapability }
  | { type: 'nativeCapabilityRemove'; id: string }
  | { type: 'localeSet'; code: string; name: string; dir: 'rtl' | 'ltr' }
  | { type: 'localeRemove'; code: string }
  | { type: 'customCodeSet'; file: CustomFile }
  | { type: 'customCodeRemove'; id: string }
  | { type: 'customComponentSet'; component: CustomComponent }
  | { type: 'customComponentRemove'; id: string }
  | { type: 'pluginInstall'; plugin: PluginInstance }
  | { type: 'pluginUpdate'; plugin: PluginInstance }
  | { type: 'pluginRemove'; id: string }
  | { type: 'pluginSettingSet'; id: string; key: string; value: Json };

export interface AuthModel {
  enabled: boolean;
  methods: string[];
  sessionTtlMins: number;
  requireVerified: boolean;
  userIdColumn: string;
}

export type BehaviorAction =
  | { type: 'navigate'; pageId: string }
  | { type: 'addToCart'; productId?: string | null }
  | { type: 'openProduct'; pageId: string };

export interface Transaction {
  id?: string | null;
  title: string;
  actor: Actor;
  commands: Command[];
  note?: string | null;
}

export interface ExecuteOptions {
  confirmed?: boolean;
}

export interface DiffEntry {
  kind: 'added' | 'removed' | 'changed';
  path: string;
  title: string;
  before?: string | null;
  after?: string | null;
  pageId?: string;
  nodeId?: string;
}

export interface LogEntry {
  id: string;
  transactionId?: string | null;
  actor: Actor;
  title: string;
  status: string;
  message: string;
  diff: DiffEntry[];
  timestampMs: number;
}

export interface Checkpoint {
  id: string;
  name: string;
  fingerprint: string;
  auto: boolean;
  createdAtMs: number;
  ir: ProjectIr;
}

export interface TransactionResult {
  transactionId: string;
  diff: DiffEntry[];
  irFingerprint: string;
  undoDepth: number;
  redoDepth: number;
  logEntry: LogEntry;
  autoCheckpoint?: Checkpoint | null;
}

export interface HistoryResult {
  transactionId: string;
  revertedCount: number;
  irFingerprint: string;
  undoDepth: number;
  redoDepth: number;
  logEntry: LogEntry;
}

export interface PreviewResult {
  diff: DiffEntry[];
  requiresConfirmation: boolean;
  reasons: string[];
  irFingerprint: string;
}

export type BusErrorKind =
  | 'confirmationRequired'
  | 'precondition'
  | 'invalidAfterCommand'
  | 'invalidTransaction'
  | 'nothingToUndo'
  | 'nothingToRedo'
  | 'checkpointNotFound'
  | 'transactionNotFound'
  | 'invalidIr';

export interface BusErrorData {
  kind: BusErrorKind;
  code?: string;
  message?: string;
  commandIndex?: number;
  issues?: { code: string; message: string; path: string }[];
  title?: string;
  reasons?: string[];
  diff?: DiffEntry[];
  id?: string;
}

export class BusError extends Error {
  data: BusErrorData;
  constructor(data: BusErrorData) {
    super(data.message ?? data.kind);
    this.name = 'BusError';
    this.data = data;
  }
}
