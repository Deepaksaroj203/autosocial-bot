const test = require("node:test");
const assert = require("node:assert/strict");

const helper = require("../omnichannel_engagement_helper");

test("stripUrls removes https and wa.me links for zero-link public comments", () => {
  const dirty = "Check https://corporatecompliance.in or wa.me/919855576034 for help.";
  const clean = helper.stripUrls(dirty);
  assert.equal(/https?:\/\/|wa\.me\//i.test(clean), false);
});

test("canAct enforces strict daily caps and cooldowns across IG, FB, and LinkedIn", () => {
  const tracker = { daily: {}, lastCommentAt: {}, repliedComments: {}, repliedDms: {} };

  assert.equal(helper.canAct(tracker, "instagram", "comment"), true);
  helper.recordAction(tracker, "instagram", "comment", "c1");
  // Immediate second comment must be blocked by 15-min cooldown
  assert.equal(helper.canAct(tracker, "instagram", "comment"), false);

  // LinkedIn daily comment cap = 3
  for (let i = 0; i < 3; i++) {
    tracker.lastCommentAt.linkedin = 0;
    assert.equal(helper.canAct(tracker, "linkedin", "comment"), true);
    helper.recordAction(tracker, "linkedin", "comment", `li_${i}`);
  }
  tracker.lastCommentAt.linkedin = 0;
  assert.equal(helper.canAct(tracker, "linkedin", "comment"), false);
});

test("generateSafePlatformReply enforces zero-link comments and clean DM links", async () => {
  for (const p of ["instagram", "facebook", "linkedin"]) {
    const comment = await helper.generateSafePlatformReply({
      platform: p,
      kind: "comment",
      userText: "PF claim rejected due to father name mismatch",
    });
    assert.equal(/https?:\/\/|wa\.me\//i.test(comment), false, `${p} comment leaked a URL`);

    const dm = await helper.generateSafePlatformReply({
      platform: p,
      kind: "dm",
      userText: "Help with Form 19 claim rejection",
    });
    assert.match(dm, /corporatecompliance\.in/i);
    assert.equal(/\?text=|%20/i.test(dm), false, `${p} DM leaked query-encoded URL`);
  }
});
