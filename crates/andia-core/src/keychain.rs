//! کی‌چین سیستم‌عامل برای کلید ارائه‌دهنده‌ی ایجنت.
//! راز فقط به فرمان استاندارد کی‌چین تحویل داده می‌شود و در هیچ فایل پروژه، لاگ یا
//! رشته‌ی خطا نوشته نمی‌شود. اگر کی‌چین در دسترس نباشد، خطای انسانی برمی‌گردد.

use std::io::Write;
use std::process::{Command, Stdio};

pub const KEYCHAIN_SERVICE: &str = "com.andia.app";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Platform {
    Linux,
    MacOs,
    Other,
}

impl Platform {
    pub fn current() -> Self {
        if cfg!(target_os = "linux") {
            Platform::Linux
        } else if cfg!(target_os = "macos") {
            Platform::MacOs
        } else {
            Platform::Other
        }
    }
}

/// فرمان کی‌چین؛ ورودی استاندارد فقط برای لینوکس راز را می‌برد و هیچ‌جا چاپ نمی‌شود.
pub struct KeychainPlan {
    pub program: String,
    pub args: Vec<String>,
    pub stdin_secret: Option<String>,
}

impl KeychainPlan {
    /// خلاصه‌ی بدون راز برای گزارش و تست.
    pub fn redacted(&self) -> String {
        let mut safe: Vec<String> = self.args.clone();
        if let Some(pos) = self.args.iter().position(|a| a == "-w") {
            if pos + 1 < safe.len() {
                safe[pos + 1] = "••••".into();
            }
        }
        format!("{} {}", self.program, safe.join(" "))
    }
}

pub fn validate_account(account: &str) -> Result<(), String> {
    if account.is_empty() || account.len() > 96 {
        return Err("نام حساب کی‌چین باید بین ۱ تا ۹۶ کاراکتر باشد.".into());
    }
    if !account
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, ':' | '.' | '_' | '-'))
    {
        return Err("نام حساب کی‌چین فقط حروف انگلیسی، عدد و : . _ - می‌پذیرد.".into());
    }
    Ok(())
}

pub fn validate_secret(secret: &str) -> Result<(), String> {
    if secret.trim().is_empty() {
        return Err("کلید خالی است.".into());
    }
    if secret.len() > 8192 || secret.contains('\0') {
        return Err("کلید معتبر نیست.".into());
    }
    Ok(())
}

fn sanitize_account(account: &str) -> Result<String, String> {
    validate_account(account)?;
    Ok(account.to_string())
}

pub fn save_plan(platform: Platform, account: &str, secret: &str) -> Result<KeychainPlan, String> {
    let account = sanitize_account(account)?;
    validate_secret(secret)?;
    match platform {
        Platform::Linux => Ok(KeychainPlan {
            program: "secret-tool".into(),
            args: vec![
                "store".into(),
                "--label=Andia".into(),
                "service".into(),
                "andia".into(),
                "account".into(),
                account,
            ],
            stdin_secret: Some(secret.to_string()),
        }),
        Platform::MacOs => Ok(KeychainPlan {
            program: "security".into(),
            args: vec![
                "add-generic-password".into(),
                "-U".into(),
                "-a".into(),
                account,
                "-s".into(),
                KEYCHAIN_SERVICE.into(),
                "-w".into(),
                secret.to_string(),
            ],
            stdin_secret: None,
        }),
        Platform::Other => Err(
            "کی‌چین سیستم‌عامل روی این سیستم در دسترس نیست؛ کلید فقط در حافظه‌ی امن همین نشست می‌ماند."
                .into(),
        ),
    }
}

pub fn load_plan(platform: Platform, account: &str) -> Result<KeychainPlan, String> {
    let account = sanitize_account(account)?;
    match platform {
        Platform::Linux => Ok(KeychainPlan {
            program: "secret-tool".into(),
            args: vec![
                "lookup".into(),
                "service".into(),
                "andia".into(),
                "account".into(),
                account,
            ],
            stdin_secret: None,
        }),
        Platform::MacOs => Ok(KeychainPlan {
            program: "security".into(),
            args: vec![
                "find-generic-password".into(),
                "-a".into(),
                account,
                "-s".into(),
                KEYCHAIN_SERVICE.into(),
                "-w".into(),
            ],
            stdin_secret: None,
        }),
        Platform::Other => Err("کی‌چین سیستم‌عامل روی این سیستم در دسترس نیست.".into()),
    }
}

pub fn delete_plan(platform: Platform, account: &str) -> Result<KeychainPlan, String> {
    let account = sanitize_account(account)?;
    match platform {
        Platform::Linux => Ok(KeychainPlan {
            program: "secret-tool".into(),
            args: vec![
                "clear".into(),
                "service".into(),
                "andia".into(),
                "account".into(),
                account,
            ],
            stdin_secret: None,
        }),
        Platform::MacOs => Ok(KeychainPlan {
            program: "security".into(),
            args: vec![
                "delete-generic-password".into(),
                "-a".into(),
                account,
                "-s".into(),
                KEYCHAIN_SERVICE.into(),
            ],
            stdin_secret: None,
        }),
        Platform::Other => Err("کی‌چین سیستم‌عامل روی این سیستم در دسترس نیست.".into()),
    }
}

fn run_plan(plan: &KeychainPlan) -> Result<String, String> {
    let mut cmd = Command::new(&plan.program);
    cmd.args(&plan.args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if plan.stdin_secret.is_some() {
        cmd.stdin(Stdio::piped());
    } else {
        cmd.stdin(Stdio::null());
    }
    let mut child = cmd.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            format!(
                "ابزار کی‌چین «{}» نصب نیست؛ کلید فقط در حافظه‌ی همین نشست می‌ماند.",
                plan.program
            )
        } else {
            "دسترسی به کی‌چین سیستم‌عامل ممکن نشد.".to_string()
        }
    })?;
    if let Some(secret) = &plan.stdin_secret {
        if let Some(mut stdin) = child.stdin.take() {
            stdin
                .write_all(secret.as_bytes())
                .map_err(|_| "نوشتن در کی‌چین ناموفق بود.".to_string())?;
        }
    }
    let out = child
        .wait_with_output()
        .map_err(|_| "پاسخ کی‌چین دریافت نشد.".to_string())?;
    if !out.status.success() {
        return Err("کی‌چین سیستم‌عامل درخواست را نپذیرفت.".into());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

pub fn save_secret(account: &str, secret: &str) -> Result<(), String> {
    let plan = save_plan(Platform::current(), account, secret)?;
    run_plan(&plan).map(|_| ())
}

pub fn load_secret(account: &str) -> Result<String, String> {
    let plan = load_plan(Platform::current(), account)?;
    let value = run_plan(&plan)?;
    if value.is_empty() {
        return Err("کلیدی برای این حساب در کی‌چین نیست.".into());
    }
    Ok(value)
}

pub fn delete_secret(account: &str) -> Result<(), String> {
    let plan = delete_plan(Platform::current(), account)?;
    run_plan(&plan).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn contract_rejects_unsafe_account_and_empty_secret() {
        assert!(validate_account("").is_err());
        assert!(validate_account("a b").is_err());
        assert!(validate_account("a;rm -rf /").is_err());
        assert!(validate_account("provider:andia-main").is_ok());
        assert!(validate_secret("   ").is_err());
        assert!(validate_secret("ok-key").is_ok());
        assert!(save_plan(Platform::Other, "provider:x", "secret").is_err());
    }

    #[test]
    fn contract_redacted_plans_never_contain_secret() {
        let secret = format!("{}{}", "sk-", "test-secret-value-123456");
        let linux = save_plan(Platform::Linux, "provider:andia-main", &secret).unwrap();
        assert_eq!(linux.program, "secret-tool");
        assert!(!linux.redacted().contains(secret.as_str()));
        assert_eq!(linux.stdin_secret.as_deref(), Some(secret.as_str()));
        let load = load_plan(Platform::Linux, "provider:andia-main").unwrap();
        assert_eq!(load.program, "secret-tool");
        assert!(load.args.contains(&"lookup".to_string()));
        let del = delete_plan(Platform::MacOs, "provider:ollama").unwrap();
        assert_eq!(del.program, "security");
        assert!(del.args.contains(&"delete-generic-password".to_string()));
        let mac_save = save_plan(Platform::MacOs, "provider:openai-compatible", &secret).unwrap();
        assert_eq!(
            mac_save.args.last().map(String::as_str),
            Some(secret.as_str())
        );
        assert!(!mac_save.redacted().contains(secret.as_str()));
    }

    #[test]
    fn property_512_accounts_and_secrets_stay_valid_and_redacted() {
        for i in 0..512u32 {
            let account = format!("provider:model-{}", i % 7);
            let secret = format!("key-{}-abcdef012345", i);
            let plan = save_plan(
                if i % 2 == 0 {
                    Platform::Linux
                } else {
                    Platform::MacOs
                },
                &account,
                &secret,
            )
            .unwrap();
            assert!(plan.args.iter().any(|a| a == &account));
            assert!(!plan.redacted().contains(&secret));
            let load = load_plan(Platform::Linux, &account).unwrap();
            assert!(load.args.contains(&account));
            let delete = delete_plan(Platform::Linux, &account).unwrap();
            assert!(delete.args.contains(&account));
            let bad = format!("bad{};drop", i);
            assert!(validate_account(&bad).is_err());
        }
    }
}
