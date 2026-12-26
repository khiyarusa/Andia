use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::ir::ProjectIr;
use andia_core::ir::{Deeplink, NavTab};
use andia_core::validation::validate;
use proptest::prelude::*;
use serde_json::json;

fn apply(bus: &mut CommandBus, cmd: Command) -> Result<(), String> {
    let tx = Transaction::new("آزمایش ناوبری", Actor::Human, vec![cmd]);
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[test]
fn contract_navigation_commands_validate_and_undo() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    apply(
        &mut bus,
        Command::DeeplinkSet {
            deeplink: Deeplink {
                id: "dl_home".into(),
                path: "/home".into(),
                page_id: "page_home".into(),
            },
        },
    )
    .unwrap();
    apply(
        &mut bus,
        Command::NavigationSettingsSet {
            not_found_page_id: Some("page_home".into()),
            transition: Some("fade".into()),
        },
    )
    .unwrap();
    apply(
        &mut bus,
        Command::NavTabSet {
            kind: "drawer".into(),
            tab: NavTab {
                id: "dr_home".into(),
                label_key: "nav.home".into(),
                page_id: "page_home".into(),
                icon: "home".into(),
            },
        },
    )
    .unwrap();
    assert_eq!(bus.ir().navigation.deeplinks.len(), 1);
    assert_eq!(
        bus.ir().navigation.not_found_page_id.as_deref(),
        Some("page_home")
    );
    validate(bus.ir()).expect("IR after nav commands is valid");
    bus.undo(Actor::Human).unwrap();
    assert!(bus.ir().navigation.drawer.is_empty());

    // settings without values rejected
    let mut fresh = CommandBus::new(minimal_project()).unwrap();
    assert!(apply(
        &mut fresh,
        Command::NavigationSettingsSet {
            not_found_page_id: None,
            transition: None,
        }
    )
    .is_err());
    assert!(apply(
        &mut fresh,
        Command::DeeplinkSet {
            deeplink: Deeplink {
                id: "bad".into(),
                path: "no-slash".into(),
                page_id: "page_home".into(),
            },
        }
    )
    .is_err());
    assert!(apply(
        &mut fresh,
        Command::NavTabRemove {
            kind: "tabs".into(),
            id: "missing".into(),
        }
    )
    .is_err());
    // failed commands leave IR untouched
    assert_eq!(fresh.ir().fingerprint(), minimal_project().fingerprint());
}

#[test]
fn contract_codegen_deeplink_intent_filter_and_route_open() {
    let mut ir = minimal_project();
    ir.navigation.deeplinks.push(Deeplink {
        id: "dl_home".into(),
        path: "/home".into(),
        page_id: "page_home".into(),
    });
    ir.navigation.not_found_page_id = Some("page_home".into());
    validate(&ir).unwrap();
    let project = andia_core::codegen::generate_android(&ir).unwrap();
    let manifest = project
        .file_text("app/src/main/AndroidManifest.xml")
        .unwrap();
    assert!(manifest.contains("android.intent.action.VIEW"));
    assert!(manifest.contains("android:scheme=\"andia\""));
    assert!(manifest.contains("android:pathPrefix=\"/home\""));
    let state = project
        .file_text("app/src/main/java/ir/andia/demo/AppState.kt")
        .or_else(|| {
            project
                .paths()
                .into_iter()
                .find(|p| p.ends_with("AppState.kt"))
                .and_then(|p| project.file_text(p))
        })
        .unwrap();
    assert!(state.contains("fun openRoute(route: String)"));
    assert!(state.contains("\"/home\" -> navigate(\"page_home\")"));
    let main = project
        .paths()
        .into_iter()
        .find(|p| p.ends_with("MainActivity.kt"))
        .and_then(|p| project.file_text(p))
        .unwrap();
    assert!(main.contains("initialRoute = route"));
}

#[test]
fn validation_rejects_broken_deeplinks_and_transition() {
    let mut ir = minimal_project();
    ir.navigation.deeplinks.push(Deeplink {
        id: "a".into(),
        path: "/x".into(),
        page_id: "page_home".into(),
    });
    ir.navigation.deeplinks.push(Deeplink {
        id: "b".into(),
        path: "/x".into(),
        page_id: "nope".into(),
    });
    ir.navigation.transition = Some("wild".into());
    let issues = validate(&ir).unwrap_err();
    let codes: Vec<&str> = issues.iter().map(|i| i.code.as_str()).collect();
    assert!(codes.contains(&"deeplink.duplicatePath"));
    assert!(codes.contains(&"deeplink.pageBroken"));
    assert!(codes.contains(&"nav.transition"));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]
    #[test]
    fn property_deeplink_paths_roundtrip_validation(n in 1usize..=8) {
        let mut ir: ProjectIr = minimal_project();
        for i in 0..n {
            ir.navigation.deeplinks.push(Deeplink {
                id: format!("dl_{i}"),
                path: format!("/p{i}"),
                page_id: "page_home".into(),
            });
        }
        prop_assert!(validate(&ir).is_ok());
        let project = andia_core::codegen::generate_android(&ir).unwrap();
        let manifest = project.file_text("app/src/main/AndroidManifest.xml").unwrap();
        for i in 0..n {
            let needle = format!("android:pathPrefix=\"/p{i}\"");
            prop_assert!(manifest.contains(&needle));
        }
        let _ = json!({"n": n});
    }
}
