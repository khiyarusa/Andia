use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::ir::{Node, ProjectIr, StateVar, ValidationRule};
use andia_core::validation::validate;
use serde_json::json;
use std::collections::BTreeMap;

fn field(id: &str, kind: &str, state_key: &str, label_key: &str) -> Node {
    let mut props = BTreeMap::new();
    props.insert("stateKey".into(), json!(state_key));
    props.insert("labelKey".into(), json!(label_key));
    if kind == "RadioGroup" {
        props.insert(
            "options".into(),
            json!([{"value":"a","labelKey":label_key},{"value":"b","labelKey":label_key}]),
        );
    }
    Node {
        id: id.into(),
        kind: kind.into(),
        name: None,
        props,
        children: vec![],
        events: BTreeMap::new(),
    }
}

fn apply(bus: &mut CommandBus, cmd: Command) -> Result<(), String> {
    let tx = Transaction::new("ورودی", Actor::Human, vec![cmd]);
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[test]
fn contract_input_commands_and_validation() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    let locale = bus.ir().i18n.default_locale.clone();
    bus.apply_transaction(
        &Transaction::new(
            "متن برچسب",
            Actor::Human,
            vec![Command::TextSet {
                key: "lbl.name".into(),
                value: "نام".into(),
                locale: None,
            }],
        ),
        andia_core::ExecuteOptions { confirmed: true },
    )
    .unwrap();
    let _ = locale;
    let start_page = bus.ir().app.start_page_id.clone();
    for (name, kind, initial) in [
        ("n1", "number", json!(0)),
        ("b1", "bool", json!(false)),
        ("s1", "string", json!("")),
    ] {
        apply(
            &mut bus,
            Command::StateVarSet {
                scope: "page".into(),
                page_id: Some(start_page.clone()),
                state_var: StateVar {
                    id: format!("st_{name}"),
                    name: name.into(),
                    kind: kind.into(),
                    initial,
                },
            },
        )
        .unwrap();
    }
    let page_id = bus.ir().app.start_page_id.clone();
    let parent_id = bus.ir().pages[0].root.id.clone();
    for node in [
        field("nf1", "NumberField", "n1", "lbl.name"),
        field("tg1", "Toggle", "b1", "lbl.name"),
        field("dp1", "DateField", "s1", "lbl.name"),
        field("sl1", "Slider", "n1", "lbl.name"),
        field("rg1", "RadioGroup", "s1", "lbl.name"),
        field("ff1", "FileField", "s1", "lbl.name"),
    ] {
        apply(
            &mut bus,
            Command::ComponentAdd {
                page_id: page_id.clone(),
                parent_id: parent_id.clone(),
                index: None,
                node,
            },
        )
        .unwrap();
    }
    validate(bus.ir()).expect("inputs valid");
    apply(
        &mut bus,
        Command::ValidationSet {
            rule: ValidationRule {
                id: "r1".into(),
                field_id: "nf1".into(),
                rule: "min".into(),
                message: "کمتر از ۱۰".into(),
                param: Some(json!(10)),
            },
        },
    )
    .unwrap();
    validate(bus.ir()).expect("rule valid");
    assert!(apply(
        &mut bus,
        Command::ValidationSet {
            rule: ValidationRule {
                id: "r2".into(),
                field_id: "nf1".into(),
                rule: "min".into(),
                message: "x".into(),
                param: None
            }
        }
    )
    .is_err());
    assert!(apply(
        &mut bus,
        Command::StateVarSet {
            scope: "page".into(),
            page_id: Some(page_id.clone()),
            state_var: StateVar {
                id: "st_dup".into(),
                name: "n1".into(),
                kind: "number".into(),
                initial: json!(0)
            }
        }
    )
    .is_err());
    apply(&mut bus, Command::ValidationRemove { id: "r1".into() }).unwrap();
    assert!(bus.ir().logic.validations.is_empty());
    // invalid kind rejected
    let mut ir: ProjectIr = bus.ir().clone();
    ir.pages[0].root.children.push(Node {
        id: "bad".into(),
        kind: "Toggle".into(),
        name: None,
        props: BTreeMap::from([
            ("labelKey".into(), json!("lbl.name")),
            ("stateKey".into(), json!("s1")),
        ]),
        children: vec![],
        events: BTreeMap::new(),
    });
    let issues = validate(&ir).unwrap_err();
    assert!(issues.iter().any(|i| i.code == "binding.stateType"));
}

#[test]
fn contract_theme_font_set_command() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    apply(
        &mut bus,
        Command::ThemeFontSet {
            font_family: "Shabnam".into(),
        },
    )
    .unwrap();
    assert_eq!(bus.ir().theme.font_family, "Shabnam");
    validate(bus.ir()).unwrap();
    assert!(apply(
        &mut bus,
        Command::ThemeFontSet {
            font_family: "<bad>".into()
        }
    )
    .is_err());
    assert_eq!(bus.ir().theme.font_family, "Shabnam");
}
