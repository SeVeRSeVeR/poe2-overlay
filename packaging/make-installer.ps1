# Сборка NSIS-инсталлера PoE2 Ru из portable-папки (packaging/dist/PoE2-Ru-portable).
# Требования: NSIS 3 (makensis в PATH, либо C:\Program Files (x86)\NSIS, либо tools/nsis/).
# Запуск:  powershell -NoProfile -ExecutionPolicy Bypass -File packaging/make-installer.ps1
[CmdletBinding()]
param(
    [string]$PortableDir
)
$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $PortableDir) { $PortableDir = Join-Path $scriptDir "dist\PoE2-Ru-portable" }
$PortableDir = (Resolve-Path $PortableDir).Path
$repo = (Resolve-Path (Join-Path $scriptDir "..\pob2-ru")).Path
$dist = Join-Path $scriptDir "dist"
$date = Get-Date -Format "yyyy-MM-dd"
$outFile = Join-Path $dist "PoE2-Ru-Setup-$date.exe"
$nsi = Join-Path $scriptDir "installer.nsi"

if (-not (Test-Path (Join-Path $PortableDir "runtime\Path of Building-PoE2.exe"))) {
    throw "Portable-папка не собрана: $PortableDir. Сначала запусти packaging/make-portable.sh"
}

# --- makensis ---
$makensis = $null
$cmd = Get-Command makensis.exe -ErrorAction SilentlyContinue
if ($cmd) { $makensis = $cmd.Source }
elseif (Test-Path "C:\Program Files (x86)\NSIS\makensis.exe") {
    $makensis = "C:\Program Files (x86)\NSIS\makensis.exe"
}
else {
    $candidate = Get-ChildItem -Path (Join-Path $scriptDir "..\tools\nsis") -Recurse -Filter makensis.exe -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($candidate) { $makensis = $candidate.FullName }
}
if (-not $makensis) { throw "makensis не найден (PATH, C:\Program Files (x86)\NSIS, tools/nsis)" }
Write-Host "== makensis: $makensis"

# --- версия из manifest.xml форка ---
$manifest = Get-Content -Raw (Join-Path $repo "manifest.xml")
if ($manifest -match '<Version[^>]*number="([^"]+)"') { $version = $Matches[1] } else { $version = "0.0.0" }
$viprod = "$version.0"
Write-Host "== версия: $version"

# --- иконка из exe portable-сборки (опционально) ---
$iconArg = @()
$icoPath = Join-Path $scriptDir "build\poe2-ru.ico"
$exePath = Join-Path $PortableDir "runtime\Path of Building-PoE2.exe"
try {
    Add-Type -AssemblyName System.Drawing
    New-Item -ItemType Directory -Force -Path (Split-Path $icoPath) | Out-Null
    $icon = [System.Drawing.Icon]::ExtractAssociatedIcon($exePath)
    if ($icon) {
        $fs = [System.IO.File]::Create($icoPath)
        $icon.Save($fs)
        $fs.Close()
        $icon.Dispose()
        $iconArg = @("/DICON=$icoPath")
        Write-Host "== иконка: $icoPath"
    }
} catch {
    Write-Warning "Иконка не извлечена, инсталлер останется с иконкой NSIS по умолчанию: $_"
}

# --- makensis ---
$makensisArgs = @(
    "/DOUTFILE=$outFile",
    "/DPORTABLE_DIR=$PortableDir",
    "/DVERSION=$version",
    "/DVIPRODVERSION=$viprod"
) + $iconArg + @($nsi)
Write-Host "== компиляция: makensis $($makensisArgs -join ' ')"
& $makensis @makensisArgs
if ($LASTEXITCODE -ne 0) { throw "makensis завершился с кодом $LASTEXITCODE" }

$size = (Get-Item $outFile).Length
Write-Host ("== Готово: {0} ({1:N0} байт, {2:N1} МБ)" -f $outFile, $size, ($size / 1MB))
if ($size -lt 50MB) { Write-Warning "Размер инсталлера меньше 50 МБ — проверь, что portable-папка полная" }