#!/usr/bin/env bash
# نصب و اجرای اول APK همه‌ی قالب‌ها روی شبیه‌ساز، بررسی کرش/صفحه‌ی خالی و اسکرین‌شات (مرحله ۵۸).
set -euo pipefail
APK_DIR="${1:?usage: android-templates-smoke.sh <apk_dir> <templates_json_dir> [out_dir]}"
TPL_DIR="${2:?usage: android-templates-smoke.sh <apk_dir> <templates_json_dir> [out_dir]}"
OUT="${3:-$APK_DIR/out}"
UI_XML="/tmp/andia-template-ui.xml"
mkdir -p "$OUT"

adb wait-for-device
for _ in $(seq 1 60); do
  if [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; then
    break
  fi
  sleep 2
done
adb shell wm dismiss-keyguard >/dev/null 2>&1 || true
for ime in $(adb shell ime list -s 2>/dev/null | tr -d '\r'); do
  adb shell ime disable "$ime" >/dev/null 2>&1 || true
done

dump_ui() {
  adb shell uiautomator dump /sdcard/andia-template-ui.xml >/dev/null 2>&1 || true
  adb pull /sdcard/andia-template-ui.xml "$UI_XML" >/dev/null 2>&1 || true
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

PASSED=0
for apk in "$APK_DIR"/*.apk; do
  name=$(basename "$apk" .apk)
  tpl_json="$TPL_DIR/$name.json"
  if [ ! -f "$tpl_json" ]; then
    echo "فایل قالب برای $name پیدا نشد: $tpl_json" >&2
    exit 1
  fi
  pkg=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['app']['packageId'])" "$tpl_json")
  echo "--- قالب $name ($pkg) ---"
  adb uninstall "$pkg" >/dev/null 2>&1 || true
  adb install "$apk" >/dev/null
  adb logcat -c || true
  start_out="$(adb shell am start -W -n "$pkg/.generated.MainActivity" 2>&1 || true)"
  if echo "$start_out" | grep -qE "Error:|Exception"; then
    echo "اجرای قالب $name شروع نشد:" >&2
    echo "$start_out" >&2
    adb logcat -d -b crash 2>/dev/null | tail -80 >&2 || true
    exit 1
  fi
  ok=0
  for i in $(seq 1 30); do
    sleep 1
    dump_ui
    if dismiss_anr; then
      continue
    fi
    if ! adb shell pidof "$pkg" >/dev/null 2>&1; then
      echo "قالب $name پس از اجرا پردازه ندارد (کرش یا بسته شدن)." >&2
      adb logcat -d -b crash 2>/dev/null | tail -80 >&2 || true
      adb logcat -d -s AndroidRuntime:E 2>/dev/null | tail -80 >&2 || true
      exit 1
    fi
    if adb logcat -d -s AndroidRuntime:E 2>/dev/null | grep -q "FATAL EXCEPTION"; then
      echo "کرش در قالب $name دیده شد." >&2
      adb logcat -d -s AndroidRuntime:E 2>/dev/null | tail -80 >&2 || true
      exit 1
    fi
    if [ -f "$UI_XML" ] && grep -qE 'text="[^"]+"|clickable="true"' "$UI_XML"; then
      ok=1
      break
    fi
    if [ "$i" -eq 8 ]; then
      adb shell input swipe 540 1650 540 900 200 >/dev/null 2>&1 || true
    fi
  done
  if [ "$ok" -ne 1 ]; then
    echo "صفحه‌ی قالب $name خالی یا بی‌پاسخ ماند." >&2
    adb shell dumpsys activity activities 2>/dev/null | grep -E "mResumedActivity|topResumedActivity" >&2 || true
    adb logcat -d -b crash 2>/dev/null | tail -80 >&2 || true
    exit 1
  fi
  adb exec-out screencap -p > "$OUT/$name.png"
  echo "قالب $name سالم اجرا شد."
  PASSED=$((PASSED + 1))
  adb shell am force-stop "$pkg" >/dev/null 2>&1 || true
  adb uninstall "$pkg" >/dev/null 2>&1 || true
done

if [ "$PASSED" -lt 1 ]; then
  echo "هیچ APK قالبی برای تست پیدا نشد." >&2
  exit 1
fi
echo "همه‌ی $PASSED قالب روی شبیه‌ساز بدون کرش و صفحه‌ی خالی اجرا شدند."
python3 - "$OUT" "$PASSED" <<'PY'
import json, sys
out, passed = sys.argv[1], int(sys.argv[2])
with open(f"{out}/templates-report.json", "w", encoding="utf-8") as f:
    json.dump({"templatesInstalled": passed, "crashes": 0, "emptyScreens": 0, "passed": True}, f, ensure_ascii=False, indent=2)
PY
