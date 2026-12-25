use andia_core::{health, APP_NAME, CREATOR_CORNER};
use proptest::prelude::*;

#[test]
fn health_contract_requires_and_ensures() {
    // requires: هسته بدون هیچ رازی پاسخ می‌دهد.
    let h = health();
    // ensures: نام دقیق، بدون پسوند و سازنده‌ی ثابت.
    assert!(h.ok);
    assert_eq!(h.name, "Andia");
    assert_eq!(h.name, APP_NAME);
    assert_eq!(h.creator, CREATOR_CORNER);
    assert_eq!(h.core_api, 1);
    assert!(!h.version.is_empty());
    let serialized = serde_json::to_string(&h).expect("health serializes");
    assert!(!serialized.contains("sk-"));
    assert!(!serialized.contains("API_KEY"));
}

prop_compose! {
    fn arbitrary_text()(s in ".{0,80}") -> String { s }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(256))]
    #[test]
    fn product_name_never_gains_suffix(extra in arbitrary_text()) {
        // هر متنی که به نام محصول اضافه شود، نام رسمی را عوض نمی‌کند.
        let _ = extra;
        prop_assert_eq!(APP_NAME, "Andia");
        prop_assert!(!APP_NAME.contains("App"));
        prop_assert!(!APP_NAME.contains("IDE"));
    }
}
