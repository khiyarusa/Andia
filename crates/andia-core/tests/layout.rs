use andia_core::fixtures::minimal_project;
use andia_core::ir::{Node, ProjectIr};
use andia_core::validation::validate;
use serde_json::json;
use std::collections::BTreeMap;

fn add_node(ir: &mut ProjectIr, node: Node) {
    ir.pages[0].root.children.push(node);
}

fn leaf(id: &str, kind: &str, props: serde_json::Value) -> Node {
    Node {
        id: id.into(),
        kind: kind.into(),
        name: None,
        props: serde_json::from_value(props).unwrap_or_else(|_| BTreeMap::new()),
        children: vec![],
        events: BTreeMap::new(),
    }
}

#[test]
fn contract_layout_kinds_validate_and_codegen() {
    let mut ir = minimal_project();
    ir.i18n
        .strings
        .get_mut(&ir.i18n.default_locale.clone())
        .unwrap()
        .insert("sec.t".into(), "بخش".into());
    ir.i18n
        .strings
        .get_mut(&ir.i18n.default_locale.clone())
        .unwrap()
        .insert("empty.t".into(), "خالی".into());
    let section = Node {
        id: "sec_1".into(),
        kind: "Section".into(),
        name: None,
        props: serde_json::from_value(json!({"titleKey": "sec.t"})).unwrap(),
        children: vec![Node {
            id: "sec_child".into(),
            kind: "Text".into(),
            name: None,
            props: serde_json::from_value(json!({"textKey": "sec.t"})).unwrap(),
            children: vec![],
            events: BTreeMap::new(),
        }],
        events: BTreeMap::new(),
    };
    add_node(&mut ir, section);
    add_node(&mut ir, leaf("stack_1", "Stack", json!({})));
    add_node(&mut ir, leaf("skel_1", "Skeleton", json!({"height": 20})));
    add_node(
        &mut ir,
        leaf("empty_1", "EmptyState", json!({"textKey": "empty.t"})),
    );
    add_node(
        &mut ir,
        leaf("err_1", "ErrorState", json!({"textKey": "empty.t"})),
    );
    validate(&ir).expect("layout kinds validate");
    let project = andia_core::codegen::generate_android(&ir).unwrap();
    let screens = project
        .paths()
        .into_iter()
        .find(|p| p.ends_with("Screens.kt"))
        .and_then(|p| project.file_text(p))
        .unwrap();
    for id in [
        "sec_1",
        "sec_child",
        "stack_1",
        "skel_1",
        "empty_1",
        "err_1",
    ] {
        assert!(
            screens.contains(&format!(".testTag(\"{id}\")")),
            "missing {id}"
        );
    }
}

#[test]
fn contract_leaf_layout_rejects_children() {
    let mut ir = minimal_project();
    let skel = Node {
        id: "skel_bad".into(),
        kind: "Skeleton".into(),
        name: None,
        props: BTreeMap::new(),
        children: vec![leaf("child", "Text", json!({"textKey": "app.name"}))],
        events: BTreeMap::new(),
    };
    add_node(&mut ir, skel);
    let issues = validate(&ir).unwrap_err();
    assert!(issues.iter().any(|i| i.code == "node.unexpectedChildren"));
}

#[test]
fn property_layout_props_never_panic() {
    let spaces = ["none", "xs", "sm", "md", "lg", "xl"];
    let rads = ["none", "sm", "md", "lg", "xl", "full"];
    for i in 0..512usize {
        let mut ir = minimal_project();
        let kind = if i % 2 == 0 { "Section" } else { "Stack" };
        add_node(
            &mut ir,
            leaf(
                &format!("layout_{i}"),
                kind,
                json!({
                    "padding": spaces[i % spaces.len()],
                    "gap": spaces[(i * 5) % spaces.len()],
                    "radius": rads[i % rads.len()],
                    "background": if i % 3 == 0 { "surface" } else { "transparent" },
                }),
            ),
        );
        assert!(validate(&ir).is_ok(), "case {i}");
    }
}
