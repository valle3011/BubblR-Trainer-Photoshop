@echo off
:: Double-click updater: copies the latest files over an existing install.
cd /d "%~dp0"
PowerShell -NoProfile -ExecutionPolicy Bypass -File "update.ps1"
