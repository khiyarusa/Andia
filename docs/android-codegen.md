# کدجن Kotlin/Compose و پروژه‌ی Gradle (مرحله‌ی ۰۸)

`crates/andia-core/src/codegen.rs` از IR معتبر یک پروژه‌ی کامل Gradle می‌سازد. خروجی قطعی است: یک IR یکسان همیشه بایت‌به‌بایت همان فایل‌ها را می‌دهد.

## ساختار خروجی

- ریشه: `settings.gradle.kts`، `build.gradle.kts`، `gradle.properties`، `gradle/libs.versions.toml`، `gradle/wrapper/gradle-wrapper.properties`، `README.md`
- ماژول `app`: `app/build.gradle.kts`، `AndroidManifest.xml` (مجوزها دقیقاً از قابلیت‌های IR)، `res/values/strings.xml`، `themes.xml`، `colors.xml`، فونت Vazirmatn، تصاویر کالا، آیکون adaptive
- بسته‌ی `ir.andia.shop.generated`:
  - `Theme.kt`: پالت روشن/تاریک از توکن‌های IR، فونت Vazirmatn، جهت RTL، Typography
  - `Icons.kt`: آیکون‌های برداری ImageVector بدون کتابخانه‌ی سنگین آیکون
  - `Data.kt`: مدل‌های داده از جدول‌های IR + داده‌ی نمونه + نقشه‌ی تصاویر
  - `AppState.kt`: استیت برنامه، ناوبری، سبد، فرم‌ها، اعتبارسنجی‌های تولیدشده و متدهای ورک‌فلو (هر ورک‌فلو یک متد خوانا)
  - `Components.kt`: دکمه، ورودی، انتخاب‌گر، نوار بالا، ناوبری پایین، بنر، نشان، تصویر، سبد خرید، حالت خالی و توست
  - `Screens.kt`: یک Composable برای هر صفحه (`HomeScreen`، `ProductsScreen`، `ProductScreen`، `CartScreen`، `OrderScreen`)
  - `AndiaApp.kt` و `MainActivity.kt`: ریشه‌ی اپ، BackHandler، safe-area و جهت RTL
- `app/src/main/java/ir/andia/shop/custom/`: کد دست‌نویس کاربر؛ بازتولید کد این پوشه را پاک یا بازنویسی نمی‌کند.
- `app/src/main/java/ir/andia/shop/custom/CustomCode.kt` فقط در اولین تولید ساخته می‌شود و بعد از آن دست‌نخورده می‌ماند.

## قواعد کدجن

- هر گره‌ی IR با `Modifier.testTag("<node-id>")` به کد معادل تبدیل می‌شود تا جزء گم یا اضافه ممکن نباشد؛ تست Rust همه‌ی شناسه‌ها را در کد خروجی بررسی می‌کند.
- متن‌ها از `strings.xml` می‌آیند؛ هیچ متن نمایشی هاردکد در Composable نیست جز پیام‌های اعتبارسنجی که از IR می‌آیند.
- فاصله‌ی نام‌های منبع (مثل `home.badgeFresh`) به نام معتبر اندروید (`home_badgefresh`) نگاشت می‌شود.
- `visibleWhen` به `if` واقعی Kotlin تبدیل می‌شود؛ `Form` اعتبارسنجی مستقیم تولیدشده دارد و بعد ورک‌فلو‌ی ارسال را صدا می‌زند.
- `List` و `Grid` با `forEach`/`chunked` و Row/Column وزن‌دار ساخته می‌شوند (بدون LazyGrid تودرتو و بدون مشکل ارتفاع بی‌نهایت).
- خروجی هیچ WebView، ران‌تایم مفسر، فایل IR در APK یا کتابخانه‌ی سنگین ندارد.

## نسخه‌های قفل‌شده (جزئیات در سند ۰۹)

Gradle 9.8.1، AGP 9.5.3 (حداکثر API 37)، Kotlin/Compose plugin 2.5.0، Compose BOM 2026.12.00، activity-compose 1.13.1، JDK 17، compileSdk 37.2 (به‌خاطر الزام متادیتای AAR کامپوز ۱.۱۳.۱)، minSdk 26، targetSdk 36 و Build Tools 36.0.0.

## تست و بیلد

- `crates/andia-core/tests/codegen.rs`: قطعی بودن بایت‌به‌بایت، وجود همه‌ی صفحه‌ها و اجزا، قفل نسخه‌ها، مانیفست کمینه، نبود راز/WebView/مفسر، حفظ کد دست‌نویس، رد IR نامعتبر.
- CI (`android build`): کدجن دو بار و مقایسه‌ی `diff -r`، نصب SDK 36 و Build Tools 36.0.0، `gradle assembleDebug` و بارگذاری APK دیباگ به‌عنوان artifact.
