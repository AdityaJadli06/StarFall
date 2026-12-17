@echo off
setlocal
title Starfall - Multiplayer host
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Starfall needs Node.js 20 or newer on the host computer.
  echo Install Node.js from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist "node_modules\three\build\three.module.js" goto dependencies
if not exist "node_modules\ws\index.js" goto dependencies
goto launch
:dependencies
echo Restoring game dependencies...
call npm.cmd ci --omit=dev --ignore-scripts --no-audit --no-fund
if errorlevel 1 (
  pause
  exit /b 1
)
:launch
echo Starting Starfall...
node server.mjs --open
if errorlevel 1 pause
endlocal
