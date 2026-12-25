use andia_core::fixtures::minimal_project;
use andia_core::template::{shop_template, SHOP_TEMPLATE_ID};
use andia_core::validation::validate;
use andia_core::{Actor, BusError, Command, CommandBus, ExecuteOptions, Transaction};
use serde_json::Value;

#[test]
fn shop_template_is_valid_complete_and_deterministic() {
    let ir = shop_template();
    if let Err(issues) = validate(&ir) {
        panic!("shop template invalid: {issues:#?}");
    }
    assert_eq!(ir.pages.len(), 5);
    let routes: Vec<&str> = ir.pages.iter().map(|p| p.route.as_str()).collect();
    assert_eq!(
        routes,
        vec!["/", "/products", "/product", "/cart", "/order"]
    );
    let products = ir
        .data
        .tables
        .iter()
        .find(|t| t.id == "t_products")
        .expect("products table");
    assert_eq!(products.rows.len(), 6);
    assert!(ir.data.tables.iter().any(|t| t.id == "t_orders"));
    assert_eq!(ir.assets.len(), 6);
    assert_eq!(ir.logic.workflows.len(), 10);
    assert_eq!(ir.logic.validations.len(), 6);
    assert!(ir.native.capabilities.iter().any(|c| c.kind == "share"));
    assert_eq!(ir.output.output_type, "apk");
    assert_eq!(ir.output.signing, "debug");

    // deterministic: two builds are byte-identical
    let a = ir.to_json_pretty().unwrap();
    let b = shop_template().to_json_pretty().unwrap();
    assert_eq!(a, b);

    // committed generated JSON is in sync with Rust template
    let committed = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../src/generated/shop-template.json"
    ))
    .expect("generated shop-template.json exists");
    let committed_value: Value = serde_json::from_str(&committed).unwrap();
    let built_value: Value = serde_json::from_str(&a).unwrap();
    assert_eq!(committed_value, built_value);
}

#[test]
fn template_apply_requires_confirmation_and_is_undoable() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    let before = bus.ir().clone();
    let tx = Transaction::new(
        "اعمال قالب فروشگاه",
        Actor::Human,
        vec![Command::TemplateApply {
            template: SHOP_TEMPLATE_ID.into(),
        }],
    );
    let err = bus
        .apply_transaction(&tx, ExecuteOptions::default())
        .unwrap_err();
    match err {
        BusError::ConfirmationRequired { reasons, diff, .. } => {
            assert!(reasons.iter().any(|r| r.contains("فروشگاه کوچک")));
            assert!(!diff.is_empty());
        }
        other => panic!("expected confirmation, got {other:?}"),
    }
    assert_eq!(bus.ir(), &before);

    let tx_agent = Transaction::new(
        "اعمال قالب فروشگاه",
        Actor::Agent,
        vec![Command::TemplateApply {
            template: SHOP_TEMPLATE_ID.into(),
        }],
    );
    let res = bus
        .apply_transaction(&tx_agent, ExecuteOptions { confirmed: true })
        .unwrap();
    assert!(res.auto_checkpoint.is_some());
    assert_eq!(bus.ir().pages.len(), 5);
    assert_eq!(
        bus.ir().to_json_pretty().unwrap(),
        shop_template().to_json_pretty().unwrap()
    );

    bus.undo(Actor::Human).unwrap();
    assert_eq!(bus.ir(), &before);
    assert!(validate(bus.ir()).is_ok());

    let err = bus
        .apply_transaction(
            &Transaction::new(
                "قالب ناشناخته",
                Actor::Human,
                vec![Command::TemplateApply {
                    template: "nope".into(),
                }],
            ),
            ExecuteOptions { confirmed: true },
        )
        .unwrap_err();
    assert!(matches!(err, BusError::Precondition { code, .. } if code == "template.unknown"));
}
