@echo off
:: Double-click uninstaller.
cd /d "%~dp0"
PowerShell -NoProfile -ExecutionPolicy Bypass -File "uninstall.ps1"
