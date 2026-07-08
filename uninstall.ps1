# BubblR Trainer (CEP) uninstaller. Removes the extension folder.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$TargetDir = Join-Path $env:APPDATA "Adobe\CEP\extensions\bubblrtrainer"

Write-Host "BubblR Trainer - Uninstall"
Write-Host "Close Photoshop first (if it is open)." -ForegroundColor Yellow
Read-Host "Press Enter to continue"

if (Test-Path $TargetDir) {
    Remove-Item $TargetDir -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "Removed: $TargetDir" -ForegroundColor Green
} else {
    Write-Host "Extension not found (already removed): $TargetDir" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Done. Restart Photoshop to drop the panel from the Extensions menu."
Read-Host "Press Enter to quit"
