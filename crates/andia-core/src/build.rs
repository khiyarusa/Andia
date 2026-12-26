//! Doctor و بیلد مدیریت‌شده‌ی حداقلی: تشخیص ابزارها، دانلود با رضایت و کش، ساخت APK دیباگ
//! و نگاشت خطای Gradle به زبان ساده.

use crate::codegen::{write_android_project, COMPOSE_BOM_VERSION, GRADLE_VERSION};
use crate::ir::*;
use crate::validation::{validate, ValidationIssue};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

pub const REQUIRED_COMPILE_SDK: &str = "37.2";
pub const REQUIRED_PLATFORM_DIR: &str = "android-37.2";
pub const REQUIRED_BUILD_TOOLS: &str = "36.0.0";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DoctorCheck {
    pub id: String,
    pub title: String,
    pub status: String,
    pub detail: String,
    pub version: Option<String>,
    pub path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItem {
    pub id: String,
    pub title: String,
    pub size_mb: u32,
    pub source: String,
    pub reason: String,
    pub consent_required: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DoctorReport {
    pub checks: Vec<DoctorCheck>,
    pub ready: bool,
    pub downloads: Vec<DownloadItem>,
}

#[derive(Debug, Clone, Default)]
pub struct DoctorOptions {
    pub java_home: Option<PathBuf>,
    pub gradle_bin: Option<PathBuf>,
    pub android_home: Option<PathBuf>,
    pub cache_dir: Option<PathBuf>,
    pub search_path: Option<std::ffi::OsString>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildReport {
    pub artifact: String,
    pub artifact_path: String,
    pub size_bytes: u64,
    pub sha256: String,
    pub version_name: String,
    pub version_code: u32,
    pub package_id: String,
    pub app_name_fa: String,
    pub signing: String,
    pub permissions: Vec<String>,
    pub dependencies: Vec<String>,
    pub build_ms: u64,
    pub tested: bool,
    pub built_at_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildFailure {
    pub code: String,
    pub title: String,
    pub simple: String,
    pub where_hint: String,
    pub raw: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum BuildOutcome {
    Built {
        report: BuildReport,
    },
    ConsentRequired {
        missing: Vec<String>,
        downloads: Vec<DownloadItem>,
        message: String,
    },
    Failed {
        error: BuildFailure,
    },
}

pub struct BuildOptions {
    pub project_dir: PathBuf,
    pub out_dir: PathBuf,
    pub consent: bool,
    pub allow_network_cache: bool,
    pub gradle_bin: Option<PathBuf>,
    pub android_home: Option<PathBuf>,
    pub java_home: Option<PathBuf>,
    pub cache_dir: Option<PathBuf>,
    pub search_path: Option<std::ffi::OsString>,
}

fn env_path(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}

fn find_in_path(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    find_in_path_value(name, &path)
}

fn find_in_path_value(name: &str, path: &std::ffi::OsStr) -> Option<PathBuf> {
    for dir in std::env::split_paths(path) {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn find_tool(name: &str, opts: &DoctorOptions) -> Option<PathBuf> {
    match &opts.search_path {
        Some(path) => find_in_path_value(name, path),
        None => find_in_path(name),
    }
}

/// خواندن نسخه‌ی اصلی Java از خروجی `java -version`.
pub fn parse_java_major(text: &str) -> Option<u32> {
    for line in text.lines() {
        let trimmed = line.trim();
        let candidates: Vec<&str> = match trimmed.split('"').nth(1) {
            Some(quoted) => vec![quoted],
            None => trimmed.split_whitespace().collect(),
        };
        for candidate in candidates {
            let token = candidate.split_whitespace().next().unwrap_or(candidate);
            if !token.chars().next().is_some_and(|c| c.is_ascii_digit()) {
                continue;
            }
            let parts: Vec<&str> = token.split(['.', '_', '-']).collect();
            if let Some(first) = parts.first().and_then(|p| p.parse::<u32>().ok()) {
                if first == 1 {
                    if let Some(second) = parts.get(1).and_then(|p| p.parse::<u32>().ok()) {
                        return Some(second);
                    }
                } else {
                    return Some(first);
                }
            }
        }
    }
    None
}

/// خواندن نسخه‌ی Gradle از خروجی `gradle -v`.
pub fn parse_gradle_version(text: &str) -> Option<String> {
    let mut words = text.split_whitespace();
    while let Some(word) = words.next() {
        if word.eq_ignore_ascii_case("gradle") {
            if let Some(next) = words.next() {
                let clean: String = next
                    .chars()
                    .take_while(|c| c.is_ascii_digit() || *c == '.')
                    .collect();
                if !clean.is_empty() {
                    return Some(clean);
                }
            }
        }
    }
    text.lines().find_map(|line| {
        line.trim()
            .strip_prefix("Gradle ")
            .map(|v| v.split_whitespace().next().unwrap_or(v).to_string())
    })
}

fn check_java(opts: &DoctorOptions) -> DoctorCheck {
    let java_dir = opts.java_home.clone().or_else(|| env_path("JAVA_HOME"));
    let java_bin = java_dir
        .as_ref()
        .map(|h| h.join("bin").join("java"))
        .filter(|p| p.exists())
        .or_else(|| find_tool("java", opts));
    let Some(bin) = java_bin else {
        return DoctorCheck {
            id: "jdk".into(),
            title: "JDK 17".into(),
            status: "missing".into(),
            detail: "Java پیدا نشد. JDK 17 لازم است تا Gradle کار کند.".into(),
            version: None,
            path: None,
        };
    };
    match Command::new(&bin).arg("-version").output() {
        Ok(out) => {
            let text = format!(
                "{}{}",
                String::from_utf8_lossy(&out.stdout),
                String::from_utf8_lossy(&out.stderr)
            );
            match parse_java_major(&text) {
                Some(major) if major >= 17 => DoctorCheck {
                    id: "jdk".into(),
                    title: "JDK 17".into(),
                    status: "ok".into(),
                    detail: "Java برای بیلد آماده است.".into(),
                    version: Some(major.to_string()),
                    path: Some(bin.display().to_string()),
                },
                Some(major) => DoctorCheck {
                    id: "jdk".into(),
                    title: "JDK 17".into(),
                    status: "error".into(),
                    detail: format!("نسخه‌ی Java {major} است؛ JDK 17 یا بالاتر لازم است."),
                    version: Some(major.to_string()),
                    path: Some(bin.display().to_string()),
                },
                None => DoctorCheck {
                    id: "jdk".into(),
                    title: "JDK 17".into(),
                    status: "error".into(),
                    detail: "نسخه‌ی Java خوانده نشد.".into(),
                    version: None,
                    path: Some(bin.display().to_string()),
                },
            }
        }
        Err(_) => DoctorCheck {
            id: "jdk".into(),
            title: "JDK 17".into(),
            status: "error".into(),
            detail: "اجرای Java ناموفق بود.".into(),
            version: None,
            path: Some(bin.display().to_string()),
        },
    }
}

fn gradle_bin(opts: &DoctorOptions) -> Option<PathBuf> {
    opts.gradle_bin
        .clone()
        .filter(|p| p.exists())
        .or_else(|| env_path("ANDIA_GRADLE").filter(|p| p.exists()))
        .or_else(|| find_tool("gradle", opts))
}

fn cached_gradle(cache: Option<&Path>) -> Option<PathBuf> {
    let cache = cache?;
    let bin = cache
        .join("tools")
        .join(format!("gradle-{GRADLE_VERSION}"))
        .join("bin")
        .join("gradle");
    if bin.exists() {
        Some(bin)
    } else {
        None
    }
}

fn check_gradle(opts: &DoctorOptions) -> DoctorCheck {
    let Some(bin) = gradle_bin(opts).or_else(|| cached_gradle(opts.cache_dir.as_deref())) else {
        return DoctorCheck {
            id: "gradle".into(),
            title: "Gradle 9.8.1".into(),
            status: "missing".into(),
            detail:
                "Gradle پیدا نشد؛ نسخه‌ی قفل‌شده 9.8.1 با رضایت تو دانلود و در کش نگه داشته می‌شود."
                    .into(),
            version: None,
            path: None,
        };
    };
    match Command::new(&bin).arg("-v").output() {
        Ok(out) => {
            let text = format!(
                "{}{}",
                String::from_utf8_lossy(&out.stdout),
                String::from_utf8_lossy(&out.stderr)
            );
            let version = parse_gradle_version(&text);
            match version.as_deref() {
                Some(v) if v == GRADLE_VERSION => DoctorCheck {
                    id: "gradle".into(),
                    title: "Gradle 9.8.1".into(),
                    status: "ok".into(),
                    detail: "نسخه‌ی Gradle با نسخه‌ی قفل‌شده یکی است.".into(),
                    version: Some(v.to_string()),
                    path: Some(bin.display().to_string()),
                },
                Some(v) => DoctorCheck {
                    id: "gradle".into(),
                    title: "Gradle 9.8.1".into(),
                    status: "error".into(),
                    detail: format!(
                        "نسخه‌ی Gradle {v} است ولی پروژه روی {GRADLE_VERSION} قفل شده است."
                    ),
                    version: Some(v.to_string()),
                    path: Some(bin.display().to_string()),
                },
                None => DoctorCheck {
                    id: "gradle".into(),
                    title: "Gradle 9.8.1".into(),
                    status: "error".into(),
                    detail: "نسخه‌ی Gradle خوانده نشد.".into(),
                    version: None,
                    path: Some(bin.display().to_string()),
                },
            }
        }
        Err(_) => DoctorCheck {
            id: "gradle".into(),
            title: "Gradle 9.8.1".into(),
            status: "error".into(),
            detail: "اجرای Gradle ناموفق بود.".into(),
            version: None,
            path: Some(bin.display().to_string()),
        },
    }
}

fn android_home(opts: &DoctorOptions) -> Option<PathBuf> {
    opts.android_home
        .clone()
        .or_else(|| env_path("ANDROID_HOME"))
        .or_else(|| env_path("ANDROID_SDK_ROOT"))
        .or_else(|| env_path("HOME").map(|home| home.join("Android").join("Sdk")))
        .filter(|p| p.exists())
}

fn check_android_sdk(opts: &DoctorOptions) -> Vec<DoctorCheck> {
    let Some(home) = android_home(opts) else {
        return vec![
            DoctorCheck {
                id: "androidSdk".into(),
                title: "Android SDK".into(),
                status: "missing".into(),
                detail: "پوشه‌ی Android SDK پیدا نشد؛ Android Studio یا Command-line Tools لازم است."
                    .into(),
                version: None,
                path: None,
            },
            DoctorCheck {
                id: "buildTools".into(),
                title: "Build Tools 36.0.0".into(),
                status: "missing".into(),
                detail: "Build Tools با نصب SDK می‌آید.".into(),
                version: None,
                path: None,
            },
        ];
    };
    let platform = home.join("platforms").join(REQUIRED_PLATFORM_DIR);
    let build_tools = home.join("build-tools").join(REQUIRED_BUILD_TOOLS);
    vec![
        DoctorCheck {
            id: "androidSdk".into(),
            title: "Android SDK".into(),
            status: if home.exists() { "ok" } else { "missing" }.into(),
            detail: if home.exists() {
                "پوشه‌ی SDK روی سیستم پیدا شد؛ دوباره دانلود نمی‌شود.".into()
            } else {
                "پوشه‌ی SDK پیدا نشد.".into()
            },
            version: Some(format!("platform {REQUIRED_COMPILE_SDK}")),
            path: Some(home.display().to_string()),
        },
        DoctorCheck {
            id: "platform36".into(),
            title: "Android Platform 37.2".into(),
            status: if platform.exists() { "ok" } else { "missing" }.into(),
            detail: if platform.exists() {
                "پلتفرم ۳۷.۲ نصب است.".into()
            } else {
                "پلتفرم Android 37.2 لازم است.".into()
            },
            version: Some(REQUIRED_COMPILE_SDK.to_string()),
            path: Some(platform.display().to_string()),
        },
        DoctorCheck {
            id: "buildTools".into(),
            title: "Build Tools 36.0.0".into(),
            status: if build_tools.exists() {
                "ok"
            } else {
                "missing"
            }
            .into(),
            detail: if build_tools.exists() {
                "Build Tools 36.0.0 نصب است.".into()
            } else {
                "Build Tools 36.0.0 لازم است.".into()
            },
            version: Some(REQUIRED_BUILD_TOOLS.to_string()),
            path: Some(build_tools.display().to_string()),
        },
    ]
}

fn check_cache(opts: &DoctorOptions) -> DoctorCheck {
    let cache = opts
        .cache_dir
        .clone()
        .or_else(|| env_path("XDG_CACHE_HOME").map(|p| p.join("andia")))
        .or_else(|| env_path("HOME").map(|p| p.join(".cache").join("andia")));
    match cache {
        Some(path) => DoctorCheck {
            id: "cache".into(),
            title: "کش دانلود و بیلد".into(),
            status: "ok".into(),
            detail: "کش Gradle و ابزارها نگه داشته می‌شود تا بیلد بعدی سریع‌تر باشد.".into(),
            version: None,
            path: Some(path.display().to_string()),
        },
        None => DoctorCheck {
            id: "cache".into(),
            title: "کش دانلود و بیلد".into(),
            status: "warning".into(),
            detail: "مسیر کش پیدا نشد؛ از پوشه‌ی موقت استفاده می‌شود.".into(),
            version: None,
            path: None,
        },
    }
}

pub fn download_plan(checks: &[DoctorCheck]) -> Vec<DownloadItem> {
    let mut items = Vec::new();
    for check in checks {
        if check.status != "missing" {
            continue;
        }
        match check.id.as_str() {
            "jdk" => items.push(DownloadItem {
                id: "jdk17".into(),
                title: "JDK 17 (Temurin)".into(),
                size_mb: 190,
                source: "https://adoptium.net/temurin/releases/?version=17".into(),
                reason: "برای اجرای Gradle و کامپایل Kotlin لازم است.".into(),
                consent_required: true,
            }),
            "gradle" => items.push(DownloadItem {
                id: "gradle".into(),
                title: format!("Gradle {GRADLE_VERSION}"),
                size_mb: 135,
                source: format!(
                    "https://services.gradle.org/distributions/gradle-{GRADLE_VERSION}-bin.zip"
                ),
                reason: "نسخه‌ی قفل‌شده‌ی پروژه؛ یک‌بار دانلود و در کش نگه داشته می‌شود.".into(),
                consent_required: true,
            }),
            "androidSdk" | "platform36" | "buildTools" => {
                let already = items.iter().any(|i: &DownloadItem| i.id == "androidSdk36");
                if !already {
                    items.push(DownloadItem {
                        id: "androidSdk36".into(),
                        title: "Android SDK 37.2 + Build Tools 36.0.0".into(),
                        size_mb: 320,
                        source: "https://developer.android.com/studio#command-line-tools-only"
                            .into(),
                        reason:
                            "برای ساخت APK: Platform 37.2، Build Tools 36.0.0 و Platform Tools."
                                .into(),
                        consent_required: true,
                    });
                }
            }
            _ => {}
        }
    }
    items
}

pub fn run_doctor() -> DoctorReport {
    run_doctor_with(&DoctorOptions::default())
}

pub fn run_doctor_with(opts: &DoctorOptions) -> DoctorReport {
    let mut checks = vec![check_java(opts), check_gradle(opts)];
    checks.extend(check_android_sdk(opts));
    checks.push(check_cache(opts));
    let required_ok = ["jdk", "gradle", "androidSdk", "platform36", "buildTools"]
        .iter()
        .all(|id| {
            checks
                .iter()
                .find(|c| c.id == *id)
                .is_some_and(|c| c.status == "ok")
        });
    let downloads = download_plan(&checks);
    DoctorReport {
        checks,
        ready: required_ok,
        downloads,
    }
}

/// نگاشت خطای خام Gradle به پیام کوتاه فارسی و محل احتمالی مشکل.
pub fn map_gradle_error(raw: &str) -> BuildFailure {
    let lower = raw.to_ascii_lowercase();
    let tail = sanitize_raw(raw);
    let (code, title, simple, where_hint) = if lower.contains("sdk location not found")
        || lower.contains("android_home")
        || lower.contains("sdk.dir")
    {
        (
            "sdkMissing",
            "Android SDK پیدا نشد",
            "ابزار ساخت اندروید روی این سیستم پیدا نشد. اول از بخش خروجی دکمه‌ی Doctor را بزن تا مسیر SDK و ابزارهای لازم آماده شود.",
            "بخش خروجی › Doctor",
        )
    } else if lower.contains("could not resolve")
        || lower.contains("network is unreachable")
        || lower.contains("connect timed out")
        || lower.contains("unknown host")
    {
        (
            "network",
            "اتصال به مخزن کتابخانه‌ها قطع است",
            "کتابخانه‌های لازم دانلود نشدند. اتصال یا آینه‌ی مخزن را بررسی کن و دوباره بساز؛ کش قبلی پاک نمی‌شود.",
            "بخش خروجی › بیلد",
        )
    } else if lower.contains("unsupported class file major")
        || lower.contains("requires gradle")
        || lower.contains("minimum supported gradle")
        || lower.contains("kotlin gradle plugin")
    {
        (
            "toolchain",
            "نسخه‌ی ابزارها با هم نمی‌خواند",
            "نسخه‌ی JDK/Gradle با نسخه‌های قفل‌شده‌ی پروژه یکی نیست. JDK 17 و Gradle 9.8.1 را از Doctor استفاده کن.",
            "بخش خروجی › Doctor",
        )
    } else if lower.contains("unresolved reference")
        || lower.contains("compilation error")
        || lower.contains(" e: file:")
    {
        let place = if lower.contains("screens.kt") {
            "صفحه‌های برنامه"
        } else if lower.contains("appstate.kt") {
            "منطق و استیت برنامه"
        } else if lower.contains("theme.kt") {
            "تم برنامه"
        } else if lower.contains("components.kt") {
            "اجزای مشترک"
        } else {
            "کد سفارشی یا یکی از صفحه‌ها"
        };
        (
            "compile",
            "کد برنامه کامپایل نشد",
            "یک بخش از کد خطا دارد. متن خام را برای برنامه‌نویس نگه دار و اگر از کد سفارشی استفاده کرده‌ای همان را بررسی کن.",
            match place {
                "صفحه‌های برنامه" => "صفحه‌های برنامه",
                "منطق و استیت برنامه" => "منطق برنامه",
                "تم برنامه" => "تم برنامه",
                "اجزای مشترک" => "اجزای مشترک",
                _ => "کد سفارشی",
            },
        )
    } else if lower.contains("aapt")
        || lower.contains("resource")
        || lower.contains("androidmanifest.xml")
        || lower.contains("manifest merger")
    {
        (
            "resource",
            "منابع یا مانیفست برنامه مشکل دارد",
            "یکی از منابع (متن، تصویر، فونت یا آیکون) یا مانیفست درست ساخته نشد. خروجی کد را دوباره بساز و اگر خطا ماند متن خام را ببین.",
            "منابع و تنظیمات برنامه",
        )
    } else if lower.contains("permission denied")
        || lower.contains("read-only file system")
        || lower.contains("no such file")
    {
        (
            "fs",
            "دسترسی به فایل ممکن نشد",
            "پوشه‌ی پروژه یا کش قابل نوشتن نیست. مسیر پروژه را بررسی کن و دوباره تلاش کن.",
            "پوشه‌ی پروژه یا کش",
        )
    } else if lower.contains("outofmemory") || lower.contains("heap space") {
        (
            "memory",
            "حافظه‌ی بیلد کم آمد",
            "Gradle حافظه‌ی کافی نداشت؛ پنجره‌های سنگین را ببند یا سقف حافظه‌ی بیلد را زیاد کن.",
            "بخش خروجی › بیلد",
        )
    } else if lower.contains("keystore") || lower.contains("jarsigner") || lower.contains("signing")
    {
        (
            "signing",
            "امضای ریلیز مشکل دارد",
            "رمز یا مسیر کی‌استور درست نیست؛ رمز هرگز در لاگ نمی‌آید. مسیر و نام مستعار را بررسی کن.",
            "بخش خروجی › امضا و AAB",
        )
    } else {
        (
            "unknown",
            "ساخت اپ کامل نشد",
            "Gradle با خطا متوقف شد. متن خام در بخش جزئیات برای برنامه‌نویس هست؛ بعد از رفع مشکل دوباره بساز.",
            "بخش خروجی › بیلد",
        )
    };
    BuildFailure {
        code: code.into(),
        title: title.into(),
        simple: simple.into(),
        where_hint: where_hint.into(),
        raw: tail,
    }
}

fn sanitize_raw(raw: &str) -> String {
    let sensitive = |line: &str| {
        let lower = line.to_ascii_lowercase();
        lower.contains("token")
            || lower.contains("secret")
            || lower.contains("password")
            || line.contains("sk-")
            || line.contains("ghp_")
            || line.contains("github_pat_")
            || line.contains("AKIA")
            || line.contains("AIza")
            || line.contains("xoxb-")
            || line.contains("BEGIN PRIVATE KEY")
            || line.contains("BEGIN RSA PRIVATE KEY")
            || line.contains("BEGIN OPENSSH PRIVATE KEY")
    };
    let mut out = String::new();
    for line in raw
        .lines()
        .rev()
        .take(41)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
    {
        let filtered = if sensitive(line) {
            "[خط حاوی اطلاعات حساس حذف شد]"
        } else {
            line
        };
        out.push_str(filtered);
        out.push('\n');
    }
    out
}

fn permissions_for(ir: &ProjectIr) -> Vec<String> {
    let mut set = std::collections::BTreeSet::new();
    for cap in &ir.native.capabilities {
        if cap.enabled {
            for p in &cap.permissions {
                set.insert(p.clone());
            }
        }
    }
    set.into_iter().collect()
}

fn gradle_failure_from_output(output: &str) -> BuildFailure {
    map_gradle_error(output)
}

/// ساخت APK دیباگ مدیریت‌شده. بدون رضایت، هیچ دانلودی شروع نمی‌شود.
pub fn build_debug_apk(ir: &ProjectIr, opts: &BuildOptions) -> BuildOutcome {
    if let Err(issues) = validate(ir) {
        return BuildOutcome::Failed {
            error: BuildFailure {
                code: "invalidIr".into(),
                title: "پروژه معتبر نیست".into(),
                simple: "اول خطاهای پروژه را درست کن؛ ساخت APK تا معتبر شدن پروژه شروع نمی‌شود."
                    .into(),
                where_hint: "بازرس یا بخش خطاهای پروژه".into(),
                raw: serde_json::to_string(&issues).unwrap_or_default(),
            },
        };
    }
    let doctor_opts = DoctorOptions {
        java_home: opts.java_home.clone(),
        gradle_bin: opts.gradle_bin.clone(),
        android_home: opts.android_home.clone(),
        cache_dir: opts.cache_dir.clone(),
        search_path: None,
    };
    let report = run_doctor_with(&doctor_opts);
    if !report.ready {
        let missing: Vec<String> = report
            .checks
            .iter()
            .filter(|c| c.status != "ok" && c.id != "cache")
            .map(|c| format!("{}: {}", c.title, c.detail))
            .collect();
        if !opts.consent || !report.downloads.is_empty() {
            // دانلود Gradle در صورت رضایت و نبودن آن
            if opts.consent
                && opts.allow_network_cache
                && report.downloads.iter().all(|d| d.id == "gradle")
            {
                if let Some(cache) = &opts.cache_dir {
                    if let Ok(path) = download_cached_gradle(cache) {
                        let opts2 = DoctorOptions {
                            java_home: opts.java_home.clone(),
                            gradle_bin: Some(path.clone()),
                            android_home: opts.android_home.clone(),
                            cache_dir: opts.cache_dir.clone(),
                            search_path: Some(std::ffi::OsString::new()),
                        };
                        let retry = run_doctor_with(&opts2);
                        if retry.ready {
                            let opts_ok = BuildOptions {
                                project_dir: opts.project_dir.clone(),
                                out_dir: opts.out_dir.clone(),
                                consent: true,
                                allow_network_cache: opts.allow_network_cache,
                                gradle_bin: Some(path),
                                android_home: opts.android_home.clone(),
                                java_home: opts.java_home.clone(),
                                cache_dir: opts.cache_dir.clone(),
                                search_path: Some(std::ffi::OsString::new()),
                            };
                            return run_gradle_build(ir, &opts_ok);
                        }
                    }
                }
            }
            return BuildOutcome::ConsentRequired {
                missing,
                downloads: report.downloads,
                message: if opts.consent {
                    "ابزارهای لازم هنوز آماده نیستند؛ برای نصب JDK یا Android SDK از Doctor راهنما را دنبال کن.".into()
                } else {
                    "برای ساخت APK چند ابزار لازم است. حجم و منبع هر دانلود را ببین و با رضایت خودت ادامه بده.".into()
                },
            };
        }
    }
    run_gradle_build(ir, opts)
}

fn run_gradle_build(ir: &ProjectIr, opts: &BuildOptions) -> BuildOutcome {
    if let Err(err) = write_android_project(ir, &opts.project_dir) {
        return BuildOutcome::Failed {
            error: BuildFailure {
                code: "codegen".into(),
                title: "ساخت کد پروژه ناموفق بود".into(),
                simple: format!("کد پروژه ساخته نشد: {err}"),
                where_hint: "بخش خروجی".into(),
                raw: String::new(),
            },
        };
    }
    let doctor_opts = DoctorOptions {
        java_home: opts.java_home.clone(),
        gradle_bin: opts.gradle_bin.clone(),
        android_home: opts.android_home.clone(),
        cache_dir: opts.cache_dir.clone(),
        search_path: opts.search_path.clone(),
    };
    let gradle = gradle_bin(&doctor_opts).or_else(|| cached_gradle(opts.cache_dir.as_deref()));
    let Some(gradle) = gradle else {
        return BuildOutcome::ConsentRequired {
            missing: vec!["gradle".into()],
            downloads: download_plan(&[check_gradle(&doctor_opts)]),
            message: "Gradle روی سیستم پیدا نشد.".into(),
        };
    };
    let started = Instant::now();
    let mut cmd = Command::new(&gradle);
    cmd.arg("assembleDebug")
        .arg("--no-daemon")
        .arg("--stacktrace")
        .current_dir(&opts.project_dir);
    if let Some(home) = android_home(&doctor_opts) {
        cmd.env("ANDROID_HOME", &home)
            .env("ANDROID_SDK_ROOT", &home);
    }
    if let Some(java) = opts.java_home.clone().or_else(|| env_path("JAVA_HOME")) {
        cmd.env("JAVA_HOME", java);
    }
    if let Some(cache) = &opts.cache_dir {
        let _ = std::fs::create_dir_all(cache.join("gradle-home"));
        cmd.env("GRADLE_USER_HOME", cache.join("gradle-home"));
    }
    match cmd.output() {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout).to_string();
            let stderr = String::from_utf8_lossy(&out.stderr).to_string();
            if !out.status.success() {
                let combined = format!("{stderr}\n{stdout}");
                return BuildOutcome::Failed {
                    error: gradle_failure_from_output(&combined),
                };
            }
            let apk_src = opts
                .project_dir
                .join("app/build/outputs/apk/debug/app-debug.apk");
            let Some(apk_bytes) = std::fs::read(&apk_src).ok() else {
                return BuildOutcome::Failed {
                    error: map_gradle_error("APK output missing after assembleDebug"),
                };
            };
            if let Err(err) = std::fs::create_dir_all(&opts.out_dir) {
                return BuildOutcome::Failed {
                    error: BuildFailure {
                        code: "fs".into(),
                        title: "پوشه‌ی خروجی ساخته نشد".into(),
                        simple: format!("پوشه‌ی خروجی قابل ساخت نیست: {err}"),
                        where_hint: "بخش خروجی".into(),
                        raw: String::new(),
                    },
                };
            }
            let short_pkg = ir
                .app
                .package_id
                .rsplit('.')
                .next()
                .unwrap_or("app")
                .to_string();
            let artifact = format!("{short_pkg}-{}-debug.apk", ir.app.version_name);
            let apk_out = opts.out_dir.join(&artifact);
            let tmp = apk_out.with_extension("apk-tmp");
            if let Err(err) =
                std::fs::write(&tmp, &apk_bytes).and_then(|_| std::fs::rename(&tmp, &apk_out))
            {
                return BuildOutcome::Failed {
                    error: BuildFailure {
                        code: "fs".into(),
                        title: "ذخیره‌ی APK ناموفق بود".into(),
                        simple: format!("فایل خروجی ذخیره نشد: {err}"),
                        where_hint: "بخش خروجی".into(),
                        raw: String::new(),
                    },
                };
            }
            let sha = Sha256::digest(&apk_bytes);
            let sha_hex: String = sha.iter().map(|b| format!("{b:02x}")).collect();
            let report = BuildReport {
                artifact: artifact.clone(),
                artifact_path: apk_out.display().to_string(),
                size_bytes: apk_bytes.len() as u64,
                sha256: sha_hex,
                version_name: ir.app.version_name.clone(),
                version_code: ir.app.version_code,
                package_id: ir.app.package_id.clone(),
                app_name_fa: ir.app.name_fa.clone(),
                signing: "debug".into(),
                permissions: permissions_for(ir),
                dependencies: vec![
                    "androidx.activity:activity-compose:1.13.1".to_string(),
                    format!("androidx.compose:compose-bom:{COMPOSE_BOM_VERSION}"),
                    "androidx.compose.ui:ui (BOM)".into(),
                    "androidx.compose.foundation:foundation (BOM)".into(),
                    "androidx.compose.material3:material3 (BOM)".into(),
                ],
                build_ms: started.elapsed().as_millis() as u64,
                tested: false,
                built_at_ms: SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| d.as_millis() as u64)
                    .unwrap_or(0),
            };
            let report_json = serde_json::to_string_pretty(&report).unwrap_or_default();
            let report_path = opts.out_dir.join("report.json");
            let _ = std::fs::write(&report_path, report_json);
            BuildOutcome::Built { report }
        }
        Err(err) => BuildOutcome::Failed {
            error: BuildFailure {
                code: "spawn".into(),
                title: "اجرای Gradle ممکن نشد".into(),
                simple: format!("Gradle اجرا نشد: {err}"),
                where_hint: "بخش خروجی › Doctor".into(),
                raw: String::new(),
            },
        },
    }
}

fn download_cached_gradle(cache: &Path) -> Result<PathBuf, String> {
    let tools_dir = cache.join("tools");
    std::fs::create_dir_all(&tools_dir).map_err(|e| e.to_string())?;
    let extracted = tools_dir.join(format!("gradle-{GRADLE_VERSION}"));
    let bin = extracted.join("bin").join("gradle");
    if bin.exists() {
        return Ok(bin);
    }
    let zip = tools_dir.join(format!("gradle-{GRADLE_VERSION}-bin.zip"));
    if !zip.exists() {
        let url =
            format!("https://services.gradle.org/distributions/gradle-{GRADLE_VERSION}-bin.zip");
        let status = Command::new("curl")
            .args(["-fL", "--retry", "2", "-o"])
            .arg(&zip)
            .arg(&url)
            .status()
            .map_err(|e| e.to_string())?;
        if !status.success() {
            let _ = std::fs::remove_file(&zip);
            return Err("دانلود Gradle ناموفق بود".into());
        }
    }
    let status = Command::new("unzip")
        .arg("-q")
        .arg("-o")
        .arg(&zip)
        .arg("-d")
        .arg(&tools_dir)
        .status()
        .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("باز کردن Gradle ناموفق بود".into());
    }
    Ok(bin)
}

/// چکیده‌ی امن برای نمایش در رابط بدون متن خام.
pub fn simple_build_error_printer(raw: &str) -> String {
    let mapped = map_gradle_error(raw);
    format!("{}: {}", mapped.title, mapped.simple)
}

pub fn validate_ir_for_build(ir: &ProjectIr) -> Result<(), Vec<ValidationIssue>> {
    validate(ir)
}
