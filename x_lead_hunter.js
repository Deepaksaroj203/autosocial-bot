// x_lead_hunter.js — Autonomous EPFO Lead Hunter & Conversion Engine for X (Twitter)
// Searches live EPFO distress queries, inspects uploaded error screenshots, diagnoses statutory issues,
// posts solution threads with verified corporatecompliance.in resources, and funnels leads to WhatsApp AI Bot (+91 98555 76034).

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });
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

const LOCAL_EPFO_API_URL = (process.env.LOCAL_EPFO_API_URL || process.env.LOCAL_API_URL || "http://127.0.0.1:8000").trim();
const WEB_EPFO_API_URL = (process.env.WEB_EPFO_API_URL || "https://corporatecompliance.in/api/epfo-copilot/ask").trim();
const EPFO_API_KEY = (process.env.EPFO_API_KEY || "epfo-admin-key-2026").trim();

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
 * Strictly filters out educators, CAs, lawyers, bloggers, thread-promoters, and news.
 */
function scoreTweetLead(tweetText, userHandle = "", hasMedia = false) {
  if (!tweetText || typeof tweetText !== "string") return { isLead: false, score: 0, reason: "EMPTY" };
  const lowerText = tweetText.toLowerCase();
  const lowerHandle = (userHandle || "").toLowerCase().replace("@", "");

  // 1. Blocked Handles: Chartered Accountants, Advocates, Tax consultants, News, Portals, Media
  if (/^(ca|cs|cma|adv|lawyer|tax|fin|consultant|news|media|portal|daily|times|express|update|samachar|bulletin|guide|academy|classes|tips)/i.test(lowerHandle)) {
    return { isLead: false, score: 0, reason: "BLOCKED_HANDLE_PREFIX" };
  }
  if (/(akhilesh|sharma_ca|legal|consultancy|advisor|official|taxguru|taxmann|cleartax|moneycontrol|cnbc|livemint)/i.test(lowerHandle)) {
    return { isLead: false, score: 0, reason: "BLOCKED_CREATOR_HANDLE" };
  }

  // 2. Promotional, Educational & Content Creator Narrative Patterns (Immediate Disqualification)
  const promoPatterns = [
    /\b(read\s*(more|here|full|thread)|link\s*in\s*bio|thread\s*🧵|🧵|\b\d+\/\d+\b|here\s*is\s*why|here\s*are\s*\d+|tips\s*to|how\s*to\s*(avoid|fix|prevent)|newsletter|subscribe|new\s*video|watch\s*full|check\s*out\s*my|detailed\s*guide|must\s*know|in\s*this\s*post|in\s*this\s*thread)\b/i,
    /\b(you\s*left\s*your\s*job|if\s*you\s*are\s*facing|most\s*people\s*make\s*this\s*mistake|did\s*you\s*know|5\s*reasons|top\s*\d+\s*reasons)\b/i,
    /\b(hire\s*us|contact\s*us\s*for|our\s*services|we\s*provide|dm\s*for\s*services|consulting\s*services|visit\s*our\s*website)\b/i,
    /\b(breaking\s*news|supreme\s*court|delhi\s*high\s*court|circular\s*no|gazette|cabinet|minister|parliament|lok\s*sabha|rajya\s*sabha|press\s*release|interest\s*rate\s*hike|cbt\s*meeting)\b/i,
    /\b(recruitment|vacancy|admit\s*card|sarkari\s*result|stock\s*market|share\s*price)\b/i
  ];
  for (const pat of promoPatterns) {
    if (pat.test(lowerText)) {
      return { isLead: false, score: 0, reason: "PROMOTIONAL_OR_EDUCATIONAL_CONTENT" };
    }
  }

  // 3. Positive EPFO Reference
  const hasEpfoReference = /\b(epfo|@socialepfo|@epfocompliance|pf|uan|member\s*id|passbook|joint\s*declaration|form\s*19|form\s*10c|form\s*31|form\s*13|form\s*10d)\b/i.test(lowerText);
  if (!hasEpfoReference) {
    return { isLead: false, score: 0, reason: "NO_EPFO_REFERENCE" };
  }

  // 4. Problem Action / Distress State
  const hasProblemAction = /\b(applied|submitted|withdrew|transferred|filed|waiting|pending|under\s*process|stuck|rejected|rejection|failed|cancelled|deducted|stopped|hold|holding|delay|delayed|error|bug|issue|problem|fas\s*gaya|nahi\s*aaya|pareshan|ruk\s*gaya|kat\s*gaya|not\s*received|not\s*credited)\b/i.test(lowerText);
  if (!hasProblemAction && !hasMedia) {
    return { isLead: false, score: 0, reason: "NO_PROBLEM_ACTION" };
  }

  // 5. Personal Distress or First-Person Language (Real person talking about their own case)
  const hasPersonalPronoun = /\b(my|i|i'm|i've|me|mine|mera|meri|mere|mujhe|maine|humara|apna|apni)\b/i.test(lowerText);
  const hasPleaForHelp = /\b(help|please|plz|kindly|sir|kripya|madad|solve|resolution|grievance|complaint|ticket)\b/i.test(lowerText);

  if (!hasPersonalPronoun && !hasPleaForHelp && !hasMedia) {
    return { isLead: false, score: 0, reason: "LACKS_PERSONAL_DISTRESS_SIGNAL" };
  }

  let score = 50;
  if (hasPersonalPronoun) score += 20;
  if (hasPleaForHelp) score += 15;
  if (hasMedia) score += 25;
  if (/@socialepfo/i.test(lowerText)) score += 15;
  if (/@epfocompliance/i.test(lowerText)) score += 30;

  return { isLead: true, score, matchedClues: ["personal_distress_verified"] };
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
 * Strips any accidental tagging of official government handles (@socialepfo, etc.)
 * to avoid spamming government departments or violating regulatory/platform guidelines.
 */
/**
 * Computes X (Twitter) weighted character length where every URL counts as 23 chars (t.co).
 */
function getXWeightedLength(text) {
  if (!text) return 0;
  return String(text).replace(/https?:\/\/\S+/gi, "x".repeat(23)).length;
}

/**
 * Trims a tweet only if its X-weighted length exceeds maxWeighted (278),
 * preserving any trailing URL and suffix cleanly without ever chopping a URL in half.
 */
function safeTrimTweetForX(text, maxWeighted = 278) {
  const raw = String(text || "").trim();
  if (getXWeightedLength(raw) <= maxWeighted) return raw;

  // Preserve trailing URL + suffix if present
  const urlMatch = raw.match(/(https?:\/\/\S+)([\s\S]*)$/);
  if (urlMatch) {
    const tail = urlMatch[0];
    const head = raw.slice(0, urlMatch.index).trim();
    const tailWeighted = getXWeightedLength(tail) + 4; // "... "
    const allowedHead = Math.max(40, maxWeighted - tailWeighted);
    return `${head.slice(0, allowedHead).trim()}... ${tail}`;
  }
  return raw.slice(0, maxWeighted - 3) + "...";
}

function sanitizeReplyText(text) {
  if (!text || typeof text !== "string") return "";
  return text
    .replace(/@socialepfo\b/gi, "EPFO")
    .replace(/@LabourMinistry\b/gi, "Labour Ministry")
    .replace(/@PMOIndia\b/gi, "PMO")
    .replace(/@MansukhMandviya\b/gi, "Hon'ble Minister")
    .replace(/@PIB_India\b/gi, "PIB")
    .trim();
}

/**
 * Queries the EPFO Intelligence System (/v1/copilot/chat & /v1/portal/troubleshoot)
 * with live statutory scraping & circular grounding before Gemini formulates the reply.
 */
async function fetchEpfoIntelligence(query, errorCode = null) {
  const apiHeaders = {
    "Content-Type": "application/json",
    "X-API-Key": EPFO_API_KEY
  };

  let troubleshootContext = "";
  const detectedCode = errorCode || (query.match(/\b(GERR-\d+|RFE-\d+|ERR-\d+|E-\d{3,4})\b/i)?.[1] || null);
  if (detectedCode) {
    try {
      const trRes = await fetch(`${LOCAL_EPFO_API_URL}/v1/portal/troubleshoot`, {
        method: "POST",
        headers: apiHeaders,
        body: JSON.stringify({ error_code: detectedCode.toUpperCase(), portal_side: "MEMBER" }),
        signal: AbortSignal.timeout(6000)
      });
      if (trRes.ok) {
        const t = await trRes.json();
        if (t.found && t.solutions?.length) {
          const s = t.solutions[0];
          troubleshootContext =
            `[Portal Troubleshooter for ${s.error_code}]\n` +
            `Root Cause: ${s.root_cause}\n` +
            `Steps:\n${(s.workaround_steps || []).map((st, idx) => `${idx + 1}. ${st}`).join("\n")}\n\n`;
        }
      }
    } catch (_) {}
  }

  // Primary: Local EPFO Intelligence System (take time to scrape & synthesize accurately)
  try {
    log(`🧠 Querying EPFO Intelligence System (${LOCAL_EPFO_API_URL}) for statutory resolution...`);
    const res = await fetch(`${LOCAL_EPFO_API_URL}/v1/copilot/chat`, {
      method: "POST",
      headers: apiHeaders,
      body: JSON.stringify({ query: query.slice(0, 2000) }),
      signal: AbortSignal.timeout(60000)
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.answer_markdown) {
        const liveSources = (data.live_scraped_sources || [])
          .slice(0, 3)
          .map(s => `- ${s.title} (${s.date || ""})`)
          .join("\n");
        log(`✅ EPFO Intelligence returned statutory analysis (intent=${data.intent}, live_sources=${data.live_scraped_sources?.length || 0})`);
        return (
          troubleshootContext +
          data.answer_markdown +
          (liveSources ? `\n\n[Live EPFO Circulars Referenced]\n${liveSources}` : "")
        );
      }
    }
  } catch (err) {
    log(`⚠️ Local EPFO Intelligence unavailable (${err.message}); trying web API fallback...`);
  }

  // Fallback: corporatecompliance.in API
  try {
    const webRes = await fetch(WEB_EPFO_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: query.slice(0, 2000) }),
      signal: AbortSignal.timeout(15000)
    });
    if (webRes.ok) {
      const data = await webRes.json();
      const ans = data.answer_markdown || data.answer || data.reply || "";
      if (ans) {
        return troubleshootContext + ans;
      }
    }
  } catch (err) {
    log(`⚠️ Web EPFO API fallback error: ${err.message}`);
  }

  return troubleshootContext || "";
}

/**
 * Reads the FULL conversation thread (parent tweets, target tweet, connected replies,
 * expanded "Show more" text, and all attached error/passbook screenshots) before replying.
 */
async function readFullThreadContext(page, tweetUrl) {
  try {
    log(`📖 Inspecting full conversation thread & replies at: ${tweetUrl}...`);
    await page.goto(tweetUrl, { waitUntil: "domcontentloaded", timeout: 40000 });
    await page.waitForTimeout(3500);

    // Expand any truncated "Show more" tweets in the thread
    try {
      const showMoreLinks = await page.locator('[data-testid="tweet-text-show-more-link"]').all();
      for (const link of showMoreLinks.slice(0, 5)) {
        if (await link.isVisible({ timeout: 500 }).catch(() => false)) {
          await link.click({ force: true }).catch(() => {});
          await page.waitForTimeout(400);
        }
      }
    } catch (_) {}

    // Scroll down gently to load connected thread replies / EPFO responses
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(2000);

    const articles = await page.locator('article[data-testid="tweet"]').all();
    if (articles.length === 0) return { threadText: null, imageUrls: [], targetTweetFullText: null };

    const threadSnippets = [];
    const imageUrls = [];
    let targetTweetFullText = null;
    const targetIdMatch = tweetUrl.match(/\/status\/(\d+)/);
    const targetId = targetIdMatch ? targetIdMatch[1] : null;

    for (let i = 0; i < Math.min(articles.length, 12); i++) {
      const art = articles[i];
      const authorText = await art.locator('[data-testid="User-Name"]').first().innerText().catch(() => "");
      const handleMatch = authorText.match(/@([a-zA-Z0-9_]+)/);
      const handle = handleMatch ? `@${handleMatch[1]}` : (authorText.split("\n")[0] || "User");
      const tweetBody = await art.locator('[data-testid="tweetText"]').first().innerText().catch(() => "");

      // Check if this article is the exact target tweet
      const artLink = await art.locator('a[href*="/status/"]').first().getAttribute("href").catch(() => "");
      const isTarget = targetId && artLink && artLink.includes(`/status/${targetId}`);
      if (isTarget && tweetBody) {
        targetTweetFullText = tweetBody;
      }

      // Collect any screenshots / photos in this tweet
      const imgs = await art.locator('[data-testid="tweetPhoto"] img').all();
      for (const img of imgs) {
        const src = await img.getAttribute("src").catch(() => null);
        if (src && !imageUrls.includes(src) && imageUrls.length < 3) {
          imageUrls.push(src);
        }
      }

      if (tweetBody) {
        const prefix = isTarget ? `[TARGET TWEET] ${handle}` : handle;
        threadSnippets.push(`${prefix}: ${tweetBody}`);
      }
    }

    const threadText = threadSnippets.join("\n---\n");
    log(`📚 Read ${threadSnippets.length} tweet(s) & ${imageUrls.length} screenshot(s) from thread.`);
    return { threadText, imageUrls, targetTweetFullText };
  } catch (err) {
    log(`⚠️ Could not read full thread context: ${err.message}`);
    return { threadText: null, imageUrls: [], targetTweetFullText: null };
  }
}

/**
 * Validates with Gemini whether the user is an actual distressed PF subscriber in need,
 * rejecting CAs, educators, bloggers, news, promotional threads, or creators.
 */
async function verifyDistressedMemberWithGemini(fullThreadText, userHandle) {
  if (!fullThreadText) return { isDistressedMember: false, reason: "EMPTY_THREAD" };

  const prompt = `Analyze this X (Twitter) conversation thread involving user ${userHandle}:

FULL THREAD CONTEXT:
"""
${fullThreadText.slice(0, 2500)}
"""

TASK:
Determine whether ${userHandle} is a REAL, GENUINE DISTRESSED PF SUBSCRIBER / EMPLOYEE seeking personal help for their own stuck claim, rejection, passbook error, KYC mismatch, or grievance.

STRICT DISQUALIFICATION (Mark isDistressedMember: false if ANY of these apply):
1. The user is a Chartered Accountant (CA), Company Secretary (CS), advocate, tax consultant, financial advisor, or educator sharing general knowledge, guides, or tips to their audience.
2. The user is promoting their own blog, YouTube video, newsletter, coaching, or services.
3. The post is a news update, press release, political debate, satire, or general commentary without a specific personal case or claim.
4. The user is explaining things to others ("You left your job...", "Tips for PF withdrawal...") rather than experiencing personal distress.

STRICT QUALIFICATION (Mark isDistressedMember: true ONLY if):
- A real person is reporting a personal problem with their own PF account (rejection, delay, portal glitch, passbook, transfer, joint declaration, employer default) and is distressed, complaining, or asking for help.

Respond ONLY with valid JSON:
{"isDistressedMember": true, "reason": "brief explanation", "issueSummary": "..."}
OR
{"isDistressedMember": false, "reason": "brief explanation"}`;

  const modelsToTry = ["gemini-flash-lite-latest", "gemini-flash-latest"];
  for (const model of modelsToTry) {
    try {
      const aiModel = genAI.getGenerativeModel({
        model,
        generationConfig: { temperature: 0.1, maxOutputTokens: 250 }
      });
      const response = await aiModel.generateContent({ contents: [{ role: "user", parts: [{ text: prompt }] }] });
      const rawText = response.response.text().trim();
      const cleanJson = rawText.replace(/^```json\s*|```$/gi, "").trim();
      const parsed = JSON.parse(cleanJson);
      return {
        isDistressedMember: !!parsed.isDistressedMember,
        reason: parsed.reason || "Evaluated by AI",
        issueSummary: parsed.issueSummary || ""
      };
    } catch (err) {
      log(`⚠️ Gemini thread verification error: ${err.message}`);
    }
  }

  return { isDistressedMember: true, reason: "FALLBACK_PASSED" };
}

/**
 * Uses EPFO Intelligence System + Gemini AI + corporatecompliance.in Catalog to formulate
 * an authoritative, accurate solution-cum-advertisement 2-part tweet reply with direct WhatsApp link.
 * Strictly enforces legal disclaimers, thread-context understanding, and avoids government impersonation.
 */
async function generateSolutionTweet(tweetLead, imageInput = null, fullThreadContext = "") {
  const { userHandle, tweetText, tweetUrl } = tweetLead;
  const combinedContext = `${tweetText}\n\n${fullThreadContext || ""}`.trim();
  const matchedResource = matchCorporateResource(combinedContext, null, tweetLead.matchedClues?.join(" ") || "");
  const resourceUrl = matchedResource?.url || "https://corporatecompliance.in/epfo-error";
  const resourceTitle = matchedResource?.title || "EPFO Error & Grievance Resolution Guide";

  // Step 1: Query EPFO Intelligence System (live epfo.gov.in circulars + statutory copilot + error troubleshooter)
  const epfoIntelligenceContext = await fetchEpfoIntelligence(combinedContext);

  // Normalize images (supports single Buffer or array of Buffers from thread)
  const imageBuffers = Array.isArray(imageInput)
    ? imageInput.filter(Boolean)
    : (imageInput ? [imageInput] : []);

  // Use higher-accuracy Gemini model first, then fallback to lite
  const modelsToTry = ["gemini-flash-latest", "gemini-flash-lite-latest"];
  const isMention = !!tweetLead.isDirectMention;
  const leadContextDesc = isMention
    ? `This user directly TAGGED or MENTIONED @EPFOCompliance requesting urgent personal guidance.`
    : `A distressed PF member posted this query on X/Twitter regarding their stuck claim/account:`;

  const prompt = `You are the Senior Statutory EPFO Advisor at CorporateCompliance (@EPFOCompliance).
Take time to read the ENTIRE thread context, any attached screenshots, and the EPFO Intelligence statutory analysis carefully before drafting the reply.

${leadContextDesc}
User: ${userHandle}
Target Tweet: "${tweetText}"

${fullThreadContext ? `FULL THREAD & REPLIES CONTEXT:\n"""\n${fullThreadContext.slice(0, 3500)}\n"""\n` : ""}
${epfoIntelligenceContext ? `EPFO INTELLIGENCE SYSTEM (STATUTORY & LIVE CIRCULAR ANALYSIS):\n"""\n${epfoIntelligenceContext.slice(0, 4000)}\n"""\n` : ""}
Candidate corporatecompliance.in Resource:
Title: "${resourceTitle}"
URL: ${resourceUrl}
(IMPORTANT: Only include ${resourceUrl} if its topic genuinely matches the user's exact issue! If it is off-topic, use https://corporatecompliance.in/epfo-error instead.)

Our WhatsApp 1-on-1 Advisory Desk Link:
${WA_CONVERSION_LINK}

CRITICAL LEGAL, STATUTORY & QUALITY RULES (STRICT COMPLIANCE):
1. ZERO GOVERNMENT IMPERSONATION: We are CorporateCompliance, an independent private consultancy and statutory advisory desk. Never claim to be EPFO officers or government representatives.
2. NEVER TAG @socialepfo OR ANY GOVERNMENT HANDLES: Use "EPFO" only as a plain noun.
3. NO FALSE GUARANTEES: Never promise guaranteed claim approvals or illegal bypasses. Only provide accurate statutory advice under the EPF & MP Act, 1952, EPFO SOP 2024–2025, Joint Declaration rules, Form 13 / CPGRAMS / EPFiGMS escalation.
4. ACCURATE RESOLUTION PROCESS IN TWEET 1:
   - ${isMention ? `Start with "${userHandle} Hello! Thanks for reaching out to CorporateCompliance."` : `Start with "${userHandle} Hello!"`}
   - Give the EXACT root cause AND concrete step-by-step resolution process tailored to their thread (e.g., if GERR-01 manual linking fails + grievances closed: align Name/DOB/Father's name via Joint Declaration with ex-employer, escalate closed EPFiGMS via CPGRAMS/Regional Office with Aadhaar/PAN/UAN proofs, then submit Form 13 transfer).
   - Include ONLY a verified, topic-matching link (${resourceUrl} or https://corporatecompliance.in/epfo-error).
   - End with "(1/2)"
   - STRICT LIMIT: Total Tweet 1 length MUST BE UNDER 275 CHARACTERS (URL counts as 23 chars on X, so keep text crisp and complete without cutting off mid-sentence!).
5. TWEET 2 (1-on-1 Consultation Invite & WhatsApp Funnel + Mandatory Legal Disclaimer):
   - Format: "${userHandle} Need 1-on-1 passbook/grievance audit & end-to-end resolution? Connect with our WhatsApp Advisory Desk: 📲 ${WA_CONVERSION_LINK} (2/2)\n[Independent Advisory Desk — Not Affiliated with EPFO/Govt]"
   - STRICT LIMIT: Total Tweet 2 length MUST BE UNDER 275 CHARACTERS.
6. Output ONLY valid JSON (no markdown formatting, no backticks):
   {"tweet1": "...", "tweet2": "...", "diagnosisSummary": "...", "chosenResourceUrl": "..."}`;

  for (const model of modelsToTry) {
    try {
      const parts = [];
      for (const buf of imageBuffers.slice(0, 3)) {
        parts.push({
          inlineData: {
            mimeType: "image/jpeg",
            data: buf.toString("base64")
          }
        });
      }
      parts.push({ text: prompt });

      const aiModel = genAI.getGenerativeModel({
        model,
        generationConfig: { temperature: 0.15, maxOutputTokens: 800 }
      });

      const response = await aiModel.generateContent({ contents: [{ role: "user", parts }] });
      const rawText = response.response.text().trim();
      const cleanJson = rawText.replace(/^```json\s*|```$/gi, "").trim();
      const parsed = JSON.parse(cleanJson);

      if (parsed.tweet1 && parsed.tweet2) {
        let t1 = sanitizeReplyText(parsed.tweet1.trim());
        let t2 = sanitizeReplyText(parsed.tweet2.trim());

        // Ensure mandatory statutory disclaimer is present in tweet 2
        if (!t2.includes("Not Affiliated") && !t2.includes("not affiliated")) {
          t2 = t2.replace(/\s*\(2\/2\).*$/, "") + " (2/2)\n[Independent Advisory Desk — Not Affiliated with EPFO/Govt]";
        }

        t1 = safeTrimTweetForX(t1, 278);
        t2 = safeTrimTweetForX(t2, 278);

        return {
          tweet1: t1,
          tweet2: t2,
          diagnosisSummary: parsed.diagnosisSummary || resourceTitle,
          resourceUrl: parsed.chosenResourceUrl || resourceUrl,
          usedEpfoIntelligence: Boolean(epfoIntelligenceContext)
        };
      }
    } catch (err) {
      log(`⚠️ Gemini (${model}) generation error: ${err.message}`);
    }
  }

  // Robust deterministic fallback if Gemini fails
  const t1 = `${userHandle} Hello! Under EPFO rules, align Name/DOB/KYC on old PF ID & UAN via Joint Declaration, then file Form 13 transfer or escalate closed EPFiGMS via CPGRAMS. Guide: https://corporatecompliance.in/epfo-error (1/2)`;
  const t2 = `${userHandle} For 1-on-1 passbook audit & case resolution, connect with our WhatsApp Advisory Desk: 📲 ${WA_CONVERSION_LINK} (2/2)\n[Independent Advisory Desk — Not Affiliated with EPFO/Govt]`;

  return {
    tweet1: safeTrimTweetForX(sanitizeReplyText(t1), 278),
    tweet2: safeTrimTweetForX(sanitizeReplyText(t2), 278),
    diagnosisSummary: resourceTitle,
    resourceUrl: "https://corporatecompliance.in/epfo-error",
    usedEpfoIntelligence: Boolean(epfoIntelligenceContext)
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

  const cleanTweet1 = sanitizeReplyText(solution.tweet1);
  const cleanTweet2 = sanitizeReplyText(solution.tweet2);

  log(`✍️ Inserting Tweet 1 to ${userHandle}...`);
  await page.keyboard.insertText(cleanTweet1);
  await page.waitForTimeout(1000);

  // 3. Chain Tweet 2 via "Add post" button
  const addBtn = dialog.locator('button[data-testid="addButton"], button[aria-label="Add post"]').first();
  if (await addBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
    log(`➕ Chaining Tweet 2 (1-on-1 Consultation Invite + Legal Disclaimer)...`);
    await addBtn.click({ force: true });
    await page.waitForTimeout(1500);

    const textbox1 = dialog.locator('div[role="textbox"]').nth(1);
    if (await textbox1.isVisible({ timeout: 5000 }).catch(() => false)) {
      await textbox1.click({ force: true });
      await page.waitForTimeout(300);
      await page.keyboard.insertText(cleanTweet2);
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

          // 1. Initial quick screening for spam / blocked handles / promo posts
          const initialScore = scoreTweetLead(tweetText, userHandle, hasPhoto);
          if (initialScore.reason === "BLOCKED_HANDLE_PREFIX" || initialScore.reason === "BLOCKED_CREATOR_HANDLE" || initialScore.reason === "PROMOTIONAL_OR_EDUCATIONAL_CONTENT") {
            log(`🚫 [TAG-FILTER] Tagged user ${userHandle} skipped (Reason: ${initialScore.reason}).`);
            tracker.repliedUsers[userHandle.toLowerCase().replace("@", "")] = new Date().toISOString();
            saveTracker(tracker);
            continue;
          }

          // 2. Read full conversation thread context & all thread screenshots before answering
          const threadData = await readFullThreadContext(page, tweetUrl);
          const fullThreadContext = threadData?.threadText || tweetText;
          const fullTargetText = threadData?.targetTweetFullText || tweetText;

          const verifyRes = await verifyDistressedMemberWithGemini(fullThreadContext, userHandle);
          if (!verifyRes.isDistressedMember) {
            log(`🚫 [THREAD-VERIFICATION] Tagged user ${userHandle} disqualified (Reason: ${verifyRes.reason}). Skipping reply.`);
            tracker.repliedUsers[userHandle.toLowerCase().replace("@", "")] = new Date().toISOString();
            saveTracker(tracker);
            continue;
          }

          const allPhotoUrls = [...new Set([photoUrl, ...(threadData?.imageUrls || [])].filter(Boolean))].slice(0, 3);
          const imageBuffers = [];
          for (const url of allPhotoUrls) {
            const buf = await downloadImageBuffer(url);
            if (buf) imageBuffers.push(buf);
          }

          const tweetLead = {
            tweetId,
            tweetUrl,
            userHandle,
            tweetText: fullTargetText,
            matchedClues: ["@EPFOCompliance_direct_tag"],
            isDirectMention: true
          };

          log(`🤖 Generating statutory reply via EPFO Intelligence + Gemini for ${userHandle}...`);
          const solution = await generateSolutionTweet(tweetLead, imageBuffers, fullThreadContext);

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

          // Score lead with strict anti-promoter/educator filtering
          const { isLead, score, matchedClues, reason } = scoreTweetLead(tweetText, userHandle, hasPhoto);
          if (!isLead) {
            continue;
          }

          log(`🎯 High-Value Lead Candidate Detected! [Score: ${score}] User: ${userHandle}`);
          log(`📝 Tweet: "${tweetText.replace(/\n/g, " ").slice(0, 120)}..."`);
          if (photoUrl) log(`📸 Error Screenshot Attached: ${photoUrl}`);

          // Deep Validation: Read the full conversation thread & all thread screenshots before drafting or replying
          const threadData = await readFullThreadContext(page, tweetUrl);
          const fullThreadContext = threadData?.threadText || tweetText;
          const fullTargetText = threadData?.targetTweetFullText || tweetText;

          const verifyRes = await verifyDistressedMemberWithGemini(fullThreadContext, userHandle);
          if (!verifyRes.isDistressedMember) {
            log(`🚫 [THREAD-FILTER] ${userHandle} disqualified after full thread inspection (Reason: ${verifyRes.reason}). Skipping.`);
            tracker.repliedUsers[userHandle.toLowerCase().replace("@", "")] = new Date().toISOString();
            saveTracker(tracker);
            continue;
          }

          log(`✅ Verified Distressed Subscriber: ${userHandle} (Issue: ${verifyRes.issueSummary || "Personal PF distress"})`);

          // Download up to 3 image buffers from the thread if available
          const allPhotoUrls = [...new Set([photoUrl, ...(threadData?.imageUrls || [])].filter(Boolean))].slice(0, 3);
          const imageBuffers = [];
          for (const url of allPhotoUrls) {
            const buf = await downloadImageBuffer(url);
            if (buf) imageBuffers.push(buf);
          }

          // Formulate AI Solution with EPFO Intelligence + Gemini & strict legal safeguards
          const tweetLead = { tweetId, tweetUrl, userHandle, tweetText: fullTargetText, matchedClues };
          const solution = await generateSolutionTweet(tweetLead, imageBuffers, fullThreadContext);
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
  generateSolutionTweet,
  fetchEpfoIntelligence,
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
