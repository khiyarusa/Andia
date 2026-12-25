//! خواندن، نوشتن و مهاجرت IR. مهاجرت تابع خالص است و هیچ داده‌ای را بی‌صدا دور نمی‌ریزد.

use crate::ir::{ProjectIr, Theme, CURRENT_SCHEMA_VERSION};
use crate::validation::{validate, ValidationIssue};
use serde_json::Value;

#[derive(Debug, thiserror::Error)]
pub enum IrError {
    #[error("ساختار IR خوانده نشد: {0}")]
    Parse(#[from] serde_json::Error),
    #[error("IR معتبر نیست")]
    Invalid(Vec<ValidationIssue>),
}

/// خواندن IR از متن با مهاجرت نسخه‌های قدیمی و اعتبارسنجی کامل.
pub fn parse_and_validate(text: &str) -> Result<ProjectIr, IrError> {
    let value: Value = serde_json::from_str(text)?;
    let ir = migrate_value(value).map_err(IrError::Invalid)?;
    validate(&ir).map_err(IrError::Invalid)?;
    Ok(ir)
}

/// مهاجرت خالص از هر نسخه‌ی شناخته‌شده به نسخه‌ی کنونی.
pub fn migrate_value(mut value: Value) -> Result<ProjectIr, Vec<ValidationIssue>> {
    let version = value
        .get("schemaVersion")
        .and_then(Value::as_u64)
        .unwrap_or(0);
    match version {
        v if v == u64::from(CURRENT_SCHEMA_VERSION) => {
            serde_json::from_value(value).map_err(|err| {
                vec![ValidationIssue::new(
                    "schema.parse",
                    format!("ساختار IR معتبر نیست: {err}"),
                    "$",
                )]
            })
        }
        0 => {
            if let Some(obj) = value.as_object() {
                let allowed = [
                    "schemaVersion",
                    "version",
                    "versionCode",
                    "name",
                    "appName",
                    "package",
                    "packageId",
                    "screens",
                    "pages",
                    "theme",
                    "navigation",
                    "data",
                    "logic",
                    "native",
                    "i18n",
                    "assets",
                    "output",
                ];
                let unknown: Vec<String> = obj
                    .keys()
                    .filter(|k| !allowed.contains(&k.as_str()))
                    .cloned()
                    .collect();
                if !unknown.is_empty() {
                    return Err(vec![ValidationIssue::new(
                        "migration.unknownField",
                        format!(
                            "فیلدهای ناشناخته‌ی نسخه‌ی ۰ پیدا شد و مهاجرت بی‌صدا آن‌ها را دور نمی‌ریزد: {}",
                            unknown.join("، ")
                        ),
                        "$",
                    )]);
                }
            }
            migrate_v0_to_v1(&mut value);
            serde_json::from_value(value).map_err(|err| {
                vec![ValidationIssue::new(
                    "migration.parse",
                    format!("مهاجرت نسخه‌ی ۰ کامل نشد: {err}"),
                    "$",
                )]
            })
        }
        other => Err(vec![ValidationIssue::new(
            "schema.unsupported",
            format!(
                "نسخه‌ی اسکیمای IR ({other}) پشتیبانی نمی‌شود؛ نسخه‌ی مجاز {} است",
                CURRENT_SCHEMA_VERSION
            ),
            "schemaVersion",
        )]),
    }
}

/// مهاجرت نسخه‌ی ۰ قدیمی: نام‌ها و ساختار قدیمی به اسکیمای ۱ نگاشت می‌شوند و
/// صفحه‌ها، داده و متن‌ها دست‌نخورده می‌مانند.
fn migrate_v0_to_v1(value: &mut Value) {
    let Some(obj) = value.as_object_mut() else {
        return;
    };
    obj.insert("schemaVersion".into(), Value::from(CURRENT_SCHEMA_VERSION));

    // app: v0 used {name, package, version} at root.
    if !obj.contains_key("app") {
        let name_fa = obj
            .remove("name")
            .or_else(|| obj.remove("appName"))
            .and_then(|v| v.as_str().map(str::to_string))
            .unwrap_or_else(|| "برنامه‌ی من".to_string());
        let package_id = obj
            .remove("package")
            .or_else(|| obj.remove("packageId"))
            .and_then(|v| v.as_str().map(str::to_string))
            .unwrap_or_else(|| "ir.andia.app".to_string());
        let version_name = obj
            .remove("version")
            .and_then(|v| {
                v.as_str()
                    .map(str::to_string)
                    .or_else(|| v.as_f64().map(|n| format!("{n:.1}")))
            })
            .unwrap_or_else(|| "1.0.0".to_string());
        let version_code = obj
            .remove("versionCode")
            .and_then(|v| v.as_u64())
            .unwrap_or(1);
        let pages = obj
            .get("pages")
            .or_else(|| obj.get("screens"))
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let start_page_id = pages
            .first()
            .and_then(|p| p.get("id"))
            .and_then(Value::as_str)
            .unwrap_or("page_home")
            .to_string();
        obj.insert(
            "app".into(),
            serde_json::json!({
                "nameFa": name_fa,
                "nameEn": "My App",
                "packageId": package_id,
                "versionName": version_name,
                "versionCode": version_code,
                "startPageId": start_page_id
            }),
        );
    }

    // screens -> pages
    if !obj.contains_key("pages") {
        if let Some(screens) = obj.remove("screens") {
            obj.insert("pages".into(), screens);
        }
    }

    if !obj.contains_key("theme") {
        obj.insert(
            "theme".into(),
            serde_json::to_value(Theme::default()).unwrap_or(Value::Null),
        );
    }
    if !obj.contains_key("navigation") {
        let start = obj
            .get("app")
            .and_then(|a| a.get("startPageId"))
            .cloned()
            .unwrap_or_else(|| Value::from("page_home"));
        obj.insert(
            "navigation".into(),
            serde_json::json!({"startPageId": start, "tabs": [], "drawer": [], "deeplinks": []}),
        );
    }
    if !obj.contains_key("data") {
        obj.insert("data".into(), serde_json::json!({"tables": []}));
    }
    if !obj.contains_key("logic") {
        obj.insert(
            "logic".into(),
            serde_json::json!({"appState": [], "workflows": [], "validations": []}),
        );
    }
    if !obj.contains_key("native") {
        obj.insert("native".into(), serde_json::json!({"capabilities": []}));
    }
    if !obj.contains_key("i18n") {
        obj.insert(
            "i18n".into(),
            serde_json::json!({
                "defaultLocale": "fa",
                "locales": [{"code": "fa", "name": "فارسی", "dir": "rtl"}],
                "strings": {"fa": {}}
            }),
        );
    }
    if !obj.contains_key("assets") {
        obj.insert("assets".into(), Value::Array(Vec::new()));
    }
    if !obj.contains_key("output") {
        obj.insert(
            "output".into(),
            serde_json::json!({"outputType": "apk", "signing": "debug"}),
        );
    }
}
