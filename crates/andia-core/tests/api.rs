use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::ir::ApiConnector;
use andia_core::validation::validate;
use proptest::prelude::*;
use std::collections::BTreeMap;

fn connector(id: &str) -> ApiConnector {
    ApiConnector {
        id: id.into(),
        name: "کالاها".into(),
        base_url: "https://api.example.com".into(),
        method: "GET".into(),
        path: "/products".into(),
        headers: BTreeMap::new(),
        response_path: Some("data".into()),
        table_id: None,
        cache_ttl_secs: 60,
        offline_queue: true,
        conflict_policy: "latest".into(),
        vault_key: Some("api_token".into()),
    }
}

fn apply(bus: &mut CommandBus, cmd: Command) -> Result<(), String> {
    let tx = Transaction::new("api", Actor::Human, vec![cmd]);
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[test]
fn contract_api_connector_commands() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    apply(
        &mut bus,
        Command::ApiConnectorSet {
            connector: connector("api_1"),
        },
    )
    .unwrap();
    validate(bus.ir()).expect("api valid");
    assert_eq!(bus.ir().api.as_ref().unwrap().connectors.len(), 1);
    assert!(apply(
        &mut bus,
        Command::ApiConnectorSet {
            connector: connector("api_2").clone_with_bad()
        }
    )
    .is_err());
    apply(&mut bus, Command::ApiConnectorRemove { id: "api_1".into() }).unwrap();
    assert!(bus.ir().api.as_ref().unwrap().connectors.is_empty());
    assert!(apply(&mut bus, Command::ApiConnectorRemove { id: "api_1".into() }).is_err());
}

trait BadConnector {
    fn clone_with_bad(&self) -> ApiConnector;
}
impl BadConnector for ApiConnector {
    fn clone_with_bad(&self) -> ApiConnector {
        let mut c = self.clone();
        c.base_url = "ftp://nope".into();
        c
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]
    #[test]
    fn property_api_connectors_validate(i in 0usize..512) {
        let mut bus = CommandBus::new(minimal_project()).unwrap();
        let methods = ["GET", "POST", "PUT", "DELETE", "PATCH"];
        let policies = ["serverWins", "clientWins", "latest"];
        let mut c = connector(&format!("api_{i}"));
        c.method = methods[i % methods.len()].into();
        c.conflict_policy = policies[i % policies.len()].into();
        c.base_url = if i % 2 == 0 { "https://api.example.com".into() } else { "http://localhost:8080".into() };
        c.table_id = if i % 2 == 0 { Some("missing".into()) } else { None };
        let res = apply(&mut bus, Command::ApiConnectorSet { connector: c });
        if i % 2 == 0 {
            prop_assert!(res.is_err());
        } else {
            prop_assert!(res.is_ok());
            prop_assert!(validate(bus.ir()).is_ok());
        }
    }
}
