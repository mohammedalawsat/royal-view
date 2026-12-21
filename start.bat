@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules (
  echo Installing...
  call npm install --omit=dev
)
start "" http://localhost:3000
npm start
pause
