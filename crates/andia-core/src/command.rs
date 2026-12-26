use crate::ir::*;
use crate::validation::{validate, ValidationIssue};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Actor {
    Human,
    Agent,
    Template,
    System,
}

impl Actor {
    pub fn label(self) -> &'static str {
        match self {
            Actor::Human => "انسان",
            Actor::Agent => "ایجنت",
            Actor::Template => "قالب",
            Actor::System => "سیستم",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Command {
    PageCreate {
        page: Page,
    },
    PageDelete {
        page_id: String,
    },
    PageRename {
        page_id: String,
        title: Option<String>,
        title_key: Option<String>,
    },
    PageReorder {
        page_id: String,
        to_index: usize,
    },
    ComponentAdd {
        page_id: String,
        parent_id: String,
        index: Option<usize>,
        node: Node,
    },
    ComponentRemove {
        page_id: String,
        node_id: String,
    },
    ComponentMove {
        page_id: String,
        node_id: String,
        new_parent_id: String,
        index: Option<usize>,
    },
    ComponentDuplicate {
        page_id: String,
        node_id: String,
    },
    ComponentPropSet {
        page_id: String,
        node_id: String,
        key: String,
        value: Value,
    },
    ComponentPropRemove {
        page_id: String,
        node_id: String,
        key: String,
    },
    BehaviorSet {
        page_id: String,
        node_id: String,
        event: String,
        action: Option<BehaviorAction>,
    },
    TextSet {
        key: String,
        value: String,
        locale: Option<String>,
    },
    ThemeTokenSet {
        token: String,
        value: String,
        mode: Option<String>,
    },
    ThemeModeSet {
        mode: String,
    },
    ThemeFontSet {
        font_family: String,
    },
    AppSettingsSet {
        name_fa: Option<String>,
        name_en: Option<String>,
        version_name: Option<String>,
    },
    TemplateApply {
        template: String,
    },
    ProjectReplace {
        ir: Box<ProjectIr>,
    },
    NavigationSettingsSet {
        #[serde(default)]
        not_found_page_id: Option<String>,
        #[serde(default)]
        transition: Option<String>,
    },
    DeeplinkSet {
        deeplink: Deeplink,
    },
    DeeplinkRemove {
        id: String,
    },
    NavTabSet {
        kind: String,
        tab: NavTab,
    },
    NavTabRemove {
        kind: String,
        id: String,
    },
    StateVarSet {
        scope: String,
        #[serde(default)]
        page_id: Option<String>,
        state_var: StateVar,
    },
    StateVarRemove {
        scope: String,
        #[serde(default)]
        page_id: Option<String>,
        name: String,
    },
    ValidationSet {
        rule: ValidationRule,
    },
    ValidationRemove {
        id: String,
    },
    WorkflowSet {
        workflow: Workflow,
    },
    WorkflowRemove {
        id: String,
    },
    EventSet {
        page_id: String,
        node_id: String,
        event: String,
        workflow_id: Option<String>,
    },
    TableSet {
        table: DataTable,
    },
    TableRemove {
        id: String,
    },
    TableRowSet {
        table_id: String,
        row: BTreeMap<String, Value>,
    },
    TableRowRemove {
        table_id: String,
        row_id: String,
    },
    TableMigrationSet {
        table_id: String,
        version: u32,
        steps: Vec<String>,
    },
    ApiConnectorSet {
        connector: ApiConnector,
    },
    ApiConnectorRemove {
        id: String,
    },
    AuthSet {
        auth: AuthModel,
    },
    NativeCapabilitySet {
        capability: NativeCapability,
    },
    NativeCapabilityRemove {
        id: String,
    },
    LocaleSet {
        code: String,
        name: String,
        dir: String,
    },
    LocaleRemove {
        code: String,
    },
    CustomCodeSet {
        file: CustomFile,
    },
    CustomCodeRemove {
        id: String,
    },
    CustomComponentSet {
        component: CustomComponent,
    },
    CustomComponentRemove {
        id: String,
    },
    PluginInstall {
        plugin: PluginInstance,
    },
    PluginUpdate {
        plugin: PluginInstance,
    },
    PluginRemove {
        id: String,
    },
    PluginSettingSet {
        id: String,
        key: String,
        value: Value,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum BehaviorAction {
    Navigate {
        page_id: String,
    },
    AddToCart {
        #[serde(default)]
        product_id: Option<String>,
    },
    OpenProduct {
        page_id: String,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Transaction {
    #[serde(default)]
    pub id: Option<String>,
    pub title: String,
    pub actor: Actor,
    pub commands: Vec<Command>,
    #[serde(default)]
    pub note: Option<String>,
}

impl Transaction {
    pub fn new(title: impl Into<String>, actor: Actor, commands: Vec<Command>) -> Self {
        Self {
            id: None,
            title: title.into(),
            actor,
            commands,
            note: None,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExecuteOptions {
    pub confirmed: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffEntry {
    pub kind: String,
    pub path: String,
    pub title: String,
    pub before: Option<String>,
    pub after: Option<String>,
    pub page_id: Option<String>,
    pub node_id: Option<String>,
}

impl DiffEntry {
    fn new(kind: &str, path: impl Into<String>, title: impl Into<String>) -> Self {
        Self {
            kind: kind.to_string(),
            path: path.into(),
            title: title.into(),
            before: None,
            after: None,
            page_id: None,
            node_id: None,
        }
    }
    fn before(mut self, value: impl Into<String>) -> Self {
        self.before = Some(value.into());
        self
    }
    fn after(mut self, value: impl Into<String>) -> Self {
        self.after = Some(value.into());
        self
    }
    fn node(mut self, id: &str) -> Self {
        self.node_id = Some(id.to_string());
        self
    }
    fn page(mut self, id: &str) -> Self {
        self.page_id = Some(id.to_string());
        self
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub id: String,
    pub transaction_id: Option<String>,
    pub actor: Actor,
    pub title: String,
    pub status: String,
    pub message: String,
    pub diff: Vec<DiffEntry>,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Checkpoint {
    pub id: String,
    pub name: String,
    pub fingerprint: String,
    pub auto: bool,
    pub created_at_ms: u64,
    pub ir: ProjectIr,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionResult {
    pub transaction_id: String,
    pub diff: Vec<DiffEntry>,
    pub ir_fingerprint: String,
    pub undo_depth: usize,
    pub redo_depth: usize,
    pub log_entry: LogEntry,
    pub auto_checkpoint: Option<Checkpoint>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryResult {
    pub transaction_id: String,
    pub reverted_count: usize,
    pub ir_fingerprint: String,
    pub undo_depth: usize,
    pub redo_depth: usize,
    pub log_entry: LogEntry,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewResult {
    pub diff: Vec<DiffEntry>,
    pub requires_confirmation: bool,
    pub reasons: Vec<String>,
    pub ir_fingerprint: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum BusError {
    InvalidIr {
        issues: Vec<ValidationIssue>,
    },
    ConfirmationRequired {
        title: String,
        reasons: Vec<String>,
        diff: Vec<DiffEntry>,
    },
    Precondition {
        command_index: usize,
        code: String,
        message: String,
    },
    InvalidAfterCommand {
        command_index: usize,
        issues: Vec<ValidationIssue>,
    },
    InvalidTransaction {
        message: String,
    },
    NothingToUndo,
    NothingToRedo,
    CheckpointNotFound {
        id: String,
    },
    TransactionNotFound {
        id: String,
    },
}

impl fmt::Display for BusError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            BusError::InvalidIr { issues } => {
                write!(f, "IR معتبر نیست ({} مورد)", issues.len())
            }
            BusError::ConfirmationRequired { title, .. } => {
                write!(f, "تأیید انسان برای «{title}» لازم است")
            }
            BusError::Precondition {
                command_index,
                code,
                message,
            } => write!(
                f,
                "فرمان {} نامعتبر است ({code}): {message}",
                command_index + 1
            ),
            BusError::InvalidAfterCommand {
                command_index,
                issues,
            } => write!(
                f,
                "پس از فرمان {} IR نامعتبر شد ({} مورد)",
                command_index + 1,
                issues.len()
            ),
            BusError::InvalidTransaction { message } => write!(f, "تراکنش نامعتبر است: {message}"),
            BusError::NothingToUndo => write!(f, "چیزی برای برگشت نیست"),
            BusError::NothingToRedo => write!(f, "چیزی برای از نو نیست"),
            BusError::CheckpointNotFound { id } => write!(f, "چک‌پوینت «{id}» پیدا نشد"),
            BusError::TransactionNotFound { id } => write!(f, "تراکنش «{id}» پیدا نشد"),
        }
    }
}

impl std::error::Error for BusError {}

#[derive(Debug, Clone)]
struct CmdErr {
    code: &'static str,
    message: String,
}

fn err(code: &'static str, message: impl Into<String>) -> CmdErr {
    CmdErr {
        code,
        message: message.into(),
    }
}

#[derive(Debug, Clone)]
struct UndoEntry {
    transaction_id: String,
    title: String,
    before: ProjectIr,
    after: ProjectIr,
    diff: Vec<DiffEntry>,
}

/// مسیر واحد تغییر پروژه: تراکنش اتمیک، Undo/Redo، Diff، لاگ و چک‌پوینت.
#[derive(Debug, Clone)]
pub struct CommandBus {
    ir: ProjectIr,
    undo_stack: Vec<UndoEntry>,
    redo_stack: Vec<UndoEntry>,
    log: Vec<LogEntry>,
    checkpoints: Vec<Checkpoint>,
    counter: u64,
}

impl CommandBus {
    pub fn new(ir: ProjectIr) -> Result<Self, BusError> {
        if let Err(issues) = validate(&ir) {
            return Err(BusError::InvalidIr { issues });
        }
        Ok(Self {
            ir,
            undo_stack: Vec::new(),
            redo_stack: Vec::new(),
            log: Vec::new(),
            checkpoints: Vec::new(),
            counter: 0,
        })
    }

    pub fn ir(&self) -> &ProjectIr {
        &self.ir
    }

    pub fn undo_depth(&self) -> usize {
        self.undo_stack.len()
    }

    pub fn redo_depth(&self) -> usize {
        self.redo_stack.len()
    }

    pub fn log(&self) -> &[LogEntry] {
        &self.log
    }

    pub fn checkpoints(&self) -> &[Checkpoint] {
        &self.checkpoints
    }

    fn next_id(&mut self, prefix: &str) -> String {
        self.counter += 1;
        format!("{prefix}_{}", self.counter)
    }

    fn push_log(
        &mut self,
        transaction_id: Option<String>,
        actor: Actor,
        title: &str,
        status: &str,
        message: &str,
        diff: Vec<DiffEntry>,
    ) -> LogEntry {
        let id = self.next_id("log");
        let entry = LogEntry {
            id,
            transaction_id,
            actor,
            title: safe_title(title),
            status: status.to_string(),
            message: message.to_string(),
            diff,
            timestamp_ms: now_ms(),
        };
        self.log.push(entry.clone());
        entry
    }

    /// پیش‌نمایش Diff و نیاز به تأیید بدون تغییر پروژه.
    pub fn preview(&self, tx: &Transaction) -> Result<PreviewResult, BusError> {
        validate_transaction(tx)?;
        let reasons = confirmation_reasons(tx, &self.ir);
        let (_, diff) = try_apply(&self.ir, &tx.commands)?;
        Ok(PreviewResult {
            diff,
            requires_confirmation: !reasons.is_empty(),
            reasons,
            ir_fingerprint: self.ir.fingerprint(),
        })
    }

    /// اعمال تراکنش اتمیک. یا همه‌ی فرمان‌ها اعمال می‌شوند یا IR دقیقاً مثل قبل می‌ماند.
    pub fn apply_transaction(
        &mut self,
        tx: &Transaction,
        options: ExecuteOptions,
    ) -> Result<TransactionResult, BusError> {
        if let Err(e) = validate_transaction(tx) {
            self.push_log(
                None,
                tx.actor,
                &tx.title,
                "rejected",
                &e.to_string(),
                Vec::new(),
            );
            return Err(e);
        }
        let reasons = confirmation_reasons(tx, &self.ir);
        if !reasons.is_empty() && !options.confirmed {
            match try_apply(&self.ir, &tx.commands) {
                Ok((_, diff)) => {
                    return Err(BusError::ConfirmationRequired {
                        title: safe_title(&tx.title),
                        reasons,
                        diff,
                    });
                }
                Err(e) => {
                    self.push_log(
                        tx.id.clone(),
                        tx.actor,
                        &tx.title,
                        "rejected",
                        &e.to_string(),
                        Vec::new(),
                    );
                    return Err(e);
                }
            }
        }

        let (new_ir, diff) = match try_apply(&self.ir, &tx.commands) {
            Ok(v) => v,
            Err(e) => {
                self.push_log(
                    tx.id.clone(),
                    tx.actor,
                    &tx.title,
                    "rejected",
                    &e.to_string(),
                    Vec::new(),
                );
                return Err(e);
            }
        };

        let transaction_id = match &tx.id {
            Some(id) if !id.trim().is_empty() => id.clone(),
            _ => self.next_id("tx"),
        };

        // چک‌پوینت خودکار قبل از کار گسترده‌ی ایجنت یا حذف‌های بزرگ.
        let mut auto_checkpoint = None;
        let is_broad = !reasons.is_empty() || tx.commands.len() > 5 || diff.len() >= 8;
        if tx.actor == Actor::Agent && is_broad {
            let name = format!("قبل از «{}»", safe_title(&tx.title));
            let cp = self.make_checkpoint(&name, true);
            auto_checkpoint = Some(cp);
        }

        let title = safe_title(&tx.title);
        self.undo_stack.push(UndoEntry {
            transaction_id: transaction_id.clone(),
            title: title.clone(),
            before: self.ir.clone(),
            after: new_ir.clone(),
            diff: diff.clone(),
        });
        self.redo_stack.clear();
        self.ir = new_ir;
        let log_entry = self.push_log(
            Some(transaction_id.clone()),
            tx.actor,
            &title,
            "applied",
            "اعمال شد",
            diff.clone(),
        );
        Ok(TransactionResult {
            transaction_id,
            diff,
            ir_fingerprint: self.ir.fingerprint(),
            undo_depth: self.undo_stack.len(),
            redo_depth: self.redo_stack.len(),
            log_entry,
            auto_checkpoint,
        })
    }

    pub fn undo(&mut self, actor: Actor) -> Result<HistoryResult, BusError> {
        let entry = self.undo_stack.pop().ok_or(BusError::NothingToUndo)?;
        self.redo_stack.push(entry.clone());
        self.ir = entry.before.clone();
        let inverse = inverse_diff(&entry.diff);
        let log_entry = self.push_log(
            Some(entry.transaction_id.clone()),
            actor,
            &entry.title,
            "undone",
            "برگشت داده شد",
            inverse,
        );
        Ok(HistoryResult {
            transaction_id: entry.transaction_id,
            reverted_count: 1,
            ir_fingerprint: self.ir.fingerprint(),
            undo_depth: self.undo_stack.len(),
            redo_depth: self.redo_stack.len(),
            log_entry,
        })
    }

    pub fn redo(&mut self, actor: Actor) -> Result<HistoryResult, BusError> {
        let entry = self.redo_stack.pop().ok_or(BusError::NothingToRedo)?;
        self.undo_stack.push(entry.clone());
        self.ir = entry.after.clone();
        let log_entry = self.push_log(
            Some(entry.transaction_id.clone()),
            actor,
            &entry.title,
            "redone",
            "از نو اعمال شد",
            entry.diff.clone(),
        );
        Ok(HistoryResult {
            transaction_id: entry.transaction_id,
            reverted_count: 1,
            ir_fingerprint: self.ir.fingerprint(),
            undo_depth: self.undo_stack.len(),
            redo_depth: self.redo_stack.len(),
            log_entry,
        })
    }

    /// برگرداندن همه‌ی تراکنش‌ها تا تراکنش مشخص (شامل خودش).
    pub fn undo_until(
        &mut self,
        transaction_id: &str,
        actor: Actor,
    ) -> Result<HistoryResult, BusError> {
        if !self
            .undo_stack
            .iter()
            .any(|e| e.transaction_id == transaction_id)
        {
            return Err(BusError::TransactionNotFound {
                id: transaction_id.to_string(),
            });
        }
        let mut count = 0usize;
        let mut logs = Vec::new();
        loop {
            let entry = self.undo_stack.pop().ok_or(BusError::NothingToUndo)?;
            let reached = entry.transaction_id == transaction_id;
            let entry_id = entry.transaction_id.clone();
            let entry_title = entry.title.clone();
            let inverse = inverse_diff(&entry.diff);
            self.ir = entry.before.clone();
            self.redo_stack.push(entry);
            count += 1;
            logs.push(self.push_log(
                Some(entry_id),
                actor,
                &entry_title,
                "undone",
                "برگشت داده شد",
                inverse,
            ));
            if reached {
                break;
            }
        }
        let last_log = logs.pop().expect("at least one entry");
        Ok(HistoryResult {
            transaction_id: transaction_id.to_string(),
            reverted_count: count,
            ir_fingerprint: self.ir.fingerprint(),
            undo_depth: self.undo_stack.len(),
            redo_depth: self.redo_stack.len(),
            log_entry: last_log,
        })
    }

    pub fn create_checkpoint(&mut self, name: &str, auto: bool) -> Checkpoint {
        let name = if name.trim().is_empty() {
            "چک‌پوینت".to_string()
        } else {
            safe_title(name)
        };
        let id = self.next_id("cp");
        let checkpoint = Checkpoint {
            id,
            name,
            fingerprint: self.ir.fingerprint(),
            auto,
            created_at_ms: now_ms(),
            ir: self.ir.clone(),
        };
        self.checkpoints.push(checkpoint.clone());
        self.push_log(
            None,
            Actor::System,
            &checkpoint.name,
            "checkpoint",
            "چک‌پوینت ساخته شد",
            Vec::new(),
        );
        checkpoint
    }

    fn make_checkpoint(&mut self, name: &str, auto: bool) -> Checkpoint {
        self.create_checkpoint(name, auto)
    }

    pub fn restore_checkpoint(
        &mut self,
        id: &str,
        actor: Actor,
    ) -> Result<TransactionResult, BusError> {
        let cp = self
            .checkpoints
            .iter()
            .find(|c| c.id == id)
            .cloned()
            .ok_or_else(|| BusError::CheckpointNotFound { id: id.to_string() })?;
        let before = self.ir.clone();
        let after = cp.ir.clone();
        let diff = diff_ir(&before, &after);
        let transaction_id = self.next_id("restore");
        let title = format!("بازگردانی چک‌پوینت «{}»", cp.name);
        self.undo_stack.push(UndoEntry {
            transaction_id: transaction_id.clone(),
            title: title.clone(),
            before,
            after: after.clone(),
            diff: diff.clone(),
        });
        self.redo_stack.clear();
        self.ir = after;
        let log_entry = self.push_log(
            Some(transaction_id.clone()),
            actor,
            &title,
            "applied",
            "چک‌پوینت بازگردانده شد",
            diff.clone(),
        );
        Ok(TransactionResult {
            transaction_id,
            diff,
            ir_fingerprint: self.ir.fingerprint(),
            undo_depth: self.undo_stack.len(),
            redo_depth: self.redo_stack.len(),
            log_entry,
            auto_checkpoint: None,
        })
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn safe_title(title: &str) -> String {
    let trimmed = title.trim();
    if trimmed.is_empty() {
        return "عملیات".to_string();
    }
    if looks_sensitive(trimmed) {
        return "عملیات".to_string();
    }
    if trimmed.chars().count() > 120 {
        let mut s: String = trimmed.chars().take(117).collect();
        s.push('…');
        s
    } else {
        trimmed.to_string()
    }
}

fn looks_sensitive(s: &str) -> bool {
    let prefixed = |prefix: &str, min_len: usize| {
        s.match_indices(prefix).any(|(idx, _)| {
            s[idx + prefix.len()..]
                .chars()
                .take(min_len)
                .filter(|c| c.is_ascii_alphanumeric())
                .count()
                >= min_len
        })
    };
    prefixed("sk-", 20)
        || prefixed("ghp_", 20)
        || prefixed("github_pat_", 20)
        || prefixed("AKIA", 16)
        || prefixed("AIza", 30)
        || s.contains("PRIVATE KEY")
}

fn validate_transaction(tx: &Transaction) -> Result<(), BusError> {
    if tx.title.trim().is_empty() {
        return Err(BusError::InvalidTransaction {
            message: "عنوان انسانی تراکنش خالی است".into(),
        });
    }
    if tx.commands.is_empty() {
        return Err(BusError::InvalidTransaction {
            message: "تراکنش خالی است".into(),
        });
    }
    Ok(())
}

fn confirmation_reasons(tx: &Transaction, ir: &ProjectIr) -> Vec<String> {
    let mut reasons = Vec::new();
    for cmd in &tx.commands {
        match cmd {
            Command::PageDelete { page_id } => {
                let title = ir
                    .page(page_id)
                    .map(|p| p.title.as_str())
                    .unwrap_or(page_id);
                reasons.push(format!("حذف صفحه‌ی «{title}» و همه‌ی اجزایش"));
            }
            Command::ComponentRemove { page_id, node_id } => {
                if let Some(node) = ir.node(node_id) {
                    let count = subtree_ids(node).len();
                    let label = node_label(node);
                    if count > 5 {
                        reasons.push(format!("حذف گسترده‌ی {count} جزء از «{label}»"));
                    } else {
                        reasons.push(format!("حذف «{label}» از صفحه‌ی «{page_id}»"));
                    }
                } else {
                    reasons.push(format!("حذف جزء «{node_id}»"));
                }
            }
            Command::TemplateApply { template } => {
                let name = match template.as_str() {
                    "shop" => "فروشگاه کوچک",
                    other => other,
                };
                reasons.push(format!("جایگزینی کل پروژه با قالب «{name}»"));
            }
            Command::ProjectReplace { ir: next } => {
                reasons.push(format!("جایگزینی کل پروژه با «{}»", next.app.name_fa));
            }
            Command::PluginInstall { plugin } => {
                reasons.push(format!("نصب افزونه‌ی «{}» با دسترسی‌های اعلام‌شده", plugin.id));
            }
            Command::PluginUpdate { plugin } => {
                reasons.push(format!("به‌روزرسانی افزونه‌ی «{}»", plugin.id));
            }
            Command::PluginRemove { id } => {
                reasons.push(format!("حذف افزونه‌ی «{id}»"));
            }
            _ => {}
        }
    }
    if tx.commands.len() > 8 {
        reasons.push(format!(
            "تغییر گسترده با {} فرمان در یک تراکنش",
            tx.commands.len()
        ));
    }
    reasons
}

fn try_apply(
    ir: &ProjectIr,
    commands: &[Command],
) -> Result<(ProjectIr, Vec<DiffEntry>), BusError> {
    let mut work = ir.clone();
    for (i, cmd) in commands.iter().enumerate() {
        if let Err(e) = apply_command(&mut work, cmd) {
            return Err(BusError::Precondition {
                command_index: i,
                code: e.code.to_string(),
                message: e.message,
            });
        }
        if let Err(issues) = validate(&work) {
            return Err(BusError::InvalidAfterCommand {
                command_index: i,
                issues,
            });
        }
    }
    let diff = diff_ir(ir, &work);
    Ok((work, diff))
}

fn apply_command(ir: &mut ProjectIr, cmd: &Command) -> Result<(), CmdErr> {
    match cmd {
        Command::PageCreate { page } => {
            if page.id.trim().is_empty() {
                return Err(err("page.emptyId", "شناسه‌ی صفحه خالی است"));
            }
            if ir.pages.iter().any(|p| p.id == page.id) {
                return Err(err(
                    "page.duplicateId",
                    format!("صفحه‌ای با شناسه‌ی «{}» از قبل هست", page.id),
                ));
            }
            if ir.pages.iter().any(|p| p.route == page.route) {
                return Err(err(
                    "page.duplicateRoute",
                    format!("مسیر «{}» قبلاً استفاده شده است", page.route),
                ));
            }
            let existing = all_node_ids(ir);
            let mut new_ids = BTreeSet::new();
            collect_subtree_ids(&page.root, &mut new_ids);
            if let Some(dup) = new_ids.iter().find(|id| existing.contains(*id)) {
                return Err(err(
                    "node.duplicateId",
                    format!("شناسه‌ی جزء «{dup}» از قبل در پروژه هست"),
                ));
            }
            ir.pages.push(page.clone());
            Ok(())
        }
        Command::PageDelete { page_id } => {
            let Some(idx) = ir.pages.iter().position(|p| &p.id == page_id) else {
                return Err(err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")));
            };
            if ir.pages.len() <= 1 {
                return Err(err(
                    "page.lastPage",
                    "آخرین صفحه‌ی برنامه را نمی‌توان حذف کرد",
                ));
            }
            if &ir.app.start_page_id == page_id || &ir.navigation.start_page_id == page_id {
                return Err(err("page.startPage", "صفحه‌ی شروع را نمی‌توان حذف کرد"));
            }
            if ir
                .navigation
                .tabs
                .iter()
                .chain(ir.navigation.drawer.iter())
                .any(|t| &t.page_id == page_id)
            {
                return Err(err(
                    "page.navigationReferenced",
                    "این صفحه در ناوبری استفاده می‌شود؛ اول تب یا کشوی آن را بردار",
                ));
            }
            if ir
                .navigation
                .deeplinks
                .iter()
                .any(|d| &d.page_id == page_id)
            {
                return Err(err(
                    "page.deeplinkReferenced",
                    "یک دیپ‌لینک به این صفحه اشاره می‌کند",
                ));
            }
            if ir.logic.workflows.iter().any(|w| {
                w.steps.iter().any(|s| {
                    s.op == "navigate"
                        && s.params.get("pageId").and_then(Value::as_str) == Some(page_id.as_str())
                })
            }) {
                return Err(err(
                    "page.workflowReferenced",
                    "ورک‌فلو‌یی به این صفحه می‌رود؛ اول آن را تغییر بده",
                ));
            }
            let removed_ids: BTreeSet<String> = {
                let mut set = BTreeSet::new();
                collect_subtree_ids(&ir.pages[idx].root, &mut set);
                set
            };
            ir.pages.remove(idx);
            cleanup_after_node_removal(ir, &removed_ids);
            Ok(())
        }
        Command::PageRename {
            page_id,
            title,
            title_key,
        } => {
            if title.is_none() && title_key.is_none() {
                return Err(err("page.nothingToRename", "عنوان یا کلید عنوان لازم است"));
            }
            let page = ir
                .pages
                .iter_mut()
                .find(|p| &p.id == page_id)
                .ok_or_else(|| err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")))?;
            if let Some(t) = title {
                if t.trim().is_empty() {
                    return Err(err("page.emptyTitle", "عنوان صفحه خالی است"));
                }
                page.title = t.trim().to_string();
            }
            if let Some(k) = title_key {
                page.title_key = Some(k.clone());
            }
            Ok(())
        }
        Command::PageReorder { page_id, to_index } => {
            let idx = ir
                .pages
                .iter()
                .position(|p| &p.id == page_id)
                .ok_or_else(|| err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")))?;
            let page = ir.pages.remove(idx);
            let clamped = (*to_index).min(ir.pages.len());
            ir.pages.insert(clamped, page);
            Ok(())
        }
        Command::ComponentAdd {
            page_id,
            parent_id,
            index,
            node,
        } => {
            if node.id.trim().is_empty() {
                return Err(err("node.emptyId", "شناسه‌ی جزء خالی است"));
            }
            let existing = all_node_ids(ir);
            let mut new_ids = BTreeSet::new();
            collect_subtree_ids(node, &mut new_ids);
            if let Some(dup) = new_ids.iter().find(|id| existing.contains(*id)) {
                return Err(err(
                    "node.duplicateId",
                    format!("شناسه‌ی جزء «{dup}» از قبل در پروژه هست"),
                ));
            }
            let page = ir
                .pages
                .iter_mut()
                .find(|p| &p.id == page_id)
                .ok_or_else(|| err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")))?;
            let parent = find_node_mut(&mut page.root, parent_id)
                .ok_or_else(|| err("node.parentNotFound", "جزء والد پیدا نشد"))?;
            if !is_container(&parent.kind) {
                return Err(err(
                    "node.parentNotContainer",
                    "فقط ظرف‌ها (ستون، ردیف، جعبه، کارت، فرم، فهرست، گرید) فرزند می‌پذیرند",
                ));
            }
            if matches!(parent.kind.as_str(), "List" | "Grid") && !parent.children.is_empty() {
                return Err(err(
                    "node.listTemplateFull",
                    "فهرست یا گرید فقط یک قالب ردیف می‌پذیرد",
                ));
            }
            let at = index
                .unwrap_or(parent.children.len())
                .min(parent.children.len());
            parent.children.insert(at, node.clone());
            Ok(())
        }
        Command::ComponentRemove { page_id, node_id } => {
            let page = ir
                .pages
                .iter_mut()
                .find(|p| &p.id == page_id)
                .ok_or_else(|| err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")))?;
            if &page.root.id == node_id {
                return Err(err("node.root", "ریشه‌ی صفحه را نمی‌توان حذف کرد"));
            }
            let Some(target) = find_node(&page.root, node_id) else {
                return Err(err("node.notFound", format!("جزء «{node_id}» پیدا نشد")));
            };
            let mut removed_ids = BTreeSet::new();
            collect_subtree_ids(target, &mut removed_ids);
            if remove_node(&mut page.root, node_id).is_none() {
                return Err(err("node.notFound", format!("جزء «{node_id}» پیدا نشد")));
            }
            cleanup_after_node_removal(ir, &removed_ids);
            Ok(())
        }
        Command::ComponentMove {
            page_id,
            node_id,
            new_parent_id,
            index,
        } => {
            let page = ir
                .pages
                .iter_mut()
                .find(|p| &p.id == page_id)
                .ok_or_else(|| err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")))?;
            if &page.root.id == node_id {
                return Err(err("node.root", "ریشه‌ی صفحه را نمی‌توان جابه‌جا کرد"));
            }
            let Some(target) = find_node(&page.root, node_id) else {
                return Err(err("node.notFound", format!("جزء «{node_id}» پیدا نشد")));
            };
            let mut moving_ids = BTreeSet::new();
            collect_subtree_ids(target, &mut moving_ids);
            if moving_ids.contains(new_parent_id.as_str()) {
                return Err(err(
                    "node.moveIntoSelf",
                    "جزء را نمی‌توان داخل خودش یا فرزندانش برد",
                ));
            }
            let Some(new_parent) = find_node(&page.root, new_parent_id) else {
                return Err(err("node.parentNotFound", "والد مقصد پیدا نشد"));
            };
            if !is_container(&new_parent.kind) {
                return Err(err("node.parentNotContainer", "والد مقصد باید ظرف باشد"));
            }
            let removed = remove_node(&mut page.root, node_id)
                .ok_or_else(|| err("node.notFound", "جزء پیدا نشد"))?;
            let parent = find_node_mut(&mut page.root, new_parent_id)
                .ok_or_else(|| err("node.parentNotFound", "والد مقصد پیدا نشد"))?;
            if matches!(parent.kind.as_str(), "List" | "Grid") && !parent.children.is_empty() {
                return Err(err(
                    "node.listTemplateFull",
                    "فهرست یا گرید فقط یک قالب ردیف می‌پذیرد",
                ));
            }
            let at = index
                .unwrap_or(parent.children.len())
                .min(parent.children.len());
            parent.children.insert(at, removed);
            Ok(())
        }
        Command::ComponentDuplicate { page_id, node_id } => {
            let Some(page_idx) = ir.pages.iter().position(|p| &p.id == page_id) else {
                return Err(err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")));
            };
            if ir.pages[page_idx].root.id == *node_id {
                return Err(err("node.root", "ریشه‌ی صفحه را نمی‌توان تکثیر کرد"));
            }
            let existing_nodes = all_node_ids(ir);
            let existing_workflows: BTreeSet<String> =
                ir.logic.workflows.iter().map(|w| w.id.clone()).collect();
            let existing_rules: BTreeSet<String> =
                ir.logic.validations.iter().map(|r| r.id.clone()).collect();
            let original = find_node(&ir.pages[page_idx].root, node_id)
                .ok_or_else(|| err("node.notFound", format!("جزء «{node_id}» پیدا نشد")))?
                .clone();
            let mut id_map: BTreeMap<String, String> = BTreeMap::new();
            assign_clone_ids(&original, &existing_nodes, &mut id_map);
            let mut wf_map: BTreeMap<String, String> = BTreeMap::new();
            collect_clone_workflow_map(&original, &id_map, &existing_workflows, ir, &mut wf_map);
            let cloned = clone_node(&original, &id_map, &wf_map);
            // workflow clones
            let mut new_workflows = Vec::new();
            for (old_wf, new_wf) in &wf_map {
                let Some(wf) = ir.logic.workflows.iter().find(|w| &w.id == old_wf) else {
                    continue;
                };
                let mut copy = wf.clone();
                copy.id = new_wf.clone();
                copy.source_id = wf
                    .source_id
                    .as_ref()
                    .map(|s| id_map.get(s).cloned().unwrap_or_else(|| s.clone()));
                copy.steps = copy
                    .steps
                    .into_iter()
                    .map(|mut step| {
                        if let Some(Value::String(fid)) = step.params.get_mut("formId") {
                            if let Some(mapped) = id_map.get(fid.as_str()) {
                                *fid = mapped.clone();
                            }
                        }
                        step
                    })
                    .collect();
                new_workflows.push(copy);
            }
            // cloned validation rules for cloned fields
            let mut new_rules = Vec::new();
            for rule in &ir.logic.validations {
                if let Some(mapped_field) = id_map.get(&rule.field_id) {
                    let mut copy = rule.clone();
                    let base = format!("{}_copy", rule.id);
                    let mut id = base.clone();
                    let mut n = 2;
                    while existing_rules.contains(&id)
                        || new_rules.iter().any(|r: &ValidationRule| r.id == id)
                    {
                        id = format!("{base}{n}");
                        n += 1;
                    }
                    copy.id = id;
                    copy.field_id = mapped_field.clone();
                    new_rules.push(copy);
                }
            }
            // form submit workflow remap inside cloned nodes
            let cloned = remap_form_submit(cloned, &id_map, &wf_map);

            let page = &mut ir.pages[page_idx];
            let parent_id = find_parent_id(&page.root, node_id)
                .ok_or_else(|| err("node.parentNotFound", "والد جزء پیدا نشد"))?;
            let parent = find_node_mut(&mut page.root, &parent_id)
                .ok_or_else(|| err("node.parentNotFound", "والد جزء پیدا نشد"))?;
            let pos = parent
                .children
                .iter()
                .position(|c| &c.id == node_id)
                .unwrap_or(parent.children.len().saturating_sub(1));
            parent.children.insert(pos + 1, cloned);
            ir.logic.workflows.extend(new_workflows);
            ir.logic.validations.extend(new_rules);
            Ok(())
        }
        Command::ComponentPropSet {
            page_id,
            node_id,
            key,
            value,
        } => {
            if key.trim().is_empty() {
                return Err(err("prop.emptyKey", "نام ویژگی خالی است"));
            }
            let page = ir
                .pages
                .iter_mut()
                .find(|p| &p.id == page_id)
                .ok_or_else(|| err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")))?;
            let node = find_node_mut(&mut page.root, node_id)
                .ok_or_else(|| err("node.notFound", format!("جزء «{node_id}» پیدا نشد")))?;
            node.props.insert(key.clone(), value.clone());
            Ok(())
        }
        Command::ComponentPropRemove {
            page_id,
            node_id,
            key,
        } => {
            let page = ir
                .pages
                .iter_mut()
                .find(|p| &p.id == page_id)
                .ok_or_else(|| err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")))?;
            let node = find_node_mut(&mut page.root, node_id)
                .ok_or_else(|| err("node.notFound", format!("جزء «{node_id}» پیدا نشد")))?;
            if node.props.remove(key).is_none() {
                return Err(err(
                    "prop.notFound",
                    format!("ویژگی «{key}» روی این جزء نیست"),
                ));
            }
            Ok(())
        }
        Command::BehaviorSet {
            page_id,
            node_id,
            event,
            action,
        } => {
            if !matches!(event.as_str(), "tap" | "rowTap") {
                return Err(err("event.unknown", "رویداد پشتیبانی نمی‌شود"));
            }
            let page_idx = ir
                .pages
                .iter()
                .position(|p| &p.id == page_id)
                .ok_or_else(|| err("page.notFound", format!("صفحه‌ی «{page_id}» پیدا نشد")))?;
            let node = find_node(&ir.pages[page_idx].root, node_id)
                .ok_or_else(|| err("node.notFound", format!("جزء «{node_id}» پیدا نشد")))?
                .clone();
            if event == "rowTap" && !matches!(node.kind.as_str(), "List" | "Grid") {
                return Err(err(
                    "event.rowTapKind",
                    "رویداد rowTap فقط روی فهرست یا گرید مجاز است",
                ));
            }
            if (node.kind == "List" || node.kind == "Grid") && event == "tap" {
                return Err(err(
                    "event.tapKind",
                    "برای فهرست و گرید از رفتار ردیف استفاده کن",
                ));
            }
            let old_wf_id = node.events.get(event).cloned();
            let mut removed_old = false;
            let new_wf_id = match action {
                None => {
                    if let Some(page) = ir.pages.get_mut(page_idx) {
                        if let Some(n) = find_node_mut(&mut page.root, node_id) {
                            n.events.remove(event);
                        }
                    }
                    None
                }
                Some(action) => {
                    let (title, steps) = match action {
                        BehaviorAction::Navigate { page_id: target } => {
                            let title = ir
                                .pages
                                .iter()
                                .find(|p| &p.id == target)
                                .map(|p| format!("رفتن به صفحه‌ی «{}»", p.title))
                                .ok_or_else(|| {
                                    err("behavior.pageBroken", "صفحه‌ی مقصد رفتار پیدا نشد")
                                })?;
                            (
                                title,
                                vec![WorkflowStep {
                                    op: "navigate".into(),
                                    params: BTreeMap::from([("pageId".into(), json!(target))]),
                                }],
                            )
                        }
                        BehaviorAction::AddToCart { product_id } => {
                            let mut params = BTreeMap::new();
                            if let Some(pid) = product_id {
                                params.insert("productId".into(), json!(pid));
                            }
                            (
                                "افزودن به سبد".to_string(),
                                vec![WorkflowStep {
                                    op: "cart.add".into(),
                                    params,
                                }],
                            )
                        }
                        BehaviorAction::OpenProduct { page_id: target } => {
                            let title = ir
                                .pages
                                .iter()
                                .find(|p| &p.id == target)
                                .map(|p| format!("انتخاب کالا و رفتن به «{}»", p.title))
                                .ok_or_else(|| {
                                    err("behavior.pageBroken", "صفحه‌ی مقصد رفتار پیدا نشد")
                                })?;
                            (
                                title,
                                vec![
                                    WorkflowStep {
                                        op: "selectProduct".into(),
                                        params: BTreeMap::from([(
                                            "productId".into(),
                                            json!("$row"),
                                        )]),
                                    },
                                    WorkflowStep {
                                        op: "navigate".into(),
                                        params: BTreeMap::from([("pageId".into(), json!(target))]),
                                    },
                                ],
                            )
                        }
                    };
                    let reusable = old_wf_id.as_ref().is_some_and(|id| {
                        ir.logic.workflows.iter().any(|w| {
                            &w.id == id
                                && w.source_id.as_deref() == Some(node_id.as_str())
                                && w.trigger == *event
                        })
                    });
                    let wf_id = if reusable {
                        old_wf_id.clone().unwrap_or_default()
                    } else {
                        let base = format!("wf_{node_id}_{}", event.to_lowercase());
                        let existing: BTreeSet<String> =
                            ir.logic.workflows.iter().map(|w| w.id.clone()).collect();
                        let mut candidate = base.clone();
                        let mut n = 2;
                        while existing.contains(&candidate) {
                            candidate = format!("{base}{n}");
                            n += 1;
                        }
                        candidate
                    };
                    if reusable {
                        if let Some(wf) = ir.logic.workflows.iter_mut().find(|w| w.id == wf_id) {
                            wf.title = title;
                            wf.steps = steps;
                        }
                    } else {
                        ir.logic.workflows.push(Workflow {
                            id: wf_id.clone(),
                            title,
                            trigger: event.clone(),
                            source_id: Some(node_id.clone()),
                            steps,
                        });
                        if old_wf_id.is_some() {
                            removed_old = true;
                        }
                    }
                    if let Some(page) = ir.pages.get_mut(page_idx) {
                        if let Some(n) = find_node_mut(&mut page.root, node_id) {
                            n.events.insert(event.clone(), wf_id.clone());
                        }
                    }
                    Some(wf_id)
                }
            };
            if let Some(old) = old_wf_id {
                if removed_old || new_wf_id.as_deref() != Some(old.as_str()) {
                    let still_used = all_nodes_ref_workflow(ir, &old, node_id, event);
                    if !still_used {
                        ir.logic.workflows.retain(|w| w.id != old);
                        strip_workflow_refs(ir, &old);
                    }
                }
            }
            Ok(())
        }
        Command::TextSet { key, value, locale } => {
            if key.trim().is_empty() {
                return Err(err("text.emptyKey", "کلید متن خالی است"));
            }
            if value.trim().is_empty() {
                return Err(err("text.emptyValue", "متن نمی‌تواند خالی باشد"));
            }
            let locale = locale
                .clone()
                .unwrap_or_else(|| ir.i18n.default_locale.clone());
            if !ir.i18n.locales.iter().any(|l| l.code == locale) {
                return Err(err("text.localeMissing", "زبان انتخاب‌شده وجود ندارد"));
            }
            ir.i18n
                .strings
                .entry(locale)
                .or_default()
                .insert(key.clone(), value.clone());
            Ok(())
        }
        Command::ThemeTokenSet { token, value, mode } => {
            if !COLOR_TOKENS.contains(&token.as_str()) {
                return Err(err(
                    "theme.unknownToken",
                    format!("توکن رنگ «{token}» شناخته‌شده نیست"),
                ));
            }
            if !is_hex_color(value) {
                return Err(err(
                    "theme.invalidColor",
                    "رنگ باید کد هگز شش‌رقمی مثل #17654f باشد",
                ));
            }
            match mode.as_deref() {
                None | Some("both") => {
                    ir.theme.colors.light.insert(token.clone(), value.clone());
                    ir.theme.colors.dark.insert(token.clone(), value.clone());
                }
                Some("light") => {
                    ir.theme.colors.light.insert(token.clone(), value.clone());
                }
                Some("dark") => {
                    ir.theme.colors.dark.insert(token.clone(), value.clone());
                }
                Some(_) => {
                    return Err(err(
                        "theme.modeInvalid",
                        "حالت رنگ باید light، dark یا both باشد",
                    ));
                }
            }
            Ok(())
        }
        Command::ThemeModeSet { mode } => {
            if !matches!(mode.as_str(), "light" | "dark" | "system") {
                return Err(err(
                    "theme.modeInvalid",
                    "حالت تم باید light، dark یا system باشد",
                ));
            }
            ir.theme.mode = mode.clone();
            Ok(())
        }
        Command::ThemeFontSet { font_family } => {
            let family = font_family.trim();
            if family.len() < 2
                || family.len() > 40
                || !family
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == ' ' || c == '-')
            {
                return Err(err("theme.font", "نام فونت معتبر نیست"));
            }
            ir.theme.font_family = family.to_string();
            Ok(())
        }
        Command::AppSettingsSet {
            name_fa,
            name_en,
            version_name,
        } => {
            if name_fa.is_none() && name_en.is_none() && version_name.is_none() {
                return Err(err("app.nothingToSet", "هیچ تنظیمی برای تغییر داده نشده"));
            }
            if let Some(v) = name_fa {
                if v.trim().is_empty() {
                    return Err(err("app.emptyNameFa", "نام فارسی خالی است"));
                }
                ir.app.name_fa = v.trim().to_string();
            }
            if let Some(v) = name_en {
                if v.trim().is_empty() {
                    return Err(err("app.emptyNameEn", "نام لاتین خالی است"));
                }
                ir.app.name_en = v.trim().to_string();
            }
            if let Some(v) = version_name {
                if v.trim().is_empty() {
                    return Err(err("app.emptyVersion", "نسخه خالی است"));
                }
                ir.app.version_name = v.trim().to_string();
            }
            Ok(())
        }
        Command::TemplateApply { template } => {
            if template == crate::template::SHOP_TEMPLATE_ID {
                *ir = crate::template::shop_template();
                Ok(())
            } else {
                Err(err(
                    "template.unknown",
                    format!("قالب «{template}» شناخته‌شده نیست"),
                ))
            }
        }
        Command::ProjectReplace { ir: next } => {
            *ir = (**next).clone();
            Ok(())
        }
        Command::NavigationSettingsSet {
            not_found_page_id,
            transition,
        } => {
            if not_found_page_id.is_none() && transition.is_none() {
                return Err(err("nav.nothingToSet", "هیچ تنظیمی برای ناوبری داده نشده"));
            }
            if let Some(page) = not_found_page_id {
                if !page.trim().is_empty() && !ir.pages.iter().any(|p| &p.id == page) {
                    return Err(err("nav.notFoundBroken", "صفحه‌ی پیدا‌نشده وجود ندارد"));
                }
                ir.navigation.not_found_page_id = if page.trim().is_empty() {
                    None
                } else {
                    Some(page.clone())
                };
            }
            if let Some(t) = transition {
                if !matches!(t.as_str(), "slide" | "fade" | "none") {
                    return Err(err(
                        "nav.transition",
                        "نوع گذار ناوبری باید slide، fade یا none باشد",
                    ));
                }
                ir.navigation.transition = Some(t.clone());
            }
            Ok(())
        }
        Command::DeeplinkSet { deeplink } => {
            if deeplink.id.trim().is_empty() || !deeplink.path.starts_with('/') {
                return Err(err(
                    "deeplink.invalid",
                    "دیپ‌لینک به شناسه و مسیر شروع‌شونده با / نیاز دارد",
                ));
            }
            if !ir.pages.iter().any(|p| p.id == deeplink.page_id) {
                return Err(err("deeplink.pageBroken", "صفحه‌ی دیپ‌لینک وجود ندارد"));
            }
            if ir
                .navigation
                .deeplinks
                .iter()
                .any(|l| l.id == deeplink.id && l.path != deeplink.path)
            {
                return Err(err("deeplink.duplicateId", "شناسه‌ی دیپ‌لینک تکراری است"));
            }
            ir.navigation.deeplinks.retain(|l| l.id != deeplink.id);
            ir.navigation.deeplinks.push(deeplink.clone());
            Ok(())
        }
        Command::DeeplinkRemove { id } => {
            let before = ir.navigation.deeplinks.len();
            ir.navigation.deeplinks.retain(|l| l.id != *id);
            if ir.navigation.deeplinks.len() == before {
                return Err(err("deeplink.notFound", "دیپ‌لینک پیدا نشد"));
            }
            Ok(())
        }
        Command::NavTabSet { kind, tab } => {
            if tab.id.trim().is_empty() || tab.label_key.trim().is_empty() {
                return Err(err(
                    "nav.tabInvalid",
                    "آیتم ناوبری به شناسه و متن نیاز دارد",
                ));
            }
            if !ir.pages.iter().any(|p| p.id == tab.page_id) {
                return Err(err("nav.pageBroken", "صفحه‌ی آیتم ناوبری وجود ندارد"));
            }
            let list = match kind.as_str() {
                "tabs" => &mut ir.navigation.tabs,
                "drawer" => &mut ir.navigation.drawer,
                _ => return Err(err("nav.kind", "نوع ناوبری باید tabs یا drawer باشد")),
            };
            list.retain(|t| t.id != tab.id);
            list.push(tab.clone());
            Ok(())
        }
        Command::StateVarSet {
            scope,
            page_id,
            state_var,
        } => {
            if state_var.id.trim().is_empty()
                || state_var.name.is_empty()
                || !state_var.name.chars().enumerate().all(|(i, c)| {
                    if i == 0 {
                        c.is_ascii_alphabetic() || c == '_'
                    } else {
                        c.is_ascii_alphanumeric() || c == '_'
                    }
                })
            {
                return Err(err("state.invalid", "نام یا شناسه‌ی استیت معتبر نیست"));
            }
            if !matches!(
                state_var.kind.as_str(),
                "string" | "number" | "bool" | "list" | "object"
            ) {
                return Err(err("state.kind", "نوع استیت پشتیبانی نمی‌شود"));
            }
            let list = match scope.as_str() {
                "app" => {
                    if ir
                        .logic
                        .app_state
                        .iter()
                        .any(|s| s.name == state_var.name && s.id != state_var.id)
                    {
                        return Err(err("state.duplicate", "این نام استیت قبلاً در برنامه هست"));
                    }
                    &mut ir.logic.app_state
                }
                "page" => {
                    let pid = page_id.as_deref().unwrap_or("");
                    let page = ir
                        .pages
                        .iter_mut()
                        .find(|p| p.id == pid)
                        .ok_or_else(|| err("state.scope", "صفحه‌ی استیت پیدا نشد"))?;
                    if page
                        .state
                        .iter()
                        .any(|s| s.name == state_var.name && s.id != state_var.id)
                    {
                        return Err(err(
                            "state.duplicate",
                            "این نام استیت قبلاً روی همین صفحه هست",
                        ));
                    }
                    &mut page.state
                }
                _ => return Err(err("state.scope", "دامنه‌ی استیت باید app یا page باشد")),
            };
            if let Some(existing) = list.iter_mut().find(|s| s.id == state_var.id) {
                *existing = state_var.clone();
            } else {
                list.push(state_var.clone());
            }
            Ok(())
        }
        Command::StateVarRemove {
            scope,
            page_id,
            name,
        } => {
            let list = match scope.as_str() {
                "app" => &mut ir.logic.app_state,
                "page" => {
                    let pid = page_id.as_deref().unwrap_or("");
                    &mut ir
                        .pages
                        .iter_mut()
                        .find(|p| p.id == pid)
                        .ok_or_else(|| err("state.scope", "صفحه‌ی استیت پیدا نشد"))?
                        .state
                }
                _ => return Err(err("state.scope", "دامنه‌ی استیت باید app یا page باشد")),
            };
            let before = list.len();
            list.retain(|s| s.name != *name);
            if list.len() == before {
                return Err(err("state.notFound", "استیت پیدا نشد"));
            }
            Ok(())
        }
        Command::ValidationSet { rule } => {
            if rule.id.trim().is_empty() || rule.message.trim().is_empty() {
                return Err(err(
                    "validation.invalid",
                    "قانون اعتبارسنجی به شناسه و پیام نیاز دارد",
                ));
            }
            if !ir.logic.validations.iter().any(|v| v.id == rule.id) {
                let exists = ir
                    .pages
                    .iter()
                    .any(|p| find_node_ref(&p.root, &rule.field_id));
                if !exists {
                    return Err(err(
                        "validation.fieldBroken",
                        "فیلد قانون اعتبارسنجی پیدا نشد",
                    ));
                }
            }
            if let Some(existing) = ir.logic.validations.iter_mut().find(|v| v.id == rule.id) {
                *existing = rule.clone();
            } else {
                ir.logic.validations.push(rule.clone());
            }
            Ok(())
        }
        Command::ValidationRemove { id } => {
            let before = ir.logic.validations.len();
            ir.logic.validations.retain(|v| v.id != *id);
            if ir.logic.validations.len() == before {
                return Err(err("validation.notFound", "قانون اعتبارسنجی پیدا نشد"));
            }
            Ok(())
        }
        Command::WorkflowSet { workflow } => {
            if workflow.id.trim().is_empty() || workflow.title.trim().is_empty() {
                return Err(err("workflow.invalid", "ورک‌فلو به شناسه و عنوان نیاز دارد"));
            }
            if !matches!(
                workflow.trigger.as_str(),
                "tap" | "rowTap" | "submit" | "appStart" | "timer"
            ) {
                return Err(err("workflow.trigger", "نوع رویداد ورک‌فلو شناخته نشد"));
            }
            if matches!(workflow.trigger.as_str(), "tap" | "rowTap") {
                let Some(src) = workflow.source_id.as_deref().filter(|s| !s.is_empty()) else {
                    return Err(err(
                        "workflow.sourceMissing",
                        "ورک‌فلو‌ی لمسی به جزء منبع نیاز دارد",
                    ));
                };
                let exists = ir.pages.iter().any(|p| find_node_ref(&p.root, src));
                if !exists {
                    return Err(err("workflow.sourceBroken", "جزء منبع ورک‌فلو پیدا نشد"));
                }
            }
            if let Some(existing) = ir.logic.workflows.iter_mut().find(|w| w.id == workflow.id) {
                *existing = workflow.clone();
            } else {
                ir.logic.workflows.push(workflow.clone());
            }
            if let Some(src) = workflow.source_id.clone() {
                if matches!(workflow.trigger.as_str(), "tap" | "rowTap") {
                    for page in &mut ir.pages {
                        if let Some(node) = find_node_mut(&mut page.root, &src) {
                            node.events
                                .insert(workflow.trigger.clone(), workflow.id.clone());
                            break;
                        }
                    }
                }
            }
            Ok(())
        }
        Command::WorkflowRemove { id } => {
            if !ir.logic.workflows.iter().any(|w| w.id == *id) {
                return Err(err("workflow.notFound", "ورک‌فلو پیدا نشد"));
            }
            let used_by_form = ir.pages.iter().any(|p| form_uses_workflow(&p.root, id));
            let used_by_call = ir.logic.workflows.iter().any(|w| {
                w.id != *id
                    && w.steps.iter().any(|st| {
                        st.op == "workflow.call"
                            && st.params.get("workflowId").and_then(Value::as_str) == Some(id)
                    })
            });
            if used_by_form || used_by_call {
                return Err(err(
                    "workflow.referenced",
                    "این ورک‌فلو به فرم یا ورک‌فلوی دیگری وصل است؛ اول اتصالش را عوض کن",
                ));
            }
            fn strip_events(node: &mut Node, id: &str) {
                node.events.retain(|_, v| v != id);
                for c in &mut node.children {
                    strip_events(c, id);
                }
            }
            for page in &mut ir.pages {
                strip_events(&mut page.root, id);
            }
            ir.logic.workflows.retain(|w| w.id != *id);
            Ok(())
        }
        Command::LocaleSet { code, name, dir } => {
            let valid_code = (code.len() == 2 || (code.len() == 5 && &code[2..3] == "-"))
                && code.chars().next().is_some_and(|c| c.is_ascii_lowercase());
            if !valid_code {
                return Err(err("locale.code", "کد زبان معتبر نیست"));
            }
            if !matches!(dir.as_str(), "rtl" | "ltr") {
                return Err(err("locale.dir", "جهت زبان باید rtl یا ltr باشد"));
            }
            if name.trim().is_empty() {
                return Err(err("locale.name", "نام زبان خالی است"));
            }
            let locale = Locale {
                code: code.clone(),
                name: name.trim().to_string(),
                dir: dir.clone(),
            };
            if let Some(existing) = ir.i18n.locales.iter_mut().find(|l| l.code == *code) {
                *existing = locale;
            } else {
                ir.i18n.locales.push(locale);
            }
            if !ir.i18n.strings.contains_key(code) {
                let base = ir
                    .i18n
                    .strings
                    .get(&ir.i18n.default_locale)
                    .cloned()
                    .unwrap_or_default();
                ir.i18n.strings.insert(code.clone(), base);
            }
            Ok(())
        }
        Command::LocaleRemove { code } => {
            if *code == ir.i18n.default_locale {
                return Err(err("locale.default", "زبان پیش‌فرض را نمی‌شود حذف کرد"));
            }
            let before = ir.i18n.locales.len();
            ir.i18n.locales.retain(|l| l.code != *code);
            if ir.i18n.locales.len() == before {
                return Err(err("locale.notFound", "زبان پیدا نشد"));
            }
            ir.i18n.strings.remove(code);
            Ok(())
        }
        Command::NativeCapabilitySet { capability } => {
            if capability.id.trim().is_empty() || capability.kind.trim().is_empty() {
                return Err(err(
                    "native.invalid",
                    "قابلیت نیتیو به شناسه و نوع نیاز دارد",
                ));
            }
            if capability.reason.trim().is_empty() {
                return Err(err("native.reason", "قابلیت به دلیل انسانی نیاز دارد"));
            }
            if let Some(existing) = ir
                .native
                .capabilities
                .iter_mut()
                .find(|c| c.id == capability.id)
            {
                *existing = capability.clone();
            } else {
                ir.native.capabilities.push(capability.clone());
            }
            Ok(())
        }
        Command::NativeCapabilityRemove { id } => {
            let before = ir.native.capabilities.len();
            ir.native.capabilities.retain(|c| c.id != *id);
            if ir.native.capabilities.len() == before {
                return Err(err("native.notFound", "قابلیت پیدا نشد"));
            }
            Ok(())
        }
        Command::AuthSet { auth } => {
            if auth.methods.is_empty() {
                return Err(err("auth.methods", "ورود به دست‌کم یک روش نیاز دارد"));
            }
            let mut seen = BTreeSet::new();
            for m in &auth.methods {
                if !matches!(m.as_str(), "phone" | "email" | "guest") {
                    return Err(err("auth.method", "روش ورود پشتیبانی نمی‌شود"));
                }
                if !seen.insert(m.as_str()) {
                    return Err(err("auth.method", "روش ورود تکراری است"));
                }
            }
            if auth.session_ttl_mins < 5 || auth.session_ttl_mins > 10080 {
                return Err(err("auth.ttl", "مدت نشست باید بین ۵ دقیقه تا یک هفته باشد"));
            }
            if auth.user_id_column.is_empty()
                || !auth.user_id_column.chars().enumerate().all(|(i, c)| {
                    if i == 0 {
                        c.is_ascii_alphabetic() || c == '_'
                    } else {
                        c.is_ascii_alphanumeric() || c == '_'
                    }
                })
            {
                return Err(err("auth.column", "نام ستون کاربر معتبر نیست"));
            }
            ir.auth = Some(auth.clone());
            Ok(())
        }
        Command::ApiConnectorSet { connector } => {
            if connector.id.trim().is_empty() || connector.name.trim().is_empty() {
                return Err(err("api.invalid", "کانکتور به شناسه و نام نیاز دارد"));
            }
            if !(connector.base_url.starts_with("http://")
                || connector.base_url.starts_with("https://"))
            {
                return Err(err(
                    "api.baseUrl",
                    "آدرس پایه باید با http یا https شروع شود",
                ));
            }
            if !matches!(
                connector.method.as_str(),
                "GET" | "POST" | "PUT" | "DELETE" | "PATCH"
            ) {
                return Err(err("api.method", "متد درخواست پشتیبانی نمی‌شود"));
            }
            let api = ir
                .api
                .get_or_insert_with(|| ApiModel { connectors: vec![] });
            if let Some(existing) = api.connectors.iter_mut().find(|c| c.id == connector.id) {
                *existing = connector.clone();
            } else {
                api.connectors.push(connector.clone());
            }
            Ok(())
        }
        Command::ApiConnectorRemove { id } => {
            let Some(api) = ir.api.as_mut() else {
                return Err(err("api.notFound", "کانکتور پیدا نشد"));
            };
            let before = api.connectors.len();
            api.connectors.retain(|c| c.id != *id);
            if api.connectors.len() == before {
                return Err(err("api.notFound", "کانکتور پیدا نشد"));
            }
            Ok(())
        }
        Command::TableSet { table } => {
            if table.id.trim().is_empty() || table.name.trim().is_empty() {
                return Err(err("table.invalid", "جدول به شناسه و نام نیاز دارد"));
            }
            if !table.columns.iter().any(|c| c.name == "id") {
                return Err(err("table.idColumn", "هر جدول به ستون id نیاز دارد"));
            }
            if let Some(existing) = ir.data.tables.iter_mut().find(|t| t.id == table.id) {
                *existing = table.clone();
            } else {
                ir.data.tables.push(table.clone());
            }
            Ok(())
        }
        Command::TableRemove { id } => {
            let before = ir.data.tables.len();
            ir.data.tables.retain(|t| t.id != *id);
            if ir.data.tables.len() == before {
                return Err(err("table.notFound", "جدول پیدا نشد"));
            }
            Ok(())
        }
        Command::TableRowSet { table_id, row } => {
            let table = ir
                .data
                .tables
                .iter_mut()
                .find(|t| t.id == *table_id)
                .ok_or_else(|| err("table.notFound", "جدول پیدا نشد"))?;
            let row_id = row
                .get("id")
                .and_then(Value::as_str)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| err("row.id", "ردیف به شناسه نیاز دارد"))?
                .to_string();
            if let Some(existing) = table
                .rows
                .iter_mut()
                .find(|r| r.get("id").and_then(Value::as_str) == Some(row_id.as_str()))
            {
                *existing = row.clone();
            } else {
                table.rows.push(row.clone());
            }
            Ok(())
        }
        Command::TableRowRemove { table_id, row_id } => {
            let table = ir
                .data
                .tables
                .iter_mut()
                .find(|t| t.id == *table_id)
                .ok_or_else(|| err("table.notFound", "جدول پیدا نشد"))?;
            let before = table.rows.len();
            table
                .rows
                .retain(|r| r.get("id").and_then(Value::as_str) != Some(row_id.as_str()));
            if table.rows.len() == before {
                return Err(err("row.notFound", "ردیف پیدا نشد"));
            }
            Ok(())
        }
        Command::TableMigrationSet {
            table_id,
            version,
            steps,
        } => {
            let table = ir
                .data
                .tables
                .iter_mut()
                .find(|t| t.id == *table_id)
                .ok_or_else(|| err("table.notFound", "جدول پیدا نشد"))?;
            if *version <= table.migration.version {
                return Err(err(
                    "migration.version",
                    "نسخه‌ی مهاجرت باید از نسخه‌ی فعلی بزرگ‌تر باشد",
                ));
            }
            if steps.is_empty() || steps.iter().any(|s| s.trim().is_empty()) {
                return Err(err("migration.steps", "مهاجرت به مرحله‌ی غیرخالی نیاز دارد"));
            }
            table.migration.version = *version;
            table.migration.steps.extend(steps.iter().cloned());
            Ok(())
        }
        Command::EventSet {
            page_id,
            node_id,
            event,
            workflow_id,
        } => {
            if !matches!(event.as_str(), "tap" | "rowTap") {
                return Err(err("event.unknown", "نوع رویداد پشتیبانی نمی‌شود"));
            }
            let page = ir
                .pages
                .iter_mut()
                .find(|p| p.id == *page_id)
                .ok_or_else(|| err("event.nodeBroken", "صفحه‌ی رویداد پیدا نشد"))?;
            let node = find_node_mut(&mut page.root, node_id)
                .ok_or_else(|| err("event.nodeBroken", "جزء رویداد پیدا نشد"))?;
            if event == "rowTap" && !matches!(node.kind.as_str(), "List" | "Grid") {
                return Err(err(
                    "event.rowTapKind",
                    "رویداد rowTap فقط روی فهرست یا گرید مجاز است",
                ));
            }
            match workflow_id {
                None => {
                    node.events.remove(event);
                }
                Some(wid) => {
                    let Some(wf) = ir.logic.workflows.iter().find(|w| &w.id == wid) else {
                        return Err(err("event.workflowBroken", "ورک‌فلو‌ی رویداد پیدا نشد"));
                    };
                    if wf.trigger != *event {
                        return Err(err(
                            "event.triggerMismatch",
                            "ورک‌فلو برای رویداد دیگری ساخته شده",
                        ));
                    }
                    if let Some(src) = &wf.source_id {
                        if src != node_id {
                            return Err(err("event.sourceMismatch", "ورک‌فلو به جزء دیگری وصل است"));
                        }
                    }
                    node.events.insert(event.clone(), wid.clone());
                }
            }
            Ok(())
        }
        Command::NavTabRemove { kind, id } => {
            let list = match kind.as_str() {
                "tabs" => &mut ir.navigation.tabs,
                "drawer" => &mut ir.navigation.drawer,
                _ => return Err(err("nav.kind", "نوع ناوبری باید tabs یا drawer باشد")),
            };
            let before = list.len();
            list.retain(|t| t.id != *id);
            if list.len() == before {
                return Err(err("nav.tabNotFound", "آیتم ناوبری پیدا نشد"));
            }
            Ok(())
        }
        Command::CustomCodeSet { file } => {
            if file.id.trim().is_empty() {
                return Err(err("custom.invalid", "شناسه‌ی فایل سفارشی خالی است"));
            }
            let custom = ir.custom.get_or_insert(CustomModel {
                files: Vec::new(),
                components: Vec::new(),
            });
            if custom
                .files
                .iter()
                .any(|f| f.id != file.id && f.file_name.eq_ignore_ascii_case(&file.file_name))
            {
                return Err(err(
                    "custom.duplicateFileName",
                    "نام فایل سفارشی از قبل استفاده شده است",
                ));
            }
            if let Some(idx) = custom.files.iter().position(|f| f.id == file.id) {
                custom.files[idx] = file.clone();
            } else {
                custom.files.push(file.clone());
            }
            Ok(())
        }
        Command::CustomCodeRemove { id } => {
            let Some(custom) = ir.custom.as_mut() else {
                return Err(err("custom.notFound", "فایل سفارشی پیدا نشد"));
            };
            let before = custom.files.len();
            custom.files.retain(|f| f.id != *id);
            if custom.files.len() == before {
                return Err(err("custom.notFound", "فایل سفارشی پیدا نشد"));
            }
            custom.components.retain(|c| c.file_id != *id);
            Ok(())
        }
        Command::CustomComponentSet { component } => {
            if component.id.trim().is_empty() {
                return Err(err("custom.component", "شناسه‌ی جزء سفارشی خالی است"));
            }
            let custom = ir.custom.get_or_insert(CustomModel {
                files: Vec::new(),
                components: Vec::new(),
            });
            if custom
                .components
                .iter()
                .any(|c| c.id != component.id && c.composable == component.composable)
            {
                return Err(err(
                    "custom.duplicateComposable",
                    "نام تابع Compose از قبل برای جزء دیگری استفاده شده",
                ));
            }
            if let Some(idx) = custom.components.iter().position(|c| c.id == component.id) {
                custom.components[idx] = component.clone();
            } else {
                custom.components.push(component.clone());
            }
            Ok(())
        }
        Command::CustomComponentRemove { id } => {
            let Some(custom) = ir.custom.as_mut() else {
                return Err(err("custom.componentNotFound", "جزء سفارشی پیدا نشد"));
            };
            let before = custom.components.len();
            custom.components.retain(|c| c.id != *id);
            if custom.components.len() == before {
                return Err(err("custom.componentNotFound", "جزء سفارشی پیدا نشد"));
            }
            Ok(())
        }
        Command::PluginInstall { plugin } => {
            let list = ir.plugins.get_or_insert_with(Vec::new);
            if list.iter().any(|p| p.id == plugin.id) {
                return Err(err("plugin.alreadyInstalled", "این افزونه از قبل نصب است"));
            }
            list.push(plugin.clone());
            Ok(())
        }
        Command::PluginUpdate { plugin } => {
            let Some(list) = ir.plugins.as_mut() else {
                return Err(err("plugin.notInstalled", "این افزونه نصب نیست"));
            };
            let Some(slot) = list.iter_mut().find(|p| p.id == plugin.id) else {
                return Err(err("plugin.notInstalled", "این افزونه نصب نیست"));
            };
            *slot = plugin.clone();
            Ok(())
        }
        Command::PluginRemove { id } => {
            let Some(list) = ir.plugins.as_mut() else {
                return Err(err("plugin.notFound", "افزونه پیدا نشد"));
            };
            let before = list.len();
            list.retain(|p| p.id != *id);
            if list.len() == before {
                return Err(err("plugin.notFound", "افزونه پیدا نشد"));
            }
            Ok(())
        }
        Command::PluginSettingSet { id, key, value } => {
            let Some(list) = ir.plugins.as_mut() else {
                return Err(err("plugin.notFound", "افزونه پیدا نشد"));
            };
            let Some(plugin) = list.iter_mut().find(|p| p.id == *id) else {
                return Err(err("plugin.notFound", "افزونه پیدا نشد"));
            };
            let allowed = match plugin.id.as_str() {
                "payment-gateway" => ["gatewayUrl", "merchantName", "sandbox"].as_slice(),
                "map-advanced" => ["provider", "cacheSizeMb"].as_slice(),
                "chart-advanced" => ["palette", "animate", "maxPoints"].as_slice(),
                _ => [].as_slice(),
            };
            if !allowed.contains(&key.as_str()) {
                return Err(err(
                    "plugin.settingUnknown",
                    "این تنظیم در اعلام افزونه نیست",
                ));
            }
            plugin.settings.insert(key.clone(), value.clone());
            Ok(())
        }
    }
}

fn find_node_ref(root: &Node, id: &str) -> bool {
    root.id == id || root.children.iter().any(|c| find_node_ref(c, id))
}

fn all_nodes_ref_workflow(
    ir: &ProjectIr,
    wf_id: &str,
    exclude_node: &str,
    exclude_event: &str,
) -> bool {
    fn walk(node: &Node, wf_id: &str, exclude_node: &str, exclude_event: &str) -> bool {
        for (ev, v) in &node.events {
            if node.id == exclude_node && ev == exclude_event {
                continue;
            }
            if v == wf_id {
                return true;
            }
        }
        node.children
            .iter()
            .any(|c| walk(c, wf_id, exclude_node, exclude_event))
    }
    ir.pages
        .iter()
        .any(|p| walk(&p.root, wf_id, exclude_node, exclude_event))
}

fn strip_workflow_refs(ir: &mut ProjectIr, wf_id: &str) {
    fn strip(node: &mut Node, wf_id: &str) {
        node.events.retain(|_, v| v != wf_id);
        for c in &mut node.children {
            strip(c, wf_id);
        }
    }
    for page in &mut ir.pages {
        strip(&mut page.root, wf_id);
    }
}

fn is_container(kind: &str) -> bool {
    matches!(
        kind,
        "Column" | "Row" | "Box" | "Card" | "Form" | "List" | "Grid" | "Section" | "Stack"
    )
}

fn is_hex_color(s: &str) -> bool {
    let Some(rest) = s.strip_prefix('#') else {
        return false;
    };
    rest.len() == 6 && rest.chars().all(|c| c.is_ascii_hexdigit())
}

fn find_node<'a>(node: &'a Node, id: &str) -> Option<&'a Node> {
    if node.id == id {
        return Some(node);
    }
    node.children.iter().find_map(|c| find_node(c, id))
}

fn form_uses_workflow(node: &Node, id: &str) -> bool {
    (node.kind == "Form" && node.prop_str("submitWorkflowId") == Some(id))
        || node.children.iter().any(|c| form_uses_workflow(c, id))
}

fn find_node_mut<'a>(node: &'a mut Node, id: &str) -> Option<&'a mut Node> {
    if node.id == id {
        return Some(node);
    }
    for child in &mut node.children {
        if let Some(found) = find_node_mut(child, id) {
            return Some(found);
        }
    }
    None
}

fn find_parent_id(node: &Node, id: &str) -> Option<String> {
    for child in &node.children {
        if child.id == id {
            return Some(node.id.clone());
        }
        if let Some(found) = find_parent_id(child, id) {
            return Some(found);
        }
    }
    None
}

fn remove_node(parent: &mut Node, id: &str) -> Option<Node> {
    if let Some(pos) = parent.children.iter().position(|c| c.id == id) {
        return Some(parent.children.remove(pos));
    }
    for child in &mut parent.children {
        if let Some(found) = remove_node(child, id) {
            return Some(found);
        }
    }
    None
}

fn collect_subtree_ids(node: &Node, out: &mut BTreeSet<String>) {
    out.insert(node.id.clone());
    for child in &node.children {
        collect_subtree_ids(child, out);
    }
}

fn subtree_ids(node: &Node) -> BTreeSet<String> {
    let mut set = BTreeSet::new();
    collect_subtree_ids(node, &mut set);
    set
}

fn all_node_ids(ir: &ProjectIr) -> BTreeSet<String> {
    let mut set = BTreeSet::new();
    for page in &ir.pages {
        collect_subtree_ids(&page.root, &mut set);
    }
    set
}

fn cleanup_after_node_removal(ir: &mut ProjectIr, removed_ids: &BTreeSet<String>) {
    // remove workflows sourced in removed nodes or submitting removed forms
    let removed_wf: BTreeSet<String> = ir
        .logic
        .workflows
        .iter()
        .filter(|wf| {
            wf.source_id
                .as_ref()
                .is_some_and(|s| removed_ids.contains(s))
                || wf.steps.iter().any(|step| {
                    step.op == "order.submit"
                        && step
                            .params
                            .get("formId")
                            .and_then(Value::as_str)
                            .is_some_and(|f| removed_ids.contains(f))
                })
        })
        .map(|wf| wf.id.clone())
        .collect();
    ir.logic.workflows.retain(|wf| !removed_wf.contains(&wf.id));
    for wf in &mut ir.logic.workflows {
        wf.steps.retain(|step| {
            !(step.op == "order.submit"
                && step
                    .params
                    .get("formId")
                    .and_then(Value::as_str)
                    .is_some_and(|f| removed_ids.contains(f)))
        });
    }
    // strip events referencing removed workflows
    fn strip(node: &mut Node, removed_wf: &BTreeSet<String>) {
        node.events.retain(|_, wf| !removed_wf.contains(wf));
        for c in &mut node.children {
            strip(c, removed_wf);
        }
    }
    for page in &mut ir.pages {
        strip(&mut page.root, &removed_wf);
    }
    ir.logic
        .validations
        .retain(|rule| !removed_ids.contains(&rule.field_id));
}

fn assign_clone_ids(node: &Node, existing: &BTreeSet<String>, map: &mut BTreeMap<String, String>) {
    let base = format!("{}_copy", node.id);
    let mut candidate = base.clone();
    let mut n = 2;
    while existing.contains(&candidate) || map.values().any(|v| v == &candidate) {
        candidate = format!("{base}{n}");
        n += 1;
    }
    map.insert(node.id.clone(), candidate);
    for child in &node.children {
        assign_clone_ids(child, existing, map);
    }
}

fn register_clone_wf(
    old: &str,
    map: &mut BTreeMap<String, String>,
    existing_workflows: &BTreeSet<String>,
) {
    if map.contains_key(old) {
        return;
    }
    let base = format!("{old}_copy");
    let mut candidate = base.clone();
    let mut n = 2;
    while existing_workflows.contains(&candidate) || map.values().any(|v| v == &candidate) {
        candidate = format!("{base}{n}");
        n += 1;
    }
    map.insert(old.to_string(), candidate);
}

fn collect_clone_workflow_map(
    node: &Node,
    _id_map: &BTreeMap<String, String>,
    existing_workflows: &BTreeSet<String>,
    ir: &ProjectIr,
    map: &mut BTreeMap<String, String>,
) {
    for wf_id in node.events.values() {
        register_clone_wf(wf_id, map, existing_workflows);
    }
    if node.kind == "Form" {
        if let Some(wf_id) = node.prop_str("submitWorkflowId") {
            register_clone_wf(wf_id, map, existing_workflows);
        }
    }
    // In case a workflow calls another workflow, clone the transitive targets too.
    let mut queue: Vec<String> = map.keys().cloned().collect();
    while let Some(old) = queue.pop() {
        if let Some(wf) = ir.logic.workflows.iter().find(|w| w.id == old) {
            for step in &wf.steps {
                if step.op == "workflow.call" {
                    if let Some(target) = step.params.get("workflowId").and_then(Value::as_str) {
                        if !map.contains_key(target) {
                            register_clone_wf(target, map, existing_workflows);
                            queue.push(target.to_string());
                        }
                    }
                }
            }
        }
    }
    for child in &node.children {
        collect_clone_workflow_map(child, _id_map, existing_workflows, ir, map);
    }
}

fn clone_node(
    node: &Node,
    id_map: &BTreeMap<String, String>,
    wf_map: &BTreeMap<String, String>,
) -> Node {
    let id = id_map
        .get(&node.id)
        .cloned()
        .unwrap_or_else(|| node.id.clone());
    Node {
        id,
        kind: node.kind.clone(),
        name: node.name.clone(),
        props: node.props.clone(),
        children: node
            .children
            .iter()
            .map(|c| clone_node(c, id_map, wf_map))
            .collect(),
        events: node
            .events
            .iter()
            .map(|(ev, wf)| {
                (
                    ev.clone(),
                    wf_map.get(wf).cloned().unwrap_or_else(|| wf.clone()),
                )
            })
            .collect(),
    }
}

fn remap_form_submit(
    mut node: Node,
    id_map: &BTreeMap<String, String>,
    wf_map: &BTreeMap<String, String>,
) -> Node {
    let _ = id_map;
    if node.kind == "Form" {
        if let Some(wf) = node.prop_str("submitWorkflowId").map(str::to_string) {
            if let Some(new_wf) = wf_map.get(&wf) {
                node.props
                    .insert("submitWorkflowId".into(), Value::String(new_wf.clone()));
            }
        }
    }
    node.children = node
        .children
        .into_iter()
        .map(|c| remap_form_submit(c, id_map, wf_map))
        .collect();
    node
}

fn inverse_diff(diff: &[DiffEntry]) -> Vec<DiffEntry> {
    diff.iter()
        .map(|d| {
            let kind = match d.kind.as_str() {
                "added" => "removed",
                "removed" => "added",
                other => other,
            };
            DiffEntry {
                kind: kind.to_string(),
                path: d.path.clone(),
                title: d.title.clone(),
                before: d.after.clone(),
                after: d.before.clone(),
                page_id: d.page_id.clone(),
                node_id: d.node_id.clone(),
            }
        })
        .collect()
}

fn kind_fa(kind: &str) -> &'static str {
    match kind {
        "Column" => "ستون",
        "Row" => "ردیف",
        "Box" => "جعبه",
        "Card" => "کارت",
        "Text" => "متن",
        "Button" => "دکمه",
        "TextField" => "ورودی متن",
        "Select" => "انتخاب‌گر",
        "Image" => "تصویر",
        "List" => "فهرست",
        "Grid" => "گرید",
        "Badge" => "نشان",
        "Divider" => "جداکننده",
        "Spacer" => "فاصله",
        "TopBar" => "نوار بالا",
        "BottomNav" => "ناوبری پایین",
        "Form" => "فرم",
        "Banner" => "اعلان",
        _ => "جزء",
    }
}

fn node_label(node: &Node) -> String {
    match &node.name {
        Some(name) if !name.trim().is_empty() => format!("{name} ({})", kind_fa(&node.kind)),
        _ => format!("{} {}", kind_fa(&node.kind), node.id),
    }
}

fn display_value(v: &Value) -> String {
    let s = match v {
        Value::String(s) => s.clone(),
        other => other.to_string(),
    };
    if s.chars().count() > 80 {
        let mut out: String = s.chars().take(77).collect();
        out.push('…');
        out
    } else {
        s
    }
}

fn flatten_nodes(ir: &ProjectIr) -> BTreeMap<String, (String, usize, &Node)> {
    fn walk<'a>(
        node: &'a Node,
        page_id: &str,
        out: &mut BTreeMap<String, (String, usize, &'a Node)>,
    ) {
        for (i, child) in node.children.iter().enumerate() {
            out.insert(child.id.clone(), (page_id.to_string(), i, child));
            walk(child, page_id, out);
        }
    }
    let mut out = BTreeMap::new();
    for page in &ir.pages {
        walk(&page.root, &page.id, &mut out);
    }
    out
}

fn children_of(ir: &ProjectIr, parent_id: &str) -> Vec<String> {
    fn find(node: &Node, id: &str) -> Option<Vec<String>> {
        if node.id == id {
            return Some(node.children.iter().map(|c| c.id.clone()).collect());
        }
        node.children.iter().find_map(|c| find(c, id))
    }
    ir.pages
        .iter()
        .find_map(|p| find(&p.root, parent_id))
        .unwrap_or_default()
}

fn parent_map(ir: &ProjectIr) -> BTreeMap<String, (String, usize)> {
    fn walk(node: &Node, out: &mut BTreeMap<String, (String, usize)>) {
        for (i, child) in node.children.iter().enumerate() {
            out.insert(child.id.clone(), (node.id.clone(), i));
            walk(child, out);
        }
    }
    let mut out = BTreeMap::new();
    for page in &ir.pages {
        walk(&page.root, &mut out);
    }
    out
}

/// Diff خوانای فارسی بین دو IR. برای هر تغییر یک ردیف با عنوان انسانی.
pub fn diff_ir(before: &ProjectIr, after: &ProjectIr) -> Vec<DiffEntry> {
    let mut out = Vec::new();
    if before.app != after.app {
        if before.app.name_fa != after.app.name_fa {
            out.push(
                DiffEntry::new("changed", "app.nameFa", "نام فارسی برنامه")
                    .before(before.app.name_fa.clone())
                    .after(after.app.name_fa.clone()),
            );
        }
        if before.app.name_en != after.app.name_en {
            out.push(
                DiffEntry::new("changed", "app.nameEn", "نام لاتین برنامه")
                    .before(before.app.name_en.clone())
                    .after(after.app.name_en.clone()),
            );
        }
        if before.app.package_id != after.app.package_id {
            out.push(
                DiffEntry::new("changed", "app.packageId", "شناسه‌ی بسته")
                    .before(before.app.package_id.clone())
                    .after(after.app.package_id.clone()),
            );
        }
        if before.app.version_name != after.app.version_name {
            out.push(
                DiffEntry::new("changed", "app.versionName", "نسخه‌ی برنامه")
                    .before(before.app.version_name.clone())
                    .after(after.app.version_name.clone()),
            );
        }
    }

    if before.theme.mode != after.theme.mode {
        out.push(
            DiffEntry::new("changed", "theme.mode", "حالت تم")
                .before(before.theme.mode.clone())
                .after(after.theme.mode.clone()),
        );
    }
    for (mode_label, before_map, after_map) in [
        (
            "روشن",
            &before.theme.colors.light,
            &after.theme.colors.light,
        ),
        ("تاریک", &before.theme.colors.dark, &after.theme.colors.dark),
    ] {
        let keys: BTreeSet<&String> = before_map.keys().chain(after_map.keys()).collect();
        for key in keys {
            let b = before_map.get(key);
            let a = after_map.get(key);
            if b != a {
                let mut entry = DiffEntry::new(
                    if b.is_none() {
                        "added"
                    } else if a.is_none() {
                        "removed"
                    } else {
                        "changed"
                    },
                    format!(
                        "theme.colors.{}.{key}",
                        if mode_label == "روشن" {
                            "light"
                        } else {
                            "dark"
                        }
                    ),
                    format!("رنگ «{key}» در تم {mode_label}"),
                );
                if let Some(v) = b {
                    entry = entry.before(v.clone());
                }
                if let Some(v) = a {
                    entry = entry.after(v.clone());
                }
                out.push(entry);
            }
        }
    }

    // pages
    let before_pages: BTreeMap<&str, &Page> =
        before.pages.iter().map(|p| (p.id.as_str(), p)).collect();
    let after_pages: BTreeMap<&str, &Page> =
        after.pages.iter().map(|p| (p.id.as_str(), p)).collect();
    for (id, page) in &after_pages {
        if !before_pages.contains_key(id) {
            out.push(
                DiffEntry::new(
                    "added",
                    format!("pages.{id}"),
                    format!("صفحه‌ی «{}» اضافه شد", page.title),
                )
                .page(id)
                .after(page.title.clone()),
            );
        }
    }
    for (id, page) in &before_pages {
        if !after_pages.contains_key(id) {
            out.push(
                DiffEntry::new(
                    "removed",
                    format!("pages.{id}"),
                    format!("صفحه‌ی «{}» حذف شد", page.title),
                )
                .page(id)
                .before(page.title.clone()),
            );
        }
    }
    for (id, page) in &before_pages {
        if let Some(new_page) = after_pages.get(id) {
            if page.title != new_page.title {
                out.push(
                    DiffEntry::new(
                        "changed",
                        format!("pages.{id}.title"),
                        format!("عنوان صفحه‌ی «{}»", new_page.title),
                    )
                    .page(id)
                    .before(page.title.clone())
                    .after(new_page.title.clone()),
                );
            }
            if page.route != new_page.route {
                out.push(
                    DiffEntry::new("changed", format!("pages.{id}.route"), "مسیر صفحه")
                        .page(id)
                        .before(page.route.clone())
                        .after(new_page.route.clone()),
                );
            }
        }
    }
    let before_order: Vec<&str> = before.pages.iter().map(|p| p.id.as_str()).collect();
    let after_order: Vec<&str> = after.pages.iter().map(|p| p.id.as_str()).collect();
    if before_order != after_order && before_order.len() == after_order.len() {
        out.push(
            DiffEntry::new("changed", "pages.order", "ترتیب صفحه‌ها")
                .before(before_order.join("، "))
                .after(after_order.join("، ")),
        );
    }

    // nodes
    let before_nodes = flatten_nodes(before);
    let after_nodes = flatten_nodes(after);
    for (id, (page_id, _, node)) in &after_nodes {
        if !before_nodes.contains_key(id) {
            out.push(
                DiffEntry::new(
                    "added",
                    format!("nodes.{id}"),
                    format!("{} اضافه شد", node_label(node)),
                )
                .page(page_id)
                .node(id)
                .after(node_label(node)),
            );
        }
    }
    for (id, (page_id, _, node)) in &before_nodes {
        if !after_nodes.contains_key(id) {
            out.push(
                DiffEntry::new(
                    "removed",
                    format!("nodes.{id}"),
                    format!("{} حذف شد", node_label(node)),
                )
                .page(page_id)
                .node(id)
                .before(node_label(node)),
            );
        }
    }
    for (id, (_, _, old)) in &before_nodes {
        let Some((_, _, new)) = after_nodes.get(id) else {
            continue;
        };
        if old.kind != new.kind {
            out.push(
                DiffEntry::new(
                    "changed",
                    format!("nodes.{id}.type"),
                    format!("نوع {}", node_label(new)),
                )
                .node(id)
                .before(old.kind.clone())
                .after(new.kind.clone()),
            );
        }
        if old.name != new.name {
            out.push(
                DiffEntry::new(
                    "changed",
                    format!("nodes.{id}.name"),
                    format!("نام {}", node_label(new)),
                )
                .node(id)
                .before(old.name.clone().unwrap_or_default())
                .after(new.name.clone().unwrap_or_default()),
            );
        }
        let keys: BTreeSet<&String> = old.props.keys().chain(new.props.keys()).collect();
        for key in keys {
            let b = old.props.get(key);
            let a = new.props.get(key);
            if b != a {
                let mut entry = DiffEntry::new(
                    if b.is_none() {
                        "added"
                    } else if a.is_none() {
                        "removed"
                    } else {
                        "changed"
                    },
                    format!("nodes.{id}.props.{key}"),
                    format!("ویژگی «{key}» در {}", node_label(new)),
                )
                .node(id);
                if let Some(v) = b {
                    entry = entry.before(display_value(v));
                }
                if let Some(v) = a {
                    entry = entry.after(display_value(v));
                }
                out.push(entry);
            }
        }
        let events: BTreeSet<&String> = old.events.keys().chain(new.events.keys()).collect();
        for ev in events {
            let b = old.events.get(ev);
            let a = new.events.get(ev);
            if b != a {
                let mut entry = DiffEntry::new(
                    if b.is_none() {
                        "added"
                    } else if a.is_none() {
                        "removed"
                    } else {
                        "changed"
                    },
                    format!("nodes.{id}.events.{ev}"),
                    format!("رفتار «{ev}» در {}", node_label(new)),
                )
                .node(id);
                if let Some(v) = b {
                    entry = entry.before(v.clone());
                }
                if let Some(v) = a {
                    entry = entry.after(v.clone());
                }
                out.push(entry);
            }
        }
    }
    let before_parents = parent_map(before);
    let after_parents = parent_map(after);
    for (id, (parent, idx)) in &after_parents {
        if let Some((old_parent, old_idx)) = before_parents.get(id) {
            if (old_parent, old_idx) != (parent, idx) && before_nodes.contains_key(id) {
                let parent_changed = old_parent != parent;
                let reorder_only = if !parent_changed {
                    let mut b = children_of(before, old_parent);
                    let mut a = children_of(after, parent);
                    b.sort();
                    a.sort();
                    b == a
                } else {
                    false
                };
                if parent_changed || reorder_only {
                    out.push(
                        DiffEntry::new("changed", format!("nodes.{id}.position"), "جابه‌جایی جزء")
                            .node(id)
                            .before(format!("{old_parent}#{old_idx}"))
                            .after(format!("{parent}#{idx}")),
                    );
                }
            }
        }
    }

    // i18n
    let locales: BTreeSet<&String> = before
        .i18n
        .strings
        .keys()
        .chain(after.i18n.strings.keys())
        .collect();
    for locale in locales {
        let empty = BTreeMap::new();
        let bm = before.i18n.strings.get(locale).unwrap_or(&empty);
        let am = after.i18n.strings.get(locale).unwrap_or(&empty);
        let keys: BTreeSet<&String> = bm.keys().chain(am.keys()).collect();
        for key in keys {
            let b = bm.get(key);
            let a = am.get(key);
            if b != a {
                let mut entry = DiffEntry::new(
                    if b.is_none() {
                        "added"
                    } else if a.is_none() {
                        "removed"
                    } else {
                        "changed"
                    },
                    format!("i18n.strings.{locale}.{key}"),
                    format!("متن «{key}» در زبان {locale}"),
                );
                if let Some(v) = b {
                    entry = entry.before(v.clone());
                }
                if let Some(v) = a {
                    entry = entry.after(v.clone());
                }
                out.push(entry);
            }
        }
    }

    // data tables
    let before_tables: BTreeMap<&str, &DataTable> = before
        .data
        .tables
        .iter()
        .map(|t| (t.id.as_str(), t))
        .collect();
    let after_tables: BTreeMap<&str, &DataTable> = after
        .data
        .tables
        .iter()
        .map(|t| (t.id.as_str(), t))
        .collect();
    for (id, t) in &after_tables {
        if !before_tables.contains_key(id) {
            out.push(DiffEntry::new(
                "added",
                format!("data.tables.{id}"),
                format!("جدول «{}» اضافه شد", t.display_name),
            ));
        }
    }
    for (id, t) in &before_tables {
        if !after_tables.contains_key(id) {
            out.push(DiffEntry::new(
                "removed",
                format!("data.tables.{id}"),
                format!("جدول «{}» حذف شد", t.display_name),
            ));
        }
    }
    for (id, old) in &before_tables {
        if let Some(new) = after_tables.get(id) {
            if old.rows != new.rows {
                out.push(
                    DiffEntry::new(
                        "changed",
                        format!("data.tables.{id}.rows"),
                        format!("داده‌ی جدول «{}»", new.display_name),
                    )
                    .before(format!("{} ردیف", old.rows.len()))
                    .after(format!("{} ردیف", new.rows.len())),
                );
            }
        }
    }

    // logic workflows / state / validations
    let bw: BTreeMap<&str, &Workflow> = before
        .logic
        .workflows
        .iter()
        .map(|w| (w.id.as_str(), w))
        .collect();
    let aw: BTreeMap<&str, &Workflow> = after
        .logic
        .workflows
        .iter()
        .map(|w| (w.id.as_str(), w))
        .collect();
    for (id, w) in &aw {
        if !bw.contains_key(id) {
            out.push(DiffEntry::new(
                "added",
                format!("logic.workflows.{id}"),
                format!("ورک‌فلو‌ی «{}» اضافه شد", w.title),
            ));
        }
    }
    for (id, w) in &bw {
        if !aw.contains_key(id) {
            out.push(DiffEntry::new(
                "removed",
                format!("logic.workflows.{id}"),
                format!("ورک‌فلو‌ی «{}» حذف شد", w.title),
            ));
        }
    }
    for (id, old) in &bw {
        if let Some(new) = aw.get(id) {
            if old != new {
                out.push(
                    DiffEntry::new(
                        "changed",
                        format!("logic.workflows.{id}"),
                        format!("ورک‌فلو‌ی «{}»", new.title),
                    )
                    .before(format!("{} مرحله", old.steps.len()))
                    .after(format!("{} مرحله", new.steps.len())),
                );
            }
        }
    }
    if before.logic.app_state != after.logic.app_state {
        out.push(DiffEntry::new(
            "changed",
            "logic.appState",
            "استیت‌های برنامه",
        ));
    }
    let bv: BTreeMap<&str, &ValidationRule> = before
        .logic
        .validations
        .iter()
        .map(|r| (r.id.as_str(), r))
        .collect();
    let av: BTreeMap<&str, &ValidationRule> = after
        .logic
        .validations
        .iter()
        .map(|r| (r.id.as_str(), r))
        .collect();
    for id in av.keys() {
        if !bv.contains_key(id) {
            out.push(DiffEntry::new(
                "added",
                format!("logic.validations.{id}"),
                "قانون اعتبارسنجی اضافه شد",
            ));
        }
    }
    for id in bv.keys() {
        if !av.contains_key(id) {
            out.push(DiffEntry::new(
                "removed",
                format!("logic.validations.{id}"),
                "قانون اعتبارسنجی حذف شد",
            ));
        }
    }
    for (id, old) in &bv {
        if let Some(new) = av.get(id) {
            if old != new {
                out.push(DiffEntry::new(
                    "changed",
                    format!("logic.validations.{id}"),
                    "قانون اعتبارسنجی تغییر کرد",
                ));
            }
        }
    }

    if before.navigation != after.navigation {
        out.push(DiffEntry::new("changed", "navigation", "ناوبری برنامه"));
    }
    if before.api != after.api {
        out.push(DiffEntry::new("changed", "api", "کانکتورهای API"));
    }
    if before.auth != after.auth {
        out.push(DiffEntry::new("changed", "auth", "احراز هویت"));
    }
    if before.native != after.native {
        out.push(DiffEntry::new("changed", "native", "قابلیت‌های نیتیو"));
    }
    if before.assets != after.assets {
        out.push(DiffEntry::new("changed", "assets", "دارایی‌ها"));
    }
    if before.output != after.output {
        out.push(DiffEntry::new("changed", "output", "تنظیمات خروجی"));
    }
    if before.custom != after.custom {
        out.push(DiffEntry::new(
            "changed",
            "custom",
            "کد و جزء سفارشی Kotlin/Compose",
        ));
    }
    if before.plugins != after.plugins {
        out.push(DiffEntry::new("changed", "plugins", "افزونه‌های نصب‌شده"));
    }
    out
}

/// فهرست تمام فرمان‌های مجاز برای کاتالوگ ایجنت/رابط.
pub fn command_catalog() -> Vec<&'static str> {
    vec![
        "page.create",
        "page.delete",
        "page.rename",
        "page.reorder",
        "component.add",
        "component.remove",
        "component.move",
        "component.duplicate",
        "component.prop.set",
        "component.prop.remove",
        "component.behavior.set",
        "text.set",
        "theme.token.set",
        "theme.mode.set",
        "app.settings.set",
        "template.apply",
    ]
}

/// ساخت IR خام از JSON برای تست سریع‌تر دستورها.
pub fn command_json_example() -> Value {
    json!({"type":"themeModeSet","mode":"dark"})
}
