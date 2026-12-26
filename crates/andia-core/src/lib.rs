#![forbid(unsafe_code)]

//! هسته‌ی Andia. این کتابخانه منبع حقیقت IR، Command Bus، قالب‌ها، کدجن و
//! ابزارهای بیلد مدیریت‌شده است. رابط فقط فرمان می‌فرستد و نمایش می‌دهد.

pub mod build;
pub mod codegen;
pub mod command;
pub mod doctor;
pub mod fixtures;
pub mod ir;
pub mod keychain;
pub mod migrate;
pub mod project;
pub mod signing;
pub mod template;
pub mod validation;

pub use command::{
    command_catalog, diff_ir, Actor, BehaviorAction, BusError, Checkpoint, Command, CommandBus,
    DiffEntry, ExecuteOptions, HistoryResult, LogEntry, PreviewResult, Transaction,
    TransactionResult,
};
pub use ir::{ProjectIr, CURRENT_SCHEMA_VERSION};
pub use migrate::{migrate_value, parse_and_validate, IrError};
pub use validation::{validate, validate_json_value, ValidationIssue};

/// نام دقیق محصول؛ هیچ پسوندی به آن چسبانده نمی‌شود.
pub const APP_NAME: &str = "Andia";
/// گوشه‌ی سازنده که در ابزار و خروجی‌ها ثابت است.
pub const CREATOR_CORNER: &str = "امین · تلگرام @mozrd · روبیکا @angosht0";
/// نسخه‌ی هسته.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Health {
    pub ok: bool,
    pub name: String,
    pub version: String,
    pub core_api: u32,
    pub creator: String,
}

/// پاسخ سلامت هسته برای رابط و Doctor.
pub fn health() -> Health {
    Health {
        ok: true,
        name: APP_NAME.to_string(),
        version: VERSION.to_string(),
        core_api: 1,
        creator: CREATOR_CORNER.to_string(),
    }
}
