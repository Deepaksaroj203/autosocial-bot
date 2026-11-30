// x_lead_hunter.js — Autonomous EPFO Lead Hunter & Conversion Engine for X (Twitter)
// Searches live EPFO distress queries, inspects uploaded error screenshots, diagnoses statutory issues,
// posts solution threads with verified corporatecompliance.in resources, and funnels leads to WhatsApp AI Bot (+91 98555 76034).

require("dotenv").config();
const path = require("path");
const fs = require("fs");
const https = require("https");
const { chromium } = require("playwright");
const GenAI = require("@google/generative-ai");
const { matchCorporateResource, loadCachedResources, CURATED_RESOURCES } = require("./corporate_catalog");

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
if (!GEMINI_API_KEY) {
  console.error("❌ Error: GEMINI_API_KEY is not set in .env.");
  process.exit(1);
}

const genAI = new GenAI.GoogleGenerativeAI(GEMINI_API_KEY);
const USER_DATA_DIR = path.join(__dirname, ".twitter_user_data");
const TRACKER_FILE = path.join(__dirname, "x_leads_tracker.json");
const LOG_FILE = path.join(__dirname, "x_lead_hunter.log");

const WA_PHONE = "919855576034";
const WA_PREFILLED_MSG = "Hi, I saw your reply on Twitter regarding my EPFO issue. Need 1-on-1 assistance.";
const WA_CONVERSION_LINK = `https://wa.me/${WA_PHONE}?text=${encodeURIComponent(WA_PREFILLED_MSG)}`;
const OUR_TWITTER_HANDLE = "@EPFOCompliance";

// Search queries targeting real members facing EPFO portal/claim distress
const SEARCH_QUERIES = [
  '(epfo OR @socialepfo) (rejection OR rejected OR stuck OR "not working" OR error OR grievance)',
  '(epfo) ("joint declaration" OR "date of exit" OR "claim status" OR "form 19" OR "form 10c" OR "kyc pending")',
  '(@socialepfo) (help OR pending OR passbook OR "uan")',
  '(epfo passbook) (error OR "not opening" OR "server error" OR "session expired")'
];

function log(msg) {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + "\n", "utf8");
  } catch (_) {}
}

function loadTracker() {
  if (fs.existsSync(TRACKER_FILE)) {
    try {
      return JSON.parse(fs.readFileSync(TRACKER_FILE, "utf8"));
    } catch (_) {}
  }
  return {
    version: "1.0.0",
    lastRunAt: null,
    totalLeadsContacted: 0,
    repliedTweets: {}, // tweetId -> { userHandle, tweetUrl, repliedAt, headline }
    repliedUsers: {},  // userHandle -> lastRepliedAt
    convertedLeads: []
  };
}

function saveTracker(tracker) {
  try {
    fs.writeFileSync(TRACKER_FILE, JSON.stringify(tracker, null, 2), "utf8");
  } catch (err) {
    log(`⚠️ Error saving tracker: ${err.message}`);
  }
}

/**
 * Checks if tweet or user was recently contacted to avoid duplicate replies or spam
 */
function hasBeenProcessed(tracker, tweetId, userHandle) {
  if (tracker.repliedTweets[tweetId]) return true;
  if (userHandle) {
    const cleanHandle = userHandle.toLowerCase().replace("@", "");
    const lastTime = tracker.repliedUsers[cleanHandle];
    if (lastTime) {
      const elapsedHours = (Date.now() - new Date(lastTime).getTime()) / (1000 * 60 * 60);
      if (elapsedHours < 72) return true; // Do not reply to same user within 72 hours
    }
  }
  return false;
}

/**
 * Evaluates whether a tweet describes a genuine EPFO problem / rejection
 */
function scoreTweetLead(tweetText, hasMedia = false) {
  if (!tweetText || typeof tweetText !== "string") return { isLead: false, score: 0 };
  const lower = tweetText.toLowerCase();

  // Exclude promotions, news broadcasters, government PR handles, or job circulars
  if (/\b(recruitment|vacancy|admit card|sarkari result|breaking news|live updates|stock market|share price)\b/i.test(lower)) {
    return { isLead: false, score: 0 };
  }

  const problemKeywords = [
    { pattern: /\b(reject|rejected|rejection)\b/i, weight: 30 },
    { pattern: /\b(stuck|pending|delay|delayed|holding|hold)\b/i, weight: 25 },
    { pattern: /\b(error|failed|failure|issue|problem|bug)\b/i, weight: 20 },
    { pattern: /\b(grievance|epfigms|complaint)\b/i, weight: 20 },
    { pattern: /\b(form\s*19|form\s*10c|form\s*31|form\s*10d|form\s*13)\b/i, weight: 20 },
    { pattern: /\b(joint\s*declaration|date\s*of\s*exit|doe|doj|overlap)\b/i, weight: 25 },
    { pattern: /\b(uan|member\s*id|passbook|kyc|aadhaar|pan)\b/i, weight: 15 },
    { pattern: /\b(help|please\s*help|solve|helpdesk|kindly)\b/i, weight: 15 },
    { pattern: /@socialepfo/i, weight: 25 },
  ];

  let score = 0;
  const matchedClues = [];
  for (const { pattern, weight } of problemKeywords) {
    if (pattern.test(lower)) {
      score += weight;
      matchedClues.push(pattern.source);
    }
  }

  // Personal distress signals
  if (/\b(my|mera|meri|applied|submitted|request|sir|sirji|please)\b/i.test(lower)) {
    score += 15;
  }

  // Attached screenshot is a huge indicator of portal error / rejection slip
  if (hasMedia) {
    score += 25;
    matchedClues.push("screenshot_attached");
  }

  const isLead = score >= 45;
  return { isLead, score, matchedClues };
}

/**
 * Downloads image buffer for Gemini Vision analysis
 */
function downloadImageBuffer(url) {
  return new Promise((resolve) => {
    https.get(url, (res) => {
      if (res.statusCode !== 200) return resolve(null);
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve(Buffer.concat(chunks)));
    }).on("error", () => resolve(null));
  });
}

/**
 * Uses Gemini AI + corporatecompliance.in Catalog to formulate an authoritative
 * solution-cum-advertisement 2-part tweet reply with direct WhatsApp link.
 */
async function generateSolutionTweet(tweetLead, imageBuffer = null) {
  const { userHandle, tweetText, tweetUrl } = tweetLead;
  const matchedResource = matchCorporateResource(tweetText, null, tweetLead.matchedClues?.join(" ") || "");
  const resourceUrl = matchedResource?.url || "https://corporatecompliance.in/cases/create?ref=x_lead";
  const resourceTitle = matchedResource?.title || "EPFO Statutory Compliance & Resolution Guide";

  const modelsToTry = ["gemini-flash-lite-latest", "gemini-flash-latest"];
  const isMention = !!tweetLead.isDirectMention;
  const leadContextDesc = isMention
    ? `This user directly TAGGED or MENTIONED @EPFOCompliance requesting urgent assistance.`
    : `A distressed PF member posted this tweet on X/Twitter:`;

  const prompt = `You are the Senior Statutory EPFO Advisor at CorporateCompliance (@EPFOCompliance).
${leadContextDesc}
User: ${userHandle}
Tweet Text: "${tweetText}"

Our verified resource on this topic:
Title: "${resourceTitle}"
URL: ${resourceUrl}
Our WhatsApp 1-on-1 Advisory Desk Link:
${WA_CONVERSION_LINK}

CRITICAL RULES:
1. Frame an authoritative, empathetic 2-part tweet response thread.
2. TWEET 1 (Diagnosis & Free Statutory Insight):
   - ${isMention ? `Start with "${userHandle} Hello! Thanks for reaching out to CorporateCompliance."` : `Start with "${userHandle} Hello!"`}
   - Restate the exact root cause of their error/rejection under statutory rules (e.g. portal verification hold, employer joint declaration, KYC mismatch, EPFO Vishwas guidelines).
   - Give 1 clear actionable step they or their employer must take.
   - Include the verified guide link: ${resourceUrl}
   - End with "(1/2)"
   - STRICT LIMIT: Total Tweet 1 length MUST BE UNDER 265 CHARACTERS.
3. TWEET 2 (1-on-1 Consultation Invite & WhatsApp Funnel):
   - Start with "${userHandle} If you need our certified EPFO specialist to audit your passbook & resolve this 1-on-1 end-to-end, connect directly with our WhatsApp Advisory Desk: 📲 ${WA_CONVERSION_LINK} (2/2)"
   - STRICT LIMIT: Total Tweet 2 length MUST BE UNDER 275 CHARACTERS.
4. Output ONLY valid JSON (no markdown formatting, no backticks) with fields:
   {"tweet1": "...", "tweet2": "...", "diagnosisSummary": "..."}`;

  for (const model of modelsToTry) {
    try {
      const parts = [];
      if (imageBuffer) {
        parts.push({
          inlineData: {
            mimeType: "image/jpeg",
            data: imageBuffer.toString("base64")
          }
        });
      }
      parts.push({ text: prompt });

      const aiModel = genAI.getGenerativeModel({
        model,
        generationConfig: { temperature: 0.2, maxOutputTokens: 600 }
      });

      const response = await aiModel.generateContent({ contents: [{ role: "user", parts }] });
      const rawText = response.response.text().trim();
      const cleanJson = rawText.replace(/^```json\s*|```$/gi, "").trim();
      const parsed = JSON.parse(cleanJson);

      if (parsed.tweet1 && parsed.tweet2) {
        // Enforce safety limits
        let t1 = parsed.tweet1.trim();
        let t2 = parsed.tweet2.trim();
        if (t1.length > 275) t1 = t1.slice(0, 270) + "... (1/2)";
        if (t2.length > 275) t2 = t2.slice(0, 270) + "... (2/2)";

        return {
          tweet1: t1,
          tweet2: t2,
          diagnosisSummary: parsed.diagnosisSummary || resourceTitle,
          resourceUrl
        };
      }
    } catch (err) {
      log(`⚠️ Gemini (${model}) generation error: ${err.message}`);
    }
  }

  // Robust deterministic fallback if Gemini fails
  const t1 = `${userHandle} Hello! This EPFO portal/claim rejection typically triggers due to employer KYC mismatch or portal declaration holds. Verify your Joint Declaration & passbook audit steps here: ${resourceUrl} (1/2)`;
  const t2 = `${userHandle} For 1-on-1 expert passbook audit & end-to-end resolution, chat with our specialist on WhatsApp: 📲 ${WA_CONVERSION_LINK} (2/2)`;

  return {
    tweet1: t1.slice(0, 270),
    tweet2: t2.slice(0, 275),
    diagnosisSummary: resourceTitle,
    resourceUrl
  };
}

/**
 * Dispatches the 2-part solution reply to the targeted tweet on X via Playwright
 */
async function postReplyToTweet(page, tweetLead, solution) {
  const { tweetUrl, userHandle, tweetId } = tweetLead;
  log(`🔗 Navigating to target tweet: ${tweetUrl}...`);
  await page.goto(tweetUrl, { waitUntil: "domcontentloaded", timeout: 40000 });
  await page.waitForTimeout(3000);

  // 1. Locate reply button on the main tweet
  const replyBtn = page.locator('button[data-testid="reply"]').first();
  await replyBtn.waitFor({ state: "visible", timeout: 15000 });
  await replyBtn.click({ force: true });
  await page.waitForTimeout(1500);

  // 2. Reply Modal
  const dialog = page.locator('div[role="dialog"][aria-modal="true"]').first();
  await dialog.waitFor({ state: "visible", timeout: 15000 });

  const textbox0 = dialog.locator('div[role="textbox"]').first();
  await textbox0.waitFor({ state: "visible", timeout: 10000 });
  await textbox0.click({ force: true });
  await page.waitForTimeout(300);

  log(`✍️ Inserting Tweet 1 to ${userHandle}...`);
  await page.keyboard.insertText(solution.tweet1);
  await page.waitForTimeout(1000);

  // 3. Chain Tweet 2 via "Add post" button
  const addBtn = dialog.locator('button[data-testid="addButton"], button[aria-label="Add post"]').first();
  if (await addBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
    log(`➕ Chaining Tweet 2 (1-on-1 Consultation Invite)...`);
    await addBtn.click({ force: true });
    await page.waitForTimeout(1500);

    const textbox1 = dialog.locator('div[role="textbox"]').nth(1);
    if (await textbox1.isVisible({ timeout: 5000 }).catch(() => false)) {
      await textbox1.click({ force: true });
      await page.waitForTimeout(300);
      await page.keyboard.insertText(solution.tweet2);
      await page.waitForTimeout(1000);
    }
  }

  // 4. Click Post / Reply button
  const postBtn = dialog.locator('button[data-testid="tweetButton"]').first();
  await postBtn.waitFor({ state: "visible", timeout: 10000 });

  // Wait for button to be enabled
  let isEnabled = false;
  for (let i = 0; i < 10; i++) {
    const ariaDis = await postBtn.getAttribute("aria-disabled").catch(() => null);
    if (ariaDis !== "true") {
      isEnabled = true;
      break;
    }
    await page.waitForTimeout(800);
  }

  if (!isEnabled) {
    throw new Error(`Reply button not enabled for ${userHandle}. Character limit might be exceeded.`);
  }

  log(`🚀 Publishing solution reply thread to ${userHandle}...`);
  await postBtn.click({ force: true });
  await dialog.waitFor({ state: "detached", timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(3000);

  // 5. Follow the user politely so they get an alert and can DM us
  try {
    const followBtn = page.locator('button[data-testid*="-follow"]').first();
    if (await followBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await followBtn.click({ force: true }).catch(() => {});
      log(`👤 Followed ${userHandle} to enable seamless direct messaging.`);
    }
  } catch (_) {}

  log(`✅ Successfully replied to lead ${userHandle} on tweet ${tweetId}!`);
  return true;
}

/**
 * Scans notifications/mentions and live search for direct tags to @EPFOCompliance,
 * diagnosing their statutory issue immediately and replying without delay.
 */
async function checkAndReplyToMentions(page, tracker, { maxMentions = 5 } = {}) {
  let mentionsContacted = 0;
  const mentionUrls = [
    "https://x.com/notifications/mentions",
    `https://x.com/search?q=${encodeURIComponent(OUR_TWITTER_HANDLE)}&f=live`
  ];

  log(`🔔 Checking for direct tags & mentions directed at ${OUR_TWITTER_HANDLE}...`);

  for (const targetUrl of mentionUrls) {
    if (mentionsContacted >= maxMentions) break;
    log(`🔎 Inspecting mentions channel: ${targetUrl}...`);

    try {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 35000 });
      await page.waitForTimeout(3000);

      // Scroll gently to ensure fresh items load
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(1500);

      const articles = await page.locator('article[data-testid="tweet"]').all();
      log(`📋 Discovered ${articles.length} potential mention/tweet items.`);

      for (const article of articles) {
        if (mentionsContacted >= maxMentions) break;
        try {
          const statusLinkEl = article.locator('a[href*="/status/"]').first();
          if (!await statusLinkEl.isVisible({ timeout: 1000 }).catch(() => false)) continue;

          const href = await statusLinkEl.getAttribute("href");
          const statusMatch = href ? href.match(/\/status\/(\d+)/) : null;
          if (!statusMatch) continue;
          const tweetId = statusMatch[1];
          const tweetUrl = `https://x.com${href.split("?")[0]}`;

          const userText = await article.locator('[data-testid="User-Name"]').first().innerText().catch(() => "");
          const handleMatch = userText.match(/@([a-zA-Z0-9_]+)/);
          const userHandle = handleMatch ? `@${handleMatch[1]}` : null;

          if (!userHandle || userHandle.toLowerCase() === OUR_TWITTER_HANDLE.toLowerCase()) {
            continue; // Skip our own tweets
          }

          if (hasBeenProcessed(tracker, tweetId, userHandle)) {
            continue; // Already processed
          }

          const tweetText = await article.locator('[data-testid="tweetText"]').first().innerText().catch(() => "");
          if (!tweetText || tweetText.trim().length === 0) continue;

          // Check for attached screenshot
          const photoImg = article.locator('[data-testid="tweetPhoto"] img').first();
          const hasPhoto = await photoImg.isVisible({ timeout: 500 }).catch(() => false);
          let photoUrl = null;
          if (hasPhoto) {
            photoUrl = await photoImg.getAttribute("src").catch(() => null);
          }

          log(`⚡ DIRECT TAG/MENTION DETECTED from ${userHandle}!`);
          log(`📝 Content: "${tweetText.replace(/\n/g, " ").slice(0, 150)}..."`);
          if (photoUrl) log(`📸 Error Screenshot Attached: ${photoUrl}`);

          let imageBuffer = null;
          if (photoUrl) {
            imageBuffer = await downloadImageBuffer(photoUrl);
          }

          const tweetLead = {
            tweetId,
            tweetUrl,
            userHandle,
            tweetText,
            matchedClues: ["@EPFOCompliance_direct_tag"],
            isDirectMention: true
          };

          log(`🤖 Generating immediate statutory reply for tagged user ${userHandle}...`);
          const solution = await generateSolutionTweet(tweetLead, imageBuffer);

          log(`💬 Tweet 1: ${solution.tweet1}`);
          log(`💬 Tweet 2: ${solution.tweet2}`);

          await postReplyToTweet(page, tweetLead, solution);

          tracker.repliedTweets[tweetId] = {
            userHandle,
            tweetUrl,
            repliedAt: new Date().toISOString(),
            isDirectMention: true,
            diagnosisSummary: solution.diagnosisSummary,
            resourceUrl: solution.resourceUrl
          };
          tracker.repliedUsers[userHandle.toLowerCase().replace("@", "")] = new Date().toISOString();
          tracker.totalLeadsContacted++;
          mentionsContacted++;
          saveTracker(tracker);

          log(`✅ Instant reply delivered to tagged user ${userHandle} without delay!`);
          await page.waitForTimeout(4000);
        } catch (itemErr) {
          log(`⚠️ Error processing mention item: ${itemErr.message}`);
        }
      }
    } catch (urlErr) {
      log(`⚠️ Error navigating to mentions URL (${targetUrl}): ${urlErr.message}`);
    }
  }

  return { mentionsContacted };
}

/**
 * Standalone single-run execution to check and reply to tagged mentions
 */
async function runMentionCheckOnce({ maxMentions = 5 } = {}) {
  const tracker = loadTracker();
  log("🌐 [TAG-CHECK] Launching browser to check for direct mentions...");

  let context;
  try {
    context = await chromium.launchPersistentContext(USER_DATA_DIR, {
      channel: "msedge",
      headless: false,
      viewport: { width: 1280, height: 850 },
      args: ["--disable-blink-features=AutomationControlled"]
    });
  } catch (launchErr) {
    log(`⚠️ Browser profile busy or locked: ${launchErr.message}. Skipping this check cycle.`);
    return { success: false, reason: "PROFILE_BUSY" };
  }

  const page = context.pages().length > 0 ? context.pages()[0] : await context.newPage();

  try {
    await page.goto("https://x.com/home", { waitUntil: "domcontentloaded", timeout: 35000 });
    const loggedInIndicator = page.locator(
      '[data-testid="SideNav_AccountSwitcher_Button"], a[data-testid="AppTabBar_Home_Link"], [data-testid="SideNav_NewTweet_Button"]'
    ).first();

    let isLoggedIn = false;
    try {
      await loggedInIndicator.waitFor({ state: "visible", timeout: 15000 });
      isLoggedIn = true;
    } catch (_) {
      isLoggedIn = false;
    }

    if (!isLoggedIn) {
      log("❌ Twitter session not logged in.");
      return { success: false, reason: "NOT_AUTHENTICATED" };
    }

    const res = await checkAndReplyToMentions(page, tracker, { maxMentions });
    return { success: true, mentionsContacted: res.mentionsContacted };
  } catch (err) {
    log(`❌ Error in runMentionCheckOnce: ${err.message}`);
    return { success: false, error: err.message };
  } finally {
    if (context) {
      await context.close().catch(() => {});
    }
  }
}

/**
 * Searches X "Latest" tab and hunts high-converting EPFO distress leads
 */
async function huntAndResolveEpfoLeads({ maxLeads = 3 } = {}) {
  log("================================================================");
  log(`🎯 Launching Autonomous EPFO Lead Hunter & Resolver for X (Target: ${maxLeads} leads)...`);
  log("================================================================");

  const tracker = loadTracker();
  let leadsContactedThisRun = 0;

  log("🌐 Launching Microsoft Edge via persistent profile...");
  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    channel: "msedge",
    headless: false,
    viewport: { width: 1280, height: 850 },
    args: ["--disable-blink-features=AutomationControlled"]
  });

  const page = context.pages().length > 0 ? context.pages()[0] : await context.newPage();

  try {
    // 1. Session verification
    log("🔍 Verifying active Twitter / X session...");
    await page.goto("https://x.com/home", { waitUntil: "domcontentloaded", timeout: 45000 });
    const loggedInIndicator = page.locator(
      '[data-testid="SideNav_AccountSwitcher_Button"], a[data-testid="AppTabBar_Home_Link"], [data-testid="SideNav_NewTweet_Button"]'
    ).first();

    let isLoggedIn = false;
    try {
      await loggedInIndicator.waitFor({ state: "visible", timeout: 20000 });
      isLoggedIn = true;
    } catch (_) {
      isLoggedIn = false;
    }

    if (!isLoggedIn) {
      log("❌ Twitter session not logged in. Please run connect_twitter.bat to authenticate once.");
      await context.close();
      return { success: false, reason: "NOT_AUTHENTICATED" };
    }
    log("✅ Authenticated as @EPFOCompliance.");

    // 2. Priority Step: Check direct mentions and tags first
    log("🔔 Step 1: Checking for direct tags & mentions to @EPFOCompliance...");
    const mentionRes = await checkAndReplyToMentions(page, tracker, { maxMentions: 5 });
    leadsContactedThisRun += (mentionRes.mentionsContacted || 0);

    // 3. Iterate through search queries
    for (const query of SEARCH_QUERIES) {
      if (leadsContactedThisRun >= maxLeads) break;

      const searchUrl = `https://x.com/search?q=${encodeURIComponent(query)}&f=live`;
      log(`🔎 Searching X Latest tab: "${query}"...`);
      await page.goto(searchUrl, { waitUntil: "domcontentloaded", timeout: 35000 });
      await page.waitForTimeout(3500);

      // Scroll gently to load fresh tweets
      for (let s = 0; s < 2; s++) {
        await page.mouse.wheel(0, 900);
        await page.waitForTimeout(1500);
      }

      const tweetArticles = await page.locator('article[data-testid="tweet"]').all();
      log(`📋 Discovered ${tweetArticles.length} tweets on stream. Evaluating for EPFO distress...`);

      for (const article of tweetArticles) {
        if (leadsContactedThisRun >= maxLeads) break;

        try {
          // Extract Status Link & ID
          const statusLinkEl = article.locator('a[href*="/status/"]').first();
          if (!await statusLinkEl.isVisible({ timeout: 1000 }).catch(() => false)) continue;

          const href = await statusLinkEl.getAttribute("href");
          const statusMatch = href ? href.match(/\/status\/(\d+)/) : null;
          if (!statusMatch) continue;
          const tweetId = statusMatch[1];
          const tweetUrl = `https://x.com${href.split("?")[0]}`;

          // Extract User Handle
          const userText = await article.locator('[data-testid="User-Name"]').first().innerText().catch(() => "");
          const handleMatch = userText.match(/@([a-zA-Z0-9_]+)/);
          const userHandle = handleMatch ? `@${handleMatch[1]}` : null;

          if (!userHandle || userHandle.toLowerCase() === OUR_TWITTER_HANDLE.toLowerCase()) {
            continue; // Skip our own tweets
          }

          if (hasBeenProcessed(tracker, tweetId, userHandle)) {
            continue; // Already processed
          }

          // Extract Tweet Text
          const tweetText = await article.locator('[data-testid="tweetText"]').first().innerText().catch(() => "");
          if (!tweetText || tweetText.length < 15) continue;

          // Check for attached Screenshot / Photo
          const photoImg = article.locator('[data-testid="tweetPhoto"] img').first();
          const hasPhoto = await photoImg.isVisible({ timeout: 500 }).catch(() => false);
          let photoUrl = null;
          if (hasPhoto) {
            photoUrl = await photoImg.getAttribute("src").catch(() => null);
          }

          // Score lead
          const { isLead, score, matchedClues } = scoreTweetLead(tweetText, hasPhoto);
          if (!isLead) continue;

          log(`🎯 High-Value Lead Detected! [Score: ${score}] User: ${userHandle}`);
          log(`📝 Tweet: "${tweetText.replace(/\n/g, " ").slice(0, 120)}..."`);
          if (photoUrl) log(`📸 Error Screenshot Attached: ${photoUrl}`);

          // Download image buffer if available
          let imageBuffer = null;
          if (photoUrl) {
            imageBuffer = await downloadImageBuffer(photoUrl);
          }

          // Formulate AI Solution
          const tweetLead = { tweetId, tweetUrl, userHandle, tweetText, matchedClues };
          const solution = await generateSolutionTweet(tweetLead, imageBuffer);
          log(`💡 Formulated Solution: "${solution.diagnosisSummary}"`);
          log(`💬 Tweet 1: ${solution.tweet1}`);
          log(`💬 Tweet 2: ${solution.tweet2}`);

          // Post Reply
          await postReplyToTweet(page, tweetLead, solution);

          // Update tracker
          tracker.repliedTweets[tweetId] = {
            userHandle,
            tweetUrl,
            repliedAt: new Date().toISOString(),
            diagnosisSummary: solution.diagnosisSummary,
            resourceUrl: solution.resourceUrl
          };
          tracker.repliedUsers[userHandle.toLowerCase().replace("@", "")] = new Date().toISOString();
          tracker.totalLeadsContacted++;
          leadsContactedThisRun++;
          saveTracker(tracker);

          // Human-like delay between replies (7–12 seconds)
          log(`⏳ Waiting 8s before processing next lead...`);
          await page.waitForTimeout(8000);
        } catch (itemErr) {
          log(`⚠️ Error evaluating tweet item: ${itemErr.message}`);
        }
      }

      await page.waitForTimeout(3000);
    }

    tracker.lastRunAt = new Date().toISOString();
    saveTracker(tracker);
    log(`🎉 Lead hunter run completed! Total leads contacted this run: ${leadsContactedThisRun}`);
    return { success: true, leadsContacted: leadsContactedThisRun };
  } catch (err) {
    log(`❌ Fatal error in Lead Hunter: ${err.message}`);
    return { success: false, error: err.message };
  } finally {
    await context.close().catch(() => {});
  }
}

module.exports = {
  huntAndResolveEpfoLeads,
  checkAndReplyToMentions,
  runMentionCheckOnce,
  scoreTweetLead,
  hasBeenProcessed,
  loadTracker,
  saveTracker,
  OUR_TWITTER_HANDLE
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const countArg = args.find(a => a.startsWith("--count="));
  const maxLeads = countArg ? parseInt(countArg.split("=")[1], 10) : 3;

  if (args.includes("--check-mentions") || args.includes("--mentions")) {
    runMentionCheckOnce({ maxMentions: maxLeads })
      .then((res) => {
        console.log(`✅ Mentions check completed. Contacted: ${res.mentionsContacted || 0}`);
        process.exit(0);
      })
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  } else {
    huntAndResolveEpfoLeads({ maxLeads })
      .then(() => process.exit(0))
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  }
}
