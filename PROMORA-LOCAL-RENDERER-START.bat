@echo off
setlocal
title PROMORA Local Renderer Setup

set "BRANCH_ZIP=https://github.com/Postora-AI/PROMORA/archive/refs/heads/feature/preview-ux-media-agent-fixes.zip"
set "INSTALL_DIR=%LOCALAPPDATA%\PROMORA\HyperFrames"
set "TEMP_DIR=%TEMP%\PROMORA-renderer-%RANDOM%"
set "ZIP_FILE=%TEMP%\PROMORA-renderer-%RANDOM%.zip"

echo.
echo  PROMORA — one-click local video renderer
echo  This downloads the free local companion and starts its setup.
echo.

where curl.exe >nul 2>nul
if errorlevel 1 (
  echo ERROR: Windows curl.exe was not found. Use an up-to-date Windows 10 or 11 installation.
  goto failed
)

if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"
if errorlevel 1 goto failed

echo Downloading the PROMORA local renderer...
curl.exe -fL --retry 3 --connect-timeout 20 -o "%ZIP_FILE%" "%BRANCH_ZIP%"
if errorlevel 1 (
  echo ERROR: Could not download the public PROMORA source archive.
  goto failed
)

echo Extracting the renderer...
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -LiteralPath '%ZIP_FILE%' -DestinationPath '%TEMP_DIR%' -Force"
if errorlevel 1 (
  echo ERROR: Could not extract the PROMORA source archive.
  goto failed
)

set "SOURCE_DIR="
for /d %%D in ("%TEMP_DIR%\PROMORA-*") do set "SOURCE_DIR=%%D\tools\hyperframes-local-renderer"
if not defined SOURCE_DIR (
  echo ERROR: The renderer folder was not found in the downloaded archive.
  goto failed
)
if not exist "%SOURCE_DIR%\start-windows.ps1" (
  echo ERROR: The Windows setup script is missing from the downloaded archive.
  goto failed
)

echo Preparing the local renderer files...
xcopy "%SOURCE_DIR%\*" "%INSTALL_DIR%\" /E /I /Y >nul
if errorlevel 1 (
  echo ERROR: Could not prepare the local renderer folder.
  goto failed
)

echo Starting the guided setup...
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%INSTALL_DIR%\start-windows.ps1"
set "RESULT=%ERRORLEVEL%"

rmdir /s /q "%TEMP_DIR%" >nul 2>nul
del "%ZIP_FILE%" >nul 2>nul

if not "%RESULT%"=="0" (
  echo.
  echo Setup did not finish. Read the message above, fix the listed prerequisite, and double-click this file again.
  pause
  exit /b %RESULT%
)

echo.
echo PROMORA local renderer has stopped.
pause
exit /b 0

:failed
echo.
echo Setup could not continue. No Production or account settings were changed.
if exist "%TEMP_DIR%" rmdir /s /q "%TEMP_DIR%" >nul 2>nul
if exist "%ZIP_FILE%" del "%ZIP_FILE%" >nul 2>nul
pause
exit /b 1
