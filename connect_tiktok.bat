@echo off
title Connect TikTok Account
set "USERDATA=C:\Users\acer\Documents\GitHub\twitter-auto-poster-bot-ai\.tiktok_user_data"

echo =====================================================================
echo  Connecting TikTok Account
echo =====================================================================
echo.
echo Launching Microsoft Edge for TikTok login...
echo 1. Sign into your TikTok account
echo 2. Once dashboard opens, session is saved permanently!
echo 3. Close the Edge window when done.
echo.

if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --user-data-dir="%USERDATA%" "https://www.tiktok.com/upload"
) else (
    start msedge --user-data-dir="%USERDATA%" "https://www.tiktok.com/upload"
)

echo Microsoft Edge launched! Complete your sign-in.
echo.
pause