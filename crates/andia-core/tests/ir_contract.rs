use andia_core::fixtures::minimal_project;
use andia_core::ir::*;
use andia_core::migrate::migrate_value;
use andia_core::validation::validate;
use proptest::prelude::*;
use serde_json::json;
use std::collections::BTreeMap;

fn codes(ir: &ProjectIr) -> Vec<String> {
    validate(ir)
        .err()
        .unwrap_or_default()
        .into_iter()
        .map(|i| i.code)
        .collect()
}

fn assert_code(ir: &ProjectIr, expected: &str) {
    let found = codes(ir);
    assert!(
        found.contains(&expected.to_string()),
        "expected issue {expected}, got {found:?}"
    );
}

#[test]
fn minimal_project_is_valid() {
    let ir = minimal_project();
    if let Err(issues) = validate(&ir) {
        panic!("minimal project invalid: {issues:#?}");
    }
    let text = ir.to_json_pretty().unwrap();
    let parsed = andia_core::parse_and_validate(&text).expect("valid roundtrip");
    assert_eq!(parsed, ir);
}

#[test]
fn preview_demo_project_is_valid() {
    let ir = andia_core::fixtures::preview_demo_project();
    if let Err(issues) = validate(&ir) {
        panic!("demo project invalid: {issues:#?}");
    }
    let text = ir.to_json_pretty().unwrap();
    let parsed = andia_core::parse_and_validate(&text).expect("valid demo roundtrip");
    assert_eq!(parsed, ir);
    assert_eq!(ir.pages.len(), 3);
    assert_eq!(ir.data.tables[0].rows.len(), 3);
}

#[test]
fn validation_requires_and_ensures_matrix() {
    let mut cases = 0;

    // 1. schema version
    let mut ir = minimal_project();
    ir.schema_version = 99;
    assert_code(&ir, "schema.unsupported");
    cases += 1;

    // 2. duplicate page id
    let mut ir = minimal_project();
    let p = ir.pages[0].clone();
    ir.pages.push(p);
    assert_code(&ir, "page.duplicateId");
    cases += 1;

    // 3. duplicate node id
    let mut ir = minimal_project();
    let child = ir.pages[0].root.children[0].clone();
    ir.pages[0].root.children.push(child);
    assert_code(&ir, "node.duplicateId");
    cases += 1;

    // 4. broken start page
    let mut ir = minimal_project();
    ir.app.start_page_id = "missing".into();
    assert_code(&ir, "app.startPageBroken");
    cases += 1;

    // 5. invalid package id
    let mut ir = minimal_project();
    ir.app.package_id = "Bad-package".into();
    assert_code(&ir, "app.packageId");
    cases += 1;

    // 6. broken event workflow ref
    let mut ir = minimal_project();
    ir.pages[0].root.children[1]
        .events
        .insert("tap".into(), "wf_missing".into());
    assert_code(&ir, "event.workflowBroken");
    cases += 1;

    // 7. missing i18n key
    let mut ir = minimal_project();
    ir.i18n.strings.get_mut("fa").unwrap().remove("home.cta");
    assert_code(&ir, "i18n.missingKey");
    cases += 1;

    // 8. raw hex color
    let mut ir = minimal_project();
    ir.pages[0].root.children[0]
        .props
        .insert("color".into(), json!("#ff0000"));
    assert_code(&ir, "color.notToken");
    cases += 1;

    // 9. unknown color token
    let mut ir = minimal_project();
    ir.pages[0].root.children[0]
        .props
        .insert("color".into(), json!("neon"));
    assert_code(&ir, "color.unknownToken");
    cases += 1;

    // 10. unknown spacing token
    let mut ir = minimal_project();
    ir.pages[0]
        .root
        .props
        .insert("padding".into(), json!("huge"));
    assert_code(&ir, "prop.tokenUnknown");
    cases += 1;

    // 11. visibleWhen broken state
    let mut ir = minimal_project();
    ir.pages[0].root.children[0].props.insert(
        "visibleWhen".into(),
        json!({"state": "nope", "equals": true}),
    );
    assert_code(&ir, "visibleWhen.stateBroken");
    cases += 1;

    // 12. unknown component kind
    let mut ir = minimal_project();
    ir.pages[0].root.children[0].kind = "Magic".into();
    assert_code(&ir, "node.unknownKind");
    cases += 1;

    // 13. text without key
    let mut ir = minimal_project();
    ir.pages[0].root.children[0].props.remove("textKey");
    assert_code(&ir, "text.missing");
    cases += 1;

    // 14. bind outside list
    let mut ir = minimal_project();
    let node = &mut ir.pages[0].root.children[0];
    node.props.remove("textKey");
    node.props.insert("bind".into(), json!("name"));
    assert_code(&ir, "binding.outsideList");
    cases += 1;

    // 15. button without label
    let mut ir = minimal_project();
    ir.pages[0].root.children[1].props.remove("labelKey");
    assert_code(&ir, "button.label");
    cases += 1;

    // 16. text field broken state
    let mut ir = minimal_project();
    let field = Node {
        id: "field_name".into(),
        kind: "TextField".into(),
        name: None,
        props: BTreeMap::from([
            ("labelKey".into(), json!("home.title")),
            ("stateKey".into(), json!("orderName")),
            ("keyboard".into(), json!("text")),
        ]),
        children: vec![],
        events: BTreeMap::new(),
    };
    ir.pages[0].root.children.push(field);
    assert_code(&ir, "field.stateBroken");
    cases += 1;

    // 17. list template missing
    let mut ir = minimal_project();
    let list = Node {
        id: "list_x".into(),
        kind: "List".into(),
        name: None,
        props: BTreeMap::from([("dataSource".into(), json!("t_products"))]),
        children: vec![],
        events: BTreeMap::new(),
    };
    ir.pages[0].root.children.push(list);
    assert_code(&ir, "list.dataSourceBroken");
    assert_code(&ir, "list.template");
    cases += 2;

    // 18. image broken asset
    let mut ir = minimal_project();
    let image = Node {
        id: "img_x".into(),
        kind: "Image".into(),
        name: None,
        props: BTreeMap::from([
            ("assetId".into(), json!("asset_missing")),
            ("altKey".into(), json!("home.title")),
        ]),
        children: vec![],
        events: BTreeMap::new(),
    };
    ir.pages[0].root.children.push(image);
    assert_code(&ir, "image.assetBroken");
    cases += 1;

    // 19. unknown workflow op
    let mut ir = minimal_project();
    ir.logic.workflows[0].steps[0].op = "rm_rf".into();
    assert_code(&ir, "workflow.op");
    cases += 1;

    // 20. navigate broken page
    let mut ir = minimal_project();
    ir.logic.workflows[0].steps[0]
        .params
        .insert("pageId".into(), json!("missing"));
    assert_code(&ir, "step.pageBroken");
    cases += 1;

    // 21. state.set type mismatch
    let mut ir = minimal_project();
    ir.logic.app_state.push(StateVar {
        id: "st_1".into(),
        name: "count".into(),
        kind: "number".into(),
        initial: json!(0),
    });
    ir.logic.workflows[0].steps.push(WorkflowStep {
        op: "state.set".into(),
        params: BTreeMap::from([
            ("name".into(), json!("count")),
            ("value".into(), json!("not-number")),
        ]),
    });
    assert_code(&ir, "step.typeMismatch");
    cases += 1;

    // 22. cart op without cart state
    let mut ir = minimal_project();
    ir.logic.workflows[0].steps.push(WorkflowStep {
        op: "cart.add".into(),
        params: BTreeMap::new(),
    });
    assert_code(&ir, "step.stateBroken");
    cases += 1;

    // 23. workflow call cycle
    let mut ir = minimal_project();
    ir.logic.workflows.push(Workflow {
        id: "wf_a".into(),
        title: "الف".into(),
        trigger: "init".into(),
        source_id: None,
        steps: vec![WorkflowStep {
            op: "workflow.call".into(),
            params: BTreeMap::from([("workflowId".into(), json!("wf_b"))]),
        }],
    });
    ir.logic.workflows.push(Workflow {
        id: "wf_b".into(),
        title: "ب".into(),
        trigger: "init".into(),
        source_id: None,
        steps: vec![WorkflowStep {
            op: "workflow.call".into(),
            params: BTreeMap::from([("workflowId".into(), json!("wf_a"))]),
        }],
    });
    assert_code(&ir, "workflow.cycle");
    cases += 1;

    // 24. validation field broken
    let mut ir = minimal_project();
    ir.logic.validations.push(ValidationRule {
        id: "val_1".into(),
        field_id: "missing_field".into(),
        rule: "required".into(),
        message: "این را بنویس".into(),
        param: None,
    });
    assert_code(&ir, "validation.fieldBroken");
    cases += 1;

    // 25. native permission extra
    let mut ir = minimal_project();
    ir.native.capabilities.push(NativeCapability {
        id: "cap_cam".into(),
        kind: "camera".into(),
        enabled: true,
        permissions: vec![
            "android.permission.CAMERA".into(),
            "android.permission.INTERNET".into(),
        ],
        reason: "برای عکس گرفتن".into(),
    });
    assert_code(&ir, "native.permissionMismatch");
    cases += 1;

    // 26. permission without capability
    let mut ir = minimal_project();
    ir.native.capabilities.push(NativeCapability {
        id: "cap_cam".into(),
        kind: "camera".into(),
        enabled: false,
        permissions: vec!["android.permission.CAMERA".into()],
        reason: "خاموش".into(),
    });
    assert_code(&ir, "native.permissionWithoutCapability");
    cases += 1;

    // 27. unknown native kind
    let mut ir = minimal_project();
    ir.native.capabilities.push(NativeCapability {
        id: "cap_x".into(),
        kind: "teleport".into(),
        enabled: true,
        permissions: vec![],
        reason: "جادو".into(),
    });
    assert_code(&ir, "native.unknownKind");
    cases += 1;

    // 28. missing translation
    let mut ir = minimal_project();
    ir.i18n.locales.push(Locale {
        code: "en".into(),
        name: "English".into(),
        dir: "ltr".into(),
    });
    ir.i18n.strings.insert(
        "en".into(),
        BTreeMap::from([("nav.home".into(), "Home".into())]),
    );
    assert_code(&ir, "i18n.missingTranslation");
    cases += 1;

    // 29. row type mismatch and duplicate row id
    let mut ir = minimal_project();
    ir.data.tables.push(DataTable {
        id: "t_products".into(),
        name: "products".into(),
        display_name: "کالاها".into(),
        columns: vec![
            DataColumn {
                id: "c_id".into(),
                name: "id".into(),
                data_type: "text".into(),
                display_name: "شناسه".into(),
                relation_table_id: None,
            },
            DataColumn {
                id: "c_price".into(),
                name: "price".into(),
                data_type: "money".into(),
                display_name: "قیمت".into(),
                relation_table_id: None,
            },
        ],
        rows: vec![
            BTreeMap::from([("id".into(), json!("p1")), ("price".into(), json!("گران"))]),
            BTreeMap::from([("id".into(), json!("p1")), ("price".into(), json!(1000))]),
        ],
        migration: Migration::default(),
    });
    assert_code(&ir, "row.type");
    assert_code(&ir, "row.duplicateId");
    cases += 2;

    // 30. relation cycle
    let mut ir = minimal_project();
    let mk_table = |id: &str, target: &str| DataTable {
        id: id.into(),
        name: id.into(),
        display_name: id.into(),
        columns: vec![
            DataColumn {
                id: format!("{id}_id"),
                name: "id".into(),
                data_type: "text".into(),
                display_name: "شناسه".into(),
                relation_table_id: None,
            },
            DataColumn {
                id: format!("{id}_rel"),
                name: "rel".into(),
                data_type: "relation".into(),
                display_name: "رابط".into(),
                relation_table_id: Some(target.into()),
            },
        ],
        rows: vec![],
        migration: Migration::default(),
    };
    ir.data.tables.push(mk_table("t_a", "t_b"));
    ir.data.tables.push(mk_table("t_b", "t_a"));
    assert_code(&ir, "data.relationCycle");
    cases += 1;

    // 31. asset path and hash
    let mut ir = minimal_project();
    ir.assets.push(Asset {
        id: "asset_1".into(),
        name: "تصویر".into(),
        kind: "image".into(),
        path: "../secret.png".into(),
        width: 10,
        height: 10,
        size_bytes: 100,
        sha256: "xyz".into(),
    });
    assert_code(&ir, "asset.path");
    assert_code(&ir, "asset.sha256");
    cases += 2;

    // 32. output invalid
    let mut ir = minimal_project();
    ir.output.output_type = "ipa".into();
    assert_code(&ir, "output.type");
    cases += 1;

    // 33. theme low contrast
    let mut ir = minimal_project();
    ir.theme.colors.light.insert("ink".into(), "#f0f0f0".into());
    assert_code(&ir, "theme.contrast");
    cases += 1;

    // 34. secrets in text and prop key
    let mut ir = minimal_project();
    let fake = format!("sk-{}", "a".repeat(24));
    ir.i18n
        .strings
        .get_mut("fa")
        .unwrap()
        .insert("home.title".into(), format!("متن {fake}"));
    assert_code(&ir, "secret.pattern");
    cases += 1;
    let mut ir = minimal_project();
    ir.pages[0]
        .root
        .props
        .insert("apiKey".into(), json!("not-empty"));
    assert_code(&ir, "secret.forbiddenKey");
    cases += 1;

    // 35. broken form
    let mut ir = minimal_project();
    ir.pages[0].root.children.push(Node {
        id: "form_1".into(),
        kind: "Form".into(),
        name: None,
        props: BTreeMap::from([
            ("submitWorkflowId".into(), json!("wf_missing")),
            ("submitLabelKey".into(), json!("home.cta")),
        ]),
        children: vec![],
        events: BTreeMap::new(),
    });
    assert_code(&ir, "form.empty");
    assert_code(&ir, "form.submitBroken");
    cases += 2;

    assert!(
        cases >= 40,
        "matrix should cover at least 40 checks, got {cases}"
    );
}

#[test]
fn v0_migration_is_pure_and_preserves_data() {
    let legacy = json!({
        "schemaVersion": 0,
        "name": "فروشگاه قدیمی",
        "package": "ir.andia.legacy",
        "version": "2.1",
        "versionCode": 5,
        "screens": [{
            "id": "page_home",
            "route": "/",
            "title": "خانه",
            "root": {
                "id": "root_home",
                "type": "Column",
                "props": {"padding": "lg"},
                "children": []
            }
        }],
        "data": {
            "tables": [{
                "id": "t_notes",
                "name": "notes",
                "displayName": "یادداشت‌ها",
                "columns": [
                    {"id": "c_id", "name": "id", "dataType": "text", "displayName": "شناسه"},
                    {"id": "c_title", "name": "title", "dataType": "text", "displayName": "عنوان"}
                ],
                "rows": [{"id": "n1", "title": "یادداشت اول"}]
            }]
        }
    });
    let ir = migrate_value(legacy).expect("v0 migrates");
    assert_eq!(ir.schema_version, 1);
    assert_eq!(ir.app.name_fa, "فروشگاه قدیمی");
    assert_eq!(ir.app.package_id, "ir.andia.legacy");
    assert_eq!(ir.app.version_name, "2.1");
    assert_eq!(ir.pages.len(), 1);
    assert_eq!(ir.pages[0].id, "page_home");
    assert_eq!(ir.pages[0].root.id, "root_home");
    assert_eq!(ir.data.tables[0].rows[0]["title"], json!("یادداشت اول"));
    assert!(validate(&ir).is_ok(), "{:#?}", validate(&ir).err());

    // unknown field must not be silently dropped
    let unknown = json!({
        "schemaVersion": 0,
        "name": "x",
        "package": "a.b",
        "screens": [],
        "mystery": {"keep": true}
    });
    let err = migrate_value(unknown).unwrap_err();
    assert!(err.iter().any(|i| i.code == "migration.unknownField"));

    // unsupported future version
    let future = json!({"schemaVersion": 99});
    let err = migrate_value(future).unwrap_err();
    assert!(err.iter().any(|i| i.code == "schema.unsupported"));
}

prop_compose! {
    fn arb_patch()
        (title in ".*",
         label in ".*",
         n in -10_000i64..10_000i64,
         flag in any::<bool>(),
         extras in prop::collection::vec(any::<i64>(), 0..6))
        -> (String, String, i64, bool, Vec<i64>) {
        (title, label, n, flag, extras)
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(1024))]
    #[test]
    fn ir_roundtrip_is_lossless((title, label, n, flag, extras) in arb_patch()) {
        let mut ir = minimal_project();
        ir.pages[0].title = title.clone();
        ir.pages[0].root.props.insert("extraNumber".into(), json!(n));
        ir.pages[0].root.props.insert("extraFlag".into(), json!(flag));
        ir.pages[0].root.props.insert("extraList".into(), json!(extras));
        if let Some(fa) = ir.i18n.strings.get_mut("fa") {
            fa.insert("home.title".into(), label);
        }
        let text = serde_json::to_string(&ir).unwrap();
        let back: ProjectIr = serde_json::from_str(&text).unwrap();
        prop_assert_eq!(back, ir);
        // roundtrip does not sneak a secret into the IR text
        prop_assert!(!text.contains("BEGIN PRIVATE KEY"));
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]
    #[test]
    fn validation_is_serialization_invariant(idx in 0usize..12, s in ".{0,24}") {
        let mut ir = minimal_project();
        match idx {
            0 => ir.app.name_fa = s,
            1 => ir.pages[0].title = s,
            2 => ir.pages[0].route = s,
            3 => ir.pages[0].root.children[0].kind = s,
            4 => { ir.pages[0].root.children[1].events.insert("tap".into(), s); }
            5 => { ir.i18n.strings.get_mut("fa").unwrap().insert("home.cta".into(), s); }
            6 => { ir.pages[0].root.props.insert("color".into(), json!(s)); }
            7 => { ir.output.output_type = s; }
            8 => ir.app.package_id = format!("ir.andia.{s}"),
            9 => ir.navigation.start_page_id = s,
            10 => ir.pages[0].title_key = Some(s),
            _ => { ir.app.version_name = s; }
        }
        let direct = codes(&ir);
        let text = serde_json::to_string(&ir).unwrap();
        let back: ProjectIr = serde_json::from_str(&text).unwrap();
        prop_assert_eq!(codes(&back), direct);
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(256))]
    #[test]
    fn random_safe_text_never_triggers_secret_issue(s in "[a-z0-9 _-]{0,60}") {
        prop_assume!(!s.contains("sk-") && !s.contains("PRIVATE KEY"));
        let mut ir = minimal_project();
        ir.app.name_en = s.clone();
        let found = codes(&ir);
        prop_assert!(!found.iter().any(|c| c.starts_with("secret.")));
    }
}
