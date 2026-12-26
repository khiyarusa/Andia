use andia_core::codegen::{
    generate_android, write_android_project, CodegenError, AGP_VERSION, COMPOSE_BOM_VERSION,
    GRADLE_VERSION, KOTLIN_VERSION,
};
use andia_core::fixtures::minimal_project;
use andia_core::ir::{required_permissions, NativeCapability};
use andia_core::template::shop_template;
use andia_core::ProjectIr;
use proptest::prelude::*;
use std::collections::BTreeSet;

fn all_node_ids(ir: &ProjectIr) -> BTreeSet<String> {
    fn walk(node: &andia_core::ir::Node, out: &mut BTreeSet<String>) {
        out.insert(node.id.clone());
        for c in &node.children {
            walk(c, out);
        }
    }
    let mut out = BTreeSet::new();
    for p in &ir.pages {
        walk(&p.root, &mut out);
    }
    out
}

#[test]
fn codegen_is_deterministic_readable_and_complete() {
    let ir = shop_template();
    let a = generate_android(&ir).expect("codegen");
    let b = generate_android(&shop_template()).expect("codegen again");
    assert_eq!(a.paths(), b.paths());
    for path in a.paths() {
        assert_eq!(a.files.get(path), b.files.get(path), "diff at {path}");
    }

    // پروژه‌ی Gradle با نسخه‌های قفل‌شده
    let catalog = a.file_text("gradle/libs.versions.toml").unwrap();
    assert!(catalog.contains(AGP_VERSION));
    assert!(catalog.contains(KOTLIN_VERSION));
    assert!(catalog.contains(COMPOSE_BOM_VERSION));
    assert!(catalog.contains("android-application"));
    assert!(catalog.contains("kotlin-compose"));
    let wrapper = a
        .file_text("gradle/wrapper/gradle-wrapper.properties")
        .unwrap();
    assert!(wrapper.contains(&format!("gradle-{GRADLE_VERSION}-bin.zip")));
    let app_gradle = a.file_text("app/build.gradle.kts").unwrap();
    assert!(app_gradle.contains("namespace = \"ir.andia.shop\""));
    assert!(app_gradle.contains("compileSdk {\n        version = release(37) {\n            minorApiLevel = 2\n        }\n    }"));
    assert!(app_gradle.contains("minSdk { version = release(26) }"));
    assert!(app_gradle.contains("targetSdk { version = release(36) }"));

    // هر صفحه یک Composable و پخش صفحه‌ها در AndiaApp
    let screens = a
        .file_text("app/src/main/java/ir/andia/shop/generated/Screens.kt")
        .unwrap();
    for name in [
        "HomeScreen",
        "ProductsScreen",
        "ProductScreen",
        "CartScreen",
        "OrderScreen",
    ] {
        assert!(
            screens.contains(&format!("fun {name}(state: AppState)")),
            "missing {name}"
        );
    }
    let app = a
        .file_text("app/src/main/java/ir/andia/shop/generated/AndiaApp.kt")
        .unwrap();
    assert!(app.contains("AndiaTheme"));
    assert!(app.contains("AndiaApp"));
    assert!(!screens.contains("9223372036854775807"));
    assert!(screens.contains("Int.MAX_VALUE"));

    // همه‌ی گره‌های IR در کد خروجی معادل دارند (testTag)
    let all_kotlin: String = a
        .files
        .iter()
        .filter(|(p, _)| p.ends_with(".kt"))
        .map(|(_, b)| String::from_utf8_lossy(b).to_string())
        .collect::<Vec<_>>()
        .join("\n");
    for id in all_node_ids(&ir) {
        assert!(
            all_kotlin.contains(&format!("\"{id}\"")),
            "node {id} not mapped in generated Kotlin"
        );
    }

    // هر کلید متن استفاده‌شده در strings.xml هست
    let strings = a.file_text("app/src/main/res/values/strings.xml").unwrap();
    assert!(strings.contains("name=\"app_title\""));
    assert!(strings.contains("فروشگاه نمونه"));
    assert!(strings.contains("name=\"order_success\""));
    // دارایی‌ها و فونت‌ها
    assert!(a
        .files
        .contains_key("app/src/main/res/font/vazirmatn_regular.ttf"));
    assert!(a
        .files
        .contains_key("app/src/main/res/font/vazirmatn_bold.ttf"));
    for asset in &ir.assets {
        assert!(a
            .files
            .contains_key(&format!("app/src/main/res/drawable-nodpi/{}.png", asset.id)));
    }
    // مانیفست: مجوز اضافه ندارد چون قابلیت share مجوز لازم ندارد
    let manifest = a.file_text("app/src/main/AndroidManifest.xml").unwrap();
    assert!(!manifest.contains("uses-permission"));
    assert!(manifest.contains(".generated.MainActivity"));
    // هیچ ران‌تایم مفسری یا WebView در خروجی نیست
    assert!(!all_kotlin.contains("WebView"));
    assert!(!all_kotlin.contains("ir.json"));
    assert!(!all_kotlin.to_lowercase().contains("interpreter"));
    // راز در خروجی نیست
    assert!(!all_kotlin.contains("BEGIN PRIVATE KEY"));
}

#[test]
fn codegen_permissions_follow_capabilities_exactly() {
    let mut ir = shop_template();
    ir.native
        .capabilities
        .push(andia_core::ir::NativeCapability {
            id: "cap_camera".into(),
            kind: "camera".into(),
            enabled: true,
            permissions: vec!["android.permission.CAMERA".into()],
            reason: "برای عکس گرفتن از کالا".into(),
        });
    let project = generate_android(&ir).unwrap();
    let manifest = project
        .file_text("app/src/main/AndroidManifest.xml")
        .unwrap();
    assert!(manifest.contains("<uses-permission android:name=\"android.permission.CAMERA\" />"));
    assert_eq!(manifest.matches("uses-permission").count(), 1);
}

#[test]
fn codegen_rejects_invalid_ir_and_generates_for_small_apps() {
    let mut broken = minimal_project();
    broken.app.package_id = "Bad-Package".into();
    let err = generate_android(&broken).unwrap_err();
    assert!(matches!(
        err,
        andia_core::codegen::CodegenError::InvalidIr(_)
    ));

    let minimal = generate_android(&minimal_project()).unwrap();
    assert!(minimal
        .file_text("app/src/main/java/ir/andia/sample/generated/Screens.kt")
        .is_some());
    assert!(minimal
        .file_text("app/src/main/java/ir/andia/sample/generated/AndiaApp.kt")
        .is_some());
}

#[test]
fn write_project_is_atomic_and_preserves_custom_code() {
    let dir = tempfile::tempdir().unwrap();
    let ir = shop_template();
    write_android_project(&ir, dir.path()).unwrap();
    let custom = dir
        .path()
        .join("app/src/main/java/ir/andia/shop/custom/CustomCode.kt");
    assert!(custom.exists());
    std::fs::write(&custom, "// کد دست‌نویس من\n").unwrap();
    let mut changed = shop_template();
    changed.app.name_fa = "فروشگاه تازه".into();
    write_android_project(&changed, dir.path()).unwrap();
    assert_eq!(
        std::fs::read_to_string(&custom).unwrap(),
        "// کد دست‌نویس من\n"
    );
    let strings =
        std::fs::read_to_string(dir.path().join("app/src/main/res/values/strings.xml")).unwrap();
    assert!(strings.contains("فروشگاه تازه"));
    assert!(dir.path().join("README.md").exists());
    assert!(!dir
        .path()
        .join("app/src/main/java/ir/andia/shop/generated/AppState.kt.andia-tmp")
        .exists());
}

fn all_kotlin_text(project: &andia_core::codegen::GeneratedProject) -> String {
    project
        .files
        .iter()
        .filter(|(p, _)| p.ends_with(".kt") || p.ends_with(".kts"))
        .map(|(_, b)| String::from_utf8_lossy(b).to_string())
        .collect::<Vec<_>>()
        .join("\n")
}

fn assert_strings_xml_well_formed(xml: &str) {
    assert!(xml.starts_with("<?xml version=\"1.0\" encoding=\"utf-8\"?>"));
    let mut names = BTreeSet::new();
    let mut count = 0usize;
    for line in xml.lines() {
        let trimmed = line.trim();
        let Some(rest) = trimmed.strip_prefix("<string ") else {
            continue;
        };
        count += 1;
        let name_start = rest.find("name=\"").expect("string name") + 6;
        let name_end = rest[name_start..].find('"').expect("string name end") + name_start;
        let name = &rest[name_start..name_end];
        assert!(
            !name.is_empty()
                && name
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_'),
            "bad resource name: {name}"
        );
        assert!(names.insert(name), "duplicate resource: {name}");
        let open_end = rest.find('>').expect("string open end");
        assert!(
            rest.ends_with("</string>"),
            "string line must close: {line}"
        );
        let value = &rest[open_end + 1..rest.len() - "</string>".len()];
        assert!(
            !value.contains('<') && !value.contains('>'),
            "raw angle bracket in value: {value}"
        );
        for ch in value.chars() {
            assert!(
                !ch.is_control() && ch != '\u{2028}' && ch != '\u{2029}',
                "raw control char in value: {value:?}"
            );
        }
        let mut chars = value.chars().peekable();
        while let Some(ch) = chars.next() {
            if ch == '&' {
                let rest: String = chars.clone().take(5).collect();
                assert!(
                    rest.starts_with("amp;")
                        || rest.starts_with("lt;")
                        || rest.starts_with("gt;")
                        || rest.starts_with("quot;")
                        || rest.starts_with("apos;"),
                    "unescaped ampersand in value: {value}"
                );
            }
        }
    }
    assert!(count >= 2, "strings.xml should contain app_name and texts");
}

fn assert_valid_generated(ir: &ProjectIr, project: &andia_core::codegen::GeneratedProject) {
    let all_kotlin = all_kotlin_text(project);
    let strings = project
        .file_text("app/src/main/res/values/strings.xml")
        .expect("strings.xml");
    assert_strings_xml_well_formed(&strings);

    // Each node id has an equivalent testTag in Kotlin.
    for id in all_node_ids(ir) {
        assert!(
            all_kotlin.contains(&format!("\"{id}\"")),
            "node {id} missing from generated Kotlin"
        );
    }

    // Every R.string / R.drawable / R.font reference exists in generated resources.
    let mut refs = all_kotlin.as_str();
    while let Some(pos) = refs.find("R.string.") {
        refs = &refs[pos + "R.string.".len()..];
        let name: String = refs
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
            .collect();
        if !name.is_empty() {
            assert!(
                strings.contains(&format!("name=\"{name}\"")),
                "missing R.string.{name}"
            );
        }
    }
    let mut refs = all_kotlin.as_str();
    while let Some(pos) = refs.find("R.drawable.") {
        refs = &refs[pos + "R.drawable.".len()..];
        let name: String = refs
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
            .collect();
        if !name.is_empty() {
            let xml_path = format!("app/src/main/res/drawable/{name}.xml");
            let png_path = format!("app/src/main/res/drawable-nodpi/{name}.png");
            assert!(
                project.files.contains_key(&xml_path) || project.files.contains_key(&png_path),
                "missing drawable {name}"
            );
        }
    }
    let mut refs = all_kotlin.as_str();
    while let Some(pos) = refs.find("R.font.") {
        refs = &refs[pos + "R.font.".len()..];
        let name: String = refs
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '_')
            .collect();
        if !name.is_empty() {
            assert!(
                project
                    .files
                    .contains_key(&format!("app/src/main/res/font/{name}.ttf")),
                "missing font {name}"
            );
        }
    }

    // Package path and generated namespaces match the app package.
    let pkg = &ir.app.package_id;
    let pkg_path = pkg.replace('.', "/");
    for file in [
        "Theme.kt",
        "Icons.kt",
        "Data.kt",
        "AppState.kt",
        "Components.kt",
        "Screens.kt",
        "AndiaApp.kt",
        "MainActivity.kt",
    ] {
        let path = format!("app/src/main/java/{pkg_path}/generated/{file}");
        let text = project
            .file_text(&path)
            .unwrap_or_else(|| panic!("missing {path}"));
        assert!(
            text.contains(&format!("package {pkg}.generated")),
            "{file} has wrong package"
        );
    }
    let custom = project
        .file_text(&format!(
            "app/src/main/java/{pkg_path}/custom/CustomCode.kt"
        ))
        .expect("custom code");
    assert!(custom.contains(&format!("package {pkg}.custom")));

    // Permissions exactly follow enabled capabilities; disabled ones contribute none.
    let mut expected = BTreeSet::new();
    for cap in &ir.native.capabilities {
        if cap.enabled {
            for p in &cap.permissions {
                expected.insert(p.as_str());
            }
        }
    }
    let manifest = project
        .file_text("app/src/main/AndroidManifest.xml")
        .expect("manifest");
    assert_eq!(
        manifest.matches("<uses-permission ").count(),
        expected.len()
    );
    for p in expected {
        assert!(
            manifest.contains(&format!("android:name=\"{p}\"")),
            "missing permission {p}"
        );
    }

    // No interpreter runtime, WebView, raw IR or secret markers in Kotlin output.
    let lower = all_kotlin.to_lowercase();
    assert!(!all_kotlin.contains("WebView"));
    assert!(!all_kotlin.contains("ir.json"));
    assert!(!lower.contains("interpreter"));
    assert!(!all_kotlin.contains(&["-----BEGIN ", "PRIVATE KEY-----"].concat()));

    // Database codegen must emit real db.execSQL(...) calls, never bare string literals.
    let pkg_path = ir.app.package_id.replace('.', "/");
    let db_file = project
        .file_text(&format!(
            "app/src/main/java/{pkg_path}/generated/AndiaDatabase.kt"
        ))
        .expect("AndiaDatabase.kt");
    assert_database_kotlin_statements(
        &db_file,
        !ir.data.tables.is_empty(),
        ir.data
            .tables
            .iter()
            .flat_map(|t| t.columns.iter())
            .any(|c| matches!(c.data_type.as_str(), "relation" | "money" | "date")),
    );

    assert!(!all_kotlin.contains("BEGIN OPENSSH"));
    for (path, bytes) in &project.files {
        if path.ends_with(".kt") || path.ends_with(".kts") || path.ends_with(".xml") {
            let text = String::from_utf8_lossy(bytes);
            for c in text.chars() {
                if !matches!(c, '\n' | '\r' | '\t') {
                    assert!(
                        !c.is_control() && c != '\u{2028}' && c != '\u{2029}',
                        "raw control char in {path}"
                    );
                }
            }
        }
    }
}

fn assert_database_kotlin_statements(source: &str, has_tables: bool, has_index: bool) {
    for (idx, raw) in source.lines().enumerate() {
        let line = raw.trim();
        if line.starts_with("//") || line.is_empty() {
            continue;
        }
        assert!(
            !(line.starts_with('"') && line.ends_with("\".")),
            "line {} is a bare Kotlin string selector: {line}",
            idx + 1
        );
        for marker in [
            "CREATE TABLE IF NOT EXISTS",
            "CREATE INDEX IF NOT EXISTS",
            "INSERT OR REPLACE INTO",
        ] {
            if line.contains(marker) {
                assert!(
                    line.starts_with("db.execSQL(\"") && line.ends_with("\")"),
                    "line {} SQL marker `{marker}` is not wrapped in db.execSQL(...): {line}",
                    idx + 1
                );
                // Escaped quotes must be balanced inside the Kotlin string literal.
                let inner = &line["db.execSQL(\"".len()..line.len() - 2];
                let mut escaped = false;
                let mut quotes = 0usize;
                for ch in inner.chars() {
                    if escaped {
                        escaped = false;
                    } else if ch == '\\' {
                        escaped = true;
                    } else if ch == '"' {
                        quotes += 1;
                    }
                }
                assert!(
                    quotes == 0,
                    "line {} has an unescaped quote inside Kotlin string literal: {line}",
                    idx + 1
                );
            }
        }
    }
    if has_tables {
        assert!(source.contains("db.execSQL(\"CREATE TABLE IF NOT EXISTS"));
        assert!(source.contains("db.execSQL(\"INSERT OR REPLACE INTO"));
    }
    if has_index {
        assert!(source.contains("db.execSQL(\"CREATE INDEX IF NOT EXISTS"));
    }
}

fn text_fragment() -> impl Strategy<Value = String> {
    prop_oneof![
        Just("سلام".to_string()),
        Just("فروشگاه".to_string()),
        Just("&".to_string()),
        Just("<".to_string()),
        Just(">".to_string()),
        Just("\"".to_string()),
        Just("'".to_string()),
        Just("\\".to_string()),
        Just("$x".to_string()),
        Just("%s".to_string()),
        Just("@".to_string()),
        Just("?".to_string()),
        Just("\n".to_string()),
        Just("\t".to_string()),
        Just(" ".to_string()),
        Just("۱۲۳٬۴۵۶".to_string()),
        Just("😀".to_string()),
        Just("\u{0001}".to_string()),
        "[A-Za-z0-9_]{1,10}".prop_map(String::from),
    ]
}

fn text_strategy() -> impl Strategy<Value = String> {
    prop::collection::vec(text_fragment(), 1..=6)
        .prop_map(|parts| parts.concat())
        .prop_filter("non-empty bounded text", |s| {
            !s.trim().is_empty() && s.len() <= 120
        })
}

fn hostile_text_strategy() -> impl Strategy<Value = String> {
    prop::collection::vec(
        prop_oneof![
            Just("متن".to_string()),
            Just("\"".to_string()),
            Just("'".to_string()),
            Just("\\".to_string()),
            Just("$".to_string()),
            Just("&".to_string()),
            Just("<".to_string()),
            Just(">".to_string()),
            Just("\n".to_string()),
            Just("\r".to_string()),
            Just("\t".to_string()),
            Just("\u{0001}".to_string()),
            Just("\u{2028}".to_string()),
            Just("@".to_string()),
            Just("?".to_string()),
            Just("%".to_string()),
            "[A-Za-z0-9#{}()]{1,8}".prop_map(String::from),
        ],
        1..=8,
    )
    .prop_map(|parts| parts.concat())
    .prop_filter("non-empty hostile text", |s| !s.trim().is_empty())
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(1024))]
    #[test]
    fn prop_shop_ir_variations_generate_deterministic_complete_projects(
        mode in prop_oneof![Just("light"), Just("dark"), Just("system")],
        texts in prop::collection::vec(text_strategy(), 1..=8),
        package_tail in "[a-z][a-z0-9]{1,7}",
        version_name in "1\\.[0-9]{1,2}\\.[0-9]{1,2}(-[a-z0-9]{1,6})?",
        spacing_values in prop::collection::vec(0u32..=32, 6),
        radius_values in prop::collection::vec(0u32..=48, 6),
        font_values in prop::collection::vec(8u32..=40, 6),
        hexes in prop::collection::vec("[0-9a-fA-F]{6}", 8),
        capability_bits in 0u8..32,
        product_price in 0u64..1_000_000_000,
    ) {
        let mut ir = shop_template();
        ir.app.package_id = format!("ir.andia.{package_tail}");
        ir.app.name_fa = texts[0].clone();
        ir.app.name_en = texts[1 % texts.len()].clone();
        ir.app.version_name = version_name;
        ir.theme.mode = mode.to_string();
        for (i, token) in ["none", "xs", "sm", "md", "lg", "xl"].iter().enumerate() {
            ir.theme.spacing.insert((*token).into(), spacing_values[i]);
        }
        for (i, token) in ["none", "sm", "md", "lg", "xl", "full"].iter().enumerate() {
            ir.theme.radius.insert((*token).into(), radius_values[i]);
        }
        for (i, token) in ["xs", "sm", "md", "lg", "xl", "xxl"].iter().enumerate() {
            ir.theme.font_sizes.insert((*token).into(), font_values[i]);
        }
        let safe_colors = [
            "surfaceVariant",
            "primarySoft",
            "outline",
            "accent",
            "danger",
            "dangerSoft",
            "success",
            "successSoft",
        ];
        for (i, token) in safe_colors.iter().enumerate() {
            let hex = format!("#{}", hexes[i % hexes.len()]);
            ir.theme.colors.light.insert((*token).into(), hex.clone());
            ir.theme.colors.dark.insert((*token).into(), hex);
        }
        for locale in ir.i18n.locales.clone() {
            if let Some(map) = ir.i18n.strings.get_mut(&locale.code) {
                for (i, key) in map.keys().cloned().collect::<Vec<_>>().iter().enumerate() {
                    map.insert(key.clone(), texts[(i + 2) % texts.len()].clone());
                }
            }
        }
        if let Some(table) = ir.data.tables.iter_mut().find(|t| t.id == "t_products") {
            for (i, row) in table.rows.iter_mut().enumerate() {
                row.insert(
                    "name".into(),
                    serde_json::Value::String(format!("{}-{i}", texts[i % texts.len()])),
                );
                row.insert(
                    "description".into(),
                    serde_json::Value::String(texts[(i + 1) % texts.len()].clone()),
                );
                row.insert(
                    "image".into(),
                    serde_json::Value::String(format!("img_{i}.png")),
                );
                row.insert(
                    "price".into(),
                    serde_json::Value::Number(product_price.into()),
                );
            }
        }
        let kinds = ["camera", "gallery", "location", "notifications"];
        ir.native.capabilities.clear();
        for (i, kind) in kinds.iter().enumerate() {
            if capability_bits & (1 << i) != 0 {
                ir.native.capabilities.push(NativeCapability {
                    id: format!("cap_{kind}"),
                    kind: (*kind).into(),
                    enabled: true,
                    permissions: required_permissions(kind)
                        .unwrap()
                        .iter()
                        .map(|p| (*p).into())
                        .collect(),
                    reason: texts[i % texts.len()].clone(),
                });
            }
        }
        if capability_bits & 16 != 0 {
            ir.native.capabilities.push(NativeCapability {
                id: "cap_share".into(),
                kind: "share".into(),
                enabled: true,
                permissions: Vec::new(),
                reason: texts[0].clone(),
            });
        }

        let a = generate_android(&ir).expect("valid variant should generate");
        let b = generate_android(&ir.clone()).expect("second generation");
        prop_assert_eq!(a.paths(), b.paths());
        for path in a.paths() {
            prop_assert_eq!(a.files.get(path), b.files.get(path));
        }
        assert_valid_generated(&ir, &a);

        let app_gradle = a.file_text("app/build.gradle.kts").unwrap();
        let expected_version = format!("versionName = \"{}\"", ir.app.version_name);
        prop_assert!(app_gradle.contains(&expected_version));
        let expected_package = format!("namespace = \"{}\"", ir.app.package_id);
        prop_assert!(app_gradle.contains(&expected_package));
        let settings = a.file_text("settings.gradle.kts").unwrap();
        for line in settings.lines() {
            prop_assert!(line.len() < 500);
        }
        let theme = a
            .file_text(&format!(
                "app/src/main/java/{}/generated/Theme.kt",
                ir.app.package_id.replace('.', "/")
            ))
            .unwrap();
        prop_assert!(theme.contains("themeMode"));
        for hex in &hexes {
            let expected_color = format!("Color(0xFF{})", hex.to_uppercase());
            prop_assert!(theme.contains(&expected_color));
        }
        let screens = a
            .file_text(&format!(
                "app/src/main/java/{}/generated/Screens.kt",
                ir.app.package_id.replace('.', "/")
            ))
            .unwrap();
        let expected_spacing = format!("{}.dp", ir.theme.spacing["lg"]);
        prop_assert!(screens.contains(&expected_spacing));
        let expected_font = format!("{}.sp", ir.theme.font_sizes["xl"]);
        prop_assert!(screens.contains(&expected_font));
        let app = a
            .file_text(&format!(
                "app/src/main/java/{}/generated/AndiaApp.kt",
                ir.app.package_id.replace('.', "/")
            ))
            .unwrap();
        let expected_theme = format!("themeMode = \"{}\"", ir.theme.mode);
        prop_assert!(app.contains(&expected_theme));
    }

    #[test]
    fn prop_hostile_text_never_breaks_xml_or_kotlin_sources(
        hostile in hostile_text_strategy(),
        second in hostile_text_strategy(),
        version in prop::collection::vec(
            prop_oneof![Just("1"), Just("."), Just("\""), Just("\\"), Just("$"), Just("\u{0001}")],
            1..=12,
        )
    ) {
        let mut ir = shop_template();
        ir.app.name_fa = format!("فروشگاه {hostile}");
        ir.app.name_en = format!("Shop {hostile}");
        ir.app.version_name = version.concat();
        if let Some(map) = ir.i18n.strings.get_mut("fa") {
            map.insert("home.title".into(), second.clone());
            map.insert("app.title".into(), format!("@{}", second));
            map.insert("home.promo".into(), format!("?{}", second));
        }
        if let Some(table) = ir.data.tables.iter_mut().find(|t| t.id == "t_products") {
            if let Some(row) = table.rows.first_mut() {
                row.insert("name".into(), serde_json::Value::String(hostile.clone()));
                row.insert("description".into(), serde_json::Value::String(second.clone()));
            }
        }
        let project = generate_android(&ir).expect("hostile but valid text should generate");
        assert_valid_generated(&ir, &project);
        let strings = project
            .file_text("app/src/main/res/values/strings.xml")
            .unwrap();
        if hostile.contains('\u{0001}') || second.contains('\u{0001}') {
            prop_assert!(strings.contains("\\u0001"));
        }
        let data = project
            .file_text("app/src/main/java/ir/andia/shop/generated/Data.kt")
            .unwrap();
        if hostile.contains('"') || second.contains('"') {
            prop_assert!(data.contains("\\\""), "quotes must be escaped in Kotlin");
        }
        let second_generation = generate_android(&ir.clone()).unwrap();
        for path in project.paths() {
            prop_assert_eq!(
                project.files.get(path),
                second_generation.files.get(path)
            );
        }
    }

    #[test]
    fn prop_invalid_variants_are_rejected_before_writing(
        kind in 0u8..12,
        junk in "[A-Za-z0-9_-]{1,12}",
    ) {
        let mut ir = shop_template();
        match kind {
            0 => ir.schema_version = 2,
            1 => ir.app.name_fa = "   ".into(),
            2 => ir.app.name_en = "   ".into(),
            3 => ir.app.package_id = format!("bad-{junk}"),
            4 => ir.app.version_name = format!("bad name {junk}"),
            5 => ir.app.version_code = 0,
            6 => ir.app.start_page_id = format!("page_missing_{junk}"),
            7 => ir.pages.clear(),
            8 => ir.theme.mode = "neon".into(),
            9 => {
                ir.theme.colors.light.remove("primary");
            }
            10 => {
                if let Some(map) = ir.i18n.strings.get_mut("fa") {
                    map.insert("app.title".into(), "   ".into());
                }
            }
            _ => {
                ir.native.capabilities.push(NativeCapability {
                    id: "cap_unknown".into(),
                    kind: format!("teleport-{junk}"),
                    enabled: true,
                    permissions: Vec::new(),
                    reason: "دلیل".into(),
                });
            }
        }
        let result = generate_android(&ir);
        prop_assert!(
            matches!(result, Err(CodegenError::InvalidIr(_))),
            "invalid mutation {kind} was not rejected: {:?}",
            result.map(|p| p.paths().len())
        );
    }
}

#[test]
fn codegen_rejects_unknown_asset_paths_with_clear_error() {
    let mut ir = shop_template();
    ir.assets[0].path = "products/unknown-image.png".into();
    let err = generate_android(&ir).unwrap_err();
    assert!(matches!(err, CodegenError::UnsupportedAsset(ref name) if name == "unknown-image.png"));
}

#[test]
fn codegen_escape_contract_handles_special_characters_and_attributes() {
    let mut ir = shop_template();
    ir.app.name_fa = "فروشگاه & <تست> \"نقل\" 'تکی' \\ $x %s @ضروری ?سؤال".into();
    ir.app.name_en = "Shop \"Quoted\" \\ $x".into();
    ir.app.version_name = "1.2.3-\"rc\"$x\\y".into();
    if let Some(map) = ir.i18n.strings.get_mut("fa") {
        map.insert("home.promo".into(), "@ویژه % تخفیف ۱۰٪".into());
    }
    if let Some(table) = ir.data.tables.iter_mut().find(|t| t.id == "t_products") {
        if let Some(row) = table.rows.first_mut() {
            row.insert(
                "name".into(),
                serde_json::Value::String("کالای \"ویژه\" \\ $x".into()),
            );
        }
    }
    let project = generate_android(&ir).expect("special chars are valid text");
    let strings = project
        .file_text("app/src/main/res/values/strings.xml")
        .unwrap();
    assert!(strings.contains("&amp;"));
    assert!(strings.contains("&lt;"));
    assert!(strings.contains("&gt;"));
    assert!(strings.contains("\\\""));
    assert!(strings.contains("\\'"));
    assert!(strings.contains("\\\\"));
    assert!(strings.contains("formatted=\"false\""));
    assert!(strings.contains("\\@"));
    let data = project
        .file_text("app/src/main/java/ir/andia/shop/generated/Data.kt")
        .unwrap();
    assert!(data.contains("\\\""));
    assert!(data.contains("\\\\"));
    assert!(data.contains("\\$x"));
    let gradle = project.file_text("app/build.gradle.kts").unwrap();
    assert!(gradle.contains("versionName = \"1.2.3-\\\"rc\\\"\\$x\\\\y\""));
    let app = project
        .file_text("app/src/main/java/ir/andia/shop/generated/AndiaApp.kt")
        .unwrap();
    assert!(app.contains("themeMode = \"system\""));
    assert_valid_generated(&ir, &project);
}

#[test]
fn write_project_preserves_any_custom_files_and_is_repeatable() {
    let dir = tempfile::tempdir().unwrap();
    let ir = shop_template();
    write_android_project(&ir, dir.path()).unwrap();
    let custom_dir = dir.path().join("app/src/main/java/ir/andia/shop/custom");
    let extra = custom_dir.join("MyFeature.kt");
    std::fs::write(&extra, "// کد دست‌نویس اضافه\n").unwrap();
    let custom_code = custom_dir.join("CustomCode.kt");
    std::fs::write(&custom_code, "// نسخه‌ی من\n").unwrap();
    let before = std::fs::read_to_string(dir.path().join("README.md")).unwrap();
    write_android_project(&shop_template(), dir.path()).unwrap();
    assert_eq!(
        std::fs::read_to_string(&extra).unwrap(),
        "// کد دست‌نویس اضافه\n"
    );
    assert_eq!(
        std::fs::read_to_string(&custom_code).unwrap(),
        "// نسخه‌ی من\n"
    );
    assert_eq!(
        std::fs::read_to_string(dir.path().join("README.md")).unwrap(),
        before
    );
    assert!(!dir
        .path()
        .join("app/src/main/java/ir/andia/shop/generated/Screens.kt.andia-tmp")
        .exists());
}

#[test]
fn contract_database_codegen_wraps_every_statement_in_execsql() {
    let ir = shop_template();
    let project = generate_android(&ir).expect("shop codegen");
    let db = project
        .file_text("app/src/main/java/ir/andia/shop/generated/AndiaDatabase.kt")
        .expect("AndiaDatabase.kt");
    assert_database_kotlin_statements(&db, true, true);
    assert!(db.contains("db.execSQL(\"CREATE TABLE IF NOT EXISTS products"));
    assert!(db.contains("db.execSQL(\"INSERT OR REPLACE INTO products"));
    assert!(db.contains("db.execSQL(\"CREATE INDEX IF NOT EXISTS idx_products_price"));
    assert!(db.contains("        const val PRODUCTS = \"products\""));
    // رگرسیون: هیچ خط دستور Kotlin به شکل «"..." .» بدون فراخوانی execSQL نباشد
    for line in db.lines() {
        let t = line.trim();
        assert!(
            !(t.starts_with('"') && t.ends_with("\".")),
            "invalid bare string selector line: {t}"
        );
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]
    #[test]
    fn property_database_kotlin_stays_valid_for_hostile_data(
        col_name in "[a-z0-9_]{1,8}",
        table_suffix in "[a-z0-9_]{1,6}",
        value in text_strategy(),
        version in 1u32..20,
        hostile_name in prop::collection::vec(text_fragment(), 1..=4).prop_map(|v| v.concat()),
    ) {
        let mut ir = shop_template();
        if let Some(table) = ir.data.tables.iter_mut().find(|t| t.id == "t_products") {
            let extra_col = format!("prop_{col_name}_{table_suffix}");
            table.columns.push(andia_core::ir::DataColumn {
                id: "c_note_prop".into(),
                name: extra_col.clone(),
                data_type: "text".into(),
                display_name: "یادداشت".into(),
                relation_table_id: None,
            });
            if !hostile_name.trim().is_empty() {
                table.display_name = hostile_name.clone();
            }
            for row in table.rows.iter_mut() {
                row.insert(extra_col.clone(), serde_json::Value::String(value.clone()));
            }
            table.migration.version = version;
            table.migration.steps.push(format!("گام «{value}»"));
        }
        let project = generate_android(&ir).expect("hostile data should still generate");
        let db = project
            .file_text("app/src/main/java/ir/andia/shop/generated/AndiaDatabase.kt")
            .expect("AndiaDatabase.kt");
        assert_database_kotlin_statements(&db, true, true);
        for line in db.lines() {
            let t = line.trim();
            prop_assert!(
                !(t.starts_with('"') && t.ends_with("\".")),
                "bare string selector generated: {}",
                t
            );
            if t.contains("CREATE TABLE IF NOT EXISTS")
                || t.contains("CREATE INDEX IF NOT EXISTS")
                || t.contains("INSERT OR REPLACE INTO")
            {
                prop_assert!(t.starts_with("db.execSQL(\""), "unwrapped SQL: {}", t);
                prop_assert!(t.ends_with("\")"), "unterminated SQL call: {}", t);
            }
        }
    }
}
