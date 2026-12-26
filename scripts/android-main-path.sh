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
start_out="$(adb shell am start -W -n "$ACTIVITY" 2>&1 || true)"
echo "$start_out"
if echo "$start_out" | grep -qE "Error:|Exception"; then
  echo "اجرای اپ شروع نشد" >&2
  adb logcat -d -b crash 2>/dev/null | tail -80 >&2 || true
  adb logcat -d -s AndroidRuntime:E 2>/dev/null | tail -80 >&2 || true
  exit 1
fi
sleep 2

dump_ui() {
  adb shell uiautomator dump /sdcard/andia-ui.xml >/dev/null 2>&1 || true
  adb pull /sdcard/andia-ui.xml "$UI_XML" >/dev/null 2>&1 || true
}

dismiss_anr() {
  if coords=$(python3 scripts/android_ui.py coords "$UI_XML" "aerr_wait" 2>/dev/null); then
    # shellcheck disable=SC2086
    adb shell input tap $coords
    sleep 0.6
    return 0
  fi
  return 1
}

wait_for() {
  local needle="$1"
  local timeout="${2:-25}"
  local tries=$((timeout * 2))
  for i in $(seq 1 "$tries"); do
    dump_ui
    # اگر دیالوگ «برنامه پاسخ نمی‌دهد» سیستم (مثلاً لانچر شبیه‌ساز) روی اپ افتاد، «Wait» را بزن
    if dismiss_anr; then
      continue
    fi
    if python3 scripts/android_ui.py has "$UI_XML" "$needle"; then
      return 0
    fi
    if [ "$i" -eq 8 ] && ! adb shell pidof "$PKG" >/dev/null 2>&1; then
      echo "اپ در انتظار «$needle» پردازه ندارد (احتمال کرش یا شروع نشدن)" >&2
      break
    fi
    sleep 0.5
  done
  echo "در انتظار «$needle» زمان تمام شد" >&2
  adb shell dumpsys activity activities 2>/dev/null | grep -E "mResumedActivity|topResumedActivity" >&2 || true
  echo "pid: $(adb shell pidof "$PKG" 2>/dev/null | tr -d '\r')" >&2
  if [ -f "$UI_XML" ]; then
    echo "--- UI dump ($(wc -c < "$UI_XML") bytes) ---" >&2
    grep -oE 'resource-id="[^"]+"' "$UI_XML" | head -30 >&2 || true
    grep -oE 'text="[^"]+"' "$UI_XML" | head -30 >&2 || true
  else
    echo "فایل UI dump ساخته نشد" >&2
  fi
  echo "--- crash log ---" >&2
  adb logcat -d -b crash 2>/dev/null | tail -80 >&2 || true
  adb logcat -d -s AndroidRuntime:E 2>/dev/null | tail -80 >&2 || true
  echo "--- app log ---" >&2
  adb logcat -d 2>/dev/null | grep -E "ir\.andia\.shop|AndroidRuntime|FATAL" | tail -80 >&2 || true
  return 1
}

tap_needle() {
  local needle="$1"
  for _ in $(seq 1 20); do
    dump_ui
    if dismiss_anr; then
      continue
    fi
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
  dump_ui || true
  dismiss_anr || true
  sleep 0.4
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
  # بستن کیبورد نرم تا فیلد بعدی روی صفحه دیده شود
  adb shell input keyevent 4 >/dev/null 2>&1 || true
  sleep 0.4
}

tap_needle_scroll() {
  local needle="$1"
  for _ in $(seq 1 5); do
    dump_ui
    if coords=$(python3 scripts/android_ui.py coords "$UI_XML" "$needle"); then
      # shellcheck disable=SC2086
      adb shell input tap $coords
      return 0
    fi
    adb shell input swipe 540 1700 540 900 280
    sleep 0.5
  done
  echo "گره «$needle» حتی بعد از اسکرول پیدا نشد" >&2
  return 1
}

wait_for "root_home" 40
snapshot "01-home"

tap_needle "hero_btn"
wait_for "product_grid"
snapshot "02-products"

tap_needle "عسل کوهی"
wait_for "detail_name"
wait_for "۳۲۰٬۰۰۰ تومان"
snapshot "03-detail"

tap_needle "btn_add_cart"
sleep 0.8
tap_needle "btn_view_cart"
wait_for "cart-checkout"
snapshot "04-cart"

tap_needle "cart-checkout"
wait_for "order_form_submit"
snapshot "05-order"

type_into "field_order_name" "Sara"
type_into "field_order_phone" "09121234567"
type_into "field_order_address" "Tehran-Valiasr-12"

# اسکرول تا دکمه‌ی ثبت سفارش دیده شود و سپس ارسال فرم
adb shell input swipe 540 1650 540 900 300
sleep 0.6
snapshot "06-order-filled"
tap_needle_scroll "order_form_submit"
wait_for "order_success_card"
snapshot "07-success"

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
