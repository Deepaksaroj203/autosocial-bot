@echo off
title Connect Twitter/X Account
set "USERDATA=C:\Users\acer\Documents\GitHub\twitter-auto-poster-bot-ai\.twitter_user_data"

echo =====================================================================
echo  Connecting Twitter/X Account
echo =====================================================================
echo.
echo Launching Microsoft Edge for Twitter/X login...
echo 1. Sign into your Twitter/X account
echo 2. Once home timeline opens, session is saved permanently!
echo 3. Close the Edge window when done.
echo.

if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --user-data-dir="%USERDATA%" "https://x.com/home"
) else (
    start msedge --user-data-dir="%USERDATA%" "https://x.com/home"
)

echo Microsoft Edge launched! Complete your sign-in.
echo.
pause