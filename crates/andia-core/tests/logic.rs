use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::ir::{Workflow, WorkflowStep};
use andia_core::validation::validate;
use serde_json::json;
use std::collections::BTreeMap;

fn wf(id: &str, trigger: &str, source: Option<&str>, steps: Vec<WorkflowStep>) -> Workflow {
    Workflow {
        id: id.into(),
        title: "آزمایش".into(),
        trigger: trigger.into(),
        source_id: source.map(str::to_string),
        steps,
    }
}

#[test]
fn contract_workflow_commands_and_validation() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    let source_id = "txt_title".to_string();
    let steps = vec![
        WorkflowStep {
            op: "state.toggle".into(),
            params: BTreeMap::from([("name".into(), json!("flag"))]),
        },
        WorkflowStep {
            op: "state.calc".into(),
            params: BTreeMap::from([
                ("target".into(), json!("n")),
                ("left".into(), json!("n")),
                ("right".into(), json!("2")),
                ("operator".into(), json!("mul")),
            ]),
        },
        WorkflowStep {
            op: "delay".into(),
            params: BTreeMap::from([("ms".into(), json!(100))]),
        },
    ];
    // استیت‌های لازم را اضافه کن
    let page_id = bus.ir().app.start_page_id.clone();
    for (name, kind, initial) in [("n", "number", json!(1)), ("flag", "bool", json!(false))] {
        let tx = Transaction::new(
            "استیت",
            Actor::Human,
            vec![Command::StateVarSet {
                scope: "page".into(),
                page_id: Some(page_id.clone()),
                state_var: andia_core::ir::StateVar {
                    id: format!("st_{name}"),
                    name: name.into(),
                    kind: kind.into(),
                    initial,
                },
            }],
        );
        bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
            .unwrap();
    }
    let tx = Transaction::new(
        "ورک‌فلو",
        Actor::Human,
        vec![
            Command::WorkflowSet {
                workflow: wf("wf_test", "tap", Some(&source_id), steps),
            },
            Command::EventSet {
                page_id: page_id.clone(),
                node_id: source_id.clone(),
                event: "tap".into(),
                workflow_id: Some("wf_test".into()),
            },
        ],
    );
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .unwrap();
    validate(bus.ir()).expect("workflow valid");
    // خطای بلوک نامعتبر
    let bad_tx = Transaction::new(
        "بد",
        Actor::Human,
        vec![Command::WorkflowSet {
            workflow: wf("wf_bad", "tap", Some("missing"), vec![]),
        }],
    );
    assert!(bus
        .apply_transaction(&bad_tx, andia_core::ExecuteOptions { confirmed: true })
        .is_err());
    let bad_step = Transaction::new(
        "بد۲",
        Actor::Human,
        vec![Command::WorkflowSet {
            workflow: wf(
                "wf_bad2",
                "tap",
                Some(&source_id),
                vec![WorkflowStep {
                    op: "state.toggle".into(),
                    params: BTreeMap::from([("name".into(), json!("n"))]),
                }],
            ),
        }],
    );
    assert!(bus
        .apply_transaction(&bad_step, andia_core::ExecuteOptions { confirmed: true })
        .is_err());
    let rm = Transaction::new(
        "حذف",
        Actor::Human,
        vec![Command::WorkflowRemove {
            id: "wf_test".into(),
        }],
    );
    bus.apply_transaction(&rm, andia_core::ExecuteOptions { confirmed: true })
        .unwrap();
    assert!(bus.ir().logic.workflows.iter().all(|w| w.id != "wf_test"));
}

#[test]
fn property_workflow_blocks_validate_512() {
    for i in 0..512usize {
        let mut ir = minimal_project();
        let page_id = ir.app.start_page_id.clone();
        ir.pages[0].state.push(andia_core::ir::StateVar {
            id: "st_n".into(),
            name: "n".into(),
            kind: "number".into(),
            initial: json!(0),
        });
        let op = ["add", "sub", "mul", "div"][i % 4];
        let steps = vec![
            WorkflowStep {
                op: "state.add".into(),
                params: BTreeMap::from([
                    ("name".into(), json!("n")),
                    ("value".into(), json!(i % 7)),
                ]),
            },
            WorkflowStep {
                op: "state.calc".into(),
                params: BTreeMap::from([
                    ("target".into(), json!("n")),
                    ("left".into(), json!("n")),
                    ("right".into(), json!(2)),
                    ("operator".into(), json!(op)),
                ]),
            },
            WorkflowStep {
                op: "delay".into(),
                params: BTreeMap::from([("ms".into(), json!(i * 50))]),
            },
        ];
        ir.logic
            .workflows
            .push(wf(&format!("wf_{i}"), "appStart", None, steps));
        assert!(validate(&ir).is_ok(), "case {i} {:?}", validate(&ir).err());
        let _ = page_id;
    }
}

#[test]
fn contract_workflow_codegen_is_deterministic() {
    use andia_core::codegen::generate_android;
    let mut project = minimal_project();
    let page_id = project.app.start_page_id.clone();
    project.logic.workflows.push(wf(
        "wf_deterministic",
        "appStart",
        None,
        vec![
            WorkflowStep {
                op: "delay".into(),
                params: BTreeMap::from([("ms".into(), json!(120))]),
            },
            WorkflowStep {
                op: "toast".into(),
                params: BTreeMap::from([("messageKey".into(), json!("hello"))]),
            },
        ],
    ));
    project
        .i18n
        .strings
        .entry(project.i18n.default_locale.clone())
        .or_default()
        .insert("hello".into(), "سلام".into());
    let a = generate_android(&project).expect("codegen");
    let b = generate_android(&project).expect("codegen");
    assert_eq!(a.files, b.files);
    assert!(!a.files.is_empty());
    let _ = page_id;
    for i in 0..64 {
        let mut p = minimal_project();
        p.logic.workflows.push(wf(
            &format!("wf_det_{i}"),
            "appStart",
            None,
            vec![WorkflowStep {
                op: "delay".into(),
                params: BTreeMap::from([("ms".into(), json!(i % 500))]),
            }],
        ));
        let x = generate_android(&p).expect("codegen");
        let y = generate_android(&p).expect("codegen");
        assert_eq!(x.files, y.files);
    }
}
