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
call npm install
call npm run dist:win
echo.
echo Hotovo. Instalacka je v priecinku dist (Filamentar-Setup-*.exe).
start "" "%~dp0dist"
pause
