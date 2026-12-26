use andia_core::build::map_gradle_error;

#[test]
fn contract_error_catalog_covers_memory_signing_and_unknown_with_human_messages() {
    let cases = [
        ("OutOfMemoryError Java heap space", "memory"),
        (
            "Keystore was tampered with, keystore password incorrect",
            "signing",
        ),
        ("jarsigner: signing failed", "signing"),
        ("totally unfamiliar failure xyz", "unknown"),
        (
            "e: file:///x/AppState.kt:4:1 Unresolved reference: x",
            "compile",
        ),
    ];
    for (raw, code) in cases {
        let mapped = map_gradle_error(raw);
        assert_eq!(mapped.code, code, "raw={raw}");
        assert!(
            !mapped.title.is_empty() && !mapped.simple.is_empty() && !mapped.where_hint.is_empty()
        );
        assert!(mapped
            .simple
            .chars()
            .any(|c| ('\u{0600}'..='\u{06FF}').contains(&c)));
    }
    let red = map_gradle_error("line\nAPI_KEY=secret-value\nso be it");
    assert!(!red.raw.contains("secret-value"));
}

#[test]
fn contract_error_mapping_never_echoes_secrets_and_always_has_fix_hint() {
    for i in 0..256 {
        let raw = format!(
            "Could not resolve lib {} \npassword=top-secret-{}\ntoken=abc{}",
            i, i, i
        );
        let mapped = map_gradle_error(&raw);
        assert!(!mapped.raw.contains(&format!("top-secret-{i}")));
        assert!(!mapped.raw.contains(&format!("abc{i}")));
        assert!(!mapped.where_hint.is_empty());
        assert!(!mapped.title.is_empty());
    }
}
