//! پروژه‌های نمونه‌ی کوچک برای تست قرارداد. قالب فروشگاه در ماژول template ساخته می‌شود.

use crate::ir::*;
use serde_json::{json, Value};
use std::collections::BTreeMap;

fn node(id: &str, kind: &str, props: Value, children: Vec<Node>, events: &[(&str, &str)]) -> Node {
    Node {
        id: id.into(),
        kind: kind.into(),
        name: None,
        props: props
            .as_object()
            .map(|m| m.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
            .unwrap_or_default(),
        children,
        events: events
            .iter()
            .map(|(k, v)| ((*k).to_string(), (*v).to_string()))
            .collect(),
    }
}

fn demo_assets() -> Vec<Asset> {
    vec![
        Asset {
            id: "asset_tea".into(),
            name: "چای سیاه".into(),
            kind: "image".into(),
            path: "products/tea.png".into(),
            width: 512,
            height: 512,
            size_bytes: 127057,
            sha256: "b5970dbae9e460d112f673dc66cc96fa2da9bd38d6d315b85997102d07f28e0f".into(),
        },
        Asset {
            id: "asset_honey".into(),
            name: "عسل کوهی".into(),
            kind: "image".into(),
            path: "products/honey.png".into(),
            width: 512,
            height: 512,
            size_bytes: 153096,
            sha256: "73a7eeb2242ec97d25addd4b6bac25a4b1c137bdbfa466a3ff28e30aca9cd1b0".into(),
        },
        Asset {
            id: "asset_saffron".into(),
            name: "زعفران".into(),
            kind: "image".into(),
            path: "products/saffron.png".into(),
            width: 512,
            height: 512,
            size_bytes: 133192,
            sha256: "3efc2f88174fa91259491a223fa633505b09e05a2e88673226993124b81bdead".into(),
        },
    ]
}

fn demo_products_table() -> DataTable {
    DataTable {
        id: "t_products".into(),
        name: "products".into(),
        display_name: "کالاها".into(),
        columns: vec![
            DataColumn {
                id: "c_prod_id".into(),
                name: "id".into(),
                data_type: "text".into(),
                display_name: "شناسه".into(),
                relation_table_id: None,
            },
            DataColumn {
                id: "c_prod_name".into(),
                name: "name".into(),
                data_type: "text".into(),
                display_name: "نام".into(),
                relation_table_id: None,
            },
            DataColumn {
                id: "c_prod_price".into(),
                name: "price".into(),
                data_type: "money".into(),
                display_name: "قیمت".into(),
                relation_table_id: None,
            },
            DataColumn {
                id: "c_prod_image".into(),
                name: "image".into(),
                data_type: "text".into(),
                display_name: "تصویر".into(),
                relation_table_id: None,
            },
            DataColumn {
                id: "c_prod_desc".into(),
                name: "description".into(),
                data_type: "text".into(),
                display_name: "توضیح".into(),
                relation_table_id: None,
            },
        ],
        rows: vec![
            BTreeMap::from([
                ("id".into(), json!("prod_tea")),
                ("name".into(), json!("چای سیاه بهاره")),
                ("price".into(), json!(185000)),
                ("image".into(), json!("asset_tea")),
                ("description".into(), json!("چای تازه‌ی بهاره با عطر ملایم.")),
            ]),
            BTreeMap::from([
                ("id".into(), json!("prod_honey")),
                ("name".into(), json!("عسل کوهی")),
                ("price".into(), json!(320000)),
                ("image".into(), json!("asset_honey")),
                ("description".into(), json!("عسل طبیعی کوهستان.")),
            ]),
            BTreeMap::from([
                ("id".into(), json!("prod_saffron")),
                ("name".into(), json!("زعفران سرگل")),
                ("price".into(), json!(450000)),
                ("image".into(), json!("asset_saffron")),
                ("description".into(), json!("زعفران اصل با رنگ و عطر خوب.")),
            ]),
        ],
        migration: Migration::default(),
    }
}

fn demo_strings() -> BTreeMap<String, String> {
    let items = [
        ("app.title", "فروشگاه نمونه"),
        ("nav.home", "خانه"),
        ("nav.products", "کالاها"),
        ("home.eyebrow", "تازه رسیده"),
        ("home.title", "چای و خوراکی‌های خانه"),
        (
            "home.subtitle",
            "چای تازه، عسل کوهی و زعفران اصل؛ دم در تحویل بگیر.",
        ),
        ("home.cta", "دیدن کالاها"),
        (
            "home.promo",
            "ارسال رایگان برای سفارش‌های بالای ۵۰۰ هزار تومان",
        ),
        ("home.popular", "پرفروش‌ها"),
        ("home.seeAll", "همه‌ی کالاها"),
        ("home.contact", "فرم سفارش سریع"),
        ("products.empty", "کالایی برای نمایش نیست"),
        ("products.imageAlt", "تصویر کالا"),
        ("form.title", "سفارش"),
        ("form.heading", "اطلاعات خودت را بنویس"),
        (
            "form.desc",
            "فقط نام و شماره لازم است تا برای هماهنگی تماس بگیریم.",
        ),
        ("form.name", "نام و نام خانوادگی"),
        ("form.namePh", "مثلاً سارا محمدی"),
        ("form.phone", "شماره موبایل"),
        ("form.phonePh", "۰۹۱۲۱۲۳۴۵۶۷"),
        ("form.submit", "ثبت سفارش"),
        ("form.successTitle", "سفارش ثبت شد"),
        ("form.successToast", "سفارش‌ات گرفتیم؛ به‌زودی تماس می‌گیریم."),
    ];
    items
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect()
}

/// پروژه‌ی نمونه‌ی کوچک برای پیش‌نمایش مرحله‌ی ۰۴ تا آمدن قالب کامل فروشگاه.
pub fn preview_demo_project() -> ProjectIr {
    let root_home = node(
        "root_home",
        "Column",
        json!({"gap": "none", "background": "background"}),
        vec![
            node(
                "tb_home",
                "TopBar",
                json!({"titleKey": "app.title"}),
                vec![],
                &[],
            ),
            node(
                "home_content",
                "Column",
                json!({"padding": "lg", "gap": "lg", "scroll": true}),
                vec![
                    node(
                        "hero",
                        "Box",
                        json!({"padding": "lg", "gap": "xs", "radius": "lg", "background": "primary", "align": "start"}),
                        vec![
                            node(
                                "hero_eyebrow",
                                "Text",
                                json!({"textKey": "home.eyebrow", "fontSize": "xs", "weight": "semibold", "color": "onPrimary"}),
                                vec![],
                                &[],
                            ),
                            node(
                                "hero_title",
                                "Text",
                                json!({"textKey": "home.title", "fontSize": "xl", "weight": "bold", "color": "onPrimary"}),
                                vec![],
                                &[],
                            ),
                            node(
                                "hero_sub",
                                "Text",
                                json!({"textKey": "home.subtitle", "fontSize": "sm", "color": "onPrimary"}),
                                vec![],
                                &[],
                            ),
                            node(
                                "hero_btn",
                                "Button",
                                json!({"labelKey": "home.cta", "style": "soft", "icon": "shop"}),
                                vec![],
                                &[("tap", "wf_go_products_hero")],
                            ),
                        ],
                        &[],
                    ),
                    node(
                        "promo",
                        "Banner",
                        json!({"textKey": "home.promo", "tone": "warning"}),
                        vec![],
                        &[],
                    ),
                    node(
                        "section_title",
                        "Text",
                        json!({"textKey": "home.popular", "fontSize": "lg", "weight": "bold", "color": "ink"}),
                        vec![],
                        &[],
                    ),
                    node(
                        "product_list",
                        "List",
                        json!({"dataSource": "t_products", "emptyTextKey": "products.empty", "limit": 3}),
                        vec![node(
                            "product_card",
                            "Card",
                            json!({"padding": "sm", "gap": "sm"}),
                            vec![node(
                                "product_row",
                                "Row",
                                json!({"gap": "md", "align": "center"}),
                                vec![
                                    node(
                                        "product_img",
                                        "Image",
                                        json!({"bind": "image", "altKey": "products.imageAlt", "aspect": 1, "radius": "md", "width": 92}),
                                        vec![],
                                        &[],
                                    ),
                                    node(
                                        "product_info",
                                        "Column",
                                        json!({"gap": "xs"}),
                                        vec![
                                            node(
                                                "product_name",
                                                "Text",
                                                json!({"bind": "name", "fontSize": "md", "weight": "semibold", "color": "ink"}),
                                                vec![],
                                                &[],
                                            ),
                                            node(
                                                "product_price",
                                                "Text",
                                                json!({"bind": "price", "format": "money", "fontSize": "sm", "weight": "semibold", "color": "primary"}),
                                                vec![],
                                                &[],
                                            ),
                                        ],
                                        &[],
                                    ),
                                ],
                                &[],
                            )],
                            &[],
                        )],
                        &[("rowTap", "wf_open_product")],
                    ),
                    node(
                        "btn_products",
                        "Button",
                        json!({"labelKey": "home.seeAll", "style": "secondary", "icon": "shop", "fullWidth": true}),
                        vec![],
                        &[("tap", "wf_go_products")],
                    ),
                    node(
                        "btn_contact",
                        "Button",
                        json!({"labelKey": "home.contact", "style": "ghost", "icon": "user", "fullWidth": true}),
                        vec![],
                        &[("tap", "wf_go_form")],
                    ),
                ],
                &[],
            ),
            node(
                "nav_home",
                "BottomNav",
                json!({"tabs": [
                    {"id": "tab_home", "labelKey": "nav.home", "pageId": "page_home", "icon": "home"},
                    {"id": "tab_products", "labelKey": "nav.products", "pageId": "page_products", "icon": "shop"}
                ]}),
                vec![],
                &[],
            ),
        ],
        &[],
    );

    let root_products = node(
        "root_products",
        "Column",
        json!({"gap": "none", "background": "background"}),
        vec![
            node(
                "tb_products",
                "TopBar",
                json!({"titleKey": "nav.products", "back": true}),
                vec![],
                &[],
            ),
            node(
                "products_content",
                "Column",
                json!({"padding": "lg", "gap": "lg", "scroll": true}),
                vec![
                    node(
                        "promo_products",
                        "Banner",
                        json!({"textKey": "home.promo", "tone": "info"}),
                        vec![],
                        &[],
                    ),
                    node(
                        "product_grid",
                        "Grid",
                        json!({"dataSource": "t_products", "columns": 2, "emptyTextKey": "products.empty"}),
                        vec![node(
                            "grid_card",
                            "Card",
                            json!({"padding": "sm", "gap": "xs"}),
                            vec![
                                node(
                                    "grid_img",
                                    "Image",
                                    json!({"bind": "image", "altKey": "products.imageAlt", "aspect": 1, "radius": "md"}),
                                    vec![],
                                    &[],
                                ),
                                node(
                                    "grid_name",
                                    "Text",
                                    json!({"bind": "name", "fontSize": "sm", "weight": "semibold", "color": "ink", "maxLines": 1}),
                                    vec![],
                                    &[],
                                ),
                                node(
                                    "grid_price",
                                    "Text",
                                    json!({"bind": "price", "format": "money", "fontSize": "xs", "weight": "semibold", "color": "primary"}),
                                    vec![],
                                    &[],
                                ),
                            ],
                            &[],
                        )],
                        &[("rowTap", "wf_open_product_grid")],
                    ),
                ],
                &[],
            ),
            node(
                "nav_products",
                "BottomNav",
                json!({"tabs": [
                    {"id": "tab_home", "labelKey": "nav.home", "pageId": "page_home", "icon": "home"},
                    {"id": "tab_products", "labelKey": "nav.products", "pageId": "page_products", "icon": "shop"}
                ]}),
                vec![],
                &[],
            ),
        ],
        &[],
    );

    let root_form = node(
        "root_form",
        "Column",
        json!({"gap": "none", "background": "background"}),
        vec![
            node(
                "tb_form",
                "TopBar",
                json!({"titleKey": "form.title", "back": true}),
                vec![],
                &[],
            ),
            node(
                "form_content",
                "Column",
                json!({"padding": "lg", "gap": "lg", "scroll": true}),
                vec![
                    node(
                        "form_heading",
                        "Text",
                        json!({"textKey": "form.heading", "fontSize": "lg", "weight": "bold", "color": "ink"}),
                        vec![],
                        &[],
                    ),
                    node(
                        "form_desc",
                        "Text",
                        json!({"textKey": "form.desc", "fontSize": "sm", "color": "inkSoft"}),
                        vec![],
                        &[],
                    ),
                    node(
                        "form_demo",
                        "Form",
                        json!({"submitWorkflowId": "wf_submit", "submitLabelKey": "form.submit"}),
                        vec![
                            node(
                                "field_name",
                                "TextField",
                                json!({"labelKey": "form.name", "placeholderKey": "form.namePh", "stateKey": "formName", "keyboard": "text"}),
                                vec![],
                                &[],
                            ),
                            node(
                                "field_phone",
                                "TextField",
                                json!({"labelKey": "form.phone", "placeholderKey": "form.phonePh", "stateKey": "formPhone", "keyboard": "phone"}),
                                vec![],
                                &[],
                            ),
                        ],
                        &[],
                    ),
                    node(
                        "success_box",
                        "Box",
                        json!({"visibleWhen": {"state": "submitted", "equals": true}}),
                        vec![node(
                            "success_card",
                            "Card",
                            json!({"titleKey": "form.successTitle", "gap": "sm", "padding": "lg"}),
                            vec![node(
                                "success_text",
                                "Text",
                                json!({"textKey": "form.successToast", "fontSize": "sm", "color": "inkSoft"}),
                                vec![],
                                &[],
                            )],
                            &[],
                        )],
                        &[],
                    ),
                ],
                &[],
            ),
            node(
                "nav_form",
                "BottomNav",
                json!({"tabs": [
                    {"id": "tab_home", "labelKey": "nav.home", "pageId": "page_home", "icon": "home"},
                    {"id": "tab_products", "labelKey": "nav.products", "pageId": "page_products", "icon": "shop"}
                ]}),
                vec![],
                &[],
            ),
        ],
        &[],
    );

    let wf =
        |id: &str, title: &str, trigger: &str, source: Option<&str>, steps: Vec<WorkflowStep>| {
            Workflow {
                id: id.into(),
                title: title.into(),
                trigger: trigger.into(),
                source_id: source.map(str::to_string),
                steps,
            }
        };
    let step = |op: &str, params: Value| WorkflowStep {
        op: op.into(),
        params: params
            .as_object()
            .map(|m| m.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
            .unwrap_or_default(),
    };

    let workflows = vec![
        wf(
            "wf_go_products",
            "رفتن به کالاها",
            "tap",
            Some("btn_products"),
            vec![step("navigate", json!({"pageId": "page_products"}))],
        ),
        wf(
            "wf_go_products_hero",
            "رفتن به کالاها",
            "tap",
            Some("hero_btn"),
            vec![step("navigate", json!({"pageId": "page_products"}))],
        ),
        wf(
            "wf_go_form",
            "رفتن به فرم سفارش",
            "tap",
            Some("btn_contact"),
            vec![step("navigate", json!({"pageId": "page_form"}))],
        ),
        wf(
            "wf_open_product",
            "انتخاب کالا",
            "rowTap",
            Some("product_list"),
            vec![step("selectProduct", json!({"productId": "$row"}))],
        ),
        wf(
            "wf_open_product_grid",
            "انتخاب کالا",
            "rowTap",
            Some("product_grid"),
            vec![step("selectProduct", json!({"productId": "$row"}))],
        ),
        wf(
            "wf_submit",
            "ثبت فرم",
            "submit",
            None,
            vec![
                step("state.set", json!({"name": "submitted", "value": true})),
                step("toast", json!({"messageKey": "form.successToast"})),
            ],
        ),
    ];

    ProjectIr {
        schema_version: CURRENT_SCHEMA_VERSION,
        app: AppInfo {
            name_fa: "فروشگاه نمونه".into(),
            name_en: "Sample Shop".into(),
            package_id: "ir.andia.shop".into(),
            version_name: "1.0.0".into(),
            version_code: 1,
            start_page_id: "page_home".into(),
            icon: Some("asset_tea".into()),
            min_sdk: 26,
            target_sdk: 36,
        },
        theme: Theme::default(),
        pages: vec![
            Page {
                id: "page_home".into(),
                route: "/".into(),
                title: "خانه".into(),
                title_key: Some("nav.home".into()),
                state: vec![],
                root: root_home,
            },
            Page {
                id: "page_products".into(),
                route: "/products".into(),
                title: "کالاها".into(),
                title_key: Some("nav.products".into()),
                state: vec![],
                root: root_products,
            },
            Page {
                id: "page_form".into(),
                route: "/form".into(),
                title: "فرم سفارش".into(),
                title_key: Some("form.title".into()),
                state: vec![],
                root: root_form,
            },
        ],
        navigation: Navigation {
            start_page_id: "page_home".into(),
            tabs: vec![
                NavTab {
                    id: "tab_home".into(),
                    label_key: "nav.home".into(),
                    page_id: "page_home".into(),
                    icon: "home".into(),
                },
                NavTab {
                    id: "tab_products".into(),
                    label_key: "nav.products".into(),
                    page_id: "page_products".into(),
                    icon: "shop".into(),
                },
            ],
            drawer: vec![],
            deeplinks: vec![],
            not_found_page_id: None,
            transition: None,
        },
        data: DataModel {
            tables: vec![demo_products_table()],
        },
        logic: LogicModel {
            app_state: vec![
                StateVar {
                    id: "st_selected".into(),
                    name: "selectedProductId".into(),
                    kind: "string".into(),
                    initial: json!("prod_tea"),
                },
                StateVar {
                    id: "st_form_name".into(),
                    name: "formName".into(),
                    kind: "string".into(),
                    initial: json!(""),
                },
                StateVar {
                    id: "st_form_phone".into(),
                    name: "formPhone".into(),
                    kind: "string".into(),
                    initial: json!(""),
                },
                StateVar {
                    id: "st_submitted".into(),
                    name: "submitted".into(),
                    kind: "bool".into(),
                    initial: json!(false),
                },
            ],
            workflows,
            validations: vec![
                ValidationRule {
                    id: "val_name_required".into(),
                    field_id: "field_name".into(),
                    rule: "required".into(),
                    message: "نامت را بنویس".into(),
                    param: None,
                },
                ValidationRule {
                    id: "val_phone_required".into(),
                    field_id: "field_phone".into(),
                    rule: "required".into(),
                    message: "شماره موبایلت را بنویس".into(),
                    param: None,
                },
                ValidationRule {
                    id: "val_phone_format".into(),
                    field_id: "field_phone".into(),
                    rule: "phone".into(),
                    message: "شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود".into(),
                    param: None,
                },
            ],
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
            strings: BTreeMap::from([("fa".into(), demo_strings())]),
        },
        assets: demo_assets(),
        api: None,
        auth: None,
        custom: None,
        plugins: None,
        output: OutputConfig {
            output_type: "apk".into(),
            signing: "debug".into(),
            report: None,
        },
    }
}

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
            not_found_page_id: None,
            transition: None,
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
        api: None,
        auth: None,
        custom: None,
        plugins: None,
        output: OutputConfig {
            output_type: "apk".into(),
            signing: "debug".into(),
            report: None,
        },
    }
}
