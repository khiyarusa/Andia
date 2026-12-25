use andia_core::codegen::{
    generate_android, write_android_project, AGP_VERSION, COMPOSE_BOM_VERSION, GRADLE_VERSION,
    KOTLIN_VERSION,
};
use andia_core::fixtures::minimal_project;
use andia_core::template::shop_template;
use andia_core::ProjectIr;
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
    assert!(app_gradle.contains("compileSdk { version = release(36) }"));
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
