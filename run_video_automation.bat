@echo off
cd /d "%~dp0"
set "PATH=C:\Users\acer\.local\nodejs;C:\Users\acer\.local\bin;%PATH%"
title AI Video Automation Orchestrator
echo =====================================================================
echo  AI Video Automation - Full Pipeline
echo =====================================================================
echo.

REM Parse arguments
set "ARGS=%*"
if "%ARGS%"=="" (
    echo Running default cycle (1 video, YouTube+TikTok+Reels, balanced quality)...
    echo.
    node video_automation_orchestrator.js
) else (
    echo Running with arguments: %ARGS%
    echo.
    node video_automation_orchestrator.js %ARGS%
)

echo.
pause