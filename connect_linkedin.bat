@echo off
title Connect LinkedIn Account
set "USERDATA=C:\Users\acer\Documents\GitHub\twitter-auto-poster-bot-ai\.linkedin_user_data"

echo =====================================================================
echo  Connecting LinkedIn Account
echo =====================================================================
echo.
echo Launching Microsoft Edge for LinkedIn login...
echo 1. Sign into your LinkedIn account
echo 2. Once feed opens, session is saved permanently!
echo 3. Close the Edge window when done.
echo.

if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --user-data-dir="%USERDATA%" "https://www.linkedin.com/feed/"
) else (
    start msedge --user-data-dir="%USERDATA%" "https://www.linkedin.com/feed/"
)

echo Microsoft Edge launched! Complete your sign-in.
echo.
pause