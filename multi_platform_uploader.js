// multi_platform_uploader.js — Unified Multi-Platform Video Uploader
// Supports: YouTube Shorts, TikTok, Instagram Reels, Instagram Feed, Facebook Reels, LinkedIn, Twitter/X
// Uses Playwright with persistent browser profiles for each platform

require("dotenv").config();
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const PLATFORM_CONFIGS = {
  youtube: {
    name: "YouTube Shorts",
    studioUrl: "https://studio.youtube.com",
    channelUrl: "https://www.youtube.com/@{handle}",
    userDataDir: ".youtube_user_data",
    uploadSelectors: {
      createBtn: 'ytcp-button#create-icon, button#create-icon, button[aria-label="Create"]',
      uploadItem: 'tp-yt-paper-item:has-text("Upload videos"), [test-id="upload-beta"]',
      titleBox: 'ytcp-social-suggestions-textbox#title-textarea div#textbox',
      descBox: 'ytcp-social-suggestions-textbox#description-textarea div#textbox',
      notForKids: 'tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]',
      nextBtn: 'ytcp-button#next-button, button:has-text("Next")',
      publicRadio: 'tp-yt-paper-radio-button[name="PUBLIC"], tp-yt-paper-radio-button:has-text("Public")',
      doneBtn: 'ytcp-button#done-button, button:has-text("Publish"), button:has-text("Save")'
    },
    maxTitleLength: 100,
    requiresShortsTag: true,
    supportedAspectRatios: ["9:16", "16:9", "1:1"],
    maxDuration: { "9:16": 60, "16:9": 43200, "1:1": 60 }
  },
  tiktok: {
    name: "TikTok",
    studioUrl: "https://www.tiktok.com/upload",
    channelUrl: "https://www.tiktok.com/@{handle}",
    userDataDir: ".tiktok_user_data",
    uploadSelectors: {
      fileInput: 'input[type="file"][accept*="video"]',
      captionBox: 'div[contenteditable="true"][data-e2e="post-video-desc"]',
      postBtn: 'button:has-text("Post"), button[data-e2e="post-video-btn"]',
      scheduleToggle: 'label:has-text("Schedule"), button:has-text("Schedule")',
      scheduleTime: 'input[type="datetime-local"]'
    },
    maxCaptionLength: 2200,
    supportedAspectRatios: ["9:16"],
    maxDuration: { "9:16": 180 }
  },
  instagram_reels: {
    name: "Instagram Reels",
    studioUrl: "https://www.instagram.com/",
    channelUrl: "https://www.instagram.com/{handle}",
    userDataDir: ".instagram_user_data",
    uploadSelectors: {
      createBtn: 'div[role="button"]:has(svg[aria-label="New post"]), svg[aria-label="New post"]',
      fileInput: 'input[type="file"][accept*="image"], input[type="file"][accept*="video"]',
      nextBtn: 'div[role="button"]:has-text("Next"), button:has-text("Next")',
      captionEditor: 'div[aria-label="Add a caption..."], div[aria-label="Write a caption..."], div[role="textbox"][contenteditable="true"]',
      shareBtn: 'div[role="dialog"] div[role="button"]:has-text("Share"), button:has-text("Share")'
    },
    maxCaptionLength: 2200,
    supportedAspectRatios: ["9:16"],
    maxDuration: { "9:16": 90 }
  },
  instagram_feed: {
    name: "Instagram Feed",
    studioUrl: "https://www.instagram.com/",
    channelUrl: "https://www.instagram.com/{handle}",
    userDataDir: ".instagram_user_data",
    uploadSelectors: {
      createBtn: 'div[role="button"]:has(svg[aria-label="New post"]), svg[aria-label="New post"]',
      fileInput: 'input[type="file"][accept*="image"], input[type="file"][accept*="video"]',
      nextBtn: 'div[role="button"]:has-text("Next"), button:has-text("Next")',
      captionEditor: 'div[aria-label="Add a caption..."], div[aria-label="Write a caption..."], div[role="textbox"][contenteditable="true"]',
      shareBtn: 'div[role="dialog"] div[role="button"]:has-text("Share"), button:has-text("Share")'
    },
    maxCaptionLength: 2200,
    supportedAspectRatios: ["1:1", "4:5", "1.91:1"],
    maxDuration: { "1:1": 60, "4:5": 60 }
  },
  facebook_reels: {
    name: "Facebook Reels",
    studioUrl: "https://www.facebook.com/reels/create",
    channelUrl: "https://www.facebook.com/{handle}",
    userDataDir: ".facebook_user_data",
    uploadSelectors: {
      fileInput: 'input[type="file"][accept*="video"]',
      captionBox: 'div[role="textbox"][contenteditable="true"]',
      postBtn: 'div[role="button"]:has-text("Publish"), button:has-text("Publish")'
    },
    maxCaptionLength: 2200,
    supportedAspectRatios: ["9:16"],
    maxDuration: { "9:16": 90 }
  },
  linkedin: {
    name: "LinkedIn",
    studioUrl: "https://www.linkedin.com/feed/",
    channelUrl: "https://www.linkedin.com/in/{handle}",
    userDataDir: ".linkedin_user_data",
    uploadSelectors: {
      startPostBtn: 'button:has-text("Start a post"), button[aria-label="Create a post"]',
      videoBtn: 'button:has-text("Video"), button[aria-label="Add video"]',
      fileInput: 'input[type="file"][accept*="video"]',
      captionBox: 'div[role="textbox"][contenteditable="true"]',
      postBtn: 'button:has-text("Post"), button[data-control-name="post"]'
    },
    maxCaptionLength: 3000,
    supportedAspectRatios: ["16:9", "1:1", "9:16", "4:5"],
    maxDuration: { "16:9": 600, "1:1": 600, "9:16": 600 }
  },
  twitter: {
    name: "Twitter/X",
    studioUrl: "https://x.com/compose/post",
    channelUrl: "https://x.com/{handle}",
    userDataDir: ".twitter_user_data",
    uploadSelectors: {
      tweetBox: 'div[role="textbox"][data-testid="tweetTextarea_0"]',
      mediaBtn: 'button[data-testid="attachMedia"]',
      fileInput: 'input[type="file"][accept*="video"]',
      postBtn: 'button[data-testid="tweetButton"]'
    },
    maxCaptionLength: 280,
    supportedAspectRatios: ["16:9", "1:1", "9:16"],
    maxDuration: { "16:9": 140, "1:1": 140, "9:16": 140 }
  }
};

class MultiPlatformUploader {
  constructor(options = {}) {
    this.headless = options.headless !== false;
    this.verbose = options.verbose !== false;
    this.platforms = {};
    this.uploadHistory = [];
    this.historyFile = path.join(__dirname, "multi_platform_upload_history.json");
    this.loadHistory();
  }

  log(...args) {
    if (this.verbose) console.log(`[${new Date().toISOString()}] [Multi-Upload]`, ...args);
  }

  loadHistory() {
    try {
      if (fs.existsSync(this.historyFile)) {
        this.uploadHistory = JSON.parse(fs.readFileSync(this.historyFile, "utf8"));
      }
    } catch (_) {}
  }

  saveHistory() {
    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.uploadHistory.slice(-200), null, 2), "utf8");
    } catch (_) {}
  }

  /**
   * Get platform configuration
   */
  getPlatformConfig(platformId) {
    const config = PLATFORM_CONFIGS[platformId];
    if (!config) throw new Error(`Unknown platform: ${platformId}`);
    return config;
  }

  /**
   * Validate video file for platform
   */
  validateVideo(videoPath, platformId) {
    if (!fs.existsSync(videoPath)) {
      throw new Error(`Video file not found: ${videoPath}`);
    }

    const stats = fs.statSync(videoPath);
    const sizeMB = stats.size / (1024 * 1024);
    if (sizeMB > 2048) { // 2GB limit for most platforms
      throw new Error(`Video too large: ${sizeMB.toFixed(1)}MB (max 2GB)`);
    }

    // Check extension
    const ext = path.extname(videoPath).toLowerCase();
    if (![".mp4", ".mov", ".webm", ".mkv"].includes(ext)) {
      throw new Error(`Unsupported video format: ${ext}`);
    }

    return { sizeMB, ext };
  }

  /**
   * Launch browser context for platform
   */
  async launchContext(platformId, interactive = false) {
    const config = this.getPlatformConfig(platformId);
    const userDataDir = path.join(__dirname, config.userDataDir);

    if (!fs.existsSync(userDataDir)) {
      fs.mkdirSync(userDataDir, { recursive: true });
    }

    const context = await chromium.launchPersistentContext(userDataDir, {
      channel: "msedge",
      headless: interactive ? false : this.headless,
      viewport: { width: 1366, height: 900 },
      args: [
        "--disable-blink-features=AutomationControlled",
        "--no-sandbox",
        "--disable-setuid-sandbox"
      ],
      timeout: 30000
    });

    const page = context.pages().length > 0 ? context.pages()[0] : await context.newPage();
    return { context, page };
  }

  /**
   * Check if logged in to platform
   */
  async checkAuth(page, platformId) {
    const config = this.getPlatformConfig(platformId);

    try {
      await page.goto(config.studioUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(3000);

      // Platform-specific auth checks
      switch (platformId) {
        case "youtube":
          return !(page.url().includes("accounts.google.com") ||
            page.url().includes("/signin") ||
            await page.locator('input[type="email"], a[href*="signin"]').first().isVisible({ timeout: 3000 }).catch(() => false));

        case "tiktok":
          return !(page.url().includes("/login") ||
            await page.locator('input[name="password"], button:has-text("Log in")').first().isVisible({ timeout: 3000 }).catch(() => false));

        case "instagram_reels":
        case "instagram_feed":
          const loggedIn = await page.locator('svg[aria-label="New post"], a[href*="/direct/inbox/"]').first().isVisible({ timeout: 10000 }).catch(() => false);
          const isLoginPage = page.url().includes("/login") || await page.locator('input[name="password"]').first().isVisible({ timeout: 2000 }).catch(() => false);
          return loggedIn && !isLoginPage;

        case "facebook_reels":
          return !(page.url().includes("/login") ||
            await page.locator('input[name="pass"], button:has-text("Log In")').first().isVisible({ timeout: 3000 }).catch(() => false));

        case "linkedin":
          return !(page.url().includes("/login") ||
            await page.locator('input[name="session_key"], button:has-text("Sign in")').first().isVisible({ timeout: 3000 }).catch(() => false));

        case "twitter":
          return !(page.url().includes("/login") ||
            await page.locator('input[name="text"], button:has-text("Log in")').first().isVisible({ timeout: 3000 }).catch(() => false));

        default:
          return true;
      }
    } catch (_) {
      return false;
    }
  }

  /**
   * Wait for manual login (interactive mode)
   */
  async waitForLogin(page, platformId, timeout = 600000) {
    const config = this.getPlatformConfig(platformId);
    this.log(`⏳ Waiting for ${config.name} login...`);

    try {
      await page.waitForURL(config.studioUrl.replace("studio.", "").replace("/upload", "").replace("/reels/create", ""), { timeout });
      await page.waitForTimeout(5000);
      this.log(`✅ ${config.name} login detected!`);
      return true;
    } catch (_) {
      throw new Error(`Login timeout for ${config.name}`);
    }
  }

  /**
   * Upload to YouTube Shorts
   */
  async uploadToYouTube(videoPath, metadata, interactive = false) {
    const config = this.getPlatformConfig("youtube");
    const { context, page } = await this.launchContext("youtube", interactive);

    try {
      const isLoggedIn = await this.checkAuth(page, "youtube");
      if (!isLoggedIn) {
        if (!interactive) throw new Error("YouTube not logged in. Run with --interactive or run connect_youtube.bat");
        await this.waitForLogin(page, "youtube");
      }

      // Click Create -> Upload videos
      const createBtn = page.locator(config.uploadSelectors.createBtn).first();
      await createBtn.waitFor({ state: "visible", timeout: 15000 });
      await createBtn.click();
      await page.waitForTimeout(1000);

      const uploadItem = page.locator(config.uploadSelectors.uploadItem).first();

      const [fileChooser] = await Promise.all([
        page.waitForEvent("filechooser", { timeout: 20000 }).catch(() => null),
        uploadItem.click().catch(() => {})
      ]);

      if (fileChooser) {
        await fileChooser.setFiles(videoPath);
      } else {
        await page.locator('input[type="file"]').first().setInputFiles(videoPath);
      }

      this.log("Video uploaded, waiting for metadata editor...");
      await page.waitForTimeout(5000);

      // Fill title
      const titleBox = page.locator(config.uploadSelectors.titleBox).first();
      await titleBox.waitFor({ state: "visible", timeout: 15000 });
      await titleBox.click();
      await page.keyboard.press("Control+A");
      await page.keyboard.press("Backspace");

      let title = metadata.title || "Untitled Video";
      if (config.requiresShortsTag && !title.toLowerCase().includes("#shorts")) {
        title = `${title.slice(0, 90).trim()} #Shorts`;
      }
      title = title.slice(0, config.maxTitleLength);
      await page.keyboard.type(title, { delay: 10 });
      await page.waitForTimeout(1000);

      // Fill description
      const descBox = page.locator(config.uploadSelectors.descBox).first();
      if (await descBox.isVisible().catch(() => false)) {
        await descBox.click();
        await page.keyboard.press("Control+A");
        await page.keyboard.press("Backspace");
        await page.keyboard.type(metadata.description || "", { delay: 5 });
        await page.waitForTimeout(1000);
      }

      // Not for kids
      const notForKids = page.locator(config.uploadSelectors.notForKids).first();
      await notForKids.scrollIntoViewIfNeeded().catch(() => {});
      await notForKids.click({ force: true }).catch(() => {});
      await page.waitForTimeout(1500);

      // Navigate through tabs
      for (let i = 0; i < 3; i++) {
        const nextBtn = page.locator(config.uploadSelectors.nextBtn).first();
        if (await nextBtn.isVisible().catch(() => false)) {
          await nextBtn.click();
          await page.waitForTimeout(2000);
        }
      }

      // Public visibility
      const publicRadio = page.locator(config.uploadSelectors.publicRadio).first();
      await publicRadio.scrollIntoViewIfNeeded().catch(() => {});
      await publicRadio.click({ force: true });
      await page.waitForTimeout(2000);

      // Publish
      const doneBtn = page.locator(config.uploadSelectors.doneBtn).first();
      await doneBtn.waitFor({ state: "visible", timeout: 10000 });
      await doneBtn.click();

      this.log("Waiting for publish confirmation...");
      await page.waitForTimeout(8000);

      // Try to get video URL
      let videoUrl = `https://www.youtube.com/${process.env.YOUTUBE_CHANNEL?.replace("@", "") || "channel"}/shorts`;
      try {
        const linkLocator = page.locator('a[href*="youtu.be"], a[href*="youtube.com/shorts"]').first();
        if (await linkLocator.isVisible({ timeout: 5000 })) {
          videoUrl = await linkLocator.getAttribute("href");
        }
      } catch (_) {}

      await page.waitForTimeout(3000);
      await context.close();

      return {
        success: true,
        platform: "youtube",
        videoUrl,
        title,
        metadata
      };

    } catch (error) {
      await context.close();
      throw error;
    }
  }

  /**
   * Upload to TikTok
   */
  async uploadToTikTok(videoPath, metadata, interactive = false) {
    const config = this.getPlatformConfig("tiktok");
    const { context, page } = await this.launchContext("tiktok", interactive);

    try {
      const isLoggedIn = await this.checkAuth(page, "tiktok");
      if (!isLoggedIn) {
        if (!interactive) throw new Error("TikTok not logged in. Run connect_tiktok.bat first");
        await this.waitForLogin(page, "tiktok");
      }

      await page.goto(config.studioUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(3000);

      // Upload video
      const fileInput = page.locator(config.uploadSelectors.fileInput).first();
      await fileInput.waitFor({ state: "attached", timeout: 15000 });
      await fileInput.setInputFiles(videoPath);
      await page.waitForTimeout(5000);

      // Fill caption
      const captionBox = page.locator(config.uploadSelectors.captionBox).first();
      await captionBox.waitFor({ state: "visible", timeout: 15000 });
      await captionBox.click();
      await page.keyboard.press("Control+A");
      await page.keyboard.press("Backspace");

      const caption = (metadata.description || "").slice(0, config.maxCaptionLength);
      await page.keyboard.type(caption, { delay: 10 });
      await page.waitForTimeout(1000);

      // Post
      const postBtn = page.locator(config.uploadSelectors.postBtn).first();
      await postBtn.waitFor({ state: "visible", timeout: 15000 });
      await postBtn.click();

      this.log("Waiting for TikTok publish...");
      await page.waitForTimeout(10000);

      await page.waitForTimeout(3000);
      await context.close();

      return {
        success: true,
        platform: "tiktok",
        videoUrl: `https://www.tiktok.com/@${process.env.TIKTOK_HANDLE || "user"}/video`,
        metadata
      };

    } catch (error) {
      await context.close();
      throw error;
    }
  }

  /**
   * Upload to Instagram Reels
   */
  async uploadToInstagramReels(videoPath, metadata, interactive = false) {
    const config = this.getPlatformConfig("instagram_reels");
    const { context, page } = await this.launchContext("instagram_reels", interactive);

    try {
      const isLoggedIn = await this.checkAuth(page, "instagram_reels");
      if (!isLoggedIn) {
        if (!interactive) throw new Error("Instagram not logged in. Run connect_instagram.bat first");
        await this.waitForLogin(page, "instagram_reels");
      }

      // Click Create
      const createBtn = page.locator(config.uploadSelectors.createBtn).first();
      await createBtn.waitFor({ state: "visible", timeout: 15000 });
      await createBtn.click();
      await page.waitForTimeout(2000);

      // Upload video
      const fileInput = page.locator(config.uploadSelectors.fileInput).first();
      await fileInput.waitFor({ state: "attached", timeout: 15000 });
      await fileInput.setInputFiles(videoPath);
      await page.waitForTimeout(3000);

      // Next (crop)
      const nextBtn1 = page.locator(config.uploadSelectors.nextBtn).first();
      await nextBtn1.waitFor({ state: "visible", timeout: 10000 });
      await nextBtn1.click();
      await page.waitForTimeout(2000);

      // Next (filter)
      const nextBtn2 = page.locator(config.uploadSelectors.nextBtn).first();
      await nextBtn2.waitFor({ state: "visible", timeout: 10000 });
      await nextBtn2.click();
      await page.waitForTimeout(2000);

      // Caption
      const captionEditor = page.locator(config.uploadSelectors.captionEditor).first();
      await captionEditor.waitFor({ state: "visible", timeout: 12000 });
      await captionEditor.click();
      await page.waitForTimeout(600);
      await page.keyboard.press("Control+A");
      await page.keyboard.press("Backspace");
      await page.waitForTimeout(300);

      const caption = (metadata.description || "").slice(0, config.maxCaptionLength);
      await page.keyboard.type(caption, { delay: 6 });
      await page.waitForTimeout(1200);

      // Share
      const shareBtn = page.locator(config.uploadSelectors.shareBtn).last();
      await shareBtn.waitFor({ state: "visible", timeout: 10000 });
      await shareBtn.click({ force: true });

      this.log("Waiting for Instagram publish...");
      await page.waitForTimeout(15000);

      await page.waitForTimeout(3000);
      await context.close();

      return {
        success: true,
        platform: "instagram_reels",
        videoUrl: `https://www.instagram.com/${process.env.INSTAGRAM_HANDLE || "user"}/reels`,
        metadata
      };

    } catch (error) {
      await context.close();
      throw error;
    }
  }

  /**
   * Upload to LinkedIn
   */
  async uploadToLinkedIn(videoPath, metadata, interactive = false) {
    const config = this.getPlatformConfig("linkedin");
    const { context, page } = await this.launchContext("linkedin", interactive);

    try {
      const isLoggedIn = await this.checkAuth(page, "linkedin");
      if (!isLoggedIn) {
        if (!interactive) throw new Error("LinkedIn not logged in. Run connect_linkedin.bat first");
        await this.waitForLogin(page, "linkedin");
      }

      await page.goto(config.studioUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(3000);

      // Start a post
      const startPostBtn = page.locator(config.uploadSelectors.startPostBtn).first();
      await startPostBtn.waitFor({ state: "visible", timeout: 15000 });
      await startPostBtn.click();
      await page.waitForTimeout(2000);

      // Click video
      const videoBtn = page.locator(config.uploadSelectors.videoBtn).first();
      await videoBtn.waitFor({ state: "visible", timeout: 10000 });
      await videoBtn.click();
      await page.waitForTimeout(1000);

      // Upload
      const fileInput = page.locator(config.uploadSelectors.fileInput).first();
      await fileInput.waitFor({ state: "attached", timeout: 15000 });
      await fileInput.setInputFiles(videoPath);
      await page.waitForTimeout(5000);

      // Caption
      const captionBox = page.locator(config.uploadSelectors.captionBox).first();
      await captionBox.waitFor({ state: "visible", timeout: 10000 });
      await captionBox.click();
      await page.keyboard.press("Control+A");
      await page.keyboard.press("Backspace");

      const caption = (metadata.description || "").slice(0, config.maxCaptionLength);
      await page.keyboard.type(caption, { delay: 10 });
      await page.waitForTimeout(1000);

      // Post
      const postBtn = page.locator(config.uploadSelectors.postBtn).first();
      await postBtn.waitFor({ state: "visible", timeout: 10000 });
      await postBtn.click();

      this.log("Waiting for LinkedIn publish...");
      await page.waitForTimeout(10000);

      await page.waitForTimeout(3000);
      await context.close();

      return {
        success: true,
        platform: "linkedin",
        videoUrl: `https://www.linkedin.com/feed/update/`,
        metadata
      };

    } catch (error) {
      await context.close();
      throw error;
    }
  }

  /**
   * Upload to Twitter/X
   */
  async uploadToTwitter(videoPath, metadata, interactive = false) {
    const config = this.getPlatformConfig("twitter");
    const { context, page } = await this.launchContext("twitter", interactive);

    try {
      const isLoggedIn = await this.checkAuth(page, "twitter");
      if (!isLoggedIn) {
        if (!interactive) throw new Error("Twitter not logged in. Run connect_twitter.bat first");
        await this.waitForLogin(page, "twitter");
      }

      await page.goto(config.studioUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForTimeout(3000);

      // Compose tweet
      const tweetBox = page.locator(config.uploadSelectors.tweetBox).first();
      await tweetBox.waitFor({ state: "visible", timeout: 15000 });

      // Add media
      const mediaBtn = page.locator(config.uploadSelectors.mediaBtn).first();
      await mediaBtn.click();
      await page.waitForTimeout(1000);

      const fileInput = page.locator(config.uploadSelectors.fileInput).first();
      await fileInput.setInputFiles(videoPath);
      await page.waitForTimeout(5000);

      // Add text
      const text = `${metadata.title || ""}\n\n${metadata.description || ""}`.slice(0, config.maxCaptionLength);
      await tweetBox.click();
      await page.keyboard.type(text, { delay: 10 });
      await page.waitForTimeout(1000);

      // Post
      const postBtn = page.locator(config.uploadSelectors.postBtn).first();
      await postBtn.waitFor({ state: "visible", timeout: 10000 });
      await postBtn.click();

      this.log("Waiting for Twitter publish...");
      await page.waitForTimeout(8000);

      await page.waitForTimeout(3000);
      await context.close();

      return {
        success: true,
        platform: "twitter",
        videoUrl: `https://x.com/${process.env.TWITTER_HANDLE || "user"}/status/`,
        metadata
      };

    } catch (error) {
      await context.close();
      throw error;
    }
  }

  /**
   * Universal upload method - routes to platform-specific uploader
   */
  async upload(platformId, videoPath, metadata = {}, options = {}) {
    const { interactive = false, retry = true } = options;

    this.log(`📤 Uploading to ${platformId}...`);
    const startTime = Date.now();

    try {
      this.validateVideo(videoPath, platformId);

      let result;
      switch (platformId) {
        case "youtube":
          result = await this.uploadToYouTube(videoPath, metadata, interactive);
          break;
        case "tiktok":
          result = await this.uploadToTikTok(videoPath, metadata, interactive);
          break;
        case "instagram_reels":
          result = await this.uploadToInstagramReels(videoPath, metadata, interactive);
          break;
        case "instagram_feed":
          result = await this.uploadToInstagramFeed(videoPath, metadata, interactive);
          break;
        case "facebook_reels":
          result = await this.uploadToFacebookReels(videoPath, metadata, interactive);
          break;
        case "linkedin":
          result = await this.uploadToLinkedIn(videoPath, metadata, interactive);
          break;
        case "twitter":
          result = await this.uploadToTwitter(videoPath, metadata, interactive);
          break;
        default:
          throw new Error(`Platform ${platformId} upload not implemented`);
      }

      const elapsed = Date.now() - startTime;
      result.uploadTimeMs = elapsed;

      // Save to history
      const record = {
        id: `upload_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        platform: platformId,
        videoPath,
        videoUrl: result.videoUrl,
        title: metadata.title,
        status: "success",
        uploadTimeMs: elapsed,
        metadata
      };
      this.uploadHistory.push(record);
      this.saveHistory();

      this.log(`✅ Uploaded to ${platformId} in ${(elapsed/1000).toFixed(1)}s`);
      return result;

    } catch (error) {
      this.log(`❌ Upload to ${platformId} failed: ${error.message}`);

      // Save failed record
      const record = {
        id: `upload_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        timestamp: new Date().toISOString(),
        platform: platformId,
        videoPath,
        title: metadata.title,
        status: "failed",
        error: error.message,
        metadata
      };
      this.uploadHistory.push(record);
      this.saveHistory();

      if (retry && !interactive) {
        this.log(`🔄 Retrying ${platformId} in interactive mode...`);
        return this.upload(platformId, videoPath, metadata, { ...options, interactive: true, retry: false });
      }

      throw error;
    }
  }

  /**
   * Upload to multiple platforms in parallel
   */
  async uploadToMultiple(platforms, videoPath, metadata = {}, options = {}) {
    const { concurrency = 2, continueOnError = true } = options;
    const results = [];
    const errors = [];

    this.log(`📤 Uploading to ${platforms.length} platforms: ${platforms.join(", ")}`);

    // Process in batches
    for (let i = 0; i < platforms.length; i += concurrency) {
      const batch = platforms.slice(i, i + concurrency);
      const promises = batch.map(platform =>
        this.upload(platform, videoPath, metadata, options)
          .then(result => ({ platform, result, success: true }))
          .catch(error => ({ platform, error, success: false }))
      );

      const batchResults = await Promise.all(promises);

      for (const r of batchResults) {
        if (r.success) {
          results.push(r.result);
        } else {
          errors.push({ platform: r.platform, error: r.error.message });
          if (!continueOnError) {
            throw new Error(`Upload failed for ${r.platform}: ${r.error.message}`);
          }
        }
      }

      // Delay between batches
      if (i + concurrency < platforms.length) {
        await new Promise(r => setTimeout(r, 3000));
      }
    }

    return { results, errors };
  }

  /**
   * Get upload statistics
   */
  getStats() {
    const total = this.uploadHistory.length;
    if (total === 0) return { total: 0 };

    const successful = this.uploadHistory.filter(h => h.status === "success");
    const byPlatform = {};
    const avgTime = successful.reduce((sum, h) => sum + (h.uploadTimeMs || 0), 0) / (successful.length || 1);

    for (const h of successful) {
      byPlatform[h.platform] = (byPlatform[h.platform] || 0) + 1;
    }

    return {
      total,
      successful: successful.length,
      failed: total - successful.length,
      successRate: (successful.length / total * 100).toFixed(1),
      avgUploadTimeMs: avgTime,
      byPlatform,
      lastUpload: successful[successful.length - 1]?.timestamp
    };
  }
}

// Placeholder implementations for platforms not fully implemented
MultiPlatformUploader.prototype.uploadToInstagramFeed = async function(videoPath, metadata, interactive) {
  throw new Error("Instagram Feed upload not yet implemented. Use instagram_reels for 9:16 videos.");
};

MultiPlatformUploader.prototype.uploadToFacebookReels = async function(videoPath, metadata, interactive) {
  throw new Error("Facebook Reels upload not yet implemented.");
};

module.exports = {
  MultiPlatformUploader,
  PLATFORM_CONFIGS
};

// CLI
if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    const platform = args.find(a => a.startsWith("--platform="))?.split("=")[1];
    const videoPath = args.find(a => a.startsWith("--video="))?.split("=")[1];
    const title = args.find(a => a.startsWith("--title="))?.split("=")[1] || "Auto-generated video";
    const description = args.find(a => a.startsWith("--description="))?.split("=")[1] || "";
    const interactive = args.includes("--interactive");

    if (!platform || !videoPath) {
      console.log(`
Usage: node multi_platform_uploader.js --platform=<platform> --video=<path> [options]

Platforms: youtube, tiktok, instagram_reels, linkedin, twitter

Options:
  --video="..."          Path to video file (required)
  --platform=...         Target platform (required)
  --title="..."          Video title
  --description="..."    Video description
  --interactive          Run in interactive mode (visible browser)

Examples:
  node multi_platform_uploader.js --platform=youtube --video="./generated_videos/video.mp4" --title="My Short" --description="Check this out!"
  node multi_platform_uploader.js --platform=instagram_reels --video="./video.mp4" --interactive
`);
      process.exit(1);
    }

    const uploader = new MultiPlatformUploader({ headless: !interactive });
    const result = await uploader.upload(platform, videoPath, { title, description }, { interactive });

    console.log("\n✅ Upload Complete!");
    console.log(`Platform: ${result.platform}`);
    console.log(`URL: ${result.videoUrl}`);
    console.log(`Time: ${(result.uploadTimeMs/1000).toFixed(1)}s`);
  })().catch(err => {
    console.error("❌ Error:", err.message);
    process.exit(1);
  });
}