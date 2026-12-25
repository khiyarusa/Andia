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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            health,
            doctor,
            generate_android,
            export_android_source,
            build_android_apk,
            explain_gradle_error
        ])
        .run(tauri::generate_context!())
        .expect("راه‌اندازی Andia ناموفق بود");
}
