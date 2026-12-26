use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

/// نسخه‌ی کنونی اسکیمای IR.
pub const CURRENT_SCHEMA_VERSION: u32 = 1;

/// نوع‌های جزء که در برش اول پشتیبانی و در هر دو رندر پیاده می‌شوند.
pub const NODE_KINDS: &[&str] = &[
    "Column",
    "Row",
    "Box",
    "Card",
    "Text",
    "Button",
    "TextField",
    "Select",
    "Image",
    "List",
    "Grid",
    "Badge",
    "Divider",
    "Spacer",
    "TopBar",
    "BottomNav",
    "Form",
    "Banner",
    "Cart",
    "Section",
    "Stack",
    "Skeleton",
    "EmptyState",
    "ErrorState",
    "NumberField",
    "DateField",
    "Toggle",
    "Slider",
    "RadioGroup",
    "FileField",
    "Video",
    "Audio",
    "Chart",
    "Calendar",
    "CameraCapture",
    "GalleryPicker",
    "FilePicker",
    "ShareButton",
    "LocationMap",
    "SensorMonitor",
    "NotificationPanel",
    "PaymentPanel",
];

pub const ICONS: &[&str] = &[
    "home", "shop", "cart", "receipt", "back", "plus", "minus", "trash", "check", "close",
    "search", "user", "phone", "location", "share", "star", "heart", "tag", "gift",
];

pub const COLOR_TOKENS: &[&str] = &[
    "background",
    "surface",
    "surfaceVariant",
    "primary",
    "onPrimary",
    "primarySoft",
    "ink",
    "inkSoft",
    "outline",
    "accent",
    "accentSoft",
    "accentInk",
    "danger",
    "dangerSoft",
    "success",
    "successSoft",
];

pub const SPACING_TOKENS: &[&str] = &["none", "xs", "sm", "md", "lg", "xl"];
pub const RADIUS_TOKENS: &[&str] = &["none", "sm", "md", "lg", "xl", "full"];
pub const FONT_SIZE_TOKENS: &[&str] = &["xs", "sm", "md", "lg", "xl", "xxl"];
pub const FONT_WEIGHT_TOKENS: &[&str] = &["regular", "medium", "semibold", "bold"];
pub const STATE_KINDS: &[&str] = &["string", "number", "bool", "list", "object"];
pub const COLUMN_TYPES: &[&str] = &[
    "text", "number", "money", "date", "bool", "image", "select", "relation",
];
pub const WORKFLOW_TRIGGERS: &[&str] = &["tap", "rowTap", "submit", "init", "appStart", "timer"];
pub const VALIDATION_RULES: &[&str] = &[
    "required",
    "phone",
    "minLength",
    "maxLength",
    "number",
    "email",
    "min",
    "max",
    "integer",
    "jalaliDate",
    "fileSize",
];

/// عملیات مجاز ورک‌فلو. کاتالوگ فرمان‌ها در docs/15 گسترده‌تر است ولی تنها
/// عملیاتی که پیش‌نمایش و کدجن هر دو پیاده کرده‌اند در IR مجاز است.
pub const WORKFLOW_OPS: &[&str] = &[
    "navigate",
    "navigateBack",
    "state.set",
    "cart.add",
    "cart.inc",
    "cart.dec",
    "cart.remove",
    "cart.clear",
    "selectProduct",
    "order.submit",
    "toast",
    "workflow.call",
    "state.toggle",
    "state.add",
    "state.calc",
    "delay",
];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectIr {
    pub schema_version: u32,
    pub app: AppInfo,
    pub theme: Theme,
    pub pages: Vec<Page>,
    pub navigation: Navigation,
    pub data: DataModel,
    pub logic: LogicModel,
    pub native: NativeModel,
    pub i18n: I18nModel,
    pub assets: Vec<Asset>,
    pub output: OutputConfig,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub api: Option<ApiModel>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub auth: Option<AuthModel>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub custom: Option<CustomModel>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plugins: Option<Vec<PluginInstance>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginInstance {
    pub id: String,
    pub version: String,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub settings: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomModel {
    #[serde(default)]
    pub files: Vec<CustomFile>,
    #[serde(default)]
    pub components: Vec<CustomComponent>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomFile {
    pub id: String,
    pub file_name: String,
    pub code: String,
    #[serde(default)]
    pub capability: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomComponent {
    pub id: String,
    pub name: String,
    pub file_id: String,
    pub composable: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub state_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub table_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthModel {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub methods: Vec<String>,
    #[serde(default)]
    pub session_ttl_mins: u32,
    #[serde(default)]
    pub require_verified: bool,
    #[serde(default)]
    pub user_id_column: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiModel {
    #[serde(default)]
    pub connectors: Vec<ApiConnector>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiConnector {
    pub id: String,
    pub name: String,
    pub base_url: String,
    pub method: String,
    pub path: String,
    #[serde(default)]
    pub headers: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub response_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub table_id: Option<String>,
    #[serde(default)]
    pub cache_ttl_secs: u32,
    #[serde(default)]
    pub offline_queue: bool,
    #[serde(default)]
    pub conflict_policy: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vault_key: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name_fa: String,
    pub name_en: String,
    pub package_id: String,
    pub version_name: String,
    pub version_code: u32,
    pub start_page_id: String,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default = "default_min_sdk")]
    pub min_sdk: u32,
    #[serde(default = "default_target_sdk")]
    pub target_sdk: u32,
}

fn default_min_sdk() -> u32 {
    26
}
fn default_target_sdk() -> u32 {
    36
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Theme {
    pub mode: String,
    pub colors: ThemeColors,
    pub font_family: String,
    pub spacing: BTreeMap<String, u32>,
    pub radius: BTreeMap<String, u32>,
    pub font_sizes: BTreeMap<String, u32>,
    pub weights: BTreeMap<String, u32>,
    pub elevation: BTreeMap<String, u32>,
}

impl Default for Theme {
    fn default() -> Self {
        let colors_light = default_color_tokens();
        let colors_dark = default_dark_color_tokens();
        Self {
            mode: "system".into(),
            colors: ThemeColors {
                light: colors_light,
                dark: colors_dark,
            },
            font_family: "Vazirmatn".into(),
            spacing: BTreeMap::from([
                ("none".into(), 0),
                ("xs".into(), 4),
                ("sm".into(), 8),
                ("md".into(), 12),
                ("lg".into(), 16),
                ("xl".into(), 24),
            ]),
            radius: BTreeMap::from([
                ("none".into(), 0),
                ("sm".into(), 8),
                ("md".into(), 12),
                ("lg".into(), 20),
                ("xl".into(), 28),
                ("full".into(), 999),
            ]),
            font_sizes: BTreeMap::from([
                ("xs".into(), 11),
                ("sm".into(), 13),
                ("md".into(), 15),
                ("lg".into(), 18),
                ("xl".into(), 24),
                ("xxl".into(), 30),
            ]),
            weights: BTreeMap::from([
                ("regular".into(), 400),
                ("medium".into(), 500),
                ("semibold".into(), 600),
                ("bold".into(), 700),
            ]),
            elevation: BTreeMap::from([("none".into(), 0), ("sm".into(), 1), ("md".into(), 3)]),
        }
    }
}

pub fn default_color_tokens() -> BTreeMap<String, String> {
    BTreeMap::from([
        ("background".into(), "#fbf7ef".into()),
        ("surface".into(), "#ffffff".into()),
        ("surfaceVariant".into(), "#f4ecdd".into()),
        ("primary".into(), "#17654f".into()),
        ("onPrimary".into(), "#fffaf0".into()),
        ("primarySoft".into(), "#dcece5".into()),
        ("ink".into(), "#1f2a25".into()),
        ("inkSoft".into(), "#5f6c65".into()),
        ("outline".into(), "#e9dfcd".into()),
        ("accent".into(), "#e7a94f".into()),
        ("accentSoft".into(), "#f9e7c6".into()),
        ("accentInk".into(), "#6b4510".into()),
        ("danger".into(), "#a63d35".into()),
        ("dangerSoft".into(), "#f6ded9".into()),
        ("success".into(), "#2c7857".into()),
        ("successSoft".into(), "#dcefe5".into()),
    ])
}

pub fn default_dark_color_tokens() -> BTreeMap<String, String> {
    BTreeMap::from([
        ("background".into(), "#13201b".into()),
        ("surface".into(), "#1b2a25".into()),
        ("surfaceVariant".into(), "#23352f".into()),
        ("primary".into(), "#5cc7a6".into()),
        ("onPrimary".into(), "#08231b".into()),
        ("primarySoft".into(), "#1f3d34".into()),
        ("ink".into(), "#f4eee3".into()),
        ("inkSoft".into(), "#b3bfb8".into()),
        ("outline".into(), "#2e433b".into()),
        ("accent".into(), "#eab866".into()),
        ("accentSoft".into(), "#3b3020".into()),
        ("accentInk".into(), "#f4cf8e".into()),
        ("danger".into(), "#f08a80".into()),
        ("dangerSoft".into(), "#3d2623".into()),
        ("success".into(), "#77d0ab".into()),
        ("successSoft".into(), "#1c3a30".into()),
    ])
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ThemeColors {
    pub light: BTreeMap<String, String>,
    pub dark: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Page {
    pub id: String,
    pub route: String,
    pub title: String,
    #[serde(default)]
    pub title_key: Option<String>,
    #[serde(default)]
    pub state: Vec<StateVar>,
    pub root: Node,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Node {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub props: BTreeMap<String, Value>,
    #[serde(default)]
    pub children: Vec<Node>,
    #[serde(default)]
    pub events: BTreeMap<String, String>,
}

impl Node {
    pub fn prop_str(&self, key: &str) -> Option<&str> {
        self.props.get(key).and_then(Value::as_str)
    }
    pub fn prop_bool(&self, key: &str) -> Option<bool> {
        self.props.get(key).and_then(Value::as_bool)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Navigation {
    pub start_page_id: String,
    #[serde(default)]
    pub tabs: Vec<NavTab>,
    #[serde(default)]
    pub drawer: Vec<NavTab>,
    #[serde(default)]
    pub deeplinks: Vec<Deeplink>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub not_found_page_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub transition: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NavTab {
    pub id: String,
    pub label_key: String,
    pub page_id: String,
    pub icon: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Deeplink {
    pub id: String,
    pub path: String,
    pub page_id: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataModel {
    #[serde(default)]
    pub tables: Vec<DataTable>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataTable {
    pub id: String,
    pub name: String,
    pub display_name: String,
    pub columns: Vec<DataColumn>,
    #[serde(default)]
    pub rows: Vec<BTreeMap<String, Value>>,
    #[serde(default)]
    pub migration: Migration,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataColumn {
    pub id: String,
    pub name: String,
    pub data_type: String,
    pub display_name: String,
    #[serde(default)]
    pub relation_table_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Migration {
    pub version: u32,
    #[serde(default)]
    pub steps: Vec<String>,
}

impl Default for Migration {
    fn default() -> Self {
        Self {
            version: 1,
            steps: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StateVar {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub initial: Value,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogicModel {
    #[serde(default)]
    pub app_state: Vec<StateVar>,
    #[serde(default)]
    pub workflows: Vec<Workflow>,
    #[serde(default)]
    pub validations: Vec<ValidationRule>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Workflow {
    pub id: String,
    pub title: String,
    pub trigger: String,
    #[serde(default)]
    pub source_id: Option<String>,
    #[serde(default)]
    pub steps: Vec<WorkflowStep>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct WorkflowStep {
    pub op: String,
    #[serde(default)]
    pub params: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidationRule {
    pub id: String,
    pub field_id: String,
    pub rule: String,
    pub message: String,
    #[serde(default)]
    pub param: Option<Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeModel {
    #[serde(default)]
    pub capabilities: Vec<NativeCapability>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeCapability {
    pub id: String,
    pub kind: String,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub permissions: Vec<String>,
    pub reason: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct I18nModel {
    pub default_locale: String,
    pub locales: Vec<Locale>,
    pub strings: BTreeMap<String, BTreeMap<String, String>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Locale {
    pub code: String,
    pub name: String,
    pub dir: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Asset {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub size_bytes: u64,
    pub sha256: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputConfig {
    pub output_type: String,
    pub signing: String,
    #[serde(default)]
    pub report: Option<OutputReport>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputReport {
    pub artifact: String,
    pub size_bytes: u64,
    pub version_name: String,
    pub built_at: String,
    pub tested: bool,
}

impl ProjectIr {
    pub fn to_json_pretty(&self) -> Result<String, serde_json::Error> {
        serde_json::to_string_pretty(self)
    }

    /// اثر انگشت پایدار IR برای چک‌پوینت و مقایسه.
    pub fn fingerprint(&self) -> String {
        let canonical = serde_json::to_string(self).unwrap_or_default();
        let digest = Sha256::digest(canonical.as_bytes());
        digest.iter().map(|b| format!("{b:02x}")).collect()
    }

    pub fn page(&self, id: &str) -> Option<&Page> {
        self.pages.iter().find(|p| p.id == id)
    }

    pub fn node(&self, id: &str) -> Option<&Node> {
        fn walk<'a>(node: &'a Node, id: &str) -> Option<&'a Node> {
            if node.id == id {
                return Some(node);
            }
            node.children.iter().find_map(|c| walk(c, id))
        }
        self.pages.iter().find_map(|p| walk(&p.root, id))
    }

    pub fn table(&self, id: &str) -> Option<&DataTable> {
        self.data.tables.iter().find(|t| t.id == id)
    }
}

/// مجوزهای کمینه‌ی هر قابلیت نیتیو. هر انحراف (کم یا زیاد) خطای اعتبارسنجی است.
pub fn required_permissions(kind: &str) -> Option<&'static [&'static str]> {
    match kind {
        "camera" => Some(&["android.permission.CAMERA"]),
        "gallery" => Some(&["android.permission.READ_MEDIA_IMAGES"]),
        "location" => Some(&["android.permission.ACCESS_FINE_LOCATION"]),
        "notifications" => Some(&["android.permission.POST_NOTIFICATIONS"]),
        "share" => Some(&[]),
        "payment" => Some(&[]),
        "file" => Some(&[]),
        "sensor" => Some(&[]),
        _ => None,
    }
}
