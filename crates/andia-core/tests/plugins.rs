use andia_core::codegen::generate_android;
use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::ir::PluginInstance;
use andia_core::validation::validate;
use andia_core::ExecuteOptions;
use serde_json::json;
use std::collections::BTreeMap;

fn plugin(
    id: &str,
    version: &str,
    perms: &[&str],
    settings: &[(&str, serde_json::Value)],
) -> PluginInstance {
    PluginInstance {
        id: id.into(),
        version: version.into(),
        enabled: true,
        permissions: perms.iter().map(|s| s.to_string()).collect(),
        settings: settings
            .iter()
            .map(|(k, v)| (k.to_string(), v.clone()))
            .collect(),
    }
}

fn tx(commands: Vec<Command>) -> Transaction {
    Transaction::new("افزونه", Actor::Human, commands)
}

#[test]
fn contract_plugin_install_update_remove_and_manifest_permissions() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    let map = plugin(
        "map-advanced",
        "1.1.0",
        &["android.permission.ACCESS_FINE_LOCATION"],
        &[
            ("provider", json!("offline-osm")),
            ("cacheSizeMb", json!(40)),
        ],
    );
    let res = bus
        .apply_transaction(
            &tx(vec![Command::PluginInstall {
                plugin: map.clone(),
            }]),
            ExecuteOptions { confirmed: true },
        )
        .unwrap();
    assert!(!res.diff.is_empty());
    validate(bus.ir()).expect("valid plugin");
    let generated = generate_android(bus.ir()).expect("codegen");
    let manifest = generated
        .file_text("app/src/main/AndroidManifest.xml")
        .unwrap();
    assert!(manifest.contains("ACCESS_FINE_LOCATION"));

    let newer = plugin(
        "map-advanced",
        "1.2.0",
        &["android.permission.ACCESS_FINE_LOCATION"],
        &[
            ("provider", json!("offline-osm")),
            ("cacheSizeMb", json!(60)),
        ],
    );
    bus.apply_transaction(
        &tx(vec![Command::PluginUpdate { plugin: newer }]),
        ExecuteOptions { confirmed: true },
    )
    .unwrap();
    assert_eq!(bus.ir().plugins.as_ref().unwrap()[0].version, "1.2.0");
    bus.apply_transaction(
        &tx(vec![Command::PluginSettingSet {
            id: "map-advanced".into(),
            key: "cacheSizeMb".into(),
            value: json!(80),
        }]),
        ExecuteOptions { confirmed: false },
    )
    .unwrap();
    assert_eq!(
        bus.ir().plugins.as_ref().unwrap()[0].settings["cacheSizeMb"],
        json!(80)
    );
    bus.apply_transaction(
        &tx(vec![Command::PluginRemove {
            id: "map-advanced".into(),
        }]),
        ExecuteOptions { confirmed: true },
    )
    .unwrap();
    assert!(bus.ir().plugins.as_ref().unwrap().is_empty());
    validate(bus.ir()).expect("valid after remove");
}

#[test]
fn contract_plugin_rejects_undeclared_access_and_bad_settings() {
    let mut ir = minimal_project();
    ir.plugins = Some(vec![plugin(
        "map-advanced",
        "1.1.0",
        &[
            "android.permission.ACCESS_FINE_LOCATION",
            "android.permission.READ_SMS",
        ],
        &[("provider", json!("x")), ("cacheSizeMb", json!(40))],
    )]);
    let errors = validate(&ir).unwrap_err();
    assert!(errors.iter().any(|e| e.code == "plugin.permissions"));

    let mut ir2 = minimal_project();
    ir2.plugins = Some(vec![plugin(
        "payment-gateway",
        "1.2.0",
        &[],
        &[
            ("gatewayUrl", json!("http://insecure")),
            ("merchantName", json!("x")),
        ],
    )]);
    let errors2 = validate(&ir2).unwrap_err();
    assert!(errors2.iter().any(|e| e.code == "plugin.settingInvalid"));

    let mut ir3 = minimal_project();
    ir3.plugins = Some(vec![plugin("unknown-plugin", "1.0.0", &[], &[])]);
    let errors3 = validate(&ir3).unwrap_err();
    assert!(errors3.iter().any(|e| e.code == "plugin.unknown"));

    let mut bus = CommandBus::new(minimal_project()).unwrap();
    let bad = plugin("map-advanced", "1.1.0", &["android.permission.CAMERA"], &[]);
    let res = bus.apply_transaction(
        &tx(vec![Command::PluginInstall { plugin: bad }]),
        ExecuteOptions { confirmed: true },
    );
    assert!(res.is_err());
}

#[test]
fn property_512_plugin_instances_validate() {
    let ids = [
        "payment-gateway",
        "map-advanced",
        "chart-advanced",
        "missing",
    ];
    for i in 0..512u32 {
        let id = ids[(i as usize) % ids.len()];
        let mut ir = minimal_project();
        let instance = match id {
            "payment-gateway" => plugin(
                id,
                "1.2.0",
                &[],
                &[
                    (
                        "gatewayUrl",
                        json!(format!("https://pay{i}.example.ir/api")),
                    ),
                    ("merchantName", json!(format!("فروشنده {i}"))),
                    ("sandbox", json!(i % 2 == 0)),
                ],
            ),
            "map-advanced" => plugin(
                id,
                "1.1.0",
                &["android.permission.ACCESS_FINE_LOCATION"],
                &[
                    ("provider", json!(format!("p{i}"))),
                    ("cacheSizeMb", json!(10 + (i % 191) as i64)),
                ],
            ),
            "chart-advanced" => plugin(
                id,
                "2.0.0",
                &[],
                &[
                    ("palette", json!(if i % 2 == 0 { "andia" } else { "warm" })),
                    ("animate", json!(i % 3 == 0)),
                    ("maxPoints", json!(10 + (i % 1991) as i64)),
                ],
            ),
            _ => plugin(id, "1.0.0", &[], &[]),
        };
        ir.plugins = Some(vec![instance]);
        if id == "missing" {
            assert!(validate(&ir).is_err());
        } else {
            validate(&ir).unwrap_or_else(|e| panic!("case {i} rejected: {e:?}"));
        }
        let _ = BTreeMap::<String, String>::new();
    }
}
