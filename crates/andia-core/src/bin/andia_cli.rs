use std::path::PathBuf;
use std::process::ExitCode;

use andia_core::{
    parse_and_validate, validation::validate_json_value, CommandBus, ExecuteOptions, IrError,
    Transaction,
};

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("health") | None => {
            match serde_json::to_string_pretty(&andia_core::health()) {
                Ok(json) => println!("{json}"),
                Err(err) => {
                    eprintln!("خطا در ساخت پاسخ سلامت: {err}");
                    return ExitCode::FAILURE;
                }
            }
            ExitCode::SUCCESS
        }
        Some("version") => {
            println!("{} {}", andia_core::APP_NAME, andia_core::VERSION);
            ExitCode::SUCCESS
        }
        Some("validate") => {
            let Some(path) = args.get(1) else {
                eprintln!("مسیر فایل IR را بده: andia-cli validate <file>");
                return ExitCode::from(2);
            };
            let text = match std::fs::read_to_string(path) {
                Ok(t) => t,
                Err(err) => {
                    eprintln!("فایل خوانده نشد: {err}");
                    return ExitCode::FAILURE;
                }
            };
            match parse_and_validate(&text) {
                Ok(ir) => {
                    println!(
                        "{}",
                        serde_json::json!({
                            "ok": true,
                            "app": ir.app.name_fa,
                            "pages": ir.pages.len(),
                            "schemaVersion": ir.schema_version
                        })
                    );
                    ExitCode::SUCCESS
                }
                Err(IrError::Invalid(issues)) => {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&issues).unwrap_or_default()
                    );
                    ExitCode::FAILURE
                }
                Err(IrError::Parse(err)) => {
                    eprintln!("ساختار JSON خراب است: {err}");
                    ExitCode::FAILURE
                }
            }
        }
        Some("demo-ir") => {
            let ir = andia_core::fixtures::preview_demo_project();
            match serde_json::to_string_pretty(&ir) {
                Ok(json) => println!("{json}"),
                Err(err) => {
                    eprintln!("ساخت نمونه ناموفق بود: {err}");
                    return ExitCode::FAILURE;
                }
            }
            ExitCode::SUCCESS
        }
        Some("doctor") => {
            let report = andia_core::build::run_doctor();
            println!(
                "{}",
                serde_json::to_string_pretty(&report).unwrap_or_default()
            );
            ExitCode::SUCCESS
        }
        Some("build-apk") => {
            let (Some(ir_path), Some(project_dir), Some(out_dir)) =
                (args.get(1), args.get(2), args.get(3))
            else {
                eprintln!("استفاده: andia-cli build-apk <ir.json> <project_dir> <out_dir> [--consent] [--gradle <path>] [--android-home <path>] [--java-home <path>] [--cache <path>]");
                return ExitCode::from(2);
            };
            let flag_value = |name: &str| -> Option<PathBuf> {
                args.iter()
                    .position(|a| a == name)
                    .and_then(|i| args.get(i + 1))
                    .map(PathBuf::from)
            };
            let text = match std::fs::read_to_string(ir_path) {
                Ok(t) => t,
                Err(err) => {
                    eprintln!("فایل IR خوانده نشد: {err}");
                    return ExitCode::FAILURE;
                }
            };
            let ir = match parse_and_validate(&text) {
                Ok(ir) => ir,
                Err(IrError::Invalid(issues)) => {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&issues).unwrap_or_default()
                    );
                    return ExitCode::FAILURE;
                }
                Err(IrError::Parse(err)) => {
                    eprintln!("IR خوانده نشد: {err}");
                    return ExitCode::FAILURE;
                }
            };
            let opts = andia_core::build::BuildOptions {
                project_dir: PathBuf::from(project_dir),
                out_dir: PathBuf::from(out_dir),
                consent: args.iter().any(|a| a == "--consent"),
                allow_network_cache: !args.iter().any(|a| a == "--no-network"),
                gradle_bin: flag_value("--gradle"),
                android_home: flag_value("--android-home"),
                java_home: flag_value("--java-home"),
                cache_dir: flag_value("--cache"),
                search_path: None,
            };
            let outcome = andia_core::build::build_debug_apk(&ir, &opts);
            println!(
                "{}",
                serde_json::to_string_pretty(&outcome).unwrap_or_default()
            );
            match outcome {
                andia_core::build::BuildOutcome::Built { .. } => ExitCode::SUCCESS,
                _ => ExitCode::from(3),
            }
        }
        Some("explain-error") => {
            let raw = args.get(1).cloned().unwrap_or_default();
            let failure = andia_core::build::map_gradle_error(&raw);
            println!(
                "{}",
                serde_json::to_string_pretty(&failure).unwrap_or_default()
            );
            ExitCode::SUCCESS
        }
        Some("codegen") => {
            let Some(ir_path) = args.get(1) else {
                eprintln!("استفاده: andia-cli codegen <ir.json> <out_dir>");
                return ExitCode::from(2);
            };
            let Some(out_dir) = args.get(2) else {
                eprintln!("پوشه‌ی خروجی را بده");
                return ExitCode::from(2);
            };
            let text = match std::fs::read_to_string(ir_path) {
                Ok(t) => t,
                Err(err) => {
                    eprintln!("فایل IR خوانده نشد: {err}");
                    return ExitCode::FAILURE;
                }
            };
            let ir = match parse_and_validate(&text) {
                Ok(ir) => ir,
                Err(IrError::Invalid(issues)) => {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&issues).unwrap_or_default()
                    );
                    return ExitCode::FAILURE;
                }
                Err(IrError::Parse(err)) => {
                    eprintln!("IR خوانده نشد: {err}");
                    return ExitCode::FAILURE;
                }
            };
            match andia_core::codegen::write_android_project(&ir, std::path::Path::new(out_dir)) {
                Ok(project) => {
                    println!(
                        "{}",
                        serde_json::json!({
                            "ok": true,
                            "files": project.files.len(),
                            "out": out_dir
                        })
                    );
                    ExitCode::SUCCESS
                }
                Err(err) => {
                    eprintln!("کدجن ناموفق بود: {err}");
                    ExitCode::FAILURE
                }
            }
        }
        Some("template") => {
            let name = args.get(1).map(String::as_str).unwrap_or("shop");
            if name != "shop" {
                eprintln!("قالب ناشناخته: {name}");
                return ExitCode::from(2);
            }
            let ir = andia_core::template::shop_template();
            match serde_json::to_string_pretty(&ir) {
                Ok(json) => println!("{json}"),
                Err(err) => {
                    eprintln!("ساخت قالب ناموفق بود: {err}");
                    return ExitCode::FAILURE;
                }
            }
            ExitCode::SUCCESS
        }
        Some("apply") => {
            let Some(ir_path) = args.get(1) else {
                eprintln!("استفاده: andia-cli apply <ir.json> <transaction.json> [--confirmed]");
                return ExitCode::from(2);
            };
            let Some(tx_path) = args.get(2) else {
                eprintln!("مسیر فایل تراکنش را بده");
                return ExitCode::from(2);
            };
            let confirmed = args.iter().any(|a| a == "--confirmed");
            let ir_text = match std::fs::read_to_string(ir_path) {
                Ok(t) => t,
                Err(err) => {
                    eprintln!("فایل IR خوانده نشد: {err}");
                    return ExitCode::FAILURE;
                }
            };
            let tx_text = match std::fs::read_to_string(tx_path) {
                Ok(t) => t,
                Err(err) => {
                    eprintln!("فایل تراکنش خوانده نشد: {err}");
                    return ExitCode::FAILURE;
                }
            };
            let ir = match parse_and_validate(&ir_text) {
                Ok(ir) => ir,
                Err(IrError::Invalid(issues)) => {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&issues).unwrap_or_default()
                    );
                    return ExitCode::FAILURE;
                }
                Err(IrError::Parse(err)) => {
                    eprintln!("IR خوانده نشد: {err}");
                    return ExitCode::FAILURE;
                }
            };
            let tx: Transaction = match serde_json::from_str(&tx_text) {
                Ok(t) => t,
                Err(err) => {
                    println!(
                        "{}",
                        serde_json::json!({"kind": "invalidTransaction", "message": err.to_string()})
                    );
                    return ExitCode::FAILURE;
                }
            };
            let mut bus = match CommandBus::new(ir) {
                Ok(b) => b,
                Err(err) => {
                    println!("{}", serde_json::to_string_pretty(&err).unwrap_or_default());
                    return ExitCode::FAILURE;
                }
            };
            match bus.apply_transaction(&tx, ExecuteOptions { confirmed }) {
                Ok(result) => {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&serde_json::json!({
                            "ok": true,
                            "result": result,
                            "ir": bus.ir()
                        }))
                        .unwrap_or_default()
                    );
                    ExitCode::SUCCESS
                }
                Err(err) => {
                    println!("{}", serde_json::to_string_pretty(&err).unwrap_or_default());
                    ExitCode::FAILURE
                }
            }
        }
        Some("diff") => {
            let (Some(a), Some(b)) = (args.get(1), args.get(2)) else {
                eprintln!("استفاده: andia-cli diff <before.json> <after.json>");
                return ExitCode::from(2);
            };
            let read_ir = |path: &str| -> Result<andia_core::ProjectIr, String> {
                let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
                parse_and_validate(&text).map_err(|e| e.to_string())
            };
            let (Ok(before), Ok(after)) = (read_ir(a), read_ir(b)) else {
                eprintln!("یکی از فایل‌های IR خوانده یا تأیید نشد");
                return ExitCode::FAILURE;
            };
            let diff = andia_core::diff_ir(&before, &after);
            println!(
                "{}",
                serde_json::to_string_pretty(&diff).unwrap_or_default()
            );
            ExitCode::SUCCESS
        }
        Some("check-json") => {
            let Some(path) = args.get(1) else {
                eprintln!("مسیر فایل JSON را بده");
                return ExitCode::from(2);
            };
            let text = match std::fs::read_to_string(path) {
                Ok(t) => t,
                Err(err) => {
                    eprintln!("فایل خوانده نشد: {err}");
                    return ExitCode::FAILURE;
                }
            };
            let value: serde_json::Value = match serde_json::from_str(&text) {
                Ok(v) => v,
                Err(err) => {
                    eprintln!("ساختار JSON خراب است: {err}");
                    return ExitCode::FAILURE;
                }
            };
            match validate_json_value(&value) {
                Ok(()) => {
                    println!("{{\"ok\":true}}");
                    ExitCode::SUCCESS
                }
                Err(issues) => {
                    println!(
                        "{}",
                        serde_json::to_string_pretty(&issues).unwrap_or_default()
                    );
                    ExitCode::FAILURE
                }
            }
        }
        Some(other) => {
            eprintln!("دستور ناشناخته: {other}");
            ExitCode::from(2)
        }
    }
}
