@echo off
cd /d "%~dp0"
if not exist "node_modules\exceljs\package.json" (
 call npm.cmd ci --ignore-scripts --no-audit --no-fund
 if errorlevel 1 goto end
)
node web/server.js --demo
:end
pause
