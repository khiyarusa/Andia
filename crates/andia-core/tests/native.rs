use andia_core::command::{Actor, Command, CommandBus, Transaction};
use andia_core::fixtures::minimal_project;
use andia_core::ir::{required_permissions, NativeCapability};
use andia_core::validation::validate;

fn cap(id: &str, kind: &str, enabled: bool) -> NativeCapability {
    NativeCapability {
        id: id.into(),
        kind: kind.into(),
        enabled,
        permissions: if enabled {
            required_permissions(kind)
                .unwrap_or(&[])
                .iter()
                .map(|s| s.to_string())
                .collect()
        } else {
            vec![]
        },
        reason: "برای کارکرد اپ لازم است".into(),
    }
}

fn apply(bus: &mut CommandBus, cmd: Command) -> Result<(), String> {
    let tx = Transaction::new("native", Actor::Human, vec![cmd]);
    bus.apply_transaction(&tx, andia_core::ExecuteOptions { confirmed: true })
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[test]
fn contract_native_capability_commands() {
    let mut bus = CommandBus::new(minimal_project()).unwrap();
    apply(
        &mut bus,
        Command::NativeCapabilitySet {
            capability: cap("c1", "camera", true),
        },
    )
    .unwrap();
    validate(bus.ir()).unwrap();
    assert!(bus.ir().native.capabilities.iter().any(|c| c.id == "c1"));
    apply(
        &mut bus,
        Command::NativeCapabilitySet {
            capability: cap("c1", "camera", false),
        },
    )
    .unwrap();
    validate(bus.ir()).unwrap();
    assert!(bus
        .ir()
        .native
        .capabilities
        .iter()
        .find(|c| c.id == "c1")
        .unwrap()
        .permissions
        .is_empty());
    let mut bad = cap("c2", "camera", true);
    bad.permissions.push("android.permission.READ_SMS".into());
    assert!(apply(&mut bus, Command::NativeCapabilitySet { capability: bad }).is_err());
    assert!(apply(
        &mut bus,
        Command::NativeCapabilityRemove { id: "c1".into() }
    )
    .is_ok());
    assert!(apply(
        &mut bus,
        Command::NativeCapabilityRemove { id: "c1".into() }
    )
    .is_err());
}
