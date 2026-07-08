# BubblR Trainer (CEP) updater. Copies the latest files over an existing
# install (keeps PlayerDebugMode, keeps your saved dataset folder / boxes since
# those live outside the extension). Double-click update_win.cmd or run:
#   PowerShell -ExecutionPolicy Bypass -File update.ps1
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ScriptDir = $PSScriptRoot
Set-Location -Path $ScriptDir

$ManifestPath = Join-Path $ScriptDir "CSXS\manifest.xml"
if (-not (Test-Path $ManifestPath)) {
    Write-Host "[ERROR] Not found: $ManifestPath" -ForegroundColor Red
    Write-Host "Run this from the 'photoshop-bubblr-trainer' folder."
    Read-Host "Press Enter to quit"
    exit 1
}

Clear-Host
Write-Host "+--------------------------------------------------+" -ForegroundColor Cyan
Write-Host "|             BubblR Trainer - Update               |" -ForegroundColor Cyan
Write-Host "+--------------------------------------------------+" -ForegroundColor Cyan
Write-Host ""
Write-Host "Close Photoshop first (so the panel reloads cleanly)." -ForegroundColor Yellow
Read-Host "Press Enter to continue"

# Make sure unsigned extensions stay enabled across CEP versions (harmless to
# re-apply). If your Photoshop is brand new and still refuses to load, this is
# the switch that matters.
6..16 | ForEach-Object {
    $RegPath = "HKCU:\Software\Adobe\CSXS.$_"
    if (-not (Test-Path $RegPath)) { New-Item -Path $RegPath -Force | Out-Null }
    Set-ItemProperty -Path $RegPath -Name "PlayerDebugMode" -Value "1" -Type String -ErrorAction SilentlyContinue
}

$TargetDir = Join-Path $env:APPDATA "Adobe\CEP\extensions\bubblrtrainer"
if (-not (Test-Path $TargetDir)) {
    Write-Host "Not installed yet - running a full install instead ..." -ForegroundColor Yellow
    & (Join-Path $ScriptDir "install.ps1")
    exit
}

# Overwrite the code files in place (a clean copy = update).
$items = @("CSXS", "lib", "host.jsx", "index.html", "main.js", ".debug", "README.md")
foreach ($item in $items) {
    $src = Join-Path $ScriptDir $item
    if (Test-Path $src) { Copy-Item $src -Destination $TargetDir -Recurse -Force }
}

Write-Host ""
Write-Host "+--------------------------------------------------+" -ForegroundColor Green
Write-Host "|                 Update completed                  |" -ForegroundColor Green
Write-Host "+--------------------------------------------------+" -ForegroundColor Green
Write-Host ""
Write-Host "Start Photoshop and reopen:  Window > Extensions (legacy) > BubblR Trainer"
Read-Host "Press Enter to quit"
