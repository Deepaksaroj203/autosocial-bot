// omnichannel_content.js — Unified AI Content Synthesis for LinkedIn, Instagram, Facebook & Twitter
// Uses Google Gemini (with multi-model fallback) to generate 100% context-aligned social copy and infographic data.

const fs = require("fs");
const path = require("path");
const { getActiveProfile } = require("./config/config_loader");
const {
  fetchTopImpressionEpfoNews,
  scoreArticle,
  getPostedHistory,
  savePostedHeadline,
  isDuplicateHeadline,
  getNextUnpostedEvergreenTopic,
  containsNonEnglishLanguage,
  isCleanEnglishHeadline,
  isRelevantEpfoArticle,
  normalizeHeadlineToEnglishTitleCase,
  tidyGrammarSpacing,
  sanitizeCopyText
} = require("./epfo_content");
const {
  syncCorporateResources,
  matchCorporateResource
} = require("./corporate_catalog");

function extractSmartMetadata(article, resource) {
  const text = ((article.title || "") + " " + (article.description || "")).toLowerCase();
  
  let category = "GENERAL";
  let categoryBadge = "STATUTORY COMPLIANCE UPDATE";
  let statNumber = "100%";
  let statLabel = "STATUTORY COMPLIANCE";
  let subStat = "EPF & MP ACT 1952";
  let governanceTag = "EPF & MP Act 1952 • Statutory Norms";

  // Extract explicit monetary figures, percentages, or numbers
  const numMatch = (article.title || "").match(/(?:₹|rs\.?|inr)\s?([\d,]+)|\b(\d+\.?\d*)\s?%|\b(\d+)\s?(?:lakh|crore|employees|staff|days)\b/i);
  if (numMatch) {
    if (numMatch[1]) statNumber = `₹${numMatch[1].replace(/,/g, "")}`;
    else if (numMatch[2]) statNumber = `${numMatch[2]}%`;
    else if (numMatch[3]) statNumber = numMatch[0].trim();
  }

  if (text.includes("25,000") || text.includes("25000") || text.includes("wage ceiling") || text.includes("ceiling")) {
    category = "PENSION";
    categoryBadge = "STATUTORY WAGE CEILING ADVISORY";
    statNumber = "₹25,000";
    statLabel = "MONTHLY WAGE THRESHOLD";
    subStat = "₹15,000 STATUTORY CAP";
    governanceTag = "EPF & MP Act 1952 • Section 6A";
  } else if (text.includes("whatsapp") || text.includes("bot") || text.includes("auto settlement") || text.includes("digital") || text.includes("1,000") || text.includes("1000") || text.includes("inactive pf")) {
    category = "WITHDRAWAL";
    categoryBadge = "EPFO 3.0 DIGITAL SERVICES";
    statNumber = "₹1,000";
    statLabel = "AUTO-SETTLEMENT CAP";
    subStat = "+91 8796441800 BOT";
    governanceTag = "EPFO Digital Governance & Auto-Mode Norms";
  } else if (text.includes("pension") || text.includes("eps") || text.includes("10d")) {
    category = "PENSION";
    categoryBadge = "EPS-95 PENSION REVALUATION";
    if (statNumber === "100%") statNumber = "EPS-95";
    statLabel = "STATUTORY PENSION SCHEME";
    subStat = "8.33% EMPLOYER CONTRIBUTION";
    governanceTag = "Employees' Pension Scheme 1995";
  } else if (text.includes("interest") || text.includes("credit")) {
    category = "INTEREST";
    categoryBadge = "ANNUAL PF INTEREST RATE";
    if (statNumber === "100%") statNumber = "8.25%";
    statLabel = "CREDITED INTEREST RATE";
    subStat = "COMPOUNDED ANNUALLY";
    governanceTag = "EPFO Central Board of Trustees Notification";
  } else if (text.includes("withdraw") || text.includes("auto-claim") || text.includes("form 31")) {
    category = "WITHDRAWAL";
    categoryBadge = "AUTO-CLAIM & SETTLEMENT";
    if (statNumber === "100%") statNumber = "3 Days";
    statLabel = "AUTO-SETTLEMENT TIMELINE";
    subStat = "FORM 31 ADVANCE NORMS";
    governanceTag = "EPFO Digital Auto-Mode Claim System";
  } else if (text.includes("vishwas") || text.includes("14b") || text.includes("7q") || text.includes("damage") || text.includes("penalty")) {
    category = "COMPLIANCE";
    categoryBadge = "STATUTORY PENALTY AUDIT";
    if (statNumber === "100%") statNumber = "§§ 7Q & 14B";
    statLabel = "PENAL DAMAGES & INTEREST";
    subStat = "12% P.A. MANDATORY INTEREST";
    governanceTag = "EPF & MP Act 1952 • Sections 7Q & 14B";
  } else if (text.includes("overlap") || text.includes("exit date") || text.includes("bgv")) {
    category = "COMPLIANCE";
    categoryBadge = "SERVICE OVERLAP & EXIT AUDIT";
    if (statNumber === "100%") statNumber = "EPFiGMS";
    statLabel = "GRIEVANCE RESOLUTION";
    subStat = "JOINT DECLARATION REQUIRED";
    governanceTag = "EPFO SOP on Profile & Exit Corrections";
  }

  // Dynamic context-derived bullet points matching this exact subject (Zero Generic Boilerplate)
  let kp1 = `Mandatory compliance parameters under ${governanceTag} apply to all covered establishments.`;
  let kp2 = `Review member records and statutory contribution allocations to prevent filing discrepancies.`;
  let kp3 = `Ensure proactive compliance verification to safeguard against statutory audit liabilities.`;

  if (category === "PENSION" && (text.includes("25,000") || text.includes("25000") || text.includes("ceiling"))) {
    kp1 = "Proposed hike raises statutory wage ceiling from ₹15,000 to ₹25,000 per month.";
    kp2 = "Mandatory EPF deduction expands to employees earning up to ₹25,000 basic + DA.";
    kp3 = "Review employer CTC restructuring and calculate increased monthly PF liabilities.";
  } else if (text.includes("whatsapp") || text.includes("bot") || text.includes("auto settlement") || text.includes("inactive pf")) {
    kp1 = "Auto-settlement applies strictly to inoperative PF balances up to ₹1,000.";
    kp2 = "Official WhatsApp bot (+91 8796441800) enables real-time balance & passbook checks.";
    kp3 = "Verify UAN-registered mobile numbers are updated for employees across establishments.";
  } else if (category === "WITHDRAWAL") {
    kp1 = "Form 31 advances processed automatically under IT-enabled rules without manual intervention.";
    kp2 = "Settlement turnaround reduced to 3 working days for verified KYC member accounts.";
    kp3 = "Ensure member Aadhaar, bank account, and PAN seeding are active to avoid rejections.";
  } else if (category === "COMPLIANCE" && (text.includes("vishwas") || text.includes("14b") || text.includes("7q"))) {
    kp1 = "VISHWAS scheme provides up to 100% waiver on Section 14B compounding penal damages.";
    kp2 = "Section 7Q simple interest @ 12% p.a. remains mandatory on belated ECR remittances.";
    kp3 = "File settlement declarations before statutory deadline to close outstanding 7A disputes.";
  } else if (category === "INTEREST" || text.includes("interest") || text.includes("rate") || text.includes("credit")) {
    kp1 = "EPFO Central Board of Trustees (CBT) approved 8.25% interest rate for member balances.";
    kp2 = "Interest compounded annually and credited tax-free up to ₹2.5 Lakh annual contribution.";
    kp3 = "Access member electronic passbook via UMANG or EPFO portal to verify credited amount.";
  } else if (category === "PENSION" || text.includes("eps") || text.includes("higher pension")) {
    kp1 = "Supreme Court order governs higher pension calculation on actual wages above ceiling.";
    kp2 = "Employer 8.33% contribution ledger adjusted from EPF to EPS with statutory interest.";
    kp3 = "Track joint option validation status online on EPFO Member Portal under Track Application.";
  } else if (category === "COMPLIANCE" && (text.includes("ecr") || text.includes("remittance") || text.includes("15th") || text.includes("challan"))) {
    kp1 = "Monthly ECR remittance deadline is strictly the 15th of each following calendar month.";
    kp2 = "Belated payments attract mandatory simple interest @ 12% p.a. under Section 7Q.";
    kp3 = "Reconcile TRRN challan receipts and verify establishment payment status immediately.";
  } else if (resource && resource.solutionFacts) {
    const facts = resource.solutionFacts.split(/[.;•\n]/).map(s => s.trim()).filter(s => s.length > 20);
    if (facts[0]) kp1 = facts[0].slice(0, 95);
    if (facts[1]) kp2 = facts[1].slice(0, 95);
    if (facts[2]) kp3 = facts[2].slice(0, 95);
  }

  const keyPoints = [
    { badge: "STATUTORY RULE", text: kp1 },
    { badge: "PAYROLL IMPACT", text: kp2 },
    { badge: "COMPLIANCE ACTION", text: kp3 }
  ];

  const trendingHashtags = getTrendingHashtagsForCategory(category, article.title);

  return { category, categoryBadge, statNumber, statLabel, subStat, governanceTag, keyPoints, trendingHashtags };
}

function getTrendingHashtagsForCategory(category, title) {
  const t = (title || "").toLowerCase();
  if (category === "INTEREST" || t.includes("interest")) {
    return ["#EPFO", "#PFInterest", "#8PercentInterest", "#PersonalFinanceIndia", "#TaxFree", "#Savings", "#Salary"];
  }
  if (category === "PENSION" || t.includes("pension") || t.includes("ceiling") || t.includes("wage")) {
    return ["#EPFO", "#EPS95", "#PensionHike", "#SalaryRestructuring", "#RetirementPlanning", "#LabourLaw", "#HRIndia"];
  }
  if (category === "WITHDRAWAL" || t.includes("withdraw") || t.includes("whatsapp") || t.includes("claim")) {
    return ["#EPFO", "#PFWithdrawal", "#Form31", "#UANPortal", "#WhatsAppServices", "#IndianEmployees", "#LabourLaw"];
  }
  return ["#Compliance", "#LabourLaw", "#EPFO", "#PayrollIndia", "#HRLeadership", "#StatutoryAudit", "#IndiaBusiness"];
}

const SERIES_STATE_FILE = path.join(__dirname, "series_state.json");

function getSeriesInfo() {
  try {
    if (fs.existsSync(SERIES_STATE_FILE)) {
      return JSON.parse(fs.readFileSync(SERIES_STATE_FILE, "utf-8"));
    }
  } catch (_) {}
  return {
    currentDay: 7,
    seriesTitle: "EPFO Rules Every HR & Employee Must Know",
    commentKeywords: { instagram: "PF", linkedin: "COMPLIANCE", facebook: "GUIDE", twitter: "CHECKLIST" }
  };
}

function advanceSeriesDay() {
  try {
    const data = getSeriesInfo();
    data.currentDay = (data.currentDay || 1) + 1;
    data.lastUpdated = new Date().toISOString();
    fs.writeFileSync(SERIES_STATE_FILE, JSON.stringify(data, null, 2), "utf-8");
    return data.currentDay;
  } catch (_) {
    return 8;
  }
}

function generateMythHook(title, category) {
  const t = (title || "").toLowerCase();
  if (t.includes("wage") || t.includes("25,000") || t.includes("ceiling")) {
    return "Will raising the EPF wage ceiling to ₹25,000 cut your take-home pay? Check the actual statutory math first.";
  }
  if (t.includes("interest") || t.includes("8.25")) {
    return "Is EPF's 8.25% interest tax-free for every employee? Here is what the ₹2.5 Lakh rule actually says.";
  }
  if (t.includes("pension") || t.includes("eps") || t.includes("higher")) {
    return "EPS-95 Higher Pension rules explained: Key calculations most salaried employees overlook.";
  }
  if (t.includes("claim") || t.includes("reject") || t.includes("withdrawal")) {
    return "Repeated PF claim rejections? Three preventable KYC mistakes trigger most delays.";
  }
  if (t.includes("vishwas") || t.includes("14b") || t.includes("damage")) {
    return "Can employers secure up to a 100% waiver on EPFO Section 14B penal damages? Check eligibility before the window closes.";
  }
  return "New EPFO compliance guidelines are in effect. Verify these essential UAN and KYC checks today.";
}

/**
 * Applies instagram-agent-skill rules (ig-human + ig-caption) to Instagram captions:
 * - Strips invisible Unicode watermarks & normalizes non-breaking spaces
 * - Replaces em-dashes / en-dashes and AI-slop clichés with plain English
 * - Enforces <= 125-char above-the-fold first line hook
 * - Strips generic spam hashtags (#viral/#fyp/#explorepage) & caps at 5 targeted tags
 */
function humanizeInstagramCaption(rawText) {
  if (!rawText) return "";
  let text = String(rawText)
    .replace(/[\u200B-\u200F\u202F\u2060\u2063\uFEFF\u00AD]/g, "")
    .replace(/[\u00A0\u2002\u2003\u2007\u2009]/g, " ")
    .replace(/\s*[—–]\s*/g, ", ");

  const slopReplacements = [
    [/\bdelve\s+into\b/gi, "look at"],
    [/\bdelve\b/gi, "dig"],
    [/\bleverage\b/gi, "use"],
    [/\brobust\b/gi, "solid"],
    [/\bseamless(?:ly)?\b/gi, "smooth"],
    [/\bcrucial\b/gi, "key"],
    [/\bgame[- ]changer\b/gi, "big shift"],
    [/\bunlock\b/gi, "open up"],
    [/\bnavigate\s+the\s+complexities\s+of\b/gi, "handle"],
    [/\bstop\s+scrolling[!.]?\s*/gi, ""],
    [/\bfollow\s+for\s+more[!.]?\s*/gi, ""]
  ];
  for (const [pattern, replacement] of slopReplacements) {
    text = text.replace(pattern, replacement);
  }

  // Strip generic spam tags and cap hashtags at 5 targeted CorporateCompliance/EPFO tags
  const bannedTags = new Set(["#viral", "#fyp", "#foryou", "#foryoupage", "#explorepage", "#reels", "#trending", "#instagood"]);
  const lines = text.split(/\r?\n/);
  const cleanedLines = [];
  const collectedTags = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(#[A-Za-z0-9_]+\s*)+$/.test(trimmed)) {
      for (const tag of trimmed.split(/\s+/)) {
        const lower = tag.toLowerCase();
        if (!bannedTags.has(lower) && !collectedTags.some((t) => t.toLowerCase() === lower)) {
          collectedTags.push(tag);
        }
      }
      continue;
    }
    cleanedLines.push(line.replace(/[ \t]{2,}/g, " ").trimEnd());
  }

  // Enforce <= 125-char visible hook on line 1 (before "... more")
  if (cleanedLines.length > 0 && cleanedLines[0].trim().length > 125) {
    const first = cleanedLines[0].trim();
    const cut = first.slice(0, 122).replace(/\s+\S*$/, "");
    cleanedLines[0] = (cut || first.slice(0, 122)) + "...";
  }

  const finalTags = (collectedTags.length > 0
    ? collectedTags
    : ["#EPFO", "#CorporateCompliance", "#PFWithdrawal", "#HRCompliance", "#LabourLaw"]
  ).slice(0, 5);

  const body = cleanedLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return `${body}\n\n${finalTags.join(" ")}`.trim();
}

/**
 * Cleans non-English leaks (e.g. Khasi/Hinglish), ALL-CAPS headlines, and punctuation spacing.
 */
function sanitizeOmnichannelOutput(output, context = {}) {
  if (!output || typeof output !== "object") return output;

  const rawArticleTitle = (output.article && output.article.title) ? String(output.article.title).trim() : "";
  const candidateHeadline = (output.headline || context.fallbackHeadline || "").trim();

  let cleanHeadline = "";
  if (candidateHeadline && !containsNonEnglishLanguage(candidateHeadline)) {
    cleanHeadline = normalizeHeadlineToEnglishTitleCase(candidateHeadline);
  } else if (rawArticleTitle && !containsNonEnglishLanguage(rawArticleTitle)) {
    cleanHeadline = normalizeHeadlineToEnglishTitleCase(rawArticleTitle);
  } else if (context.fallbackHeadline && !containsNonEnglishLanguage(context.fallbackHeadline)) {
    cleanHeadline = normalizeHeadlineToEnglishTitleCase(context.fallbackHeadline);
  } else {
    cleanHeadline = "EPFO Statutory Compliance & Member Empowerment Update";
  }

  const replacementHook =
    context.mythHook && !containsNonEnglishLanguage(context.mythHook)
      ? context.mythHook
      : generateMythHook(cleanHeadline, output.category);

  const cleanBlock = (txt) => sanitizeCopyText(txt, cleanHeadline, rawArticleTitle, replacementHook);

  const sanitizedKeyPoints = Array.isArray(output.keyPoints)
    ? output.keyPoints.map((kp) => ({
        badge: tidyGrammarSpacing(kp.badge || "COMPLIANCE ACTION"),
        text: cleanBlock(kp.text || "")
      }))
    : output.keyPoints;

  const sanitizedTwitter = Array.isArray(output.twitter)
    ? output.twitter.map((tweet) => {
        const cleaned = cleanBlock(String(tweet || ""));
        return cleaned.length > 270 ? cleaned.slice(0, 265) + "..." : cleaned;
      })
    : output.twitter;

  return {
    ...output,
    headline: cleanHeadline,
    insight: cleanBlock(output.insight || "Verify active establishment filings and compliance records."),
    keyPoints: sanitizedKeyPoints,
    linkedin: cleanBlock(output.linkedin),
    instagram: humanizeInstagramCaption(cleanBlock(output.instagram)),
    facebook: cleanBlock(output.facebook),
    twitter: sanitizedTwitter
  };
}

/**
 * Call Gemini with multi-model fallback to ensure 100% uptime and zero 503s
 */
async function callGeminiWithFallback(genAI, prompt) {
  // Use verified active Gemini endpoints with automated retry & backoff
  const models = [
    "gemini-flash-lite-latest",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite"
  ];

  let lastErr = null;
  for (const modelName of models) {
    // Retry each model up to 2 times with a 2.5-second sleep on transient 503/429
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.15,
            maxOutputTokens: 3500
          }
        });
        const res = await model.generateContent(prompt);
        const text = res.response.text();
        const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
        const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          return JSON.parse(jsonMatch[0]);
        }
      } catch (err) {
        lastErr = err;
        const errMsg = err.message || "";
        const isTransient = !errMsg.includes("404") && !errMsg.includes("403") && (errMsg.includes("503") || errMsg.includes("429") || errMsg.includes("high demand"));
        if (isTransient && attempt < 2) {
          console.warn(`⏳ Model [${modelName}] busy/503 (attempt ${attempt}/2). Retrying in 2.5s...`);
          await new Promise((r) => setTimeout(r, 2500));
        } else {
          console.warn(`⚠️ Model [${modelName}] failed (${errMsg.slice(0, 80)}). Trying next candidate...`);
          break;
        }
      }
    }
  }

  // Attempt local FreeLLMAPI if active
  try {
    const freeRes = await fetch("http://127.0.0.1:31415/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "qwen3.8-27b",
        messages: [{ role: "user", content: prompt + "\n\nRespond strictly with valid JSON only." }],
        temperature: 0.15
      }),
      signal: AbortSignal.timeout(6000)
    });
    if (freeRes.ok) {
      const data = await freeRes.json();
      const content = data.choices[0].message.content;
      const cleaned = content.replace(/```json/gi, "").replace(/```/g, "").trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      if (jsonMatch) return JSON.parse(jsonMatch[0]);
    }
  } catch (_) {}

  throw lastErr || new Error("All Gemini model endpoints failed.");
}

/**
 * Generate platform-specific social copy from curated regulatory & industry news
 * @param {Object} genAI - Initialized GoogleGenerativeAI instance
 * @param {'linkedin'|'instagram'|'facebook'|'twitter'|'all'} targetPlatform
 */
async function generateOmnichannelPost(genAI, targetPlatform = "all") {
  const profile = getActiveProfile();
  let article = null;

  // 1. Ingest verified regulatory news and filter out already posted stories with semantic deduplication
  if (profile.id === "epfo") {
    try {
      const pool = await fetchTopImpressionEpfoNews();
      const history = getPostedHistory();

      const scored = pool
        .filter(isRelevantEpfoArticle)
        .map(scoreArticle)
        .filter((a) => !isDuplicateHeadline(a.title, history))
        .sort((a, b) => b.score - a.score);

      if (scored.length > 0) {
        article = scored[0];
        console.log(`🎯 Omnichannel selected top unposted story: [Score: ${article.score}] ${article.title}`);
      } else {
        console.log("ℹ️ No unposted candidate in current RSS news pool. Selecting next topic from Statutory Master Curriculum...");
        const evergreen = getNextUnpostedEvergreenTopic(history);
        article = {
          title: evergreen.title,
          description: evergreen.description,
          link: profile.websiteUrl,
          source: evergreen.source,
          pubDate: evergreen.pubDate || new Date().toISOString()
        };
        console.log(`🌿 Fresh Evergreen Topic Selected: "${article.title}"`);
      }
    } catch (e) {
      console.warn("⚠️ Error fetching EPFO news pool, using fallback:", e.message);
    }
  }

  // Fallback if no pool item found
  if (!article) {
    const history = getPostedHistory();
    const evergreen = getNextUnpostedEvergreenTopic(history);
    article = {
      title: evergreen.title,
      description: evergreen.description,
      link: profile.websiteUrl,
      source: evergreen.source,
      pubDate: new Date().toISOString()
    };
  }

  // 2. Precision Semantic Matching against live corporatecompliance.in catalog
  let resource = {
    title: "Statutory Compliance Guides & Calculators",
    url: profile.websiteUrl,
    cta: "Explore full compliance guide & calculators:",
    solutionFacts: "Ensure timely monthly ECR remittance by the 15th to avoid penal interest under Section 7Q (12% p.a.) and damages under Section 14B."
  };

  try {
    const liveResources = await syncCorporateResources({ verbose: false });
    const matched = matchCorporateResource(article.title, liveResources, article.description || "");
    if (matched && matched.url) {
      resource = matched;
    }
  } catch (err) {
    console.warn("⚠️ Resource matching fallback:", err.message);
  }

  console.log(`🔗 Omnichannel Matched Resource: "${resource.title}" -> ${resource.url}`);

  const meta = extractSmartMetadata(article, resource);

  const series = getSeriesInfo();
  const dayNum = series.currentDay || 7;
  const dmKwInsta = (series.commentKeywords && series.commentKeywords.instagram) || "PF";
  const dmKwLinkedin = (series.commentKeywords && series.commentKeywords.linkedin) || "COMPLIANCE";
  const dmKwFb = (series.commentKeywords && series.commentKeywords.facebook) || "GUIDE";
  const cleanSourceHeadline = isCleanEnglishHeadline(article.title)
    ? normalizeHeadlineToEnglishTitleCase(article.title)
    : "EPFO Regulatory Update & Statutory Compliance Advisory";
  const mythHook = generateMythHook(cleanSourceHeadline, meta.category);
  let epfoIntelContext = "";
  try {
    const r = await fetch("http://127.0.0.1:8000/v1/copilot/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": "epfo-admin-key-2026" },
      body: JSON.stringify({ query: cleanSourceHeadline }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) {
      const d = await r.json();
      if (d.answer_markdown) epfoIntelContext = String(d.answer_markdown).slice(0, 1400);
    }
  } catch (_) {}

  const prompt = `You are the Lead Social Media Growth Director and Senior Corporate Compliance Strategist for "${profile.name}" (${profile.websiteUrl}).
Analyze this official regulatory news story:
- Clean English Headline: "${cleanSourceHeadline}"
- Description/Context: "${article.description || cleanSourceHeadline}"
- Source: "${article.source || 'Official Notification'}"
- Matched Corporate Compliance Guide: "${resource.title}" (${resource.url})
- Core Solution Facts: "${resource.solutionFacts || ''}"
- Series Context: "Day ${dayNum} of ${series.seriesTitle}"
- English Hook Reference: "${mythHook}"${epfoIntelContext ? `\n- Live EPFO Intelligence Grounding (includes official circulars & WhatsApp group updates):\n"""\n${epfoIntelContext}\n"""` : ""}

MANDATORY LANGUAGE, HEADLINE & GRAMMAR RULES:
- Use 100% Standard Business English across every single platform and JSON field.
- STRICTLY ZERO non-English words, phrases, or sentences (never use Khasi, Hindi, Hinglish, Sanskrit, or regional words; translate everything into natural English).
- NEVER copy ALL-CAPS strings or truncated ("...") snippets. Write your JSON "headline" in clean, complete Title Case (6–12 words), and reuse THAT clean English headline in every post header—never raw shouting text.
- Proofread every sentence for impeccable English grammar, proper articles (a/an/the), subject-verb agreement, punctuation, and crisp executive readability.

STRICT HIGH-ENGAGEMENT RULES BY PLATFORM:

1. LINKEDIN (C-SUITE & HR THOUGHT LEADERSHIP MASTERCLASS — 350-500 WORDS OF HIGH DOMAIN INTELLIGENCE):
   - Opening Executive Header (Line 1): '🏛️ [Day ${dayNum} • Statutory Compliance Advisory] <Your clean Title-Case English headline>'
   - Executive Hook: Sharp, grammatically polished 1-2 sentence opening exposing an important regulatory obligation, compliance risk, or workforce impact for Indian businesses regarding this update.
   - Regulatory Framework: Cite the governing Act and specific provisions applicable to this update (e.g., relevant sections or paragraphs of the EPF, EPS, or EDLI schemes).
   - Operational Reality: Explain clearly why portal errors, reconciliation gaps, or claim rejections happen in practice.
   - 4-Step Strategic Action Playbook for Leadership & HR Teams (100% SPECIFIC TO THIS TOPIC):
     Provide 4 concrete, parallel-structured action steps tailored specifically to this update. Zero generic boilerplate.
   - Salaried Member Advisory: What employees must verify in their Member Passbook or UAN profile.
   - Comment-to-DM Lead Magnet: 'Want our comprehensive EPFO Audit Checklist & Compliance Toolkit? Comment "${dmKwLinkedin}" below and our team will share the full resource.'
   - Live Verification Guide Link: '📌 Read the complete step-by-step statutory breakdown and access free calculators: ${resource.url}'
   - Strategic Hashtags: 5-6 professional B2B tags (#EPFO #LabourLaw #Compliance #HRLeadership #PayrollManagement #CorporateGovernance).

2. TWITTER 5-PART THREAD (STRICT 100% HEADLINE-FOCUSED THREAD — ZERO OFF-TOPIC DRIFT):
   CRITICAL MANDATE: Every tweet in this 5-tweet thread MUST focus exclusively on this topic ("${cleanSourceHeadline}") and use clean, grammatical English.

   Follow this STRICT 5-TWEET PROGRESSION:
   - Tweet 1 (Headline Hook & News Introduction — ZERO EXTERNAL LINKS):
     Introduce the clean English update clearly with a compelling hook.
     End with: #EPFO #PFCompliance Thread 👇 (1/5)
     STRICT LIMIT: <= 270 chars. STRICTLY NO URLS in Tweet 1.

   - Tweet 2 (Core Topic Explanation):
     Explain what the update/circular states, who is affected (salaried employees, retirees, or employers), and why it matters now.
     End with: (2/5)
     STRICT LIMIT: <= 270 chars. No links.

   - Tweet 3 (Step-by-Step Practical Implementation):
     Provide exact, concise portal actions, forms, or verification checks members or HR teams must follow.
     End with: (3/5)
     STRICT LIMIT: <= 270 chars. No links.

   - Tweet 4 (Pros, Cons & Critical Caveats):
     Objective breakdown of key benefits vs. practical limitations or delay risks.
     End with: (4/5)
     STRICT LIMIT: <= 270 chars. No links.

   - Tweet 5 (Conclusion & Resource Link + Hashtags):
     Concise closing takeaway + invitation to use free calculators & guides + exact link: "${resource.cta} ${resource.url}".
     End with relevant hashtags (5/5).
     STRICT LIMIT: <= 270 chars.

3. FACEBOOK (IN-DEPTH COMMUNITY & PAYROLL RESOURCE):
   - Line 1: '📢 Comment "${dmKwFb}" below to receive our complete step-by-step resolution checklist.'
   - Executive Title: '🔔 [Day ${dayNum} Regulatory Advisory] <Your clean Title-Case English headline>'
   - Clear Plain-Language Breakdown: Explain the update clearly in grammatical English so employees and business owners understand the real impact on PF and pension savings.
   - 4 Key Takeaways tailored strictly to this topic:
     📌 What Changed: ...
     ⚖️ Governing Rule / Legal Mandate: ...
     💡 What Salaried Employees Must Do: ...
     🛡️ What Employers & HR Must Do: ...
   - Practical Action Steps (3 clear numbered bullets).
   - Full Link: '👉 Read the complete guide and check eligibility at: ${resource.url}'
   - Closing engagement question + 4-5 relevant hashtags.

4. INSTAGRAM (ENGLISH-ONLY HIGH-SAVE CAPTION — IG-HUMAN + IG-CAPTION STYLE):
   - LINE 1 (HOOK): Punchy plain-English hook strictly under 125 characters so it never cuts off before "... more". NO leading emojis, NO AI slop ("delve", "leverage", "robust", "seamless", "crucial", "stop scrolling", "follow for more"), NO em-dashes.
   - LINE 2: Empty line.
   - LINES 3-7: Short, scannable 2-3 line paragraphs + 3 concrete numbered points (1., 2., 3.) with real statutory details (UAN, ECR, Section 7A/14B, deadlines) written like a human advisor, using contractions naturally.
   - LINE 8: 'Day ${dayNum} of ${series.seriesTitle}. Save this for your compliance records.'
   - LINE 9: Single clear keyword CTA: 'Comment "${dmKwInsta}" and I\'ll send you the official EPFO checklist.'
   - LINE 10: 'Full statutory breakdown via link in bio (${profile.websiteUrl})' (do NOT paste raw https:// URLs in Instagram caption body).
   - LINE 11: 3 to 5 targeted hashtags MAX (e.g. #EPFO #CorporateCompliance #HRCompliance #PayrollIndia #LabourLaw) — NEVER #viral, #fyp, or #explorepage.

Return ONLY a valid JSON object matching this schema:
{
  "category": "${meta.category}",
  "categoryBadge": "${meta.categoryBadge}",
  "headline": "Punchy, catchy, context-specific 6-10 word title matching story",
  "governanceTag": "${meta.governanceTag}",
  "statNumber": "${meta.statNumber}",
  "statLabel": "${meta.statLabel}",
  "subStat": "${meta.subStat}",
  "keyPoints": [
    { "badge": "STATUTORY RULE", "text": "..." },
    { "badge": "PAYROLL IMPACT", "text": "..." },
    { "badge": "COMPLIANCE ACTION", "text": "..." }
  ],
  "insight": "1-2 sentence core actionable takeaway for CFOs & HR (max 115 chars)",
  "resourceTitle": "${resource.title}",
  "resourceUrl": "${resource.url}",
  "trendingHashtags": ["#EPFO", "#Compliance", "#LabourLaw", "#HRTech", "#Payroll"],
  "linkedin": {
    "post": "..."
  },
  "instagram": {
    "caption": "..."
  },
  "facebook": {
    "post": "..."
  },
  "twitter": {
    "thread": [
      "Tweet 1...",
      "Tweet 2...",
      "Tweet 3...",
      "Tweet 4...",
      "Tweet 5..."
    ]
  }
}`;

  const sanitizeCtx = {
    dayNum,
    seriesTitle: series.seriesTitle,
    resourceUrl: resource.url,
    mythHook,
    fallbackHeadline: cleanSourceHeadline
  };

  try {
    const data = await callGeminiWithFallback(genAI, prompt);
    if (data && data.headline) {
      return sanitizeOmnichannelOutput({
        article,
        headline: data.headline || cleanSourceHeadline,
        category: data.category || meta.category,
        categoryBadge: data.categoryBadge || meta.categoryBadge,
        governanceTag: data.governanceTag || meta.governanceTag,
        statNumber: data.statNumber || meta.statNumber,
        statLabel: data.statLabel || meta.statLabel,
        subStat: data.subStat || meta.subStat,
        keyPoints: (Array.isArray(data.keyPoints) && data.keyPoints.length >= 3) ? data.keyPoints : meta.keyPoints,
        insight: data.insight || "Verify active establishment filings and calculate compliance liabilities.",
        resourceTitle: data.resourceTitle || resource.title,
        resourceUrl: data.resourceUrl || resource.url,
        source: article.source,
        pubDate: article.pubDate,
        trendingHashtags: data.trendingHashtags || ["#EPFO", "#Compliance", "#LabourLaw", "#HRTech"],
        linkedin: data.linkedin?.post,
        instagram: data.instagram?.caption,
        facebook: data.facebook?.post,
        twitter: buildTwitterThread(data.twitter, { ...article, title: cleanSourceHeadline }, meta, profile, resource),
      }, sanitizeCtx);
    }
  } catch (err) {
    console.warn("⚠️ AI synthesis fallback:", err.message);
  }

  const coreFacts = resource.solutionFacts || "Ensure timely monthly ECR remittances by the 15th to avoid penal interest and damages.";

  // High-Fidelity Programmatic Fallback (Zero Hallucination, 100% Context Alignment)
  return sanitizeOmnichannelOutput({
    article,
    headline: cleanSourceHeadline,
    category: meta.category,
    categoryBadge: meta.categoryBadge,
    governanceTag: meta.governanceTag,
    statNumber: meta.statNumber,
    statLabel: meta.statLabel,
    subStat: meta.subStat,
    keyPoints: meta.keyPoints,
    insight: `Ensure strict adherence to ${meta.governanceTag} to safeguard against establishment liabilities.`,
    resourceTitle: resource.title,
    resourceUrl: resource.url,
    source: article.source,
    pubDate: article.pubDate,
    trendingHashtags: meta.trendingHashtags || ["#EPFO", "#Compliance", "#LabourLaw", "#HRTech", "#Payroll"],
    linkedin: `🏛️ [Day ${dayNum} • Statutory Compliance Advisory] ${cleanSourceHeadline}

Many Indian employers and HR teams overlook statutory compliance exposures until an inquiry under Section 7A or damages under Section 14B arise.

📊 Regulatory Framework & Financial Exposure:
• Governing Mandate: ${meta.governanceTag}
• Financial Liability: Delayed monthly remittances attract mandatory simple interest at 12% p.a. under Section 7Q plus penal damages under Section 14B scaling up to 25%.
• Operational Reality: ${coreFacts}

🔍 Key Strategic Highlights for Leadership & Payroll Teams:
1️⃣ ${meta.keyPoints[0].badge}: ${meta.keyPoints[0].text}
2️⃣ ${meta.keyPoints[1].badge}: ${meta.keyPoints[1].text}
3️⃣ ${meta.keyPoints[2].badge}: ${meta.keyPoints[2].text}

📋 4-Step Strategic Action Plan for Employers:
• Step 1: Reconcile gross wages against EPF contributory wages across all contractor and payroll ledgers before monthly filing.
• Step 2: Verify Annexure-K synchronization and electronic transfer requests to avoid employee grievance backlogs.
• Step 3: Ensure accurate Aadhaar-UAN seeding and active Digital Signature Certificate (DSC) validity on the Unified Portal.
• Step 4: Conduct monthly pre-deposit compliance reviews rather than waiting for year-end audits.

💡 What Salaried Employees Must Check:
• Inspect your monthly Member Passbook to confirm employer contributions match salary slips.
• Never share UAN passwords, login credentials, or OTPs with unauthorized third parties.

🎁 FREE COMPLIANCE RESOURCE:
Want our comprehensive EPFO Audit Checklist and Compliance Toolkit?
Comment "${dmKwLinkedin}" below and our team will share the full resource.

📌 Read our complete step-by-step legal breakdown and worked calculation examples:
👉 ${resource.url}

${(meta.trendingHashtags || ["#EPFO", "#Compliance", "#LabourLaw", "#HRLeadership", "#PayrollManagement", "#CorporateGovernance", "#IndiaBusiness"]).join(" ")}`,
    instagram: `${mythHook}

Here is the statutory breakdown every salaried professional and HR team needs right now:

1. ${meta.keyPoints[0].badge}: ${meta.keyPoints[0].text}
2. ${meta.keyPoints[1].badge}: ${meta.keyPoints[1].text}
3. ${meta.keyPoints[2].badge}: ${meta.keyPoints[2].text}

Day ${dayNum} of ${series.seriesTitle}. Save this for your compliance records.

Comment "${dmKwInsta}" and I'll send you the official EPFO checklist.

Full breakdown via link in bio (${profile.websiteUrl})

${(meta.trendingHashtags || ["#EPFO", "#CorporateCompliance", "#PFWithdrawal", "#HRCompliance", "#LabourLaw"]).slice(0, 5).join(" ")}`,
    facebook: `📢 Comment "${dmKwFb}" below to receive our complete EPFO Compliance Checklist and Resolution Guide.

🔔 [Day ${dayNum} Regulatory Advisory] ${cleanSourceHeadline}

Essential Statutory Breakdown for Employers and Employees:
• Governing Mandate: ${meta.governanceTag}
• Core Rule: ${coreFacts}

📌 Key Highlights & Operational Realities:
• ${meta.keyPoints[0].badge}: ${meta.keyPoints[0].text}
• ${meta.keyPoints[1].badge}: ${meta.keyPoints[1].text}
• ${meta.keyPoints[2].badge}: ${meta.keyPoints[2].text}

💡 Action Plan:
1. Verify monthly ECR submissions on the EPFO Employer Portal before the 15th.
2. Cross-check member KYC and Aadhaar seeding to ensure smooth pension and claim processing.
3. Retain digital records of all Joint Declarations and Annexure-K filings.

👉 Read our full breakdown and access calculators at: ${resource.url}

${(meta.trendingHashtags || ["#Compliance", "#EPFO", "#LabourLaw", "#BusinessIndia", "#Payroll"]).slice(0, 5).join(" ")}`,
    twitter: buildTwitterThread(null, { ...article, title: cleanSourceHeadline }, meta, profile, resource)
  }, sanitizeCtx);
}

function buildTwitterThread(rawTwitter, article, meta, profile, resource) {
  const blogUrl = (resource && resource.url) ? resource.url : profile.websiteUrl;
  let list = [];
  if (Array.isArray(rawTwitter)) {
    list = rawTwitter;
  } else if (rawTwitter && Array.isArray(rawTwitter.thread)) {
    list = rawTwitter.thread;
  } else if (rawTwitter && Array.isArray(rawTwitter.tweets)) {
    list = rawTwitter.tweets;
  } else if (rawTwitter && typeof rawTwitter.post === "string") {
    list = [rawTwitter.post];
  } else if (typeof rawTwitter === "string") {
    list = [rawTwitter];
  }

  // Ensure 5 distinct tweets strictly following: Headline Hook -> Core News Breakdown -> Practical How-To -> Pros/Cons -> Conclusion + Website CTA
  if (list.length < 5) {
    const cleanTitle = (article.title || "Statutory EPFO Update").slice(0, 110);
    const kp0 = meta?.keyPoints?.[0]?.text || "Official circular details approved statutory framework.";
    const kp1 = meta?.keyPoints?.[1]?.text || "Review eligibility criteria and portal documentation.";

    list = [
      `1/5 [Official Alert] ${cleanTitle}.\n\nHere is everything you need to know about this major update: how it works, step-by-step practical implementation, pros & cons, and key takeaways.\n\n#EPFO #PFCompliance Thread 👇`,
      `2/5 📌 What Is This Update About?\nDeep-dive into ${cleanTitle}:\n\n• Core Update: ${kp0}\n• Who It Affects: Applies to eligible employees, members, and covered establishments across India.`,
      `3/5 🛠️ How-To: Step-by-Step Practical Implementation:\n1. Log in to your Unified Member / Employer Portal.\n2. Navigate to the online services tab & verify active KYC.\n3. ${kp1}\n4. Track claim or filing reference status online.`,
      `4/5 ⚖️ Pros, Cons & Critical Caveats:\n✅ Pros: Faster processing, enhanced transparency & simplified options.\n⚠️ Watch out: Incomplete KYC, unlinked Aadhaar, or incorrect bank details can trigger delays. Review before submitting.`,
      `5/5 🛡️ Conclusion & Helpful Resources:\nUnderstanding the exact fine print protects your retirement savings from unnecessary delays.\n\nCalculate eligibility & read our verified breakdown:\n👉 ${blogUrl}\n\n#LabourLaw #Payroll #FinanceIndia`
    ];
  }

  return list.slice(0, 5).map((tweet) => {
    let t = String(tweet).trim();
    if (t.length > 270) {
      t = t.slice(0, 265) + "...";
    }
    return t;
  });
}

module.exports = {
  generateOmnichannelPost,
  sanitizeOmnichannelOutput,
  humanizeInstagramCaption,
  savePostedHeadline,
  getSeriesInfo,
  advanceSeriesDay,
};
