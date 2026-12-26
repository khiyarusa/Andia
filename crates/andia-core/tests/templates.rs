use andia_core::codegen::generate_android;
use andia_core::migrate::parse_and_validate;
use std::fs;

#[test]
fn contract_all_gallery_templates_parse_validate_and_codegen_deterministically() {
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/generated/templates");
    let mut count = 0;
    let mut entries: Vec<_> = fs::read_dir(dir)
        .expect("templates dir")
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("json"))
        .collect();
    entries.sort();
    for path in entries {
        let text = fs::read_to_string(&path).unwrap();
        let ir = parse_and_validate(&text).unwrap_or_else(|e| panic!("{path:?}: {e:?}"));
        let a = generate_android(&ir).unwrap_or_else(|e| panic!("{path:?}: {e:?}"));
        let b = generate_android(&ir).unwrap();
        assert_eq!(a.files, b.files, "non-deterministic codegen for {path:?}");
        assert!(a.files.keys().any(|k| k.ends_with("Screens.kt")));
        let screens = a
            .file_text(&format!(
                "app/src/main/java/{}/generated/Screens.kt",
                ir.app.package_id.replace('.', "/")
            ))
            .unwrap();
        assert!(screens.contains("@Composable"), "{path:?} screens");
        count += 1;
    }
    assert!(count >= 11, "expected 11 templates, got {count}");
}
