#!/usr/bin/env bash
# جست‌وجوی راز در فایل‌های ردیابی‌شده‌ی گیت. پیدا شدن هر مورد شکست سخت است.
set -euo pipefail
cd "$(dirname "$0")/.."

patterns=(
  'sk-[A-Za-z0-9_-]{20,}'
  'ghp_[A-Za-z0-9]{20,}'
  'github_pat_[A-Za-z0-9_]{20,}'
  'AKIA[0-9A-Z]{16}'
  '-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----'
  'AIza[0-9A-Za-z_-]{30,}'
  'xox[baprs]-[A-Za-z0-9-]{10,}'
)

fail=0
for pat in "${patterns[@]}"; do
  if git grep -nEI -- "$pat" -- . ':(exclude)package-lock.json' ':(exclude)Cargo.lock' ':(exclude)scripts/check-secrets.sh' >/tmp/andia-secret-scan.txt 2>/dev/null; then
    echo "راز احتمالی پیدا شد ($pat):"
    cat /tmp/andia-secret-scan.txt
    fail=1
  fi
done
rm -f /tmp/andia-secret-scan.txt

if [ "$fail" -ne 0 ]; then
  exit 1
fi
echo "secret scan OK: هیچ کلید یا رمزی در فایل‌های ردیابی‌شده نیست"
