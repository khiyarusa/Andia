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

#[test]
fn contract_components_only_reference_generated_app_state_fields() {
    let shop = andia_core::template::shop_template();
    let shop_project = generate_android(&shop).expect("shop codegen");
    let shop_pkg = shop.app.package_id.replace('.', "/");
    let shop_components = shop_project
        .file_text(&format!(
            "app/src/main/java/{shop_pkg}/generated/Components.kt"
        ))
        .unwrap();
    let shop_state = shop_project
        .file_text(&format!(
            "app/src/main/java/{shop_pkg}/generated/AppState.kt"
        ))
        .unwrap();
    assert!(shop_components.contains("fun CartSection("));
    assert!(shop_state.contains("val cartItems"));

    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/generated/templates");
    let mut entries: Vec<_> = fs::read_dir(dir)
        .expect("templates dir")
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("json"))
        .collect();
    entries.sort();
    for path in entries {
        let text = fs::read_to_string(&path).unwrap();
        let ir = parse_and_validate(&text).unwrap_or_else(|e| panic!("{path:?}: {e:?}"));
        let project = generate_android(&ir).unwrap_or_else(|e| panic!("{path:?}: {e:?}"));
        let pkg = ir.app.package_id.replace('.', "/");
        let components = project
            .file_text(&format!("app/src/main/java/{pkg}/generated/Components.kt"))
            .unwrap();
        let state = project
            .file_text(&format!("app/src/main/java/{pkg}/generated/AppState.kt"))
            .unwrap();
        if components.contains("state.cartItems") || components.contains("state.cartTotal") {
            assert!(
                state.contains("val cartItems") && state.contains("val cartTotal"),
                "{path:?}: components reference cart state missing from AppState"
            );
        }
        if !state.contains("val cartItems") {
            assert!(
                !components.contains("fun CartSection("),
                "{path:?}: CartSection generated without cartItems state"
            );
        }
        // شماره‌ی stateهای عددی باید Double باشد تا NumberField/Slider اعتبار نوع داشته باشند.
        for st in ir
            .logic
            .app_state
            .iter()
            .chain(ir.pages.iter().flat_map(|p| p.state.iter()))
        {
            if st.kind == "number" {
                let ident = st.name.clone();
                assert!(
                    state.contains(&format!("var {ident} by mutableStateOf(")),
                    "{path:?}: numeric state {ident} missing"
                );
                let line = state
                    .lines()
                    .find(|l| l.contains(&format!("var {ident} by mutableStateOf(")))
                    .unwrap_or("");
                assert!(
                    line.contains(".0)") || line.contains('.'),
                    "{path:?}: numeric state {ident} is not Double: {line}"
                );
            }
        }
        for page in &ir.pages {
            for st in &page.state {
                assert!(
                    state.contains(&format!("var {} by mutableStateOf(", st.name)),
                    "{path:?}: page state {} of {} is not declared in AppState",
                    st.name,
                    page.id
                );
            }
        }
        for file in project.files.values() {
            let text = String::from_utf8_lossy(file);
            assert!(
                !text.contains("\"_bar)"),
                "{path:?}: broken testTag string concatenation in generated Kotlin"
            );
        }
        let icons = project
            .file_text(&format!("app/src/main/java/{pkg}/generated/Icons.kt"))
            .unwrap();
        let screens = project
            .file_text(&format!("app/src/main/java/{pkg}/generated/Screens.kt"))
            .unwrap();
        if screens.contains(".fillMaxHeight(") {
            assert!(
                screens.contains("import androidx.compose.foundation.layout.fillMaxHeight"),
                "{path:?}: fillMaxHeight used without import"
            );
        }
        for file in project.files.values() {
            let text = String::from_utf8_lossy(file);
            let mut rest = text.as_ref();
            while let Some(idx) = rest.find("AndiaIcons.") {
                rest = &rest[idx + "AndiaIcons.".len()..];
                let name: String = rest
                    .chars()
                    .take_while(|c| c.is_ascii_alphanumeric())
                    .collect();
                assert!(
                    icons.contains(&format!("val {name}: ImageVector")),
                    "{path:?}: AndiaIcons.{name} is referenced but not defined"
                );
            }
        }
    }
}
