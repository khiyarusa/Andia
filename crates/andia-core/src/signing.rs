//! امضای ریلیز، کی‌استور امن و بررسی بسته‌ی AAB (مرحله ۴۲).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeystoreRequest {
    pub alias: String,
    pub store_path: String,
    pub password: String,
    pub confirm_password: String,
    pub dname: String,
    pub validity_days: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SigningError {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeytoolPlan {
    pub args: Vec<String>,
    pub env_names: Vec<String>,
    pub password_in_args: bool,
}

/// requires: alias/مسیر/رمز معتبر؛ ensures: آرگومان هیچ‌وقت رمز خام ندارد.
pub fn plan_keytool(req: &KeystoreRequest) -> Result<KeytoolPlan, SigningError> {
    let fail = |code: &str, msg: &str| SigningError {
        code: code.into(),
        message: msg.into(),
    };
    if !(3..=31).contains(&req.alias.len())
        || !req
            .alias
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(fail("alias", "نام مستعار کی‌استور معتبر نیست."));
    }
    if !(req.store_path.ends_with(".jks") || req.store_path.ends_with(".keystore")) {
        return Err(fail(
            "path",
            "مسیر کی‌استور باید به .jks یا .keystore ختم شود.",
        ));
    }
    if req.store_path.contains("..")
        || req.store_path.contains('\n')
        || req.store_path.contains(' ')
    {
        return Err(fail("path", "مسیر کی‌استور ناامن است."));
    }
    if req.password.chars().count() < 12 {
        return Err(fail("password", "رمز کی‌استور باید دست‌کم ۱۲ نویسه باشد."));
    }
    if req.password != req.confirm_password {
        return Err(fail("password", "رمز و تکرارش یکی نیستند."));
    }
    if req.password.chars().any(char::is_whitespace) {
        return Err(fail("password", "رمز نباید فاصله داشته باشد."));
    }
    let lower = req.password.to_ascii_lowercase();
    if [
        "password",
        "12345678",
        "123456789",
        "qwerty123",
        "admin123",
        "letmein1",
    ]
    .contains(&lower.as_str())
    {
        return Err(fail("password", "این رمز حدس‌زدنی است."));
    }
    if req.dname.trim().is_empty() {
        return Err(fail("dname", "نام صاحب کلید خالی است."));
    }
    if !(365..=36500).contains(&req.validity_days) {
        return Err(fail("validity", "اعتبار کلید باید بین ۱ تا ۱۰۰ سال باشد."));
    }
    Ok(KeytoolPlan {
        args: vec![
            "-genkeypair".into(),
            "-v".into(),
            "-keystore".into(),
            req.store_path.clone(),
            "-alias".into(),
            req.alias.clone(),
            "-keyalg".into(),
            "RSA".into(),
            "-keysize".into(),
            "2048".into(),
            "-validity".into(),
            req.validity_days.to_string(),
            "-dname".into(),
            req.dname.clone(),
            "-storepass:env".into(),
            "ANDIA_KEYSTORE_PASSWORD".into(),
            "-keypass:env".into(),
            "ANDIA_KEY_PASSWORD".into(),
        ],
        env_names: vec![
            "ANDIA_KEYSTORE_PASSWORD".into(),
            "ANDIA_KEY_PASSWORD".into(),
            "ANDIA_KEYSTORE_PATH".into(),
            "ANDIA_KEY_ALIAS".into(),
        ],
        password_in_args: false,
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BundleVerification {
    pub ok: bool,
    pub has_manifest: bool,
    pub has_dex: bool,
    pub has_resources: bool,
    pub signed: bool,
    pub missing: Vec<String>,
    pub human: String,
}

/// requires: فهرست کامل ورودی‌های AAB و وضعیت امضا؛ ensures: نقص با پیام فارسی گزارش می‌شود.
pub fn verify_bundle_entries(entries: &[String], signed: bool) -> BundleVerification {
    let norm = |e: &str| {
        e.trim_start_matches("./")
            .trim_start_matches('/')
            .to_string()
    };
    let has_manifest = entries
        .iter()
        .any(|e| norm(e) == "base/manifest/AndroidManifest.xml");
    let has_dex = entries.iter().any(|e| {
        let n = norm(e);
        n.starts_with("base/dex/classes") && n.ends_with(".dex")
    });
    let has_resources = entries
        .iter()
        .any(|e| norm(e).starts_with("base/res/") || norm(e) == "base/resources.pb");
    let mut missing = Vec::new();
    if !has_manifest {
        missing.push("base/manifest/AndroidManifest.xml".into());
    }
    if !has_dex {
        missing.push("base/dex/classes.dex".into());
    }
    if !has_resources {
        missing.push("base/res".into());
    }
    if !signed {
        missing.push("امضای معتبر".into());
    }
    let ok = missing.is_empty();
    BundleVerification {
        ok,
        has_manifest,
        has_dex,
        has_resources,
        signed,
        human: if ok {
            "بسته‌ی AAB کامل و امضاشده است و برای فروشگاه آماده است.".into()
        } else {
            format!("بسته‌ی AAB ناقص است: {}", missing.join("، "))
        },
        missing,
    }
}

/// پنهان‌کردن رمز و بلوک کلید از هر متن لاگ یا خطا.
pub fn redact_signing(text: &str, secrets: &[&str]) -> String {
    let mut out = text.to_string();
    for s in secrets {
        if !s.is_empty() {
            out = out.replace(s, "•••");
        }
    }
    let mut lines = Vec::new();
    let mut in_key = false;
    for line in out.lines() {
        if line.contains("BEGIN") && line.contains("PRIVATE KEY") {
            in_key = true;
            lines.push("•••".to_string());
            continue;
        }
        if in_key {
            if line.contains("END") && line.contains("PRIVATE KEY") {
                in_key = false;
            }
            continue;
        }
        let lower = line.to_ascii_lowercase();
        if lower.contains("password") || lower.contains("storepass") || lower.contains("keypass") {
            lines.push("•••".to_string());
        } else {
            lines.push(line.to_string());
        }
    }
    lines.join("\n")
}
