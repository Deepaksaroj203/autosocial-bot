// omnichannel_engagement_helper.js
// Safe, anti-spam Inbound DM + Public Comment Solution Helper for Instagram, Facebook, and LinkedIn.
// Enforces strict per-platform daily caps, cooldowns, zero-link public comments, and clean corporatecompliance.in DM funnels.

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const GenAI = require("@google/generative-ai");
const { humanizeInstagramCaption } = require("./omnichannel_content");

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const LOCAL_EPFO_API_URL = (process.env.LOCAL_EPFO_API_URL || process.env.LOCAL_API_URL || "http://127.0.0.1:8000").trim();
const WEB_EPFO_API_URL = (process.env.WEB_EPFO_API_URL || "https://corporatecompliance.in/api/epfo-copilot/ask").trim();
const EPFO_API_KEY = (process.env.EPFO_API_KEY || "epfo-admin-key-2026").trim();

const PORTAL_URL = "https://corporatecompliance.in";
const WA_CLEAN_LINK = "https://wa.me/919855576034";
const TRACKER_FILE = path.join(__dirname, "engagement_tracker.json");
const LOG_FILE = path.join(__dirname, "omnichannel_engagement.log");

const PLATFORM_RULES = {
  instagram: {
    userDataDir: path.join(__dirname, ".instagram_user_data"),
    maxPublicCommentsPerDay: 5,
    maxDmRepliesPerDay: 15,
    minCommentGapMs: 15 * 60 * 1000,
    allowLinksInComment: false,
  },
  facebook: {
    userDataDir: path.join(__dirname, ".facebook_user_data"),
    maxPublicCommentsPerDay: 5,
    maxDmRepliesPerDay: 15,
    minCommentGapMs: 15 * 60 * 1000,
    allowLinksInComment: false,
  },
  linkedin: {
    userDataDir: path.join(__dirname, ".linkedin_user_data"),
    maxPublicCommentsPerDay: 3,
    maxDmRepliesPerDay: 10,
    minCommentGapMs: 20 * 60 * 1000,
    allowLinksInComment: false,
  },
};

const EPFO_DISTRESS_RE = /\b(epfo|epf|pf|uan|form\s*19|form\s*10c|form\s*13|joint\s*declaration|passbook|claim|reject|rejected|kyc|aadhaar|eps|pension|exit\s*date|transfer|grievance|cpgrams|epfigms)\b/i;

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + "\n", "utf8");
  } catch (_) {}
}

function todayKey() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

function loadTracker() {
  try {
    if (fs.existsSync(TRACKER_FILE)) {
      return JSON.parse(fs.readFileSync(TRACKER_FILE, "utf8"));
    }
  } catch (_) {}
  return { daily: {}, lastCommentAt: {}, repliedComments: {}, repliedDms: {} };
}

function saveTracker(tracker) {
  try {
    fs.writeFileSync(TRACKER_FILE, JSON.stringify(tracker, null, 2), "utf8");
  } catch (_) {}
}

function canAct(tracker, platform, kind) {
  const rules = PLATFORM_RULES[platform];
  if (!rules) return false;
  const day = todayKey();
  const countKey = `${day}:${platform}:${kind}`;
  const used = tracker.daily?.[countKey] || 0;
  if (kind === "comment") {
    if (used >= rules.maxPublicCommentsPerDay) return false;
    const lastTs = tracker.lastCommentAt?.[platform] || 0;
    if (Date.now() - lastTs < rules.minCommentGapMs) return false;
    return true;
  }
  return used < rules.maxDmRepliesPerDay;
}

function recordAction(tracker, platform, kind, itemKey) {
  const day = todayKey();
  const countKey = `${day}:${platform}:${kind}`;
  tracker.daily = tracker.daily || {};
  tracker.daily[countKey] = (tracker.daily[countKey] || 0) + 1;
  if (kind === "comment") {
    tracker.lastCommentAt = tracker.lastCommentAt || {};
    tracker.lastCommentAt[platform] = Date.now();
    tracker.repliedComments = tracker.repliedComments || {};
    tracker.repliedComments[itemKey] = new Date().toISOString();
  } else {
    tracker.repliedDms = tracker.repliedDms || {};
    tracker.repliedDms[itemKey] = new Date().toISOString();
  }
  saveTracker(tracker);
}

function stripUrls(text) {
  return String(text || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\bwa\.me\/\S+/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

async function fetchEpfoIntelligence(queryText) {
  const headers = { "Content-Type": "application/json", "X-API-Key": EPFO_API_KEY };
  try {
    const res = await fetch(`${LOCAL_EPFO_API_URL}/v1/copilot/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query: queryText.slice(0, 1000) }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = await res.json();
      const ans = data.answer_markdown || data.answer;
      if (ans) return String(ans).slice(0, 1500);
    }
  } catch (_) {}
  try {
    const res = await fetch(WEB_EPFO_API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ question: queryText.slice(0, 1000) }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const data = await res.json();
      const ans = data.answer || data.analysis || data.response;
      if (ans) return String(ans).slice(0, 1500);
    }
  } catch (_) {}
  return "";
}

async function generateSafePlatformReply({ platform, kind, userText, senderName = "Friend" }) {
  const intel = await fetchEpfoIntelligence(userText);
  const isComment = kind === "comment";

  if (GEMINI_API_KEY) {
    try {
      const genAI = new GenAI.GoogleGenerativeAI(GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({
        model: "gemini-flash-lite-latest",
        generationConfig: { temperature: 0.25, maxOutputTokens: 280 },
      });
      const prompt = isComment
        ? `You are a helpful EPFO & compliance advisor replying to a public ${platform} comment from ${senderName}.
Comment: "${userText.slice(0, 500)}"
${intel ? `EPFO Context:\n${intel.slice(0, 800)}` : ""}
STRICT ANTI-SPAM RULES:
- Give a genuine, accurate 1-2 sentence EPFO answer tailored to their exact comment.
- NEVER include any URL, website link, https://, http://, or wa.me link.
- NEVER use em-dashes, AI buzzwords, or "Thanks for reaching out".
- End naturally with: "Feel free to DM us PF if you want us to check your exact error."
- Keep under 280 characters total, plain text.`
        : `You are a helpful EPFO advisor at CorporateCompliance replying to an inbound ${platform} DM from ${senderName}.
Message: "${userText.slice(0, 1000)}"
${intel ? `EPFO Context:\n${intel.slice(0, 1000)}` : ""}
RULES:
- Answer their EPFO issue accurately in 2-3 short sentences.
- Direct them to ${PORTAL_URL} for full end-to-end resolution or WhatsApp Desk ${WA_CLEAN_LINK} (NO ?text= or %20 query params).
- Include "[Independent Advisory Desk — Not Affiliated with EPFO/Govt]".
- Keep under 600 characters, plain text, no em-dashes.`;

      const resp = await model.generateContent({ contents: [{ role: "user", parts: [{ text: prompt }] }] });
      let text = resp.response.text().trim();
      if (isComment) {
        text = stripUrls(text).replace(/\s*[—–]\s*/g, ", ");
        if (platform === "instagram") {
          text = humanizeInstagramCaption(text).replace(/#[A-Za-z0-9_]+/g, "").trim();
        }
        return text.slice(0, 300);
      }
      if (!text.includes("corporatecompliance.in")) {
        text += `\n\nComplete end-to-end resolution: ${PORTAL_URL}\nWhatsApp Desk: ${WA_CLEAN_LINK}\n[Independent Advisory Desk — Not Affiliated with EPFO/Govt]`;
      }
      return text;
    } catch (err) {
      log(`⚠️ Gemini (${platform}/${kind}) fallback: ${err.message}`);
    }
  }

  if (isComment) {
    return "Check your UAN Member Passbook and KYC/father name details against Aadhaar. If rejected repeatedly, file a Joint Declaration or CPGRAMS escalation. Feel free to DM us PF if you want us to check your exact error.";
  }
  return `Hi ${senderName}! For a complete 1-on-1 EPFO passbook audit, Joint Declaration, and claim resolution, start at ${PORTAL_URL} or message our WhatsApp Desk: ${WA_CLEAN_LINK}\n\n[Independent Advisory Desk — Not Affiliated with EPFO/Govt]`;
}

async function launchProfile(userDataDir) {
  try {
    return await chromium.launchPersistentContext(userDataDir, {
      channel: "msedge",
      headless: false,
      viewport: { width: 1280, height: 850 },
      args: ["--disable-blink-features=AutomationControlled"],
      timeout: 20000,
    });
  } catch (_) {
    return await chromium.launchPersistentContext(userDataDir, {
      headless: false,
      viewport: { width: 1280, height: 850 },
      args: ["--disable-blink-features=AutomationControlled"],
      timeout: 20000,
    });
  }
}

async function runInstagramCycle(tracker) {
  let ctx;
  try {
    ctx = await launchProfile(PLATFORM_RULES.instagram.userDataDir);
    const page = ctx.pages()[0] || (await ctx.newPage());
    await page.goto("https://www.instagram.com/direct/inbox/", { waitUntil: "domcontentloaded", timeout: 25000 });
    await page.waitForTimeout(3500);
    if (page.url().includes("/accounts/login")) {
      log("⚠️ Instagram session not logged in; skipping cycle.");
      return;
    }
    const threads = page.locator('[role="listitem"], [role="button"]').filter({ hasText: /PF|EPFO|UAN|claim|reject|help/i });
    const count = Math.min(await threads.count(), 3);
    for (let i = 0; i < count; i++) {
      if (!canAct(tracker, "instagram", "dm")) break;
      const preview = (await threads.nth(i).innerText().catch(() => "")).trim();
      const dmKey = `ig:${preview.slice(0, 60)}`;
      if (!preview || tracker.repliedDms?.[dmKey] || !EPFO_DISTRESS_RE.test(preview)) continue;
      await threads.nth(i).click().catch(() => {});
      await page.waitForTimeout(2000);
      const box = page.locator('div[role="textbox"][contenteditable="true"]').first();
      if (await box.isVisible({ timeout: 2000 }).catch(() => false)) {
        const reply = await generateSafePlatformReply({ platform: "instagram", kind: "dm", userText: preview });
        await box.click();
        await page.keyboard.insertText(reply);
        await page.keyboard.press("Enter");
        recordAction(tracker, "instagram", "dm", dmKey);
        log(`✅ [IG DM] Replied safely to unread EPFO inquiry.`);
        await page.waitForTimeout(4000);
      }
    }
  } catch (err) {
    log(`⚠️ Instagram cycle error: ${err.message}`);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
  }
}

async function runFacebookCycle(tracker) {
  let ctx;
  try {
    ctx = await launchProfile(PLATFORM_RULES.facebook.userDataDir);
    const page = ctx.pages()[0] || (await ctx.newPage());
    await page.goto("https://www.facebook.com/messages/", { waitUntil: "domcontentloaded", timeout: 25000 });
    await page.waitForTimeout(3500);
    if (page.url().includes("/login")) {
      log("⚠️ Facebook session not logged in; skipping cycle.");
      return;
    }
    const rows = page.locator('[role="row"], [role="listitem"]').filter({ hasText: /PF|EPFO|UAN|claim|reject/i });
    const count = Math.min(await rows.count(), 3);
    for (let i = 0; i < count; i++) {
      if (!canAct(tracker, "facebook", "dm")) break;
      const preview = (await rows.nth(i).innerText().catch(() => "")).trim();
      const dmKey = `fb:${preview.slice(0, 60)}`;
      if (!preview || tracker.repliedDms?.[dmKey] || !EPFO_DISTRESS_RE.test(preview)) continue;
      await rows.nth(i).click().catch(() => {});
      await page.waitForTimeout(2000);
      const box = page.locator('div[role="textbox"][contenteditable="true"]').last();
      if (await box.isVisible({ timeout: 2000 }).catch(() => false)) {
        const reply = await generateSafePlatformReply({ platform: "facebook", kind: "dm", userText: preview });
        await box.click();
        await page.keyboard.insertText(reply);
        await page.keyboard.press("Enter");
        recordAction(tracker, "facebook", "dm", dmKey);
        log(`✅ [FB DM] Replied safely to unread EPFO inquiry.`);
        await page.waitForTimeout(4000);
      }
    }
  } catch (err) {
    log(`⚠️ Facebook cycle error: ${err.message}`);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
  }
}

async function runLinkedInCycle(tracker) {
  let ctx;
  try {
    ctx = await launchProfile(PLATFORM_RULES.linkedin.userDataDir);
    const page = ctx.pages()[0] || (await ctx.newPage());
    await page.goto("https://www.linkedin.com/messaging/", { waitUntil: "domcontentloaded", timeout: 25000 });
    await page.waitForTimeout(3500);
    if (page.url().includes("/login") || page.url().includes("/uas/")) {
      log("⚠️ LinkedIn session not logged in; skipping cycle.");
      return;
    }
    const items = page.locator("li.msg-conversation-listitem").filter({ hasText: /PF|EPFO|UAN|claim|reject|compliance/i });
    const count = Math.min(await items.count(), 2);
    for (let i = 0; i < count; i++) {
      if (!canAct(tracker, "linkedin", "dm")) break;
      const preview = (await items.nth(i).innerText().catch(() => "")).trim();
      const dmKey = `li:${preview.slice(0, 60)}`;
      if (!preview || tracker.repliedDms?.[dmKey] || !EPFO_DISTRESS_RE.test(preview)) continue;
      await items.nth(i).click().catch(() => {});
      await page.waitForTimeout(2000);
      const box = page.locator('div.msg-form__contenteditable[contenteditable="true"]').first();
      if (await box.isVisible({ timeout: 2000 }).catch(() => false)) {
        const reply = await generateSafePlatformReply({ platform: "linkedin", kind: "dm", userText: preview });
        await box.click();
        await page.keyboard.insertText(reply);
        const sendBtn = page.locator("button.msg-form__send-button").first();
        if (await sendBtn.isVisible().catch(() => false)) await sendBtn.click();
        else await page.keyboard.press("Enter");
        recordAction(tracker, "linkedin", "dm", dmKey);
        log(`✅ [LinkedIn DM] Replied safely to inbound EPFO inquiry.`);
        await page.waitForTimeout(4000);
      }
    }
  } catch (err) {
    log(`⚠️ LinkedIn cycle error: ${err.message}`);
  } finally {
    if (ctx) await ctx.close().catch(() => {});
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const platformArg = (args.find((a) => a.startsWith("--platform=")) || "--platform=all").split("=")[1];
  const tracker = loadTracker();

  if (dryRun) {
    for (const p of ["instagram", "facebook", "linkedin"]) {
      const cReply = await generateSafePlatformReply({
        platform: p,
        kind: "comment",
        userText: "Sir mera Form 19 reject ho gaya due to father name mismatch",
      });
      const dReply = await generateSafePlatformReply({
        platform: p,
        kind: "dm",
        userText: "Need help with EPF transfer and Joint Declaration",
      });
      console.log(`=== ${p.toUpperCase()} DRY-RUN ===\nCOMMENT: ${cReply}\nDM: ${dReply}\n`);
    }
    return;
  }

  if (platformArg === "all" || platformArg === "instagram") await runInstagramCycle(tracker);
  if (platformArg === "all" || platformArg === "facebook") await runFacebookCycle(tracker);
  if (platformArg === "all" || platformArg === "linkedin") await runLinkedInCycle(tracker);
}

if (require.main === module) {
  main().catch((err) => {
    log(`❌ Fatal error: ${err.message}`);
    process.exit(1);
  });
}

module.exports = {
  PLATFORM_RULES,
  canAct,
  recordAction,
  stripUrls,
  generateSafePlatformReply,
};
