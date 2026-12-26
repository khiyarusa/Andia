use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::ir::{required_permissions, NativeCapability};
use andia_core::validation::validate;

fn cap(id: &str, kind: &str, enabled: bool) -> NativeCapability {
    NativeCapability {
        id: id.into(),
        kind: kind.into(),
        enabled,
        permissions: if enabled {
            required_permissions(kind)
                .unwrap_or(&[])
                .iter()
                .map(|s| s.to_string())
                .collect()
        } else {
            vec![]
        },
        reason: "برای کارکرد اپ لازم است".into(),
    }
}

fn apply(bus: &mut CommandBus, cmd: Command) -> Result<(), String> {
    let tx = Transaction::new("native", Actor::Human, vec![cmd]);
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[test]
fn contract_native_capability_commands() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    apply(
        &mut bus,
        Command::NativeCapabilitySet {
            capability: cap("c1", "camera", true),
        },
    )
    .unwrap();
    validate(bus.ir()).unwrap();
    assert!(bus.ir().native.capabilities.iter().any(|c| c.id == "c1"));
    apply(
        &mut bus,
        Command::NativeCapabilitySet {
            capability: cap("c1", "camera", false),
        },
    )
    .unwrap();
    validate(bus.ir()).unwrap();
    assert!(bus
        .ir()
        .native
        .capabilities
        .iter()
        .find(|c| c.id == "c1")
        .unwrap()
        .permissions
        .is_empty());
    let mut bad = cap("c2", "camera", true);
    bad.permissions.push("android.permission.READ_SMS".into());
    assert!(apply(&mut bus, Command::NativeCapabilitySet { capability: bad }).is_err());
    assert!(apply(
        &mut bus,
        Command::NativeCapabilityRemove { id: "c1".into() }
    )
    .is_ok());
    assert!(apply(
        &mut bus,
        Command::NativeCapabilityRemove { id: "c1".into() }
    )
    .is_err());
}

#[test]
fn contract_media_nodes_require_enabled_capability() {
    use andia_core::ir::Node;
    use serde_json::json;
    use std::collections::BTreeMap;
    let mut ir = minimal_project();
    let mut props = BTreeMap::new();
    props.insert("labelKey".into(), json!("home.title"));
    ir.pages[0].root.children.push(Node {
        id: "cam1".into(),
        kind: "CameraCapture".into(),
        name: None,
        props: props.clone(),
        children: vec![],
        events: BTreeMap::new(),
    });
    let issues = validate(&ir).unwrap_err();
    assert!(issues.iter().any(|i| i.code == "native.missingForNode"));
    // با قابلیت روشن معتبر می‌شود
    let mut ir2 = minimal_project();
    ir2.pages[0].root.children.push(Node {
        id: "cam1".into(),
        kind: "CameraCapture".into(),
        name: None,
        props,
        children: vec![],
        events: BTreeMap::new(),
    });
    ir2.native.capabilities.push(cap("cap_cam", "camera", true));
    validate(&ir2).expect("with camera capability valid");
    let project = andia_core::codegen::generate_android(&ir2).unwrap();
    let screens = project
        .paths()
        .into_iter()
        .find(|p| p.ends_with("Screens.kt"))
        .and_then(|p| project.file_text(p))
        .unwrap();
    assert!(screens.contains(".testTag(\"cam1\")"));
}

#[test]
fn contract_location_and_sensor_nodes() {
    use andia_core::ir::Node;
    use serde_json::json;
    use std::collections::BTreeMap;
    let locale = minimal_project().i18n.default_locale;
    for (kind, cap_kind) in [("LocationMap", "location"), ("SensorMonitor", "sensor")] {
        let mut ir = minimal_project();
        ir.i18n
            .strings
            .get_mut(&locale)
            .unwrap()
            .insert("loc.t".into(), "موقعیت".into());
        let props = BTreeMap::from([("titleKey".to_string(), json!("loc.t"))]);
        ir.pages[0].root.children.push(Node {
            id: format!("n_{kind}"),
            kind: kind.into(),
            name: None,
            props,
            children: vec![],
            events: BTreeMap::new(),
        });
        assert!(validate(&ir).is_err());
        ir.native
            .capabilities
            .push(cap(&format!("cap_{cap_kind}"), cap_kind, true));
        validate(&ir).expect("valid with capability");
        let project = andia_core::codegen::generate_android(&ir).unwrap();
        let screens = project
            .paths()
            .into_iter()
            .find(|p| p.ends_with("Screens.kt"))
            .and_then(|p| project.file_text(p))
            .unwrap();
        assert!(screens.contains(&format!(".testTag(\"n_{kind}\")")));
    }
}

#[test]
fn contract_notification_panel_requires_capability() {
    use andia_core::ir::Node;
    use serde_json::json;
    use std::collections::BTreeMap;
    let mut ir = minimal_project();
    let locale = ir.i18n.default_locale.clone();
    ir.i18n
        .strings
        .get_mut(&locale)
        .unwrap()
        .insert("notif.t".into(), "اعلان".into());
    ir.pages[0].root.children.push(Node {
        id: "np1".into(),
        kind: "NotificationPanel".into(),
        name: None,
        props: BTreeMap::from([("titleKey".into(), json!("notif.t"))]),
        children: vec![],
        events: BTreeMap::new(),
    });
    assert!(validate(&ir).is_err());
    let mut cap = cap("cap_n", "notifications", true);
    cap.permissions = vec!["android.permission.POST_NOTIFICATIONS".into()];
    ir.native.capabilities.push(cap);
    validate(&ir).expect("valid");
    let project = andia_core::codegen::generate_android(&ir).unwrap();
    let manifest = project
        .file_text("app/src/main/AndroidManifest.xml")
        .unwrap();
    assert!(manifest.contains("android.permission.POST_NOTIFICATIONS"));
}

#[test]
fn contract_payment_panel_requires_capability() {
    use andia_core::ir::Node;
    use serde_json::json;
    use std::collections::BTreeMap;
    let mut ir = minimal_project();
    let locale = ir.i18n.default_locale.clone();
    ir.i18n
        .strings
        .get_mut(&locale)
        .unwrap()
        .insert("pay.t".into(), "پرداخت".into());
    ir.pages[0].root.children.push(Node {
        id: "pay1".into(),
        kind: "PaymentPanel".into(),
        name: None,
        props: BTreeMap::from([("titleKey".into(), json!("pay.t"))]),
        children: vec![],
        events: BTreeMap::new(),
    });
    assert!(validate(&ir).is_err());
    ir.native.capabilities.push(cap("cap_pay", "payment", true));
    validate(&ir).expect("valid");
    let project = andia_core::codegen::generate_android(&ir).unwrap();
    let screens = project
        .paths()
        .into_iter()
        .find(|p| p.ends_with("Screens.kt"))
        .and_then(|p| project.file_text(p))
        .unwrap();
    assert!(screens.contains(".testTag(\"pay1\")"));
}

#[test]
fn contract_locale_set_and_localized_strings_codegen() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    let tx = Transaction::new(
        "زبان",
        Actor::Human,
        vec![Command::LocaleSet {
            code: "en".into(),
            name: "English".into(),
            dir: "ltr".into(),
        }],
    );
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .unwrap();
    validate(bus.ir()).expect("locale valid");
    let project = andia_core::codegen::generate_android(bus.ir()).unwrap();
    assert!(project
        .file_text("app/src/main/res/values-en/strings.xml")
        .is_some());
    let theme = project
        .file_text(&format!(
            "app/src/main/java/{}/generated/Theme.kt",
            bus.ir().app.package_id.replace('.', "/")
        ))
        .unwrap();
    assert!(theme.contains("LayoutDirection.Rtl"));
    let mut en_ir = bus.ir().clone();
    en_ir.i18n.default_locale = "en".into();
    let en_project = andia_core::codegen::generate_android(&en_ir).unwrap();
    let en_theme = en_project
        .file_text(&format!(
            "app/src/main/java/{}/generated/Theme.kt",
            en_ir.app.package_id.replace('.', "/")
        ))
        .unwrap();
    assert!(en_theme.contains("LayoutDirection.Ltr"));
    let tx = Transaction::new(
        "ترجمه",
        Actor::Human,
        vec![Command::TextSet {
            key: "home.title".into(),
            value: "Hello".into(),
            locale: Some("en".into()),
        }],
    );
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .unwrap();
    let project = andia_core::codegen::generate_android(bus.ir()).unwrap();
    let en = project
        .file_text("app/src/main/res/values-en/strings.xml")
        .unwrap();
    assert!(en.contains("Hello"));
    assert!(
        Transaction::new(
            "حذف پیش‌فرض",
            Actor::Human,
            vec![Command::LocaleRemove { code: "fa".into() }]
        )
        .commands
        .len()
            == 1
    );
    let bad = Transaction::new(
        "حذف پیش‌فرض",
        Actor::Human,
        vec![Command::LocaleRemove { code: "fa".into() }],
    );
    assert!(bus
        .apply_transaction(&bad, andia_core::ExecuteOptions { confirmed: true })
        .is_err());
}
