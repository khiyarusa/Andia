use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::ir::AuthModel;
use andia_core::validation::validate;

fn auth(methods: Vec<&str>, ttl: u32) -> AuthModel {
    AuthModel {
        enabled: true,
        methods: methods.into_iter().map(str::to_string).collect(),
        session_ttl_mins: ttl,
        require_verified: false,
        user_id_column: "userId".into(),
    }
}

fn apply(bus: &mut CommandBus, cmd: Command) -> Result<(), String> {
    let tx = Transaction::new("auth", Actor::Human, vec![cmd]);
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[test]
fn contract_auth_commands_validate() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    apply(
        &mut bus,
        Command::AuthSet {
            auth: auth(vec!["phone", "email", "guest"], 60),
        },
    )
    .unwrap();
    validate(bus.ir()).expect("auth valid");
    assert_eq!(bus.ir().auth.as_ref().unwrap().methods.len(), 3);
    assert!(apply(
        &mut bus,
        Command::AuthSet {
            auth: auth(vec![], 60)
        }
    )
    .is_err());
    assert!(apply(
        &mut bus,
        Command::AuthSet {
            auth: auth(vec!["phone", "phone"], 60)
        }
    )
    .is_err());
    assert!(apply(
        &mut bus,
        Command::AuthSet {
            auth: auth(vec!["sms"], 60)
        }
    )
    .is_err());
    assert!(apply(
        &mut bus,
        Command::AuthSet {
            auth: auth(vec!["phone"], 2)
        }
    )
    .is_err());
    assert!(apply(
        &mut bus,
        Command::AuthSet {
            auth: auth(vec!["phone"], 20000)
        }
    )
    .is_err());
    let mut bad_col = auth(vec!["phone"], 60);
    bad_col.user_id_column = "1bad".into();
    assert!(apply(&mut bus, Command::AuthSet { auth: bad_col }).is_err());
    assert_eq!(bus.ir().auth.as_ref().unwrap().methods.len(), 3);
}

#[test]
fn property_auth_methods_validate_512() {
    let combos: [&[&str]; 7] = [
        &["phone"],
        &["email"],
        &["guest"],
        &["phone", "email"],
        &["phone", "guest"],
        &["email", "guest"],
        &["phone", "email", "guest"],
    ];
    for i in 0..512usize {
        let mut bus = CommandBus::new(minimal_project()).unwrap();
        let methods: Vec<&str> = combos[i % combos.len()].to_vec();
        let ttl = 5 + (i % 1000) as u32;
        apply(
            &mut bus,
            Command::AuthSet {
                auth: auth(methods, ttl),
            },
        )
        .unwrap();
        assert!(validate(bus.ir()).is_ok(), "case {i}");
    }
}
