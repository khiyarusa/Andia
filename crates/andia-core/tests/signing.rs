use andia_core::signing::{plan_keytool, redact_signing, verify_bundle_entries, KeystoreRequest};
use proptest::prelude::*;

fn valid_req() -> KeystoreRequest {
    KeystoreRequest {
        alias: "andia_release".into(),
        store_path: "/secure/andia-release.jks".into(),
        password: "Strong-Release-Pass-2026".into(),
        confirm_password: "Strong-Release-Pass-2026".into(),
        dname: "CN=Andia, O=Amin".into(),
        validity_days: 9125,
    }
}

#[test]
fn contract_keytool_plan_never_puts_password_in_args() {
    let req = valid_req();
    let plan = plan_keytool(&req).unwrap();
    assert!(!plan.password_in_args);
    assert!(plan
        .env_names
        .iter()
        .any(|v| v == "ANDIA_KEYSTORE_PASSWORD"));
    assert!(!plan.args.iter().any(|a| a.contains(&req.password)));
    assert!(plan.args.contains(&"-storepass:env".to_string()));
    let weak = KeystoreRequest {
        password: "password".into(),
        confirm_password: "password".into(),
        ..valid_req()
    };
    assert!(plan_keytool(&weak).is_err());
    let mismatch = KeystoreRequest {
        confirm_password: "another-strong-pass-1".into(),
        ..valid_req()
    };
    assert!(plan_keytool(&mismatch).is_err());
    let bad_path = KeystoreRequest {
        store_path: "../evil.jks".into(),
        ..valid_req()
    };
    assert!(plan_keytool(&bad_path).is_err());
}

#[test]
fn contract_bundle_verify_reports_missing_and_signed_state() {
    let entries: Vec<String> = vec![
        "base/manifest/AndroidManifest.xml".into(),
        "base/dex/classes.dex".into(),
        "base/res/layout/main.xml".into(),
    ];
    let ok = verify_bundle_entries(&entries, true);
    assert!(ok.ok && ok.has_manifest && ok.has_dex && ok.has_resources);
    assert!(ok.human.contains("آماده"));
    let unsigned = verify_bundle_entries(&entries, false);
    assert!(!unsigned.ok);
    assert!(unsigned.missing.contains(&"امضای معتبر".to_string()));
    let broken = verify_bundle_entries(&["base/manifest/AndroidManifest.xml".into()], true);
    assert!(!broken.ok);
    assert!(!broken.has_dex && !broken.has_resources);
    assert!(broken.human.contains("ناقص"));
}

#[test]
fn contract_redaction_hides_passwords_and_private_keys() {
    let secret = "Strong-Release-Pass-2026";
    let head = ["-----BEGIN", "PRIVATE KEY-----"].join(" ");
    let tail = ["-----END", "PRIVATE KEY-----"].join(" ");
    let text = format!("password={secret}\nstorePassword: {secret}\n{head}\nabc\n{tail}\nok line");
    let red = redact_signing(&text, &[secret]);
    assert!(!red.contains(secret));
    assert!(!red.contains("abc"));
    assert!(red.contains("ok line"));
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]
    #[test]
    fn property_512_keytool_never_leaks_generated_secret(
        alias in "[A-Za-z][A-Za-z0-9_-]{2,20}",
        secret in "[A-Za-z0-9!@#$%^&*_-]{12,40}",
        days in 365u32..36500,
    ) {
        let req = KeystoreRequest {
            alias,
            store_path: "/secure/gen.jks".into(),
            password: secret.clone(),
            confirm_password: secret.clone(),
            dname: "CN=Andia".into(),
            validity_days: days,
        };
        let Ok(plan) = plan_keytool(&req) else { return Ok(()); };
        prop_assert!(!plan.args.iter().any(|a| a == &secret));
        prop_assert!(!plan.password_in_args);
        let red = redact_signing(&format!("secret: {secret}"), &[&secret]);
        prop_assert!(!red.contains(&secret));
        let report = verify_bundle_entries(
            &[
                "base/manifest/AndroidManifest.xml".into(),
                "base/dex/classes.dex".into(),
                "base/res/values/strings.xml".into(),
            ],
            days % 2 == 0,
        );
        prop_assert_eq!(report.ok, days % 2 == 0);
        prop_assert!(!report.human.is_empty());
    }
}
