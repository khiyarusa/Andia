use andia_core::command::{
    command_catalog, command_json_example, diff_ir, Actor, BusError, Command, CommandBus,
    ExecuteOptions, Transaction,
};
use andia_core::fixtures::minimal_project;
use andia_core::validation::validate;
use proptest::prelude::*;
use serde_json::json;
use std::collections::BTreeMap;

fn bus() -> CommandBus {
    CommandBus::new(minimal_project()).expect("minimal project is valid")
}

fn confirmed() -> ExecuteOptions {
    ExecuteOptions { confirmed: true }
}

fn tx(actor: Actor, title: &str, commands: Vec<Command>) -> Transaction {
    Transaction::new(title, actor, commands)
}

fn prop_set(key: &str, value: serde_json::Value) -> Command {
    Command::ComponentPropSet {
        page_id: "page_home".into(),
        node_id: "txt_title".into(),
        key: key.into(),
        value,
    }
}

#[test]
fn apply_undo_redo_restores_exact_state_and_logs() {
    let mut b = bus();
    let initial = b.ir().fingerprint();
    assert_eq!(b.undo_depth(), 0);

    let t = tx(
        Actor::Human,
        "رنگ عنوان را عوض کن",
        vec![prop_set("color", json!("primary"))],
    );
    let res = b.apply_transaction(&t, ExecuteOptions::default()).unwrap();
    assert_ne!(res.ir_fingerprint, initial);
    assert!(!res.diff.is_empty());
    assert!(res.diff[0].title.contains("ویژگی «color»"));
    assert_eq!(res.diff[0].before.as_deref(), Some("ink"));
    assert_eq!(res.diff[0].after.as_deref(), Some("primary"));
    assert_eq!(
        b.ir().pages[0].root.children[0].prop_str("color"),
        Some("primary")
    );
    assert_eq!(b.undo_depth(), 1);
    assert_eq!(b.log().last().unwrap().status, "applied");
    assert_eq!(b.log().last().unwrap().actor, Actor::Human);

    let after = b.ir().fingerprint();
    let undone = b.undo(Actor::Human).unwrap();
    assert_eq!(b.ir().fingerprint(), initial);
    assert_eq!(undone.ir_fingerprint, initial);
    assert_eq!(undone.log_entry.status, "undone");
    assert_eq!(b.redo_depth(), 1);
    // inverse diff swaps before/after
    let mut entries = undone.log_entry.diff.clone();
    entries.sort_by(|a, c| a.path.cmp(&c.path));
    let color = entries
        .iter()
        .find(|e| e.path.ends_with(".color"))
        .expect("color diff");
    assert_eq!(color.before.as_deref(), Some("primary"));
    assert_eq!(color.after.as_deref(), Some("ink"));

    let redone = b.redo(Actor::Human).unwrap();
    assert_eq!(b.ir().fingerprint(), after);
    assert_eq!(redone.log_entry.status, "redone");
    assert_eq!(b.redo_depth(), 0);

    // nothing more to redo
    assert!(matches!(b.redo(Actor::Human), Err(BusError::NothingToRedo)));
}

#[test]
fn transaction_is_atomic_and_rolls_back_on_middle_error() {
    let mut b = bus();
    let before = b.ir().clone();
    let bad = tx(
        Actor::Human,
        "تراکنش خراب",
        vec![
            prop_set("color", json!("primary")),
            prop_set("color", json!("#ff0000")), // raw hex is invalid
            prop_set("fontSize", json!("lg")),
        ],
    );
    let err = b.apply_transaction(&bad, confirmed()).unwrap_err();
    match err {
        BusError::InvalidAfterCommand {
            command_index,
            issues,
        } => {
            assert_eq!(command_index, 1);
            assert!(issues.iter().any(|i| i.code == "color.notToken"));
        }
        other => panic!("unexpected error: {other:?}"),
    }
    assert_eq!(b.ir(), &before);
    assert_eq!(b.ir().fingerprint(), before.fingerprint());
    assert_eq!(b.undo_depth(), 0);
    assert_eq!(b.log().last().unwrap().status, "rejected");

    // valid transaction after failure still works (no dirty state)
    let good = tx(
        Actor::Human,
        "رنگ عنوان",
        vec![prop_set("color", json!("primary"))],
    );
    assert!(b.apply_transaction(&good, confirmed()).is_ok());
    assert_eq!(b.undo_depth(), 1);
}

#[test]
fn precondition_failure_leaves_ir_untouched() {
    let mut b = bus();
    let before = b.ir().clone();
    let bad = tx(
        Actor::Human,
        "جزء ناموجود",
        vec![Command::ComponentPropSet {
            page_id: "page_home".into(),
            node_id: "missing".into(),
            key: "color".into(),
            value: json!("primary"),
        }],
    );
    let err = b.apply_transaction(&bad, confirmed()).unwrap_err();
    assert!(matches!(err, BusError::Precondition { code, .. } if code == "node.notFound"));
    assert_eq!(b.ir(), &before);
    assert_eq!(b.undo_depth(), 0);
}

#[test]
fn delete_requires_human_confirmation_and_agent_cannot_bypass() {
    let mut b = bus();
    let before = b.ir().clone();
    let remove = tx(
        Actor::Agent,
        "حذف دکمه",
        vec![Command::ComponentRemove {
            page_id: "page_home".into(),
            node_id: "btn_go".into(),
        }],
    );
    let err = b
        .apply_transaction(&remove, ExecuteOptions::default())
        .unwrap_err();
    match err {
        BusError::ConfirmationRequired { reasons, diff, .. } => {
            assert!(!reasons.is_empty());
            assert!(diff.iter().any(|d| d.kind == "removed"));
        }
        other => panic!("expected confirmation, got {other:?}"),
    }
    assert_eq!(b.ir(), &before);
    assert_eq!(b.undo_depth(), 0);

    // confirmed deletion works; agent broad change gets an auto checkpoint
    let res = b.apply_transaction(&remove, confirmed()).unwrap();
    let cp = res
        .auto_checkpoint
        .expect("auto checkpoint before agent delete");
    assert!(cp.auto);
    assert_eq!(cp.ir.fingerprint(), before.fingerprint());
    assert!(b.ir().node("btn_go").is_none());
    assert!(validate(b.ir()).is_ok());
    // workflow sourced in removed button was cleaned up
    assert!(b.ir().logic.workflows.iter().all(|w| w.id != "wf_go"));
    assert_eq!(b.undo_depth(), 1);

    // restore checkpoint brings the button back and is undoable
    let cp_id = cp.id.clone();
    let restore = b.restore_checkpoint(&cp_id, Actor::Human).unwrap();
    assert!(!restore.diff.is_empty());
    assert_eq!(b.ir().fingerprint(), before.fingerprint());
    assert!(b.ir().node("btn_go").is_some());
    b.undo(Actor::Human).unwrap();
    assert!(b.ir().node("btn_go").is_none());
    assert!(matches!(
        b.restore_checkpoint("cp_missing", Actor::Human),
        Err(BusError::CheckpointNotFound { .. })
    ));
}

#[test]
fn page_commands_and_preconditions() {
    let mut b = bus();
    // create page
    let mut page = minimal_project().pages[0].clone();
    page.id = "page_about".into();
    page.route = "/about".into();
    page.title = "درباره".into();
    page.title_key = Some("home.title".into());
    page.root.id = "root_about".into();
    page.root.children = vec![];
    let res = b
        .apply_transaction(
            &tx(
                Actor::Human,
                "افزودن صفحه‌ی درباره",
                vec![Command::PageCreate { page }],
            ),
            confirmed(),
        )
        .unwrap();
    assert_eq!(res.diff.len(), 1);
    assert_eq!(b.ir().pages.len(), 2);

    // duplicate id fails
    let mut dup = minimal_project().pages[0].clone();
    dup.route = "/x".into();
    let err = b
        .apply_transaction(
            &tx(
                Actor::Human,
                "تکراری",
                vec![Command::PageCreate { page: dup }],
            ),
            confirmed(),
        )
        .unwrap_err();
    assert!(matches!(err, BusError::Precondition { code, .. } if code == "page.duplicateId"));

    // rename
    b.apply_transaction(
        &tx(
            Actor::Human,
            "تغییر نام",
            vec![Command::PageRename {
                page_id: "page_about".into(),
                title: Some("درباره‌ی ما".into()),
                title_key: None,
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(b.ir().page("page_about").unwrap().title, "درباره‌ی ما");

    // reorder
    b.apply_transaction(
        &tx(
            Actor::Human,
            "جابه‌جایی صفحه",
            vec![Command::PageReorder {
                page_id: "page_about".into(),
                to_index: 0,
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(b.ir().pages[0].id, "page_about");

    // cannot delete start page
    let err = b
        .apply_transaction(
            &tx(
                Actor::Human,
                "حذف شروع",
                vec![Command::PageDelete {
                    page_id: "page_home".into(),
                }],
            ),
            confirmed(),
        )
        .unwrap_err();
    assert!(matches!(err, BusError::Precondition { code, .. } if code == "page.startPage"));

    // cannot delete a page referenced by navigation
    let err = b
        .apply_transaction(
            &tx(
                Actor::Human,
                "حذف خانه",
                vec![Command::PageDelete {
                    page_id: "page_home".into(),
                }],
            ),
            confirmed(),
        )
        .unwrap_err();
    assert!(matches!(err, BusError::Precondition { .. }));

    // delete unreferenced page works
    let res = b
        .apply_transaction(
            &tx(
                Actor::Human,
                "حذف صفحه‌ی درباره",
                vec![Command::PageDelete {
                    page_id: "page_about".into(),
                }],
            ),
            confirmed(),
        )
        .unwrap();
    assert_eq!(res.ir_fingerprint, minimal_project().fingerprint());
}

#[test]
fn component_add_move_duplicate_and_remove() {
    let mut b = bus();
    let new_node = andia_core::ir::Node {
        id: "txt_badge".into(),
        kind: "Text".into(),
        name: Some("متن تازه".into()),
        props: BTreeMap::from([
            ("textKey".into(), json!("home.title")),
            ("fontSize".into(), json!("sm")),
        ]),
        children: vec![],
        events: BTreeMap::new(),
    };
    b.apply_transaction(
        &tx(
            Actor::Human,
            "افزودن متن",
            vec![Command::ComponentAdd {
                page_id: "page_home".into(),
                parent_id: "root_home".into(),
                index: Some(0),
                node: new_node,
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(b.ir().pages[0].root.children[0].id, "txt_badge");

    // move to end
    b.apply_transaction(
        &tx(
            Actor::Human,
            "جابه‌جایی متن",
            vec![Command::ComponentMove {
                page_id: "page_home".into(),
                node_id: "txt_badge".into(),
                new_parent_id: "root_home".into(),
                index: None,
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(
        b.ir().pages[0].root.children.last().unwrap().id,
        "txt_badge"
    );

    // move into self fails
    let err = b
        .apply_transaction(
            &tx(
                Actor::Human,
                "حرکت بد",
                vec![Command::ComponentMove {
                    page_id: "page_home".into(),
                    node_id: "root_home".into(),
                    new_parent_id: "root_home".into(),
                    index: None,
                }],
            ),
            confirmed(),
        )
        .unwrap_err();
    assert!(matches!(err, BusError::Precondition { code, .. } if code == "node.root"));

    // duplicate button clones workflow too
    let before_wf = b.ir().logic.workflows.len();
    b.apply_transaction(
        &tx(
            Actor::Human,
            "تکثیر دکمه",
            vec![Command::ComponentDuplicate {
                page_id: "page_home".into(),
                node_id: "btn_go".into(),
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(b.ir().logic.workflows.len(), before_wf + 1);
    assert!(validate(b.ir()).is_ok());
    let cloned_btn = b.ir().pages[0]
        .root
        .children
        .iter()
        .find(|n| n.id == "btn_go_copy")
        .expect("cloned button");
    assert_eq!(
        cloned_btn.events.get("tap").map(String::as_str),
        Some("wf_go_copy")
    );

    // prop remove
    b.apply_transaction(
        &tx(
            Actor::Human,
            "حذف وزن",
            vec![Command::ComponentPropRemove {
                page_id: "page_home".into(),
                node_id: "txt_title".into(),
                key: "weight".into(),
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert!(b
        .ir()
        .node("txt_title")
        .unwrap()
        .prop_str("weight")
        .is_none());

    // root cannot be removed
    let err = b
        .apply_transaction(
            &tx(
                Actor::Human,
                "حذف ریشه",
                vec![Command::ComponentRemove {
                    page_id: "page_home".into(),
                    node_id: "root_home".into(),
                }],
            ),
            confirmed(),
        )
        .unwrap_err();
    assert!(matches!(err, BusError::Precondition { code, .. } if code == "node.root"));
}

#[test]
fn theme_text_and_secret_safety() {
    let mut b = bus();
    let before = b.ir().fingerprint();
    // valid theme token change for light only
    b.apply_transaction(
        &tx(
            Actor::Human,
            "سبز تیره‌تر",
            vec![Command::ThemeTokenSet {
                token: "primary".into(),
                value: "#0f5a48".into(),
                mode: Some("light".into()),
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(
        b.ir().theme.colors.light.get("primary").map(String::as_str),
        Some("#0f5a48")
    );
    // invalid contrast rejected atomically
    let fp = b.ir().fingerprint();
    let err = b
        .apply_transaction(
            &tx(
                Actor::Human,
                "کنتراست کم",
                vec![Command::ThemeTokenSet {
                    token: "primary".into(),
                    value: "#dddddd".into(),
                    mode: Some("light".into()),
                }],
            ),
            confirmed(),
        )
        .unwrap_err();
    assert!(matches!(err, BusError::InvalidAfterCommand { .. }));
    assert_eq!(b.ir().fingerprint(), fp);

    // text set secret must fail and never appear in logs
    let fake = format!("sk-{}", "z".repeat(24));
    let err = b
        .apply_transaction(
            &tx(
                Actor::Agent,
                &format!("افزودن {fake}"),
                vec![Command::TextSet {
                    key: "home.title".into(),
                    value: fake.clone(),
                    locale: None,
                }],
            ),
            confirmed(),
        )
        .unwrap_err();
    assert!(matches!(err, BusError::InvalidAfterCommand { .. }));
    let log_dump = format!("{:?}", b.log());
    assert!(!log_dump.contains(&fake));
    assert!(!log_dump.contains("sk-zzzz"));

    // unsafe title is scrubbed from log
    b.apply_transaction(
        &tx(
            Actor::Human,
            &format!("title {fake}"),
            vec![Command::ThemeModeSet {
                mode: "dark".into(),
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(b.log().last().unwrap().title, "عملیات");
    assert!(!format!("{:?}", b.log()).contains(&fake));

    // safe text set works
    b.apply_transaction(
        &tx(
            Actor::Human,
            "متن تازه",
            vec![Command::TextSet {
                key: "home.new".into(),
                value: "سلام تازه".into(),
                locale: None,
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(
        b.ir().i18n.strings["fa"]
            .get("home.new")
            .map(String::as_str),
        Some("سلام تازه")
    );
    assert!(validate(b.ir()).is_ok());
    let _ = before;
}

#[test]
fn undo_until_reverts_multiple_transactions_and_new_tx_clears_redo() {
    let mut b = bus();
    let fp0 = b.ir().fingerprint();
    let r1 = b
        .apply_transaction(
            &tx(
                Actor::Agent,
                "گام یک",
                vec![prop_set("color", json!("primary"))],
            ),
            confirmed(),
        )
        .unwrap();
    b.apply_transaction(
        &tx(
            Actor::Agent,
            "گام دو",
            vec![prop_set("color", json!("accentInk"))],
        ),
        confirmed(),
    )
    .unwrap();
    let last = b
        .apply_transaction(
            &tx(
                Actor::Agent,
                "گام سه",
                vec![prop_set("fontSize", json!("lg"))],
            ),
            confirmed(),
        )
        .unwrap();
    assert!(last.auto_checkpoint.is_none());
    assert_eq!(b.undo_depth(), 3);

    let res = b.undo_until(&r1.transaction_id, Actor::Human).unwrap();
    assert_eq!(res.reverted_count, 3);
    assert_eq!(b.ir().fingerprint(), fp0);
    assert_eq!(b.redo_depth(), 3);

    // new transaction clears redo stack
    b.apply_transaction(
        &tx(
            Actor::Human,
            "شروع تازه",
            vec![Command::ThemeModeSet {
                mode: "system".into(),
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(b.redo_depth(), 0);
    assert!(matches!(b.redo(Actor::Human), Err(BusError::NothingToRedo)));
    assert!(matches!(
        b.undo_until("tx_missing", Actor::Human),
        Err(BusError::TransactionNotFound { .. })
    ));
}

#[test]
fn invalid_transactions_are_rejected_with_structured_errors() {
    let mut b = bus();
    let empty = tx(Actor::Human, "خالی", vec![]);
    let err = b.apply_transaction(&empty, confirmed()).unwrap_err();
    assert!(matches!(err, BusError::InvalidTransaction { .. }));
    let json = serde_json::to_value(&err).unwrap();
    assert_eq!(json["kind"], "invalidTransaction");

    let blank = tx(
        Actor::Human,
        "   ",
        vec![Command::ThemeModeSet {
            mode: "dark".into(),
        }],
    );
    assert!(matches!(
        b.apply_transaction(&blank, confirmed()),
        Err(BusError::InvalidTransaction { .. })
    ));

    // command JSON round-trip with camelCase fields
    let cmd = Command::ComponentPropSet {
        page_id: "page_home".into(),
        node_id: "txt_title".into(),
        key: "color".into(),
        value: json!("primary"),
    };
    let val = serde_json::to_value(&cmd).unwrap();
    assert_eq!(val["type"], "componentPropSet");
    assert_eq!(val["pageId"], "page_home");
    let back: Command = serde_json::from_value(val).unwrap();
    assert_eq!(back, cmd);

    let example: Command = serde_json::from_value(command_json_example()).unwrap();
    assert_eq!(
        example,
        Command::ThemeModeSet {
            mode: "dark".into()
        }
    );
    assert!(command_catalog().contains(&"component.prop.set"));
}

#[test]
fn behavior_set_creates_updates_and_removes_workflows() {
    use andia_core::command::BehaviorAction;
    let mut b = bus();
    // Add a second page to navigate to.
    let mut page = minimal_project().pages[0].clone();
    page.id = "page_about".into();
    page.route = "/about".into();
    page.title = "درباره".into();
    page.root.id = "root_about".into();
    page.root.children = vec![];
    b.apply_transaction(
        &tx(
            Actor::Human,
            "افزودن صفحه",
            vec![Command::PageCreate { page }],
        ),
        confirmed(),
    )
    .unwrap();

    // Set navigate behavior on button
    b.apply_transaction(
        &tx(
            Actor::Human,
            "رفتار رفتن به درباره",
            vec![Command::BehaviorSet {
                page_id: "page_home".into(),
                node_id: "btn_go".into(),
                event: "tap".into(),
                action: Some(BehaviorAction::Navigate {
                    page_id: "page_about".into(),
                }),
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert_eq!(
        b.ir()
            .node("btn_go")
            .unwrap()
            .events
            .get("tap")
            .map(String::as_str),
        Some("wf_go")
    );
    let wf = b
        .ir()
        .logic
        .workflows
        .iter()
        .find(|w| w.id == "wf_go")
        .unwrap();
    assert_eq!(wf.steps.len(), 1);
    assert_eq!(wf.steps[0].op, "navigate");
    assert_eq!(wf.steps[0].params.get("pageId"), Some(&json!("page_about")));
    assert!(wf.title.contains("درباره"));

    // Change to addToCart -> needs cart states -> fails atomically (no cartItems in minimal project)
    let before = b.ir().clone();
    let err = b
        .apply_transaction(
            &tx(
                Actor::Human,
                "سبد",
                vec![Command::BehaviorSet {
                    page_id: "page_home".into(),
                    node_id: "btn_go".into(),
                    event: "tap".into(),
                    action: Some(BehaviorAction::AddToCart { product_id: None }),
                }],
            ),
            confirmed(),
        )
        .unwrap_err();
    assert!(matches!(err, BusError::InvalidAfterCommand { .. }));
    assert_eq!(b.ir(), &before);

    // Remove behavior -> event and orphan workflow removed
    b.apply_transaction(
        &tx(
            Actor::Human,
            "حذف رفتار",
            vec![Command::BehaviorSet {
                page_id: "page_home".into(),
                node_id: "btn_go".into(),
                event: "tap".into(),
                action: None,
            }],
        ),
        confirmed(),
    )
    .unwrap();
    assert!(b.ir().node("btn_go").unwrap().events.is_empty());
    assert!(b.ir().logic.workflows.iter().all(|w| w.id != "wf_go"));
    assert!(validate(b.ir()).is_ok());
}

#[test]
fn diff_is_empty_only_when_ir_is_same_and_marks_changes() {
    let mut b = bus();
    let fp = b.ir().fingerprint();
    assert!(diff_ir(b.ir(), &minimal_project()).is_empty());
    b.apply_transaction(
        &tx(
            Actor::Human,
            "تغییر رنگ",
            vec![prop_set("color", json!("primary"))],
        ),
        confirmed(),
    )
    .unwrap();
    assert_ne!(fp, b.ir().fingerprint());
    // preview of a no-op still returns empty diff (setting same value)
    let preview = b
        .preview(&tx(
            Actor::Human,
            "بی‌اثر",
            vec![prop_set("color", json!("primary"))],
        ))
        .unwrap();
    assert!(preview.diff.is_empty());
    assert!(!preview.requires_confirmation);
}

#[derive(Debug, Clone)]
struct Step {
    kind: u8,
    text: String,
    extra: bool,
}

prop_compose! {
    fn arb_step()
        (kind in 0u8..11u8, text in "[A-Za-z0-9 _-]{0,12}", extra in any::<bool>())
        -> Step { Step { kind, text, extra } }
}

fn command_from_step(step: &Step) -> Command {
    let safe_word = if step.text.is_empty() {
        "متن".to_string()
    } else {
        step.text.clone()
    };
    match step.kind {
        0 => Command::TextSet {
            key: "home.title".into(),
            value: format!("سلام {safe_word}"),
            locale: None,
        },
        1 => Command::ComponentPropSet {
            page_id: "page_home".into(),
            node_id: "txt_title".into(),
            key: "color".into(),
            value: json!(if step.extra { "primary" } else { "ink" }),
        },
        2 => Command::ThemeTokenSet {
            token: "primary".into(),
            value: if step.extra { "#0f5a48" } else { "#17654f" }.into(),
            mode: Some("light".into()),
        },
        3 => Command::ThemeModeSet {
            mode: if step.extra { "dark" } else { "light" }.into(),
        },
        4 => Command::AppSettingsSet {
            name_fa: Some(format!("برنامه {safe_word}")),
            name_en: None,
            version_name: None,
        },
        5 => Command::ComponentPropSet {
            page_id: "page_home".into(),
            node_id: "txt_title".into(),
            key: "fontSize".into(),
            value: json!(if step.extra { "lg" } else { "sm" }),
        },
        6 => Command::ComponentPropSet {
            page_id: "page_home".into(),
            node_id: "btn_go".into(),
            key: "style".into(),
            value: json!(if step.extra { "secondary" } else { "primary" }),
        },
        7 => Command::ComponentPropSet {
            page_id: "page_home".into(),
            node_id: "txt_title".into(),
            key: "color".into(),
            value: json!(if step.extra { "#ff0000" } else { "success" }),
        },
        8 => Command::ComponentPropSet {
            page_id: "page_home".into(),
            node_id: "missing_node".into(),
            key: "color".into(),
            value: json!("primary"),
        },
        9 => Command::ComponentRemove {
            page_id: "page_home".into(),
            node_id: "txt_title".into(),
        },
        _ => Command::ComponentPropSet {
            page_id: "page_home".into(),
            node_id: "txt_title".into(),
            key: "weight".into(),
            value: json!(if step.extra { "bold" } else { "medium" }),
        },
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(256))]
    #[test]
    fn random_transaction_sequences_keep_invariants(
        steps in prop::collection::vec(arb_step(), 1..5),
        confirmed_flag in any::<bool>(),
        agent in any::<bool>(),
    ) {
        let mut b = bus();
        for step in &steps {
            let before = b.ir().clone();
            let before_fp = before.fingerprint();
            let undo_before = b.undo_depth();
            let actor = if agent { Actor::Agent } else { Actor::Human };
            let t = Transaction::new(
                format!("آزمون {}", step.text),
                actor,
                vec![command_from_step(step)],
            );
            let res = b.apply_transaction(&t, ExecuteOptions { confirmed: confirmed_flag });
            match res {
                Ok(r) => {
                    prop_assert!(validate(b.ir()).is_ok());
                    if r.ir_fingerprint != before_fp {
                        prop_assert!(!r.diff.is_empty());
                    }
                    prop_assert_eq!(b.undo_depth(), undo_before + 1);
                    let after_fp = b.ir().fingerprint();
                    let undone = b.undo(Actor::Human).unwrap();
                    prop_assert_eq!(&undone.ir_fingerprint, &before_fp);
                    prop_assert_eq!(b.ir(), &before);
                    let redone = b.redo(Actor::Human).unwrap();
                    prop_assert_eq!(&redone.ir_fingerprint, &after_fp);
                }
                Err(_) => {
                    prop_assert_eq!(b.ir(), &before);
                    prop_assert_eq!(b.ir().fingerprint(), before_fp);
                    prop_assert_eq!(b.undo_depth(), undo_before);
                }
            }
            prop_assert!(validate(b.ir()).is_ok());
            let log_dump = format!("{:?}", b.log());
            prop_assert!(!log_dump.contains("PRIVATE KEY"));
            prop_assert!(!log_dump.contains("BEGIN OPENSSH"));
        }
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(256))]
    #[test]
    fn failed_transaction_never_changes_ir(text in "[A-Za-z0-9]{0,10}") {
        let mut b = bus();
        let before = b.ir().clone();
        let commands = vec![
            Command::ThemeModeSet { mode: "dark".into() },
            Command::TextSet {
                key: "home.title".into(),
                value: format!("متن {text}"),
                locale: None,
            },
            Command::ComponentPropSet {
                page_id: "page_home".into(),
                node_id: "txt_title".into(),
                key: "color".into(),
                value: json!("#badbad"),
            },
        ];
        let t = Transaction::new(format!("خراب {text}"), Actor::Agent, commands);
        let res = b.apply_transaction(&t, confirmed());
        prop_assert!(res.is_err());
        prop_assert_eq!(b.ir(), &before);
        prop_assert_eq!(b.undo_depth(), 0);
        prop_assert_eq!(b.redo_depth(), 0);
    }
}
