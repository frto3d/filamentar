@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Najprv nainstaluj Node.js LTS z https://nodejs.org a spusti tento subor znova.
  start https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo Instalujem potrebne balicky, prvy raz to trva par minut...
  call npm install
)
call npm start
