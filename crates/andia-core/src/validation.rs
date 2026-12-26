use crate::ir::*;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationIssue {
    pub code: String,
    pub message: String,
    pub path: String,
    #[serde(default)]
    pub node_id: Option<String>,
    #[serde(default)]
    pub page_id: Option<String>,
}

impl ValidationIssue {
    pub fn new(code: &str, message: impl Into<String>, path: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
            path: path.into(),
            node_id: None,
            page_id: None,
        }
    }

    pub fn node(mut self, node_id: &str) -> Self {
        self.node_id = Some(node_id.to_string());
        self
    }

    pub fn page(mut self, page_id: &str) -> Self {
        self.page_id = Some(page_id.to_string());
        self
    }
}

/// اعتبارسنجی کامل IR. نقض هر شرط یک Issue ساخت‌یافته با کد و مسیر می‌دهد.
pub fn validate(ir: &ProjectIr) -> Result<(), Vec<ValidationIssue>> {
    let mut issues = Vec::new();
    let mut ctx = Ctx::new(ir);
    ctx.validate_all(&mut issues);
    if issues.is_empty() {
        Ok(())
    } else {
        Err(issues)
    }
}

struct Ctx<'a> {
    ir: &'a ProjectIr,
    default_locale: &'a str,
    nodes: BTreeMap<&'a str, &'a Node>,
    workflow_ids: BTreeSet<&'a str>,
    page_ids: BTreeSet<&'a str>,
    table_ids: BTreeSet<&'a str>,
    asset_ids: BTreeSet<&'a str>,
    state_vars: BTreeMap<&'a str, &'a StateVar>,
    used_keys: BTreeSet<String>,
    duplicate_node_ids: Vec<(String, String)>,
}

impl<'a> Ctx<'a> {
    fn new(ir: &'a ProjectIr) -> Self {
        let mut nodes = BTreeMap::new();
        let mut duplicate_node_ids = Vec::new();
        fn walk<'a>(
            node: &'a Node,
            page_id: &'a str,
            nodes: &mut BTreeMap<&'a str, &'a Node>,
            dup: &mut Vec<(String, String)>,
        ) {
            if nodes.contains_key(node.id.as_str()) {
                dup.push((node.id.clone(), page_id.to_string()));
            } else {
                nodes.insert(node.id.as_str(), node);
            }
            for child in &node.children {
                walk(child, page_id, nodes, dup);
            }
        }
        for page in &ir.pages {
            walk(&page.root, &page.id, &mut nodes, &mut duplicate_node_ids);
        }
        let mut state_vars = BTreeMap::new();
        for st in &ir.logic.app_state {
            state_vars.insert(st.name.as_str(), st);
        }
        for page in &ir.pages {
            for st in &page.state {
                state_vars.entry(st.name.as_str()).or_insert(st);
            }
        }
        Self {
            ir,
            default_locale: ir.i18n.default_locale.as_str(),
            nodes,
            workflow_ids: ir.logic.workflows.iter().map(|w| w.id.as_str()).collect(),
            page_ids: ir.pages.iter().map(|p| p.id.as_str()).collect(),
            table_ids: ir.data.tables.iter().map(|t| t.id.as_str()).collect(),
            asset_ids: ir.assets.iter().map(|a| a.id.as_str()).collect(),
            state_vars,
            used_keys: BTreeSet::new(),
            duplicate_node_ids,
        }
    }

    fn turn(&mut self, key: &str, path: &str, issues: &mut Vec<ValidationIssue>) {
        if !key.is_empty() {
            self.used_keys.insert(key.to_string());
            if !self
                .ir
                .i18n
                .strings
                .get(self.default_locale)
                .is_some_and(|m| m.contains_key(key))
            {
                issues.push(ValidationIssue::new(
                    "i18n.missingKey",
                    format!("متن «{key}» در زبان پیش‌فرض پیدا نشد"),
                    path,
                ));
            }
        }
    }

    fn validate_all(&mut self, issues: &mut Vec<ValidationIssue>) {
        self.validate_header(issues);
        self.validate_theme(issues);
        self.validate_app(issues);
        self.validate_pages(issues);
        self.validate_navigation(issues);
        self.validate_data(issues);
        self.validate_logic(issues);
        self.validate_api(issues);
        self.validate_auth(issues);
        self.validate_native(issues);
        self.validate_custom(issues);
        self.validate_plugins(issues);
        self.validate_i18n(issues);
        self.validate_assets(issues);
        self.validate_output(issues);
        if let Ok(value) = serde_json::to_value(self.ir) {
            scan_value_for_secrets(&value, "", issues);
        }
    }

    fn validate_header(&mut self, issues: &mut Vec<ValidationIssue>) {
        if self.ir.schema_version != CURRENT_SCHEMA_VERSION {
            issues.push(ValidationIssue::new(
                "schema.unsupported",
                format!(
                    "نسخه‌ی اسکیمای IR ({}) پشتیبانی نمی‌شود؛ نسخه‌ی مجاز {} است",
                    self.ir.schema_version, CURRENT_SCHEMA_VERSION
                ),
                "schemaVersion",
            ));
        }
        if self.ir.pages.is_empty() {
            issues.push(ValidationIssue::new(
                "app.noPages",
                "برنامه دست‌کم به یک صفحه نیاز دارد",
                "pages",
            ));
        }
    }

    fn validate_theme(&mut self, issues: &mut Vec<ValidationIssue>) {
        let t = &self.ir.theme;
        if !matches!(t.mode.as_str(), "light" | "dark" | "system") {
            issues.push(ValidationIssue::new(
                "theme.mode",
                "حالت تم باید light، dark یا system باشد",
                "theme.mode",
            ));
        }
        if t.font_family.trim().is_empty() {
            issues.push(ValidationIssue::new(
                "theme.fontFamily",
                "نام فونت تم خالی است",
                "theme.fontFamily",
            ));
        }
        for (label, colors) in [("light", &t.colors.light), ("dark", &t.colors.dark)] {
            for token in COLOR_TOKENS {
                match colors.get(*token) {
                    None => issues.push(ValidationIssue::new(
                        "theme.colorMissing",
                        format!("توکن رنگ «{token}» در تم {label} نیست"),
                        format!("theme.colors.{label}.{token}"),
                    )),
                    Some(hex) if parse_hex(hex).is_none() => issues.push(ValidationIssue::new(
                        "theme.colorInvalid",
                        format!("رنگ توکن «{token}» در تم {label} کد هگز شش‌رقمی نیست"),
                        format!("theme.colors.{label}.{token}"),
                    )),
                    _ => {}
                }
            }
            let pairs: [(&str, &str, &str); 7] = [
                ("ink", "background", "متن اصلی روی زمینه"),
                ("ink", "surface", "متن اصلی روی سطح"),
                ("inkSoft", "surface", "متن فرعی روی سطح"),
                ("inkSoft", "background", "متن فرعی روی زمینه"),
                ("onPrimary", "primary", "متن روی رنگ اصلی"),
                ("primary", "surface", "رنگ اصلی روی سطح"),
                ("accentInk", "accentSoft", "متن روی نشان گرم"),
            ];
            for (fg, bg, label_pair) in pairs {
                if let (Some(f), Some(b)) = (colors.get(fg), colors.get(bg)) {
                    if let Some(ratio) = contrast_ratio_hex(f, b) {
                        if ratio < 4.5 {
                            issues.push(ValidationIssue::new(
                                "theme.contrast",
                                format!(
                                    "کنتراست {label_pair} در تم {label} کم است ({ratio:.2} به ۱)؛ دست‌کم ۴.۵ لازم است"
                                ),
                                format!("theme.colors.{label}.{fg}"),
                            ));
                        }
                    }
                }
            }
        }
        for (label, map, required, positive) in [
            ("spacing", &t.spacing, SPACING_TOKENS, false),
            ("radius", &t.radius, RADIUS_TOKENS, false),
            ("fontSizes", &t.font_sizes, FONT_SIZE_TOKENS, true),
            ("weights", &t.weights, FONT_WEIGHT_TOKENS, true),
        ] {
            for token in required {
                match map.get(*token) {
                    None => issues.push(ValidationIssue::new(
                        "theme.tokenMissing",
                        format!("توکن «{label}.{token}» در تم نیست"),
                        format!("theme.{label}.{token}"),
                    )),
                    Some(v) if positive && *v == 0 => issues.push(ValidationIssue::new(
                        "theme.tokenZero",
                        format!("مقدار توکن «{label}.{token}» باید بزرگ‌تر از صفر باشد"),
                        format!("theme.{label}.{token}"),
                    )),
                    _ => {}
                }
            }
        }
        for key in ["none", "sm", "md"] {
            if !t.elevation.contains_key(key) {
                issues.push(ValidationIssue::new(
                    "theme.tokenMissing",
                    format!("توکن «elevation.{key}» در تم نیست"),
                    format!("theme.elevation.{key}"),
                ));
            }
        }
    }

    fn validate_app(&mut self, issues: &mut Vec<ValidationIssue>) {
        let a = &self.ir.app;
        if a.name_fa.trim().is_empty() {
            issues.push(ValidationIssue::new(
                "app.nameFa",
                "نام فارسی برنامه خالی است",
                "app.nameFa",
            ));
        }
        if a.name_en.trim().is_empty() {
            issues.push(ValidationIssue::new(
                "app.nameEn",
                "نام لاتین برنامه خالی است",
                "app.nameEn",
            ));
        }
        if !is_valid_package_id(&a.package_id) {
            issues.push(ValidationIssue::new(
                "app.packageId",
                "شناسه‌ی بسته‌ی اندروید باید دست‌کم دو بخش نقطه‌دار و با حرف شروع شود (مثل ir.andia.shop)",
                "app.packageId",
            ));
        }
        if a.version_name.trim().is_empty() || a.version_name.contains(' ') {
            issues.push(ValidationIssue::new(
                "app.versionName",
                "نسخه‌ی برنامه باید بدون فاصله و غیرخالی باشد",
                "app.versionName",
            ));
        }
        if a.version_code == 0 {
            issues.push(ValidationIssue::new(
                "app.versionCode",
                "شماره‌ی ساخت باید دست‌کم ۱ باشد",
                "app.versionCode",
            ));
        }
        if !self.page_ids.contains(a.start_page_id.as_str()) {
            issues.push(ValidationIssue::new(
                "app.startPageBroken",
                "صفحه‌ی شروع به صفحه‌ی موجود اشاره نمی‌کند",
                "app.startPageId",
            ));
        }
        if a.min_sdk < 21 {
            issues.push(ValidationIssue::new(
                "app.minSdk",
                "کمینه‌ی SDK نمی‌تواند کمتر از ۲۱ باشد",
                "app.minSdk",
            ));
        }
        if a.target_sdk < a.min_sdk {
            issues.push(ValidationIssue::new(
                "app.targetSdk",
                "SDK هدف نمی‌تواند کمتر از کمینه باشد",
                "app.targetSdk",
            ));
        }
        if let Some(icon) = &a.icon {
            if !self.asset_ids.contains(icon.as_str()) {
                issues.push(ValidationIssue::new(
                    "app.iconBroken",
                    "آیکون برنامه به دارایی موجود اشاره نمی‌کند",
                    "app.icon",
                ));
            }
        }
    }

    fn validate_pages(&mut self, issues: &mut Vec<ValidationIssue>) {
        let mut page_ids = BTreeSet::new();
        let mut routes = BTreeSet::new();
        for (idx, page) in self.ir.pages.iter().enumerate() {
            let path = format!("pages[{idx}]");
            if page.id.trim().is_empty() || !page_ids.insert(page.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "page.duplicateId",
                    format!("شناسه‌ی صفحه «{}» تکراری یا خالی است", page.id),
                    format!("{path}.id"),
                ));
            }
            if !page.route.starts_with('/') || !routes.insert(page.route.as_str()) {
                issues.push(ValidationIssue::new(
                    "page.route",
                    format!("مسیر صفحه «{}» باید یکتا و با / شروع شود", page.id),
                    format!("{path}.route"),
                ));
            }
            if page.title.trim().is_empty() {
                issues.push(ValidationIssue::new(
                    "page.title",
                    "عنوان صفحه برای ویرایشگر خالی است",
                    format!("{path}.title"),
                ));
            }
            if let Some(key) = &page.title_key {
                self.turn(key, &format!("{path}.titleKey"), issues);
            }
            let mut state_ids = BTreeSet::new();
            let mut state_names = BTreeSet::new();
            for (si, st) in page.state.iter().enumerate() {
                if !state_ids.insert(st.id.as_str()) || !state_names.insert(st.name.as_str()) {
                    issues.push(ValidationIssue::new(
                        "state.duplicate",
                        format!("استیت صفحه‌ی «{}» شناسه یا نام تکراری دارد", page.id),
                        format!("{path}.state[{si}]"),
                    ));
                }
                self.validate_state_var(st, &format!("{path}.state[{si}]"), issues);
            }
            // root must be a container-ish node; leaf roots still validate but flag if invalid.
            self.validate_node(&page.root, page, &path, false, None, issues);
        }
        for (dup, page_id) in &self.duplicate_node_ids {
            issues.push(
                ValidationIssue::new(
                    "node.duplicateId",
                    format!("شناسه‌ی جزء «{dup}» تکراری است؛ شناسه‌ها باید یکتا و پایدار باشند"),
                    format!("pages.{page_id}.nodes.{dup}"),
                )
                .node(dup),
            );
        }
    }

    fn validate_state_var(&mut self, st: &StateVar, path: &str, issues: &mut Vec<ValidationIssue>) {
        if st.id.trim().is_empty() || st.name.trim().is_empty() {
            issues.push(ValidationIssue::new(
                "state.empty",
                "شناسه و نام استیت نباید خالی باشد",
                path,
            ));
        }
        if !STATE_KINDS.contains(&st.kind.as_str()) {
            issues.push(ValidationIssue::new(
                "state.kind",
                format!("نوع استیت «{}» پشتیبانی نمی‌شود", st.kind),
                path,
            ));
            return;
        }
        let ok = match st.kind.as_str() {
            "string" => st.initial.is_string(),
            "number" => st.initial.is_number(),
            "bool" => st.initial.is_boolean(),
            "list" => st.initial.is_array(),
            "object" => st.initial.is_object(),
            _ => false,
        };
        if !ok {
            issues.push(ValidationIssue::new(
                "state.initialType",
                format!(
                    "مقدار اولیه‌ی استیت «{}» با نوع {} نمی‌خواند",
                    st.name, st.kind
                ),
                path,
            ));
        }
    }

    fn validate_node(
        &mut self,
        node: &Node,
        page: &Page,
        parent_path: &str,
        in_list_template: bool,
        list_columns: Option<&BTreeSet<&str>>,
        issues: &mut Vec<ValidationIssue>,
    ) {
        let path = format!("{parent_path}.nodes.{}", node.id);
        let mk = |code: &str, msg: String| {
            ValidationIssue::new(code, msg, &path)
                .node(&node.id)
                .page(&page.id)
        };
        if node.id.trim().is_empty() {
            issues.push(mk("node.emptyId", "شناسه‌ی جزء خالی است".into()));
        }
        if !NODE_KINDS.contains(&node.kind.as_str()) {
            issues.push(mk(
                "node.unknownKind",
                format!("نوع جزء «{}» پشتیبانی نمی‌شود", node.kind),
            ));
            return;
        }

        // visibleWhen
        if let Some(cond) = node.props.get("visibleWhen") {
            match cond {
                Value::Object(map) => {
                    let state = map.get("state").and_then(Value::as_str);
                    let equals = map.get("equals");
                    match (state, equals) {
                        (Some(s), Some(v)) => match self.state_vars.get(s) {
                            None => issues.push(mk(
                                "visibleWhen.stateBroken",
                                format!("شرط نمایش به استیت «{s}» اشاره می‌کند که وجود ندارد"),
                            )),
                            Some(st) if !value_matches_state_kind(v, &st.kind) => issues.push(mk(
                                "visibleWhen.type",
                                "مقدار مقایسه با نوع استیت در visibleWhen نمی‌خواند".into(),
                            )),
                            _ => {}
                        },
                        _ => issues.push(mk(
                            "visibleWhen.invalid",
                            "visibleWhen باید شیء با state و equals باشد".into(),
                        )),
                    }
                }
                _ => issues.push(mk(
                    "visibleWhen.invalid",
                    "visibleWhen باید شیء با state و equals باشد".into(),
                )),
            }
        }

        // رنگ‌ها باید توکن باشند، نه کد هگز پراکنده.
        for key in ["color", "background", "borderColor"] {
            if let Some(v) = node.props.get(key) {
                match v.as_str() {
                    Some(s) => {
                        if s.starts_with('#') {
                            issues.push(mk(
                                "color.notToken",
                                format!(
                                    "رنگ دستی «{s}» در «{key}» مجاز نیست؛ از توکن تم استفاده کن"
                                ),
                            ));
                        } else if s != "transparent" && !COLOR_TOKENS.contains(&s) {
                            issues.push(mk(
                                "color.unknownToken",
                                format!("توکن رنگ «{s}» در «{key}» شناخته‌شده نیست"),
                            ));
                        }
                    }
                    None => issues.push(mk(
                        "prop.type",
                        format!("مقدار «{key}» باید نام توکن رنگی باشد"),
                    )),
                }
            }
        }
        for key in ["padding", "gap", "size", "space"] {
            self.check_token_prop(node, key, SPACING_TOKENS, &mk, issues);
        }
        self.check_token_prop(node, "radius", RADIUS_TOKENS, &mk, issues);

        match node.kind.as_str() {
            "Column" | "Row" | "Box" | "Card" | "Form" | "Section" | "Stack" => {
                if let Some(v) = node.props.get("gap") {
                    let _ = v;
                }
                if let Some(align) = node.props.get("align") {
                    if !matches!(align.as_str(), Some("start" | "center" | "end" | "stretch")) {
                        issues.push(mk(
                            "prop.enum",
                            "تراز باید start، center، end یا stretch باشد".into(),
                        ));
                    }
                }
                if let Some(justify) = node.props.get("justify") {
                    if !matches!(
                        justify.as_str(),
                        Some("start" | "center" | "end" | "between")
                    ) {
                        issues.push(mk(
                            "prop.enum",
                            "چیدمان باید start، center، end یا between باشد".into(),
                        ));
                    }
                }
                if let Some(scroll) = node.props.get("scroll") {
                    if !scroll.is_boolean() {
                        issues.push(mk("prop.type", "scroll باید بولی باشد".into()));
                    }
                }
                if let Some(title_key) = node.prop_str("titleKey") {
                    self.turn(title_key, &path, issues);
                }
                if node.kind == "Card" {
                    if let Some(bind) = node.prop_str("bindTitle") {
                        if !in_list_template || !list_columns.is_some_and(|c| c.contains(bind)) {
                            issues.push(mk(
                                "card.bindBroken",
                                format!("عنوان پویای کارت «{bind}» به ستون معتبر اشاره نمی‌کند"),
                            ));
                        }
                    }
                }
                if node.kind == "Form" {
                    if node.children.is_empty() {
                        issues.push(mk("form.empty", "فرم باید دست‌کم یک فیلد داشته باشد".into()));
                    }
                    let submit = node.prop_str("submitWorkflowId");
                    match submit {
                        Some(wid) if self.workflow_ids.contains(wid) => {
                            if !self
                                .ir
                                .logic
                                .workflows
                                .iter()
                                .any(|w| w.id == wid && w.trigger == "submit")
                            {
                                issues.push(mk(
                                    "form.submitTrigger",
                                    "ورک‌فلو‌ی ارسال فرم باید trigger آن submit باشد".into(),
                                ));
                            }
                        }
                        _ => issues
                            .push(mk("form.submitBroken", "ورک‌فلو‌ی ارسال فرم پیدا نشد".into())),
                    }
                    if let Some(label) = node.prop_str("submitLabelKey") {
                        self.turn(label, &path, issues);
                    } else {
                        issues.push(mk(
                            "form.submitLabel",
                            "فرم به برچسب دکمه‌ی ارسال نیاز دارد".into(),
                        ));
                    }
                }
                self.validate_children(node, page, &path, in_list_template, list_columns, issues);
            }
            "TopBar" => {
                match node.prop_str("titleKey") {
                    Some(k) => self.turn(k, &path, issues),
                    None => issues.push(mk("topbar.title", "نوار بالا به عنوان نیاز دارد".into())),
                }
                if let Some(back) = node.props.get("back") {
                    if !back.is_boolean() {
                        issues.push(mk("prop.type", "back باید بولی باشد".into()));
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "BottomNav" => {
                let tabs = node.props.get("tabs").and_then(Value::as_array);
                match tabs {
                    None => issues.push(mk(
                        "bottomNav.tabs",
                        "ناوبری پایین به فهرست تب‌ها نیاز دارد".into(),
                    )),
                    Some(list) if list.is_empty() => {
                        issues.push(mk("bottomNav.tabs", "فهرست تب‌های ناوبری خالی است".into()))
                    }
                    Some(list) => {
                        let mut seen_pages = BTreeSet::new();
                        for (i, tab) in list.iter().enumerate() {
                            let page_id = tab.get("pageId").and_then(Value::as_str);
                            let label = tab.get("labelKey").and_then(Value::as_str);
                            let icon = tab.get("icon").and_then(Value::as_str);
                            match page_id {
                                Some(p) if self.page_ids.contains(p) => {
                                    if !seen_pages.insert(p) {
                                        issues.push(mk(
                                            "bottomNav.duplicatePage",
                                            format!("تب تکراری برای صفحه‌ی «{p}»"),
                                        ));
                                    }
                                }
                                _ => issues.push(mk(
                                    "bottomNav.pageBroken",
                                    format!("تب شماره {i} به صفحه‌ی موجود اشاره نمی‌کند"),
                                )),
                            }
                            match label {
                                Some(k) => self.turn(k, &path, issues),
                                None => {
                                    issues.push(mk("bottomNav.label", "برچسب تب خالی است".into()))
                                }
                            }
                            if !icon.is_some_and(|ic| ICONS.contains(&ic)) {
                                issues.push(mk("bottomNav.icon", "آیکون تب شناخته‌شده نیست".into()));
                            }
                        }
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "Text" => {
                let has_key = node.prop_str("textKey").is_some();
                let bind = node.prop_str("bind");
                match (has_key, bind) {
                    (true, Some(_)) => issues.push(mk(
                        "text.ambiguous",
                        "متن نمی‌تواند هم‌زمان textKey و bind داشته باشد".into(),
                    )),
                    (false, None) => issues.push(mk(
                        "text.missing",
                        "متن به textKey یا bind نیاز دارد".into(),
                    )),
                    (true, None) => {
                        let key = node.prop_str("textKey").unwrap_or_default();
                        self.turn(key, &path, issues);
                    }
                    (false, Some(b)) => {
                        self.check_data_binding(
                            node,
                            b,
                            in_list_template,
                            list_columns,
                            &path,
                            "text",
                            &mk,
                            issues,
                        );
                    }
                }
                if let Some(fmt) = node.prop_str("format") {
                    if !matches!(fmt, "money" | "number" | "date") {
                        issues.push(mk(
                            "text.format",
                            "قالب متن باید money، number یا date باشد".into(),
                        ));
                    }
                    if bind.is_none() {
                        issues.push(mk(
                            "text.formatWithoutBind",
                            "قالب‌بندی فقط همراه bind معنا دارد".into(),
                        ));
                    }
                }
                self.check_token_prop(node, "fontSize", FONT_SIZE_TOKENS, &mk, issues);
                if let Some(w) = node.prop_str("weight") {
                    if !FONT_WEIGHT_TOKENS.contains(&w) {
                        issues.push(mk("prop.enum", "وزن فونت شناخته‌شده نیست".into()));
                    }
                }
                if let Some(align) = node.prop_str("align") {
                    if !matches!(align, "start" | "center" | "end") {
                        issues.push(mk(
                            "prop.enum",
                            "تراز متن باید start، center یا end باشد".into(),
                        ));
                    }
                }
                if let Some(max) = node.props.get("maxLines") {
                    if !max.as_u64().is_some_and(|n| n >= 1) {
                        issues.push(mk("prop.type", "maxLines باید عدد مثبت باشد".into()));
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "Button" => {
                match node.prop_str("labelKey") {
                    Some(k) => self.turn(k, &path, issues),
                    None => issues.push(mk("button.label", "دکمه به برچسب نیاز دارد".into())),
                }
                if let Some(style) = node.prop_str("style") {
                    if !matches!(style, "primary" | "secondary" | "ghost" | "soft" | "danger") {
                        issues.push(mk("prop.enum", "سبک دکمه شناخته‌شده نیست".into()));
                    }
                }
                if let Some(icon) = node.prop_str("icon") {
                    if !ICONS.contains(&icon) {
                        issues.push(mk("prop.enum", "آیکون دکمه شناخته‌شده نیست".into()));
                    }
                }
                if let Some(enabled) = node.props.get("enabled") {
                    if !enabled.is_boolean() {
                        issues.push(mk("prop.type", "enabled باید بولی باشد".into()));
                    }
                }
                if let Some(label) = node.prop_str("a11yLabelKey") {
                    self.turn(label, &path, issues);
                }
                self.no_children(node, &mk, issues);
            }
            "TextField" => {
                match node.prop_str("labelKey") {
                    Some(k) => self.turn(k, &path, issues),
                    None => issues.push(mk("field.label", "ورودی به برچسب نیاز دارد".into())),
                }
                if let Some(k) = node.prop_str("placeholderKey") {
                    self.turn(k, &path, issues);
                }
                match node.prop_str("stateKey") {
                    Some(s) if self.state_vars.contains_key(s) => {
                        let st = self.state_vars.get(s).copied().unwrap();
                        if st.kind != "string" {
                            issues.push(mk(
                                "field.stateType",
                                "استیت ورودی متن باید از نوع string باشد".into(),
                            ));
                        }
                    }
                    _ => issues.push(mk(
                        "field.stateBroken",
                        "ورودی به استیت موجود اشاره نمی‌کند".into(),
                    )),
                }
                match node.prop_str("keyboard") {
                    Some("text" | "phone" | "number" | "email") => {}
                    _ => issues.push(mk(
                        "field.keyboard",
                        "نوع کیبورد باید text، phone، number یا email باشد".into(),
                    )),
                }
                self.no_children(node, &mk, issues);
            }
            "Select" => {
                if let Some(k) = node.prop_str("labelKey") {
                    self.turn(k, &path, issues);
                } else {
                    issues.push(mk("select.label", "انتخاب‌گر به برچسب نیاز دارد".into()));
                }
                match node.prop_str("stateKey") {
                    Some(s) if self.state_vars.contains_key(s) => {}
                    _ => issues.push(mk(
                        "select.stateBroken",
                        "انتخاب‌گر به استیت موجود اشاره نمی‌کند".into(),
                    )),
                }
                match node.props.get("options").and_then(Value::as_array) {
                    Some(opts) if !opts.is_empty() => {
                        for opt in opts {
                            let val = opt.get("value").and_then(Value::as_str);
                            let key = opt.get("labelKey").and_then(Value::as_str);
                            if val.is_none() || key.is_none() {
                                issues.push(mk(
                                    "select.option",
                                    "گزینه‌ی انتخاب‌گر به value و labelKey نیاز دارد".into(),
                                ));
                            }
                            if let Some(k) = key {
                                self.turn(k, &path, issues);
                            }
                        }
                    }
                    _ => issues.push(mk(
                        "select.options",
                        "انتخاب‌گر به گزینه‌های غیرخالی نیاز دارد".into(),
                    )),
                }
                self.no_children(node, &mk, issues);
            }
            "Image" => {
                if let Some(b) = node.prop_str("bind") {
                    self.check_data_binding(
                        node,
                        b,
                        in_list_template,
                        list_columns,
                        &path,
                        "image",
                        &mk,
                        issues,
                    );
                } else {
                    match node.prop_str("assetId") {
                        Some(a) if self.asset_ids.contains(a) => {}
                        _ => issues.push(mk(
                            "image.assetBroken",
                            "تصویر به دارایی موجود اشاره نمی‌کند".into(),
                        )),
                    }
                }
                match node.prop_str("altKey") {
                    Some(k) => self.turn(k, &path, issues),
                    None => issues.push(mk("image.alt", "تصویر به متن جایگزین نیاز دارد".into())),
                }
                if let Some(fit) = node.prop_str("fit") {
                    if !matches!(fit, "cover" | "contain") {
                        issues.push(mk("prop.enum", "fit باید cover یا contain باشد".into()));
                    }
                }
                if let Some(aspect) = node.props.get("aspect") {
                    if !aspect.as_f64().is_some_and(|n| n > 0.2 && n < 4.0) {
                        issues.push(mk(
                            "prop.type",
                            "نسبت تصویر باید عددی بین ۰.۲ و ۴ باشد".into(),
                        ));
                    }
                }
                if let Some(width) = node.props.get("width") {
                    if !width.as_f64().is_some_and(|n| (16.0..=480.0).contains(&n)) {
                        issues.push(mk(
                            "prop.type",
                            "عرض تصویر باید عددی بین ۱۶ و ۴۸۰ باشد".into(),
                        ));
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "List" | "Grid" => {
                let table_id = node.prop_str("dataSource");
                let table = table_id.and_then(|id| self.ir.table(id));
                let columns: Option<BTreeSet<&str>> =
                    table.map(|t| t.columns.iter().map(|c| c.name.as_str()).collect());
                match table_id {
                    Some(id) if self.table_ids.contains(id) => {}
                    _ => issues.push(mk(
                        "list.dataSourceBroken",
                        "منبع داده‌ی فهرست پیدا نشد".into(),
                    )),
                }
                if let Some(key) = node.prop_str("emptyTextKey") {
                    self.turn(key, &path, issues);
                }
                if node.kind == "Grid" {
                    let cols = node.props.get("columns").and_then(Value::as_u64);
                    if !cols.is_some_and(|n| (1..=4).contains(&n)) {
                        issues.push(mk(
                            "grid.columns",
                            "تعداد ستون‌های گرید باید بین ۱ تا ۴ باشد".into(),
                        ));
                    }
                }
                if let Some(limit) = node.props.get("limit") {
                    if !limit.as_u64().is_some_and(|n| n >= 1) {
                        issues.push(mk("prop.type", "limit باید عدد مثبت باشد".into()));
                    }
                }
                if node.children.len() != 1 {
                    issues.push(mk(
                        "list.template",
                        "فهرست و گرید باید دقیقاً یک قالب ردیف داشته باشند".into(),
                    ));
                }
                for child in &node.children {
                    self.validate_node(child, page, &path, true, columns.as_ref(), issues);
                }
            }
            "Badge" => {
                let has_key = node.prop_str("labelKey").is_some();
                let bind = node.prop_str("bind");
                match (has_key, bind) {
                    (true, _) => {
                        let k = node.prop_str("labelKey").unwrap_or_default();
                        self.turn(k, &path, issues);
                    }
                    (false, Some(b)) => {
                        self.check_data_binding(
                            node,
                            b,
                            in_list_template,
                            list_columns,
                            &path,
                            "badge",
                            &mk,
                            issues,
                        );
                    }
                    (false, None) => issues.push(mk("badge.label", "نشان به متن نیاز دارد".into())),
                }
                if let Some(tone) = node.prop_str("tone") {
                    if !matches!(
                        tone,
                        "neutral" | "accent" | "success" | "danger" | "primary"
                    ) {
                        issues.push(mk("prop.enum", "رنگ نشان شناخته‌شده نیست".into()));
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "Divider" => {
                if let Some(thick) = node.props.get("thickness") {
                    if !thick.as_f64().is_some_and(|n| n > 0.0 && n <= 8.0) {
                        issues.push(mk("prop.type", "ضخامت جداکننده باید بین ۰ و ۸ باشد".into()));
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "Spacer" => {
                self.no_children(node, &mk, issues);
            }
            "Banner" => {
                match node.prop_str("textKey") {
                    Some(k) => self.turn(k, &path, issues),
                    None => issues.push(mk("banner.text", "اعلان به متن نیاز دارد".into())),
                }
                if let Some(tone) = node.prop_str("tone") {
                    if !matches!(tone, "info" | "success" | "warning" | "danger") {
                        issues.push(mk("prop.enum", "نوع اعلان شناخته‌شده نیست".into()));
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "NumberField" | "DateField" | "Toggle" | "Slider" | "RadioGroup" | "FileField" => {
                if let Some(k) = node.prop_str("labelKey") {
                    self.turn(k, &path, issues);
                } else {
                    issues.push(mk(
                        "input.label",
                        format!("ورودی {} به برچسب نیاز دارد", node.kind),
                    ));
                }
                if let Some(sk) = node.prop_str("stateKey") {
                    match self.state_vars.get(sk) {
                        None => issues.push(mk(
                            "binding.stateBroken",
                            format!("استیت «{sk}» برای ورودی وجود ندارد"),
                        )),
                        Some(st) => {
                            let ok = match node.kind.as_str() {
                                "Toggle" => st.kind == "bool",
                                "NumberField" | "Slider" => st.kind == "number",
                                _ => st.kind == "string",
                            };
                            if !ok {
                                issues.push(mk(
                                    "binding.stateType",
                                    "نوع استیت با نوع ورودی نمی‌خواند".into(),
                                ));
                            }
                        }
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "Video" | "Audio" => {
                if let Some(k) = node.prop_str("titleKey") {
                    self.turn(k, &path, issues);
                }
                if let Some(aid) = node.prop_str("assetId") {
                    if !self.ir.assets.iter().any(|a| a.id == aid) {
                        issues.push(mk(
                            "media.assetBroken",
                            "فایل رسانه‌ای در دارایی‌ها نیست".into(),
                        ));
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "Chart" => {
                if let Some(k) = node.prop_str("titleKey") {
                    self.turn(k, &path, issues);
                }
                if let Some(v) = node.props.get("values") {
                    let ok = v
                        .as_array()
                        .is_some_and(|arr| arr.iter().all(|x| x.is_number()));
                    if !ok {
                        issues.push(mk(
                            "chart.values",
                            "مقادیر نمودار باید فهرست عدد باشد".into(),
                        ));
                    }
                }
                if let Some(kind) = node.prop_str("chartType") {
                    if !matches!(kind, "bar" | "line") {
                        issues.push(mk("chart.kind", "نوع نمودار باید bar یا line باشد".into()));
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "Calendar" => {
                if let Some(k) = node.prop_str("titleKey") {
                    self.turn(k, &path, issues);
                }
                if let Some(cal) = node.prop_str("calendar") {
                    if !matches!(cal, "jalali" | "gregorian") {
                        issues.push(mk("calendar.kind", "تقویم باید شمسی یا میلادی باشد".into()));
                    }
                }
                if let Some(sk) = node.prop_str("stateKey") {
                    if !self.state_vars.contains_key(sk) {
                        issues.push(mk(
                            "binding.stateBroken",
                            "استیت تاریخ تقویم وجود ندارد".into(),
                        ));
                    }
                }
                self.no_children(node, &mk, issues);
            }
            "CameraCapture" | "GalleryPicker" | "FilePicker" | "ShareButton" => {
                if let Some(k) = node.prop_str("labelKey") {
                    self.turn(k, &path, issues);
                }
                let need = match node.kind.as_str() {
                    "CameraCapture" => "camera",
                    "GalleryPicker" => "gallery",
                    "FilePicker" => "file",
                    _ => "share",
                };
                if !self
                    .ir
                    .native
                    .capabilities
                    .iter()
                    .any(|c| c.enabled && c.kind == need)
                {
                    issues.push(mk(
                        "native.missingForNode",
                        format!("جزء {} به قابلیت روشن «{need}» نیاز دارد", node.kind),
                    ));
                }
                self.no_children(node, &mk, issues);
            }
            "LocationMap" | "SensorMonitor" | "NotificationPanel" | "PaymentPanel" => {
                if let Some(k) = node.prop_str("titleKey") {
                    self.turn(k, &path, issues);
                }
                let need = if node.kind == "LocationMap" {
                    "location"
                } else if node.kind == "SensorMonitor" {
                    "sensor"
                } else if node.kind == "NotificationPanel" {
                    "notifications"
                } else {
                    "payment"
                };
                if !self
                    .ir
                    .native
                    .capabilities
                    .iter()
                    .any(|c| c.enabled && c.kind == need)
                {
                    issues.push(mk(
                        "native.missingForNode",
                        format!("جزء {} به قابلیت روشن «{need}» نیاز دارد", node.kind),
                    ));
                }
                self.no_children(node, &mk, issues);
            }
            "Skeleton" => {
                self.no_children(node, &mk, issues);
            }
            "EmptyState" | "ErrorState" => {
                if let Some(k) = node.prop_str("textKey") {
                    self.turn(k, &path, issues);
                }
                if let Some(k) = node.prop_str("actionLabelKey") {
                    self.turn(k, &path, issues);
                }
                self.no_children(node, &mk, issues);
            }
            "Cart" => {
                for key in ["emptyTextKey", "totalLabelKey", "checkoutLabelKey"] {
                    if let Some(k) = node.prop_str(key) {
                        self.turn(k, &path, issues);
                    } else if key == "emptyTextKey" || key == "totalLabelKey" {
                        issues.push(mk("cart.prop", format!("سبد به {key} نیاز دارد")));
                    }
                }
                if let Some(k) = node.prop_str("titleKey") {
                    self.turn(k, &path, issues);
                }
                if let Some(wid) = node.prop_str("checkoutWorkflowId") {
                    if !self.workflow_ids.contains(wid) {
                        issues.push(mk(
                            "cart.checkoutBroken",
                            "ورک‌فلو‌ی رفتن به فرم سفارش پیدا نشد".into(),
                        ));
                    }
                }
                if !self.state_vars.contains_key("cartItems") {
                    issues.push(mk(
                        "cart.stateMissing",
                        "جزء سبد به استیت cartItems نیاز دارد".into(),
                    ));
                }
                self.no_children(node, &mk, issues);
            }
            _ => {}
        }

        // رویدادها
        for (event, workflow_id) in &node.events {
            if !matches!(event.as_str(), "tap" | "rowTap") {
                issues.push(mk(
                    "event.unknown",
                    format!("رویداد «{event}» پشتیبانی نمی‌شود"),
                ));
                continue;
            }
            if event == "rowTap" && !matches!(node.kind.as_str(), "List" | "Grid") {
                issues.push(mk(
                    "event.rowTapKind",
                    "رویداد rowTap فقط روی فهرست یا گرید مجاز است".into(),
                ));
            }
            match self
                .ir
                .logic
                .workflows
                .iter()
                .find(|w| &w.id == workflow_id)
            {
                None => issues.push(mk(
                    "event.workflowBroken",
                    format!("رویداد «{event}» به ورک‌فلو‌ی «{workflow_id}» اشاره می‌کند که نیست"),
                )),
                Some(wf) => {
                    if wf.trigger != *event {
                        issues.push(mk(
                            "event.triggerMismatch",
                            format!("ورک‌فلو‌ی «{workflow_id}» برای رویداد {event} ساخته نشده است"),
                        ));
                    }
                    if let Some(src) = &wf.source_id {
                        if src != &node.id {
                            issues.push(mk(
                                "event.sourceMismatch",
                                format!("منبع ورک‌فلو‌ی «{workflow_id}» با این جزء نمی‌خواند"),
                            ));
                        }
                    }
                }
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn check_data_binding(
        &self,
        node: &Node,
        bind: &str,
        in_list_template: bool,
        list_columns: Option<&BTreeSet<&str>>,
        path: &str,
        kind: &str,
        mk: &impl Fn(&str, String) -> ValidationIssue,
        issues: &mut Vec<ValidationIssue>,
    ) {
        if in_list_template {
            if !list_columns.is_some_and(|cols| cols.contains(bind)) {
                issues.push(mk(
                    &format!("{kind}.bindBroken"),
                    format!("ستون «{bind}» در جدول این فهرست نیست"),
                ));
            }
            return;
        }
        match node.prop_str("dataSource") {
            Some(tid) => match self.ir.table(tid) {
                Some(table) if table.columns.iter().any(|c| c.name == bind) => {}
                Some(_) => issues.push(mk(
                    &format!("{kind}.bindBroken"),
                    format!("ستون «{bind}» در جدول «{tid}» نیست"),
                )),
                None => issues.push(mk(
                    "binding.dataSourceBroken",
                    format!("جدول «{tid}» برای bind پیدا نشد"),
                )),
            },
            None => issues.push(mk(
                "binding.outsideList",
                "bind بیرون از فهرست به dataSource و itemState نیاز دارد".into(),
            )),
        }
        match node.prop_str("itemState") {
            Some(st) => match self.state_vars.get(st) {
                Some(var) if var.kind == "string" => {}
                Some(_) => issues.push(mk(
                    "binding.stateType",
                    "استیت انتخاب ردیف باید string باشد".into(),
                )),
                None => issues.push(mk(
                    "binding.stateBroken",
                    "استیت انتخاب ردیف وجود ندارد".into(),
                )),
            },
            None => issues.push(mk(
                "binding.itemState",
                "bind بیرون از فهرست به itemState نیاز دارد".into(),
            )),
        }
        let _ = path;
    }

    fn validate_children(
        &mut self,
        node: &Node,
        page: &Page,
        path: &str,
        in_list_template: bool,
        list_columns: Option<&BTreeSet<&str>>,
        issues: &mut Vec<ValidationIssue>,
    ) {
        for child in &node.children {
            self.validate_node(child, page, path, in_list_template, list_columns, issues);
        }
    }

    fn no_children(
        &self,
        node: &Node,
        mk: &impl Fn(&str, String) -> ValidationIssue,
        issues: &mut Vec<ValidationIssue>,
    ) {
        if !node.children.is_empty() {
            issues.push(mk(
                "node.unexpectedChildren",
                format!("جزء {} نمی‌تواند فرزند داشته باشد", node.kind),
            ));
        }
    }

    fn check_token_prop(
        &self,
        node: &Node,
        key: &str,
        allowed: &[&str],
        mk: &impl Fn(&str, String) -> ValidationIssue,
        issues: &mut Vec<ValidationIssue>,
    ) {
        if let Some(v) = node.props.get(key) {
            match v.as_str() {
                Some(s) if allowed.contains(&s) => {}
                Some(s) => issues.push(mk(
                    "prop.tokenUnknown",
                    format!("توکن «{s}» برای «{key}» شناخته‌شده نیست"),
                )),
                None => issues.push(mk("prop.type", format!("مقدار «{key}» باید نام توکن باشد"))),
            }
        }
    }

    fn validate_navigation(&mut self, issues: &mut Vec<ValidationIssue>) {
        let nav = &self.ir.navigation;
        if nav.start_page_id != self.ir.app.start_page_id {
            issues.push(ValidationIssue::new(
                "nav.startMismatch",
                "صفحه‌ی شروع ناوبری با صفحه‌ی شروع برنامه یکی نیست",
                "navigation.startPageId",
            ));
        }
        if !self.page_ids.contains(nav.start_page_id.as_str()) {
            issues.push(ValidationIssue::new(
                "nav.startBroken",
                "صفحه‌ی شروع ناوبری پیدا نشد",
                "navigation.startPageId",
            ));
        }
        let mut ids = BTreeSet::new();
        for (kind, tabs) in [("tabs", &nav.tabs), ("drawer", &nav.drawer)] {
            let mut pages = BTreeSet::new();
            for (i, tab) in tabs.iter().enumerate() {
                let path = format!("navigation.{kind}[{i}]");
                if tab.id.trim().is_empty() || !ids.insert(tab.id.as_str()) {
                    issues.push(ValidationIssue::new(
                        "nav.duplicateId",
                        "شناسه‌ی آیتم ناوبری تکراری است",
                        format!("{path}.id"),
                    ));
                }
                if !self.page_ids.contains(tab.page_id.as_str()) {
                    issues.push(ValidationIssue::new(
                        "nav.pageBroken",
                        format!("آیتم ناوبری به صفحه‌ی «{}» اشاره می‌کند که نیست", tab.page_id),
                        format!("{path}.pageId"),
                    ));
                }
                if !pages.insert(tab.page_id.as_str()) {
                    issues.push(ValidationIssue::new(
                        "nav.pageDuplicate",
                        "یک صفحه دو بار در ناوبری آمده است",
                        format!("{path}.pageId"),
                    ));
                }
                if !ICONS.contains(&tab.icon.as_str()) {
                    issues.push(ValidationIssue::new(
                        "nav.icon",
                        format!("آیکون «{}» در ناوبری شناخته‌شده نیست", tab.icon),
                        format!("{path}.icon"),
                    ));
                }
                self.turn(&tab.label_key, &format!("{path}.labelKey"), issues);
            }
        }
        let mut link_ids = BTreeSet::new();
        let mut link_paths = BTreeSet::new();
        for (i, link) in nav.deeplinks.iter().enumerate() {
            let path = format!("navigation.deeplinks[{i}]");
            if link.id.trim().is_empty() || !link_ids.insert(link.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "deeplink.duplicateId",
                    "شناسه‌ی دیپ‌لینک تکراری یا خالی است",
                    format!("{path}.id"),
                ));
            }
            if !link.path.starts_with('/') {
                issues.push(ValidationIssue::new(
                    "deeplink.path",
                    "مسیر دیپ‌لینک باید با / شروع شود",
                    format!("{path}.path"),
                ));
            }
            if !link_paths.insert(link.path.as_str()) {
                issues.push(ValidationIssue::new(
                    "deeplink.duplicatePath",
                    "مسیر دیپ‌لینک تکراری است",
                    format!("{path}.path"),
                ));
            }
            if !self.page_ids.contains(link.page_id.as_str()) {
                issues.push(ValidationIssue::new(
                    "deeplink.pageBroken",
                    "دیپ‌لینک به صفحه‌ی موجود اشاره نمی‌کند",
                    format!("{path}.pageId"),
                ));
            }
        }
        if let Some(nf) = &nav.not_found_page_id {
            if !self.page_ids.contains(nf.as_str()) {
                issues.push(ValidationIssue::new(
                    "nav.notFoundBroken",
                    "صفحه‌ی پیدا‌نشده به صفحه‌ی موجود اشاره نمی‌کند",
                    "navigation.notFoundPageId",
                ));
            }
        }
        if let Some(t) = &nav.transition {
            if !matches!(t.as_str(), "slide" | "fade" | "none") {
                issues.push(ValidationIssue::new(
                    "nav.transition",
                    "نوع گذار ناوبری باید slide، fade یا none باشد",
                    "navigation.transition",
                ));
            }
        }
    }

    fn validate_data(&mut self, issues: &mut Vec<ValidationIssue>) {
        let mut ids = BTreeSet::new();
        let mut names = BTreeSet::new();
        for (i, table) in self.ir.data.tables.iter().enumerate() {
            let path = format!("data.tables[{i}]");
            if table.id.trim().is_empty() || !ids.insert(table.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "table.duplicateId",
                    format!("شناسه‌ی جدول «{}» تکراری یا خالی است", table.id),
                    format!("{path}.id"),
                ));
            }
            if table.name.trim().is_empty() || !names.insert(table.name.as_str()) {
                issues.push(ValidationIssue::new(
                    "table.duplicateName",
                    format!("نام جدول «{}» تکراری یا خالی است", table.name),
                    format!("{path}.name"),
                ));
            }
            if table.display_name.trim().is_empty() {
                issues.push(ValidationIssue::new(
                    "table.displayName",
                    "نام نمایشی جدول خالی است",
                    format!("{path}.displayName"),
                ));
            }
            let mut col_ids = BTreeSet::new();
            let mut col_names = BTreeSet::new();
            for (ci, col) in table.columns.iter().enumerate() {
                let cpath = format!("{path}.columns[{ci}]");
                if col.id.trim().is_empty() || !col_ids.insert(col.id.as_str()) {
                    issues.push(ValidationIssue::new(
                        "column.duplicateId",
                        "شناسه‌ی ستون تکراری است",
                        format!("{cpath}.id"),
                    ));
                }
                if col.name.trim().is_empty() || !col_names.insert(col.name.as_str()) {
                    issues.push(ValidationIssue::new(
                        "column.duplicateName",
                        "نام ستون تکراری است",
                        format!("{cpath}.name"),
                    ));
                }
                if !COLUMN_TYPES.contains(&col.data_type.as_str()) {
                    issues.push(ValidationIssue::new(
                        "column.type",
                        format!("نوع ستون «{}» پشتیبانی نمی‌شود", col.data_type),
                        format!("{cpath}.dataType"),
                    ));
                }
                if col.data_type == "relation" {
                    match &col.relation_table_id {
                        Some(rid) if self.table_ids.contains(rid.as_str()) => {}
                        _ => issues.push(ValidationIssue::new(
                            "column.relationBroken",
                            "ستون رابطه به جدول موجود اشاره نمی‌کند",
                            format!("{cpath}.relationTableId"),
                        )),
                    }
                } else if col.relation_table_id.is_some() {
                    issues.push(ValidationIssue::new(
                        "column.relationExtra",
                        "جدول رابطه فقط برای ستون از نوع relation مجاز است",
                        format!("{cpath}.relationTableId"),
                    ));
                }
            }
            if !col_names.contains("id") {
                issues.push(ValidationIssue::new(
                    "table.idColumn",
                    "هر جدول به ستون id برای شناسه‌ی پایدار ردیف نیاز دارد",
                    format!("{path}.columns"),
                ));
            } else if let Some(idcol) = table.columns.iter().find(|c| c.name == "id") {
                if idcol.data_type != "text" {
                    issues.push(ValidationIssue::new(
                        "table.idType",
                        "ستون id باید از نوع text باشد",
                        format!("{path}.columns"),
                    ));
                }
            }
            let mut row_ids = BTreeSet::new();
            for (ri, row) in table.rows.iter().enumerate() {
                let rpath = format!("{path}.rows[{ri}]");
                for key in row.keys() {
                    if !col_names.contains(key.as_str()) {
                        issues.push(ValidationIssue::new(
                            "row.unknownColumn",
                            format!("ستون «{key}» در جدول تعریف نشده است"),
                            format!("{rpath}.{key}"),
                        ));
                    }
                }
                for col in &table.columns {
                    if let Some(val) = row.get(&col.name) {
                        if !column_value_ok(col, val, &self.ir.data.tables) {
                            issues.push(ValidationIssue::new(
                                "row.type",
                                format!(
                                    "مقدار ستون «{}» با نوع {} در جدول {} نمی‌خواند",
                                    col.name, col.data_type, table.name
                                ),
                                format!("{rpath}.{}", col.name),
                            ));
                        }
                    }
                }
                if let Some(id) = row.get("id") {
                    match id.as_str() {
                        Some(s) if !s.is_empty() => {
                            if !row_ids.insert(s) {
                                issues.push(ValidationIssue::new(
                                    "row.duplicateId",
                                    format!("شناسه‌ی ردیف «{s}» تکراری است"),
                                    format!("{rpath}.id"),
                                ));
                            }
                        }
                        _ => issues.push(ValidationIssue::new(
                            "row.id",
                            "شناسه‌ی ردیف باید متن غیرخالی باشد",
                            format!("{rpath}.id"),
                        )),
                    }
                } else {
                    issues.push(ValidationIssue::new(
                        "row.idMissing",
                        "ردیف به شناسه‌ی id نیاز دارد",
                        format!("{rpath}.id"),
                    ));
                }
            }
        }
        // چرخه‌ی رابطه‌ها بین جدول‌ها
        if let Some(cycle) = relation_cycle(&self.ir.data.tables) {
            issues.push(ValidationIssue::new(
                "data.relationCycle",
                format!("چرخه‌ی رابطه بین جدول‌ها مجاز نیست: {}", cycle.join(" ← ")),
                "data.tables",
            ));
        }
    }

    fn validate_logic(&mut self, issues: &mut Vec<ValidationIssue>) {
        let mut state_ids = BTreeSet::new();
        let mut state_names = BTreeSet::new();
        for (i, st) in self.ir.logic.app_state.iter().enumerate() {
            let path = format!("logic.appState[{i}]");
            if !state_ids.insert(st.id.as_str()) || !state_names.insert(st.name.as_str()) {
                issues.push(ValidationIssue::new(
                    "state.duplicate",
                    format!("استیت برنامه «{}» شناسه یا نام تکراری دارد", st.name),
                    path.clone(),
                ));
            }
            self.validate_state_var(st, &path, issues);
        }
        let mut wf_ids = BTreeSet::new();
        for (i, wf) in self.ir.logic.workflows.iter().enumerate() {
            let path = format!("logic.workflows[{i}]");
            if wf.id.trim().is_empty() || !wf_ids.insert(wf.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "workflow.duplicateId",
                    format!("شناسه‌ی ورک‌فلو‌ی «{}» تکراری یا خالی است", wf.id),
                    format!("{path}.id"),
                ));
            }
            if wf.title.trim().is_empty() {
                issues.push(ValidationIssue::new(
                    "workflow.title",
                    "عنوان انسانی ورک‌فلو خالی است",
                    format!("{path}.title"),
                ));
            }
            if !WORKFLOW_TRIGGERS.contains(&wf.trigger.as_str()) {
                issues.push(ValidationIssue::new(
                    "workflow.trigger",
                    format!("نوع شروع ورک‌فلو «{}» پشتیبانی نمی‌شود", wf.trigger),
                    format!("{path}.trigger"),
                ));
            }
            if let Some(src) = &wf.source_id {
                if !self.nodes.contains_key(src.as_str()) {
                    issues.push(ValidationIssue::new(
                        "workflow.sourceBroken",
                        format!("منبع ورک‌فلو‌ی «{}» پیدا نشد", wf.id),
                        format!("{path}.sourceId"),
                    ));
                }
            } else if matches!(wf.trigger.as_str(), "tap" | "rowTap") {
                issues.push(ValidationIssue::new(
                    "workflow.sourceMissing",
                    "ورک‌فلو‌ی رویداد لمسی به sourceId نیاز دارد",
                    format!("{path}.sourceId"),
                ));
            }
            for (si, step) in wf.steps.iter().enumerate() {
                let spath = format!("{path}.steps[{si}]");
                if !WORKFLOW_OPS.contains(&step.op.as_str()) {
                    issues.push(ValidationIssue::new(
                        "workflow.op",
                        format!("عملیات «{}» در ورک‌فلو پشتیبانی نمی‌شود", step.op),
                        format!("{spath}.op"),
                    ));
                    continue;
                }
                self.validate_step(step, &spath, issues);
            }
        }
        // verify workflow ids referenced by forms/events all exist and source linkage is symmetric
        for (i, wf) in self.ir.logic.workflows.iter().enumerate() {
            if let Some(src) = &wf.source_id {
                if let Some(node) = self.nodes.get(src.as_str()) {
                    let linked = node.events.values().any(|v| v == &wf.id);
                    if !linked && wf.trigger != "rowTap" {
                        issues.push(ValidationIssue::new(
                            "workflow.sourceUnlinked",
                            format!(
                                "ورک‌فلو‌ی «{}» به منبعی اشاره می‌کند که رویدادش را صدا نمی‌زند",
                                wf.id
                            ),
                            format!("logic.workflows[{i}].sourceId"),
                        ));
                    }
                }
            }
        }
        // چرخه‌ی فراخوانی ورک‌فلو‌ها
        if let Some(cycle) = workflow_cycle(&self.ir.logic.workflows) {
            issues.push(ValidationIssue::new(
                "workflow.cycle",
                format!("چرخه‌ی فراخوانی ورک‌فلو مجاز نیست: {}", cycle.join(" ← ")),
                "logic.workflows",
            ));
        }
        // قواعد اعتبارسنجی
        let mut rule_ids = BTreeSet::new();
        for (i, rule) in self.ir.logic.validations.iter().enumerate() {
            let path = format!("logic.validations[{i}]");
            if rule.id.trim().is_empty() || !rule_ids.insert(rule.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "validation.duplicateId",
                    "شناسه‌ی قانون اعتبارسنجی تکراری است",
                    format!("{path}.id"),
                ));
            }
            match self.nodes.get(rule.field_id.as_str()) {
                Some(node)
                    if matches!(
                        node.kind.as_str(),
                        "TextField"
                            | "NumberField"
                            | "DateField"
                            | "Toggle"
                            | "Slider"
                            | "RadioGroup"
                            | "FileField"
                    ) => {}
                Some(_) => issues.push(ValidationIssue::new(
                    "validation.fieldKind",
                    "قانون اعتبارسنجی باید به یک ورودی اشاره کند",
                    format!("{path}.fieldId"),
                )),
                None => issues.push(ValidationIssue::new(
                    "validation.fieldBroken",
                    format!("فیلد «{}» برای قانون اعتبارسنجی پیدا نشد", rule.field_id),
                    format!("{path}.fieldId"),
                )),
            }
            if !VALIDATION_RULES.contains(&rule.rule.as_str()) {
                issues.push(ValidationIssue::new(
                    "validation.rule",
                    format!("قانون «{}» پشتیبانی نمی‌شود", rule.rule),
                    format!("{path}.rule"),
                ));
            }
            if matches!(rule.rule.as_str(), "minLength" | "maxLength")
                && !rule
                    .param
                    .as_ref()
                    .and_then(Value::as_u64)
                    .is_some_and(|n| n >= 1)
            {
                issues.push(ValidationIssue::new(
                    "validation.param",
                    "قانون طول به مقدار عددی مثبت نیاز دارد",
                    format!("{path}.param"),
                ));
            }
            if matches!(rule.rule.as_str(), "min" | "max" | "fileSize")
                && !rule.param.as_ref().and_then(Value::as_f64).is_some()
            {
                issues.push(ValidationIssue::new(
                    "validation.param",
                    "این قانون به مقدار عددی نیاز دارد",
                    format!("{path}.param"),
                ));
            }
            if rule.message.trim().is_empty() {
                issues.push(ValidationIssue::new(
                    "validation.message",
                    "پیام خطای قانون اعتبارسنجی خالی است",
                    format!("{path}.message"),
                ));
            }
        }
    }

    fn validate_step(
        &mut self,
        step: &WorkflowStep,
        path: &str,
        issues: &mut Vec<ValidationIssue>,
    ) {
        let require_state = |name: &str, kind: &str| -> Option<ValidationIssue> {
            match self.state_vars.get(name) {
                Some(st) if st.kind == kind => None,
                Some(_) => Some(ValidationIssue::new(
                    "step.stateType",
                    format!("استیت «{name}» باید از نوع {kind} باشد"),
                    path,
                )),
                None => Some(ValidationIssue::new(
                    "step.stateBroken",
                    format!("استیت «{name}» برای عملیات {} وجود ندارد", step.op),
                    path,
                )),
            }
        };
        match step.op.as_str() {
            "navigate" => match step.params.get("pageId").and_then(Value::as_str) {
                Some(p) if self.page_ids.contains(p) => {}
                _ => issues.push(ValidationIssue::new(
                    "step.pageBroken",
                    "مقصد ناوبری پیدا نشد",
                    format!("{path}.params.pageId"),
                )),
            },
            "navigateBack" => {}
            "state.set" => {
                let name = step.params.get("name").and_then(Value::as_str);
                let value = step.params.get("value");
                match (name, value) {
                    (Some(n), Some(v)) => match self.state_vars.get(n) {
                        Some(st) if value_matches_state_kind(v, &st.kind) => {}
                        Some(_) => issues.push(ValidationIssue::new(
                            "step.typeMismatch",
                            format!("مقدار state.set با نوع استیت «{n}» نمی‌خواند"),
                            path,
                        )),
                        None => issues.push(ValidationIssue::new(
                            "step.stateBroken",
                            format!("استیت «{n}» وجود ندارد"),
                            path,
                        )),
                    },
                    _ => issues.push(ValidationIssue::new(
                        "step.params",
                        "state.set به name و value نیاز دارد",
                        path,
                    )),
                }
            }
            "cart.add" | "cart.inc" | "cart.dec" | "cart.remove" => {
                if let Some(err) = require_state("cartItems", "list") {
                    issues.push(err);
                }
                if matches!(step.op.as_str(), "cart.add") {
                    if let Some(err) = require_state("selectedProductId", "string") {
                        issues.push(err);
                    }
                }
                if let Some(pid) = step.params.get("productId") {
                    match pid.as_str() {
                        Some(p) if p == "$selected" || row_id_exists(self.ir, p) => {}
                        _ => issues.push(ValidationIssue::new(
                            "step.productBroken",
                            "کالای عملیات سبد در داده‌ی نمونه پیدا نشد",
                            format!("{path}.params.productId"),
                        )),
                    }
                }
            }
            "cart.clear" => {
                if let Some(err) = require_state("cartItems", "list") {
                    issues.push(err);
                }
            }
            "selectProduct" => {
                if let Some(err) = require_state("selectedProductId", "string") {
                    issues.push(err);
                }
                if let Some(pid) = step.params.get("productId") {
                    if !pid
                        .as_str()
                        .is_some_and(|p| p == "$row" || row_id_exists(self.ir, p))
                    {
                        issues.push(ValidationIssue::new(
                            "step.productBroken",
                            "کالای عملیات انتخاب در داده‌ی نمونه پیدا نشد",
                            path,
                        ));
                    }
                }
            }
            "order.submit" => {
                for (name, kind) in [("orderPlaced", "bool"), ("cartItems", "list")] {
                    if let Some(err) = require_state(name, kind) {
                        issues.push(err);
                    }
                }
                if let Some(form_id) = step.params.get("formId") {
                    match form_id.as_str().and_then(|id| self.nodes.get(id)) {
                        Some(n) if n.kind == "Form" => {}
                        _ => issues.push(ValidationIssue::new(
                            "step.formBroken",
                            "فرم ارسال سفارش پیدا نشد",
                            format!("{path}.params.formId"),
                        )),
                    }
                }
            }
            "toast" => match step.params.get("messageKey").and_then(Value::as_str) {
                Some(k) => self.turn(k, path, issues),
                None => issues.push(ValidationIssue::new(
                    "step.params",
                    "toast به messageKey نیاز دارد",
                    path,
                )),
            },
            "workflow.call" => match step.params.get("workflowId").and_then(Value::as_str) {
                Some(id) if self.workflow_ids.contains(id) => {}
                _ => issues.push(ValidationIssue::new(
                    "step.workflowBroken",
                    "ورک‌فلو‌ی فراخوانی‌شده وجود ندارد",
                    path,
                )),
            },
            _ => {}
        }
    }

    fn validate_auth(&mut self, issues: &mut Vec<ValidationIssue>) {
        let Some(auth) = &self.ir.auth else { return };
        if auth.methods.is_empty() {
            issues.push(ValidationIssue::new(
                "auth.methods",
                "ورود به دست‌کم یک روش نیاز دارد",
                "auth.methods",
            ));
        } else {
            let mut seen = BTreeSet::new();
            for m in &auth.methods {
                if !matches!(m.as_str(), "phone" | "email" | "guest") {
                    issues.push(ValidationIssue::new(
                        "auth.method",
                        "روش ورود پشتیبانی نمی‌شود",
                        "auth.methods",
                    ));
                }
                if !seen.insert(m.as_str()) {
                    issues.push(ValidationIssue::new(
                        "auth.method",
                        "روش ورود تکراری است",
                        "auth.methods",
                    ));
                }
            }
        }
        if auth.session_ttl_mins < 5 || auth.session_ttl_mins > 10080 {
            issues.push(ValidationIssue::new(
                "auth.ttl",
                "مدت نشست باید بین ۵ دقیقه تا یک هفته باشد",
                "auth.sessionTtlMins",
            ));
        }
        let col = &auth.user_id_column;
        let valid_col = !col.is_empty()
            && col.chars().enumerate().all(|(i, c)| {
                if i == 0 {
                    c.is_ascii_alphabetic() || c == '_'
                } else {
                    c.is_ascii_alphanumeric() || c == '_'
                }
            });
        if !valid_col {
            issues.push(ValidationIssue::new(
                "auth.column",
                "نام ستون کاربر معتبر نیست",
                "auth.userIdColumn",
            ));
        }
    }

    fn validate_api(&mut self, issues: &mut Vec<ValidationIssue>) {
        let Some(api) = &self.ir.api else { return };
        let mut ids = BTreeSet::new();
        for (i, c) in api.connectors.iter().enumerate() {
            let path = format!("api.connectors[{i}]");
            if c.id.trim().is_empty() || !ids.insert(c.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "api.duplicateId",
                    "شناسه‌ی کانکتور تکراری یا خالی است",
                    format!("{path}.id"),
                ));
            }
            if !(c.base_url.starts_with("http://") || c.base_url.starts_with("https://")) {
                issues.push(ValidationIssue::new(
                    "api.baseUrl",
                    "آدرس پایه‌ی کانکتور معتبر نیست",
                    format!("{path}.baseUrl"),
                ));
            }
            if !matches!(
                c.method.as_str(),
                "GET" | "POST" | "PUT" | "DELETE" | "PATCH"
            ) {
                issues.push(ValidationIssue::new(
                    "api.method",
                    "متد کانکتور پشتیبانی نمی‌شود",
                    format!("{path}.method"),
                ));
            }
            if !matches!(
                c.conflict_policy.as_str(),
                "serverWins" | "clientWins" | "latest"
            ) {
                issues.push(ValidationIssue::new(
                    "api.conflictPolicy",
                    "قانون تعارض کانکتور شناخته نشد",
                    format!("{path}.conflictPolicy"),
                ));
            }
            if let Some(tid) = &c.table_id {
                if !self.ir.data.tables.iter().any(|t| &t.id == tid) {
                    issues.push(ValidationIssue::new(
                        "api.tableBroken",
                        "جدول مقصد کانکتور پیدا نشد",
                        format!("{path}.tableId"),
                    ));
                }
            }
            if let Some(tref) = &c.vault_key {
                if tref.is_empty()
                    || tref.len() > 64
                    || !tref
                        .chars()
                        .all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '-')
                {
                    issues.push(ValidationIssue::new(
                        "api.vaultKey",
                        "نام گاوصندوق توکن معتبر نیست",
                        format!("{path}.vaultKey"),
                    ));
                }
            }
            for (k, v) in &c.headers {
                if k.eq_ignore_ascii_case("authorization") || looks_like_secret(v) {
                    issues.push(ValidationIssue::new(
                        "api.secretHeader",
                        "هدر حاوی راز مستقیم مجاز نیست؛ از ارجاع گاوصندوق استفاده کن",
                        format!("{path}.headers.{k}"),
                    ));
                }
            }
        }
    }

    fn validate_native(&mut self, issues: &mut Vec<ValidationIssue>) {
        let mut ids = BTreeSet::new();
        for (i, cap) in self.ir.native.capabilities.iter().enumerate() {
            let path = format!("native.capabilities[{i}]");
            if cap.id.trim().is_empty() || !ids.insert(cap.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "native.duplicateId",
                    "شناسه‌ی قابلیت نیتیو تکراری است",
                    format!("{path}.id"),
                ));
            }
            if cap.reason.trim().is_empty() {
                issues.push(ValidationIssue::new(
                    "native.reason",
                    format!("قابلیت «{}» به دلیل انسانی برای کاربر نیاز دارد", cap.kind),
                    format!("{path}.reason"),
                ));
            }
            match required_permissions(&cap.kind) {
                None => issues.push(ValidationIssue::new(
                    "native.unknownKind",
                    format!("قابلیت نیتیو «{}» شناخته‌شده نیست", cap.kind),
                    format!("{path}.kind"),
                )),
                Some(required) => {
                    let expected: BTreeSet<&str> = required.iter().copied().collect();
                    let actual: BTreeSet<&str> =
                        cap.permissions.iter().map(String::as_str).collect();
                    if !cap.enabled && !actual.is_empty() {
                        issues.push(ValidationIssue::new(
                            "native.permissionWithoutCapability",
                            "قابلیت خاموش نمی‌تواند مجوز داشته باشد",
                            format!("{path}.permissions"),
                        ));
                    }
                    if cap.enabled && actual != expected {
                        issues.push(ValidationIssue::new(
                            "native.permissionMismatch",
                            format!(
                                "مجوزهای قابلیت «{}» باید دقیقاً {} باشد",
                                cap.kind,
                                if expected.is_empty() {
                                    "بدون مجوز".to_string()
                                } else {
                                    expected.iter().copied().collect::<Vec<_>>().join("، ")
                                }
                            ),
                            format!("{path}.permissions"),
                        ));
                    }
                }
            }
        }
    }

    fn validate_custom(&mut self, issues: &mut Vec<ValidationIssue>) {
        let Some(custom) = &self.ir.custom else {
            return;
        };
        let state_names: BTreeSet<&str> = self
            .ir
            .logic
            .app_state
            .iter()
            .chain(self.ir.pages.iter().flat_map(|p| p.state.iter()))
            .map(|s| s.name.as_str())
            .collect();
        let table_ids: BTreeSet<&str> = self.ir.data.tables.iter().map(|t| t.id.as_str()).collect();
        let mut file_ids = BTreeSet::new();
        let mut file_names = BTreeSet::new();
        for (i, file) in custom.files.iter().enumerate() {
            let path = format!("custom.files[{i}]");
            if file.id.trim().is_empty() || !file_ids.insert(file.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "custom.duplicateId",
                    "شناسه‌ی فایل سفارشی تکراری یا خالی است",
                    format!("{path}.id"),
                ));
            }
            if !file_names.insert(file.file_name.to_ascii_lowercase()) {
                issues.push(ValidationIssue::new(
                    "custom.duplicateFileName",
                    "نام فایل سفارشی تکراری است",
                    format!("{path}.fileName"),
                ));
            }
            let valid_name = file.file_name.ends_with(".kt")
                && file
                    .file_name
                    .chars()
                    .next()
                    .is_some_and(|c| c.is_ascii_alphabetic())
                && file.file_name[..file.file_name.len() - 3]
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_');
            if !valid_name {
                issues.push(ValidationIssue::new(
                    "custom.fileName",
                    "نام فایل سفارشی باید انگلیسی و با .kt تمام شود",
                    format!("{path}.fileName"),
                ));
            }
            if file.description.trim().is_empty() {
                issues.push(ValidationIssue::new(
                    "custom.description",
                    "توضیح انسانی کد سفارشی خالی است",
                    format!("{path}.description"),
                ));
            }
            if file.code.trim().is_empty() || file.code.chars().count() > 120_000 {
                issues.push(ValidationIssue::new(
                    "custom.codeEmpty",
                    "بدنه‌ی کد سفارشی خالی یا بیش از حد بزرگ است",
                    format!("{path}.code"),
                ));
            }
            for (needle, message) in [
                (
                    "android.webkit",
                    "WebView در خروجی Andia مجاز نیست؛ رابط را با Compose بساز.",
                ),
                (
                    "WebView",
                    "WebView در خروجی Andia مجاز نیست؛ رابط را با Compose بساز.",
                ),
                (
                    "DexClassLoader",
                    "بارگذاری کد پویا و مفسر در خروجی مجاز نیست.",
                ),
                ("ProcessBuilder", "اجرای دستور سیستم از داخل اپ مجاز نیست."),
                (
                    "Runtime.getRuntime().exec",
                    "اجرای دستور سیستم از داخل اپ مجاز نیست.",
                ),
            ] {
                if file.code.contains(needle) {
                    issues.push(ValidationIssue::new(
                        "custom.forbidden",
                        message,
                        format!("{path}.code"),
                    ));
                }
            }
            if file
                .code
                .lines()
                .any(|l| l.trim_start().starts_with("package "))
            {
                issues.push(ValidationIssue::new(
                    "custom.package",
                    "خط package را ننویس؛ Andia خودش بسته‌ی درست را اضافه می‌کند.",
                    format!("{path}.code"),
                ));
            }
            // توازن ساختاری ساده با در نظر گرفتن رشته و کامنت
            let mut braces: i32 = 0;
            let mut parens: i32 = 0;
            let mut in_string = false;
            let mut escaped = false;
            let mut in_line_comment = false;
            let mut in_block_comment = false;
            let chars: Vec<char> = file.code.chars().collect();
            let mut j = 0;
            while j < chars.len() {
                let ch = chars[j];
                let next = chars.get(j + 1).copied().unwrap_or('\0');
                if in_line_comment {
                    if ch == '\n' {
                        in_line_comment = false;
                    }
                } else if in_block_comment {
                    if ch == '*' && next == '/' {
                        in_block_comment = false;
                        j += 1;
                    }
                } else if in_string {
                    if escaped {
                        escaped = false;
                    } else if ch == '\\' {
                        escaped = true;
                    } else if ch == '"' {
                        in_string = false;
                    }
                } else if ch == '/' && next == '/' {
                    in_line_comment = true;
                    j += 1;
                } else if ch == '/' && next == '*' {
                    in_block_comment = true;
                    j += 1;
                } else if ch == '"' {
                    in_string = true;
                } else if ch == '{' {
                    braces += 1;
                } else if ch == '}' {
                    braces -= 1;
                } else if ch == '(' {
                    parens += 1;
                } else if ch == ')' {
                    parens -= 1;
                }
                if braces < 0 || parens < 0 {
                    break;
                }
                j += 1;
            }
            if in_string || in_block_comment || braces != 0 || parens != 0 {
                issues.push(ValidationIssue::new(
                    "custom.syntax",
                    "ساختار کد سفارشی نامتوازن است (آکولاد، پرانتز یا گیومه).",
                    format!("{path}.code"),
                ));
            }
            let required = if file.capability == "none" {
                Some(&[][..])
            } else {
                required_permissions(&file.capability)
            };
            match required {
                None => issues.push(ValidationIssue::new(
                    "custom.capability",
                    format!("قابلیت «{}» برای کد سفارشی شناخته نشد", file.capability),
                    format!("{path}.capability"),
                )),
                Some(required) => {
                    let expected: BTreeSet<&str> = required.iter().copied().collect();
                    let actual: BTreeSet<&str> =
                        file.permissions.iter().map(String::as_str).collect();
                    if expected != actual {
                        issues.push(ValidationIssue::new(
                            "custom.permissions",
                            "مجوزهای کد سفارشی باید دقیقاً مجوزهای کمینه‌ی همان قابلیت باشند",
                            format!("{path}.permissions"),
                        ));
                    }
                }
            }
        }
        let mut component_ids = BTreeSet::new();
        let mut composables = BTreeSet::new();
        for (i, comp) in custom.components.iter().enumerate() {
            let path = format!("custom.components[{i}]");
            if comp.id.trim().is_empty() || !component_ids.insert(comp.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "custom.duplicateComponent",
                    "شناسه‌ی جزء سفارشی تکراری یا خالی است",
                    format!("{path}.id"),
                ));
            }
            if comp.name.trim().is_empty() {
                issues.push(ValidationIssue::new(
                    "custom.componentName",
                    "نام جزء سفارشی خالی است",
                    path.clone(),
                ));
            }
            if !composables.insert(comp.composable.as_str()) {
                issues.push(ValidationIssue::new(
                    "custom.duplicateComposable",
                    "نام تابع Compose جزء سفارشی تکراری است",
                    format!("{path}.composable"),
                ));
            }
            let valid_composable = comp
                .composable
                .chars()
                .next()
                .is_some_and(|c| c.is_ascii_alphabetic())
                && comp
                    .composable
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '_');
            if !valid_composable {
                issues.push(ValidationIssue::new(
                    "custom.composable",
                    "نام تابع Compose باید انگلیسی و معتبر باشد",
                    format!("{path}.composable"),
                ));
            }
            match custom.files.iter().find(|f| f.id == comp.file_id) {
                None => issues.push(ValidationIssue::new(
                    "custom.componentFile",
                    "فایل کد جزء سفارشی پیدا نشد",
                    format!("{path}.fileId"),
                )),
                Some(file) => {
                    let needle = format!("fun {}(", comp.composable);
                    if !file.code.contains(&needle) {
                        issues.push(ValidationIssue::new(
                            "custom.componentComposable",
                            format!("تابع «{}» در فایل کد پیدا نشد", comp.composable),
                            format!("{path}.composable"),
                        ));
                    }
                }
            }
            if let Some(key) = &comp.state_key {
                if !state_names.contains(key.as_str()) {
                    issues.push(ValidationIssue::new(
                        "custom.componentState",
                        format!("استیت «{key}» برای اتصال جزء سفارشی پیدا نشد"),
                        format!("{path}.stateKey"),
                    ));
                }
            }
            if let Some(table_id) = &comp.table_id {
                if !table_ids.contains(table_id.as_str()) {
                    issues.push(ValidationIssue::new(
                        "custom.componentTable",
                        format!("جدول «{table_id}» برای اتصال جزء سفارشی پیدا نشد"),
                        format!("{path}.tableId"),
                    ));
                }
            }
        }
    }

    fn validate_plugins(&mut self, issues: &mut Vec<ValidationIssue>) {
        let Some(plugins) = &self.ir.plugins else {
            return;
        };
        let mut ids = BTreeSet::new();
        for (i, plugin) in plugins.iter().enumerate() {
            let path = format!("plugins[{i}]");
            if plugin.id.trim().is_empty() || !ids.insert(plugin.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "plugin.duplicateId",
                    "شناسه‌ی افزونه تکراری یا خالی است",
                    format!("{path}.id"),
                ));
            }
            let expected_permissions: Option<&[&str]> = match plugin.id.as_str() {
                "payment-gateway" => Some(&[]),
                "map-advanced" => Some(&["android.permission.ACCESS_FINE_LOCATION"]),
                "chart-advanced" => Some(&[]),
                _ => None,
            };
            let Some(expected) = expected_permissions else {
                issues.push(ValidationIssue::new(
                    "plugin.unknown",
                    format!("افزونه‌ی «{}» در کاتالوگ اعلام‌شده نیست", plugin.id),
                    format!("{path}.id"),
                ));
                continue;
            };
            let version_parts: Vec<&str> = plugin.version.split('.').collect();
            if version_parts.len() != 3
                || version_parts
                    .iter()
                    .any(|v| v.is_empty() || !v.chars().all(|c| c.is_ascii_digit()))
            {
                issues.push(ValidationIssue::new(
                    "plugin.version",
                    "نسخه‌ی افزونه باید سه‌بخشی باشد",
                    format!("{path}.version"),
                ));
            }
            let expected_set: BTreeSet<&str> = expected.iter().copied().collect();
            let actual_set: BTreeSet<&str> =
                plugin.permissions.iter().map(String::as_str).collect();
            if expected_set != actual_set {
                issues.push(ValidationIssue::new(
                    "plugin.permissions",
                    "دسترسی‌های افزونه باید دقیقاً همان دسترسی‌های اعلام‌شده باشد؛ دسترسی اعلام‌نشده مجاز نیست",
                    format!("{path}.permissions"),
                ));
            }
            let allowed_keys: &[&str] = match plugin.id.as_str() {
                "payment-gateway" => &["gatewayUrl", "merchantName", "sandbox"],
                "map-advanced" => &["provider", "cacheSizeMb"],
                _ => &["palette", "animate", "maxPoints"],
            };
            for key in plugin.settings.keys() {
                if !allowed_keys.contains(&key.as_str()) {
                    issues.push(ValidationIssue::new(
                        "plugin.settingUnknown",
                        format!("تنظیم «{key}» در اعلام افزونه نیست"),
                        format!("{path}.settings.{key}"),
                    ));
                }
            }
            if plugin.id == "payment-gateway" {
                if let Some(v) = plugin.settings.get("gatewayUrl") {
                    if !v.as_str().is_some_and(|s| s.starts_with("https://")) {
                        issues.push(ValidationIssue::new(
                            "plugin.settingInvalid",
                            "آدرس درگاه باید با https شروع شود",
                            format!("{path}.settings.gatewayUrl"),
                        ));
                    }
                }
            }
            if let Some(v) = plugin.settings.get("cacheSizeMb") {
                if !v.as_f64().is_some_and(|n| (10.0..=200.0).contains(&n)) {
                    issues.push(ValidationIssue::new(
                        "plugin.settingInvalid",
                        "سقف کش نقشه باید بین ۱۰ تا ۲۰۰ مگابایت باشد",
                        format!("{path}.settings.cacheSizeMb"),
                    ));
                }
            }
            if let Some(v) = plugin.settings.get("maxPoints") {
                if !v.as_f64().is_some_and(|n| (10.0..=2000.0).contains(&n)) {
                    issues.push(ValidationIssue::new(
                        "plugin.settingInvalid",
                        "حداکثر نقطه‌ی نمودار باید بین ۱۰ تا ۲۰۰۰ باشد",
                        format!("{path}.settings.maxPoints"),
                    ));
                }
            }
        }
    }

    fn validate_i18n(&mut self, issues: &mut Vec<ValidationIssue>) {
        let i18n = &self.ir.i18n;
        if i18n.locales.is_empty() {
            issues.push(ValidationIssue::new(
                "i18n.noLocales",
                "دست‌کم یک زبان لازم است",
                "i18n.locales",
            ));
        }
        let mut codes = BTreeSet::new();
        for (i, loc) in i18n.locales.iter().enumerate() {
            if loc.code.trim().is_empty() || !codes.insert(loc.code.as_str()) {
                issues.push(ValidationIssue::new(
                    "i18n.duplicateLocale",
                    "کد زبان تکراری یا خالی است",
                    format!("i18n.locales[{i}]"),
                ));
            }
            if !matches!(loc.dir.as_str(), "rtl" | "ltr") {
                issues.push(ValidationIssue::new(
                    "i18n.dir",
                    "جهت زبان باید rtl یا ltr باشد",
                    format!("i18n.locales[{i}].dir"),
                ));
            }
            if loc.name.trim().is_empty() {
                issues.push(ValidationIssue::new(
                    "i18n.localeName",
                    "نام زبان خالی است",
                    format!("i18n.locales[{i}].name"),
                ));
            }
        }
        if !codes.contains(i18n.default_locale.as_str()) {
            issues.push(ValidationIssue::new(
                "i18n.defaultLocale",
                "زبان پیش‌فرض در فهرست زبان‌ها نیست",
                "i18n.defaultLocale",
            ));
        }
        for (code, strings) in &i18n.strings {
            if !codes.contains(code.as_str()) {
                issues.push(ValidationIssue::new(
                    "i18n.stringsLocale",
                    format!("متن‌ها برای زبان تعریف‌نشده «{code}» ثبت شده است"),
                    format!("i18n.strings.{code}"),
                ));
            }
            for (key, val) in strings {
                if key.trim().is_empty() {
                    issues.push(ValidationIssue::new(
                        "i18n.emptyKey",
                        "کلید متن خالی است",
                        format!("i18n.strings.{code}"),
                    ));
                }
                if val.trim().is_empty() {
                    issues.push(ValidationIssue::new(
                        "i18n.emptyText",
                        format!("متن «{key}» در زبان {code} خالی است"),
                        format!("i18n.strings.{code}.{key}"),
                    ));
                }
            }
        }
        // همه‌ی زبان‌ها باید کلیدهای استفاده‌شده را داشته باشند.
        for loc in &i18n.locales {
            if loc.code == i18n.default_locale {
                continue;
            }
            for key in &self.used_keys {
                if !i18n
                    .strings
                    .get(&loc.code)
                    .is_some_and(|m| m.contains_key(key))
                {
                    issues.push(ValidationIssue::new(
                        "i18n.missingTranslation",
                        format!("ترجمه‌ی «{key}» برای زبان {} جا افتاده است", loc.code),
                        format!("i18n.strings.{}.{key}", loc.code),
                    ));
                }
            }
        }
        // بررسی تازه‌ترین کلیدها که در پاس دوم بعد از پیمایش گره‌ها جمع شدند برای زبان پیش‌فرض
        if let Some(default_map) = i18n.strings.get(i18n.default_locale.as_str()) {
            for key in &self.used_keys {
                if !default_map.contains_key(key) {
                    // جلوگیری از تکرار Issues که قبلاً در turn ساخته شد
                    if !issues
                        .iter()
                        .any(|it| it.code == "i18n.missingKey" && it.message.contains(key.as_str()))
                    {
                        issues.push(ValidationIssue::new(
                            "i18n.missingKey",
                            format!("متن «{key}» در زبان پیش‌فرض پیدا نشد"),
                            "i18n.strings",
                        ));
                    }
                }
            }
        }
    }

    fn validate_assets(&mut self, issues: &mut Vec<ValidationIssue>) {
        let mut ids = BTreeSet::new();
        for (i, asset) in self.ir.assets.iter().enumerate() {
            let path = format!("assets[{i}]");
            if asset.id.trim().is_empty() || !ids.insert(asset.id.as_str()) {
                issues.push(ValidationIssue::new(
                    "asset.duplicateId",
                    "شناسه‌ی دارایی تکراری است",
                    format!("{path}.id"),
                ));
            }
            if !matches!(asset.kind.as_str(), "image" | "font" | "icon") {
                issues.push(ValidationIssue::new(
                    "asset.kind",
                    format!("نوع دارایی «{}» پشتیبانی نمی‌شود", asset.kind),
                    format!("{path}.kind"),
                ));
            }
            if asset.path.contains("..") || asset.path.starts_with('/') || asset.path.contains('\\')
            {
                issues.push(ValidationIssue::new(
                    "asset.path",
                    "مسیر دارایی باید نسبی و داخل پوشه‌ی پروژه باشد",
                    format!("{path}.path"),
                ));
            }
            if asset.sha256.len() != 64 || !asset.sha256.chars().all(|c| c.is_ascii_hexdigit()) {
                issues.push(ValidationIssue::new(
                    "asset.sha256",
                    "هش دارایی باید ۶۴ رقم هگز باشد",
                    format!("{path}.sha256"),
                ));
            }
        }
    }

    fn validate_output(&mut self, issues: &mut Vec<ValidationIssue>) {
        let out = &self.ir.output;
        if !matches!(out.output_type.as_str(), "apk" | "aab" | "both") {
            issues.push(ValidationIssue::new(
                "output.type",
                "نوع خروجی باید apk، aab یا both باشد",
                "output.outputType",
            ));
        }
        if !matches!(out.signing.as_str(), "debug" | "release") {
            issues.push(ValidationIssue::new(
                "output.signing",
                "نوع امضا باید debug یا release باشد",
                "output.signing",
            ));
        }
    }
}

fn looks_like_secret(s: &str) -> bool {
    let has_prefixed = |prefix: &str, min_len: usize| {
        s.match_indices(prefix).any(|(idx, _)| {
            let rest = &s[idx + prefix.len()..];
            rest.chars()
                .take(min_len)
                .filter(|c| c.is_ascii_alphanumeric())
                .count()
                >= min_len
        })
    };
    has_prefixed("sk-", 20)
        || has_prefixed("ghp_", 20)
        || has_prefixed("github_pat_", 20)
        || has_prefixed("AKIA", 16)
        || has_prefixed("AIza", 30)
        || has_prefixed("xoxb-", 10)
        || s.contains("BEGIN PRIVATE KEY")
        || s.contains("BEGIN RSA PRIVATE KEY")
        || s.contains("BEGIN OPENSSH PRIVATE KEY")
}

fn value_matches_state_kind(value: &Value, kind: &str) -> bool {
    match kind {
        "string" => value.is_string(),
        "number" => value.is_number(),
        "bool" => value.is_boolean(),
        "list" => value.is_array(),
        "object" => value.is_object(),
        _ => false,
    }
}

fn is_valid_package_id(id: &str) -> bool {
    let parts: Vec<&str> = id.split('.').collect();
    if parts.len() < 2 {
        return false;
    }
    parts.iter().all(|part| {
        let mut chars = part.chars();
        match chars.next() {
            Some(c) if c.is_ascii_alphabetic() => {
                chars.all(|ch| ch.is_ascii_alphanumeric() || ch == '_')
            }
            _ => false,
        }
    })
}

fn parse_hex(hex: &str) -> Option<(u8, u8, u8)> {
    let h = hex.strip_prefix('#')?;
    if h.len() != 6 || !h.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let r = u8::from_str_radix(&h[0..2], 16).ok()?;
    let g = u8::from_str_radix(&h[2..4], 16).ok()?;
    let b = u8::from_str_radix(&h[4..6], 16).ok()?;
    Some((r, g, b))
}

fn luminance((r, g, b): (u8, u8, u8)) -> f64 {
    let channel = |v: u8| {
        let c = f64::from(v) / 255.0;
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

pub fn contrast_ratio_hex(a: &str, b: &str) -> Option<f64> {
    let la = luminance(parse_hex(a)?);
    let lb = luminance(parse_hex(b)?);
    let hi = la.max(lb);
    let lo = la.min(lb);
    Some((hi + 0.05) / (lo + 0.05))
}

fn column_value_ok(col: &DataColumn, value: &Value, tables: &[DataTable]) -> bool {
    match col.data_type.as_str() {
        "text" | "image" | "select" => value.is_string(),
        "number" => value.is_number(),
        "money" => value.as_f64().is_some_and(|n| n >= 0.0),
        "bool" => value.is_boolean(),
        "date" => value.as_str().is_some_and(is_valid_date),
        "relation" => {
            let Some(rid) = &col.relation_table_id else {
                return false;
            };
            let Some(target) = tables.iter().find(|t| &t.id == rid) else {
                return false;
            };
            let Some(s) = value.as_str() else {
                return false;
            };
            target
                .rows
                .iter()
                .any(|row| row.get("id").and_then(Value::as_str) == Some(s))
        }
        _ => false,
    }
}

fn is_valid_date(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    let year: u32 = match s[0..4].parse() {
        Ok(v) => v,
        Err(_) => return false,
    };
    let month: u32 = match s[5..7].parse() {
        Ok(v) => v,
        Err(_) => return false,
    };
    let day: u32 = match s[8..10].parse() {
        Ok(v) => v,
        Err(_) => return false,
    };
    if !(1..=4).contains(&year) || !(1..=12).contains(&month) || day == 0 {
        return false;
    }
    let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
    let max_day = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if leap {
                29
            } else {
                28
            }
        }
        _ => 0,
    };
    day <= max_day
}

fn row_id_exists(ir: &ProjectIr, id: &str) -> bool {
    ir.data.tables.iter().any(|table| {
        table
            .rows
            .iter()
            .any(|row| row.get("id").and_then(Value::as_str) == Some(id))
    })
}

fn relation_cycle(tables: &[DataTable]) -> Option<Vec<String>> {
    fn visit(
        id: &str,
        tables: &[DataTable],
        stack: &mut Vec<String>,
        done: &mut BTreeSet<String>,
    ) -> Option<Vec<String>> {
        if let Some(pos) = stack.iter().position(|s| s == id) {
            let mut cycle = stack[pos..].to_vec();
            cycle.push(id.to_string());
            return Some(cycle);
        }
        if done.contains(id) {
            return None;
        }
        stack.push(id.to_string());
        if let Some(table) = tables.iter().find(|t| t.id == id) {
            for col in &table.columns {
                if col.data_type == "relation" {
                    if let Some(target) = &col.relation_table_id {
                        if let Some(c) = visit(target, tables, stack, done) {
                            return Some(c);
                        }
                    }
                }
            }
        }
        stack.pop();
        done.insert(id.to_string());
        None
    }
    let mut done = BTreeSet::new();
    for table in tables {
        let mut stack = Vec::new();
        if let Some(cycle) = visit(&table.id, tables, &mut stack, &mut done) {
            return Some(cycle);
        }
    }
    None
}

fn workflow_cycle(workflows: &[Workflow]) -> Option<Vec<String>> {
    fn visit(
        id: &str,
        workflows: &[Workflow],
        stack: &mut Vec<String>,
        done: &mut BTreeSet<String>,
    ) -> Option<Vec<String>> {
        if let Some(pos) = stack.iter().position(|s| s == id) {
            let mut cycle = stack[pos..].to_vec();
            cycle.push(id.to_string());
            return Some(cycle);
        }
        if done.contains(id) {
            return None;
        }
        stack.push(id.to_string());
        if let Some(wf) = workflows.iter().find(|w| w.id == id) {
            for step in &wf.steps {
                if step.op == "workflow.call" {
                    if let Some(target) = step.params.get("workflowId").and_then(Value::as_str) {
                        if let Some(c) = visit(target, workflows, stack, done) {
                            return Some(c);
                        }
                    }
                }
            }
        }
        stack.pop();
        done.insert(id.to_string());
        None
    }
    let mut done = BTreeSet::new();
    for wf in workflows {
        let mut stack = Vec::new();
        if let Some(c) = visit(&wf.id, workflows, &mut stack, &mut done) {
            return Some(c);
        }
    }
    None
}

/// اعتبارسنجی متن JSON خام (برای CLI و تست) با اسکن راز روی همان درخت.
pub fn validate_json_value(value: &Value) -> Result<(), Vec<ValidationIssue>> {
    let mut issues = Vec::new();
    scan_value_for_secrets(value, "", &mut issues);
    match serde_json::from_value::<ProjectIr>(value.clone()) {
        Ok(ir) => {
            let mut ir_issues = validate(&ir).err().unwrap_or_default();
            issues.append(&mut ir_issues);
            if issues.is_empty() {
                Ok(())
            } else {
                Err(issues)
            }
        }
        Err(err) => {
            issues.push(ValidationIssue::new(
                "schema.parse",
                format!("ساختار IR معتبر نیست: {err}"),
                "$",
            ));
            Err(issues)
        }
    }
}

fn scan_value_for_secrets(value: &Value, path: &str, issues: &mut Vec<ValidationIssue>) {
    match value {
        Value::Object(map) => {
            for (k, v) in map {
                let kp = if path.is_empty() {
                    k.clone()
                } else {
                    format!("{path}.{k}")
                };
                let lower = k.to_ascii_lowercase();
                let forbidden = [
                    "apikey",
                    "api_key",
                    "secret",
                    "password",
                    "privatekey",
                    "keystore",
                    "token",
                ]
                .iter()
                .any(|p| lower.contains(p));
                if forbidden && v.as_str().is_some_and(|s| !s.is_empty()) {
                    issues.push(ValidationIssue::new(
                        "secret.forbiddenKey",
                        format!("فیلد «{k}» نباید راز نگه دارد"),
                        kp.clone(),
                    ));
                }
                scan_value_for_secrets(v, &kp, issues);
            }
        }
        Value::Array(items) => {
            for (i, item) in items.iter().enumerate() {
                scan_value_for_secrets(item, &format!("{path}[{i}]"), issues);
            }
        }
        Value::String(s) if looks_like_secret(s) => {
            issues.push(ValidationIssue::new(
                "secret.pattern",
                "متن شبیه کلید یا رمز در IR پیدا شد؛ راز فقط در کی‌چین سیستم‌عامل می‌ماند",
                path,
            ));
        }
        _ => {}
    }
}
