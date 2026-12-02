// video_automation_orchestrator.js — Complete AI Video Automation Pipeline
// Orchestrates: Content Generation -> AI Video Generation -> Multi-Platform Upload -> Scheduling
// Features: Error handling, retries, monitoring, cost tracking, quality gates

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { generateOmnichannelPost, getSeriesInfo, advanceSeriesDay } = require("./omnichannel_content");
const { AIVideoGenerator, QUALITY_PRESETS, PLATFORM_SPECS } = require("./ai_video_generator");
const { MultiPlatformUploader, PLATFORM_CONFIGS } = require("./multi_platform_uploader");
const GenAI = require("@google/generative-ai");

const STATE_FILE = path.join(__dirname, "video_automation_state.json");
const LOG_FILE = path.join(__dirname, "video_automation.log");
const MAX_DAILY_COST = parseFloat(process.env.MAX_DAILY_VIDEO_COST || "10.00"); // USD
const MAX_VIDEOS_PER_DAY = parseInt(process.env.MAX_VIDEOS_PER_DAY || "5");
const DEFAULT_PLATFORMS = (process.env.DEFAULT_VIDEO_PLATFORMS || "youtube,tiktok,instagram_reels").split(",");
const DEFAULT_QUALITY = process.env.DEFAULT_VIDEO_QUALITY || "balanced";

class VideoAutomationOrchestrator {
  constructor(options = {}) {
    this.geminiApiKey = process.env.GEMINI_API_KEY;
    if (!this.geminiApiKey) throw new Error("GEMINI_API_KEY required in .env");

    this.genAI = new GenAI.GoogleGenerativeAI(this.geminiApiKey);
    this.videoGenerator = new AIVideoGenerator({
      defaultQuality: DEFAULT_QUALITY,
      maxCostPerVideo: MAX_DAILY_COST / MAX_VIDEOS_PER_DAY,
      verbose: options.verbose !== false
    });
    this.uploader = new MultiPlatformUploader({
      headless: options.headless !== false,
      verbose: options.verbose !== false
    });

    this.state = this.loadState();
    this.runStats = {
      startTime: Date.now(),
      videosGenerated: 0,
      videosUploaded: 0,
      totalCost: 0,
      errors: [],
      platformResults: {}
    };

    // Initialize platform results tracking
    for (const p of DEFAULT_PLATFORMS) {
      this.runStats.platformResults[p] = { success: 0, failed: 0 };
    }
  }

  log(...args) {
    const msg = `[${new Date().toISOString()}] [Orchestrator] ${args.join(" ")}`;
    console.log(msg);
    fs.appendFileSync(LOG_FILE, msg + "\n");
  }

  loadState() {
    try {
      if (fs.existsSync(STATE_FILE)) {
        return JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
      }
    } catch (_) {}
    return {
      lastRun: null,
      dailyCost: 0,
      dailyVideos: 0,
      dailyResetDate: new Date().toDateString(),
      totalVideosGenerated: 0,
      totalCost: 0,
      uploadHistory: []
    };
  }

  saveState() {
    try {
      fs.writeFileSync(STATE_FILE, JSON.stringify(this.state, null, 2), "utf8");
    } catch (_) {}
  }

  /**
   * Check daily limits and reset if new day
   */
  checkDailyLimits() {
    const today = new Date().toDateString();
    if (this.state.dailyResetDate !== today) {
      this.log(`📅 New day detected - resetting daily counters`);
      this.state.dailyCost = 0;
      this.state.dailyVideos = 0;
      this.state.dailyResetDate = today;
    }

    if (this.state.dailyVideos >= MAX_VIDEOS_PER_DAY) {
      throw new Error(`Daily video limit reached: ${MAX_VIDEOS_PER_DAY}`);
    }

    if (this.state.dailyCost >= MAX_DAILY_COST) {
      throw new Error(`Daily cost limit reached: $${MAX_DAILY_COST}`);
    }

    return true;
  }

  /**
   * Generate content using existing omnichannel system
   */
  async generateContent(platform = "youtube") {
    this.log(`📝 Generating content for ${platform}...`);

    try {
      const content = await generateOmnichannelPost(this.genAI, platform);

      // Extract video-specific prompt from content
      const videoPrompt = this.buildVideoPrompt(content, platform);

      return {
        content,
        videoPrompt,
        metadata: {
          title: content.headline,
          description: this.buildDescription(content, platform),
          tags: content.trendingHashtags || [],
          category: content.category,
          seriesDay: content.seriesDay
        }
      };
    } catch (error) {
      this.log(`❌ Content generation failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Build optimized video generation prompt from content
   */
  buildVideoPrompt(content, platform) {
    const spec = PLATFORM_SPECS[platform] || PLATFORM_SPECS.youtube_shorts;

    let prompt = content.insight || content.headline;

    // Add visual style guidance based on category
    const styleGuidance = this.getStyleGuidance(content.category);

    // Platform-specific additions
    let platformGuidance = "";
    if (spec.aspectRatio === "9:16") {
      platformGuidance = "Vertical 9:16 format, mobile-optimized, fast cuts, text overlays safe zone";
    } else if (spec.aspectRatio === "16:9") {
      platformGuidance = "Cinematic 16:9 widescreen, professional composition";
    } else {
      platformGuidance = "Square 1:1 format, centered composition";
    }

    return `${prompt}. ${styleGuidance}. ${platformGuidance}. Duration: ${spec.maxDuration} seconds max. High quality, engaging, viral-style.`;
  }

  getStyleGuidance(category) {
    const styles = {
      "PENSION": "Professional finance/office setting, documents, calculators, clean graphics, trustworthy aesthetic",
      "WITHDRAWAL": "Mobile app screens, UAN portal, happy employee receiving money, digital interface, reassuring tone",
      "INTEREST": "Growth charts, compound interest visualization, passbook, percentage counters, positive wealth building",
      "COMPLIANCE": "Office/HR setting, checklists, audit documents, compliance badges, authoritative but approachable",
      "GENERAL": "Modern corporate, clean infographics, animated text, professional color scheme"
    };
    return styles[category] || styles.GENERAL;
  }

  buildDescription(content, platform) {
    const base = content.content?.instagram || content.content?.linkedin || content.insight || "";
    const resourceUrl = content.resourceUrl || process.env.WEBSITE_URL || "https://corporatecompliance.in";

    const platformTags = {
      youtube: "#Shorts #EPFO #PF #Compliance #Finance #India",
      tiktok: "#EPFO #PF #Compliance #FinanceIndia #Salary #HR",
      instagram_reels: "#EPFO #PFCompliance #HRIndia #FinanceTips #Salary",
      linkedin: "#EPFO #LabourLaw #Compliance #HRLeadership #PayrollManagement",
      twitter: "#EPFO #PFCompliance #LabourLaw #HRTech #India"
    };

    return `${base}\n\n📌 Full guide: ${resourceUrl}\n\n${platformTags[platform] || platformTags.youtube}`;
  }

  /**
   * Generate video with quality gates
   */
  async generateVideo(videoPrompt, metadata, options = {}) {
    const {
      platform = "youtube_shorts",
      qualityPreset = DEFAULT_QUALITY,
      maxRetries = 2
    } = options;

    this.log(`🎬 Generating video for ${platform} (${qualityPreset})...`);

    let lastError;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const result = await this.videoGenerator.generateVideo(videoPrompt, {
          platform,
          qualityPreset,
          duration: null // Use platform default
        });

        // Quality gate: verify video file exists and is valid
        if (!fs.existsSync(result.videoPath)) {
          throw new Error("Generated video file not found");
        }

        const stats = fs.statSync(result.videoPath);
        if (stats.size < 10000) { // Less than 10KB is suspicious
          throw new Error(`Generated video too small: ${stats.size} bytes`);
        }

        this.log(`✅ Video generated: ${result.videoPath} (${(stats.size/1024/1024).toFixed(1)}MB, $${result.costUSD.toFixed(4)})`);

        // Update state
        this.state.dailyCost += result.costUSD;
        this.state.dailyVideos++;
        this.state.totalVideosGenerated++;
        this.state.totalCost += result.costUSD;
        this.runStats.videosGenerated++;
        this.runStats.totalCost += result.costUSD;

        return {
          videoPath: result.videoPath,
          cost: result.costUSD,
          metadata: result.metadata
        };

      } catch (error) {
        lastError = error;
        this.log(`⚠️ Generation attempt ${attempt}/${maxRetries} failed: ${error.message}`);

        if (attempt < maxRetries) {
          // Try with lower quality preset on retry
          const fallbackQuality = this.getFallbackQuality(qualityPreset);
          if (fallbackQuality !== qualityPreset) {
            this.log(`🔄 Retrying with ${fallbackQuality} quality...`);
            options.qualityPreset = fallbackQuality;
          }
          await this.sleep(5000);
        }
      }
    }

    throw new Error(`Video generation failed after ${maxRetries} attempts: ${lastError.message}`);
  }

  getFallbackQuality(current) {
    const fallbacks = {
      "ultra": "high",
      "high": "balanced",
      "balanced": "fast",
      "fast": "cost_optimized",
      "cost_optimized": "cost_optimized"
    };
    return fallbacks[current] || "balanced";
  }

  /**
   * Upload to multiple platforms
   */
  async uploadToPlatforms(videoPath, metadata, platforms = DEFAULT_PLATFORMS) {
    this.log(`📤 Uploading to platforms: ${platforms.join(", ")}`);

    const uploadMetadata = {
      title: metadata.title,
      description: metadata.description,
      tags: metadata.tags
    };

    try {
      const { results, errors } = await this.uploader.uploadToMultiple(
        platforms,
        videoPath,
        uploadMetadata,
        { concurrency: 2, continueOnError: true }
      );

      // Track results
      for (const r of results) {
        this.runStats.videosUploaded++;
        this.runStats.platformResults[r.platform] = this.runStats.platformResults[r.platform] || { success: 0, failed: 0 };
        this.runStats.platformResults[r.platform].success++;

        // Save to state upload history
        this.state.uploadHistory.push({
          timestamp: new Date().toISOString(),
          platform: r.platform,
          videoUrl: r.videoUrl,
          videoPath,
          title: metadata.title
        });
      }

      for (const e of errors) {
        this.runStats.platformResults[e.platform] = this.runStats.platformResults[e.platform] || { success: 0, failed: 0 };
        this.runStats.platformResults[e.platform].failed++;
        this.runStats.errors.push(`${e.platform}: ${e.error}`);
      }

      this.saveState();

      return { results, errors };

    } catch (error) {
      this.log(`❌ Multi-platform upload failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Run complete automation cycle
   */
  async runCycle(options = {}) {
    const {
      platforms = DEFAULT_PLATFORMS,
      qualityPreset = DEFAULT_QUALITY,
      targetPlatform = "youtube_shorts", // For video generation spec
      count = 1
    } = options;

    this.log("🚀 Starting Video Automation Cycle");
    this.log(`📊 Config: ${count} video(s), platforms: ${platforms.join(", ")}, quality: ${qualityPreset}`);

    this.checkDailyLimits();

    const cycleResults = [];

    for (let i = 0; i < count; i++) {
      if (i > 0) {
        this.checkDailyLimits();
        await this.sleep(10000); // Delay between videos
      }

      try {
        this.log(`\n📹 === Video ${i + 1}/${count} ===`);

        // Step 1: Generate content
        const primaryPlatform = platforms[0] || "youtube";
        const { content, videoPrompt, metadata } = await this.generateContent(primaryPlatform);

        // Step 2: Generate video
        const videoResult = await this.generateVideo(videoPrompt, metadata, {
          platform: targetPlatform,
          qualityPreset
        });

        // Step 3: Upload to platforms
        const uploadResult = await this.uploadToPlatforms(videoResult.videoPath, metadata, platforms);

        cycleResults.push({
          videoPath: videoResult.videoPath,
          cost: videoResult.cost,
          metadata,
          uploads: uploadResult
        });

        // Advance series day for next video
        advanceSeriesDay();

        this.log(`✅ Video ${i + 1} complete! Cost: $${videoResult.cost.toFixed(4)}`);

      } catch (error) {
        this.log(`❌ Video ${i + 1} failed: ${error.message}`);
        this.runStats.errors.push(`Video ${i + 1}: ${error.message}`);

        if (!options.continueOnError) {
          throw error;
        }
      }
    }

    // Generate summary
    const summary = this.generateSummary(cycleResults);
    this.log("\n" + "=".repeat(60));
    this.log("📊 CYCLE COMPLETE - SUMMARY");
    this.log("=".repeat(60));
    this.log(summary);

    return { results: cycleResults, summary, stats: this.runStats };
  }

  generateSummary(cycleResults) {
    const successful = cycleResults.filter(r => r.uploads?.results?.length > 0);
    const totalCost = cycleResults.reduce((sum, r) => sum + (r.cost || 0), 0);
    const totalUploads = cycleResults.reduce((sum, r) => sum + (r.uploads?.results?.length || 0), 0);
    const totalErrors = cycleResults.reduce((sum, r) => sum + (r.uploads?.errors?.length || 0), 0);

    let summary = `Videos Generated: ${successful.length}/${cycleResults.length}\n`;
    summary += `Total Uploads: ${totalUploads}\n`;
    summary += `Upload Errors: ${totalErrors}\n`;
    summary += `Total Cost: $${totalCost.toFixed(4)}\n`;
    summary += `Daily Cost Used: $${this.state.dailyCost.toFixed(4)}/${MAX_DAILY_COST}\n`;
    summary += `Daily Videos: ${this.state.dailyVideos}/${MAX_VIDEOS_PER_DAY}\n\n`;

    summary += "Platform Results:\n";
    for (const [platform, stats] of Object.entries(this.runStats.platformResults)) {
      summary += `  ${platform}: ✅ ${stats.success} ❌ ${stats.failed}\n`;
    }

    if (this.runStats.errors.length > 0) {
      summary += "\nErrors:\n";
      for (const err of this.runStats.errors) {
        summary += `  - ${err}\n`;
      }
    }

    return summary;
  }

  /**
   * Schedule automated runs
   */
  async scheduleRuns(schedule = {}) {
    // This would integrate with node-cron or Windows Task Scheduler
    // For now, return schedule configuration
    const defaultSchedule = {
      morning: "0 9 * * *",    // 9 AM daily
      evening: "0 19 * * *",   // 7 PM daily
      timezone: "Asia/Kolkata"
    };

    const finalSchedule = { ...defaultSchedule, ...schedule };

    this.log("📅 Schedule Configuration:");
    this.log(`  Morning: ${finalSchedule.morning} (${finalSchedule.timezone})`);
    this.log(`  Evening: ${finalSchedule.evening} (${finalSchedule.timezone})`);

    // Generate Windows Task Scheduler commands
    const taskCommands = this.generateTaskSchedulerCommands(finalSchedule);

    return { schedule: finalSchedule, taskCommands };
  }

  generateTaskSchedulerCommands(schedule) {
    const scriptPath = path.join(__dirname, "run_video_automation.bat");
    const nodePath = process.execPath;

    return `
# Windows Task Scheduler Commands (Run as Administrator):

# Morning run (9 AM)
schtasks /create /tn "VideoAuto_Morning" /tr "${nodePath} ${scriptPath} --cycle" /sc daily /st 09:00 /f

# Evening run (7 PM)
schtasks /create /tn "VideoAuto_Evening" /tr "${nodePath} ${scriptPath} --cycle" /sc daily /st 19:00 /f

# Or use the batch file directly:
# schtasks /create /tn "VideoAuto_Morning" /tr "${scriptPath}" /sc daily /st 09:00 /f
    `.trim();
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get current status
   */
  getStatus() {
    return {
      state: this.state,
      runStats: this.runStats,
      availableProviders: this.videoGenerator.getAvailableProviders(),
      qualityPresets: Object.keys(QUALITY_PRESETS),
      platforms: Object.keys(PLATFORM_CONFIGS)
    };
  }
}

/**
 * Batch processing for multiple content pieces
 */
async function processBatch(orchestrator, contentItems, options = {}) {
  const results = [];

  for (const item of contentItems) {
    try {
      const result = await orchestrator.runCycle({
        ...options,
        count: 1,
        customPrompt: item.prompt,
        customMetadata: item.metadata
      });
      results.push({ item, result, success: true });
    } catch (error) {
      results.push({ item, error: error.message, success: false });
    }

    // Delay between items
    await orchestrator.sleep(options.delayMs || 30000);
  }

  return results;
}

// CLI Entry Point
if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);

    const options = {
      headless: !args.includes("--visible"),
      verbose: !args.includes("--quiet"),
      count: parseInt(args.find(a => a.startsWith("--count="))?.split("=")[1] || "1"),
      platforms: (args.find(a => a.startsWith("--platforms="))?.split("=")[1] || "youtube,tiktok,instagram_reels").split(","),
      quality: args.find(a => a.startsWith("--quality="))?.split("=")[1] || DEFAULT_QUALITY,
      targetPlatform: args.find(a => a.startsWith("--target="))?.split("=")[1] || "youtube_shorts",
      continueOnError: args.includes("--continue-on-error"),
      schedule: args.includes("--schedule")
    };

    if (args.includes("--help") || args.includes("-h")) {
      console.log(`
🎬 AI Video Automation Orchestrator

Usage: node video_automation_orchestrator.js [options]

Options:
  --count=N              Number of videos to generate (default: 1)
  --platforms=...        Comma-separated platforms: youtube,tiktok,instagram_reels,linkedin,twitter
  --quality=...          Quality preset: ultra,high,balanced,fast,cost_optimized
  --target=...           Video generation target: youtube_shorts,tiktok,instagram_reels
  --visible              Show browser windows (non-headless)
  --quiet                Reduce logging
  --continue-on-error    Continue batch on individual failures
  --schedule             Show scheduling commands
  --status               Show current status
  --help                 Show this help

Examples:
  # Generate 1 video, upload to YouTube+TikTok+Reels
  node video_automation_orchestrator.js

  # Generate 3 videos with high quality
  node video_automation_orchestrator.js --count=3 --quality=high

  # Custom platforms
  node video_automation_orchestrator.js --platforms=youtube,linkedin --target=youtube_video

  # Show scheduling commands
  node video_automation_orchestrator.js --schedule

  # Check status
  node video_automation_orchestrator.js --status
`);
      process.exit(0);
    }

    if (args.includes("--status")) {
      const orchestrator = new VideoAutomationOrchestrator({ headless: true });
      const status = orchestrator.getStatus();
      console.log("\n📊 Orchestrator Status:");
      console.log(JSON.stringify(status, null, 2));
      process.exit(0);
    }

    if (args.includes("--schedule")) {
      const orchestrator = new VideoAutomationOrchestrator({ headless: true });
      const { taskCommands } = await orchestrator.scheduleRuns();
      console.log(taskCommands);
      process.exit(0);
    }

    const orchestrator = new VideoAutomationOrchestrator({
      headless: options.headless,
      verbose: options.verbose
    });

    const result = await orchestrator.runCycle({
      count: options.count,
      platforms: options.platforms,
      qualityPreset: options.quality,
      targetPlatform: options.targetPlatform,
      continueOnError: options.continueOnError
    });

    console.log("\n🎉 Automation Cycle Complete!");
    console.log(result.summary);

    if (result.stats.errors.length > 0) {
      process.exit(1);
    }
  })().catch(err => {
    console.error("💥 Fatal Error:", err.message);
    process.exit(1);
  });
}

module.exports = {
  VideoAutomationOrchestrator,
  processBatch
};