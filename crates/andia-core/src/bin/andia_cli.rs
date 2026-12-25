use std::process::ExitCode;

use andia_core::{parse_and_validate, validation::validate_json_value, IrError};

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
