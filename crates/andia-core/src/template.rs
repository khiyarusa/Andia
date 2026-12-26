//! قالب فروشگاه کوچک (برش اول): پنج صفحه‌ی کامل روی همان IR با داده‌ی نمونه‌ی فارسی.

use crate::ir::*;
use serde_json::{json, Value};
use std::collections::BTreeMap;

pub const SHOP_TEMPLATE_ID: &str = "shop";

fn n(id: &str, kind: &str, props: Value, children: Vec<Node>, events: &[(&str, &str)]) -> Node {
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

fn step(op: &str, params: Value) -> WorkflowStep {
    WorkflowStep {
        op: op.into(),
        params: params
            .as_object()
            .map(|m| m.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
            .unwrap_or_default(),
    }
}

fn wf(
    id: &str,
    title: &str,
    trigger: &str,
    source: Option<&str>,
    steps: Vec<WorkflowStep>,
) -> Workflow {
    Workflow {
        id: id.into(),
        title: title.into(),
        trigger: trigger.into(),
        source_id: source.map(str::to_string),
        steps,
    }
}

fn asset(id: &str, name: &str, file: &str, bytes: u64, sha: &str) -> Asset {
    Asset {
        id: id.into(),
        name: name.into(),
        kind: "image".into(),
        path: format!("products/{file}"),
        width: 512,
        height: 512,
        size_bytes: bytes,
        sha256: sha.into(),
    }
}

fn shop_assets() -> Vec<Asset> {
    vec![
        asset(
            "asset_tea",
            "چای سیاه بهاره",
            "tea.png",
            127057,
            "b5970dbae9e460d112f673dc66cc96fa2da9bd38d6d315b85997102d07f28e0f",
        ),
        asset(
            "asset_honey",
            "عسل کوهی",
            "honey.png",
            153096,
            "73a7eeb2242ec97d25addd4b6bac25a4b1c137bdbfa466a3ff28e30aca9cd1b0",
        ),
        asset(
            "asset_saffron",
            "زعفران سرگل",
            "saffron.png",
            133192,
            "3efc2f88174fa91259491a223fa633505b09e05a2e88673226993124b81bdead",
        ),
        asset(
            "asset_dates",
            "خرما",
            "dates.png",
            131394,
            "6154dd558df2c57a41bc1e7bb92e0162623355004bc22da039541ca4deb923e2",
        ),
        asset(
            "asset_pistachio",
            "پسته",
            "pistachio.png",
            129915,
            "638951d9d906253a34d68a871eb84750a56cd7a29dce983f3a1a7fdce8d04099",
        ),
        asset(
            "asset_coffee",
            "قهوه",
            "coffee.png",
            133314,
            "6192e1e56c6a2915602c587cd71a5a721bc38cde38f302d7c650ecfef329747b",
        ),
    ]
}

fn products_table() -> DataTable {
    let col = |id: &str, name: &str, ty: &str, display: &str| DataColumn {
        id: id.into(),
        name: name.into(),
        data_type: ty.into(),
        display_name: display.into(),
        relation_table_id: None,
    };
    let row = |id: &str, name: &str, price: i64, image: &str, desc: &str| {
        BTreeMap::from([
            ("id".to_string(), json!(id)),
            ("name".to_string(), json!(name)),
            ("price".to_string(), json!(price)),
            ("image".to_string(), json!(image)),
            ("description".to_string(), json!(desc)),
        ])
    };
    DataTable {
        id: "t_products".into(),
        name: "products".into(),
        display_name: "کالاها".into(),
        columns: vec![
            col("c_prod_id", "id", "text", "شناسه"),
            col("c_prod_name", "name", "text", "نام کالا"),
            col("c_prod_price", "price", "money", "قیمت"),
            col("c_prod_image", "image", "text", "تصویر"),
            col("c_prod_desc", "description", "text", "توضیح"),
        ],
        rows: vec![
            row(
                "prod_tea",
                "چای سیاه بهاره",
                185_000,
                "asset_tea",
                "چای تازه‌ی بهاره با عطر ملایم و رنگ کهربایی؛ ۲۵۰ گرم.",
            ),
            row(
                "prod_honey",
                "عسل کوهی",
                320_000,
                "asset_honey",
                "عسل طبیعی کوهستان با طعم گرم و غلیظ؛ ۵۰۰ گرم.",
            ),
            row(
                "prod_saffron",
                "زعفران سرگل",
                450_000,
                "asset_saffron",
                "زعفران اصل با پرچم بلند و عطر خوب؛ ۲ گرم.",
            ),
            row(
                "prod_dates",
                "خرمای مضافتی",
                240_000,
                "asset_dates",
                "خرمای تازه و نرم، مناسب عصرانه و پذیرایی؛ ۶۰۰ گرم.",
            ),
            row(
                "prod_pistachio",
                "پسته‌ی اکبری",
                390_000,
                "asset_pistachio",
                "پسته‌ی بوداده و شورِ ملایم؛ ۳۰۰ گرم.",
            ),
            row(
                "prod_coffee",
                "قهوه‌ی آسیاب‌شده",
                295_000,
                "asset_coffee",
                "قهوه‌ی تازه‌آسیاب با ترکیب عربیکا؛ ۲۵۰ گرم.",
            ),
        ],
        migration: Migration::default(),
    }
}

fn orders_table() -> DataTable {
    let col = |id: &str, name: &str, ty: &str, display: &str| DataColumn {
        id: id.into(),
        name: name.into(),
        data_type: ty.into(),
        display_name: display.into(),
        relation_table_id: None,
    };
    DataTable {
        id: "t_orders".into(),
        name: "orders".into(),
        display_name: "سفارش‌ها".into(),
        columns: vec![
            col("c_order_id", "id", "text", "شناسه"),
            col("c_order_customer", "customer", "text", "مشتری"),
            col("c_order_phone", "phone", "text", "موبایل"),
            col("c_order_address", "address", "text", "نشانی"),
            col("c_order_note", "note", "text", "یادداشت"),
            col("c_order_total", "total", "money", "جمع"),
            col("c_order_date", "createdAt", "date", "تاریخ"),
        ],
        rows: vec![],
        migration: Migration::default(),
    }
}

fn strings() -> BTreeMap<String, String> {
    let items = [
        ("app.title", "فروشگاه نمونه"),
        ("nav.home", "خانه"),
        ("nav.products", "کالاها"),
        ("nav.cart", "سبد"),
        ("nav.orders", "سفارش‌ها"),
        ("common.nav", "ناوبری برنامه"),
        ("common.back", "برگشت"),
        ("home.eyebrow", "تازه رسیده"),
        ("home.title", "چای و خوراکی‌های خانه"),
        (
            "home.subtitle",
            "چای تازه، عسل کوهی و زعفران اصل؛ دم در تحویل بگیر.",
        ),
        ("home.cta", "دیدن کالاها"),
        ("home.promo", "سفارش‌های بالای ۵۰۰ هزار تومان رایگان می‌رسد."),
        ("home.popular", "پرفروش‌ها"),
        ("home.seeAll", "همه‌ی کالاها"),
        ("home.badgeFresh", "تازه رسیده"),
        ("home.badgeBest", "پرفروش"),
        ("home.badgeFast", "ارسال سریع"),
        ("products.title", "کالاها"),
        ("products.empty", "کالایی برای نمایش نیست"),
        ("products.imageAlt", "تصویر کالا"),
        ("products.count", "۶ کالای خانه‌ساز"),
        ("product.detailTitle", "جزئیات کالا"),
        ("product.add", "افزودن به سبد"),
        ("product.viewCart", "دیدن سبد"),
        ("product.fresh", "تازه"),
        ("product.guarantee", "ضمانت تازگی و مرجوعی تا ۲۴ ساعت"),
        ("cart.title", "سبد خرید"),
        ("cart.empty", "سبدت هنوز خالی است"),
        ("cart.total", "جمع سفارش"),
        ("cart.checkout", "ادامه‌ی سفارش"),
        ("cart.added", "به سبد اضافه شد"),
        ("cart.viewProducts", "دیدن کالاها"),
        ("order.title", "ثبت سفارش"),
        ("order.heading", "اطلاعات تحویل"),
        (
            "order.desc",
            "نام و شماره‌ات را بنویس تا برای هماهنگی ارسال تماس بگیریم.",
        ),
        ("order.name", "نام و نام خانوادگی"),
        ("order.namePh", "مثلاً سارا محمدی"),
        ("order.phone", "شماره موبایل"),
        ("order.phonePh", "۰۹۱۲۱۲۳۴۵۶۷"),
        ("order.address", "نشانی کامل"),
        ("order.addressPh", "شهر، خیابان، کوچه، پلاک و واحد"),
        ("order.delivery", "روش تحویل"),
        ("order.deliveryNormal", "معمولی (۲ تا ۳ روز)"),
        ("order.deliveryExpress", "فوری (امروز)"),
        ("order.note", "توضیح اضافه"),
        ("order.notePh", "مثلاً زنگ نزنید، خودم تحویل می‌گیرم"),
        ("order.submit", "ثبت سفارش"),
        ("order.success", "سفارش ثبت شد"),
        ("order.successTitle", "سفارش ثبت شد"),
        (
            "order.successText",
            "سفارش‌ات را گرفتیم؛ به‌زودی برای هماهنگی ارسال تماس می‌گیریم.",
        ),
        ("order.backHome", "بازگشت به فروشگاه"),
        ("order.errName", "نام و نام خانوادگی‌ات را بنویس."),
        ("order.errNameShort", "نامت را کامل‌تر بنویس."),
        ("order.errPhone", "شماره موبایلت را بنویس."),
        (
            "order.errPhoneFormat",
            "شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.",
        ),
        ("order.errAddress", "نشانی کامل را بنویس."),
        (
            "order.errAddressShort",
            "نشانی را کامل‌تر بنویس تا بسته گم نشود.",
        ),
        ("state.error", "داده‌ها نیامدند"),
        ("state.errorHint", "اتصال را بررسی کن و دوباره تلاش کن."),
        ("state.retry", "تلاش دوباره"),
    ];
    items
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect()
}

fn product_template(prefix: &str, compact: bool) -> Node {
    let img_props = if compact {
        json!({"bind": "image", "altKey": "products.imageAlt", "aspect": 1, "radius": "md"})
    } else {
        json!({"bind": "image", "altKey": "products.imageAlt", "aspect": 1, "radius": "md", "width": 104})
    };
    if compact {
        n(
            &format!("{prefix}_card"),
            "Card",
            json!({"padding": "sm", "gap": "xs"}),
            vec![
                n(&format!("{prefix}_img"), "Image", img_props, vec![], &[]),
                n(
                    &format!("{prefix}_name"),
                    "Text",
                    json!({"bind": "name", "fontSize": "sm", "weight": "semibold", "color": "ink", "maxLines": 1}),
                    vec![],
                    &[],
                ),
                n(
                    &format!("{prefix}_price"),
                    "Text",
                    json!({"bind": "price", "format": "money", "fontSize": "sm", "weight": "semibold", "color": "primary"}),
                    vec![],
                    &[],
                ),
            ],
            &[],
        )
    } else {
        n(
            &format!("{prefix}_card"),
            "Card",
            json!({"padding": "sm", "gap": "sm"}),
            vec![n(
                &format!("{prefix}_row"),
                "Row",
                json!({"gap": "md", "align": "center"}),
                vec![
                    n(&format!("{prefix}_img"), "Image", img_props, vec![], &[]),
                    n(
                        &format!("{prefix}_info"),
                        "Column",
                        json!({"gap": "xs"}),
                        vec![
                            n(
                                &format!("{prefix}_name"),
                                "Text",
                                json!({"bind": "name", "fontSize": "md", "weight": "semibold", "color": "ink"}),
                                vec![],
                                &[],
                            ),
                            n(
                                &format!("{prefix}_price"),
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
        )
    }
}

fn bottom_nav(id: &str) -> Node {
    n(
        id,
        "BottomNav",
        json!({"tabs": [
            {"id": "tab_home", "labelKey": "nav.home", "pageId": "page_home", "icon": "home"},
            {"id": "tab_products", "labelKey": "nav.products", "pageId": "page_products", "icon": "shop"},
            {"id": "tab_cart", "labelKey": "nav.cart", "pageId": "page_cart", "icon": "cart"}
        ]}),
        vec![],
        &[],
    )
}

/// ساخت قالب کامل فروشگاه کوچک. قطعی است و هر بار همان IR را می‌دهد.
pub fn shop_template() -> ProjectIr {
    let root_home = n(
        "root_home",
        "Column",
        json!({"gap": "none", "background": "background"}),
        vec![
            n(
                "tb_home",
                "TopBar",
                json!({"titleKey": "app.title"}),
                vec![],
                &[],
            ),
            n(
                "home_content",
                "Column",
                json!({"padding": "lg", "gap": "lg", "scroll": true}),
                vec![
                    n(
                        "hero",
                        "Box",
                        json!({"padding": "lg", "gap": "sm", "radius": "lg", "background": "primary", "align": "start"}),
                        vec![
                            n(
                                "hero_eyebrow",
                                "Text",
                                json!({"textKey": "home.eyebrow", "fontSize": "xs", "weight": "semibold", "color": "onPrimary"}),
                                vec![],
                                &[],
                            ),
                            n(
                                "hero_title",
                                "Text",
                                json!({"textKey": "home.title", "fontSize": "xl", "weight": "bold", "color": "onPrimary"}),
                                vec![],
                                &[],
                            ),
                            n(
                                "hero_sub",
                                "Text",
                                json!({"textKey": "home.subtitle", "fontSize": "sm", "color": "onPrimary"}),
                                vec![],
                                &[],
                            ),
                            n(
                                "hero_btn",
                                "Button",
                                json!({"labelKey": "home.cta", "style": "soft", "icon": "shop"}),
                                vec![],
                                &[("tap", "wf_go_products_hero")],
                            ),
                        ],
                        &[],
                    ),
                    n(
                        "promo",
                        "Banner",
                        json!({"textKey": "home.promo", "tone": "warning"}),
                        vec![],
                        &[],
                    ),
                    n(
                        "home_badges",
                        "Row",
                        json!({"gap": "sm", "align": "center"}),
                        vec![
                            n(
                                "badge_fresh",
                                "Badge",
                                json!({"labelKey": "home.badgeFresh", "tone": "accent"}),
                                vec![],
                                &[],
                            ),
                            n(
                                "badge_best",
                                "Badge",
                                json!({"labelKey": "home.badgeBest", "tone": "primary"}),
                                vec![],
                                &[],
                            ),
                            n(
                                "badge_fast",
                                "Badge",
                                json!({"labelKey": "home.badgeFast", "tone": "success"}),
                                vec![],
                                &[],
                            ),
                        ],
                        &[],
                    ),
                    n(
                        "section_title",
                        "Text",
                        json!({"textKey": "home.popular", "fontSize": "lg", "weight": "bold", "color": "ink"}),
                        vec![],
                        &[],
                    ),
                    n(
                        "product_list",
                        "List",
                        json!({"dataSource": "t_products", "emptyTextKey": "products.empty", "limit": 4}),
                        vec![product_template("list", false)],
                        &[("rowTap", "wf_open_product")],
                    ),
                    n(
                        "btn_products",
                        "Button",
                        json!({"labelKey": "home.seeAll", "style": "secondary", "icon": "shop", "fullWidth": true}),
                        vec![],
                        &[("tap", "wf_go_products")],
                    ),
                ],
                &[],
            ),
            bottom_nav("nav_home"),
        ],
        &[],
    );

    let root_products = n(
        "root_products",
        "Column",
        json!({"gap": "none", "background": "background"}),
        vec![
            n(
                "tb_products",
                "TopBar",
                json!({"titleKey": "products.title"}),
                vec![],
                &[],
            ),
            n(
                "products_content",
                "Column",
                json!({"padding": "lg", "gap": "md", "scroll": true}),
                vec![
                    n(
                        "products_count",
                        "Text",
                        json!({"textKey": "products.count", "fontSize": "sm", "color": "inkSoft"}),
                        vec![],
                        &[],
                    ),
                    n(
                        "promo_products",
                        "Banner",
                        json!({"textKey": "home.promo", "tone": "info"}),
                        vec![],
                        &[],
                    ),
                    n(
                        "product_grid",
                        "Grid",
                        json!({"dataSource": "t_products", "columns": 2, "emptyTextKey": "products.empty"}),
                        vec![product_template("grid", true)],
                        &[("rowTap", "wf_open_product_grid")],
                    ),
                ],
                &[],
            ),
            bottom_nav("nav_products"),
        ],
        &[],
    );

    let root_product = n(
        "root_product",
        "Column",
        json!({"gap": "none", "background": "background"}),
        vec![
            n(
                "tb_product",
                "TopBar",
                json!({"titleKey": "product.detailTitle", "back": true}),
                vec![],
                &[],
            ),
            n(
                "product_content",
                "Column",
                json!({"padding": "lg", "gap": "md", "scroll": true}),
                vec![
                    n(
                        "detail_image",
                        "Image",
                        json!({"bind": "image", "dataSource": "t_products", "itemState": "selectedProductId", "altKey": "products.imageAlt", "aspect": 1.25, "radius": "lg"}),
                        vec![],
                        &[],
                    ),
                    n(
                        "detail_head",
                        "Row",
                        json!({"gap": "sm", "align": "center"}),
                        vec![
                            n(
                                "detail_name",
                                "Text",
                                json!({"bind": "name", "dataSource": "t_products", "itemState": "selectedProductId", "fontSize": "lg", "weight": "bold", "color": "ink"}),
                                vec![],
                                &[],
                            ),
                            n(
                                "detail_badge",
                                "Badge",
                                json!({"labelKey": "product.fresh", "tone": "success"}),
                                vec![],
                                &[],
                            ),
                        ],
                        &[],
                    ),
                    n(
                        "detail_price",
                        "Text",
                        json!({"bind": "price", "dataSource": "t_products", "itemState": "selectedProductId", "format": "money", "fontSize": "xl", "weight": "bold", "color": "primary"}),
                        vec![],
                        &[],
                    ),
                    n(
                        "detail_desc",
                        "Text",
                        json!({"bind": "description", "dataSource": "t_products", "itemState": "selectedProductId", "fontSize": "sm", "color": "inkSoft"}),
                        vec![],
                        &[],
                    ),
                    n(
                        "detail_divider",
                        "Divider",
                        json!({"color": "outline", "thickness": 1}),
                        vec![],
                        &[],
                    ),
                    n(
                        "detail_guarantee",
                        "Banner",
                        json!({"textKey": "product.guarantee", "tone": "success"}),
                        vec![],
                        &[],
                    ),
                    n(
                        "btn_add_cart",
                        "Button",
                        json!({"labelKey": "product.add", "style": "primary", "icon": "cart", "fullWidth": true}),
                        vec![],
                        &[("tap", "wf_add_to_cart")],
                    ),
                    n(
                        "btn_view_cart",
                        "Button",
                        json!({"labelKey": "product.viewCart", "style": "secondary", "icon": "cart", "fullWidth": true}),
                        vec![],
                        &[("tap", "wf_go_cart")],
                    ),
                ],
                &[],
            ),
        ],
        &[],
    );

    let root_cart = n(
        "root_cart",
        "Column",
        json!({"gap": "none", "background": "background"}),
        vec![
            n(
                "tb_cart",
                "TopBar",
                json!({"titleKey": "cart.title"}),
                vec![],
                &[],
            ),
            n(
                "cart_content",
                "Column",
                json!({"padding": "lg", "gap": "md", "scroll": true}),
                vec![
                    n(
                        "cart_box",
                        "Cart",
                        json!({
                            "emptyTextKey": "cart.empty",
                            "totalLabelKey": "cart.total",
                            "checkoutLabelKey": "cart.checkout",
                            "checkoutWorkflowId": "wf_go_order"
                        }),
                        vec![],
                        &[],
                    ),
                    n(
                        "cart_note",
                        "Banner",
                        json!({"textKey": "product.guarantee", "tone": "success"}),
                        vec![],
                        &[],
                    ),
                    n(
                        "btn_cart_products",
                        "Button",
                        json!({"labelKey": "cart.viewProducts", "style": "secondary", "icon": "shop", "fullWidth": true}),
                        vec![],
                        &[("tap", "wf_go_products_cart")],
                    ),
                ],
                &[],
            ),
            bottom_nav("nav_cart"),
        ],
        &[],
    );

    let root_order = n(
        "root_order",
        "Column",
        json!({"gap": "none", "background": "background"}),
        vec![
            n(
                "tb_order",
                "TopBar",
                json!({"titleKey": "order.title", "back": true}),
                vec![],
                &[],
            ),
            n(
                "order_content",
                "Column",
                json!({"padding": "lg", "gap": "md", "scroll": true}),
                vec![
                    n(
                        "order_heading",
                        "Text",
                        json!({"textKey": "order.heading", "fontSize": "lg", "weight": "bold", "color": "ink", "visibleWhen": {"state": "orderPlaced", "equals": false}}),
                        vec![],
                        &[],
                    ),
                    n(
                        "order_desc",
                        "Text",
                        json!({"textKey": "order.desc", "fontSize": "sm", "color": "inkSoft", "visibleWhen": {"state": "orderPlaced", "equals": false}}),
                        vec![],
                        &[],
                    ),
                    n(
                        "order_summary",
                        "Cart",
                        json!({
                            "titleKey": "cart.title",
                            "emptyTextKey": "cart.empty",
                            "totalLabelKey": "cart.total",
                            "visibleWhen": {"state": "orderPlaced", "equals": false}
                        }),
                        vec![],
                        &[],
                    ),
                    n(
                        "order_form",
                        "Form",
                        json!({
                            "submitWorkflowId": "wf_submit_order",
                            "submitLabelKey": "order.submit",
                            "visibleWhen": {"state": "orderPlaced", "equals": false}
                        }),
                        vec![
                            n(
                                "field_order_name",
                                "TextField",
                                json!({"labelKey": "order.name", "placeholderKey": "order.namePh", "stateKey": "orderName", "keyboard": "text"}),
                                vec![],
                                &[],
                            ),
                            n(
                                "field_order_phone",
                                "TextField",
                                json!({"labelKey": "order.phone", "placeholderKey": "order.phonePh", "stateKey": "orderPhone", "keyboard": "phone"}),
                                vec![],
                                &[],
                            ),
                            n(
                                "field_order_address",
                                "TextField",
                                json!({"labelKey": "order.address", "placeholderKey": "order.addressPh", "stateKey": "orderAddress", "keyboard": "text"}),
                                vec![],
                                &[],
                            ),
                            n(
                                "field_order_delivery",
                                "Select",
                                json!({
                                    "labelKey": "order.delivery",
                                    "stateKey": "deliveryMethod",
                                    "options": [
                                        {"value": "normal", "labelKey": "order.deliveryNormal"},
                                        {"value": "express", "labelKey": "order.deliveryExpress"}
                                    ]
                                }),
                                vec![],
                                &[],
                            ),
                            n(
                                "field_order_note",
                                "TextField",
                                json!({"labelKey": "order.note", "placeholderKey": "order.notePh", "stateKey": "orderNote", "keyboard": "text"}),
                                vec![],
                                &[],
                            ),
                        ],
                        &[],
                    ),
                    n(
                        "order_success_box",
                        "Box",
                        json!({"visibleWhen": {"state": "orderPlaced", "equals": true}}),
                        vec![n(
                            "order_success_card",
                            "Card",
                            json!({"titleKey": "order.successTitle", "padding": "xl", "gap": "md", "background": "successSoft"}),
                            vec![
                                n(
                                    "order_success_text",
                                    "Text",
                                    json!({"textKey": "order.successText", "fontSize": "sm", "color": "ink", "align": "center"}),
                                    vec![],
                                    &[],
                                ),
                                n(
                                    "btn_order_home",
                                    "Button",
                                    json!({"labelKey": "order.backHome", "style": "primary", "icon": "home", "fullWidth": true}),
                                    vec![],
                                    &[("tap", "wf_order_done")],
                                ),
                            ],
                            &[],
                        )],
                        &[],
                    ),
                ],
                &[],
            ),
        ],
        &[],
    );

    let workflows = vec![
        wf(
            "wf_go_products",
            "رفتن به فهرست کالاها",
            "tap",
            Some("btn_products"),
            vec![step("navigate", json!({"pageId": "page_products"}))],
        ),
        wf(
            "wf_go_products_hero",
            "رفتن به فهرست کالاها",
            "tap",
            Some("hero_btn"),
            vec![step("navigate", json!({"pageId": "page_products"}))],
        ),
        wf(
            "wf_go_products_cart",
            "رفتن به فهرست کالاها",
            "tap",
            Some("btn_cart_products"),
            vec![step("navigate", json!({"pageId": "page_products"}))],
        ),
        wf(
            "wf_open_product",
            "دیدن جزئیات کالا",
            "rowTap",
            Some("product_list"),
            vec![
                step("selectProduct", json!({"productId": "$row"})),
                step("navigate", json!({"pageId": "page_product"})),
            ],
        ),
        wf(
            "wf_open_product_grid",
            "دیدن جزئیات کالا",
            "rowTap",
            Some("product_grid"),
            vec![
                step("selectProduct", json!({"productId": "$row"})),
                step("navigate", json!({"pageId": "page_product"})),
            ],
        ),
        wf(
            "wf_add_to_cart",
            "افزودن کالا به سبد",
            "tap",
            Some("btn_add_cart"),
            vec![
                step("cart.add", json!({})),
                step("toast", json!({"messageKey": "cart.added"})),
            ],
        ),
        wf(
            "wf_go_cart",
            "رفتن به سبد خرید",
            "tap",
            Some("btn_view_cart"),
            vec![step("navigate", json!({"pageId": "page_cart"}))],
        ),
        wf(
            "wf_go_order",
            "رفتن به فرم سفارش",
            "init",
            None,
            vec![step("navigate", json!({"pageId": "page_order"}))],
        ),
        wf(
            "wf_submit_order",
            "ثبت سفارش",
            "submit",
            None,
            vec![step("order.submit", json!({"formId": "order_form"}))],
        ),
        wf(
            "wf_order_done",
            "بازگشت به خانه",
            "tap",
            Some("btn_order_home"),
            vec![
                step("state.set", json!({"name": "orderPlaced", "value": false})),
                step("state.set", json!({"name": "orderName", "value": ""})),
                step("state.set", json!({"name": "orderPhone", "value": ""})),
                step("state.set", json!({"name": "orderAddress", "value": ""})),
                step("state.set", json!({"name": "orderNote", "value": ""})),
                step("navigate", json!({"pageId": "page_home"})),
            ],
        ),
    ];

    let app_state = vec![
        StateVar {
            id: "st_selected".into(),
            name: "selectedProductId".into(),
            kind: "string".into(),
            initial: json!("prod_tea"),
        },
        StateVar {
            id: "st_cart".into(),
            name: "cartItems".into(),
            kind: "list".into(),
            initial: json!([]),
        },
        StateVar {
            id: "st_order_name".into(),
            name: "orderName".into(),
            kind: "string".into(),
            initial: json!(""),
        },
        StateVar {
            id: "st_order_phone".into(),
            name: "orderPhone".into(),
            kind: "string".into(),
            initial: json!(""),
        },
        StateVar {
            id: "st_order_address".into(),
            name: "orderAddress".into(),
            kind: "string".into(),
            initial: json!(""),
        },
        StateVar {
            id: "st_order_note".into(),
            name: "orderNote".into(),
            kind: "string".into(),
            initial: json!(""),
        },
        StateVar {
            id: "st_delivery".into(),
            name: "deliveryMethod".into(),
            kind: "string".into(),
            initial: json!("normal"),
        },
        StateVar {
            id: "st_order_placed".into(),
            name: "orderPlaced".into(),
            kind: "bool".into(),
            initial: json!(false),
        },
    ];

    let validations = vec![
        ValidationRule {
            id: "val_order_name_req".into(),
            field_id: "field_order_name".into(),
            rule: "required".into(),
            message: "نام و نام خانوادگی‌ات را بنویس.".into(),
            param: None,
        },
        ValidationRule {
            id: "val_order_name_min".into(),
            field_id: "field_order_name".into(),
            rule: "minLength".into(),
            message: "نامت را کامل‌تر بنویس.".into(),
            param: Some(json!(3)),
        },
        ValidationRule {
            id: "val_order_phone_req".into(),
            field_id: "field_order_phone".into(),
            rule: "required".into(),
            message: "شماره موبایلت را بنویس.".into(),
            param: None,
        },
        ValidationRule {
            id: "val_order_phone_fmt".into(),
            field_id: "field_order_phone".into(),
            rule: "phone".into(),
            message: "شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.".into(),
            param: None,
        },
        ValidationRule {
            id: "val_order_address_req".into(),
            field_id: "field_order_address".into(),
            rule: "required".into(),
            message: "نشانی کامل را بنویس.".into(),
            param: None,
        },
        ValidationRule {
            id: "val_order_address_min".into(),
            field_id: "field_order_address".into(),
            rule: "minLength".into(),
            message: "نشانی را کامل‌تر بنویس تا بسته گم نشود.".into(),
            param: Some(json!(10)),
        },
    ];

    let tabs = vec![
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
        NavTab {
            id: "tab_cart".into(),
            label_key: "nav.cart".into(),
            page_id: "page_cart".into(),
            icon: "cart".into(),
        },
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
                title_key: Some("products.title".into()),
                state: vec![],
                root: root_products,
            },
            Page {
                id: "page_product".into(),
                route: "/product".into(),
                title: "جزئیات کالا".into(),
                title_key: Some("product.detailTitle".into()),
                state: vec![],
                root: root_product,
            },
            Page {
                id: "page_cart".into(),
                route: "/cart".into(),
                title: "سبد خرید".into(),
                title_key: Some("cart.title".into()),
                state: vec![],
                root: root_cart,
            },
            Page {
                id: "page_order".into(),
                route: "/order".into(),
                title: "ثبت سفارش".into(),
                title_key: Some("order.title".into()),
                state: vec![],
                root: root_order,
            },
        ],
        navigation: Navigation {
            start_page_id: "page_home".into(),
            tabs,
            drawer: vec![],
            deeplinks: vec![],
            not_found_page_id: None,
            transition: None,
        },
        data: DataModel {
            tables: vec![products_table(), orders_table()],
        },
        logic: LogicModel {
            app_state,
            workflows,
            validations,
        },
        native: NativeModel {
            capabilities: vec![NativeCapability {
                id: "cap_share".into(),
                kind: "share".into(),
                enabled: true,
                permissions: vec![],
                reason: "برای فرستادن لینک کالا به دوستان".into(),
            }],
        },
        i18n: I18nModel {
            default_locale: "fa".into(),
            locales: vec![Locale {
                code: "fa".into(),
                name: "فارسی".into(),
                dir: "rtl".into(),
            }],
            strings: BTreeMap::from([("fa".into(), strings())]),
        },
        assets: shop_assets(),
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
