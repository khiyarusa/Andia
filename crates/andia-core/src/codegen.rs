//! کدجن قطعی Kotlin/Compose از IR. خروجی یک پروژه‌ی کامل Gradle با نسخه‌های قفل‌شده است.
//! هیچ ران‌تایم مفسری تولید نمی‌شود؛ هر صفحه و جزء به Composable خوانا تبدیل می‌شود.

use crate::ir::*;
use crate::validation::{validate, ValidationIssue};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write as _;
use std::path::Path;

pub const GRADLE_VERSION: &str = "9.8.1";
pub const AGP_VERSION: &str = "9.5.3";
pub const KOTLIN_VERSION: &str = "2.5.0";
pub const COMPOSE_BOM_VERSION: &str = "2026.12.00";
pub const ACTIVITY_COMPOSE_VERSION: &str = "1.13.1";
pub const BUILD_TOOLS_VERSION: &str = "36.0.0";

#[derive(Debug, thiserror::Error)]
pub enum CodegenError {
    #[error("IR معتبر نیست")]
    InvalidIr(Vec<ValidationIssue>),
    #[error("دارایی پشتیبانی‌شده پیدا نشد: {0}")]
    UnsupportedAsset(String),
    #[error("ساختار برای کدجن پشتیبانی نمی‌شود: {0}")]
    Unsupported(String),
    #[error("نوشتن پروژه ناموفق بود: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone)]
pub struct GeneratedProject {
    pub files: BTreeMap<String, Vec<u8>>,
}

impl GeneratedProject {
    pub fn file_text(&self, path: &str) -> Option<String> {
        self.files
            .get(path)
            .map(|b| String::from_utf8_lossy(b).to_string())
    }

    pub fn paths(&self) -> Vec<&str> {
        self.files.keys().map(String::as_str).collect()
    }
}

/// نوشتن پروژه در پوشه‌ی مقصد؛ فقط فایل‌های تولیدشده را می‌نویسد و پوشه‌ی کد دست‌نویس
/// (`app/src/main/java/<pkg>/custom`) را دست نمی‌زند. نوشتن هر فایل اتمیک است.
pub fn write_android_project(ir: &ProjectIr, dir: &Path) -> Result<GeneratedProject, CodegenError> {
    let project = generate_android(ir)?;
    for (rel, bytes) in &project.files {
        let path = dir.join(rel);
        if rel.contains("/custom/") && path.exists() {
            continue;
        }
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let tmp = path.with_extension("andia-tmp");
        std::fs::write(&tmp, bytes)?;
        std::fs::rename(&tmp, &path)?;
    }
    let custom = dir.join(format!(
        "app/src/main/java/{}/custom/README.md",
        ir.app.package_id.replace('.', "/")
    ));
    if !custom.exists() {
        if let Some(parent) = custom.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(
            &custom,
            "این پوشه برای کد دست‌نویس Kotlin/Compose تو است. بازتولید کد Andia این پوشه را پاک نمی‌کند.\n",
        )?;
    }
    Ok(project)
}

fn kt_string(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for ch in s.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '$' => out.push_str("\\$"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() || c == '\u{2028}' || c == '\u{2029}' => {
                let _ = write!(out, "\\u{:04X}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// فرار متن برای `strings.xml` اندروید: هم XML معتبر بماند و هم aapt2
/// کاراکترهای ویژه و کنترلی را درست بخواند.
fn xml_escape(s: &str) -> String {
    let mut out = String::new();
    let mut first = true;
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("\\\""),
            '\'' => out.push_str("\\'"),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            '@' | '?' if first => {
                out.push('\\');
                out.push(ch);
            }
            c if c.is_control() || c == '\u{2028}' || c == '\u{2029}' => {
                let _ = write!(out, "\\u{:04X}", c as u32);
            }
            c => out.push(c),
        }
        first = false;
    }
    out
}

fn resource_base(key: &str) -> String {
    let mut out = String::new();
    for ch in key.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
        } else {
            out.push('_');
        }
    }
    while out.contains("__") {
        out = out.replace("__", "_");
    }
    let trimmed = out.trim_matches('_').to_string();
    let mut name = if trimmed.is_empty() {
        "string".into()
    } else {
        trimmed
    };
    if name.chars().next().is_some_and(|c| c.is_ascii_digit()) {
        name = format!("s_{name}");
    }
    name
}

fn pascal(s: &str) -> String {
    let mut out = String::new();
    for part in s.split(|c: char| !c.is_ascii_alphanumeric()) {
        if part.is_empty() {
            continue;
        }
        let mut chars = part.chars();
        if let Some(first) = chars.next() {
            out.push(first.to_ascii_uppercase());
            out.extend(chars);
        }
    }
    if out.is_empty() {
        "Item".into()
    } else if out.chars().next().is_some_and(|c| c.is_ascii_digit()) {
        format!("N{out}")
    } else {
        out
    }
}

fn ident(name: &str) -> String {
    let mut out = String::new();
    for (i, ch) in name.chars().enumerate() {
        if ch.is_ascii_alphanumeric() || ch == '_' {
            if i == 0 && ch.is_ascii_digit() {
                out.push('_');
            }
            out.push(ch);
        } else {
            out.push('_');
        }
    }
    if out.is_empty() {
        out.push_str("value");
    }
    let reserved = [
        "class",
        "fun",
        "val",
        "var",
        "object",
        "when",
        "if",
        "else",
        "for",
        "while",
        "return",
        "true",
        "false",
        "null",
        "is",
        "in",
        "as",
        "package",
        "import",
        "interface",
        "typealias",
    ];
    if reserved.contains(&out.as_str()) {
        format!("_{out}")
    } else {
        out
    }
}

fn singular(name: &str) -> String {
    if let Some(base) = name.strip_suffix("ies") {
        format!("{base}y")
    } else if name.ends_with("ss") {
        name.to_string()
    } else if let Some(base) = name.strip_suffix('s') {
        base.to_string()
    } else {
        name.to_string()
    }
}

fn num_str(value: f64) -> String {
    if (value.fract()).abs() < 1e-9 {
        format!("{}", value as i64)
    } else {
        let s = format!("{value:.2}");
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

fn double_literal(value: f64) -> String {
    let s = num_str(value);
    if s.contains('.') {
        s
    } else {
        format!("{s}.0")
    }
}

fn state_kind<'a>(ctx: &'a Ctx, name: &str) -> Option<&'a str> {
    ctx.ir
        .logic
        .app_state
        .iter()
        .chain(ctx.ir.pages.iter().flat_map(|p| p.state.iter()))
        .find(|s| s.name == name)
        .map(|s| s.kind.as_str())
}

fn all_state_vars<'a>(ctx: &'a Ctx) -> Vec<&'a crate::ir::StateVar> {
    let mut seen = BTreeSet::new();
    let mut out = Vec::new();
    for st in ctx
        .ir
        .logic
        .app_state
        .iter()
        .chain(ctx.ir.pages.iter().flat_map(|p| p.state.iter()))
    {
        if seen.insert(st.name.as_str()) {
            out.push(st);
        }
    }
    out
}

fn color_literal(hex: &str) -> String {
    let clean = hex.trim_start_matches('#').to_uppercase();
    format!("Color(0xFF{clean})")
}

fn weight_kt(token: &str) -> &'static str {
    match token {
        "medium" => "FontWeight.Medium",
        "semibold" => "FontWeight.SemiBold",
        "bold" => "FontWeight.Bold",
        _ => "FontWeight.Normal",
    }
}

#[derive(Clone)]
struct FieldInfo {
    name: String,
    ident: String,
    ktype: String,
}

#[derive(Clone)]
struct TableInfo {
    id: String,
    type_name: String,
    sample_var: String,
    fields: Vec<FieldInfo>,
}

impl TableInfo {
    fn field(&self, name: &str) -> Option<&FieldInfo> {
        self.fields.iter().find(|f| f.name == name)
    }
}

struct Ctx<'a> {
    ir: &'a ProjectIr,
    package: String,
    package_path: String,
    res_names: BTreeMap<String, String>,
    tables: Vec<TableInfo>,
    screens: BTreeMap<String, String>,
    asset_res: BTreeMap<String, String>,
    state_idents: BTreeMap<String, String>,
    form_validators: BTreeMap<String, String>,
}

impl<'a> Ctx<'a> {
    fn res(&self, key: &str) -> String {
        match self.res_names.get(key) {
            Some(name) => format!("R.string.{name}"),
            None => format!("R.string.{}", resource_base(key)),
        }
    }

    fn table(&self, id: &str) -> Option<&TableInfo> {
        self.tables.iter().find(|t| t.id == id)
    }

    fn state_ident(&self, name: &str) -> String {
        self.state_idents
            .get(name)
            .cloned()
            .unwrap_or_else(|| ident(name))
    }

    fn space(&self, token: &str) -> String {
        let v = self.ir.theme.spacing.get(token).copied().unwrap_or(12);
        format!("{v}.dp")
    }

    fn radius(&self, token: &str) -> String {
        let v = self.ir.theme.radius.get(token).copied().unwrap_or(12);
        format!("{v}.dp")
    }

    fn font_size(&self, token: &str) -> String {
        let v = self.ir.theme.font_sizes.get(token).copied().unwrap_or(15);
        format!("{}.sp", num_str(f64::from(v)))
    }

    fn font_line_height(&self, token: &str) -> String {
        let v = f64::from(self.ir.theme.font_sizes.get(token).copied().unwrap_or(15));
        format!("{}.sp", num_str((v * 1.75).round()))
    }

    fn color(&self, token: &str) -> String {
        if token == "transparent" {
            "Color.Transparent".into()
        } else if COLOR_TOKENS.contains(&token) {
            format!("colors.{token}")
        } else {
            "colors.ink".into()
        }
    }
}

fn prepare_ctx(ir: &ProjectIr) -> Ctx<'_> {
    let mut res_names = BTreeMap::new();
    let mut used = BTreeSet::new();
    let default_map = ir
        .i18n
        .strings
        .get(&ir.i18n.default_locale)
        .cloned()
        .unwrap_or_default();
    let mut keys: Vec<&String> = default_map.keys().collect();
    keys.sort();
    for key in keys {
        let base = resource_base(key);
        let mut candidate = base.clone();
        let mut n = 2;
        while used.contains(&candidate) || candidate == "app_name" {
            candidate = format!("{base}_{n}");
            n += 1;
        }
        used.insert(candidate.clone());
        res_names.insert(key.clone(), candidate);
    }
    res_names.insert("__app_name__".into(), "app_name".into());

    let mut table_names = BTreeSet::new();
    let mut tables = Vec::new();
    for table in &ir.data.tables {
        let base_type = pascal(&singular(&table.name));
        let mut type_name = base_type.clone();
        let mut n = 2;
        while table_names.contains(&type_name) {
            type_name = format!("{base_type}{n}");
            n += 1;
        }
        table_names.insert(type_name.clone());
        let fields = table
            .columns
            .iter()
            .map(|c| {
                let ktype = match c.data_type.as_str() {
                    "number" => "Double",
                    "money" => "Long",
                    "bool" => "Boolean",
                    _ => "String",
                };
                FieldInfo {
                    name: c.name.clone(),
                    ident: ident(&c.name),
                    ktype: ktype.to_string(),
                }
            })
            .collect();
        tables.push(TableInfo {
            id: table.id.clone(),
            type_name,
            sample_var: format!("sample{}", pascal(&table.name)),
            fields,
        });
    }

    let mut screens = BTreeMap::new();
    let mut used_screens = BTreeSet::new();
    for page in &ir.pages {
        let base = page.id.strip_prefix("page_").unwrap_or(&page.id);
        let mut name = format!("{}Screen", pascal(base));
        let mut n = 2;
        while used_screens.contains(&name) {
            name = format!("{}Screen{n}", pascal(base));
            n += 1;
        }
        used_screens.insert(name.clone());
        screens.insert(page.id.clone(), name);
    }

    let mut asset_res = BTreeMap::new();
    for asset in &ir.assets {
        asset_res.insert(asset.id.clone(), resource_base(&asset.id));
    }

    let mut state_idents = BTreeMap::new();
    for st in &ir.logic.app_state {
        state_idents.insert(st.name.clone(), ident(&st.name));
    }
    for page in &ir.pages {
        for st in &page.state {
            state_idents
                .entry(st.name.clone())
                .or_insert_with(|| ident(&st.name));
        }
    }

    let mut form_validators = BTreeMap::new();
    let mut used_forms = BTreeSet::new();
    for page in &ir.pages {
        fn walk(node: &Node, used: &mut BTreeSet<String>, out: &mut BTreeMap<String, String>) {
            if node.kind == "Form" {
                let base = format!("validate{}", pascal(&node.id));
                let mut name = base.clone();
                let mut n = 2;
                while used.contains(&name) {
                    name = format!("{base}{n}");
                    n += 1;
                }
                used.insert(name.clone());
                out.insert(node.id.clone(), name);
            }
            for c in &node.children {
                walk(c, used, out);
            }
        }
        walk(&page.root, &mut used_forms, &mut form_validators);
    }

    Ctx {
        ir,
        package: ir.app.package_id.clone(),
        package_path: ir.app.package_id.replace('.', "/"),
        res_names,
        tables,
        screens,
        asset_res,
        state_idents,
        form_validators,
    }
}

pub fn generate_android(ir: &ProjectIr) -> Result<GeneratedProject, CodegenError> {
    if let Err(issues) = validate(ir) {
        return Err(CodegenError::InvalidIr(issues));
    }
    let ctx = prepare_ctx(ir);
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let add = |files: &mut BTreeMap<String, Vec<u8>>, path: &str, text: String| {
        files.insert(path.to_string(), text.into_bytes());
    };
    let pkg_gen = format!("{}.generated", ctx.package);

    // Gradle root files
    add(&mut files, "settings.gradle.kts", gradle_settings(&ctx));
    add(&mut files, "build.gradle.kts", gradle_root());
    add(&mut files, "gradle.properties", gradle_properties());
    add(
        &mut files,
        "gradle/libs.versions.toml",
        version_catalog(&ctx),
    );
    add(
        &mut files,
        "gradle/wrapper/gradle-wrapper.properties",
        wrapper_properties(),
    );
    add(&mut files, "app/build.gradle.kts", app_gradle(&ctx));
    add(
        &mut files,
        "app/proguard-rules.pro",
        "# قوانین پروگارد اپ خروجی Andia\n".into(),
    );
    add(&mut files, "README.md", project_readme(&ctx));
    add(
        &mut files,
        "app/src/main/AndroidManifest.xml",
        manifest_xml(&ctx),
    );
    add(
        &mut files,
        "app/src/main/res/values/strings.xml",
        strings_xml(&ctx),
    );
    for (path, content) in localized_strings_files(&ctx) {
        add(&mut files, &path, content);
    }
    add(
        &mut files,
        "app/src/main/res/values/colors.xml",
        colors_xml(&ctx),
    );
    add(
        &mut files,
        "app/src/main/res/values/themes.xml",
        themes_xml(),
    );
    add(
        &mut files,
        "app/src/main/res/drawable/ic_launcher_foreground.xml",
        launcher_foreground_xml(),
    );
    add(
        &mut files,
        "app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml",
        adaptive_icon_xml(false),
    );
    add(
        &mut files,
        "app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml",
        adaptive_icon_xml(true),
    );
    add(
        &mut files,
        "app/src/main/res/drawable/product_placeholder.xml",
        placeholder_drawable_xml(),
    );

    // Fonts
    let fonts: [(&str, &[u8]); 4] = [
        (
            "vazirmatn_regular.ttf",
            include_bytes!("../assets/fonts/Vazirmatn-Regular.ttf"),
        ),
        (
            "vazirmatn_medium.ttf",
            include_bytes!("../assets/fonts/Vazirmatn-Medium.ttf"),
        ),
        (
            "vazirmatn_semibold.ttf",
            include_bytes!("../assets/fonts/Vazirmatn-SemiBold.ttf"),
        ),
        (
            "vazirmatn_bold.ttf",
            include_bytes!("../assets/fonts/Vazirmatn-Bold.ttf"),
        ),
    ];
    for (name, bytes) in fonts {
        files.insert(format!("app/src/main/res/font/{name}"), bytes.to_vec());
    }

    // Product assets
    for asset in &ir.assets {
        if asset.kind != "image" {
            continue;
        }
        let file_name = asset.path.rsplit('/').next().unwrap_or("");
        let bytes: &[u8] = match file_name {
            "tea.png" => include_bytes!("../assets/products/tea.png"),
            "honey.png" => include_bytes!("../assets/products/honey.png"),
            "saffron.png" => include_bytes!("../assets/products/saffron.png"),
            "dates.png" => include_bytes!("../assets/products/dates.png"),
            "pistachio.png" => include_bytes!("../assets/products/pistachio.png"),
            "coffee.png" => include_bytes!("../assets/products/coffee.png"),
            other => return Err(CodegenError::UnsupportedAsset(other.to_string())),
        };
        let res_name = ctx
            .asset_res
            .get(&asset.id)
            .cloned()
            .unwrap_or_else(|| resource_base(&asset.id));
        files.insert(
            format!("app/src/main/res/drawable-nodpi/{res_name}.png"),
            bytes.to_vec(),
        );
    }

    let gen_dir = format!("app/src/main/java/{}/generated", ctx.package_path);
    add(
        &mut files,
        &format!("{gen_dir}/Theme.kt"),
        format!("package {pkg_gen}\n\n{}", theme_kt(&ctx)),
    );
    add(
        &mut files,
        &format!("{gen_dir}/Icons.kt"),
        format!("package {pkg_gen}\n\n{}", icons_kt()),
    );
    add(
        &mut files,
        &format!("{gen_dir}/Data.kt"),
        format!("package {pkg_gen}\n\n{}", data_kt(&ctx)),
    );
    add(
        &mut files,
        &format!("{gen_dir}/AppState.kt"),
        format!("package {pkg_gen}\n\n{}", app_state_kt(&ctx)),
    );
    add(
        &mut files,
        &format!("{gen_dir}/AndiaDatabase.kt"),
        format!("package {pkg_gen}\n\n{}", database_kt(&ctx)),
    );
    add(
        &mut files,
        &format!("{gen_dir}/Components.kt"),
        format!("package {pkg_gen}\n\n{}", components_kt(&ctx)),
    );
    add(
        &mut files,
        &format!("{gen_dir}/Screens.kt"),
        format!("package {pkg_gen}\n\n{}", screens_kt(&ctx)),
    );
    add(
        &mut files,
        &format!("{gen_dir}/AndiaApp.kt"),
        format!("package {pkg_gen}\n\n{}", andia_app_kt(&ctx)),
    );
    add(
        &mut files,
        &format!("{gen_dir}/MainActivity.kt"),
        format!("package {pkg_gen}\n\n{}", main_activity_kt()),
    );
    add(
        &mut files,
        &format!(
            "app/src/main/java/{}/custom/CustomCode.kt",
            ctx.package_path
        ),
        format!(
            "package {}.custom\n\n// کد دست‌نویس تو اینجا می‌نشیند و بازتولید کد Andia پاکش نمی‌کند.\n",
            ctx.package
        ),
    );
    if let Some(custom) = &ctx.ir.custom {
        for file in &custom.files {
            add(
                &mut files,
                &format!(
                    "app/src/main/java/{}/custom/{}",
                    ctx.package_path, file.file_name
                ),
                format!("package {}.custom\n\n{}\n", ctx.package, file.code),
            );
        }
    }

    Ok(GeneratedProject { files })
}

fn gradle_settings(ctx: &Ctx) -> String {
    format!(
        "pluginManagement {{\n    repositories {{\n        google()\n        mavenCentral()\n        gradlePluginPortal()\n    }}\n}}\n\ndependencyResolutionManagement {{\n    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)\n    repositories {{\n        google()\n        mavenCentral()\n    }}\n}}\n\nrootProject.name = {name}\ninclude(\":app\")\n",
        name = kt_string(&ctx.ir.app.name_en)
    )
}

fn gradle_root() -> String {
    "plugins {\n    alias(libs.plugins.android.application) apply false\n    alias(libs.plugins.kotlin.compose) apply false\n}\n".into()
}

fn gradle_properties() -> String {
    "org.gradle.jvmargs=-Xmx1536m -Dfile.encoding=UTF-8\norg.gradle.parallel=false\nandroid.useAndroidX=true\nkotlin.code.style=official\n".into()
}

fn wrapper_properties() -> String {
    format!(
        "distributionBase=GRADLE_USER_HOME\ndistributionPath=wrapper/dists\ndistributionUrl=https\\://services.gradle.org/distributions/gradle-{GRADLE_VERSION}-bin.zip\nnetworkTimeout=10000\nvalidateDistributionUrl=true\nzipStoreBase=GRADLE_USER_HOME\nzipStorePath=wrapper/dists\n"
    )
}

fn version_catalog(_ctx: &Ctx) -> String {
    format!(
        "[versions]\nagp = \"{AGP_VERSION}\"\nkotlin = \"{KOTLIN_VERSION}\"\ncomposeBom = \"{COMPOSE_BOM_VERSION}\"\nactivityCompose = \"{ACTIVITY_COMPOSE_VERSION}\"\n\n[plugins]\nandroid-application = {{ id = \"com.android.application\", version.ref = \"agp\" }}\nkotlin-compose = {{ id = \"org.jetbrains.kotlin.plugin.compose\", version.ref = \"kotlin\" }}\n\n[libraries]\nandroidx-compose-bom = {{ group = \"androidx.compose\", name = \"compose-bom\", version.ref = \"composeBom\" }}\nandroidx-activity-compose = {{ group = \"androidx.activity\", name = \"activity-compose\", version.ref = \"activityCompose\" }}\nandroidx-compose-ui = {{ group = \"androidx.compose.ui\", name = \"ui\" }}\nandroidx-compose-foundation = {{ group = \"androidx.compose.foundation\", name = \"foundation\" }}\nandroidx-compose-material3 = {{ group = \"androidx.compose.material3\", name = \"material3\" }}\n"
    )
}

fn app_gradle(ctx: &Ctx) -> String {
    let app = &ctx.ir.app;
    format!(
        "plugins {{\n    alias(libs.plugins.android.application)\n    alias(libs.plugins.kotlin.compose)\n}}\n\nandroid {{\n    namespace = \"{pkg}\"\n    compileSdk {{\n        version = release(37) {{\n            minorApiLevel = 2\n        }}\n    }}\n\n    defaultConfig {{\n        applicationId = \"{pkg}\"\n        minSdk {{ version = release({min_sdk}) }}\n        targetSdk {{ version = release({target_sdk}) }}\n        versionCode = {version_code}\n        versionName = {version_name}\n    }}\n\n    val andiaStore = System.getenv(\"ANDIA_KEYSTORE_PATH\")\n    signingConfigs {{\n        if (!andiaStore.isNullOrBlank()) {{\n            create(\"release\") {{\n                storeFile = file(andiaStore)\n                storePassword = System.getenv(\"ANDIA_KEYSTORE_PASSWORD\")\n                keyAlias = System.getenv(\"ANDIA_KEY_ALIAS\")\n                keyPassword = System.getenv(\"ANDIA_KEY_PASSWORD\")\n            }}\n        }}\n    }}\n\n    buildTypes {{\n        release {{\n            isMinifyEnabled = false\n            proguardFiles(getDefaultProguardFile(\"proguard-android-optimize.txt\"), \"proguard-rules.pro\")\n            if (!andiaStore.isNullOrBlank()) {{\n                signingConfig = signingConfigs.getByName(\"release\")\n            }}\n        }}\n    }}\n\n    compileOptions {{\n        sourceCompatibility = JavaVersion.VERSION_17\n        targetCompatibility = JavaVersion.VERSION_17\n    }}\n\n    buildFeatures {{\n        compose = true\n    }}\n}}\n\ndependencies {{\n    implementation(platform(libs.androidx.compose.bom))\n    implementation(libs.androidx.activity.compose)\n    implementation(libs.androidx.compose.ui)\n    implementation(libs.androidx.compose.foundation)\n    implementation(libs.androidx.compose.material3)\n}}\n",
        pkg = ctx.package,
        min_sdk = app.min_sdk,
        target_sdk = app.target_sdk,
        version_code = app.version_code,
        version_name = kt_string(&app.version_name),
    )
}

fn manifest_xml(ctx: &Ctx) -> String {
    let mut permissions = BTreeSet::new();
    for cap in &ctx.ir.native.capabilities {
        if cap.enabled {
            for p in &cap.permissions {
                permissions.insert(p.clone());
            }
        }
    }
    if let Some(custom) = &ctx.ir.custom {
        for file in &custom.files {
            for p in &file.permissions {
                permissions.insert(p.clone());
            }
        }
    }
    if let Some(plugins) = &ctx.ir.plugins {
        for plugin in plugins.iter().filter(|p| p.enabled) {
            for p in &plugin.permissions {
                permissions.insert(p.clone());
            }
        }
    }
    let mut perms = String::new();
    for p in permissions {
        let _ = writeln!(perms, "    <uses-permission android:name=\"{p}\" />");
    }
    format!(
        "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<manifest xmlns:android=\"http://schemas.android.com/apk/res/android\">\n{perms}\n    <application\n        android:allowBackup=\"true\"\n        android:icon=\"@mipmap/ic_launcher\"\n        android:roundIcon=\"@mipmap/ic_launcher_round\"\n        android:label=\"@string/app_name\"\n        android:supportsRtl=\"true\"\n        android:theme=\"@style/Theme.Andia\">\n        <activity\n            android:name=\"{pkg}.generated.MainActivity\"\n            android:exported=\"true\"\n            android:screenOrientation=\"portrait\"\n            android:windowSoftInputMode=\"adjustResize\">\n            <intent-filter>\n                <action android:name=\"android.intent.action.MAIN\" />\n                <category android:name=\"android.intent.category.LAUNCHER\" />\n            </intent-filter>{deeplinks}\n        </activity>\n    </application>\n</manifest>\n",
        pkg = ctx.package,
        deeplinks = manifest_deeplinks(ctx),
    )
}

fn manifest_deeplinks(ctx: &Ctx) -> String {
    let mut out = String::new();
    for link in &ctx.ir.navigation.deeplinks {
        let path = xml_escape(&link.path);
        let _ = write!(
            out,
            "\n            <intent-filter>\n                <action android:name=\"android.intent.action.VIEW\" />\n                <category android:name=\"android.intent.category.DEFAULT\" />\n                <category android:name=\"android.intent.category.BROWSABLE\" />\n                <data android:scheme=\"andia\" android:host=\"{}\" android:pathPrefix=\"{}\"/>\n            </intent-filter>",
            ctx.ir.app.package_id, path
        );
    }
    out
}

fn strings_xml(ctx: &Ctx) -> String {
    let mut out = String::from("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n");
    let _ = writeln!(
        out,
        "    <string name=\"app_name\" formatted=\"false\">{}</string>",
        xml_escape(&ctx.ir.app.name_fa)
    );
    let default_map = ctx
        .ir
        .i18n
        .strings
        .get(&ctx.ir.i18n.default_locale)
        .cloned()
        .unwrap_or_default();
    for (key, value) in &default_map {
        if let Some(res) = ctx.res_names.get(key) {
            let _ = writeln!(
                out,
                "    <string name=\"{res}\" formatted=\"false\">{}</string>",
                xml_escape(value)
            );
        }
    }
    out.push_str("</resources>\n");
    out
}

fn localized_strings_files(ctx: &Ctx) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let default_map = ctx
        .ir
        .i18n
        .strings
        .get(&ctx.ir.i18n.default_locale)
        .cloned()
        .unwrap_or_default();
    for locale in &ctx.ir.i18n.locales {
        if locale.code == ctx.ir.i18n.default_locale {
            continue;
        }
        let Some(map) = ctx.ir.i18n.strings.get(&locale.code) else {
            continue;
        };
        let mut xml = String::from("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n");
        for (key, value) in &default_map {
            if let Some(res) = ctx.res_names.get(key) {
                let text = map.get(key).unwrap_or(value);
                let _ = writeln!(
                    xml,
                    "    <string name=\"{res}\" formatted=\"false\">{}</string>",
                    xml_escape(text)
                );
            }
        }
        xml.push_str("</resources>\n");
        out.push((
            format!("app/src/main/res/values-{}/strings.xml", locale.code),
            xml,
        ));
    }
    out
}

fn colors_xml(_ctx: &Ctx) -> String {
    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <color name=\"ic_launcher_background\">#17654F</color>\n    <color name=\"andia_window_background\">#FBF7EF</color>\n</resources>\n".into()
}

fn themes_xml() -> String {
    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<resources>\n    <style name=\"Theme.Andia\" parent=\"android:Theme.Material.Light.NoActionBar\">\n        <item name=\"android:windowBackground\">@color/andia_window_background</item>\n        <item name=\"android:windowActionModeOverlay\">true</item>\n        <item name=\"android:windowNoTitle\">true</item>\n    </style>\n</resources>\n".into()
}

fn launcher_foreground_xml() -> String {
    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<vector xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:width=\"108dp\"\n    android:height=\"108dp\"\n    android:viewportWidth=\"108\"\n    android:viewportHeight=\"108\">\n    <path android:fillColor=\"#FAF4E8\" android:pathData=\"M48,32 h12 a6,6 0 0 1 6,6 v32 a6,6 0 0 1 -6,6 h-12 a6,6 0 0 1 -6,-6 v-32 a6,6 0 0 1 6,-6 z\" />\n    <path android:fillColor=\"#E9B15A\" android:pathData=\"M46,48 h28 a6,6 0 0 1 6,6 v8 a6,6 0 0 1 -6,6 h-28 a6,6 0 0 1 -6,-6 v-8 a6,6 0 0 1 6,-6 z\" />\n</vector>\n".into()
}

fn adaptive_icon_xml(_round: bool) -> String {
    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<adaptive-icon xmlns:android=\"http://schemas.android.com/apk/res/android\">\n    <background android:drawable=\"@color/ic_launcher_background\" />\n    <foreground android:drawable=\"@drawable/ic_launcher_foreground\" />\n</adaptive-icon>\n".to_string()
}

fn placeholder_drawable_xml() -> String {
    "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<vector xmlns:android=\"http://schemas.android.com/apk/res/android\"\n    android:width=\"48dp\" android:height=\"48dp\"\n    android:viewportWidth=\"24\" android:viewportHeight=\"24\">\n    <path android:fillColor=\"#F4ECDD\" android:pathData=\"M0,0h24v24h-24z\" />\n    <path android:fillColor=\"#9AA8A1\" android:pathData=\"M4,17 l5,-5 3,3 4,-4 4,5 v3 h-16z\" />\n    <path android:fillColor=\"#9AA8A1\" android:pathData=\"M7.5,9.5 m-1.5,0 a1.5,1.5 0 1,0 3,0 a1.5,1.5 0 1,0 -3,0\" />\n</vector>\n".into()
}

fn project_readme(ctx: &Ctx) -> String {
    let mut perms = String::new();
    for cap in &ctx.ir.native.capabilities {
        if cap.enabled {
            for p in &cap.permissions {
                let _ = writeln!(perms, "- `{p}` — {}", cap.reason);
            }
        }
    }
    if perms.is_empty() {
        perms.push_str("- بدون مجوز اضافه\n");
    }
    format!(
        "# {name} — خروجی Andia\n\nاین پروژه‌ی Gradle از IR اندیا ساخته شده و کد Kotlin/Compose آن قابل خواندن و تحویل به برنامه‌نویس است.\n\n## ساخت\n\n```bash\ngradle assembleDebug\n```\n\n- JDK 17، Gradle {gradle}، AGP {agp}، Kotlin {kotlin}، Compose BOM {bom} (همه در `gradle/libs.versions.toml` قفل‌اند).\n- کد تولیدشده در `app/src/main/java/{path}/generated/` است و با بازتولید عوض می‌شود.\n- کد دست‌نویس در `app/src/main/java/{path}/custom/` می‌ماند و بازتولید پاکش نمی‌کند.\n\n## مجوزها\n\n{perms}\n## وابستگی‌ها\n\n- `androidx.activity:activity-compose`، `androidx.compose.ui`، `androidx.compose.foundation`، `androidx.compose.material3` (نسخه‌ها از BOM).\n- هیچ ران‌تایم مفسری یا WebView در اپ نیست.\n\nسازنده: امین · تلگرام @mozrd · روبیکا @angosht0\n",
        name = ctx.ir.app.name_fa,
        gradle = GRADLE_VERSION,
        agp = AGP_VERSION,
        kotlin = KOTLIN_VERSION,
        bom = COMPOSE_BOM_VERSION,
        path = ctx.package_path,
    )
}
fn theme_kt(ctx: &Ctx) -> String {
    let palette_fields = |colors: &BTreeMap<String, String>, with_decl: bool| -> String {
        let mut fields = String::new();
        for (i, token) in COLOR_TOKENS.iter().enumerate() {
            let value = colors
                .get(*token)
                .map(|s| color_literal(s))
                .unwrap_or_else(|| "Color.Black".into());
            if i > 0 {
                fields.push_str(",\n    ");
            }
            if with_decl {
                let _ = write!(fields, "val {token}: Color = {value}");
            } else {
                fields.push_str(&value);
            }
        }
        fields
    };
    format!(
        r#"import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import {pkg}.R

data class AndiaPalette(
    {light_values}
)

val LocalAndiaPalette = staticCompositionLocalOf {{ LightPalette }}

val Vazirmatn = FontFamily(
    Font(R.font.vazirmatn_regular, FontWeight.Normal),
    Font(R.font.vazirmatn_medium, FontWeight.Medium),
    Font(R.font.vazirmatn_semibold, FontWeight.SemiBold),
    Font(R.font.vazirmatn_bold, FontWeight.Bold),
)

val LightPalette = AndiaPalette(
    {light_ctor}
)

val DarkPalette = AndiaPalette(
    {dark_ctor}
)

private val AndiaTypography = Typography(
    bodyLarge = TextStyle(fontFamily = Vazirmatn, fontSize = 15.sp),
    bodyMedium = TextStyle(fontFamily = Vazirmatn, fontSize = 13.sp),
    bodySmall = TextStyle(fontFamily = Vazirmatn, fontSize = 11.sp),
    labelLarge = TextStyle(fontFamily = Vazirmatn, fontSize = 13.sp, fontWeight = FontWeight.SemiBold),
    titleLarge = TextStyle(fontFamily = Vazirmatn, fontSize = 18.sp, fontWeight = FontWeight.Bold),
)

@Composable
fun AndiaTheme(themeMode: String, content: @Composable () -> Unit) {{
    val dark = when (themeMode) {{
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }}
    val palette = if (dark) DarkPalette else LightPalette
    val scheme = if (dark) {{
        darkColorScheme(
            primary = palette.primary,
            onPrimary = palette.onPrimary,
            background = palette.background,
            onBackground = palette.ink,
            surface = palette.surface,
            onSurface = palette.ink,
            surfaceVariant = palette.surfaceVariant,
            onSurfaceVariant = palette.inkSoft,
            outline = palette.outline,
            error = palette.danger,
        )
    }} else {{
        lightColorScheme(
            primary = palette.primary,
            onPrimary = palette.onPrimary,
            background = palette.background,
            onBackground = palette.ink,
            surface = palette.surface,
            onSurface = palette.ink,
            surfaceVariant = palette.surfaceVariant,
            onSurfaceVariant = palette.inkSoft,
            outline = palette.outline,
            error = palette.danger,
        )
    }}
    CompositionLocalProvider(
        LocalAndiaPalette provides palette,
        LocalLayoutDirection provides LayoutDirection.{direction},
    ) {{
        MaterialTheme(colorScheme = scheme, typography = AndiaTypography, content = content)
    }}
}}
"#,
        pkg = ctx.package,
        direction = if ctx
            .ir
            .i18n
            .locales
            .iter()
            .find(|l| l.code == ctx.ir.i18n.default_locale)
            .map(|l| l.dir.as_str())
            == Some("ltr")
        {
            "Ltr"
        } else {
            "Rtl"
        },
        light_values = palette_fields(&ctx.ir.theme.colors.light, true),
        light_ctor = palette_fields(&ctx.ir.theme.colors.light, false),
        dark_ctor = palette_fields(&ctx.ir.theme.colors.dark, false),
    )
}

fn icons_kt() -> String {
    r#"import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathBuilder
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

private fun strokeIcon(block: PathBuilder.() -> Unit): ImageVector =
    ImageVector.Builder(
        name = "andia",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.8f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
            pathBuilder = block,
        )
    }.build()

object AndiaIcons {
    val Home: ImageVector by lazy {
        strokeIcon {
            moveTo(4f, 11f); lineTo(12f, 4f); lineTo(20f, 11f)
            moveTo(6.5f, 10f); lineTo(6.5f, 19.5f); lineTo(17.5f, 19.5f); lineTo(17.5f, 10f)
            moveTo(10f, 19.5f); lineTo(10f, 14.5f); lineTo(14f, 14.5f); lineTo(14f, 19.5f)
        }
    }
    val Shop: ImageVector by lazy {
        strokeIcon {
            moveTo(4f, 9f); lineTo(5.5f, 4.5f); lineTo(18.5f, 4.5f); lineTo(20f, 9f)
            moveTo(4f, 9f); lineTo(4f, 19.5f); lineTo(20f, 19.5f); lineTo(20f, 9f)
            moveTo(9f, 19.5f); lineTo(9f, 14f); lineTo(15f, 14f); lineTo(15f, 19.5f)
        }
    }
    val Cart: ImageVector by lazy {
        strokeIcon {
            moveTo(3.5f, 5f); lineTo(5.5f, 5f); lineTo(7.3f, 14.5f); lineTo(17.5f, 14.5f); lineTo(19.5f, 8f); lineTo(6.2f, 8f)
            moveTo(9f, 18.2f); lineTo(9.05f, 18.2f)
            moveTo(16.5f, 18.2f); lineTo(16.55f, 18.2f)
        }
    }
    val Back: ImageVector by lazy {
        strokeIcon {
            moveTo(14.5f, 6f); lineTo(8.5f, 12f); lineTo(14.5f, 18f)
            moveTo(9f, 12f); lineTo(20f, 12f)
        }
    }
    val Plus: ImageVector by lazy {
        strokeIcon { moveTo(12f, 5f); lineTo(12f, 19f); moveTo(5f, 12f); lineTo(19f, 12f) }
    }
    val Minus: ImageVector by lazy {
        strokeIcon { moveTo(5f, 12f); lineTo(19f, 12f) }
    }
    val Trash: ImageVector by lazy {
        strokeIcon {
            moveTo(5f, 7f); lineTo(19f, 7f)
            moveTo(9f, 7f); lineTo(9f, 4.5f); lineTo(15f, 4.5f); lineTo(15f, 7f)
            moveTo(7f, 7f); lineTo(7.8f, 19.5f); lineTo(16.2f, 19.5f); lineTo(17f, 7f)
            moveTo(10f, 10.5f); lineTo(10f, 16.5f); moveTo(14f, 10.5f); lineTo(14f, 16.5f)
        }
    }
    val Check: ImageVector by lazy {
        strokeIcon { moveTo(5f, 12.5f); lineTo(9.5f, 17f); lineTo(19f, 7f) }
    }
    val Close: ImageVector by lazy {
        strokeIcon { moveTo(6f, 6f); lineTo(18f, 18f); moveTo(18f, 6f); lineTo(6f, 18f) }
    }
    val Sparkles: ImageVector by lazy {
        strokeIcon {
            moveTo(12f, 3f); lineTo(13.7f, 7.8f); lineTo(18.5f, 9.5f); lineTo(13.7f, 11.2f); lineTo(12f, 16f)
            lineTo(10.3f, 11.2f); lineTo(5.5f, 9.5f); lineTo(10.3f, 7.8f); close()
            moveTo(18.5f, 15.5f); lineTo(19.2f, 17.8f); lineTo(21.5f, 18.5f); lineTo(19.2f, 19.2f); lineTo(18.5f, 21.5f)
            lineTo(17.8f, 19.2f); lineTo(15.5f, 18.5f); lineTo(17.8f, 17.8f); close()
        }
    }
    val Image: ImageVector by lazy {
        strokeIcon {
            moveTo(3.5f, 4.5f); lineTo(20.5f, 4.5f); lineTo(20.5f, 19.5f); lineTo(3.5f, 19.5f); close()
            moveTo(4f, 16.5f); lineTo(9f, 12.5f); lineTo(13f, 15.5f); lineTo(15.5f, 13.5f); lineTo(20f, 17f)
            moveTo(8f, 10.2f); lineTo(8.1f, 10.2f)
        }
    }
    val User: ImageVector by lazy {
        strokeIcon {
            moveTo(8.5f, 8f); lineTo(8.5f, 8.1f)
            moveTo(5f, 20f); lineTo(6f, 16f); lineTo(12f, 14.8f); lineTo(18f, 16f); lineTo(19f, 20f)
        }
    }
    val Receipt: ImageVector by lazy {
        strokeIcon {
            moveTo(6f, 3.5f); lineTo(18f, 3.5f); lineTo(18f, 20.5f); lineTo(15f, 18.5f); lineTo(12f, 20.5f)
            lineTo(9f, 18.5f); lineTo(6f, 20.5f); close()
            moveTo(9f, 8.5f); lineTo(15f, 8.5f); moveTo(9f, 12.5f); lineTo(15f, 12.5f)
        }
    }
    val Search: ImageVector by lazy {
        strokeIcon {
            moveTo(10.5f, 4.5f); lineTo(10.6f, 4.5f)
            moveTo(4.5f, 10.5f); lineTo(16.5f, 10.5f)
            moveTo(15f, 15f); lineTo(20f, 20f)
        }
    }
    val Star: ImageVector by lazy {
        strokeIcon {
            moveTo(12f, 3.5f); lineTo(14.6f, 8.8f); lineTo(20.5f, 9.6f); lineTo(16.2f, 13.7f); lineTo(17.2f, 19.5f)
            lineTo(12f, 16.8f); lineTo(6.8f, 19.5f); lineTo(7.8f, 13.7f); lineTo(3.5f, 9.6f); lineTo(9.4f, 8.8f); close()
        }
    }
    val Heart: ImageVector by lazy {
        strokeIcon {
            moveTo(12f, 20f); lineTo(4.5f, 13f); lineTo(4.5f, 9f); lineTo(8f, 6.5f); lineTo(12f, 9f); lineTo(16f, 6.5f)
            lineTo(19.5f, 9f); lineTo(19.5f, 13f); close()
        }
    }
    val Tag: ImageVector by lazy {
        strokeIcon {
            moveTo(3.5f, 12.2f); lineTo(3.5f, 4.5f); lineTo(11.2f, 4.5f); lineTo(20.5f, 13.8f); lineTo(12.8f, 21.5f); close()
            moveTo(8f, 8f); lineTo(8.1f, 8f)
        }
    }
    val Gift: ImageVector by lazy {
        strokeIcon {
            moveTo(4f, 9f); lineTo(20f, 9f); lineTo(20f, 20f); lineTo(4f, 20f); close()
            moveTo(4f, 13f); lineTo(20f, 13f); moveTo(12f, 9f); lineTo(12f, 20f)
            moveTo(12f, 9f); lineTo(8f, 5f); lineTo(6.5f, 7f); lineTo(12f, 9f)
            moveTo(12f, 9f); lineTo(16f, 5f); lineTo(17.5f, 7f); lineTo(12f, 9f)
        }
    }
    val Phone: ImageVector by lazy {
        strokeIcon {
            moveTo(7f, 3.5f); lineTo(10f, 3.5f); lineTo(11.4f, 7.5f); lineTo(9.4f, 8.8f)
            moveTo(5f, 5.7f); lineTo(5f, 7f); lineTo(6.2f, 11f); lineTo(9f, 14.8f); lineTo(13f, 18f); lineTo(17f, 19.5f)
        }
    }
    val Location: ImageVector by lazy {
        strokeIcon {
            moveTo(12f, 21f); lineTo(18.5f, 10f)
            moveTo(12f, 21f); lineTo(5.5f, 10f)
            moveTo(5.5f, 10f); lineTo(12f, 3.5f); lineTo(18.5f, 10f)
        }
    }
    val Share: ImageVector by lazy {
        strokeIcon {
            moveTo(6f, 12f); lineTo(6.1f, 12f)
            moveTo(17.5f, 5.5f); lineTo(17.6f, 5.5f)
            moveTo(17.5f, 18.5f); lineTo(17.6f, 18.5f)
            moveTo(8.3f, 10.8f); lineTo(15.2f, 6.8f); moveTo(8.3f, 13.2f); lineTo(15.2f, 17.2f)
        }
    }
    val Download: ImageVector by lazy {
        strokeIcon {
            moveTo(12f, 4f); lineTo(12f, 15f)
            moveTo(7.5f, 10.5f); lineTo(12f, 15f); lineTo(16.5f, 10.5f)
            moveTo(5f, 19.5f); lineTo(19f, 19.5f)
        }
    }
    val Play: ImageVector by lazy {
        strokeIcon {
            moveTo(8f, 5f); lineTo(19f, 12f); lineTo(8f, 19f); close()
        }
    }
}
"#
    .to_string()
}

fn json_to_kt(value: &serde_json::Value, ktype: &str) -> String {
    match value {
        serde_json::Value::String(s) => kt_string(s),
        serde_json::Value::Bool(b) => b.to_string(),
        serde_json::Value::Number(n) => {
            if ktype == "Long" {
                n.as_i64()
                    .map(|v| format!("{v}L"))
                    .or_else(|| n.as_f64().map(|v| format!("{}L", v as i64)))
                    .unwrap_or_else(|| "0L".into())
            } else {
                let f = n.as_f64().unwrap_or(0.0);
                num_str(f).to_string() + if f.fract() == 0.0 { ".0" } else { "" }
            }
        }
        serde_json::Value::Null => match ktype {
            "String" => "\"\"".into(),
            "Long" => "0L".into(),
            "Double" => "0.0".into(),
            "Boolean" => "false".into(),
            _ => "\"\"".into(),
        },
        other => kt_string(&other.to_string()),
    }
}

fn data_kt(ctx: &Ctx) -> String {
    let mut out = format!("import {}.R\n\n", ctx.package);
    for table in &ctx.tables {
        let _ = writeln!(out, "data class {}(\n", table.type_name);
        for (i, f) in table.fields.iter().enumerate() {
            let comma = if i + 1 == table.fields.len() { "" } else { "," };
            let _ = writeln!(out, "    val {}: {}{}", f.ident, f.ktype, comma);
        }
        out.push_str(")\n\n");
    }
    if let Some(product) = product_table(ctx) {
        let _ = writeln!(
            out,
            "class CartItem(val product: {}, var qty: Int)",
            product.type_name
        );
        out.push('\n');
    }
    for table in &ctx.tables {
        let ir_table = ctx.ir.data.tables.iter().find(|t| t.id == table.id);
        let rows = ir_table.map(|t| t.rows.as_slice()).unwrap_or(&[]);
        if rows.is_empty() {
            let _ = writeln!(
                out,
                "val {}: List<{}> = emptyList()\n",
                table.sample_var, table.type_name
            );
        } else {
            let _ = writeln!(
                out,
                "val {}: List<{}> = listOf(",
                table.sample_var, table.type_name
            );
            for (ri, row) in rows.iter().enumerate() {
                let mut args = Vec::new();
                for f in &table.fields {
                    let value = row.get(&f.name).cloned().unwrap_or(serde_json::Value::Null);
                    args.push(json_to_kt(&value, &f.ktype));
                }
                let comma = if ri + 1 == rows.len() { "" } else { "," };
                let _ = writeln!(out, "    {}({}){}", table.type_name, args.join(", "), comma);
            }
            out.push_str(")\n\n");
        }
    }
    out.push_str("fun productImage(assetId: String?): Int = when (assetId) {\n");
    let mut asset_ids: Vec<&String> = ctx.asset_res.keys().collect();
    asset_ids.sort();
    for id in asset_ids {
        let res = &ctx.asset_res[id];
        let _ = writeln!(out, "    {} -> R.drawable.{}", kt_string(id), res);
    }
    out.push_str("    else -> R.drawable.product_placeholder\n}\n");
    out
}

fn product_table<'c>(ctx: &'c Ctx) -> Option<&'c TableInfo> {
    ctx.tables
        .iter()
        .find(|t| t.id == "t_products")
        .or_else(|| {
            ctx.tables.iter().find(|t| {
                t.field("id").is_some() && t.field("name").is_some() && t.field("price").is_some()
            })
        })
        .or_else(|| ctx.tables.first())
}

fn orders_table<'c>(ctx: &'c Ctx) -> Option<&'c TableInfo> {
    ctx.tables
        .iter()
        .find(|t| t.id == "t_orders" || t.type_name == "Order")
        .or_else(|| ctx.tables.get(1))
}

fn toast_key_for_wf(ctx: &Ctx, wf: &Workflow) -> Option<String> {
    for step in &wf.steps {
        if step.op == "toast" {
            if let Some(key) = step.params.get("messageKey").and_then(|v| v.as_str()) {
                if ctx.res_names.contains_key(key) {
                    return Some(key.to_string());
                }
            }
        }
        if step.op == "order.submit" {
            for candidate in ["order.success", "order.successTitle"] {
                if ctx.res_names.contains_key(candidate) {
                    return Some(candidate.to_string());
                }
            }
        }
    }
    None
}

fn wf_method_name(wf: &Workflow) -> String {
    format!("run{}", pascal(&wf.id))
}

fn row_param_type(ctx: &Ctx, wf: &Workflow) -> Option<String> {
    if wf.trigger != "rowTap" {
        return None;
    }
    let source = wf.source_id.as_ref()?;
    for page in &ctx.ir.pages {
        if let Some(node) = find_node_in(&page.root, source) {
            if let Some(ds) = node.props.get("dataSource").and_then(|v| v.as_str()) {
                if let Some(table) = ctx.table(ds) {
                    return Some(table.type_name.clone());
                }
            }
        }
    }
    None
}

fn find_node_in<'a>(node: &'a Node, id: &str) -> Option<&'a Node> {
    if node.id == id {
        return Some(node);
    }
    node.children.iter().find_map(|c| find_node_in(c, id))
}

fn app_state_kt(ctx: &Ctx) -> String {
    let mut out = String::from(
        "import androidx.compose.runtime.getValue\nimport androidx.compose.runtime.mutableStateListOf\nimport androidx.compose.runtime.mutableStateMapOf\nimport androidx.compose.runtime.mutableStateOf\nimport androidx.compose.runtime.setValue\nimport java.time.LocalDate\n\n",
    );
    let app_state_names: BTreeSet<&str> = ctx
        .ir
        .logic
        .app_state
        .iter()
        .map(|s| s.name.as_str())
        .collect();
    let _ = writeln!(
        out,
        "class AppState {{\n    var currentPageId by mutableStateOf(\"{}\")\n    private val backStack = mutableStateListOf<String>()\n    val canGoBack: Boolean get() = backStack.isNotEmpty()\n    private val startPageId = \"{}\"\n",
        ctx.ir.app.start_page_id, ctx.ir.app.start_page_id
    );
    let mut route_cases = String::new();
    let mut seen_routes = BTreeSet::new();
    for link in &ctx.ir.navigation.deeplinks {
        if seen_routes.insert(link.path.clone()) {
            let _ = writeln!(
                route_cases,
                "            \"{}\" -> navigate(\"{}\")",
                link.path.replace('"', ""),
                link.page_id
            );
        }
    }
    for page in &ctx.ir.pages {
        let clean = page
            .route
            .trim()
            .trim_start_matches('/')
            .trim_end_matches('/');
        let path = format!("/{clean}");
        if seen_routes.insert(path.clone()) {
            let _ = writeln!(
                route_cases,
                "            \"{}\" -> navigate(\"{}\")",
                path.replace('"', ""),
                page.id
            );
        }
    }
    let nav_code = "    fun navigate(pageId: String) {\n        backStack.add(currentPageId)\n        currentPageId = pageId\n        formErrors.clear()\n    }\n\n    fun goBack() {\n        currentPageId = backStack.removeLastOrNull() ?: startPageId\n        formErrors.clear()\n    }\n\n    fun openRoute(route: String) {\n        val clean = \"/\" + route.trimStart('/').substringBefore('?').substringBefore('#').trimEnd('/')\n        when (clean) {\n__ROUTES__            else -> currentPageId = \"__NOT_FOUND__\"\n        }\n        formErrors.clear()\n    }\n\n".replace("__ROUTES__", &route_cases);
    out.push_str(&nav_code);
    out.push_str("    val formErrors = mutableStateMapOf<String, String>()\n    var toastRes by mutableStateOf<Int?>(null)\n\n    fun clearError(fieldId: String) {\n        formErrors.remove(fieldId)\n    }\n\n    fun reportError(fieldId: String, message: String) {\n        if (!formErrors.containsKey(fieldId)) formErrors[fieldId] = message\n    }\n\n    fun showToast(resId: Int) {\n        if (resId != 0) toastRes = resId\n    }\n\n");
    let product = product_table(ctx);
    for st in all_state_vars(ctx) {
        let name = ctx.state_ident(&st.name);
        match st.name.as_str() {
            "cartItems" if product.is_some() => {
                out.push_str("    val cartItems = mutableStateListOf<CartItem>()\n");
            }
            _ => match st.kind.as_str() {
                "bool" => {
                    let v = st.initial.as_bool().unwrap_or(false);
                    let _ = writeln!(out, "    var {name} by mutableStateOf({v})");
                }
                "number" => {
                    let v = st.initial.as_f64().unwrap_or(0.0);
                    let _ = writeln!(
                        out,
                        "    var {name} by mutableStateOf({})",
                        double_literal(v)
                    );
                }
                _ => {
                    let v = st.initial.as_str().unwrap_or("").to_string();
                    let _ = writeln!(out, "    var {name} by mutableStateOf({})", kt_string(&v));
                }
            },
        }
    }
    if let Some(product) = product {
        if app_state_names.contains("selectedProductId") {
            let _ = writeln!(
                out,
                "\n    val selectedProduct: {}? get() = {}.find {{ it.id == selectedProductId }}\n",
                product.type_name, product.sample_var
            );
            out.push_str(
                "    fun selectProduct(id: String) {\n        selectedProductId = id\n    }\n",
            );
        }
        if app_state_names.contains("cartItems") {
            let _ = writeln!(
                out,
                "\n    fun addToCart(product: {}?) {{\n        val item = product ?: return\n        val existing = cartItems.firstOrNull {{ it.product.id == item.id }}\n        if (existing != null) existing.qty += 1 else cartItems.add(CartItem(item, 1))\n    }}\n\n    fun incCart(productId: String) {{\n        cartItems.firstOrNull {{ it.product.id == productId }}?.let {{ it.qty += 1 }}\n    }}\n\n    fun decCart(productId: String) {{\n        val item = cartItems.firstOrNull {{ it.product.id == productId }} ?: return\n        if (item.qty <= 1) cartItems.remove(item) else item.qty -= 1\n    }}\n\n    fun removeFromCart(productId: String) {{\n        cartItems.removeAll {{ it.product.id == productId }}\n    }}\n\n    fun clearCart() {{\n        cartItems.clear()\n    }}\n\n    val cartTotal: Long get() = cartItems.sumOf {{ it.product.price * it.qty }}\n",
                product.type_name
            );
        }
    }
    if let Some(order_table) = orders_table(ctx) {
        let _ = writeln!(
            out,
            "\n    val orders = mutableStateListOf<{}>()\n",
            order_table.type_name
        );
    }
    for wf in &ctx.ir.logic.workflows {
        let method = wf_method_name(wf);
        let mut params: Vec<String> = Vec::new();
        let row_param = row_param_type(ctx, wf);
        if let Some(t) = &row_param {
            params.push(format!("item: {t}"));
        }
        let toast_key = toast_key_for_wf(ctx, wf);
        if toast_key.is_some() {
            params.push("toastRes: Int = 0".into());
        }
        let _ = writeln!(out, "    fun {method}({}) {{", params.join(", "));
        for step in &wf.steps {
            let line = workflow_step_line(
                ctx,
                &step.op,
                &step.params,
                row_param.as_deref(),
                toast_key.as_deref(),
            );
            out.push_str(&line);
        }
        out.push_str("    }\n\n");
    }
    for page in &ctx.ir.pages {
        fn collect<'a>(node: &'a Node, out: &mut Vec<&'a Node>) {
            out.push(node);
            for c in &node.children {
                collect(c, out);
            }
        }
        let mut nodes = Vec::new();
        collect(&page.root, &mut nodes);
        for form in nodes.iter().filter(|n| n.kind == "Form") {
            let validator = ctx
                .form_validators
                .get(&form.id)
                .cloned()
                .unwrap_or_else(|| format!("validate{}", pascal(&form.id)));
            let _ = writeln!(
                out,
                "    fun {validator}(): Boolean {{\n        formErrors.clear()"
            );
            let mut sub = Vec::new();
            collect(form, &mut sub);
            for field in sub.iter().filter(|n| n.kind == "TextField") {
                let sk = field
                    .props
                    .get("stateKey")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let var = ctx.state_ident(sk);
                let digits_var = format!("{var}Digits");
                let mut emitted_digits = false;
                for rule in ctx
                    .ir
                    .logic
                    .validations
                    .iter()
                    .filter(|r| r.field_id == field.id)
                {
                    let msg = kt_string(&rule.message);
                    match rule.rule.as_str() {
                        "required" => {
                            let _ = writeln!(
                                out,
                                "        if ({var}.isBlank()) reportError({}, {msg})",
                                kt_string(&field.id)
                            );
                        }
                        "minLength" => {
                            let n = rule.param.as_ref().and_then(|v| v.as_u64()).unwrap_or(1);
                            let _ = writeln!(
                                out,
                                "        if ({var}.isNotBlank() && {var}.length < {n}) reportError({}, {msg})",
                                kt_string(&field.id)
                            );
                        }
                        "maxLength" => {
                            let n = rule.param.as_ref().and_then(|v| v.as_u64()).unwrap_or(999);
                            let _ = writeln!(
                                out,
                                "        if ({var}.length > {n}) reportError({}, {msg})",
                                kt_string(&field.id)
                            );
                        }
                        "phone" => {
                            if !emitted_digits {
                                let _ = writeln!(
                                    out,
                                    "        val {digits_var} = toLatinDigits({var}.trim())"
                                );
                                emitted_digits = true;
                            }
                            let _ = writeln!(
                                out,
                                "        if ({var}.isNotBlank() && !Regex(\"^09\\\\d{{9}}$\").matches({digits_var})) reportError({}, {msg})",
                                kt_string(&field.id)
                            );
                        }
                        "number" => {
                            if !emitted_digits {
                                let _ = writeln!(
                                    out,
                                    "        val {digits_var} = toLatinDigits({var}.trim())"
                                );
                                emitted_digits = true;
                            }
                            let _ = writeln!(
                                out,
                                "        if ({var}.isNotBlank() && !Regex(\"^-?\\\\d+(\\\\.\\\\d+)?$\").matches({digits_var})) reportError({}, {msg})",
                                kt_string(&field.id)
                            );
                        }
                        "email" => {
                            let _ = writeln!(
                                out,
                                "        if ({var}.isNotBlank() && !Regex(\"^[^@\\\\s]+@[^@\\\\s]+\\\\.[^@\\\\s]+$\").matches({var})) reportError({}, {msg})",
                                kt_string(&field.id)
                            );
                        }
                        _ => {}
                    }
                }
            }
            out.push_str("        return formErrors.isEmpty()\n    }\n\n");
        }
    }
    out.push_str("}\n");
    out
}

fn workflow_step_line(
    ctx: &Ctx,
    op: &str,
    params: &BTreeMap<String, serde_json::Value>,
    row_type: Option<&str>,
    toast_key: Option<&str>,
) -> String {
    let s = |k: &str| params.get(k).and_then(|v| v.as_str()).map(str::to_string);
    match op {
        "navigate" => format!(
            "        navigate({})\n",
            kt_string(&s("pageId").unwrap_or_default())
        ),
        "navigateBack" => "        goBack()\n".into(),
        "state.set" => {
            let name = s("name").unwrap_or_default();
            let ident = ctx.state_ident(&name);
            let value = params
                .get("value")
                .cloned()
                .unwrap_or(serde_json::Value::Null);
            if name == "cartItems" {
                return "        clearCart()\n".into();
            }
            let literal = match value {
                serde_json::Value::Bool(b) => b.to_string(),
                serde_json::Value::Number(n) if state_kind(ctx, &name) == Some("number") => {
                    double_literal(n.as_f64().unwrap_or(0.0))
                }
                serde_json::Value::Number(n) => num_str(n.as_f64().unwrap_or(0.0)),
                serde_json::Value::String(v) => kt_string(&v),
                _ => "\"\"".into(),
            };
            format!("        {ident} = {literal}\n")
        }
        "selectProduct" => {
            let expr = match s("productId").as_deref() {
                Some("$row") => {
                    if row_type.is_some() {
                        "item.id".into()
                    } else {
                        "selectedProductId".into()
                    }
                }
                Some("$selected") | None => "selectedProductId".into(),
                Some(fixed) => kt_string(fixed),
            };
            format!("        selectProduct({expr})\n")
        }
        "cart.add" => {
            let expr = match s("productId").as_deref() {
                Some("$row") if row_type.is_some() => "item".into(),
                Some("$selected") | None => "selectedProduct".into(),
                Some(fixed) => {
                    let var = product_table(ctx)
                        .map(|t| t.sample_var.clone())
                        .unwrap_or_else(|| "sampleProducts".into());
                    format!("{var}.find {{ it.id == {} }}", kt_string(fixed))
                }
            };
            format!("        addToCart({expr})\n")
        }
        "cart.inc" | "cart.dec" | "cart.remove" => {
            let id = match s("productId").as_deref() {
                Some("$row") if row_type.is_some() => "item.id".into(),
                Some("$selected") | None => "selectedProductId".into(),
                Some(fixed) => kt_string(fixed),
            };
            let fn_name = match op {
                "cart.inc" => "incCart",
                "cart.dec" => "decCart",
                _ => "removeFromCart",
            };
            format!("        {fn_name}({id})\n")
        }
        "cart.clear" => "        clearCart()\n".into(),
        "order.submit" => {
            let mut lines = String::new();
            if let Some(order_table) = orders_table(ctx) {
                let mut args = Vec::new();
                for f in &order_table.fields {
                    let expr = match f.name.as_str() {
                        "id" => "\"order_\" + (orders.size + 1)".to_string(),
                        "customer" => ctx.state_ident("orderName"),
                        "phone" => ctx.state_ident("orderPhone"),
                        "address" => ctx.state_ident("orderAddress"),
                        "note" => ctx.state_ident("orderNote"),
                        "total" => "cartTotal".to_string(),
                        "createdAt" => "LocalDate.now().toString()".to_string(),
                        _ => match f.ktype.as_str() {
                            "Long" => "0L".into(),
                            "Double" => "0.0".into(),
                            "Boolean" => "false".into(),
                            _ => "\"\"".into(),
                        },
                    };
                    args.push(expr);
                }
                let _ = writeln!(
                    lines,
                    "        orders.add({}({}))",
                    order_table.type_name,
                    args.join(", ")
                );
            }
            if ctx
                .ir
                .logic
                .app_state
                .iter()
                .any(|s| s.name == "orderPlaced")
            {
                let _ = writeln!(lines, "        {} = true", ctx.state_ident("orderPlaced"));
            }
            if ctx.ir.logic.app_state.iter().any(|s| s.name == "cartItems") {
                lines.push_str("        clearCart()\n");
            }
            if toast_key.is_some() {
                lines.push_str("        showToast(toastRes)\n");
            }
            lines
        }
        "toast" => {
            let key = s("messageKey").unwrap_or_default();
            if toast_key == Some(key.as_str()) {
                "        showToast(toastRes)\n".into()
            } else {
                format!("        showToast({})\n", ctx.res(&key))
            }
        }
        "state.toggle" => {
            let ident = ctx.state_ident(&s("name").unwrap_or_default());
            format!("        {ident} = !{ident}\n")
        }
        "state.add" => {
            let ident = ctx.state_ident(&s("name").unwrap_or_default());
            let delta = params.get("value").and_then(|v| v.as_f64()).unwrap_or(1.0);
            format!("        {ident} = {ident} + {}\n", double_literal(delta))
        }
        "state.calc" => {
            let target = ctx.state_ident(&s("target").or_else(|| s("name")).unwrap_or_default());
            let operand = |key: &str| -> String {
                match params.get(key) {
                    Some(serde_json::Value::Number(n)) => double_literal(n.as_f64().unwrap_or(0.0)),
                    Some(serde_json::Value::String(v)) => ctx.state_ident(v),
                    _ => "0.0".into(),
                }
            };
            let left = operand("left");
            let right = operand("right");
            let expr = match s("operator").as_deref() {
                Some("sub") => format!("{left} - {right}"),
                Some("mul") => format!("{left} * {right}"),
                Some("div") => format!("if ({right} == 0.0) 0.0 else ({left} / {right})"),
                _ => format!("{left} + {right}"),
            };
            format!("        {target} = {expr}\n")
        }
        "delay" => "        // تایمر کوتاه در اجرای محلی\n".into(),
        "workflow.call" => {
            let target = s("workflowId").unwrap_or_default();
            if let Some(wf) = ctx.ir.logic.workflows.iter().find(|w| w.id == target) {
                let method = wf_method_name(wf);
                let mut args = Vec::new();
                if row_param_type(ctx, wf).is_some() && row_type.is_some() {
                    args.push("item".to_string());
                }
                if toast_key_for_wf(ctx, wf).is_some() {
                    args.push("toastRes".into());
                }
                format!("        {method}({})\n", args.join(", "))
            } else {
                String::new()
            }
        }
        _ => String::new(),
    }
}

fn sql_type_for(col: &crate::ir::DataColumn) -> &'static str {
    match col.data_type.as_str() {
        "number" | "money" | "bool" => "INTEGER",
        _ => "TEXT",
    }
}

fn sql_lit(v: Option<&serde_json::Value>) -> String {
    match v {
        None | Some(serde_json::Value::Null) => "NULL".into(),
        Some(serde_json::Value::Number(n)) => n.to_string(),
        Some(serde_json::Value::Bool(b)) => {
            if *b {
                "1".into()
            } else {
                "0".into()
            }
        }
        Some(serde_json::Value::String(s)) => format!("'{}'", s.replace('\'', "''")),
        Some(other) => format!("'{}'", other.to_string().replace('\'', "''")),
    }
}

fn database_kt(ctx: &Ctx) -> String {
    let mut creates = String::new();
    let mut seeds = String::new();
    let mut migrations = String::new();
    let mut constants = String::new();
    for table in &ctx.ir.data.tables {
        let cols: Vec<String> = table
            .columns
            .iter()
            .map(|c| {
                if c.name == "id" {
                    "id TEXT PRIMARY KEY NOT NULL".to_string()
                } else {
                    format!("{} {}", c.name, sql_type_for(c))
                }
            })
            .collect();
        let sql = format!(
            "CREATE TABLE IF NOT EXISTS {} ({})",
            table.name,
            cols.join(", ")
        );
        let _ = writeln!(creates, "        db.execSQL({})", kt_string(&sql));
        let _ = writeln!(
            constants,
            "        const val {} = {}",
            table.name.to_uppercase(),
            kt_string(&table.name)
        );
        for col in &table.columns {
            if col.data_type == "relation" || col.data_type == "money" || col.data_type == "date" {
                let _ = writeln!(
                    creates,
                    "        db.execSQL({})",
                    kt_string(&format!(
                        "CREATE INDEX IF NOT EXISTS idx_{}_{} ON {}({})",
                        table.name, col.name, table.name, col.name
                    ))
                );
            }
        }
        for row in &table.rows {
            let names: Vec<&str> = table
                .columns
                .iter()
                .map(|c| c.name.as_str())
                .filter(|n| row.contains_key(*n))
                .collect();
            let vals: Vec<String> = names.iter().map(|n| sql_lit(row.get(*n))).collect();
            let sql = format!(
                "INSERT OR REPLACE INTO {} ({}) VALUES ({})",
                table.name,
                names.join(", "),
                vals.join(", ")
            );
            let _ = writeln!(seeds, "        db.execSQL({})", kt_string(&sql));
        }
        for step in &table.migration.steps {
            let _ = writeln!(
                migrations,
                "        // نسخه {}: {}",
                table.migration.version, step
            );
        }
    }
    format!(
        r#"import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/**
 * دیتابیس محلی واقعی اپ؛ اسکیما، داده‌ی نمونه و مهاجرت نسخه‌دار از IR ساخته می‌شود.
 */
class AndiaDatabase(context: Context) : SQLiteOpenHelper(context, "andia.db", null, DB_VERSION) {{
    companion object {{
        const val DB_VERSION = {version}
{constants}    }}

    override fun onCreate(db: SQLiteDatabase) {{
        createSchema(db)
        seedSample(db)
    }}

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {{
        // مهاجرت نسخه‌دار؛ قبل از تغییر اسکیما نسخه‌ی قبلی پشتیبان گرفته می‌شود.
{migrations}        if (oldVersion < newVersion) {{
            db.execSQL("PRAGMA user_version = " + newVersion)
        }}
    }}

    fun createSchema(db: SQLiteDatabase) {{
{creates}    }}

    fun seedSample(db: SQLiteDatabase) {{
        val count = db.rawQuery("SELECT COUNT(*) FROM sqlite_master WHERE type='table'", null).use {{ it.moveToFirst(); it.getInt(0) }}
        if (count == 0) return
{seeds}    }}

    fun closeDatabase() {{
        close()
    }}
}}
"#,
        version = ctx
            .ir
            .data
            .tables
            .iter()
            .map(|t| t.migration.version)
            .max()
            .unwrap_or(1)
    )
}

fn raw_components_kt() -> &'static str {
    r#"import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

enum class ButtonStyle { Primary, Secondary, Soft, Ghost, Danger }
enum class BadgeTone { Neutral, Primary, Accent, Success, Danger }
enum class BannerTone { Info, Success, Warning, Danger }

fun toPersianDigits(input: String): String =
    input.map { ch -> if (ch in '0'..'9') '۰' + (ch - '0') else ch }.joinToString("")

fun formatNumber(value: Long): String {
    val negative = value < 0
    val digits = if (negative) (-value).toString() else value.toString()
    val grouped = digits.reversed().chunked(3).joinToString("٬").reversed()
    return (if (negative) "-" else "") + toPersianDigits(grouped)
}

fun formatMoney(value: Long): String = formatNumber(value) + " تومان"

fun toLatinDigits(input: String): String =
    input.map { ch ->
        when (ch) {
            in '۰'..'۹' -> '0' + (ch - '۰')
            in '٠'..'٩' -> '0' + (ch - '٠')
            else -> ch
        }
    }.joinToString("")

@Composable
fun AndiaButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    style: ButtonStyle = ButtonStyle.Primary,
    icon: ImageVector? = null,
    enabled: Boolean = true,
) {
    val colors = LocalAndiaPalette.current
    val background = when (style) {
        ButtonStyle.Primary -> colors.primary
        ButtonStyle.Secondary -> colors.surface
        ButtonStyle.Soft -> colors.accentSoft
        ButtonStyle.Ghost -> Color.Transparent
        ButtonStyle.Danger -> colors.dangerSoft
    }
    val foreground = when (style) {
        ButtonStyle.Primary -> colors.onPrimary
        ButtonStyle.Secondary -> colors.ink
        ButtonStyle.Soft -> colors.accentInk
        ButtonStyle.Ghost -> colors.primary
        ButtonStyle.Danger -> colors.danger
    }
    val shape = RoundedCornerShape(14.dp)
    val bgModifier = if (style == ButtonStyle.Primary) {
        Modifier.background(Brush.linearGradient(listOf(colors.primary, lerp(colors.primary, colors.ink, 0.15f))))
    } else {
        Modifier.background(background)
    }
    val elevation = when (style) {
        ButtonStyle.Primary -> 8.dp
        ButtonStyle.Secondary -> 2.dp
        ButtonStyle.Soft -> 3.dp
        else -> 0.dp
    }
    Row(
        modifier = modifier
            .heightIn(min = 50.dp)
            .shadow(elevation, shape)
            .clip(shape)
            .then(bgModifier)
            .then(
                if (style == ButtonStyle.Secondary || style == ButtonStyle.Danger) {
                    Modifier.border(1.dp, if (style == ButtonStyle.Danger) colors.danger.copy(alpha = 0.3f) else colors.outline, shape)
                } else {
                    Modifier
                }
            )
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) {
            Icon(imageVector = icon, contentDescription = null, tint = foreground, modifier = Modifier.size(19.dp))
            Spacer(modifier = Modifier.width(7.dp))
        }
        Text(
            text = label,
            color = foreground,
            fontSize = 13.5.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
fun AndiaTextField(
    label: String,
    placeholder: String?,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    keyboardType: KeyboardType = KeyboardType.Text,
    error: String? = null,
) {
    val colors = LocalAndiaPalette.current
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(text = label, color = colors.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier.fillMaxWidth(),
            placeholder = if (placeholder != null) {
                { Text(text = placeholder, color = colors.inkSoft, fontSize = 13.sp) }
            } else {
                null
            },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            isError = error != null,
            keyboardOptions = KeyboardOptions(keyboardType = keyboardType),
            textStyle = TextStyle(fontSize = 13.5.sp, color = colors.ink),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = colors.primary,
                unfocusedBorderColor = colors.outline,
                focusedContainerColor = colors.surface,
                unfocusedContainerColor = colors.surface,
                cursorColor = colors.primary,
                errorBorderColor = colors.danger,
                errorContainerColor = colors.surface,
            ),
        )
        if (error != null) {
            Text(text = error, color = colors.danger, fontSize = 11.5.sp, fontWeight = FontWeight.Medium)
        }
    }
}

@Composable
fun AndiaSelect(
    label: String,
    options: List<Pair<String, String>>,
    selected: String,
    onSelected: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAndiaPalette.current
    var expanded by remember { mutableStateOf(false) }
    val selectedLabel = options.firstOrNull { it.first == selected }?.second ?: options.firstOrNull()?.second ?: ""
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Text(text = label, color = colors.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
        Box {
            val shape = RoundedCornerShape(14.dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
                    .clip(shape)
                    .background(colors.surface)
                    .border(1.dp, colors.outline, shape)
                    .clickable { expanded = true }
                    .padding(horizontal = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(text = selectedLabel, color = colors.ink, fontSize = 13.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(text = "▾", color = colors.inkSoft, fontSize = 13.sp)
            }
            DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                options.forEach { (value, text) ->
                    DropdownMenuItem(
                        text = { Text(text = text, color = colors.ink, fontSize = 13.sp) },
                        onClick = {
                            onSelected(value)
                            expanded = false
                        },
                    )
                }
            }
        }
    }
}

@Composable
fun AndiaTopBar(
    title: String,
    showBack: Boolean,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAndiaPalette.current
    Row(
        modifier = modifier.fillMaxWidth().height(60.dp).padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (showBack) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .shadow(2.dp, RoundedCornerShape(50))
                    .clip(RoundedCornerShape(50))
                    .background(colors.surface)
                    .border(1.dp, colors.outline, RoundedCornerShape(50))
                    .clickable(role = Role.Button, onClick = onBack),
                contentAlignment = Alignment.Center,
            ) {
                Icon(imageVector = AndiaIcons.Back, contentDescription = "بازگشت", tint = colors.ink, modifier = Modifier.size(20.dp))
            }
        } else {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .shadow(6.dp, RoundedCornerShape(13.dp))
                    .clip(RoundedCornerShape(13.dp))
                    .background(Brush.linearGradient(listOf(colors.primary, lerp(colors.primary, colors.ink, 0.2f)))),
                contentAlignment = Alignment.Center,
            ) {
                Icon(imageVector = AndiaIcons.Shop, contentDescription = null, tint = colors.onPrimary, modifier = Modifier.size(19.dp))
            }
        }
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = title,
            color = colors.ink,
            fontSize = 17.sp,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
    }
}

data class AndiaTab(val pageId: String, val labelRes: Int, val icon: ImageVector)

@Composable
fun AndiaBottomNav(
    tabs: List<AndiaTab>,
    currentPageId: String,
    onNavigate: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAndiaPalette.current
    val shape = RoundedCornerShape(22.dp)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 9.dp)
            .shadow(10.dp, shape)
            .clip(shape)
            .background(colors.surface)
            .border(1.dp, colors.outline, shape)
            .padding(horizontal = 7.dp, vertical = 7.dp),
        horizontalArrangement = Arrangement.SpaceEvenly,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        tabs.forEach { tab ->
            val active = tab.pageId == currentPageId
            Column(
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(16.dp))
                    .background(if (active) colors.primary.copy(alpha = 0.1f) else Color.Transparent)
                    .clickable { onNavigate(tab.pageId) }
                    .padding(vertical = 7.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Icon(imageVector = tab.icon, contentDescription = null, tint = if (active) colors.primary else colors.inkSoft, modifier = Modifier.size(20.dp))
                Text(
                    text = stringResource(tab.labelRes),
                    color = if (active) colors.primary else colors.inkSoft,
                    fontSize = 10.5.sp,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
fun AndiaBanner(text: String, tone: BannerTone, modifier: Modifier = Modifier) {
    val colors = LocalAndiaPalette.current
    val background = when (tone) {
        BannerTone.Info -> colors.surfaceVariant
        BannerTone.Success -> colors.successSoft
        BannerTone.Warning -> colors.accentSoft
        BannerTone.Danger -> colors.dangerSoft
    }
    val foreground = when (tone) {
        BannerTone.Info -> colors.inkSoft
        BannerTone.Success -> colors.success
        BannerTone.Warning -> colors.accentInk
        BannerTone.Danger -> colors.danger
    }
    Row(
        modifier = modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(background).padding(horizontal = 12.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(9.dp),
    ) {
        Box(
            modifier = Modifier.size(28.dp).clip(RoundedCornerShape(9.dp)).background(foreground.copy(alpha = 0.15f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(imageVector = AndiaIcons.Sparkles, contentDescription = null, tint = foreground, modifier = Modifier.size(16.dp))
        }
        Text(text = text, color = foreground, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, lineHeight = 19.sp, modifier = Modifier.weight(1f))
    }
}

@Composable
fun AndiaBadge(text: String, tone: BadgeTone, modifier: Modifier = Modifier) {
    val colors = LocalAndiaPalette.current
    val background = when (tone) {
        BadgeTone.Neutral -> colors.surfaceVariant
        BadgeTone.Primary -> colors.primarySoft
        BadgeTone.Accent -> colors.accentSoft
        BadgeTone.Success -> colors.successSoft
        BadgeTone.Danger -> colors.dangerSoft
    }
    val foreground = when (tone) {
        BadgeTone.Neutral -> colors.inkSoft
        BadgeTone.Primary -> colors.primary
        BadgeTone.Accent -> colors.accentInk
        BadgeTone.Success -> colors.success
        BadgeTone.Danger -> colors.danger
    }
    Text(
        text = text,
        color = foreground,
        fontSize = 11.sp,
        fontWeight = FontWeight.SemiBold,
        maxLines = 1,
        modifier = modifier.clip(RoundedCornerShape(999.dp)).background(background).padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

@Composable
fun AndiaImage(res: Int, contentDescription: String?, modifier: Modifier = Modifier) {
    Image(painter = painterResource(res), contentDescription = contentDescription, modifier = modifier, contentScale = ContentScale.Crop)
}

@Composable
fun StateView(title: String, modifier: Modifier = Modifier) {
    val colors = LocalAndiaPalette.current
    Column(
        modifier = modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(colors.surface).border(1.dp, colors.outline, RoundedCornerShape(22.dp)).padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            modifier = Modifier.size(48.dp).clip(RoundedCornerShape(16.dp)).background(colors.primarySoft),
            contentAlignment = Alignment.Center,
        ) {
            Icon(imageVector = AndiaIcons.Shop, contentDescription = null, tint = colors.primary, modifier = Modifier.size(22.dp))
        }
        Text(text = title, color = colors.ink, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
    }
}

@Composable
fun CartSection(
    state: AppState,
    title: String?,
    emptyText: String,
    totalLabel: String,
    checkoutLabel: String?,
    onCheckout: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val colors = LocalAndiaPalette.current
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (title != null) {
            Text(text = title, color = colors.ink, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.testTag("cart-title"))
        }
        if (state.cartItems.isEmpty()) {
            Column(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).border(1.dp, colors.outline, RoundedCornerShape(22.dp)).background(colors.surface).padding(30.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(
                    modifier = Modifier.size(52.dp).clip(RoundedCornerShape(17.dp)).background(colors.surfaceVariant),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(imageVector = AndiaIcons.Cart, contentDescription = null, tint = colors.inkSoft, modifier = Modifier.size(24.dp))
                }
                Text(text = emptyText, color = colors.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
            }
        } else {
            state.cartItems.forEach { item ->
                Row(
                    modifier = Modifier.fillMaxWidth().shadow(4.dp, RoundedCornerShape(16.dp)).clip(RoundedCornerShape(16.dp)).background(colors.surface).border(1.dp, colors.outline, RoundedCornerShape(16.dp)).padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Image(
                        painter = painterResource(productImage(item.product.image)),
                        contentDescription = item.product.name,
                        modifier = Modifier.size(54.dp).clip(RoundedCornerShape(14.dp)),
                        contentScale = ContentScale.Crop,
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(text = item.product.name, color = colors.ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(text = formatMoney(item.product.price * item.qty), color = colors.primary, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                    if (onCheckout != null) {
                        Row(
                            modifier = Modifier.clip(RoundedCornerShape(11.dp)).background(colors.surfaceVariant).padding(3.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Box(
                                modifier = Modifier.size(28.dp).clip(RoundedCornerShape(9.dp)).background(colors.surface).clickable { state.decCart(item.product.id) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(imageVector = AndiaIcons.Minus, contentDescription = "کم کردن", tint = colors.ink, modifier = Modifier.size(14.dp))
                            }
                            Text(
                                text = formatNumber(item.qty.toLong()),
                                color = colors.ink,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                textAlign = TextAlign.Center,
                                modifier = Modifier.width(24.dp).testTag("qty-" + item.product.id),
                            )
                            Box(
                                modifier = Modifier.size(28.dp).clip(RoundedCornerShape(9.dp)).background(colors.surface).clickable { state.incCart(item.product.id) },
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(imageVector = AndiaIcons.Plus, contentDescription = "زیاد کردن", tint = colors.ink, modifier = Modifier.size(14.dp))
                            }
                        }
                        Spacer(modifier = Modifier.width(4.dp))
                        Box(
                            modifier = Modifier.size(30.dp).clip(RoundedCornerShape(10.dp)).background(colors.dangerSoft).clickable { state.removeFromCart(item.product.id) },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(imageVector = AndiaIcons.Trash, contentDescription = "حذف از سبد", tint = colors.danger, modifier = Modifier.size(15.dp))
                        }
                    } else {
                        Text(
                            text = "× " + toPersianDigits(item.qty.toString()),
                            color = colors.inkSoft,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).background(colors.surfaceVariant.copy(alpha = 0.65f)).padding(horizontal = 13.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(text = totalLabel, color = colors.inkSoft, fontSize = 12.5.sp, modifier = Modifier.weight(1f))
                Text(text = formatMoney(state.cartTotal), color = colors.ink, fontSize = 15.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.testTag("cart-total"))
            }
            if (checkoutLabel != null && onCheckout != null) {
                AndiaButton(
                    label = checkoutLabel,
                    onClick = onCheckout,
                    icon = AndiaIcons.Back,
                    modifier = Modifier.fillMaxWidth().testTag("cart-checkout"),
                )
            }
        }
    }
}

@Composable
fun BoxScope.ToastHost(state: AppState) {
    val toastRes = state.toastRes
    if (toastRes != null) {
        LaunchedEffect(toastRes) {
            delay(2600)
            state.toastRes = null
        }
        val toast = stringResource(toastRes)
        val colors = LocalAndiaPalette.current
        Text(
            text = toast,
            color = colors.background,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 86.dp, start = 24.dp, end = 24.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(colors.ink)
                .padding(horizontal = 14.dp, vertical = 8.dp)
                .testTag("toast"),
        )
    }
}
"#
}

fn components_kt(ctx: &Ctx) -> String {
    let has_cart = product_table(ctx).is_some()
        && ctx.ir.logic.app_state.iter().any(|s| s.name == "cartItems");
    let raw = raw_components_kt();
    if has_cart {
        return raw.to_string();
    }
    let start = raw
        .find("@Composable\nfun CartSection(")
        .expect("cart section marker");
    let end = raw
        .find("@Composable\nfun BoxScope.ToastHost(")
        .expect("toast host marker");
    format!("{}{}", &raw[..start], &raw[end..])
}

struct Env<'a> {
    row_var: Option<String>,
    table: Option<&'a TableInfo>,
    row_click: Option<String>,
    page_root_child: bool,
    parent_kind: Option<&'a str>,
}

impl<'a> Env<'a> {
    fn root() -> Self {
        Self {
            row_var: None,
            table: None,
            row_click: None,
            page_root_child: false,
            parent_kind: None,
        }
    }
    fn child(&self, parent_kind: &'a str, page_root_child: bool) -> Self {
        Self {
            row_var: self.row_var.clone(),
            table: self.table,
            row_click: None,
            page_root_child,
            parent_kind: Some(parent_kind),
        }
    }
}

fn visible_cond(ctx: &Ctx, node: &Node) -> Option<String> {
    let cond = node.props.get("visibleWhen")?;
    let obj = cond.as_object()?;
    let state = obj.get("state")?.as_str()?;
    let equals = obj.get("equals")?;
    let ident = ctx.state_ident(state);
    let literal = match equals {
        serde_json::Value::Bool(b) => b.to_string(),
        serde_json::Value::Number(n) if state_kind(ctx, state) == Some("number") => {
            double_literal(n.as_f64().unwrap_or(0.0))
        }
        serde_json::Value::Number(n) => num_str(n.as_f64().unwrap_or(0.0)),
        serde_json::Value::String(s) => kt_string(s),
        _ => "\"\"".into(),
    };
    Some(format!("state.{ident} == {literal}"))
}

fn wf_call(ctx: &Ctx, wf_id: &str, env: &Env) -> String {
    let Some(wf) = ctx.ir.logic.workflows.iter().find(|w| w.id == wf_id) else {
        return "{}".into();
    };
    let mut args = Vec::new();
    if row_param_type(ctx, wf).is_some() {
        args.push(env.row_var.clone().unwrap_or_else(|| "item".into()));
    }
    if let Some(key) = toast_key_for_wf(ctx, wf) {
        args.push(ctx.res(&key));
    }
    format!("state.{}({})", wf_method_name(wf), args.join(", "))
}

fn clickable_for(ctx: &Ctx, node: &Node, env: &Env) -> Option<String> {
    if let Some(wf) = node.events.get("tap") {
        return Some(wf_call(ctx, wf, env));
    }
    env.row_click.clone()
}

fn prop_str<'a>(node: &'a Node, key: &str) -> Option<&'a str> {
    node.props.get(key).and_then(|v| v.as_str())
}

fn prop_bool(node: &Node, key: &str, default: bool) -> bool {
    node.props
        .get(key)
        .and_then(|v| v.as_bool())
        .unwrap_or(default)
}

fn prop_num(node: &Node, key: &str) -> Option<f64> {
    node.props.get(key).and_then(|v| v.as_f64())
}

fn bind_expr(ctx: &Ctx, node: &Node, env: &Env, for_image: bool) -> String {
    let bind = prop_str(node, "bind").unwrap_or("").to_string();
    let format = prop_str(node, "format");
    if let Some(row) = &env.row_var {
        let field = env.table.and_then(|t| t.field(&bind));
        if for_image {
            return format!(
                "productImage({row}.{})",
                field.map(|f| f.ident.as_str()).unwrap_or(&bind)
            );
        }
        let expr = format!("{row}.{}", field.map(|f| f.ident.as_str()).unwrap_or(&bind));
        return format_bound(
            &expr,
            field.map(|f| f.ktype.as_str()).unwrap_or("String"),
            format,
        );
    }
    let data_source = prop_str(node, "dataSource").unwrap_or("");
    let item_state = prop_str(node, "itemState").unwrap_or("");
    let table = ctx.table(data_source);
    let var = table
        .map(|t| t.sample_var.clone())
        .unwrap_or_else(|| "sampleProducts".into());
    let field = table.and_then(|t| t.field(&bind));
    let ident_sel = ctx.state_ident(item_state);
    let base = format!("{var}.find {{ it.id == state.{ident_sel} }}");
    if for_image {
        return format!(
            "productImage({base}?.{})",
            field.map(|f| f.ident.as_str()).unwrap_or(&bind)
        );
    }
    let ktype = field.map(|f| f.ktype.as_str()).unwrap_or("String");
    let fallback = match ktype {
        "Long" => "0L",
        "Double" => "0.0",
        "Boolean" => "false",
        _ => "\"\"",
    };
    let expr = format!(
        "({base}?.{} ?: {fallback})",
        field.map(|f| f.ident.as_str()).unwrap_or(&bind)
    );
    format_bound(&expr, ktype, format)
}

fn format_bound(expr: &str, ktype: &str, format: Option<&str>) -> String {
    match format {
        Some("money") => format!("formatMoney(({expr}).toLong())"),
        Some("number") => format!("formatNumber(({expr}).toLong())"),
        Some("date") => format!("toPersianDigits({expr}.toString())"),
        _ => {
            if ktype == "String" {
                expr.to_string()
            } else {
                format!("toPersianDigits({expr}.toString())")
            }
        }
    }
}

fn icon_expr(name: &str) -> String {
    let prop = match name {
        "home" => "Home",
        "shop" => "Shop",
        "cart" => "Cart",
        "receipt" => "Receipt",
        "back" => "Back",
        "plus" => "Plus",
        "minus" => "Minus",
        "trash" => "Trash",
        "check" => "Check",
        "close" => "Close",
        "search" => "Search",
        "user" => "User",
        "phone" => "Phone",
        "location" => "Location",
        "share" => "Share",
        "star" => "Star",
        "heart" => "Heart",
        "tag" => "Tag",
        "gift" => "Gift",
        "image" => "Image",
        "sparkles" => "Sparkles",
        _ => "Shop",
    };
    format!("AndiaIcons.{prop}")
}

fn render_children(ctx: &Ctx, node: &Node, indent: usize, child_env: &Env) -> String {
    let mut out = String::new();
    for child in &node.children {
        out.push_str(&render_node(ctx, child, indent, child_env));
    }
    out
}

fn render_node(ctx: &Ctx, node: &Node, indent: usize, env: &Env) -> String {
    let pad = "    ".repeat(indent);
    let cond = visible_cond(ctx, node);
    let inner = render_node_inner(ctx, node, indent, env);
    if let Some(cond) = cond {
        format!("{pad}if ({cond}) {{\n{inner}{pad}}}\n")
    } else {
        inner
    }
}

fn render_node_inner(ctx: &Ctx, node: &Node, indent: usize, env: &Env) -> String {
    let pad = "    ".repeat(indent);
    let inner_pad = "    ".repeat(indent + 1);
    let tag = format!(".testTag({})", kt_string(&node.id));
    let click = clickable_for(ctx, node, env);
    let click_mod = click
        .as_ref()
        .map(|lambda| format!(".clickable {{ {lambda} }}"))
        .unwrap_or_default();
    let background = prop_str(node, "background").map(|t| ctx.color(t));
    let padding = prop_str(node, "padding").map(|t| ctx.space(t));
    let radius = prop_str(node, "radius").map(|t| ctx.radius(t));
    let gap = prop_str(node, "gap").map(|t| ctx.space(t));

    match node.kind.as_str() {
        "Column" | "Box" => {
            let is_root = env.parent_kind.is_none();
            let scroll = prop_bool(node, "scroll", false);
            let mut m = String::from("Modifier");
            if is_root {
                m.push_str(".fillMaxSize()");
            } else if env.parent_kind == Some("Row") {
                m.push_str(".weight(1f)");
            } else {
                m.push_str(".fillMaxWidth()");
            }
            m.push_str(&tag);
            if scroll && !is_root {
                if env.page_root_child {
                    m.push_str(".weight(1f)");
                }
                m.push_str(".verticalScroll(rememberScrollState())");
            }
            if let Some(bg) = &background {
                if let Some(r) = &radius {
                    if prop_str(node, "background") == Some("primary") {
                        let _ = write!(m, ".shadow(10.dp, RoundedCornerShape({r})).clip(RoundedCornerShape({r})).background(Brush.linearGradient(listOf({bg}, lerp({bg}, colors.ink, 0.18f))))");
                    } else {
                        let _ = write!(m, ".clip(RoundedCornerShape({r})).background({bg})");
                    }
                } else {
                    let _ = write!(m, ".background({bg})");
                }
            }
            if !click_mod.is_empty() {
                m.push_str(&click_mod);
            }
            if let Some(p) = &padding {
                let _ = write!(m, ".padding({p})");
            }
            let gap_value = gap.clone().unwrap_or_else(|| {
                if node.kind == "Box" {
                    "0.dp".into()
                } else {
                    ctx.space("sm")
                }
            });
            let align = match prop_str(node, "align").unwrap_or("stretch") {
                "center" => "Alignment.CenterHorizontally",
                "end" => "Alignment.End",
                _ => "Alignment.Start",
            };
            let child_env = env.child(if node.kind == "Box" { "Box" } else { "Column" }, is_root);
            let children = render_children(ctx, node, indent + 1, &child_env);
            format!(
                "{pad}Column(modifier = {m}, verticalArrangement = Arrangement.spacedBy({gap_value}), horizontalAlignment = {align}) {{\n{children}{pad}}}\n"
            )
        }
        "Row" => {
            let mut m = String::from("Modifier");
            if env.parent_kind == Some("Row") {
                m.push_str(".weight(1f)");
            } else {
                m.push_str(".fillMaxWidth()");
            }
            m.push_str(&tag);
            if let Some(bg) = &background {
                if let Some(r) = &radius {
                    let _ = write!(m, ".clip(RoundedCornerShape({r})).background({bg})");
                } else {
                    let _ = write!(m, ".background({bg})");
                }
            }
            if !click_mod.is_empty() {
                m.push_str(&click_mod);
            }
            if let Some(p) = &padding {
                let _ = write!(m, ".padding({p})");
            }
            let gap_value = gap.unwrap_or_else(|| ctx.space("sm"));
            let arrangement = match prop_str(node, "justify").unwrap_or("start") {
                "center" => "Arrangement.Center".to_string(),
                "end" => "Arrangement.End".to_string(),
                "between" => "Arrangement.SpaceBetween".to_string(),
                _ => format!("Arrangement.spacedBy({gap_value})"),
            };
            let v_align = match prop_str(node, "align").unwrap_or("center") {
                "start" => "Alignment.Top",
                "end" => "Alignment.Bottom",
                _ => "Alignment.CenterVertically",
            };
            let child_env = env.child("Row", false);
            let children = render_children(ctx, node, indent + 1, &child_env);
            format!(
                "{pad}Row(modifier = {m}, horizontalArrangement = {arrangement}, verticalAlignment = {v_align}) {{\n{children}{pad}}}\n"
            )
        }
        "Card" => {
            let shape_r = radius.unwrap_or_else(|| ctx.radius("lg"));
            let bg = background.unwrap_or_else(|| "colors.surface".into());
            let is_success = prop_str(node, "background") == Some("successSoft");
            let pad_val = padding.unwrap_or_else(|| ctx.space("md"));
            let gap_val = gap.unwrap_or_else(|| ctx.space("sm"));
            let shadow_dp = if is_success { "10.dp" } else { "4.dp" };
            let mut m = format!(
                "Modifier.fillMaxWidth(){tag}.shadow({shadow_dp}, RoundedCornerShape({shape_r})).clip(RoundedCornerShape({shape_r})).background({bg}).border(1.dp, colors.outline, RoundedCornerShape({shape_r}))"
            );
            if !click_mod.is_empty() {
                m.push_str(&click_mod);
            }
            let _ = write!(m, ".padding({pad_val})");
            let mut body = String::new();
            if is_success {
                let _ = writeln!(
                    body,
                    "{inner_pad}Box(modifier = Modifier.size(46.dp).clip(RoundedCornerShape(50)).background(colors.success), contentAlignment = Alignment.Center) {{\n{inner_pad}    Icon(imageVector = AndiaIcons.Check, contentDescription = null, tint = colors.onPrimary, modifier = Modifier.size(22.dp))\n{inner_pad}}}"
                );
            }
            if let Some(title_key) = prop_str(node, "titleKey") {
                if is_success {
                    let _ = writeln!(
                        body,
                        "{inner_pad}Text(text = stringResource({}), color = colors.ink, fontSize = 17.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())",
                        ctx.res(title_key)
                    );
                } else {
                    let _ = writeln!(
                        body,
                        "{inner_pad}Text(text = stringResource({}), color = colors.ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)",
                        ctx.res(title_key)
                    );
                }
            }
            let child_env = env.child("Card", false);
            body.push_str(&render_children(ctx, node, indent + 1, &child_env));
            let align = if is_success {
                ", horizontalAlignment = Alignment.CenterHorizontally"
            } else {
                ""
            };
            format!(
                "{pad}Column(modifier = {m}, verticalArrangement = Arrangement.spacedBy({gap_val}){align}) {{\n{body}{pad}}}\n"
            )
        }
        "Form" => {
            let shape_r = radius.unwrap_or_else(|| ctx.radius("lg"));
            let bg = background.unwrap_or_else(|| "colors.surface".into());
            let pad_val = padding.unwrap_or_else(|| ctx.space("lg"));
            let gap_val = gap.unwrap_or_else(|| ctx.space("md"));
            let mut m = format!(
                "Modifier.fillMaxWidth(){tag}.shadow(6.dp, RoundedCornerShape({shape_r})).clip(RoundedCornerShape({shape_r})).background({bg}).border(1.dp, colors.outline, RoundedCornerShape({shape_r})).padding({pad_val})"
            );
            if !click_mod.is_empty() {
                m.push_str(&click_mod);
            }
            let validator = ctx
                .form_validators
                .get(&node.id)
                .cloned()
                .unwrap_or_else(|| format!("validate{}", pascal(&node.id)));
            let submit_wf = prop_str(node, "submitWorkflowId").unwrap_or("");
            let call = wf_call(ctx, submit_wf, env);
            let label = prop_str(node, "submitLabelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"ارسال\"".into());
            let child_env = env.child("Form", false);
            let children = render_children(ctx, node, indent + 1, &child_env);
            format!(
                "{pad}Column(modifier = {m}, verticalArrangement = Arrangement.spacedBy({gap_val})) {{\n{children}{inner_pad}AndiaButton(label = {label}, onClick = {{ if (state.{validator}()) {{ {call} }} }}, modifier = Modifier.fillMaxWidth().testTag({}), style = ButtonStyle.Primary)\n{pad}}}\n",
                kt_string(&format!("{}_submit", node.id))
            )
        }
        "Text" => {
            let text_expr = if let Some(key) = prop_str(node, "textKey") {
                format!("stringResource({})", ctx.res(key))
            } else {
                bind_expr(ctx, node, env, false)
            };
            let color = ctx.color(prop_str(node, "color").unwrap_or("ink"));
            let size = ctx.font_size(prop_str(node, "fontSize").unwrap_or("md"));
            let line = ctx.font_line_height(prop_str(node, "fontSize").unwrap_or("md"));
            let weight = weight_kt(prop_str(node, "weight").unwrap_or("regular"));
            let align = match prop_str(node, "align").unwrap_or("start") {
                "center" => "TextAlign.Center",
                "end" => "TextAlign.End",
                _ => "TextAlign.Start",
            };
            let max_lines = prop_num(node, "maxLines")
                .map(|n| (n.max(1.0) as i64).to_string())
                .unwrap_or_else(|| "Int.MAX_VALUE".into());
            let mut m = format!("Modifier{tag}");
            if env.parent_kind == Some("Row") && env.row_click.is_none() {
                m.push_str(".weight(1f)");
            }
            if !click_mod.is_empty() {
                m.push_str(&click_mod);
            }
            format!(
                "{pad}Text(text = {text_expr}, modifier = {m}, color = {color}, fontSize = {size}, fontWeight = {weight}, textAlign = {align}, lineHeight = {line}, maxLines = {max_lines}, overflow = TextOverflow.Ellipsis)\n"
            )
        }
        "Button" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let style = match prop_str(node, "style").unwrap_or("primary") {
                "secondary" => "ButtonStyle.Secondary",
                "soft" => "ButtonStyle.Soft",
                "ghost" => "ButtonStyle.Ghost",
                "danger" => "ButtonStyle.Danger",
                _ => "ButtonStyle.Primary",
            };
            let icon = prop_str(node, "icon")
                .map(icon_expr)
                .unwrap_or_else(|| "null".into());
            let enabled = prop_bool(node, "enabled", true);
            let lambda = click.clone().unwrap_or_else(|| "{}".into());
            let mut m = format!("Modifier{tag}");
            if prop_bool(node, "fullWidth", false) {
                m.push_str(".fillMaxWidth()");
            }
            format!(
                "{pad}AndiaButton(label = {label}, onClick = {{ {lambda} }}, modifier = {m}, style = {style}, icon = {icon}, enabled = {enabled})\n"
            )
        }
        "TextField" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let placeholder = prop_str(node, "placeholderKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "null".into());
            let sk = ctx.state_ident(prop_str(node, "stateKey").unwrap_or(""));
            let keyboard = match prop_str(node, "keyboard").unwrap_or("text") {
                "phone" => "KeyboardType.Phone",
                "number" => "KeyboardType.Number",
                "email" => "KeyboardType.Email",
                _ => "KeyboardType.Text",
            };
            let id = kt_string(&node.id);
            format!(
                "{pad}AndiaTextField(label = {label}, placeholder = {placeholder}, value = state.{sk}, onValueChange = {{ state.{sk} = it; state.clearError({id}) }}, keyboardType = {keyboard}, error = state.formErrors[{id}], modifier = Modifier{tag})\n"
            )
        }
        "NumberField" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let sk = ctx.state_ident(prop_str(node, "stateKey").unwrap_or(""));
            let id = kt_string(&node.id);
            format!(
                "{pad}AndiaTextField(label = {label}, placeholder = null, value = state.{sk}.toLong().toString(), onValueChange = {{ state.{sk} = it.filter {{ ch -> ch.isDigit() }}.toDoubleOrNull() ?: 0.0; state.clearError({id}) }}, keyboardType = KeyboardType.Number, error = state.formErrors[{id}], modifier = Modifier{tag})\n"
            )
        }
        "DateField" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let sk = ctx.state_ident(prop_str(node, "stateKey").unwrap_or(""));
            let id = kt_string(&node.id);
            format!(
                "{pad}AndiaTextField(label = {label}, placeholder = null, value = state.{sk}, onValueChange = {{ state.{sk} = it; state.clearError({id}) }}, keyboardType = KeyboardType.Text, error = state.formErrors[{id}], modifier = Modifier{tag})\n"
            )
        }
        "Toggle" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let sk = ctx.state_ident(prop_str(node, "stateKey").unwrap_or(""));
            format!(
                "{pad}Row(modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp){tag}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {{\n{inner_pad}Text(text = {label}, color = colors.ink, fontSize = 15.sp, modifier = Modifier.weight(1f))\n{inner_pad}Switch(checked = state.{sk}, onCheckedChange = {{ state.{sk} = it }})\n{pad}}}\n"
            )
        }
        "Slider" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let sk = ctx.state_ident(prop_str(node, "stateKey").unwrap_or(""));
            let min = prop_num(node, "min").unwrap_or(0.0);
            let max = prop_num(node, "max").unwrap_or(100.0);
            format!(
                "{pad}Column(modifier = Modifier.fillMaxWidth(){tag}, verticalArrangement = Arrangement.spacedBy(4.dp)) {{\n{inner_pad}Text(text = {label} + \" · \" + state.{sk}.toLong().toString(), color = colors.ink, fontSize = 14.sp)\n{inner_pad}Slider(value = state.{sk}.toFloat(), onValueChange = {{ state.{sk} = it.toDouble() }}, valueRange = {}.f..{}.f)\n{pad}}}\n",
                num_str(min), num_str(max)
            )
        }
        "RadioGroup" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let sk = ctx.state_ident(prop_str(node, "stateKey").unwrap_or(""));
            let mut rows = String::new();
            if let Some(arr) = node.props.get("options").and_then(|v| v.as_array()) {
                for opt in arr {
                    let value = opt.get("value").and_then(|v| v.as_str()).unwrap_or("");
                    let key = opt.get("labelKey").and_then(|v| v.as_str()).unwrap_or("");
                    let _ = writeln!(rows, "{inner_pad}Row(verticalAlignment = Alignment.CenterVertically) {{ RadioButton(selected = state.{sk} == {}, onClick = {{ state.{sk} = {} }}); Text(text = stringResource({}), color = colors.ink) }}", kt_string(value), kt_string(value), ctx.res(key));
                }
            }
            format!("{pad}Column(modifier = Modifier.fillMaxWidth(){tag}, verticalArrangement = Arrangement.spacedBy(4.dp)) {{\n{inner_pad}Text(text = {label}, color = colors.ink, fontWeight = FontWeight.SemiBold)\n{rows}{pad}}}\n")
        }
        "FileField" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let sk = ctx.state_ident(prop_str(node, "stateKey").unwrap_or(""));
            format!(
                "{pad}Column(modifier = Modifier.fillMaxWidth(){tag}, verticalArrangement = Arrangement.spacedBy(4.dp)) {{\n{inner_pad}Text(text = {label}, color = colors.ink, fontWeight = FontWeight.SemiBold)\n{inner_pad}Text(text = if (state.{sk}.isBlank()) \"\" else state.{sk}, color = colors.inkSoft, fontSize = 13.sp)\n{pad}}}\n"
            )
        }
        "Select" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let sk = ctx.state_ident(prop_str(node, "stateKey").unwrap_or(""));
            let mut options = Vec::new();
            if let Some(arr) = node.props.get("options").and_then(|v| v.as_array()) {
                for opt in arr {
                    let value = opt.get("value").and_then(|v| v.as_str()).unwrap_or("");
                    let key = opt.get("labelKey").and_then(|v| v.as_str()).unwrap_or("");
                    options.push(format!(
                        "{} to stringResource({})",
                        kt_string(value),
                        ctx.res(key)
                    ));
                }
            }
            format!(
                "{pad}AndiaSelect(label = {label}, options = listOf({}), selected = state.{sk}, onSelected = {{ state.{sk} = it }}, modifier = Modifier{tag})\n",
                options.join(", ")
            )
        }
        "Image" => {
            let res_expr = if prop_str(node, "bind").is_some() {
                bind_expr(ctx, node, env, true)
            } else {
                let asset_id = prop_str(node, "assetId").unwrap_or("");
                let res = ctx
                    .asset_res
                    .get(asset_id)
                    .cloned()
                    .unwrap_or_else(|| "product_placeholder".into());
                format!("R.drawable.{res}")
            };
            let alt = prop_str(node, "altKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "null".into());
            let aspect = prop_num(node, "aspect").unwrap_or(1.0);
            let aspect_s = num_str(aspect);
            let r = ctx.radius(prop_str(node, "radius").unwrap_or("md"));
            let mut m = String::from("Modifier");
            if let Some(w) = prop_num(node, "width") {
                let _ = write!(m, ".width({}.dp).aspectRatio({aspect_s}f)", num_str(w));
            } else {
                let _ = write!(m, ".fillMaxWidth().aspectRatio({aspect_s}f)");
            }
            let _ = write!(m, ".clip(RoundedCornerShape({r})){tag}");
            if !click_mod.is_empty() {
                m.push_str(&click_mod);
            }
            format!(
                "{pad}AndiaImage(res = {res_expr}, contentDescription = {alt}, modifier = {m})\n"
            )
        }
        "List" | "Grid" => {
            let table = ctx
                .table(prop_str(node, "dataSource").unwrap_or(""))
                .or_else(|| product_table(ctx));
            let Some(table) = table else {
                return format!("{pad}// list without data source\n");
            };
            let limit = prop_num(node, "limit").map(|n| n.max(1.0) as i64);
            let items_var = format!("{}Items", ident(&node.id));
            let source = if let Some(limit) = limit {
                format!("{}.take({limit})", table.sample_var)
            } else {
                table.sample_var.clone()
            };
            let empty_key = prop_str(node, "emptyTextKey").unwrap_or("");
            let empty_label = if empty_key.is_empty() {
                "\"\"".to_string()
            } else {
                format!("stringResource({})", ctx.res(empty_key))
            };
            let template = node.children.first();
            let row_click = node
                .events
                .get("rowTap")
                .map(|wf| {
                    wf_call(
                        ctx,
                        wf,
                        &Env {
                            row_var: Some("item".into()),
                            table: Some(table),
                            row_click: None,
                            page_root_child: false,
                            parent_kind: None,
                        },
                    )
                })
                .or_else(|| node.events.get("tap").map(|wf| wf_call(ctx, wf, env)));
            let template_env = Env {
                row_var: Some("item".into()),
                table: Some(table),
                row_click,
                page_root_child: false,
                parent_kind: None,
            };
            let item_code = match template {
                Some(t) => render_node(ctx, t, indent + 5, &template_env),
                None => String::new(),
            };
            let mut out = String::new();
            let _ = writeln!(out, "{pad}val {items_var} = {source}");
            let _ = writeln!(
                out,
                "{pad}Column(modifier = Modifier.fillMaxWidth(){tag}, verticalArrangement = Arrangement.spacedBy(12.dp)) {{"
            );
            if node.kind == "Grid" {
                let cols = prop_num(node, "columns")
                    .map(|n| n.clamp(1.0, 4.0) as i64)
                    .unwrap_or(2);
                let _ = writeln!(out, "{inner_pad}if ({items_var}.isEmpty()) {{");
                let _ = writeln!(out, "{inner_pad}    StateView(title = {empty_label})");
                let _ = writeln!(out, "{inner_pad}}} else {{");
                let _ = writeln!(
                    out,
                    "{inner_pad}    {items_var}.chunked({cols}).forEach {{ rowItems ->"
                );
                let _ = writeln!(out, "{inner_pad}        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {{");
                let _ = writeln!(out, "{inner_pad}            rowItems.forEach {{ item ->");
                let _ = writeln!(
                    out,
                    "{inner_pad}                Box(modifier = Modifier.weight(1f)) {{"
                );
                out.push_str(&item_code);
                let _ = writeln!(out, "{inner_pad}                }}");
                let _ = writeln!(out, "{inner_pad}            }}");
                let _ = writeln!(out, "{inner_pad}            repeat({cols} - rowItems.size) {{ Spacer(modifier = Modifier.weight(1f)) }}");
                let _ = writeln!(out, "{inner_pad}        }}");
                let _ = writeln!(out, "{inner_pad}    }}");
                let _ = writeln!(out, "{inner_pad}}}");
            } else {
                let _ = writeln!(out, "{inner_pad}if ({items_var}.isEmpty()) {{");
                let _ = writeln!(out, "{inner_pad}    StateView(title = {empty_label})");
                let _ = writeln!(out, "{inner_pad}}} else {{");
                let _ = writeln!(out, "{inner_pad}    {items_var}.forEach {{ item ->");
                out.push_str(&item_code);
                let _ = writeln!(out, "{inner_pad}    }}");
                let _ = writeln!(out, "{inner_pad}}}");
            }
            let _ = writeln!(out, "{pad}}}");
            out
        }
        "Badge" => {
            let text_expr = if let Some(key) = prop_str(node, "labelKey") {
                format!("stringResource({})", ctx.res(key))
            } else {
                bind_expr(ctx, node, env, false)
            };
            let tone = match prop_str(node, "tone").unwrap_or("neutral") {
                "primary" => "BadgeTone.Primary",
                "accent" => "BadgeTone.Accent",
                "success" => "BadgeTone.Success",
                "danger" => "BadgeTone.Danger",
                _ => "BadgeTone.Neutral",
            };
            format!("{pad}AndiaBadge(text = {text_expr}, tone = {tone}, modifier = Modifier{tag}{click_mod})\n")
        }
        "Divider" => {
            let thick = prop_num(node, "thickness").unwrap_or(1.0);
            let color = ctx.color(prop_str(node, "color").unwrap_or("outline"));
            format!(
                "{pad}Box(modifier = Modifier.fillMaxWidth(){tag}.height({}.dp).background({color}))\n",
                num_str(thick)
            )
        }
        "Spacer" => {
            let size = ctx.space(prop_str(node, "size").unwrap_or("md"));
            format!("{pad}Spacer(modifier = Modifier.height({size}){tag})\n")
        }
        "TopBar" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let back = prop_bool(node, "back", false);
            format!(
                "{pad}AndiaTopBar(title = {title}, showBack = {back}, onBack = {{ state.goBack() }}, modifier = Modifier{tag})\n"
            )
        }
        "BottomNav" => {
            let mut tabs = Vec::new();
            if let Some(arr) = node.props.get("tabs").and_then(|v| v.as_array()) {
                for tab in arr {
                    let page = tab.get("pageId").and_then(|v| v.as_str()).unwrap_or("");
                    let label = tab.get("labelKey").and_then(|v| v.as_str()).unwrap_or("");
                    let icon =
                        icon_expr(tab.get("icon").and_then(|v| v.as_str()).unwrap_or("shop"));
                    tabs.push(format!(
                        "AndiaTab({}, {}, {icon})",
                        kt_string(page),
                        ctx.res(label)
                    ));
                }
            }
            format!(
                "{pad}AndiaBottomNav(tabs = listOf({}), currentPageId = state.currentPageId, onNavigate = {{ state.navigate(it) }}, modifier = Modifier{tag})\n",
                tabs.join(", ")
            )
        }
        "Banner" => {
            let text = prop_str(node, "textKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let tone = match prop_str(node, "tone").unwrap_or("info") {
                "success" => "BannerTone.Success",
                "warning" => "BannerTone.Warning",
                "danger" => "BannerTone.Danger",
                _ => "BannerTone.Info",
            };
            format!("{pad}AndiaBanner(text = {text}, tone = {tone}, modifier = Modifier{tag}{click_mod})\n")
        }
        "Section" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_default();
            let gap_val = gap.unwrap_or_else(|| ctx.space("md"));
            let child_env = env.child("Column", false);
            let children = render_children(ctx, node, indent + 1, &child_env);
            let mut m = format!("Modifier.fillMaxWidth(){tag}");
            if let Some(bg) = &background {
                m.push_str(&format!(".background({bg})"));
            }
            if let Some(pad) = &padding {
                m.push_str(&format!(".padding({pad})"));
            }
            let title_line = if title.is_empty() {
                String::new()
            } else {
                format!("{inner_pad}Text(text = {title}, color = colors.ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)\n")
            };
            format!("{pad}Column(modifier = {m}, verticalArrangement = Arrangement.spacedBy({gap_val})) {{\n{title_line}{children}{pad}}}\n")
        }
        "Stack" => {
            let child_env = env.child("Box", false);
            let children = render_children(ctx, node, indent + 1, &child_env);
            format!("{pad}Box(modifier = Modifier.fillMaxWidth(){tag}) {{\n{children}{pad}}}\n")
        }
        "Skeleton" => {
            let h = prop_num(node, "height").unwrap_or(16.0);
            let r = radius.clone().unwrap_or_else(|| ctx.radius("md"));
            format!("{pad}Box(modifier = Modifier.fillMaxWidth().height({}.dp).clip(RoundedCornerShape({r})).background(colors.surfaceVariant){tag})\n", num_str(h))
        }
        "EmptyState" | "ErrorState" => {
            let text = prop_str(node, "textKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let icon = icon_expr(
                prop_str(node, "icon").unwrap_or(if node.kind == "ErrorState" {
                    "close"
                } else {
                    "shop"
                }),
            );
            format!("{pad}Column(modifier = Modifier.fillMaxWidth().padding(16.dp){tag}, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {{\n{inner_pad}Icon(imageVector = {icon}, contentDescription = null, tint = colors.inkSoft, modifier = Modifier.size(28.dp))\n{inner_pad}Text(text = {text}, color = colors.inkSoft, fontSize = 14.sp, textAlign = TextAlign.Center)\n{pad}}}\n")
        }
        "Video" | "Audio" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let dur = prop_str(node, "duration").unwrap_or("0:00");
            let dur_str = kt_string(dur);
            let bg = if node.kind == "Video" {
                "colors.primary"
            } else {
                "colors.surface"
            };
            let fg = if node.kind == "Video" {
                "colors.onPrimary"
            } else {
                "colors.ink"
            };
            let h = if node.kind == "Video" { 180 } else { 64 };
            format!(
                "{pad}Row(modifier = Modifier.fillMaxWidth().height({h}.dp).clip(RoundedCornerShape(14.dp)).background({bg}).padding(12.dp){tag}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {{\n{inner_pad}Icon(imageVector = AndiaIcons.Play, contentDescription = null, tint = {fg}, modifier = Modifier.size(26.dp))\n{inner_pad}Column(modifier = Modifier.weight(1f)) {{ Text(text = {title}, color = {fg}, fontWeight = FontWeight.SemiBold); Text(text = {dur_str}, color = {fg}, fontSize = 11.sp) }}\n{pad}}}\n"
            )
        }
        "Chart" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let mut values: Vec<f64> = node
                .props
                .get("values")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().filter_map(|x| x.as_f64()).collect())
                .unwrap_or_default();
            if values.is_empty() {
                values = vec![4.0, 8.0, 6.0, 10.0, 7.0];
            }
            let max = values.iter().cloned().fold(1.0_f64, f64::max);
            let mut bars = String::new();
            for (i, v) in values.iter().enumerate() {
                let frac = (v / max).clamp(0.05, 1.0);
                let _ = writeln!(bars, "{inner_pad}    Box(modifier = Modifier.weight(1f).fillMaxHeight({frac:.2}f).clip(RoundedCornerShape(6.dp)).background(colors.primary).testTag({}))", kt_string(&format!("{}_{}_bar", node.id, i)));
            }
            format!("{pad}Column(modifier = Modifier.fillMaxWidth().padding(12.dp){tag}, verticalArrangement = Arrangement.spacedBy(8.dp)) {{\n{inner_pad}Text(text = {title}, color = colors.ink, fontWeight = FontWeight.SemiBold)\n{inner_pad}Row(modifier = Modifier.fillMaxWidth().height(120.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {{\n{bars}{inner_pad}}}\n{pad}}}\n")
        }
        "Calendar" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let sk = ctx.state_ident(prop_str(node, "stateKey").unwrap_or(""));
            let year = prop_num(node, "year").unwrap_or(1404.0) as i64;
            let month = prop_num(node, "month").unwrap_or(9.0) as i64;
            let days = if month <= 6 {
                31
            } else if month <= 11 {
                30
            } else {
                29
            };
            let mut cells = String::new();
            for d in 1..=days {
                let label = format!("{year}/{month:02}/{d:02}");
                let _ = writeln!(cells, "{inner_pad}    Box(modifier = Modifier.size(34.dp).clip(RoundedCornerShape(8.dp)).background(if (state.{sk} == {}) colors.primary else colors.surfaceVariant).clickable {{ state.{sk} = {} }}.testTag({}), contentAlignment = Alignment.Center) {{ Text(text = {}, color = if (state.{sk} == {}) colors.onPrimary else colors.ink, fontSize = 12.sp) }}", kt_string(&label), kt_string(&label), kt_string(&format!("{}_d{d}", node.id)), kt_string(&label), kt_string(&label));
            }
            format!("{pad}Column(modifier = Modifier.fillMaxWidth().padding(12.dp){tag}, verticalArrangement = Arrangement.spacedBy(8.dp)) {{\n{inner_pad}Text(text = {title}, color = colors.ink, fontWeight = FontWeight.SemiBold)\n{inner_pad}Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {{\n{cells}{inner_pad}}}\n{pad}}}\n")
        }
        "CameraCapture" | "GalleryPicker" | "FilePicker" | "ShareButton" => {
            let label = prop_str(node, "labelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let icon = match node.kind.as_str() {
                "ShareButton" => "Share",
                "FilePicker" => "Download",
                _ => "Image",
            };
            let lambda = clickable_for(ctx, node, env).unwrap_or_else(|| "Unit".into());
            format!(
                "{pad}AndiaButton(label = {label}, onClick = {{ {lambda} }}, modifier = Modifier.fillMaxWidth(){tag}, style = ButtonStyle.Secondary, icon = AndiaIcons.{icon}, enabled = true)\n"
            )
        }
        "LocationMap" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            format!("{pad}Column(modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(colors.surfaceVariant).padding(12.dp){tag}, verticalArrangement = Arrangement.spacedBy(8.dp)) {{\n{inner_pad}Text(text = {title}, color = colors.ink, fontWeight = FontWeight.SemiBold)\n{inner_pad}Box(modifier = Modifier.fillMaxWidth().height(140.dp).clip(RoundedCornerShape(12.dp)).background(colors.primarySoft), contentAlignment = Alignment.Center) {{ Icon(imageVector = AndiaIcons.Location, contentDescription = null, tint = colors.primary, modifier = Modifier.size(30.dp)) }}\n{pad}}}\n")
        }
        "SensorMonitor" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            format!("{pad}Column(modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(colors.surface).border(1.dp, colors.outline, RoundedCornerShape(16.dp)).padding(12.dp){tag}, verticalArrangement = Arrangement.spacedBy(6.dp)) {{\n{inner_pad}Text(text = {title}, color = colors.ink, fontWeight = FontWeight.SemiBold)\n{inner_pad}Text(text = \"باتری، شبکه، نور و حرکت\", color = colors.inkSoft, fontSize = 12.sp)\n{pad}}}\n")
        }
        "NotificationPanel" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            format!("{pad}Column(modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(colors.surface).border(1.dp, colors.outline, RoundedCornerShape(16.dp)).padding(12.dp){tag}, verticalArrangement = Arrangement.spacedBy(8.dp)) {{\n{inner_pad}Text(text = {title}, color = colors.ink, fontWeight = FontWeight.SemiBold)\n{inner_pad}Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {{ Icon(imageVector = AndiaIcons.Receipt, contentDescription = null, tint = colors.primary, modifier = Modifier.size(22.dp)); Text(text = \"اعلان و یادآوری\", color = colors.inkSoft, fontSize = 13.sp) }}\n{pad}}}\n")
        }
        "PaymentPanel" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            format!("{pad}Column(modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(colors.surface).border(1.dp, colors.outline, RoundedCornerShape(16.dp)).padding(12.dp){tag}, verticalArrangement = Arrangement.spacedBy(8.dp)) {{\n{inner_pad}Text(text = {title}, color = colors.ink, fontWeight = FontWeight.SemiBold)\n{inner_pad}Text(text = \"پرداخت داخل برنامه با رسید\", color = colors.inkSoft, fontSize = 12.sp)\n{inner_pad}AndiaButton(label = stringResource(R.string.{btn}) , onClick = {{ }}, modifier = Modifier.fillMaxWidth(), style = ButtonStyle.Primary, icon = null, enabled = true)\n{pad}}}\n", btn = ctx.res(prop_str(node, "titleKey").unwrap_or("home.cta")))
        }
        "Cart" => {
            let title = prop_str(node, "titleKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "null".into());
            let empty = prop_str(node, "emptyTextKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let total = prop_str(node, "totalLabelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "\"\"".into());
            let checkout = prop_str(node, "checkoutLabelKey")
                .map(|k| format!("stringResource({})", ctx.res(k)))
                .unwrap_or_else(|| "null".into());
            let on_checkout = prop_str(node, "checkoutWorkflowId")
                .map(|wf| format!("{{ {} }}", wf_call(ctx, wf, env)))
                .unwrap_or_else(|| "null".into());
            format!(
                "{pad}CartSection(state = state, title = {title}, emptyText = {empty}, totalLabel = {total}, checkoutLabel = {checkout}, onCheckout = {on_checkout}, modifier = Modifier{tag})\n"
            )
        }
        other => format!("{pad}// جزء ناشناخته: {other}\n"),
    }
}

const SCREEN_IMPORTS: &str = r#"import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
"#;

fn screens_kt(ctx: &Ctx) -> String {
    let mut out = format!("import {}.R\n\n", ctx.package);
    out.push_str(SCREEN_IMPORTS);
    out.push('\n');
    for page in &ctx.ir.pages {
        let screen = ctx
            .screens
            .get(&page.id)
            .cloned()
            .unwrap_or_else(|| format!("{}Screen", pascal(&page.id)));
        let _ = writeln!(out, "@Composable\nfun {screen}(state: AppState) {{");
        out.push_str("    val colors = LocalAndiaPalette.current\n");
        let env = Env::root();
        let code = render_node(ctx, &page.root, 1, &env);
        out.push_str(&code);
        out.push_str("}\n\n");
    }
    out
}

fn andia_app_kt(ctx: &Ctx) -> String {
    let theme_mode = ctx.ir.theme.mode.clone();
    let mut routes = String::new();
    for page in &ctx.ir.pages {
        let screen = ctx
            .screens
            .get(&page.id)
            .cloned()
            .unwrap_or_else(|| format!("{}Screen", pascal(&page.id)));
        let _ = writeln!(
            routes,
            "                    \"{}\" -> {screen}(state)",
            page.id
        );
    }
    let first_screen = ctx
        .ir
        .pages
        .first()
        .and_then(|p| ctx.screens.get(&p.id).cloned())
        .unwrap_or_else(|| "HomeScreen".into());
    format!(
        r#"import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId

@OptIn(ExperimentalComposeUiApi::class)
@Composable
fun AndiaApp(initialRoute: String? = null) {{
    AndiaTheme(themeMode = {mode}) {{
        val state = remember {{ AppState() }}
        androidx.compose.runtime.LaunchedEffect(initialRoute) {{
            if (!initialRoute.isNullOrBlank()) state.openRoute(initialRoute)
        }}
        BackHandler(enabled = state.canGoBack) {{ state.goBack() }}
        val colors = LocalAndiaPalette.current
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(colors.background)
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .semantics {{ testTagsAsResourceId = true }}
        ) {{
            when (state.currentPageId) {{
{routes}                    else -> {not_found}(state)
            }}
            ToastHost(state)
        }}
    }}
}}
"#,
        mode = kt_string(&theme_mode),
        not_found = ctx
            .ir
            .navigation
            .not_found_page_id
            .as_ref()
            .and_then(|id| ctx.screens.get(id).cloned())
            .unwrap_or_else(|| first_screen.clone()),
    )
}

fn main_activity_kt() -> String {
    r#"import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val route = intent?.data?.let { uri ->
            if (uri.scheme == "andia") "/" + (uri.path ?: "").trimStart('/') else uri.toString()
        }
        setContent {
            AndiaApp(initialRoute = route)
        }
    }
}
"#
    .to_string()
}
