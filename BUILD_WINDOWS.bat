@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer first.
  pause
  exit /b 1
)
if not exist node_modules call npm install
call npm run dist
if errorlevel 1 (
  echo Build failed. Review the error above.
  pause
  exit /b 1
)
echo Build complete. Check the dist folder.
pause
