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
const POLL_INTERVAL_MS = 2 * 60 * 1000; // Check mentions every 2 minutes
const OFFLINE_CHECK_MS = 10 * 1000;     // Poll every 10s when waiting for internet
const DAILY_HUNT_INTERVAL_MS = 6 * 60 * 60 * 1000; // Trigger broad lead hunt every 6 hours

let isRunning = true;
let isOffline = false;
let isProcessing = false;
let lastDailyHuntTime = 0;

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
  if (isProcessing) {
    log("⏳ Previous check cycle still active. Skipping concurrent run.");
    return;
  }

  if (isRunnerLockActive()) {
    log("🔒 Daily runner is currently active. Yielding browser to prevent profile collision.");
    return;
  }

  isProcessing = true;
  try {
    log(`🔎 Checking for direct tags/mentions to ${OUR_TWITTER_HANDLE} (trigger: ${reason})...`);
    const result = await runMentionCheckOnce({ maxMentions: 5 });
    if (result && result.success) {
      if (result.mentionsContacted > 0) {
        log(`🎯 Answered ${result.mentionsContacted} tagged lead(s) immediately without delay!`);
      } else {
        log(`✅ Mentions stream checked. No unanswered tags found.`);
      }
    } else {
      log(`ℹ️ Mentions check outcome: ${result ? result.reason || result.error : "Unknown"}`);
    }

    // Check if daily lead hunt is due
    const now = Date.now();
    if (now - lastDailyHuntTime > DAILY_HUNT_INTERVAL_MS) {
      log("⏰ Periodic broad EPFO lead hunt routine due. Initiating...");
      lastDailyHuntTime = now;
      try {
        const huntRes = await huntAndResolveEpfoLeads({ maxLeads: 3 });
        log(`🎯 Broad lead hunt completed: ${huntRes.leadsContacted || 0} leads resolved.`);
      } catch (huntErr) {
        log(`⚠️ Broad lead hunt error: ${huntErr.message}`);
      }
    }
  } catch (err) {
    log(`❌ Error during tag check cycle: ${err.message}`);
  } finally {
    isProcessing = false;
  }
}

async function startDaemon() {
  log("================================================================");
  log(`🚀 Starting Autonomous X (Twitter) Mention & Tag Responder Daemon`);
  log(`🎯 Monitored Handle: ${OUR_TWITTER_HANDLE}`);
  log(`⏱️ Check Interval: ${POLL_INTERVAL_MS / 1000}s | Auto-reconnect: ENABLED`);
  log("================================================================");

  // Initial check upon startup
  const onlineAtStart = await checkInternetConnectivity();
  if (onlineAtStart) {
    isOffline = false;
    log("🌐 Internet connection active at startup. Performing initial tag check...");
    await performTagCheckCycle("startup");
  } else {
    isOffline = true;
    log("⚠️ No internet connection detected at startup. Daemon in standby, waiting for connectivity...");
  }

  // Main Event Loop
  while (isRunning) {
    const sleepDuration = isOffline ? OFFLINE_CHECK_MS : POLL_INTERVAL_MS;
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
      // Transition from offline to online!
      isOffline = false;
      log("⚡ [ONLINE] Internet connection restored! Resuming immediate tag check without delay...");
      await performTagCheckCycle("internet_restored");
    } else {
      // Normal scheduled periodic poll
      await performTagCheckCycle("periodic_poll");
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
