//! سیستم پروژه (مرحله‌ی ۱۰): ذخیره‌ی اتمیک، باز کردن، پروژه‌های اخیر، بازیابی بعد از کرش،
//! چک‌پوینت دستی/خودکار، مقایسه‌ی دو چک‌پوینت و صادر/وارد بدون راز.
//!
//! قرارداد:
//! - requires: هر IR ورودی پیش از نوشتن اعتبارسنجی می‌شود و هیچ راز/کلیدی در آن نیست.
//! - ensures: نوشتن یا کامل است یا فایل قبلی دست‌نخورده می‌ماند؛ فایل موقت باقی نمی‌ماند.
//! - ensures: صادر کردن پروژه هیچ رازی ندارد و وارد کردن، گزارش انسانی و IR معتبر می‌دهد.

use crate::command::{diff_ir, DiffEntry};
use crate::ir::{ProjectIr, CURRENT_SCHEMA_VERSION};
use crate::migrate::parse_and_validate;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const PROJECT_FILE: &str = "project.json";
pub const JOURNAL_FILE: &str = "project.journal";
pub const RECENT_FILE: &str = "recent.json";
pub const CHECKPOINT_DIR: &str = "checkpoints";
pub const EXPORT_FORMAT: &str = "andia-project";
pub const EXPORT_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMeta {
    pub name: String,
    pub package_id: String,
    pub version_name: String,
    pub updated_at_ms: u64,
    pub fingerprint: String,
    pub pages: usize,
    pub components: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentEntry {
    pub dir: String,
    pub meta: ProjectMeta,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectCheckpoint {
    pub id: String,
    pub name: String,
    pub fingerprint: String,
    pub auto: bool,
    pub created_at_ms: u64,
    pub pages: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    pub name: String,
    pub pages: usize,
    pub components: usize,
    pub tables: usize,
    pub locales: usize,
    pub schema_version: u32,
    pub migrated_from: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckpointDiff {
    pub from: String,
    pub to: String,
    pub from_fingerprint: String,
    pub to_fingerprint: String,
    pub identical: bool,
    pub entries: Vec<DiffEntry>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProjectError {
    Invalid(String),
    Io(String),
    NotFound(String),
    Corrupt(String),
}

impl std::fmt::Display for ProjectError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ProjectError::Invalid(m) => write!(f, "پروژه نامعتبر است: {m}"),
            ProjectError::Io(m) => write!(f, "خطای فایل: {m}"),
            ProjectError::NotFound(m) => write!(f, "پیدا نشد: {m}"),
            ProjectError::Corrupt(m) => write!(f, "فایل پروژه خراب است: {m}"),
        }
    }
}

impl std::error::Error for ProjectError {}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn count_components(ir: &ProjectIr) -> usize {
    fn walk(node: &crate::ir::Node) -> usize {
        1 + node.children.iter().map(walk).sum::<usize>()
    }
    ir.pages.iter().map(|p| walk(&p.root)).sum()
}

/// قرارداد requires/ensures: IR معتبر و بدون راز می‌گیرد و متادیتای خلاصه برمی‌گرداند.
pub fn project_meta(ir: &ProjectIr) -> Result<ProjectMeta, ProjectError> {
    if let Err(issues) = crate::validation::validate(ir) {
        if let Some(first) = issues.first() {
            return Err(ProjectError::Invalid(format!(
                "{} ({})",
                first.message, first.code
            )));
        }
    }
    let canonical = serde_json::to_string(ir).map_err(|e| ProjectError::Io(e.to_string()))?;
    let digest = Sha256::digest(canonical.as_bytes());
    let fingerprint: String = digest.iter().map(|b| format!("{b:02x}")).collect();
    Ok(ProjectMeta {
        name: ir.app.name_fa.clone(),
        package_id: ir.app.package_id.clone(),
        version_name: ir.app.version_name.clone(),
        updated_at_ms: now_ms(),
        fingerprint,
        pages: ir.pages.len(),
        components: count_components(ir),
    })
}

fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// نوشتن اتمیک: ابتدا در فایل موقت نوشته و همگام می‌شود، سپس جایگزین می‌شود.
/// ensures: در صورت خطا فایل مقصد قبلی دست‌نخورده می‌ماند و فایل موقت پاک می‌شود.
pub fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), ProjectError> {
    let parent = path
        .parent()
        .ok_or_else(|| ProjectError::Io("مسیر فایل والد ندارد".into()))?;
    fs::create_dir_all(parent).map_err(|e| ProjectError::Io(e.to_string()))?;
    let tmp = parent.join(format!(
        ".{}.{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("project"),
        std::process::id()
    ));
    let write_result = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&tmp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        Ok(())
    })();
    if let Err(err) = write_result {
        let _ = fs::remove_file(&tmp);
        return Err(ProjectError::Io(err.to_string()));
    }
    if let Err(err) = fs::rename(&tmp, path) {
        // ویندوز اجازه‌ی جایگزینی مستقیم روی فایل موجود را همیشه نمی‌دهد.
        if path.exists() {
            if let Err(remove_err) = fs::remove_file(path) {
                let _ = fs::remove_file(&tmp);
                return Err(ProjectError::Io(remove_err.to_string()));
            }
            if let Err(rename_err) = fs::rename(&tmp, path) {
                let _ = fs::remove_file(&tmp);
                return Err(ProjectError::Io(format!("{err} / {rename_err}")));
            }
        } else {
            let _ = fs::remove_file(&tmp);
            return Err(ProjectError::Io(err.to_string()));
        }
    }
    Ok(())
}

fn read_ir_file(path: &Path) -> Result<ProjectIr, ProjectError> {
    let text = fs::read_to_string(path).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            ProjectError::NotFound(path.display().to_string())
        } else {
            ProjectError::Io(e.to_string())
        }
    })?;
    parse_and_validate(&text).map_err(|e| match e {
        crate::IrError::Parse(m) => ProjectError::Corrupt(m.to_string()),
        crate::IrError::Invalid(issues) => ProjectError::Invalid(
            issues
                .first()
                .map(|i| format!("{} ({})", i.message, i.code))
                .unwrap_or_else(|| "IR نامعتبر".into()),
        ),
    })
}

fn read_recent(root: &Path) -> Vec<RecentEntry> {
    let path = root.join(RECENT_FILE);
    fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str::<Vec<RecentEntry>>(&t).ok())
        .unwrap_or_default()
}

fn write_recent(root: &Path, entries: &[RecentEntry]) -> Result<(), ProjectError> {
    let bytes = serde_json::to_vec_pretty(entries).map_err(|e| ProjectError::Io(e.to_string()))?;
    atomic_write(&root.join(RECENT_FILE), &bytes)
}

/// قرارداد requires/ensures: IR معتبر ذخیره می‌شود؛ پیش از جایگزینی یک ژورنال کوتاه
/// برای بازیابی کرش نوشته می‌شود و پس از موفقیت پاک می‌شود.
pub fn save_project(dir: &Path, ir: &ProjectIr) -> Result<ProjectMeta, ProjectError> {
    let meta = project_meta(ir)?;
    fs::create_dir_all(dir).map_err(|e| ProjectError::Io(e.to_string()))?;
    let text = serde_json::to_string_pretty(ir).map_err(|e| ProjectError::Io(e.to_string()))?;
    atomic_write(
        &dir.join(JOURNAL_FILE),
        &serde_json::to_vec(&json!({
            "schemaVersion": ir.schema_version,
            "name": meta.name,
            "writtenAtMs": now_ms(),
            "sha256": sha256_hex(text.as_bytes()),
        }))
        .map_err(|e| ProjectError::Io(e.to_string()))?,
    )?;
    atomic_write(&dir.join(PROJECT_FILE), text.as_bytes())?;
    let _ = fs::remove_file(dir.join(JOURNAL_FILE));

    // فهرست اخیرها: همین مسیر به بالای فهرست می‌آید و تکراری‌ها یکی می‌شوند.
    if let Some(root) = dir.parent() {
        let mut entries = read_recent(root);
        let dir_str = dir.display().to_string();
        entries.retain(|e| e.dir != dir_str);
        entries.insert(
            0,
            RecentEntry {
                dir: dir_str,
                meta: meta.clone(),
            },
        );
        entries.truncate(12);
        let _ = write_recent(root, &entries);
    }
    Ok(meta)
}

pub fn open_project(dir: &Path) -> Result<ProjectIr, ProjectError> {
    read_ir_file(&dir.join(PROJECT_FILE))
}

/// بازیابی بعد از کرش: اگر ژورنال مانده باشد یعنی ذخیره وسط کار قطع شده؛
/// فایل اصلی سالم است و ژورنال پاک می‌شود. اگر فایل اصلی نبود و فایل موقت کامل بود، بازگردانده می‌شود.
pub fn recover_project(dir: &Path) -> Result<Option<ProjectIr>, ProjectError> {
    let journal = dir.join(JOURNAL_FILE);
    let project = dir.join(PROJECT_FILE);
    if !journal.exists() {
        return Ok(None);
    }
    let recovered = if project.exists() {
        read_ir_file(&project)?
    } else {
        // تلاش برای یافتن فایل موقت سالم
        let mut found: Option<ProjectIr> = None;
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
                if name.ends_with(".tmp") && name.contains(PROJECT_FILE) {
                    if let Ok(ir) = read_ir_file(&path) {
                        let text = serde_json::to_string_pretty(&ir)
                            .map_err(|e| ProjectError::Io(e.to_string()))?;
                        found = Some(ir);
                        atomic_write(&project, text.as_bytes())?;
                        let _ = fs::remove_file(&path);
                        break;
                    }
                }
            }
        }
        found.ok_or_else(|| ProjectError::Corrupt("ژورنال بی‌فایل سالم ماند".into()))?
    };
    let _ = fs::remove_file(journal);
    Ok(Some(recovered))
}

pub fn list_recent(root: &Path) -> Vec<RecentEntry> {
    read_recent(root)
}

fn sanitize_checkpoint_id(raw: &str) -> Option<String> {
    if raw.is_empty() || raw.len() > 80 {
        return None;
    }
    if !raw
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return None;
    }
    Some(raw.to_string())
}

/// قرارداد: چک‌پوینت نام‌دار از IR معتبر ساخته می‌شود؛ شناسه‌ی ناامن رد می‌شود.
pub fn save_checkpoint(
    dir: &Path,
    id: &str,
    name: &str,
    auto: bool,
    ir: &ProjectIr,
) -> Result<ProjectCheckpoint, ProjectError> {
    let id = sanitize_checkpoint_id(id)
        .ok_or_else(|| ProjectError::Invalid("شناسه‌ی چک‌پوینت نامعتبر است".into()))?;
    let meta = project_meta(ir)?;
    let cdir = dir.join(CHECKPOINT_DIR);
    fs::create_dir_all(&cdir).map_err(|e| ProjectError::Io(e.to_string()))?;
    let created = now_ms();
    let payload = json!({
        "id": id,
        "name": if name.trim().is_empty() { "چک‌پوینت" } else { name.trim() },
        "fingerprint": meta.fingerprint,
        "auto": auto,
        "createdAtMs": created,
        "pages": meta.pages,
        "ir": ir,
    });
    let bytes = serde_json::to_vec(&payload).map_err(|e| ProjectError::Io(e.to_string()))?;
    atomic_write(&cdir.join(format!("{id}.json")), &bytes)?;
    Ok(ProjectCheckpoint {
        id,
        name: if name.trim().is_empty() {
            "چک‌پوینت"
        } else {
            name.trim()
        }
        .to_string(),
        fingerprint: meta.fingerprint,
        auto,
        created_at_ms: created,
        pages: meta.pages,
    })
}

fn checkpoint_path(dir: &Path, id: &str) -> Result<PathBuf, ProjectError> {
    let id = sanitize_checkpoint_id(id)
        .ok_or_else(|| ProjectError::Invalid("شناسه‌ی چک‌پوینت نامعتبر است".into()))?;
    Ok(dir.join(CHECKPOINT_DIR).join(format!("{id}.json")))
}

pub fn load_checkpoint_ir(dir: &Path, id: &str) -> Result<ProjectIr, ProjectError> {
    let path = checkpoint_path(dir, id)?;
    let text = fs::read_to_string(&path).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            ProjectError::NotFound(format!("چک‌پوینت {id}"))
        } else {
            ProjectError::Io(e.to_string())
        }
    })?;
    let value: Value =
        serde_json::from_str(&text).map_err(|e| ProjectError::Corrupt(e.to_string()))?;
    let ir_value = value
        .get("ir")
        .cloned()
        .ok_or_else(|| ProjectError::Corrupt("IR چک‌پوینت نیست".into()))?;
    let ir_text = serde_json::to_string(&ir_value).map_err(|e| ProjectError::Io(e.to_string()))?;
    parse_and_validate(&ir_text).map_err(|e| ProjectError::Invalid(e.to_string()))
}

pub fn list_checkpoints(dir: &Path) -> Vec<ProjectCheckpoint> {
    let cdir = dir.join(CHECKPOINT_DIR);
    let Ok(entries) = fs::read_dir(cdir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let Ok(text) = fs::read_to_string(entry.path()) else {
            continue;
        };
        let Ok(value) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        let Some(id) = value.get("id").and_then(Value::as_str) else {
            continue;
        };
        let Some(fingerprint) = value.get("fingerprint").and_then(Value::as_str) else {
            continue;
        };
        out.push(ProjectCheckpoint {
            id: id.to_string(),
            name: value
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("چک‌پوینت")
                .to_string(),
            fingerprint: fingerprint.to_string(),
            auto: value.get("auto").and_then(Value::as_bool).unwrap_or(false),
            created_at_ms: value
                .get("createdAtMs")
                .and_then(Value::as_u64)
                .unwrap_or(0),
            pages: value.get("pages").and_then(Value::as_u64).unwrap_or(0) as usize,
        });
    }
    out.sort_by(|a, b| b.created_at_ms.cmp(&a.created_at_ms).then(a.id.cmp(&b.id)));
    out
}

/// مقایسه‌ی دو چک‌پوینت با Diff خوانا (فارسی) و تشخیص برابری.
pub fn diff_checkpoints(
    dir: &Path,
    from_id: &str,
    to_id: &str,
) -> Result<CheckpointDiff, ProjectError> {
    let before = load_checkpoint_ir(dir, from_id)?;
    let after = load_checkpoint_ir(dir, to_id)?;
    let entries = diff_ir(&before, &after);
    let from_fingerprint = before.fingerprint();
    let to_fingerprint = after.fingerprint();
    Ok(CheckpointDiff {
        from: from_id.to_string(),
        to: to_id.to_string(),
        identical: from_fingerprint == to_fingerprint && entries.is_empty(),
        from_fingerprint,
        to_fingerprint,
        entries,
    })
}

/// صادر کردن پروژه به بسته‌ی JSON قابل کپی. هیچ رازی همراه نیست چون IR معتبر نمی‌تواند راز داشته باشد.
pub fn export_project(ir: &ProjectIr) -> Result<Value, ProjectError> {
    let meta = project_meta(ir)?;
    Ok(json!({
        "format": EXPORT_FORMAT,
        "exportVersion": EXPORT_VERSION,
        "schemaVersion": ir.schema_version,
        "meta": meta,
        "ir": ir,
    }))
}

pub fn export_project_text(ir: &ProjectIr) -> Result<String, ProjectError> {
    let bundle = export_project(ir)?;
    serde_json::to_string_pretty(&bundle).map_err(|e| ProjectError::Io(e.to_string()))
}

/// وارد کردن بسته‌ی پروژه: فرمت بررسی، IR اعتبارسنجی و گزارش انسانی برگردانده می‌شود.
pub fn import_project_text(text: &str) -> Result<(ProjectIr, ImportReport), ProjectError> {
    let value: Value =
        serde_json::from_str(text).map_err(|e| ProjectError::Corrupt(e.to_string()))?;
    let format = value
        .get("format")
        .and_then(Value::as_str)
        .unwrap_or(EXPORT_FORMAT);
    if format != EXPORT_FORMAT {
        return Err(ProjectError::Invalid(format!(
            "فرمت بسته «{format}» پشتیبانی نمی‌شود"
        )));
    }
    let export_version = value
        .get("exportVersion")
        .and_then(Value::as_u64)
        .unwrap_or(1);
    if export_version > EXPORT_VERSION as u64 {
        return Err(ProjectError::Invalid(
            "نسخه‌ی بسته‌ی صادرشده از این ابزار جدیدتر است".into(),
        ));
    }
    let ir_value = value
        .get("ir")
        .cloned()
        .ok_or_else(|| ProjectError::Invalid("بسته IR ندارد".into()))?;
    let raw_version = ir_value
        .get("schemaVersion")
        .and_then(Value::as_u64)
        .map(|v| v as u32);
    let ir_text = serde_json::to_string(&ir_value).map_err(|e| ProjectError::Io(e.to_string()))?;
    let ir = parse_and_validate(&ir_text).map_err(|e| match e {
        crate::IrError::Parse(m) => ProjectError::Corrupt(m.to_string()),
        crate::IrError::Invalid(issues) => ProjectError::Invalid(
            issues
                .first()
                .map(|i| format!("{} ({})", i.message, i.code))
                .unwrap_or_default(),
        ),
    })?;
    let meta = project_meta(&ir)?;
    let tables = ir.data.tables.len();
    let locales = ir.i18n.locales.len();
    Ok((
        ir,
        ImportReport {
            name: meta.name,
            pages: meta.pages,
            components: meta.components,
            tables,
            locales,
            schema_version: CURRENT_SCHEMA_VERSION,
            migrated_from: raw_version.filter(|v| *v != CURRENT_SCHEMA_VERSION),
        },
    ))
}

/// بررسی سبک بسته بدون باز کردن کامل (برای پیش‌نمایش در رابط).
pub fn inspect_bundle(text: &str) -> Result<Value, ProjectError> {
    let value: Value =
        serde_json::from_str(text).map_err(|e| ProjectError::Corrupt(e.to_string()))?;
    Ok(json!({
        "format": value.get("format").and_then(Value::as_str).unwrap_or(EXPORT_FORMAT),
        "schemaVersion": value.get("schemaVersion").or_else(|| value.pointer("/ir/schemaVersion")).and_then(Value::as_u64),
        "hasIr": value.get("ir").is_some(),
    }))
}
