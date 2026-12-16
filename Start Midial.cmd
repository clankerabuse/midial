@echo off
cd /d "%~dp0"
if not exist "node_modules\vite" (
  call npm.cmd ci
  if errorlevel 1 exit /b 1
)
call npm.cmd start
if errorlevel 1 pause
