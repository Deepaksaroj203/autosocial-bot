// omnichannel_runner.js — Master Social Autopilot Runner for LinkedIn, Instagram, Facebook & Twitter
// Coordinates cross-platform posting with offline resilience, active internet watchdog, and daily tracking.

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const dns = require("dns");
const https = require("https");
const GenAI = require("@google/generative-ai");

const { generateOmnichannelPost, savePostedHeadline, advanceSeriesDay } = require("./omnichannel_content");
const { generateSocialCard } = require("./social_image_generator");
const { postToLinkedIn } = require("./linkedin_poster");
const { postToInstagram } = require("./instagram_poster");
const { postToFacebook } = require("./facebook_poster");
const { postThreadViaBrowser } = require("./browser_poster");
const { enforceLicense } = require("./license_guard");

const STATUS_FILE = path.join(__dirname, "omnichannel_posting_status.json");
const LOG_FILE = path.join(__dirname, "omnichannel_runner.log");

function log(msg) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + "\n", "utf8");
  } catch (_) {}
}

function checkInternet() {
  return new Promise((resolve) => {
    dns.lookup("dns.google", { timeout: 4000 }, (err) => {
      if (!err) return resolve(true);
      const req = https.get("https://www.google.com", { timeout: 5000 }, (res) => {
        resolve(res.statusCode >= 200 && res.statusCode < 400);
      });
      req.on("error", () => resolve(false));
      req.setTimeout(5000, () => {
        req.destroy();
        resolve(false);
      });
    });
  });
}

async function waitForInternet(maxWaitMinutes = 30, checkIntervalSec = 15) {
  log("🔍 Checking active internet connection...");
  if (await checkInternet()) {
    log("🌐 Internet connection active.");
    return true;
  }

  log(`⏳ [OFFLINE] No active internet connection. Polling every ${checkIntervalSec}s (timeout: ${maxWaitMinutes}m)...`);
  const startTime = Date.now();
  const maxWaitMs = maxWaitMinutes * 60 * 1000;

  while (Date.now() - startTime < maxWaitMs) {
    await new Promise((r) => setTimeout(r, checkIntervalSec * 1000));
    if (await checkInternet()) {
      log("🌐 Connection restored!");
      return true;
    }
  }

  log("❌ Internet polling timeout reached.");
  return false;
}

async function runOmnichannel({ platforms = ["linkedin", "instagram", "facebook", "twitter"] } = {}) {
  log(`🚀 Starting Omnichannel Autopilot Runner for targets: [${platforms.join(", ")}]`);

  const online = await waitForInternet();
  if (!online) {
    log("🛑 Aborting run: No internet connection.");
    return false;
  }

  // Enforce Scoped License Key & Anti-Sharing Device Lock before any module runs
  let licensedPlatforms = platforms;
  try {
    const auth = await enforceLicense(platforms);
    licensedPlatforms = auth.allowedPlatforms;
    if (!auth.ownerMode) {
      log(`🔑 License active [${auth.planCode}] — permitted modules: [${licensedPlatforms.join(", ")}]`);
    }
  } catch (licErr) {
    log(licErr.message);
    return { success: false, blocked: true, error: licErr.message, results: {} };
  }
  platforms = licensedPlatforms;

  const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
  if (!GEMINI_API_KEY) {
    log("❌ GEMINI_API_KEY missing from environment.");
    return false;
  }

  const genAI = new GenAI.GoogleGenerativeAI(GEMINI_API_KEY);

  log("📰 Synthesizing authoritative regulatory news & cross-platform copy...");
  const content = await generateOmnichannelPost(genAI);
  log(`📌 Master Headline: "${content.headline}"`);

  const results = {};

  async function dispatchWithRetry(key, label, emoji, fn) {
    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        log(`${emoji} Dispatching to ${label}${attempt > 1 ? ` (Retry ${attempt}/${maxAttempts})` : ""}...`);
        const res = await fn();
        if (res && res.skipped) {
          results[key] = "SKIPPED: " + res.reason;
          log(`ℹ️ ${label} skipped: ${res.reason}`);
          return;
        }
        results[key] = "SUCCESS";
        log(`✅ ${label} publication complete.`);
        return;
      } catch (e) {
        log(`⚠️ ${label} failed (attempt ${attempt}/${maxAttempts}): ${e.message}`);
        results[key] = "FAILED: " + e.message;
        if (attempt < maxAttempts) {
          log(`⏳ Waiting 5s before retrying ${label}...`);
          await new Promise((r) => setTimeout(r, 5000));
        }
      }
    }
  }

  const buildCardOpts = (platform) => ({
    platform,
    headline: content.headline,
    category: content.category,
    categoryBadge: content.categoryBadge,
    governanceTag: content.governanceTag,
    statNumber: content.statNumber,
    statLabel: content.statLabel,
    subStat: content.subStat,
    keyPoints: content.keyPoints,
    insight: content.insight,
    resourceTitle: content.resourceTitle,
    resourceUrl: content.resourceUrl,
    source: content.source,
    pubDate: content.pubDate,
    trendingHashtags: content.trendingHashtags,
  });

  // 1. LinkedIn Publication
  if (platforms.includes("linkedin")) {
    let cardPath = null;
    await dispatchWithRetry("linkedin", "LinkedIn", "💼", async () => {
      if (!cardPath) cardPath = await generateSocialCard(buildCardOpts("linkedin"));
      return await postToLinkedIn(content.linkedin, cardPath, { interactive: false });
    });
  }

  // 2. Instagram Publication
  if (platforms.includes("instagram")) {
    let cardPath = null;
    await dispatchWithRetry("instagram", "Instagram", "📸", async () => {
      if (!cardPath) cardPath = await generateSocialCard(buildCardOpts("instagram"));
      return await postToInstagram(content.instagram, cardPath, { interactive: false });
    });
  }

  // 3. Facebook Publication
  if (platforms.includes("facebook")) {
    let cardPath = null;
    await dispatchWithRetry("facebook", "Facebook", "📢", async () => {
      if (!cardPath) cardPath = await generateSocialCard(buildCardOpts("facebook"));
      return await postToFacebook(content.facebook, cardPath, { interactive: false });
    });
  }

  // 4. Twitter / X Publication
  if (platforms.includes("twitter") || platforms.includes("x")) {
    let cardPath = null;
    await dispatchWithRetry("twitter", "Twitter / X", "🐦", async () => {
      if (!cardPath) cardPath = await generateSocialCard(buildCardOpts("twitter"));
      return await postThreadViaBrowser(content.twitter, cardPath, { interactive: false });
    });
  }

  // Save run history and recorded posted headline only if at least one platform published successfully
  const anySuccess = Object.values(results).some(v => v === "SUCCESS");
  if (content && content.headline && anySuccess) {
    try {
      savePostedHeadline(
        content.headline,
        content.source,
        content.pubDate || "",
        (content.article && content.article.title) || ""
      );
      log(`📝 Recorded headline "${content.headline}" to posted history.`);

      const nextDay = advanceSeriesDay();
      log(`📈 Advanced Series Counter to Day ${nextDay}.`);
    } catch (_) {}
  }

  const statusData = {
    lastRunAt: new Date().toISOString(),
    headline: content.headline,
    results,
  };

  try {
    fs.writeFileSync(STATUS_FILE, JSON.stringify(statusData, null, 2), "utf8");
  } catch (_) {}

  log(`🎉 Omnichannel run completed. Summary: ${JSON.stringify(results)}`);
  return {
    success: true,
    headline: content.headline,
    source: content.source,
    resourceUrl: content.resourceUrl,
    results,
  };
}

// Parse command line flags: --platforms=all or --platforms=linkedin,instagram
if (require.main === module) {
  const args = process.argv.slice(2);
  let requestedPlatforms = ["linkedin", "instagram", "facebook", "twitter"];

  const platformArg = args.find((a) => a.startsWith("--platforms=") || a.startsWith("--platform="));
  if (platformArg) {
    const val = platformArg.split("=")[1].toLowerCase().trim();
    if (val !== "all") {
      requestedPlatforms = val.split(",").map((s) => s.trim());
    }
  }

  runOmnichannel({ platforms: requestedPlatforms })
    .then(() => process.exit(0))
    .catch((err) => {
      log(`💥 Fatal Omnichannel error: ${err.message}`);
      process.exit(1);
    });
}

module.exports = {
  runOmnichannel,
};
