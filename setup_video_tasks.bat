@echo off
title Setup Video Automation Scheduled Tasks
echo =====================================================================
echo  AI Video Automation - Windows Task Scheduler Setup
echo =====================================================================
echo.
echo This script creates scheduled tasks for automated video generation
echo and upload. Run as ADMINISTRATOR.
echo.

REM Check for admin
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo ❌ ERROR: Please run as Administrator!
    echo Right-click this file and select "Run as administrator"
    pause
    exit /b 1
)

set "SCRIPT_DIR=%~dp0"
set "NODE_PATH=C:\Users\acer\.local\nodejs\node.exe"
set "BAT_PATH=%SCRIPT_DIR%run_video_automation.bat"

echo Script directory: %SCRIPT_DIR%
echo Node.js path: %NODE_PATH%
echo Batch file: %BAT_PATH%
echo.

if not exist "%NODE_PATH%" (
    echo ❌ Node.js not found at %NODE_PATH%
    echo Update NODE_PATH in this script or install Node.js
    pause
    exit /b 1
)

if not exist "%BAT_PATH%" (
    echo ❌ run_video_automation.bat not found!
    pause
    exit /b 1
)

echo Creating scheduled tasks...
echo.

REM Morning task (9:00 AM)
echo [1/2] Creating Morning Task (9:00 AM)...
schtasks /create /tn "AI_Video_Automation_Morning" ^
    /tr "\"%NODE_PATH%\" \"%SCRIPT_DIR%video_automation_orchestrator.js\" --count=1 --quality=balanced --platforms=youtube,tiktok,instagram_reels" ^
    /sc daily /st 09:00 /f /rl HIGHEST

if %errorLevel% equ 0 (
    echo ✅ Morning task created
) else (
    echo ❌ Failed to create morning task
)

REM Evening task (7:00 PM)
echo.
echo [2/2] Creating Evening Task (7:00 PM)...
schtasks /create /tn "AI_Video_Automation_Evening" ^
    /tr "\"%NODE_PATH%\" \"%SCRIPT_DIR%video_automation_orchestrator.js\" --count=1 --quality=balanced --platforms=youtube,tiktok,instagram_reels" ^
    /sc daily /st 19:00 /f /rl HIGHEST

if %errorLevel% equ 0 (
    echo ✅ Evening task created
) else (
    echo ❌ Failed to create evening task
)

echo.
echo =====================================================================
echo  Setup Complete!
echo =====================================================================
echo.
echo Tasks created:
echo   - AI_Video_Automation_Morning (9:00 AM daily)
echo   - AI_Video_Automation_Evening (7:00 PM daily)
echo.
echo To modify tasks: Open "Task Scheduler" in Windows
echo To view logs: Check %SCRIPT_DIR%video_automation.log
echo To test manually: run_video_automation.bat
echo.
echo ⚠️  IMPORTANT: First run each platform's connect script to save login:
echo    connect_youtube.bat
echo    connect_tiktok.bat (create this)
echo    connect_instagram.bat
echo    connect_linkedin.bat (create this)
echo    connect_twitter.bat (create this)
echo.
pause