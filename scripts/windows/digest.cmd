@echo off
rem Daily digest email + housekeeping
cd /d "%~dp0..\.."
if not exist logs mkdir logs
echo ==== %date% %time% >> logs\digest.log
call npm run --silent digest >> logs\digest.log 2>&1
