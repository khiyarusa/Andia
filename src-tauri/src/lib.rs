use andia_core::Health;

/// پاسخ تایپ‌دار و نسخه‌دار سلامت هسته برای رابط.
#[tauri::command]
fn health() -> Health {
    andia_core::health()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![health])
        .run(tauri::generate_context!())
        .expect("راه‌اندازی Andia ناموفق بود");
}
