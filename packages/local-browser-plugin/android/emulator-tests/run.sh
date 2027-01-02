#!/usr/bin/env bash
# 👁 The windows and hands of «كلاص» on an emulated Android (Robolectric): the app's real Java, with small stand-ins for what is around it (stubs/).
# No Android SDK and no Gradle: javac + jars. All names and numbers in the tests are invented.
#
#   run.sh fetch                         the jars, once (≈ 700 MB in $ROBO_HOME, default ~/.cache/starnet-robo)
#   run.sh klas|lesson|money|vault [re]  one suite, or only the tests whose name matches ([-]regex)
#   run.sh all                           every suite
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
main="$here/../src/main/java/com/starnetbroser/localbrowser"
home="${ROBO_HOME:-$HOME/.cache/starnet-robo}"
central="${MAVEN_CENTRAL:-https://repo1.maven.org/maven2}"
google="https://dl.google.com/dl/android/maven2"
monitor="androidx/test/monitor/1.7.2/monitor-1.7.2"
# what Robolectric runs on: Android 14 (and 15, for the tests that ask for it)
androids=(14-robolectric-10818077-i7 15-robolectric-12650502-i7)

get() { # url file
  [ -s "$2" ] && return
  mkdir -p "$(dirname "$2")"
  curl -fsSL --retry 5 --retry-delay 3 --retry-all-errors -o "$2.part" "$1"
  mv "$2.part" "$2"
}

fetch() {
  while read -r jar; do [ -n "$jar" ] && get "$central/$jar" "$home/jars/$jar"; done < "$here/classpath.txt"
  for a in "${androids[@]}"; do get "$central/org/robolectric/android-all-instrumented/$a/android-all-instrumented-$a.jar" "$home/deps/android-all-instrumented-$a.jar"; done
  get "$google/$monitor.aar" "$home/monitor.aar"
  (cd "$home" && unzip -oq monitor.aar classes.jar && mv classes.jar monitor.jar)
}

classpath() {
  local cp="$home/monitor.jar"
  while read -r jar; do [ -n "$jar" ] && cp="$cp:$home/jars/$jar"; done < "$here/classpath.txt"
  echo "$cp"
}

suite() { # name class [regex]
  local work cp
  work="$(mktemp -d)"
  cp="$(classpath)"
  mkdir -p "$work/out" "$work/shots"
  local files=("$here/tests/$2.java" "$here/runner/com/starnetbroser/localbrowser/Some.java")
  [ "$1" = klas ] && files+=("$here/tests/FakeContacts.java" "$here/tests/MoneyLineTest.java")
  while read -r f; do files+=("$main/$f"); done < "$here/$1.sources"
  if [ -d "$here/stubs/$1" ]; then while read -r f; do files+=("$f"); done < <(find "$here/stubs/$1" -name "*.java"); fi
  javac -encoding UTF-8 -nowarn -cp "$cp" -d "$work/out" "${files[@]}"
  echo "== $2 ${3:-}"
  java -Xmx2g -Dshots="$work/shots" -Drobolectric.offline=true -Drobolectric.dependency.dir="$home/deps" -cp "$work/out:$cp" com.starnetbroser.localbrowser.Some "$2" "${3:-.*}"
}

case "${1:-}" in
  fetch) fetch ;;
  klas) suite klas KlasTest "${2:-.*}" ;;
  lesson) suite lesson LessonTest "${2:-.*}" ;;
  money) suite money MoneyLineTest "${2:-.*}" ;;
  vault) suite vault VaultTest "${2:-.*}" ;;
  all) suite klas KlasTest; suite lesson LessonTest; suite money MoneyLineTest; suite vault VaultTest ;;
  *) sed -n '2,8p' "$0"; exit 2 ;;
esac
