@echo off
title Chess Coach
cd /d "%~dp0"

if not exist "node_modules" (
  echo Installazione dipendenze in corso...
  call npm.cmd install
)

if not exist "dist\index.html" (
  echo Compilazione frontend in corso...
  call npm.cmd run build
)

echo Avvio di Chess Coach su http://localhost:3001 ...
start "" http://localhost:3001
node server/index.mjs
pause
