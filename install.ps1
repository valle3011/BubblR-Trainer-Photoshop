# BubblR Trainer (CEP) installer for Photoshop 2019+.
# Sets PlayerDebugMode (HKCU, no admin) so the unsigned extension loads, then
# copies it into the user's CEP extensions folder. Double-click install_win.cmd
# or run:  PowerShell -ExecutionPolicy Bypass -File install.ps1
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ScriptDir = $PSScriptRoot
Set-Location -Path $ScriptDir

$ManifestPath = Join-Path $ScriptDir "CSXS\manifest.xml"
if (-not (Test-Path $ManifestPath)) {
    Write-Host "[ERROR] Not found: $ManifestPath" -ForegroundColor Red
    Write-Host "Run this from the 'photoshop-bubblr-trainer' folder (next to CSXS, lib, host.jsx)."
    Read-Host "Press Enter to quit"
    exit 1
}

Clear-Host
Write-Host "+--------------------------------------------------+" -ForegroundColor Cyan
Write-Host "|            BubblR Trainer - Installer             |" -ForegroundColor Cyan
Write-Host "+--------------------------------------------------+" -ForegroundColor Cyan
Write-Host ""
Write-Host "Close Photoshop first (if it is open)." -ForegroundColor Yellow
Read-Host "Press Enter to continue"

# Enable unsigned extensions (PlayerDebugMode) for installed CSXS 6..16 (HKCU).
# The range must cover your Photoshop's CEP version, or the panel won't load.
6..16 | ForEach-Object {
    $RegPath = "HKCU:\Software\Adobe\CSXS.$_"
    if (-not (Test-Path $RegPath)) { New-Item -Path $RegPath -Force | Out-Null }
    Set-ItemProperty -Path $RegPath -Name "PlayerDebugMode" -Value "1" -Type String -ErrorAction SilentlyContinue
}

# Copy the extension into the user CEP extensions folder.
$TargetDir = Join-Path $env:APPDATA "Adobe\CEP\extensions\bubblrtrainer"
if (Test-Path $TargetDir) { Remove-Item $TargetDir -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -Path $TargetDir -ItemType Directory -Force | Out-Null

$items = @("CSXS", "lib", "host.jsx", "index.html", "main.js", ".debug", "README.md")
foreach ($item in $items) {
    $src = Join-Path $ScriptDir $item
    if (Test-Path $src) { Copy-Item $src -Destination $TargetDir -Recurse -Force }
}

Write-Host ""
Write-Host "+--------------------------------------------------+" -ForegroundColor Green
Write-Host "|             Installation completed                |" -ForegroundColor Green
Write-Host "+--------------------------------------------------+" -ForegroundColor Green
Write-Host ""
Write-Host "Start Photoshop, then open:  Window > Extensions > BubblR Trainer"
Read-Host "Press Enter to quit"
