use andia_core::build::{run_doctor_with, DoctorOptions};
use andia_core::codegen::{generate_android, write_android_project};
use andia_core::template::shop_template;
use std::ffi::OsString;

#[test]
fn contract_build_memory_cap_incremental_write_and_tool_cache() {
    let ir = shop_template();
    let project = generate_android(&ir).expect("codegen");
    let props = project
        .file_text("gradle.properties")
        .expect("gradle.properties");
    assert!(props.contains("org.gradle.jvmargs=-Xmx1536m"), "{props}");
    assert!(props.contains("org.gradle.parallel=false"), "{props}");
    let heap_mb = props
        .split("-Xmx")
        .nth(1)
        .and_then(|s| s.split(|c: char| !c.is_ascii_digit() && c != 'm').next())
        .and_then(|s| s.trim_end_matches('m').parse::<u32>().ok())
        .expect("heap cap");
    assert!((256..=1536).contains(&heap_mb), "heap cap {heap_mb}");

    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().join("android");
    write_android_project(&ir, &dir).unwrap();
    let custom = dir.join("app/src/main/java/ir/andia/shop/custom/Hand.kt");
    std::fs::create_dir_all(custom.parent().unwrap()).unwrap();
    std::fs::write(&custom, "// دست‌نویس من\n").unwrap();
    // شبیه‌سازی فایل قدیمی تولیدشده؛ نوشتن بعدی اتمیک بازنویسی می‌کند و دست‌نویس را نگه می‌دارد.
    std::fs::write(dir.join("gradle.properties"), "stale").unwrap();
    write_android_project(&ir, &dir).unwrap();
    assert_eq!(std::fs::read_to_string(&custom).unwrap(), "// دست‌نویس من\n");
    assert!(std::fs::read_to_string(dir.join("gradle.properties"))
        .unwrap()
        .contains("-Xmx1536m"));
    assert!(!dir.join("gradle.properties.andia-tmp").exists());

    let cache_dir = tmp.path().join("cache");
    let opts = DoctorOptions {
        java_home: Some(tmp.path().join("no-java")),
        gradle_bin: Some(tmp.path().join("no-gradle")),
        android_home: Some(tmp.path().join("no-sdk")),
        cache_dir: Some(cache_dir.clone()),
        search_path: Some(OsString::new()),
    };
    let report = run_doctor_with(&opts);
    let cache = report
        .checks
        .iter()
        .find(|c| c.id == "cache")
        .expect("cache check");
    assert_eq!(cache.status, "ok");
    assert_eq!(
        cache.path.as_deref(),
        Some(cache_dir.to_string_lossy().as_ref())
    );
}
