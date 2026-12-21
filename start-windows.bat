@echo off
rem Orchestra: double-click to start. Messages are shown by scripts\windows\start.ps1
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\start.ps1"
echo.
pause
