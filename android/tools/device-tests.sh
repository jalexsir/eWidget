#!/usr/bin/env bash
# Тести на емуляторі в GitHub. Причину збою показує на сторінці перевірки, без пошуку в журналі.
set -uo pipefail
cd "$(dirname "$0")/.."
log=$(mktemp)
bash ./gradlew :app:connectedApkDebugAndroidTest -Palerts 2>&1 | tee "$log" && exit 0

note() { # заголовок; текст зі стандартного вводу
  text=$(head -c 3000 | sed 's/%/%25/g; s/\r//g' | awk '{printf "%s%%0A", $0}')
  echo "::error title=$1::$text"
}
found=
while IFS= read -r file; do
  found=1
  grep -A12 '<failure' "$file" | note "Тест упав: $(basename "$file" .xml)"
done < <(grep -rl '<failure' app/build/outputs/androidTest-results --include='*.xml' 2>/dev/null)
[ -n "$found" ] || grep -vE '^\s*$|^> Task .*(UP-TO-DATE|NO-SOURCE|FROM-CACHE)?$' "$log" | tail -25 | note "Тести не завершилися"
adb logcat -d -b crash 2>/dev/null | tail -25 | note "Аварії на емуляторі"
exit 1
