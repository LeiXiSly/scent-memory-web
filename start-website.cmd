@echo off
cd /d "%~dp0"
if not exist "node_modules\vinext\dist\cli.js" (
  echo Installing website dependencies...
  call npm run install:ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
echo Open http://localhost:5173 in your browser once the server is ready.
call npm run dev
pause
