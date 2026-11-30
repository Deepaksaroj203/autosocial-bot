@echo off
title X (Twitter) EPFO Tag & Mention Responder Daemon
cd /d "C:\Users\acer\Documents\GitHub\twitter-auto-poster-bot-ai"
set PATH=C:\Users\acer\.local\nodejs;C:\Users\acer\.local\bin;%PATH%
echo ================================================================
echo Starting Autonomous X (Twitter) Mention & Tag Responder Daemon
echo ================================================================
node x_mention_daemon.js
pause
