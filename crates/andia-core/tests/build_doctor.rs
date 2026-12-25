use andia_core::build::{
    build_debug_apk, download_plan, map_gradle_error, parse_gradle_version, parse_java_major,
    run_doctor_with, simple_build_error_printer, BuildOptions, BuildOutcome, DoctorCheck,
    DoctorOptions,
};
use andia_core::fixtures::minimal_project;
use andia_core::template::shop_template;
use proptest::prelude::*;
use std::ffi::OsString;

#[test]
fn parses_java_and_gradle_versions_from_official_style_output() {
    assert_eq!(
        parse_java_major("openjdk version \"17.0.12\" 2024-07-16"),
        Some(17)
    );
    assert_eq!(parse_java_major("java version \"1.8.0_392\""), Some(8));
    assert_eq!(parse_java_major("openjdk 21.0.1 2024-10-15"), Some(21));
    assert_eq!(parse_java_major(""), None);
    assert_eq!(
        parse_gradle_version("Gradle 9.8.1\nKotlin: 2.5.0"),
        Some("9.8.1".into())
    );
    assert_eq!(
        parse_gradle_version(
            "------------------------------------------------------------\nGradle 9.6.0\n"
        ),
        Some("9.6.0".into())
    );
    assert_eq!(parse_gradle_version("something else"), None);
}

#[test]
fn doctor_plans_downloads_only_for_missing_tools_and_never_without_consent() {
    let tmp = tempfile::tempdir().unwrap();
    let opts = DoctorOptions {
        java_home: Some(tmp.path().join("no-java")),
        gradle_bin: Some(tmp.path().join("no-gradle")),
        android_home: Some(tmp.path().join("no-sdk")),
        cache_dir: Some(tmp.path().join("cache")),
        search_path: Some(OsString::new()),
    };
    let report = run_doctor_with(&opts);
    assert!(!report.ready);
    assert!(report
        .checks
        .iter()
        .any(|c| c.id == "jdk" && c.status == "missing"));
    assert!(report
        .checks
        .iter()
        .any(|c| c.id == "gradle" && c.status == "missing"));
    assert!(report
        .checks
        .iter()
        .any(|c| c.id == "androidSdk" && c.status == "missing"));
    assert!(report
        .downloads
        .iter()
        .any(|d| d.id == "gradle" && d.consent_required));
    assert!(report.downloads.iter().any(|d| d.id == "androidSdk36"));
    assert!(report.downloads.iter().any(|d| d.id == "jdk17"));
    // build without consent must not create project files
    let ir = shop_template();
    let project = tmp.path().join("proj");
    let outcome = build_debug_apk(
        &ir,
        &BuildOptions {
            project_dir: project.clone(),
            out_dir: tmp.path().join("out"),
            consent: false,
            allow_network_cache: false,
            gradle_bin: Some(tmp.path().join("no-gradle")),
            android_home: Some(tmp.path().join("no-sdk")),
            java_home: Some(tmp.path().join("no-java")),
            cache_dir: Some(tmp.path().join("cache")),
            search_path: Some(OsString::new()),
        },
    );
    assert!(matches!(outcome, BuildOutcome::ConsentRequired { .. }));
    assert!(!project.exists());
}

#[test]
fn maps_gradle_errors_to_human_fa_messages_and_redacts_sensitive_lines() {
    let cases = [
        (
            "SDK location not found. Define a valid SDK location with an ANDROID_HOME",
            "sdkMissing",
        ),
        (
            "Could not resolve org.jetbrains.kotlin:kotlin-stdlib:2.5.0. network is unreachable",
            "network",
        ),
        (
            "Unsupported class file major version 65 requires Gradle 9",
            "toolchain",
        ),
        (
            "e: file:///x/Screens.kt:12:3 Unresolved reference: foo",
            "compile",
        ),
        (
            "AAPT2 error: AndroidManifest.xml: resource string not found",
            "resource",
        ),
        ("Permission denied writing file", "fs"),
        ("Some unknown failure", "unknown"),
    ];
    for (raw, code) in cases {
        let mapped = map_gradle_error(raw);
        assert_eq!(mapped.code, code, "for {raw}");
        assert!(!mapped.simple.trim().is_empty());
        assert!(mapped
            .simple
            .chars()
            .any(|c| ('\u{0600}'..='\u{06FF}').contains(&c)));
        assert!(!mapped.where_hint.trim().is_empty());
        assert!(!mapped.title.trim().is_empty());
    }
    let fake_secret = ["sk", "abcdefghijklmnopqrstuvwxyz"].join("-");
    let sensitive = map_gradle_error(&format!("line one\nAPI_KEY secret {fake_secret}\nlast"));
    assert!(sensitive.raw.contains("حذف شد") || !sensitive.raw.contains(&fake_secret));
}

#[test]
fn invalid_ir_never_starts_build() {
    let tmp = tempfile::tempdir().unwrap();
    let mut ir = minimal_project();
    ir.app.package_id = "bad".into();
    let outcome = build_debug_apk(
        &ir,
        &BuildOptions {
            project_dir: tmp.path().join("p"),
            out_dir: tmp.path().join("o"),
            consent: true,
            allow_network_cache: false,
            gradle_bin: None,
            android_home: None,
            java_home: None,
            cache_dir: None,
            search_path: Some(OsString::new()),
        },
    );
    match outcome {
        BuildOutcome::Failed { error } => assert_eq!(error.code, "invalidIr"),
        other => panic!("expected invalidIr failure, got {other:?}"),
    }
    assert!(!tmp.path().join("p").exists());
}

#[cfg(unix)]
mod unix {
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    use std::path::PathBuf;
    use std::process::Command;

    fn write_exec(dir: &std::path::Path, name: &str, body: &str) -> PathBuf {
        std::fs::create_dir_all(dir).unwrap();
        let path = dir.join(name);
        std::fs::write(&path, body).unwrap();
        let mut perms = std::fs::metadata(&path).unwrap().permissions();
        perms.set_mode(0o755);
        std::fs::set_permissions(&path, perms).unwrap();
        path
    }

    fn fake_env(
        tmp: &std::path::Path,
        gradle_body: &str,
    ) -> (PathBuf, PathBuf, PathBuf, PathBuf, PathBuf) {
        let bin = tmp.join("bin");
        let java_home = tmp.join("java-home");
        write_exec(
            &java_home.join("bin"),
            "java",
            "#!/bin/sh\necho 'openjdk version \"17.0.12\"' >&2\n",
        );
        let gradle = write_exec(&bin, "gradle", gradle_body);
        let sdk = tmp.join("sdk");
        std::fs::create_dir_all(sdk.join("platforms/android-37.2")).unwrap();
        std::fs::create_dir_all(sdk.join("build-tools/36.0.0")).unwrap();
        let cache = tmp.join("cache");
        (java_home, gradle, sdk, cache, bin)
    }

    #[test]
    fn doctor_reports_ready_with_fake_locked_tools() {
        let tmp = tempfile::tempdir().unwrap();
        let (java, gradle, sdk, cache, bin) = fake_env(
            tmp.path(),
            "#!/bin/sh\nif [ \"$1\" = \"-v\" ]; then echo 'Gradle 9.8.1'; exit 0; fi\nexit 1\n",
        );
        let report = run_doctor_with(&DoctorOptions {
            java_home: Some(java),
            gradle_bin: Some(gradle),
            android_home: Some(sdk),
            cache_dir: Some(cache),
            search_path: Some(bin.into_os_string()),
        });
        assert!(report.ready, "{:#?}", report.checks);
        assert!(report.downloads.is_empty());
        assert!(report.checks.iter().all(|c| c.status == "ok"));
    }

    #[test]
    fn managed_build_runs_gradle_creates_report_and_never_leaks_permissions() {
        let tmp = tempfile::tempdir().unwrap();
        let log = tmp.path().join("gradle-args.txt");
        let body = format!(
            "#!/bin/sh\nif [ \"$1\" = \"-v\" ]; then echo 'Gradle 9.8.1'; exit 0; fi\necho \"$@\" > {}\nmkdir -p app/build/outputs/apk/debug\nprintf 'FAKE-APK-BYTES' > app/build/outputs/apk/debug/app-debug.apk\nexit 0\n",
            log.display()
        );
        let (java, gradle, sdk, cache, bin) = fake_env(tmp.path(), &body);
        let ir = shop_template();
        let project = tmp.path().join("project");
        let out = tmp.path().join("out");
        let outcome = build_debug_apk(
            &ir,
            &BuildOptions {
                project_dir: project.clone(),
                out_dir: out.clone(),
                consent: false,
                allow_network_cache: false,
                gradle_bin: Some(gradle),
                android_home: Some(sdk),
                java_home: Some(java),
                cache_dir: Some(cache),
                search_path: Some(bin.into_os_string()),
            },
        );
        let BuildOutcome::Built { report } = outcome else {
            panic!("expected built, got {outcome:?}");
        };
        assert_eq!(report.artifact, "shop-1.0.0-debug.apk");
        assert_eq!(report.version_name, "1.0.0");
        assert_eq!(report.package_id, "ir.andia.shop");
        assert_eq!(report.signing, "debug");
        assert!(report.permissions.is_empty());
        assert_eq!(report.size_bytes, 14);
        assert_eq!(report.sha256.len(), 64);
        assert!(!report.tested);
        let apk = out.join("shop-1.0.0-debug.apk");
        assert_eq!(std::fs::read(&apk).unwrap(), b"FAKE-APK-BYTES");
        let report_json: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(out.join("report.json")).unwrap())
                .unwrap();
        assert_eq!(report_json["artifactId"], serde_json::Value::Null); // unknown field absent
        assert_eq!(report_json["artifact"], "shop-1.0.0-debug.apk");
        let args_log = std::fs::read_to_string(&log).unwrap();
        assert!(args_log.contains("assembleDebug"));
        assert!(project
            .join("app/src/main/java/ir/andia/shop/generated/Screens.kt")
            .exists());
        assert!(project.join("README.md").exists());
    }

    #[test]
    fn gradle_failure_is_mapped_to_simple_persian_error() {
        let tmp = tempfile::tempdir().unwrap();
        let body = "#!/bin/sh\nif [ \"$1\" = \"-v\" ]; then echo 'Gradle 9.8.1'; exit 0; fi\necho 'SDK location not found. Define a valid SDK location with an ANDROID_HOME environment variable.' >&2\nexit 1\n";
        let (java, gradle, sdk, cache, bin) = fake_env(tmp.path(), body);
        let ir = shop_template();
        let outcome = build_debug_apk(
            &ir,
            &BuildOptions {
                project_dir: tmp.path().join("project"),
                out_dir: tmp.path().join("out"),
                consent: false,
                allow_network_cache: false,
                gradle_bin: Some(gradle),
                android_home: Some(sdk),
                java_home: Some(java),
                cache_dir: Some(cache),
                search_path: Some(bin.into_os_string()),
            },
        );
        match outcome {
            BuildOutcome::Failed { error } => {
                assert_eq!(error.code, "sdkMissing");
                assert!(error.title.contains("Android SDK"));
                assert!(error.simple.contains("Doctor"));
            }
            other => panic!("expected failure, got {other:?}"),
        }
    }

    #[test]
    fn cli_doctor_and_explain_error_work() {
        let exe = env!("CARGO_BIN_EXE_andia-cli");
        let doctor = Command::new(exe).arg("doctor").output().unwrap();
        assert!(doctor.status.success());
        let value: serde_json::Value = serde_json::from_slice(&doctor.stdout).unwrap();
        assert!(value.get("checks").is_some());
        assert!(value.get("downloads").is_some());
        let explain = Command::new(exe)
            .args([
                "explain-error",
                "Could not resolve foo network is unreachable",
            ])
            .output()
            .unwrap();
        assert!(explain.status.success());
        let mapped: serde_json::Value = serde_json::from_slice(&explain.stdout).unwrap();
        assert_eq!(mapped["code"], "network");
    }

    #[test]
    fn build_contract_requires_and_ensures_report_is_honest_and_secret_free() {
        use sha2::{Digest, Sha256};
        let tmp = tempfile::tempdir().unwrap();
        let body = "#!/bin/sh\nif [ \"$1\" = \"-v\" ]; then echo 'Gradle 9.8.1'; exit 0; fi\nmkdir -p app/build/outputs/apk/debug\nprintf 'CONTRACT-APK' > app/build/outputs/apk/debug/app-debug.apk\nexit 0\n";
        let (java, gradle, sdk, cache, bin) = fake_env(tmp.path(), body);
        let mut ir = shop_template();
        ir.native
            .capabilities
            .push(andia_core::ir::NativeCapability {
                id: "cap_camera".into(),
                kind: "camera".into(),
                enabled: true,
                permissions: vec!["android.permission.CAMERA".into()],
                reason: "برای عکس گرفتن از کالا".into(),
            });
        // requires: پروژه‌ی معتبر با ابزارهای قفل‌شده‌ی ساختگی
        assert!(andia_core::build::validate_ir_for_build(&ir).is_ok());
        let out = tmp.path().join("out");
        let outcome = build_debug_apk(
            &ir,
            &BuildOptions {
                project_dir: tmp.path().join("project"),
                out_dir: out.clone(),
                consent: false,
                allow_network_cache: false,
                gradle_bin: Some(gradle),
                android_home: Some(sdk),
                java_home: Some(java),
                cache_dir: Some(cache),
                search_path: Some(bin.into_os_string()),
            },
        );
        let BuildOutcome::Built { report } = outcome else {
            panic!("expected built, got {outcome:?}");
        };
        // ensures: گزارش با بایت واقعی APK و فقط مجوزهای قابلیت‌های فعال یکی است
        let apk = out.join(&report.artifact);
        let bytes = std::fs::read(&apk).unwrap();
        assert_eq!(bytes, b"CONTRACT-APK");
        let expected_sha: String = Sha256::digest(&bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        assert_eq!(report.sha256, expected_sha);
        assert_eq!(report.permissions, vec!["android.permission.CAMERA"]);
        assert!(!report.permissions.iter().any(|p| p.contains("LOCATION")));
        assert_eq!(report.package_id, "ir.andia.shop");
        assert_eq!(report.version_name, "1.0.0");
        assert_eq!(report.signing, "debug");
        assert!(!report.tested);

        let report_text = std::fs::read_to_string(out.join("report.json")).unwrap();
        let roundtrip: andia_core::build::BuildReport = serde_json::from_str(&report_text).unwrap();
        assert_eq!(roundtrip, report);
        assert!(!report_text.contains("LOCATION"));
        assert!(!report_text.to_ascii_lowercase().contains("secret"));
        assert!(!report_text.contains("sk-"));
        // ensures: متن خام خطا هم خط حساس را نگه نمی‌دارد (requires: بدون راز در لاگ)
        let printed = simple_build_error_printer("error\npassword=letmein\nunknown");
        assert!(!printed.contains("letmein"));
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(1024))]
    #[test]
    fn prop_gradle_errors_always_map_to_human_safe_failures(
        kind in 0u8..8,
        junk in "[A-Za-z0-9 _:.\\-]{0,120}",
        with_secret in any::<bool>(),
        with_token_word in any::<bool>(),
    ) {
        let (raw, expected) = match kind {
            0 => (format!("SDK location not found. ANDROID_HOME {junk}"), "sdkMissing"),
            1 => (format!("Could not resolve deps. network is unreachable {junk}"), "network"),
            2 => (format!("Unsupported class file major version 65 requires Gradle {junk}"), "toolchain"),
            3 => (format!("e: file:///x/Screens.kt:1:1 Unresolved reference {junk}"), "compile"),
            4 => (format!("AAPT2 error: AndroidManifest.xml resource {junk}"), "resource"),
            5 => (format!("Permission denied {junk}"), "fs"),
            6 => (format!("connect timed out {junk}"), "network"),
            _ => (format!("Some unknown failure {junk}"), "unknown"),
        };
        let fake_secret = ["sk", "abcdefghijklmnopqrstuvwxyz"].join("-");
        let mut full = format!("first line\n{raw}\nlast line");
        if with_secret {
            full.push_str(&format!("\nAPI key {fake_secret}"));
        }
        if with_token_word {
            full.push_str("\nTOKEN=abc123");
        }
        let mapped = map_gradle_error(&full);
        prop_assert_eq!(&mapped.code, expected);
        prop_assert!(!mapped.title.trim().is_empty());
        prop_assert!(!mapped.simple.trim().is_empty());
        prop_assert!(!mapped.where_hint.trim().is_empty());
        prop_assert!(mapped.raw.lines().count() <= 41);
        if with_secret {
            prop_assert!(!mapped.raw.contains(&fake_secret));
        }
        if with_token_word {
            prop_assert!(!mapped.raw.to_ascii_lowercase().contains("token=abc123"));
        }
        let printer = simple_build_error_printer(&full);
        prop_assert!(printer.contains(&mapped.title));
        prop_assert!(printer.contains(&mapped.simple));
    }

    #[test]
    fn prop_tool_version_parsers_never_panic_and_parse_structured_versions(
        java_major in 2u32..40,
        java_minor in 0u32..30,
        gradle_major in 0u32..20,
        gradle_minor in 0u32..30,
        gradle_patch in 0u32..30,
        noise in prop::collection::vec(
            prop_oneof![Just("x"), Just("\n"), Just("\""), Just("."), Just("-"), Just("Gradle"), Just("java")],
            0..12,
        ),
    ) {
        let java_line = format!("openjdk version \"{java_major}.{java_minor}.7\" 2026-01-01");
        let parsed_java = parse_java_major(&java_line);
        prop_assert_eq!(parsed_java, Some(java_major));
        let gradle_line = format!("Gradle {gradle_major}.{gradle_minor}.{gradle_patch}");
        let parsed_gradle = parse_gradle_version(&gradle_line);
        let expected_gradle = format!("{gradle_major}.{gradle_minor}.{gradle_patch}");
        prop_assert_eq!(parsed_gradle, Some(expected_gradle));
        let arbitrary = noise.concat();
        let _ = parse_java_major(&arbitrary);
        let _ = parse_gradle_version(&arbitrary);
        if let Some(major) = parse_java_major(&arbitrary) {
            prop_assert!(major > 0 && major < 10_000);
        }
    }

    #[test]
    fn prop_download_plan_is_consent_gated_complete_and_unique(
        present in prop::collection::vec(any::<bool>(), 8),
        statuses in prop::collection::vec(
            prop_oneof![Just("ok"), Just("missing"), Just("error"), Just("warning")],
            8,
        ),
    ) {
        let ids = ["jdk", "gradle", "androidSdk", "platform36", "buildTools", "cache", "extraA", "extraB"];
        let mut checks = Vec::new();
        for i in 0..8 {
            if present[i] {
                checks.push(DoctorCheck {
                    id: ids[i].to_string(),
                    title: format!("ابزار {}", ids[i]),
                    status: statuses[i].to_string(),
                    detail: "جزئیات".into(),
                    version: None,
                    path: None,
                });
            }
        }
        let items = download_plan(&checks);
        let mut seen = std::collections::BTreeSet::new();
        for item in &items {
            prop_assert!(seen.insert(item.id.clone()), "duplicate download id {}", item.id);
            prop_assert!(!item.title.trim().is_empty());
            prop_assert!(item.size_mb > 0);
            prop_assert!(item.source.starts_with("http"));
            prop_assert!(!item.reason.trim().is_empty());
            prop_assert!(item.consent_required);
        }
        let has_missing_tool = checks.iter().any(|c| {
            c.status == "missing"
                && matches!(c.id.as_str(), "jdk" | "gradle" | "androidSdk" | "platform36" | "buildTools")
        });
        prop_assert_eq!(!items.is_empty(), has_missing_tool);
        if !has_missing_tool {
            prop_assert!(items.is_empty());
        }
    }
}
