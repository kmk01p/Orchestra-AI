@echo off
rem Orchestra: double-click to stop. Your data is kept.
cd /d "%~dp0"
docker compose -f docker-compose.local.yml --env-file .env.local stop
echo.
pause
