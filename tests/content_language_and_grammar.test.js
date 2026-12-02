const test = require("node:test");
const assert = require("node:assert/strict");

const epfo = require("../epfo_content");
const omni = require("../omnichannel_content");

test("containsNonEnglishLanguage / isCleanEnglishHeadline rejects Khasi, Devanagari, and Hinglish", () => {
  assert.equal(typeof epfo.isCleanEnglishHeadline, "function", "epfo_content must export isCleanEnglishHeadline");
  assert.equal(typeof epfo.containsNonEnglishLanguage, "function", "epfo_content must export containsNonEnglishLanguage");

  const khasiHeadline =
    "KA JINGÏAID LYNTI JONG KA EPFO HA KI 74 TYLLI KI SNEM BAN PYNLONG ÏA KA JINGSHANIAH, KA JINGSHAKRI BAD JINGAITI NA KA BYNTA KI NONGTREI: DR. MANSUKH MANDAVIYA";
  assert.equal(epfo.containsNonEnglishLanguage(khasiHeadline), true);
  assert.equal(epfo.isCleanEnglishHeadline(khasiHeadline), false);

  const devanagari = "ईपीएफओ ने जारी किए नए नियम";
  assert.equal(epfo.containsNonEnglishLanguage(devanagari), true);
  assert.equal(epfo.isCleanEnglishHeadline(devanagari), false);

  const hinglish = "PF salary limit ₹25,000 hone se in-hand kam hoga?! Ruko... asli hisaab alag hai!";
  assert.equal(epfo.containsNonEnglishLanguage(hinglish), true);
  assert.equal(epfo.isCleanEnglishHeadline(hinglish), false);

  const validEnglish = [
    "EPFO Launches Special Pensioner Outreach Camps Across 33 Districts",
    "EPFO approves SWP for retirees to withdraw PF savings in regular instalments",
    "EPFO Goa Urges EPS Pensioners to Submit Digital Life Certificate During DLC Campaign 5.0",
    "VISHWAS Amnesty Scheme 2026: Section 14B Damages Waiver Rules Explained",
    "Nidhi Aapke Nikat 2.0 Outreach Programme Across Chennai Regions"
  ];
  for (const h of validEnglish) {
    assert.equal(epfo.containsNonEnglishLanguage(h), false, `False positive non-English on: ${h}`);
    assert.equal(epfo.isCleanEnglishHeadline(h), true, `False reject English on: ${h}`);
  }
});

test("isRelevantEpfoArticle filters off-topic PIB noise and keeps EPFO/PF/pension stories", () => {
  assert.equal(typeof epfo.isRelevantEpfoArticle, "function", "epfo_content must export isRelevantEpfoArticle");

  const offTopic = [
    { title: "Cheaper, Safer and Faster Credit for Rural Women: Department of Rural Development and NABARD Join Hands", source: "pib.gov.in" },
    { title: "National Milk Day", source: "pib.gov.in" },
    { title: "“Not Only Filmmakers, Every Human Being Breathes Stories”: Bogdan Mureșanu at IFFI Masterclass", source: "www.pib.gov.in" },
    { title: "Major Step by India Towards Self-Reliance in Urea Production; 6 New Plants Approved", source: "pib.gov.in" },
    { title: "PM shares a Sanskrit Subhashitam highlighting the path to supreme spiritual attainment", source: "pib.gov.in" }
  ];
  for (const a of offTopic) {
    assert.equal(epfo.isRelevantEpfoArticle(a), false, `Off-topic article slipped through: ${a.title}`);
  }

  const relevant = [
    { title: "EPFO relaxes withdrawal norms; lowers minimum balance requirement to 10%", source: "The Hindu" },
    { title: "Nationwide Digital Life Certificate Campaign 5 held for EPS pensioners", source: "pib.gov.in" },
    { title: "Higher EPS pension: Labour Ministry asked to review PF trust circular", source: "The Economic Times" }
  ];
  for (const a of relevant) {
    assert.equal(epfo.isRelevantEpfoArticle(a), true, `Relevant article rejected: ${a.title}`);
  }
});

test("normalizeHeadlineToEnglishTitleCase fixes ALL CAPS, acronyms, and trailing truncation", () => {
  assert.equal(
    typeof epfo.normalizeHeadlineToEnglishTitleCase,
    "function",
    "epfo_content must export normalizeHeadlineToEnglishTitleCase"
  );

  const allCaps = "EPFO 74 YEARS JOURNEY IN SUPPORT OF MEMBERS BY DR. MANSUKH MANDAVIYA";
  assert.equal(
    epfo.normalizeHeadlineToEnglishTitleCase(allCaps),
    "EPFO 74 Years Journey in Support of Members by Dr. Mansukh Mandaviya"
  );

  const truncated = "EPFO approves SWP for retirees to withdraw PF savings; cuts minimum balance to...";
  const cleaned = epfo.normalizeHeadlineToEnglishTitleCase(truncated);
  assert.equal(cleaned.endsWith("..."), false);
  assert.equal(/\bto$/i.test(cleaned), false);

  assert.equal(
    epfo.normalizeHeadlineToEnglishTitleCase("EPFO GANGTOK AND IPPB JOIN HANDS FOR DLC"),
    "EPFO Gangtok and IPPB Join Hands for DLC"
  );
});

test("sanitizeOmnichannelOutput strips Khasi/Hinglish leaks and enforces grammatical English headers", () => {
  assert.equal(
    typeof omni.sanitizeOmnichannelOutput,
    "function",
    "omnichannel_content must export sanitizeOmnichannelOutput"
  );

  const leakedKhasi =
    "KA JINGÏAID LYNTI JONG KA EPFO HA KI 74 TYLLI KI SNEM BAN PYNLONG ÏA KA JINGSHANIAH: DR. MANSUKH MANDAVIYA";

  const dirtyResult = {
    article: { title: leakedKhasi, source: "pib.gov.in" },
    headline: "EPFO 74 YEARS JOURNEY: TRUST, SERVICE, AND MEMBER EMPOWERMENT",
    insight: "Verify Aadhaar seeding  and check UAN passbooks regularly .",
    keyPoints: [
      { badge: "STATUTORY RULE", text: "Compliance under EPF & MP Act 1952 applies  to employers." }
    ],
    linkedin: `[Day 30 Regulatory Advisory] ${leakedKhasi}\n\nAs EPFO marks 74 years of service, employers must verify KYC records .`,
    facebook: `🔔 [Day 30 Regulatory Advisory] ${leakedKhasi}\n\nEssential breakdown for salaried employees.`,
    instagram: `Comment "PF" below!\n\nPF claim baar-baar reject ho raha hai?! 🚫 Ruko... asli hisaab alag hai!`,
    twitter: [
      `1/5 [Official Alert] ${leakedKhasi}\n\n#EPFO Thread 👇`,
      `2/5 Details about the update (2/5)`,
      `3/5 Steps to comply (3/5)`,
      `4/5 Pros and cons (4/5)`,
      `5/5 Summary https://corporatecompliance.in (5/5)`
    ]
  };

  const sanitized = omni.sanitizeOmnichannelOutput(dirtyResult, {
    dayNum: 30,
    seriesTitle: "EPFO Rules Every HR & Employee Must Know",
    resourceUrl: "https://corporatecompliance.in",
    mythHook: "Common EPFO Myths Debunked: Check Your PF Facts"
  });

  assert.equal(sanitized.headline, "EPFO 74 Years Journey: Trust, Service, and Member Empowerment");
  assert.equal(epfo.containsNonEnglishLanguage(sanitized.linkedin), false, "LinkedIn still had non-English text");
  assert.equal(epfo.containsNonEnglishLanguage(sanitized.facebook), false, "Facebook still had non-English text");
  assert.equal(epfo.containsNonEnglishLanguage(sanitized.instagram), false, "Instagram still had non-English/Hinglish text");
  assert.equal(epfo.containsNonEnglishLanguage(sanitized.twitter.join(" ")), false, "Twitter still had non-English text");
  assert.doesNotMatch(sanitized.linkedin, /KA JING|TYLLI|SNEM|NONGTREI/i);
  assert.doesNotMatch(sanitized.linkedin, /\s+\./);
  assert.doesNotMatch(sanitized.linkedin, /  +/);
  assert.match(sanitized.linkedin, /EPFO 74 Years Journey: Trust, Service, and Member Empowerment/);
});

test("isDuplicateHeadline catches sourceTitle as well as synthesized headline", () => {
  const history = [
    {
      headline: "EPFO 74 Years Journey: Trust, Service and Member Empowerment",
      sourceTitle: "KA JINGÏAID LYNTI JONG KA EPFO",
      postedAt: new Date().toISOString()
    }
  ];
  assert.equal(epfo.isDuplicateHeadline("KA JINGÏAID LYNTI JONG KA EPFO", history), true);
});

test("sanitizeCopyText cleans standalone Twitter threads and fallback outputs across all 4 platforms", () => {
  const dirtyTweet = "1/5 [Official Alert] KA JINGÏAID LYNTI JONG KA EPFO\n\nRuko... asli hisaab alag hai!";
  const cleanedTweet = epfo.sanitizeCopyText(
    dirtyTweet,
    "EPFO 74 Years Journey: Trust and Service",
    "KA JINGÏAID LYNTI JONG KA EPFO",
    "Verify your UAN and KYC compliance status today."
  );
  assert.equal(epfo.containsNonEnglishLanguage(cleanedTweet), false);
  assert.match(cleanedTweet, /EPFO 74 Years Journey: Trust and Service/);
  assert.doesNotMatch(cleanedTweet, /KA JING|Ruko|hisaab/i);
});

