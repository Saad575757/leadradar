@echo off
rem LeadRadar dashboard on http://localhost:4100 (skips if it is already running)
cd /d "%~dp0..\.."
netstat -ano | findstr /R /C:":4100 .*LISTENING" >nul && exit /b 0
if not exist logs mkdir logs
call npx next start -p 4100 >> logs\server.log 2>&1
