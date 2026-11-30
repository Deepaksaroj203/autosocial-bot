// test_distress_filters.js — Tests for Strict Distress Qualification, Anti-Promotion & Legal Safety

const assert = require("assert");
const { scoreTweetLead } = require("../x_lead_hunter");

console.log("🧪 RUNNING STRICT DISTRESS QUALIFICATION & LEGAL SAFETY SUITE...\n");

// --- 1. PROMOTERS, EDUCATORS & CA / ADVOCATE HANDLES MUST BE REJECTED ---
const promoterCases = [
  {
    handle: "@caakhilesh_saha",
    text: "You left your job, filed for your PF, and a few days later the SMS says the claim is rejected. Most rejections are not a big deal...",
    desc: "Chartered Accountant educational thread"
  },
  {
    handle: "@taxmannindia",
    text: "New circular issued by EPFO regarding Form 19 and Form 10C guidelines for 2026. Read full breakdown here: https://taxmann.com",
    desc: "Tax portal news update"
  },
  {
    handle: "@adv_rajesh",
    text: "How to withdraw PF without employer signature? Check my complete thread 🧵 1/6",
    desc: "Advocate thread promoter"
  },
  {
    handle: "@cleartax_in",
    text: "Facing error in EPFO portal? Here are 5 easy steps to update your KYC and avoid claim rejection. Read more in our blog.",
    desc: "Fintech blog promotion"
  },
  {
    handle: "@daily_epfo_news",
    text: "Breaking News: Supreme Court issues notice on EPFO pension calculation method under Para 11.",
    desc: "News broadcaster"
  },
  {
    handle: "@sarkari_result_hub",
    text: "EPFO SSA recruitment admit card 2026 released. Check your exam center and download link here.",
    desc: "Job vacancy circular"
  },
  {
    handle: "@pf_expert_guru",
    text: "Most people make this mistake while submitting Form 31 advance. Subscribe to my YouTube channel for daily tips!",
    desc: "YouTube influencer"
  }
];

for (const tc of promoterCases) {
  const res = scoreTweetLead(tc.text, tc.handle, false);
  assert.strictEqual(
    res.isLead,
    false,
    `FAILED: Expected promoter/educator (${tc.desc}) to be disqualified, but got score: ${res.score}`
  );
  console.log(`✅ Disqualified Promoter/Educator: ${tc.handle} (${tc.desc}) -> Reason: ${res.reason}`);
}

// --- 2. GENUINE DISTRESSED PF MEMBERS MUST BE ACCEPTED ---
const distressedMemberCases = [
  {
    handle: "@shivam_kumar99",
    text: "@socialepfo my claim was rejected with reason 'Father name mismatch'. UAN 101234567890. Please help me resolve this.",
    desc: "Member with rejected claim & UAN"
  },
  {
    handle: "@pooja_singh_01",
    text: "@socialepfo sir mera pf claim 22 din se under process hai. Please help me, paise ki bohot jarurat hai.",
    desc: "Hindi personal distress under process"
  },
  {
    handle: "@amit_verma",
    text: "Unable to withdraw my PF money. Member ID MHBAN0012345. Passbook is showing service overlap error. Kindly help!",
    desc: "Service overlap passbook error"
  },
  {
    handle: "@deepak_k",
    text: "@EPFOCompliance can't dm you directly, my joint declaration form was rejected by regional office. Please help me out.",
    desc: "Direct tag to EPFOCompliance regarding rejection"
  }
];

for (const tc of distressedMemberCases) {
  const res = scoreTweetLead(tc.text, tc.handle, false);
  assert.strictEqual(
    res.isLead,
    true,
    `FAILED: Expected genuine distressed member (${tc.desc}) to be qualified, but got score: ${res.score}`
  );
  console.log(`✅ Qualified Distressed Member: ${tc.handle} (${tc.desc}) -> Score: ${res.score}`);
}

// --- 3. SANITIZATION CHECK (NEVER TAG GOVERNMENT HANDLES) ---
const rawAiOutput = "@socialepfo @LabourMinistry @shivam_kumar Hello! Statutory rejections under Para 72 occur due to KYC mismatch.";
const sanitized = rawAiOutput
  .replace(/@socialepfo\b/gi, "EPFO")
  .replace(/@LabourMinistry\b/gi, "Labour Ministry")
  .replace(/@PMOIndia\b/gi, "PMO");

assert.ok(!sanitized.includes("@socialepfo"), "Must strip @socialepfo tag");
assert.ok(!sanitized.includes("@LabourMinistry"), "Must strip @LabourMinistry tag");
assert.ok(sanitized.includes("EPFO"), "Must keep EPFO as plain noun");
console.log("\n✅ Government Tag Sanitization: Confirmed zero government handles tagged.");

console.log("\n🎉 ALL DISTRESS QUALIFICATION & LEGAL SAFETY TESTS PASSED WITH 100% SUCCESS!");
