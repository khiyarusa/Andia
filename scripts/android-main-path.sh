#!/usr/bin/env bash
# نصب APK دیباگ روی شبیه‌ساز/گوشی، اجرای اول و طی کردن مسیر اصلی خرید + اسکرین‌شات.
set -euo pipefail
APK="${1:?usage: android-main-path.sh <apk> [out_dir]}"
OUT="${2:-screenshots/mobile}"
PKG="ir.andia.shop"
ACTIVITY="$PKG/.generated.MainActivity"
UI_XML="/tmp/andia-ui.xml"
mkdir -p "$OUT"

adb wait-for-device
for _ in $(seq 1 90); do
  if [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; then
    break
  fi
  sleep 2
done
adb shell wm dismiss-keyguard >/dev/null 2>&1 || true
# غیرفعال کردن کیبورد نرم تا روی فیلدها را نپوشاند
for ime in $(adb shell ime list -s 2>/dev/null | tr -d '\r'); do
  adb shell ime disable "$ime" >/dev/null 2>&1 || true
done

adb uninstall "$PKG" >/dev/null 2>&1 || true
adb install "$APK"
adb logcat -c || true
adb shell am start -W -n "$ACTIVITY" >/dev/null
sleep 2

dump_ui() {
  adb shell uiautomator dump /sdcard/andia-ui.xml >/dev/null 2>&1 || true
  adb pull /sdcard/andia-ui.xml "$UI_XML" >/dev/null 2>&1 || true
}

wait_for() {
  local needle="$1"
  local timeout="${2:-25}"
  local tries=$((timeout * 2))
  for _ in $(seq 1 "$tries"); do
    dump_ui
    if python3 scripts/android_ui.py has "$UI_XML" "$needle"; then
      return 0
    fi
    sleep 0.5
  done
  echo "در انتظار «$needle» زمان تمام شد" >&2
  adb logcat -d -t 200 | tail -80 >&2 || true
  return 1
}

tap_needle() {
  local needle="$1"
  for _ in $(seq 1 20); do
    dump_ui
    if coords=$(python3 scripts/android_ui.py coords "$UI_XML" "$needle"); then
      # shellcheck disable=SC2086
      adb shell input tap $coords
      return 0
    fi
    sleep 0.4
  done
  echo "گره «$needle» برای لمس پیدا نشد" >&2
  return 1
}

snapshot() {
  local name="$1"
  sleep 1
  adb exec-out screencap -p > "$OUT/$name.png"
  echo "اسکرین‌شات: $OUT/$name.png"
}

type_into() {
  local rid="$1"
  local value="$2"
  tap_needle "$rid"
  sleep 0.4
  adb shell input text "$value"
  sleep 0.3
}

wait_for "root_home"
snapshot "01-home.png"

tap_needle "hero_btn"
wait_for "product_grid"
snapshot "02-products.png"

tap_needle "عسل کوهی"
wait_for "detail_name"
wait_for "۳۲۰٬۰۰۰ تومان"
snapshot "03-detail.png"

tap_needle "btn_add_cart"
sleep 0.6
tap_needle "btn_view_cart"
wait_for "cart_title"
snapshot "04-cart.png"

tap_needle "cart-checkout"
wait_for "order_form_submit"
snapshot "05-order.png"

type_into "field_order_name" "Sara"
type_into "field_order_phone" "09121234567"
type_into "field_order_address" "Tehran-Valiasr-12"
snapshot "06-order-filled.png"

# حذف فوکوس و ارسال فرم
adb shell input keyevent 4 >/dev/null 2>&1 || true
tap_needle "order_form_submit"
wait_for "order_success_card"
snapshot "07-success.png"

# بررسی کرش نبودن و زنده بودن اپ
if ! adb shell pidof "$PKG" >/dev/null 2>&1; then
  echo "اپ پس از مسیر اصلی زنده نیست" >&2
  exit 1
fi
if adb logcat -d -s AndroidRuntime:E 2>/dev/null | grep -q "FATAL EXCEPTION"; then
  echo "کرش در اجرای اپ دیده شد" >&2
  adb logcat -d -s AndroidRuntime:E | tail -60 >&2
  exit 1
fi
echo "مسیر اصلی اپ خروجی با موفقیت طی شد."
