@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules (
  echo Run SETUP_AND_RUN.bat first.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -WindowStyle Hidden -FilePath 'cmd.exe' -ArgumentList '/c','npm start' -WorkingDirectory '%CD%'"
exit /b 0
