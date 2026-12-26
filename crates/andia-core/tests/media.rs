use andia_core::fixtures::minimal_project;
use andia_core::ir::Node;
use andia_core::validation::validate;
use serde_json::json;
use std::collections::BTreeMap;

fn node(id: &str, kind: &str, props: serde_json::Value) -> Node {
    Node {
        id: id.into(),
        kind: kind.into(),
        name: None,
        props: serde_json::from_value(props).unwrap(),
        children: vec![],
        events: BTreeMap::new(),
    }
}

#[test]
fn contract_media_nodes_validate_and_codegen() {
    let mut ir = minimal_project();
    let locale = ir.i18n.default_locale.clone();
    let strings = ir.i18n.strings.get_mut(&locale).unwrap();
    strings.insert("media.t".into(), "رسانه".into());
    ir.pages[0].root.children.push(node(
        "v1",
        "Video",
        json!({"titleKey": "media.t", "duration": "1:00"}),
    ));
    ir.pages[0]
        .root
        .children
        .push(node("a1", "Audio", json!({"titleKey": "media.t"})));
    ir.pages[0].root.children.push(node(
        "c1",
        "Chart",
        json!({"titleKey": "media.t", "chartType": "line", "values": [1, 5, 3]}),
    ));
    ir.pages[0].root.children.push(node(
        "cal1",
        "Calendar",
        json!({"titleKey": "media.t", "calendar": "jalali", "year": 1404, "month": 9}),
    ));
    validate(&ir).expect("media valid");
    let project = andia_core::codegen::generate_android(&ir).unwrap();
    let screens = project
        .paths()
        .into_iter()
        .find(|p| p.ends_with("Screens.kt"))
        .and_then(|p| project.file_text(p))
        .unwrap();
    for id in ["v1", "a1", "c1", "cal1"] {
        assert!(
            screens.contains(&format!(".testTag(\"{id}\")")),
            "missing {id}"
        );
    }
}

#[test]
fn contract_media_rejects_bad_values() {
    let mut ir = minimal_project();
    ir.pages[0].root.children.push(node(
        "chart_bad",
        "Chart",
        json!({"values": ["x"], "chartType": "pie"}),
    ));
    ir.pages[0].root.children.push(node(
        "cal_bad",
        "Calendar",
        json!({"calendar": "mars", "stateKey": "missing"}),
    ));
    let issues = validate(&ir).unwrap_err();
    let codes: Vec<&str> = issues.iter().map(|i| i.code.as_str()).collect();
    for c in [
        "chart.values",
        "chart.kind",
        "calendar.kind",
        "binding.stateBroken",
    ] {
        assert!(codes.contains(&c), "missing {c}: {codes:?}");
    }
}

#[test]
fn property_chart_calendar_validate_512() {
    for i in 0..512usize {
        let mut ir = minimal_project();
        let vals: Vec<f64> = (0..(1 + i % 9)).map(|j| ((i + j) % 17) as f64).collect();
        ir.pages[0].root.children.push(node(
            &format!("ch_{i}"),
            "Chart",
            json!({"chartType": if i % 2 == 0 {"bar"} else {"line"}, "values": vals}),
        ));
        ir.pages[0].root.children.push(node(
            &format!("ca_{i}"),
            "Calendar",
            json!({"calendar": if i % 2 == 0 {"jalali"} else {"gregorian"}, "month": 1 + i % 12}),
        ));
        assert!(validate(&ir).is_ok(), "case {i}");
    }
}
