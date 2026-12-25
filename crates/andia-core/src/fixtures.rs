//! پروژه‌های نمونه‌ی کوچک برای تست قرارداد. قالب فروشگاه در ماژول template ساخته می‌شود.

use crate::ir::*;
use serde_json::json;
use std::collections::BTreeMap;

pub fn minimal_project() -> ProjectIr {
    let mut fa = BTreeMap::new();
    fa.insert("nav.home".into(), "خانه".into());
    fa.insert("home.title".into(), "سلام".into());
    fa.insert("home.cta".into(), "برو".into());

    ProjectIr {
        schema_version: CURRENT_SCHEMA_VERSION,
        app: AppInfo {
            name_fa: "برنامه‌ی نمونه".into(),
            name_en: "Sample".into(),
            package_id: "ir.andia.sample".into(),
            version_name: "1.0.0".into(),
            version_code: 1,
            start_page_id: "page_home".into(),
            icon: None,
            min_sdk: 26,
            target_sdk: 36,
        },
        theme: Theme::default(),
        pages: vec![Page {
            id: "page_home".into(),
            route: "/".into(),
            title: "خانه".into(),
            title_key: Some("nav.home".into()),
            state: vec![],
            root: Node {
                id: "root_home".into(),
                kind: "Column".into(),
                name: Some("ریشه".into()),
                props: BTreeMap::from([
                    ("padding".into(), json!("lg")),
                    ("gap".into(), json!("md")),
                    ("background".into(), json!("background")),
                ]),
                children: vec![
                    Node {
                        id: "txt_title".into(),
                        kind: "Text".into(),
                        name: Some("عنوان".into()),
                        props: BTreeMap::from([
                            ("textKey".into(), json!("home.title")),
                            ("fontSize".into(), json!("xl")),
                            ("weight".into(), json!("bold")),
                            ("color".into(), json!("ink")),
                        ]),
                        children: vec![],
                        events: BTreeMap::new(),
                    },
                    Node {
                        id: "btn_go".into(),
                        kind: "Button".into(),
                        name: Some("دکمه".into()),
                        props: BTreeMap::from([
                            ("labelKey".into(), json!("home.cta")),
                            ("style".into(), json!("primary")),
                        ]),
                        children: vec![],
                        events: BTreeMap::from([("tap".into(), "wf_go".into())]),
                    },
                ],
                events: BTreeMap::new(),
            },
        }],
        navigation: Navigation {
            start_page_id: "page_home".into(),
            tabs: vec![NavTab {
                id: "tab_home".into(),
                label_key: "nav.home".into(),
                page_id: "page_home".into(),
                icon: "home".into(),
            }],
            drawer: vec![],
            deeplinks: vec![],
        },
        data: DataModel { tables: vec![] },
        logic: LogicModel {
            app_state: vec![],
            workflows: vec![Workflow {
                id: "wf_go".into(),
                title: "رفتن به خانه".into(),
                trigger: "tap".into(),
                source_id: Some("btn_go".into()),
                steps: vec![WorkflowStep {
                    op: "navigate".into(),
                    params: BTreeMap::from([("pageId".into(), json!("page_home"))]),
                }],
            }],
            validations: vec![],
        },
        native: NativeModel {
            capabilities: vec![],
        },
        i18n: I18nModel {
            default_locale: "fa".into(),
            locales: vec![Locale {
                code: "fa".into(),
                name: "فارسی".into(),
                dir: "rtl".into(),
            }],
            strings: BTreeMap::from([("fa".into(), fa)]),
        },
        assets: vec![],
        output: OutputConfig {
            output_type: "apk".into(),
            signing: "debug".into(),
            report: None,
        },
    }
}
