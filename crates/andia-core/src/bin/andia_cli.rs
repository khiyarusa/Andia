use std::process::ExitCode;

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
        Some(other) => {
            eprintln!("دستور ناشناخته: {other}");
            ExitCode::from(2)
        }
    }
}
