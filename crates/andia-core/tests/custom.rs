use andia_core::codegen::{generate_android, write_android_project};
use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::ir::{CustomComponent, CustomFile, CustomModel};
use andia_core::validation::validate;
use andia_core::ExecuteOptions;

fn code(name: &str) -> String {
    format!(
        "@Composable\nfun {name}(modifier: Modifier = Modifier) {{\n    Text(\"سلام از کد سفارشی\")\n}}\n"
    )
}

fn file(id: &str, name: &str, capability: &str, permissions: &[&str]) -> CustomFile {
    CustomFile {
        id: id.into(),
        file_name: format!("{name}.kt"),
        code: code(name),
        capability: capability.into(),
        permissions: permissions.iter().map(|s| s.to_string()).collect(),
        description: "کارت خوش‌آمد سفارشی".into(),
    }
}

fn tx(commands: Vec<Command>) -> Transaction {
    Transaction::new("کد سفارشی", Actor::Human, commands)
}

#[test]
fn contract_custom_code_flows_through_bus_diff_undo_and_validation() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    let before = serde_json::to_string(bus.ir()).unwrap();
    let f = file("custom_1", "WelcomeCard", "none", &[]);
    let comp = CustomComponent {
        id: "cc_1".into(),
        name: "کارت خوش‌آمد".into(),
        file_id: "custom_1".into(),
        composable: "WelcomeCard".into(),
        state_key: None,
        table_id: None,
    };
    let res = bus
        .apply_transaction(
            &tx(vec![
                Command::CustomCodeSet { file: f.clone() },
                Command::CustomComponentSet {
                    component: comp.clone(),
                },
            ]),
            ExecuteOptions { confirmed: true },
        )
        .unwrap();
    assert!(!res.diff.is_empty());
    validate(bus.ir()).expect("IR valid with custom");
    assert_eq!(bus.ir().custom.as_ref().unwrap().files.len(), 1);
    assert_eq!(bus.ir().custom.as_ref().unwrap().components.len(), 1);
    bus.undo(Actor::Human).unwrap();
    assert_eq!(serde_json::to_string(bus.ir()).unwrap(), before);

    // حذف فایل، جزء وابسته را هم برمی‌دارد
    bus.apply_transaction(
        &tx(vec![
            Command::CustomCodeSet { file: f.clone() },
            Command::CustomComponentSet { component: comp },
        ]),
        ExecuteOptions { confirmed: true },
    )
    .unwrap();
    bus.apply_transaction(
        &tx(vec![Command::CustomCodeRemove {
            id: "custom_1".into(),
        }]),
        ExecuteOptions { confirmed: true },
    )
    .unwrap();
    assert!(bus.ir().custom.as_ref().unwrap().components.is_empty());
}

#[test]
fn contract_custom_code_validation_blocks_webview_permissions_and_broken_kotlin() {
    let mut ir = minimal_project();
    let mut bad = file("custom_1", "Bad", "none", &[]);
    bad.code = "WebView(context).loadUrl(\"https://example.com\")".into();
    ir.custom = Some(CustomModel {
        files: vec![bad],
        components: vec![],
    });
    let errors = validate(&ir).unwrap_err();
    assert!(errors.iter().any(|e| e.code == "custom.forbidden"));

    let mut ir2 = minimal_project();
    ir2.custom = Some(CustomModel {
        files: vec![file("custom_1", "Cam", "camera", &[])],
        components: vec![],
    });
    let errors2 = validate(&ir2).unwrap_err();
    assert!(errors2.iter().any(|e| e.code == "custom.permissions"));

    let mut ir3 = minimal_project();
    let mut broken = file("custom_1", "Broken", "none", &[]);
    broken.code = "@Composable\nfun Broken() {\n    Text(\"سلام\"\n".into();
    ir3.custom = Some(CustomModel {
        files: vec![broken],
        components: vec![],
    });
    let errors3 = validate(&ir3).unwrap_err();
    assert!(errors3.iter().any(|e| e.code == "custom.syntax"));

    let mut ir4 = minimal_project();
    ir4.custom = Some(CustomModel {
        files: vec![file("custom_1", "Ok", "none", &[])],
        components: vec![CustomComponent {
            id: "cc".into(),
            name: "جزء".into(),
            file_id: "custom_1".into(),
            composable: "MissingFun".into(),
            state_key: Some("nope".into()),
            table_id: Some("nope".into()),
        }],
    });
    let errors4 = validate(&ir4).unwrap_err();
    assert!(errors4
        .iter()
        .any(|e| e.code == "custom.componentComposable"));
    assert!(errors4.iter().any(|e| e.code == "custom.componentState"));
    assert!(errors4.iter().any(|e| e.code == "custom.componentTable"));
}

#[test]
fn contract_custom_codegen_preserves_generated_and_hand_edited_custom_files() {
    let mut ir = minimal_project();
    ir.custom = Some(CustomModel {
        files: vec![file(
            "custom_1",
            "WelcomeCard",
            "camera",
            &["android.permission.CAMERA"],
        )],
        components: vec![],
    });
    let project = generate_android(&ir).expect("codegen");
    let rel = format!(
        "app/src/main/java/{}/custom/WelcomeCard.kt",
        ir.app.package_id.replace('.', "/")
    );
    let text = project.file_text(&rel).expect("custom file generated");
    assert!(text.contains("package "));
    assert!(text.contains("fun WelcomeCard"));
    let manifest = project
        .file_text("app/src/main/AndroidManifest.xml")
        .unwrap();
    assert!(manifest.contains("android.permission.CAMERA"));
    let again = generate_android(&ir).expect("codegen again");
    assert_eq!(project.files, again.files);

    let dir = tempfile::tempdir().unwrap();
    write_android_project(&ir, dir.path()).unwrap();
    let disk = dir.path().join(&rel);
    std::fs::write(&disk, "// دست‌نویس من\n").unwrap();
    write_android_project(&ir, dir.path()).unwrap();
    assert_eq!(std::fs::read_to_string(&disk).unwrap(), "// دست‌نویس من\n");
}

#[test]
fn property_512_custom_files_validate_and_generate_deterministically() {
    let caps = [
        ("none", vec![]),
        ("camera", vec!["android.permission.CAMERA"]),
        ("location", vec!["android.permission.ACCESS_FINE_LOCATION"]),
        ("share", vec![]),
    ];
    for i in 0..512u32 {
        let (cap, perms) = &caps[(i as usize) % caps.len()];
        let name = format!("Custom{i}");
        let mut ir = minimal_project();
        ir.custom = Some(CustomModel {
            files: vec![file(
                &format!("c_{i}"),
                &name,
                cap,
                &perms.iter().copied().collect::<Vec<_>>(),
            )],
            components: vec![],
        });
        validate(&ir).unwrap_or_else(|e| panic!("valid custom {i} rejected: {e:?}"));
        let a = generate_android(&ir).expect("codegen");
        let b = generate_android(&ir).expect("codegen");
        assert_eq!(a.files, b.files);
        if i % 16 == 0 {
            let mut bad = ir.clone();
            bad.custom.as_mut().unwrap().files[0].code =
                "fun Bad() { WebView(x).loadUrl(\"x\") }".into();
            assert!(validate(&bad).is_err());
        }
    }
}
