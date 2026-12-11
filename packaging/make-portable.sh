#!/usr/bin/env bash
# Сборка portable-архива PoE2-Ru из форка pob2-ru по спеке manifest.cfg.
# Не изменяет pob2-ru; результат идемпотентен (стадия пересоздаётся с нуля).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="${1:-$SCRIPT_DIR/../pob2-ru}"
DIST="$SCRIPT_DIR/dist"
STAGE="$DIST/PoE2-Ru-portable"
DATE="$(date +%Y-%m-%d)"
ZIP="$DIST/PoE2-Ru-portable-$DATE.zip"

[ -d "$REPO/runtime" ] || { echo "ОШИБКА: не найден $REPO/runtime" >&2; exit 1; }
[ -d "$REPO/src" ] || { echo "ОШИБКА: не найден $REPO/src" >&2; exit 1; }

echo "== Стадия: $STAGE"
rm -rf "$STAGE"
mkdir -p "$STAGE"

# --- [runtime]: папка runtime/ целиком, минус exclude-files ---
echo "== runtime/"
cp -a "$REPO/runtime" "$STAGE/runtime"
rm -f  "$STAGE/runtime/lua-profiler.lua" \
       "$STAGE/runtime/msvcr100.dll" \
       "$STAGE/runtime/SimpleGraphic.cfg" \
       "$STAGE/runtime/Update.exe" \
       "$STAGE/runtime/imgui.ini" \
       "$STAGE/runtime/SimpleGraphic.log"
# В git-репозитории exe хранится как "Path{space}of{space}Building-PoE2.exe"
# (обход ограничений имён с пробелами); в релизе имя раскрывается.
if [ -f "$STAGE/runtime/Path{space}of{space}Building-PoE2.exe" ]; then
    mv "$STAGE/runtime/Path{space}of{space}Building-PoE2.exe" \
       "$STAGE/runtime/Path of Building-PoE2.exe"
fi

# --- [program]: папка src/ минус exclude-files/exclude-directories ---
# (src/TreeData исключается здесь и повторно включается секцией [tree] ниже)
echo "== src/ (program)"
cp -a "$REPO/src" "$STAGE/src"
rm -f  "$STAGE/src/HeadlessWrapper.lua" \
       "$STAGE/src/LaunchInstall.lua" \
       "$STAGE/src/Settings.xml" \
       "$STAGE/src/_SimpleGraphic.def.lua" \
       "$STAGE/src/luacov.stats.out" \
       "$STAGE/src/poe_api_response.json"
rm -rf "$STAGE/src/Export" "$STAGE/src/Builds" "$STAGE/src/TreeData"
for jewel in BrutalRestraint ElegantHubris GloriousVanity LethalPride MilitantFaith; do
    rm -f "$STAGE/src/Data/TimelessJewelData/$jewel.bin"
done

# --- [tree]: src/TreeData включается обратно, минус *.scm и вспомогательные файлы ---
echo "== src/TreeData (tree)"
cp -a "$REPO/src/TreeData" "$STAGE/src/TreeData"
find "$STAGE/src/TreeData" \
     \( -name "*.scm" -o -name "export_lines.bat" -o -name "log_lines_extract.txt" -o -name "missingStats.txt" \) \
     -exec rm -f {} +

# --- [default] include-files ---
echo "== корневые файлы"
for f in changelog.txt LICENSE.md help.txt; do
    cp -a "$REPO/$f" "$STAGE/$f"
done

# --- архивация ---
echo "== Архивация: $ZIP"
rm -f "$ZIP"
if [ -x /c/Windows/System32/tar.exe ]; then
    # bsdtar из состава Windows: быстрый zip с папкой-корнем PoE2-Ru-portable/
    (cd "$DIST" && /c/Windows/System32/tar.exe -a -cf "$(basename "$ZIP")" "PoE2-Ru-portable")
else
    powershell -NoProfile -Command \
        "Compress-Archive -LiteralPath '$(cygpath -w "$STAGE")' -DestinationPath '$(cygpath -w "$ZIP")' -CompressionLevel Optimal"
fi

echo "== Готово:"
ls -la "$ZIP"
echo "Папка portable: $STAGE"