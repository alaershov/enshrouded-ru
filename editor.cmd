@echo off
setlocal
cd /d "%~dp0"
set "EDITOR_PORT=4175"
set "RUNTIME=node.exe"
if exist ".tools\node-path.txt" set /p RUNTIME=<".tools\node-path.txt"
"%RUNTIME%" -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>&1
if errorlevel 1 set "RUNTIME=node.exe"
"%RUNTIME%" -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" >nul 2>&1
if errorlevel 1 (
  echo Node.js 24 or later is required. Install Node.js and try again.
  pause
  exit /b 1
)
if not exist "data\current.json" (
  "%RUNTIME%" tools\cli.ts extract
  if errorlevel 1 (
    pause
    exit /b 1
  )
) else if not exist "data\catalog.json" (
  "%RUNTIME%" tools\cli.ts links
)
"%RUNTIME%" tools\open-editor.ts
if errorlevel 1 pause
