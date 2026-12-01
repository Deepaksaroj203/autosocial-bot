// x_mention_daemon.js — Persistent X (Twitter) Mention & Tag Responder Daemon with Auto-Reconnect
// Monitors tags/mentions to @EPFOCompliance without delay.
// Auto-detects network drops and resumes immediately upon internet reconnection.

require("dotenv").config();
const path = require("path");
const fs = require("fs");
const dns = require("dns");
const https = require("https");
const { runMentionCheckOnce, huntAndResolveEpfoLeads, OUR_TWITTER_HANDLE } = require("./x_lead_hunter");

const LOG_FILE = path.join(__dirname, "x_mention_daemon.log");
const LOCK_FILE = path.join(__dirname, "daily_runner.lock");
const PID_FILE = path.join(__dirname, "x_mention_daemon.pid");
// Active window: 08:00 AM to 10:00 PM (22:00) IST -> 14 hours/day
const ACTIVE_START_HOUR_IST = 8;
const ACTIVE_END_HOUR_IST = 22;
// Check 6 times daily (between 4 and 7 times) = every 2h 15m during active hours
const CHECK_INTERVAL_MS = 135 * 60 * 1000;
const SLEEP_POLL_MS = 5 * 60 * 1000;       // Light check every 5m to detect 08:00 AM / interval
const OFFLINE_CHECK_MS = 15 * 1000;        // Poll every 15s when waiting for internet

let isRunning = true;
let isOffline = false;
let isProcessing = false;
let lastCycleTime = 0;
let loggedSleepWindow = false;

function getIstHour() {
  try {
    const hourStr = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hour12: false
    }).format(new Date());
    return parseInt(hourStr, 10);
  } catch (_) {
    const utcNow = new Date();
    const istMs = utcNow.getTime() + 330 * 60 * 1000;
    return new Date(istMs).getUTCHours();
  }
}

function isWithinActiveHoursIST() {
  const h = getIstHour();
  return h >= ACTIVE_START_HOUR_IST && h < ACTIVE_END_HOUR_IST;
}

function log(msg) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] [TAG-DAEMON] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + "\n", "utf8");
  } catch (_) {}
}

function checkInternetConnectivity() {
  return new Promise((resolve) => {
    dns.lookup("x.com", (err) => {
      if (!err) return resolve(true);
      dns.lookup("google.com", (err2) => {
        if (!err2) return resolve(true);
        // Fallback probe
        const req = https.get("https://1.1.1.1", { timeout: 3500 }, (res) => {
          resolve(true);
        });
        req.on("error", () => resolve(false));
        req.on("timeout", () => {
          req.destroy();
          resolve(false);
        });
      });
    });
  });
}

function isRunnerLockActive() {
  try {
    if (fs.existsSync(LOCK_FILE)) {
      const stat = fs.statSync(LOCK_FILE);
      const ageMinutes = (Date.now() - stat.mtimeMs) / 60000;
      if (ageMinutes < 25) {
        return true;
      }
    }
  } catch (_) {}
  return false;
}

async function performTagCheckCycle(reason = "scheduled") {
  if (!isWithinActiveHoursIST()) {
    if (!loggedSleepWindow) {
      log(`🌙 Outside active duty hours (08:00–22:00 IST, current IST hour=${getIstHour()}). Sleeping until 08:00 AM IST.`);
      loggedSleepWindow = true;
    }
    return;
  }
  loggedSleepWindow = false;

  if (isProcessing) {
    log("⏳ Previous check cycle still active. Skipping concurrent run.");
    return;
  }

  if (isRunnerLockActive()) {
    log("🔒 Daily runner is currently active. Yielding browser to prevent profile collision.");
    return;
  }

  isProcessing = true;
  lastCycleTime = Date.now();
  try {
    log(`🔎 Starting X Outreach & Follow-Up Cycle (trigger: ${reason}) — checking replies, mentions, DMs & recent EPFO distress...`);
    const huntRes = await huntAndResolveEpfoLeads({ maxLeads: 4 });
    if (huntRes && huntRes.success) {
      log(`✅ Cycle completed: ${huntRes.leadsContacted || 0} lead(s)/follow-up(s)/DM(s) handled & funneled to WhatsApp AI Bot.`);
    } else {
      log(`ℹ️ Cycle outcome: ${huntRes ? huntRes.reason || huntRes.error : "Unknown"}`);
    }
  } catch (err) {
    log(`❌ Error during outreach cycle: ${err.message}`);
  } finally {
    isProcessing = false;
  }
}

function acquireSingleInstanceLock() {
  try {
    if (fs.existsSync(PID_FILE)) {
      const oldPid = parseInt(fs.readFileSync(PID_FILE, "utf8").trim(), 10);
      if (oldPid && oldPid !== process.pid) {
        try {
          process.kill(oldPid, 0); // Check if process is alive
          log(`⚠️ Another x_mention_daemon instance (PID ${oldPid}) is already running. Exiting duplicate instance.`);
          return false;
        } catch (_) {
          // Stale PID file, safe to overwrite
        }
      }
    }
    fs.writeFileSync(PID_FILE, String(process.pid), "utf8");
    const cleanupPid = () => {
      try {
        if (fs.existsSync(PID_FILE) && fs.readFileSync(PID_FILE, "utf8").trim() === String(process.pid)) {
          fs.unlinkSync(PID_FILE);
        }
      } catch (_) {}
    };
    process.on("exit", cleanupPid);
    return true;
  } catch (err) {
    log(`⚠️ PID lock warning: ${err.message}`);
    return true;
  }
}

async function startDaemon() {
  if (!acquireSingleInstanceLock()) {
    process.exit(0);
  }
  log("================================================================");
  log(`🚀 Starting Autonomous X (Twitter) Outreach, Follow-Up & DM Daemon`);
  log(`🎯 Monitored Handle: ${OUR_TWITTER_HANDLE}`);
  log(`⏰ Daily Duty Window: 08:00 AM – 10:00 PM IST | Interval: ${Math.round(CHECK_INTERVAL_MS / 60000)}m (~6 checks/day)`);
  log("================================================================");

  // Initial check upon startup (if within active window)
  const onlineAtStart = await checkInternetConnectivity();
  if (onlineAtStart) {
    isOffline = false;
    await performTagCheckCycle("startup");
  } else {
    isOffline = true;
    log("⚠️ No internet connection detected at startup. Daemon in standby, waiting for connectivity...");
  }

  // Main Event Loop
  while (isRunning) {
    const sleepDuration = isOffline ? OFFLINE_CHECK_MS : SLEEP_POLL_MS;
    await new Promise((r) => setTimeout(r, sleepDuration));

    if (!isRunning) break;

    const hasInternet = await checkInternetConnectivity();

    if (!hasInternet) {
      if (!isOffline) {
        isOffline = true;
        log("📡 [OFFLINE] Internet connection dropped. Standing by for auto-reconnect...");
      }
      continue;
    }

    // Internet is active
    if (isOffline) {
      isOffline = false;
      log("⚡ [ONLINE] Internet connection restored!");
      if (Date.now() - lastCycleTime >= 30 * 60 * 1000) {
        await performTagCheckCycle("internet_restored");
      }
    } else if (Date.now() - lastCycleTime >= CHECK_INTERVAL_MS) {
      await performTagCheckCycle("scheduled_daily_check");
    }
  }

  log("🛑 Daemon stopped gracefully.");
}

process.on("SIGINT", () => {
  log("🛑 SIGINT received. Shutting down daemon...");
  isRunning = false;
});

process.on("SIGTERM", () => {
  log("🛑 SIGTERM received. Shutting down daemon...");
  isRunning = false;
});

process.on("uncaughtException", (err) => {
  log(`💥 Uncaught Exception in Daemon: ${err.message}\n${err.stack}`);
});

process.on("unhandledRejection", (reason) => {
  log(`💥 Unhandled Rejection in Daemon: ${reason}`);
});

if (require.main === module) {
  startDaemon();
}

module.exports = {
  checkInternetConnectivity,
  performTagCheckCycle,
  startDaemon
};
