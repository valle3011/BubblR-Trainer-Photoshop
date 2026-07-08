@echo off
:: Double-click installer: runs install.ps1 without an ExecutionPolicy prompt.
cd /d "%~dp0"
PowerShell -NoProfile -ExecutionPolicy Bypass -File "install.ps1"
