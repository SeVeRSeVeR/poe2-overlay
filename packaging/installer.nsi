; Инсталлер PoE2 Ru (Path of Building Fork) — NSIS 3.
; Собирается packaging/make-installer.ps1; параметры передаются через -D:
;   OUTFILE       — путь итогового Setup-exe
;   PORTABLE_DIR  — папка portable-сборки (runtime/ + src/ + корневые файлы)
;   VERSION       — человекочитаемая версия (напр. 0.25.0)
;   VIPRODVERSION — версия для VIProductVersion (напр. 0.25.0.0)
;   ICON          — .ico для installer/uninstaller (опционально)

Unicode true
RequestExecutionLevel admin
SetCompressor /SOLID lzma

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef VIPRODVERSION
  !define VIPRODVERSION "0.0.0.0"
!endif
!include "MUI2.nsh"

Name "PoE2 Ru (Path of Building Fork)"
BrandingText "PoE2 Ru — Path of Building (PoE2), русская локализация"
OutFile "${OUTFILE}"

VIProductVersion "${VIPRODVERSION}"
VIAddVersionKey "ProductName" "PoE2 Ru (Path of Building Fork)"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "koriski"
VIAddVersionKey "FileDescription" "PoE2 Ru (Path of Building Fork) Setup"
VIAddVersionKey "LegalCopyright" "Path of Building Community (MIT); русская локализация - форк"

; Реальный "C:\Program Files" независимо от Wow64-редиректа 32-битного инсталлера
Var ProgramFilesReal

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Russian"

Function .onInit
  ; 32-битный инсталлер читает HKLM через WOW64-редирект; 64-битный вид даёт реальный Program Files
  SetRegView 64
  ReadRegStr $ProgramFilesReal HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion" "ProgramFilesDir"
  StrCmp $ProgramFilesReal "" 0 +2
    StrCpy $ProgramFilesReal "$PROGRAMFILES"
  StrCpy $INSTDIR "$ProgramFilesReal\PoE2-Ru"
FunctionEnd

Section "PoE2 Ru (обязательный компонент)" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "${PORTABLE_DIR}\*.*"

  CreateDirectory "$SMPROGRAMS\PoE2 Ru"
  ; рабочий каталог ярлыка = $OUTDIR: каталог с exe, как при двойном клике
  SetOutPath "$INSTDIR\runtime"
  CreateShortcut "$SMPROGRAMS\PoE2 Ru\PoE2 Ru.lnk" \
    "$INSTDIR\runtime\Path of Building-PoE2.exe" "" \
    "$INSTDIR\runtime\Path of Building-PoE2.exe" 0 SW_SHOWNORMAL "" \
    "Запустить PoE2 Ru (Path of Building, русская локализация)"
  CreateShortcut "$SMPROGRAMS\PoE2 Ru\Удалить PoE2 Ru.lnk" "$INSTDIR\Uninstall.exe"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  SetRegView 64
  WriteRegStr HKLM "SOFTWARE\PoE2-Ru" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PoE2Ru" "DisplayName" "PoE2 Ru (Path of Building Fork)"
  WriteRegStr HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PoE2Ru" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PoE2Ru" "Publisher" "koriski"
  WriteRegStr HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PoE2Ru" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PoE2Ru" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PoE2Ru" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PoE2Ru" "NoModify" 1
  WriteRegDWORD HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PoE2Ru" "NoRepair" 1
SectionEnd

Section "Ярлык на рабочем столе" SecDesktop
  SectionIn 1
  SetOutPath "$INSTDIR\runtime"
  CreateShortcut "$DESKTOP\PoE2 Ru.lnk" \
    "$INSTDIR\runtime\Path of Building-PoE2.exe" "" \
    "$INSTDIR\runtime\Path of Building-PoE2.exe" 0 SW_SHOWNORMAL "" \
    "Запустить PoE2 Ru (Path of Building, русская локализация)"
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\PoE2 Ru\*.lnk"
  RMDir "$SMPROGRAMS\PoE2 Ru"
  Delete "$DESKTOP\PoE2 Ru.lnk"
  Delete "$INSTDIR\Uninstall.exe"
  ; Корень любого диска ("X:\") удалять нельзя: первые 4 символа совпадают с "<буква>:\"
  ; только если длина пути = 3 (StrCpy обрезает лишнее)
  StrCpy $0 $INSTDIR 1
  StrCpy $1 "$0:\"
  StrCpy $2 $INSTDIR 4
  StrCmp $2 $1 lbl_skip_rmdir 0
  RMDir /r "$INSTDIR"
  Goto lbl_after_rmdir
lbl_skip_rmdir:
  MessageBox MB_OK|MB_ICONEXCLAMATION "Каталог установки $INSTDIR является корнем диска.$\r$\nФайлы не удалялись; удалите содержимое вручную при необходимости."
lbl_after_rmdir:
  SetRegView 64
  DeleteRegKey HKLM "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PoE2Ru"
  DeleteRegKey HKLM "SOFTWARE\PoE2-Ru"
SectionEnd

!ifdef ICON
  Icon "${ICON}"
  UninstallIcon "${ICON}"
!endif