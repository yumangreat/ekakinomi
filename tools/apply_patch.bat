@echo off
setlocal
chcp 65001 > nul
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0apply_patch.ps1" "%~1"
echo.
pause
