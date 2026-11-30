@echo off
title Autonomous EPFO Lead Hunter for X (Twitter)
cd /d "%~dp0"
set "PATH=C:\Users\acer\.local\nodejs;C:\Users\acer\.local\bin;%PATH%"

echo =====================================================================
echo  EPFO LEAD HUNTER & CONVERSION ENGINE FOR X (TWITTER)
echo  Searches live EPFO distress, diagnoses errors, and funnels to WhatsApp
echo =====================================================================
echo.

node x_lead_hunter.js %*

echo.
echo [Lead Hunter execution finished]
pause
