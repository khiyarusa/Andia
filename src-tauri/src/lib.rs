use andia_core::build::{self, BuildOptions, DoctorReport};
use andia_core::Health;
use serde_json::{json, Value};
use std::path::PathBuf;

/// پاسخ تایپ‌دار و نسخه‌دار سلامت هسته برای رابط.
#[tauri::command]
fn health() -> Health {
    andia_core::health()
}

/// وضعیت ابزارهای بیلد (JDK، Gradle، SDK و کش) برای Doctor.
#[tauri::command]
fn doctor() -> DoctorReport {
    build::run_doctor()
}

/// فهرست و متن فایل‌های کد تولیدشده برای نمایش در رابط.
#[tauri::command]
fn generate_android(ir_json: String) -> Result<Value, String> {
    let ir = andia_core::parse_and_validate(&ir_json).map_err(|e| e.to_string())?;
    let project = andia_core::codegen::generate_android(&ir).map_err(|e| e.to_string())?;
    let text_files: serde_json::Map<String, Value> = project
        .files
        .iter()
        .filter(|(path, _)| {
            path.ends_with(".kt")
                || path.ends_with(".kts")
                || path.ends_with(".xml")
                || path.ends_with(".toml")
                || path.ends_with(".properties")
                || path.ends_with(".md")
                || path.ends_with(".pro")
        })
        .map(|(path, bytes)| {
            (
                path.clone(),
                Value::String(String::from_utf8_lossy(bytes).to_string()),
            )
        })
        .collect();
    Ok(json!({
        "ok": true,
        "files": project.files.len(),
        "sources": text_files
    }))
}

/// صادر کردن پروژه‌ی کامل اندروید (شامل فونت و تصاویر) در پوشه‌ی انتخابی کاربر.
#[tauri::command]
fn export_android_source(ir_json: String, out_dir: String) -> Result<Value, String> {
    let ir = andia_core::parse_and_validate(&ir_json).map_err(|e| e.to_string())?;
    let project = andia_core::codegen::write_android_project(&ir, std::path::Path::new(&out_dir))
        .map_err(|e| e.to_string())?;
    Ok(json!({
        "ok": true,
        "outDir": out_dir,
        "files": project.files.len()
    }))
}

/// بیلد مدیریت‌شده‌ی APK دیباگ؛ بدون رضایت هیچ دانلودی شروع نمی‌شود.
#[tauri::command]
fn build_android_apk(
    ir_json: String,
    project_dir: String,
    out_dir: String,
    consent: bool,
) -> Result<Value, String> {
    let ir = andia_core::parse_and_validate(&ir_json).map_err(|e| e.to_string())?;
    let opts = BuildOptions {
        project_dir: PathBuf::from(project_dir),
        out_dir: PathBuf::from(out_dir),
        consent,
        allow_network_cache: true,
        gradle_bin: None,
        android_home: None,
        java_home: None,
        cache_dir: None,
        search_path: None,
    };
    let outcome = build::build_debug_apk(&ir, &opts);
    serde_json::to_value(outcome).map_err(|e| e.to_string())
}

/// نگاشت خطای Gradle به پیام ساده‌ی فارسی.
#[tauri::command]
fn explain_gradle_error(raw: String) -> build::BuildFailure {
    build::map_gradle_error(&raw)
}

/// ذخیره‌ی اتمیک پروژه در پوشه‌ی پروژه.
#[tauri::command]
fn save_project_dir(
    ir_json: String,
    dir: String,
) -> Result<andia_core::project::ProjectMeta, String> {
    let ir = andia_core::parse_and_validate(&ir_json).map_err(|e| e.to_string())?;
    andia_core::project::save_project(std::path::Path::new(&dir), &ir).map_err(|e| e.to_string())
}

/// باز کردن پروژه از پوشه.
#[tauri::command]
fn open_project_dir(dir: String) -> Result<String, String> {
    let ir =
        andia_core::project::open_project(std::path::Path::new(&dir)).map_err(|e| e.to_string())?;
    serde_json::to_string(&ir).map_err(|e| e.to_string())
}

/// فهرست پروژه‌های اخیر.
#[tauri::command]
fn list_recent_projects(root: String) -> Vec<andia_core::project::RecentEntry> {
    andia_core::project::list_recent(std::path::Path::new(&root))
}

/// بازیابی بعد از کرش.
#[tauri::command]
fn recover_project_dir(dir: String) -> Result<Option<String>, String> {
    let ir = andia_core::project::recover_project(std::path::Path::new(&dir))
        .map_err(|e| e.to_string())?;
    match ir {
        Some(ir) => Ok(Some(serde_json::to_string(&ir).map_err(|e| e.to_string())?)),
        None => Ok(None),
    }
}

/// ذخیره‌ی چک‌پوینت.
#[tauri::command]
fn save_project_checkpoint(
    dir: String,
    id: String,
    name: String,
    auto: bool,
    ir_json: String,
) -> Result<andia_core::project::ProjectCheckpoint, String> {
    let ir = andia_core::parse_and_validate(&ir_json).map_err(|e| e.to_string())?;
    andia_core::project::save_checkpoint(std::path::Path::new(&dir), &id, &name, auto, &ir)
        .map_err(|e| e.to_string())
}

/// صادر کردن پروژه به بسته‌ی بدون راز.
#[tauri::command]
fn export_project_bundle(ir_json: String) -> Result<String, String> {
    let ir = andia_core::parse_and_validate(&ir_json).map_err(|e| e.to_string())?;
    andia_core::project::export_project_text(&ir).map_err(|e| e.to_string())
}

/// وارد کردن بسته‌ی پروژه با گزارش انسانی.
#[tauri::command]
fn import_project_bundle(text: String) -> Result<Value, String> {
    let (ir, report) =
        andia_core::project::import_project_text(&text).map_err(|e| e.to_string())?;
    Ok(json!({"ir": ir, "report": report}))
}

/// ذخیره‌ی کلید ارائه‌دهنده فقط در کی‌چین سیستم‌عامل؛ راز برنمی‌گردد و لاگ نمی‌شود.
#[tauri::command]
fn save_api_key(account: String, secret: String) -> Result<Value, String> {
    andia_core::keychain::save_secret(&account, &secret)?;
    Ok(json!({ "ok": true, "storage": "os-keychain" }))
}

#[tauri::command]
fn load_api_key(account: String) -> Result<String, String> {
    andia_core::keychain::load_secret(&account)
}

#[tauri::command]
fn delete_api_key(account: String) -> Result<Value, String> {
    andia_core::keychain::delete_secret(&account)?;
    Ok(json!({ "ok": true }))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            health,
            doctor,
            generate_android,
            export_android_source,
            build_android_apk,
            explain_gradle_error,
            save_project_dir,
            open_project_dir,
            list_recent_projects,
            recover_project_dir,
            save_project_checkpoint,
            export_project_bundle,
            import_project_bundle,
            save_api_key,
            load_api_key,
            delete_api_key
        ])
        .run(tauri::generate_context!())
        .expect("راه‌اندازی Andia ناموفق بود");
}
