use andia_core::fixtures::minimal_project;
use andia_core::ir::ProjectIr;
use andia_core::project::*;
use proptest::prelude::*;
use std::fs;
use std::path::Path;
use tempfile::tempdir;

fn valid_text(ir: &ProjectIr) -> String {
    serde_json::to_string_pretty(ir).unwrap()
}

#[test]
fn contract_save_open_is_atomic_and_leaves_no_temp() {
    let root = tempdir().unwrap();
    let dir = root.path().join("p1");
    let mut ir = minimal_project();
    let meta = save_project(&dir, &ir).unwrap();
    assert_eq!(meta.pages, ir.pages.len());
    assert!(dir.join(PROJECT_FILE).exists());
    assert!(!dir.join(JOURNAL_FILE).exists());
    let leftovers: Vec<_> = fs::read_dir(&dir)
        .unwrap()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().ends_with(".tmp"))
        .collect();
    assert!(leftovers.is_empty());

    ir.app.name_fa = "نام تازه".into();
    save_project(&dir, &ir).unwrap();
    let opened = open_project(&dir).unwrap();
    assert_eq!(opened.app.name_fa, "نام تازه");

    // پروژه‌ی نامعتبر اصلاً نوشته نمی‌شود و فایل قبلی سالم می‌ماند
    let mut broken = opened.clone();
    broken.app.package_id = "Bad Package".into();
    assert!(matches!(
        save_project(&dir, &broken),
        Err(ProjectError::Invalid(_))
    ));
    assert_eq!(
        open_project(&dir).unwrap().app.package_id,
        opened.app.package_id
    );
}

#[test]
fn contract_recover_after_crash_journal_and_corrupt_file() {
    let root = tempdir().unwrap();
    let dir = root.path().join("p2");
    let ir = minimal_project();
    save_project(&dir, &ir).unwrap();
    // ژورنال جامانده از کرش: فایل اصلی سالم برمی‌گردد و ژورنال پاک می‌شود
    fs::write(dir.join(JOURNAL_FILE), b"{\"schemaVersion\":1}").unwrap();
    let recovered = recover_project(&dir).unwrap().expect("recovered");
    assert_eq!(recovered.app.name_fa, ir.app.name_fa);
    assert!(!dir.join(JOURNAL_FILE).exists());

    // فایل اصلی خراب: باز کردن خطای ساخت‌یافته می‌دهد
    fs::write(dir.join(PROJECT_FILE), b"{not json").unwrap();
    assert!(matches!(open_project(&dir), Err(ProjectError::Corrupt(_))));
    // بازیابی از فایل موقت سالم وقتی اصلی نیست
    let dir2 = root.path().join("p3");
    save_project(&dir2, &ir).unwrap();
    fs::remove_file(dir2.join(PROJECT_FILE)).unwrap();
    fs::copy(
        root.path().join("p2").join("project.json"),
        dir2.join(PROJECT_FILE),
    )
    .ok();
    fs::write(dir2.join(PROJECT_FILE), valid_text(&ir)).unwrap();
    fs::rename(dir2.join(PROJECT_FILE), dir2.join(".project.json.1.tmp")).unwrap();
    fs::write(dir2.join(JOURNAL_FILE), b"{}").unwrap();
    let recovered2 = recover_project(&dir2).unwrap().expect("recovered from tmp");
    assert_eq!(recovered2.app.package_id, ir.app.package_id);
    assert!(dir2.join(PROJECT_FILE).exists());
}

#[test]
fn contract_recent_checkpoints_diff_and_import_export() {
    let root = tempdir().unwrap();
    let dir = root.path().join("p4");
    let mut ir = minimal_project();
    save_project(&dir, &ir).unwrap();
    save_checkpoint(&dir, "cp-1", "قبل از تغییر", false, &ir).unwrap();
    ir.app.name_fa = "برنامه‌ی دوم".into();
    save_project(&dir, &ir).unwrap();
    let cp2 = save_checkpoint(&dir, "cp-2", "بعد از تغییر", true, &ir).unwrap();
    assert!(cp2.auto);
    let list = list_checkpoints(&dir);
    assert_eq!(list.len(), 2);
    let diff = diff_checkpoints(&dir, "cp-1", "cp-2").unwrap();
    assert!(!diff.identical);
    assert!(diff.entries.iter().any(|e| e.path == "app.nameFa"));
    let same = diff_checkpoints(&dir, "cp-1", "cp-1").unwrap();
    assert!(same.identical);
    assert!(diff_checkpoints(&dir, "cp-1", "../evil").is_err());
    assert!(save_checkpoint(&dir, "../evil", "x", false, &ir).is_err());

    let recent = list_recent(root.path());
    assert_eq!(recent.len(), 1);
    assert!(recent[0].dir.ends_with("p4"));

    let exported = export_project_text(&ir).unwrap();
    assert!(!exported.contains("apiKey"));
    let (imported, report) = import_project_text(&exported).unwrap();
    assert_eq!(imported.app.name_fa, "برنامه‌ی دوم");
    assert_eq!(report.pages, ir.pages.len());
    assert_eq!(report.schema_version, 1);

    // بسته‌ی با راز رد می‌شود
    let fake_secret = format!("sk-{}", "abcdefghijklmnopqrstuvwxyz123456");
    let bad = exported.replace("برنامه‌ی دوم", &fake_secret);
    assert!(import_project_text(&bad).is_err());
    // فرمت ناشناخته رد می‌شود
    assert!(import_project_text("{\"format\":\"exe\",\"ir\":{}}").is_err());
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]
    #[test]
    fn property_save_open_roundtrip_preserves_ir(name in "[\\u0600-\\u06FFa-zA-Z0-9 ]{1,24}") {
        let root = tempdir().unwrap();
        let dir = root.path().join("prop");
        let mut ir = minimal_project();
        ir.app.name_fa = name.trim().to_string();
        if ir.app.name_fa.is_empty() { ir.app.name_fa = "برنامه".into(); }
        save_project(&dir, &ir).unwrap();
        let opened = open_project(&dir).unwrap();
        prop_assert_eq!(&opened.app.name_fa, &ir.app.name_fa);
        prop_assert_eq!(opened.fingerprint(), ir.fingerprint());
        let (imported, _) = import_project_text(&export_project_text(&ir).unwrap()).unwrap();
        prop_assert_eq!(imported.fingerprint(), ir.fingerprint());
    }

    #[test]
    fn property_checkpoint_diff_matches_changes(step in 1usize..=5, label in "[a-z]{1,8}") {
        let root = tempdir().unwrap();
        let dir = root.path().join("cp");
        let mut ir = minimal_project();
        save_checkpoint(&dir, "a", "اول", false, &ir).unwrap();
        for i in 0..step {
            ir.app.name_fa = format!("{label}-{i}");
        }
        save_checkpoint(&dir, "b", "دوم", true, &ir).unwrap();
        let diff = diff_checkpoints(&dir, "a", "b").unwrap();
        prop_assert!(!diff.identical);
        prop_assert!(diff.entries.iter().any(|e| e.path == "app.nameFa"));
        let _ = Path::new(&dir);
    }
}
