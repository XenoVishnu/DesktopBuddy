@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte installieren: https://nodejs.org  (LTS-Version^)
  pause
  exit /b 1
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo Installiere bzw. repariere die Abhaengigkeiten, einmalig...
  call npm install
  if not exist "node_modules\electron\dist\electron.exe" (
    echo Lade Electron nach...
    call node node_modules\electron\install.js
  )
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo Electron konnte nicht heruntergeladen werden. Bitte die Meldungen oben pruefen.
  pause
  exit /b 1
)

echo Starte den Desktop-Begleiter... (er erscheint unten rechts, das Fenster hier kannst du offen lassen^)
call npm start
if errorlevel 1 (
  echo.
  echo Beim Start ist ein Fehler aufgetreten. Bitte die Meldungen oben pruefen.
  pause
)
