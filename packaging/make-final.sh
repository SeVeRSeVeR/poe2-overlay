#!/usr/bin/env bash
# Финальная пересборка упаковки PoE2-Ru из ФИНАЛЬНОГО состояния ветки ru форка.
# Шаги: обновить worktree ../pob2-pack до HEAD pob2-ru (ветка ru) -> наложить verified
# runtime (整套 DLL + кириллические атласы из pob2-ru/runtime) -> make-portable + makensis.
# Запуск: bash packaging/make-final.sh   (из корня PoE2)
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
FORK="$ROOT/pob2-ru"
WT="$ROOT/pob2-pack"
DIST="$SCRIPT_DIR/dist"

echo "== 1. Worktree до HEAD форка"
if [ -d "$WT" ]; then
    git -C "$WT" fetch --quiet . ru 2>/dev/null || true
    git -C "$WT" checkout --quiet --detach "$(git -C "$FORK" rev-parse ru)"
else
    git -C "$FORK" worktree add --detach "$WT" "$(git -C "$FORK" rev-parse ru)"
fi
git -C "$WT" log --oneline -1

echo "== 2. Verified runtime (DLL-набор + атласы) из pob2-ru/runtime"
cp -a "$FORK"/runtime/*.dll "$WT/runtime/"
for fam in "Liberation Sans" "Liberation Sans Bold" "Bitstream Vera Sans Mono"; do
    cp -a "$FORK/runtime/SimpleGraphic/Fonts/$fam"/*.tgf "$FORK/runtime/SimpleGraphic/Fonts/$fam"/*.tga "$WT/runtime/SimpleGraphic/Fonts/"
done

echo "== 3. Portable"
bash "$SCRIPT_DIR/make-portable.sh" "$WT"

echo "== 4. Инсталлер"
powershell -NoProfile -ExecutionPolicy Bypass -File "$SCRIPT_DIR/make-installer.ps1"

echo "== 5. Контроль состава portable"
ST="$DIST/PoE2-Ru-portable"
for bad in "src/HeadlessWrapper.lua" "src/Builds" "src/poe_api_response.json" "runtime/Update.exe" "runtime/imgui.ini"; do
    if [ -e "$ST/$bad" ]; then echo "ОШИБКА: в пакете $bad"; exit 1; fi
done
if [ -e "$ST/src/Settings.xml" ]; then echo "ОШИБКА: Settings.xml в пакете"; exit 1; fi
[ -f "$ST/runtime/Path of Building-PoE2.exe" ] || { echo "ОШИБКА: нет exe"; exit 1; }
echo "== OK: артефакты в $DIST"
ls -la "$DIST" | tail -4