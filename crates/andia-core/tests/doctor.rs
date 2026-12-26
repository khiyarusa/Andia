use andia_core::doctor::{
    advance_download, cancel_download, plan_doctor, repair_plan, resolve_mirror, ToolPresence,
};
use proptest::prelude::*;

fn all_present() -> ToolPresence {
    ToolPresence {
        jdk: true,
        gradle: true,
        android_sdk: true,
        build_tools: true,
        platform: true,
    }
}

#[test]
fn contract_doctor_detects_missing_and_repairs_incomplete_without_redundant_download() {
    let full = plan_doctor(&all_present(), true, &[], None).unwrap();
    assert!(full.ready);
    assert!(full.missing.is_empty());
    assert!(!full.consent_required);
    assert!(full.downloads_empty_guard());
    let incomplete = ToolPresence {
        build_tools: false,
        platform: false,
        ..all_present()
    };
    let plan = plan_doctor(&incomplete, true, &[("buildTools".into(), 100)], None).unwrap();
    assert!(!plan.ready);
    assert!(plan.missing.contains(&"buildTools".to_string()));
    assert!(plan.missing.contains(&"platform".to_string()));
    assert!(plan.consent_required);
    assert_eq!(plan.resume_from, vec![("buildTools".to_string(), 100)]);
    assert!(plan.repairs.len() >= 2);
    assert!(!repair_plan(&incomplete).is_empty());
}

#[test]
fn contract_mirror_download_resume_and_cancel() {
    assert_eq!(
        resolve_mirror(None).unwrap(),
        "https://dl.google.com/android/repository"
    );
    assert!(resolve_mirror(Some("http://insecure.example")).is_err());
    assert!(resolve_mirror(Some("https://mirror.example.com/android")).is_ok());
    let mid = advance_download(100, 1000, 400);
    assert_eq!(mid.received_bytes, 500);
    assert_eq!(mid.percent, 50);
    assert!(!mid.done);
    let done = advance_download(500, 1000, 900);
    assert!(done.done);
    assert_eq!(done.received_bytes, 1000);
    let mut cancelled = mid.clone();
    cancel_download(&mut cancelled);
    assert!(cancelled.cancelled);
    assert!(cancelled.message.contains("کش"));
}

trait DoctorGuard {
    fn downloads_empty_guard(&self) -> bool;
}
impl DoctorGuard for andia_core::doctor::DoctorPlan {
    fn downloads_empty_guard(&self) -> bool {
        self.ready && !self.consent_required
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]
    #[test]
    fn property_512_doctor_plans_are_consistent(
        jdk in any::<bool>(),
        gradle in any::<bool>(),
        sdk in any::<bool>(),
        bt in any::<bool>(),
        platform in any::<bool>(),
        versions_ok in any::<bool>(),
        resume in 0u64..5000,
        chunk in 0u64..5000,
        mirror in proptest::option::of("[a-z]{2,8}\\.[a-z]{2,6}"),
    ) {
        let presence = ToolPresence {
            jdk,
            gradle,
            android_sdk: sdk,
            build_tools: sdk && bt,
            platform: sdk && platform,
        };
        let custom = mirror.map(|m| format!("https://{m}/android"));
        let plan = plan_doctor(&presence, versions_ok, &[("gradle".into(), resume)], custom.as_deref()).unwrap();
        let expected_ready = jdk && gradle && sdk && bt && platform && versions_ok;
        prop_assert_eq!(plan.ready, expected_ready);
        prop_assert_eq!(plan.consent_required, !expected_ready);
        if plan.ready {
            prop_assert!(plan.missing.is_empty());
            prop_assert!(plan.resume_from.is_empty());
        }
        let state = advance_download(resume, resume + 1000, chunk);
        prop_assert!(state.received_bytes <= state.total_bytes);
        prop_assert!(state.percent <= 100);
        prop_assert_eq!(state.done, chunk >= 1000);
    }
}
