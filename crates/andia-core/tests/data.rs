use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::validation::validate;
use proptest::prelude::*;
use std::collections::BTreeMap;

fn apply(bus: &mut CommandBus, commands: Vec<Command>) -> Result<(), String> {
    let tx = Transaction::new("داده", Actor::Human, commands);
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[test]
fn contract_table_commands_and_sqlite_codegen() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    let table: andia_core::ir::DataTable = serde_json::from_value(serde_json::json!({
        "id": "t_items",
        "name": "items",
        "displayName": "کالاها",
        "columns": [
            {"id": "c_id", "name": "id", "dataType": "text", "displayName": "شناسه"},
            {"id": "c_name", "name": "name", "dataType": "text", "displayName": "نام"},
            {"id": "c_price", "name": "price", "dataType": "money", "displayName": "قیمت"}
        ],
        "rows": [{"id": "r1", "name": "کالای اول", "price": 1000}],
        "migration": {"version": 1, "steps": []}
    }))
    .unwrap();
    apply(
        &mut bus,
        vec![Command::TableSet {
            table: table.clone(),
        }],
    )
    .unwrap();
    let table_id = table.id.clone();
    let mut row = BTreeMap::new();
    row.insert("id".into(), serde_json::json!("row_new"));
    row.insert("name".into(), serde_json::json!("کالای تازه"));
    row.insert("price".into(), serde_json::json!(2500));
    for col in table.columns.iter().filter(|c| c.name != "id") {
        row.insert(
            col.name.clone(),
            match col.data_type.as_str() {
                "number" | "money" => serde_json::json!(1),
                "bool" => serde_json::json!(true),
                _ => serde_json::json!("نمونه"),
            },
        );
    }
    apply(
        &mut bus,
        vec![
            Command::TableRowSet {
                table_id: table_id.clone(),
                row,
            },
            Command::TableMigrationSet {
                table_id: table_id.clone(),
                version: 2,
                steps: vec!["افزودن ستون توضیح".into()],
            },
        ],
    )
    .unwrap();
    validate(bus.ir()).expect("data valid");
    let updated = bus
        .ir()
        .data
        .tables
        .iter()
        .find(|t| t.id == table_id)
        .unwrap();
    assert_eq!(updated.migration.version, 2);
    assert!(updated
        .rows
        .iter()
        .any(|r| r.get("id").and_then(|v| v.as_str()) == Some("row_new")));
    let project = andia_core::codegen::generate_android(bus.ir()).unwrap();
    let db = project
        .paths()
        .into_iter()
        .find(|p| p.ends_with("AndiaDatabase.kt"))
        .and_then(|p| project.file_text(p))
        .unwrap();
    assert!(db.contains("SQLiteOpenHelper"));
    assert!(db.contains("CREATE TABLE IF NOT EXISTS"));
    assert!(db.contains("INSERT OR REPLACE INTO"));
    assert!(db.contains("DB_VERSION = 2"));
    // حذف ردیف ناموجود رد می‌شود
    assert!(apply(
        &mut bus,
        vec![Command::TableRowRemove {
            table_id: table_id.clone(),
            row_id: "missing".into()
        }]
    )
    .is_err());
    // نسخه‌ی مساوی رد می‌شود
    assert!(apply(
        &mut bus,
        vec![Command::TableMigrationSet {
            table_id: table_id.clone(),
            version: 2,
            steps: vec!["x".into()]
        }]
    )
    .is_err());
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]
    #[test]
    fn property_table_row_set_roundtrip(name in "[a-zA-Z0-9 ]{1,20}", price in 0u32..500000) {
        let mut bus = CommandBus::new(minimal_project()).unwrap();
        let table: andia_core::ir::DataTable = serde_json::from_value(serde_json::json!({
            "id": "t_prop",
            "name": "props",
            "displayName": "آزمایش",
            "columns": [
                {"id": "c_id", "name": "id", "dataType": "text", "displayName": "شناسه"},
                {"id": "c_name", "name": "name", "dataType": "text", "displayName": "نام"},
                {"id": "c_price", "name": "price", "dataType": "money", "displayName": "قیمت"}
            ],
            "rows": [],
            "migration": {"version": 1, "steps": []}
        })).unwrap();
        apply(&mut bus, vec![Command::TableSet { table: table.clone() }]).unwrap();
        let mut row = BTreeMap::new();
        row.insert("id".into(), serde_json::json!("r_prop"));
        for col in table.columns.iter().filter(|c| c.name != "id") {
            row.insert(col.name.clone(), match col.data_type.as_str() {
                "number" | "money" => serde_json::json!(price),
                "bool" => serde_json::json!(true),
                _ => serde_json::json!(name),
            });
        }
        apply(&mut bus, vec![Command::TableRowSet { table_id: table.id.clone(), row }]).unwrap();
        let saved = bus.ir().data.tables.iter().find(|t| t.id == "t_prop").unwrap().rows.iter().find(|r| r.get("id").and_then(|v| v.as_str()) == Some("r_prop")).cloned();
        prop_assert!(saved.is_some());
    }
}
