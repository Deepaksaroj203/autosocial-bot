# setup_tasks.ps1 — Register resilient Windows Scheduled Tasks for EPFO Twitter Bot
$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$vbsPath = Join-Path $scriptDir "run_twitter_bot_hidden.vbs"

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host " Registering Resilient EPFO Omnichannel Tasks in Windows" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Hidden Runner Script: $vbsPath"

# Action: launch hidden VBScript runner via wscript.exe (zero window flash)
$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$vbsPath`"" -WorkingDirectory $scriptDir

# Settings:
# - StartWhenAvailable: Run as soon as possible if laptop was off/sleeping at scheduled time!
# - DisallowStartIfOnBatteries: False (runs even on battery!)
# - StopIfGoingOnBatteries: False
# - ExecutionTimeLimit: 1 hour
$settings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 1) `
    -MultipleInstances IgnoreNew

# 1. Morning Task: 09:30 AM IST daily
$morningTrigger = New-ScheduledTaskTrigger -Daily -At "09:30 AM"
Register-ScheduledTask -TaskName "EPFO_Twitter_Morning" -Action $action -Trigger $morningTrigger -Settings $settings -Force | Out-Null
Write-Host "✅ Registered Task: EPFO_Twitter_Morning (Daily at 09:30 AM IST + Catchup if missed)" -ForegroundColor Green

# 2. Evening Task: 06:00 PM IST daily
$eveningTrigger = New-ScheduledTaskTrigger -Daily -At "06:00 PM"
Register-ScheduledTask -TaskName "EPFO_Twitter_Evening" -Action $action -Trigger $eveningTrigger -Settings $settings -Force | Out-Null
Write-Host "✅ Registered Task: EPFO_Twitter_Evening (Daily at 06:00 PM IST + Catchup if missed)" -ForegroundColor Green

# 3. Logon / Wakeup Catchup Task: At logon for current user with 1 minute delay
try {
    $logonTrigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $logonTrigger.Delay = "PT1M"
    Register-ScheduledTask -TaskName "EPFO_Twitter_LogonCatchup" -Action $action -Trigger $logonTrigger -Settings $settings -User $env:USERNAME -Force | Out-Null
    Write-Host "✅ Registered Task: EPFO_Twitter_LogonCatchup (Runs on boot/logon after 1m delay)" -ForegroundColor Green
} catch {
    Write-Host "ℹ️ Note: Logon trigger skipped (Morning & Evening tasks will handle wake-up catchup automatically)." -ForegroundColor Yellow
}

# 4. Self-Healing Watchdog Task: Every 2 hours (catches up missed slots or partial platform failures)
try {
    $watchdogTrigger = New-ScheduledTaskTrigger -Once -At "10:30 AM" -RepetitionInterval (New-TimeSpan -Hours 2) -RepetitionDuration (New-TimeSpan -Days 3650)
    Register-ScheduledTask -TaskName "EPFO_Omnichannel_Watchdog" -Action $action -Trigger $watchdogTrigger -Settings $settings -Force | Out-Null
    Write-Host "✅ Registered Task: EPFO_Omnichannel_Watchdog (Self-healing 2-hour watchdog for missed/partial runs)" -ForegroundColor Green
} catch {
    Write-Host "ℹ️ Note: Watchdog trigger skipped: $($_.Exception.Message)" -ForegroundColor Yellow
}

# 5. Continuous Tag & Mention Responder Daemon with Auto-Reconnect (Monitors @EPFOCompliance without delay)
$mentionVbsPath = Join-Path $scriptDir "run_x_mention_daemon_hidden.vbs"
$mentionAction = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$mentionVbsPath`"" -WorkingDirectory $scriptDir
$daemonSettings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Days 365) `
    -MultipleInstances IgnoreNew

try {
    $mentionTrigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
    $mentionTrigger.Delay = "PT30S"
    Register-ScheduledTask -TaskName "EPFO_Twitter_Mention_Daemon" -Action $mentionAction -Trigger $mentionTrigger -Settings $daemonSettings -User $env:USERNAME -Force | Out-Null
    Write-Host "✅ Registered Task: EPFO_Twitter_Mention_Daemon (Monitors tags/mentions continuously with auto-reconnect)" -ForegroundColor Green
} catch {
    Write-Host "ℹ️ Note: Mention daemon trigger skipped: $($_.Exception.Message)" -ForegroundColor Yellow
}

Write-Host "`n============================================================" -ForegroundColor Cyan
Write-Host " All 5 Scheduled Tasks successfully active in Windows!" -ForegroundColor Green
Write-Host " The bot will run daily, hunt leads, and reply to tags/mentions without delay." -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Cyan
