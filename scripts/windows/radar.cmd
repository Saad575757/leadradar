@echo off
rem Fetch sources -> AI classify -> email hot leads
cd /d "%~dp0..\.."
if not exist logs mkdir logs
echo ==== %date% %time% >> logs\radar.log
call npm run --silent radar >> logs\radar.log 2>&1
