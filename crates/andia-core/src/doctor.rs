//! Doctor کامل: شناسایی نصب ناقص، آینه‌ی قابل تنظیم، ادامه‌ی دانلود قطع‌شده و تعمیر (مرحله ۴۳).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolPresence {
    pub jdk: bool,
    pub gradle: bool,
    pub android_sdk: bool,
    pub build_tools: bool,
    pub platform: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DoctorPlan {
    pub ready: bool,
    pub missing: Vec<String>,
    pub repairs: Vec<String>,
    pub mirror: String,
    pub consent_required: bool,
    pub resume_from: Vec<(String, u64)>,
}

pub fn resolve_mirror(custom: Option<&str>) -> Result<String, String> {
    let trimmed = custom.unwrap_or("").trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok("https://dl.google.com/android/repository".into());
    }
    if !trimmed.starts_with("https://")
        || trimmed.len() < 12
        || trimmed.contains(' ')
        || trimmed.contains('@')
        || trimmed.contains("..")
    {
        return Err("آدرس آینه باید https کامل و امن باشد.".into());
    }
    Ok(trimmed.to_string())
}

/// requires: وضعیت حضور ابزارها و بایت‌های ذخیره‌شده‌ی دانلود؛ ensures: دانلود تکراری بی‌دلیل و بدون رضایت برنامه‌ریزی نمی‌شود.
pub fn plan_doctor(
    presence: &ToolPresence,
    installed_versions_ok: bool,
    partial: &[(String, u64)],
    custom_mirror: Option<&str>,
) -> Result<DoctorPlan, String> {
    let mirror = resolve_mirror(custom_mirror)?;
    let mut missing = Vec::new();
    let mut repairs = Vec::new();
    if !presence.jdk {
        missing.push("jdk17".to_string());
    }
    if !presence.gradle {
        missing.push("gradle".to_string());
    }
    if !presence.android_sdk {
        missing.push("androidSdk".to_string());
    } else {
        if !presence.build_tools {
            missing.push("buildTools".to_string());
            repairs.push("نصب ناقص build-tools؛ فقط همین بسته تعمیر می‌شود.".to_string());
        }
        if !presence.platform {
            missing.push("platform".to_string());
            repairs.push(
                "پلتفرم android-37.2 ناقص است؛ دوباره از کش یا دانلود کامل می‌شود.".to_string(),
            );
        }
    }
    if !installed_versions_ok {
        repairs
            .push("نسخه‌ی ابزار با نسخه‌ی قفل‌شده یکی نیست؛ جایگزینی کنترل‌شده لازم است.".to_string());
    }
    let ready = missing.is_empty() && installed_versions_ok;
    let resume_from: Vec<(String, u64)> = if ready {
        Vec::new()
    } else {
        partial
            .iter()
            .filter(|(id, bytes)| missing.iter().any(|m| m == id) && *bytes > 0)
            .cloned()
            .collect()
    };
    Ok(DoctorPlan {
        ready,
        missing,
        repairs,
        mirror,
        consent_required: !ready,
        resume_from,
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadState {
    pub id: String,
    pub total_bytes: u64,
    pub received_bytes: u64,
    pub percent: u64,
    pub cancelled: bool,
    pub done: bool,
    pub message: String,
}

pub fn advance_download(resume: u64, total: u64, chunk: u64) -> DownloadState {
    let total = total.max(1);
    let start = resume.min(total);
    let received = start.saturating_add(chunk).min(total);
    let percent = received.saturating_mul(100) / total;
    DownloadState {
        id: "download".into(),
        total_bytes: total,
        received_bytes: received,
        percent,
        cancelled: false,
        done: received == total,
        message: if received == total {
            "دانلود کامل شد و با کش ذخیره شد.".into()
        } else {
            format!("{percent}٪ دانلود شد؛ قطع شود از همین‌جا ادامه می‌یابد.")
        },
    }
}

pub fn cancel_download(state: &mut DownloadState) {
    state.cancelled = true;
    state.message = "لغو شد؛ بخش دانلودشده در کش برای ادامه می‌ماند.".into();
}

pub fn repair_plan(presence: &ToolPresence) -> Vec<String> {
    let mut steps = Vec::new();
    if presence.android_sdk && !presence.build_tools {
        steps.push("حذف پوشه‌ی ناقص build-tools و نصب دوباره‌ی 36.0.0 با رضایت.".into());
    }
    if presence.android_sdk && !presence.platform {
        steps.push("حذف پوشه‌ی ناقص platforms/android-37.2 و نصب دوباره‌ی 37.2.".into());
    }
    if !presence.jdk {
        steps.push("نصب JDK 17 کنار نسخه‌ی موجود بدون دست‌زدن به بقیه.".into());
    }
    if !presence.gradle {
        steps.push("نصب Gradle 9.8.1 در کش مدیریت‌شده‌ی Andia.".into());
    }
    if !presence.android_sdk {
        steps.push("دریافت Android SDK با نمایش حجم و رضایت کاربر.".into());
    }
    steps
}
