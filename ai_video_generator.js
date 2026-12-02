// ai_video_generator.js — Universal AI Video Generation Pipeline
// Supports: Runway Gen-3/Gen-2, Pika Labs, Luma Dream Machine, Kling, Hailuo (MiniMax), Sora (when available)
// Features: Provider fallback, quality tiers, async job polling, cost tracking, prompt optimization

require("dotenv").config();
const fs = require("fs");
const path = require("path");
const https = require("https");
const { fetch } = require("undici");

const VIDEO_DIR = path.join(__dirname, "generated_videos");
const METADATA_FILE = path.join(__dirname, "video_generation_log.json");
const MAX_RETRIES = 3;
const POLL_INTERVAL_MS = 10000; // 10 seconds
const MAX_POLL_TIME_MS = 300000; // 5 minutes

// Ensure video directory exists
if (!fs.existsSync(VIDEO_DIR)) {
  fs.mkdirSync(VIDEO_DIR, { recursive: true });
}

/**
 * Provider configurations with API endpoints, auth, and capabilities
 */
const PROVIDERS = {
  runway: {
    name: "Runway Gen-3 Alpha",
    apiBase: "https://api.runwayml.com/v1",
    authType: "bearer",
    envKey: "RUNWAY_API_KEY",
    models: {
      "gen3a_turbo": { id: "gen3a_turbo", maxDuration: 10, costPerSec: 0.05, quality: "ultra", aspectRatios: ["16:9", "9:16", "1:1", "4:3"] },
      "gen3a": { id: "gen3a", maxDuration: 10, costPerSec: 0.10, quality: "ultra", aspectRatios: ["16:9", "9:16", "1:1", "4:3"] },
      "gen2": { id: "gen2", maxDuration: 4, costPerSec: 0.05, quality: "high", aspectRatios: ["16:9", "9:16", "1:1"] }
    },
    defaultModel: "gen3a_turbo",
    supportsImageToVideo: true,
    supportsTextToVideo: true,
    supportsMotionBrush: true,
    supportsCameraControl: true
  },
  pika: {
    name: "Pika Labs",
    apiBase: "https://api.pika.art/v1",
    authType: "bearer",
    envKey: "PIKA_API_KEY",
    models: {
      "pika-2.0": { id: "pika-2.0", maxDuration: 5, costPerSec: 0.08, quality: "high", aspectRatios: ["16:9", "9:16", "1:1", "4:3", "21:9"] },
      "pika-1.5": { id: "pika-1.5", maxDuration: 4, costPerSec: 0.06, quality: "high", aspectRatios: ["16:9", "9:16", "1:1"] },
      "pika-1.0": { id: "pika-1.0", maxDuration: 3, costPerSec: 0.04, quality: "medium", aspectRatios: ["16:9", "9:16"] }
    },
    defaultModel: "pika-2.0",
    supportsImageToVideo: true,
    supportsTextToVideo: true,
    supportsMotionBrush: false,
    supportsCameraControl: false,
    supportsNegativePrompt: true
  },
  luma: {
    name: "Luma Dream Machine",
    apiBase: "https://api.lumalabs.ai/dream-machine/v1",
    authType: "bearer",
    envKey: "LUMA_API_KEY",
    models: {
      "ray-2": { id: "ray-2", maxDuration: 10, costPerSec: 0.12, quality: "ultra", aspectRatios: ["16:9", "9:16", "1:1", "4:3"] },
      "ray-1.6": { id: "ray-1.6", maxDuration: 5, costPerSec: 0.08, quality: "high", aspectRatios: ["16:9", "9:16", "1:1"] }
    },
    defaultModel: "ray-2",
    supportsImageToVideo: true,
    supportsTextToVideo: true,
    supportsKeyframes: true,
    supportsLoop: true
  },
  kling: {
    name: "Kling AI (Kuaishou)",
    apiBase: "https://api.klingai.com/v1",
    authType: "bearer",
    envKey: "KLING_API_KEY",
    models: {
      "kling-v1.6": { id: "kling-v1.6", maxDuration: 10, costPerSec: 0.10, quality: "ultra", aspectRatios: ["16:9", "9:16", "1:1", "4:3", "3:4"] },
      "kling-v1.5": { id: "kling-v1.5", maxDuration: 5, costPerSec: 0.07, quality: "high", aspectRatios: ["16:9", "9:16", "1:1"] },
      "kling-v1.0": { id: "kling-v1.0", maxDuration: 5, costPerSec: 0.05, quality: "high", aspectRatios: ["16:9", "9:16"] }
    },
    defaultModel: "kling-v1.6",
    supportsImageToVideo: true,
    supportsTextToVideo: true,
    supportsNegativePrompt: true,
    supportsCfgScale: true,
    supportsCameraControl: true
  },
  hailuo: {
    name: "Hailuo AI (MiniMax)",
    apiBase: "https://api.minimax.io/v1",
    authType: "bearer",
    envKey: "HAILUO_API_KEY",
    models: {
      "video-01": { id: "video-01", maxDuration: 6, costPerSec: 0.06, quality: "high", aspectRatios: ["16:9", "9:16", "1:1"] },
      "video-01-fast": { id: "video-01-fast", maxDuration: 6, costPerSec: 0.04, quality: "medium", aspectRatios: ["16:9", "9:16"] }
    },
    defaultModel: "video-01",
    supportsImageToVideo: true,
    supportsTextToVideo: true,
    supportsPromptOptimization: true
  }
};

/**
 * Quality presets for different use cases
 */
const QUALITY_PRESETS = {
  ultra: {
    priority: ["runway", "luma", "kling"],
    minQuality: "ultra",
    maxCostPerSec: 0.15,
    description: "Best quality for hero content, ads, hero shots"
  },
  high: {
    priority: ["runway", "pika", "kling", "luma"],
    minQuality: "high",
    maxCostPerSec: 0.10,
    description: "High quality for regular content, good balance"
  },
  balanced: {
    priority: ["pika", "kling", "hailuo", "runway"],
    minQuality: "high",
    maxCostPerSec: 0.08,
    description: "Balanced quality/cost for daily content"
  },
  fast: {
    priority: ["hailuo", "pika", "kling"],
    minQuality: "medium",
    maxCostPerSec: 0.06,
    description: "Fastest generation for high-volume content"
  },
  cost_optimized: {
    priority: ["hailuo", "pika", "runway"],
    minQuality: "medium",
    maxCostPerSec: 0.05,
    description: "Lowest cost per video"
  }
};

/**
 * Platform-specific video requirements
 */
const PLATFORM_SPECS = {
  youtube_shorts: { aspectRatio: "9:16", maxDuration: 60, minDuration: 1, fps: 30, codec: "h264", container: "mp4" },
  youtube_video: { aspectRatio: "16:9", maxDuration: 43200, minDuration: 1, fps: 30, codec: "h264", container: "mp4" },
  tiktok: { aspectRatio: "9:16", maxDuration: 180, minDuration: 3, fps: 30, codec: "h264", container: "mp4" },
  instagram_reels: { aspectRatio: "9:16", maxDuration: 90, minDuration: 1, fps: 30, codec: "h264", container: "mp4" },
  instagram_feed: { aspectRatio: "1:1", maxDuration: 60, minDuration: 1, fps: 30, codec: "h264", container: "mp4" },
  instagram_stories: { aspectRatio: "9:16", maxDuration: 60, minDuration: 1, fps: 30, codec: "h264", container: "mp4" },
  linkedin: { aspectRatio: "16:9", maxDuration: 600, minDuration: 3, fps: 30, codec: "h264", container: "mp4" },
  facebook_reels: { aspectRatio: "9:16", maxDuration: 90, minDuration: 1, fps: 30, codec: "h264", container: "mp4" },
  twitter: { aspectRatio: "16:9", maxDuration: 140, minDuration: 1, fps: 30, codec: "h264", container: "mp4" }
};

/**
 * Main AI Video Generator Class
 */
class AIVideoGenerator {
  constructor(options = {}) {
    this.defaultQuality = options.defaultQuality || "balanced";
    this.defaultPlatform = options.defaultPlatform || "youtube_shorts";
    this.enableFallback = options.enableFallback !== false;
    this.maxCostPerVideo = options.maxCostPerVideo || 5.00; // USD
    this.pollInterval = options.pollInterval || POLL_INTERVAL_MS;
    this.maxPollTime = options.maxPollTime || MAX_POLL_TIME_MS;
    this.verbose = options.verbose !== false;

    // Load API keys from environment
    this.apiKeys = {};
    for (const [providerId, provider] of Object.entries(PROVIDERS)) {
      this.apiKeys[providerId] = process.env[provider.envKey] || null;
    }

    // Track generation history
    this.history = this.loadHistory();
  }

  log(...args) {
    if (this.verbose) console.log(`[${new Date().toISOString()}] [AI Video]`, ...args);
  }

  loadHistory() {
    try {
      if (fs.existsSync(METADATA_FILE)) {
        return JSON.parse(fs.readFileSync(METADATA_FILE, "utf8"));
      }
    } catch (_) {}
    return [];
  }

  saveHistory() {
    try {
      fs.writeFileSync(METADATA_FILE, JSON.stringify(this.history.slice(-100), null, 2), "utf8");
    } catch (_) {}
  }

  /**
   * Get available providers with valid API keys
   */
  getAvailableProviders(minQuality = "medium") {
    const available = [];
    for (const [id, provider] of Object.entries(PROVIDERS)) {
      if (!this.apiKeys[id]) {
        this.log(`⚠️ ${provider.name}: No API key (${provider.envKey})`);
        continue;
      }

      // Check if provider has any model meeting minimum quality
      const hasQualityModel = Object.values(provider.models).some(m =>
        this.qualityMeets(m.quality, minQuality)
      );

      if (!hasQualityModel) {
        this.log(`⚠️ ${provider.name}: No models meeting quality "${minQuality}"`);
        continue;
      }

      available.push({ id, ...provider });
    }
    return available;
  }

  qualityMeets(modelQuality, requiredQuality) {
    const qualityOrder = { low: 0, medium: 1, high: 2, ultra: 3 };
    return (qualityOrder[modelQuality] || 0) >= (qualityOrder[requiredQuality] || 0);
  }

  /**
   * Select best provider based on quality preset
   */
  selectProvider(qualityPresetName, platform) {
    const preset = QUALITY_PRESETS[qualityPresetName] || QUALITY_PRESETS.balanced;
    const spec = PLATFORM_SPECS[platform];
    const available = this.getAvailableProviders(preset.minQuality);

    if (available.length === 0) {
      throw new Error(`No providers available for quality "${preset.minQuality}"`);
    }

    // Filter by platform aspect ratio support
    const compatible = available.filter(p =>
      p.models[p.defaultModel]?.aspectRatios?.includes(spec.aspectRatio)
    );

    const candidates = compatible.length > 0 ? compatible : available;

    // Score providers by priority order
    for (const priorityId of preset.priority) {
      const match = candidates.find(c => c.id === priorityId);
      if (match) {
        const model = match.models[match.defaultModel];
        const estimatedCost = model.costPerSec * spec.maxDuration;

        if (estimatedCost <= this.maxCostPerVideo) {
          this.log(`✅ Selected provider: ${match.name} (${match.defaultModel}) - Est. cost: $${estimatedCost.toFixed(2)}`);
          return { provider: match, model, preset, spec };
        }
      }
    }

    // Fallback to first compatible within budget
    for (const candidate of candidates) {
      const model = candidate.models[candidate.defaultModel];
      const estimatedCost = model.costPerSec * spec.maxDuration;
      if (estimatedCost <= this.maxCostPerVideo) {
        this.log(`✅ Fallback provider: ${candidate.name} (${candidate.defaultModel}) - Est. cost: $${estimatedCost.toFixed(2)}`);
        return { provider: candidate, model, preset, spec };
      }
    }

    throw new Error(`No provider within budget ($${this.maxCostPerVideo}) for ${spec.maxDuration}s video`);
  }

  /**
   * Optimize prompt for specific provider
   */
  optimizePrompt(prompt, provider, model, platform) {
    const spec = PLATFORM_SPECS[platform];
    const optimizations = [];

    // Platform-specific optimizations
    if (platform === "youtube_shorts" || platform === "tiktok" || platform === "instagram_reels") {
      optimizations.push("vertical 9:16 format, mobile-first composition");
      optimizations.push("fast pacing, hook in first 3 seconds");
    }

    // Provider-specific optimizations
    switch (provider.id) {
      case "runway":
        optimizations.push("cinematic lighting, professional camera movement");
        if (model.id === "gen3a_turbo") optimizations.push("high motion fidelity");
        break;
      case "pika":
        optimizations.push("creative transitions, dynamic motion");
        if (model.supportsNegativePrompt) optimizations.push("avoid: blurry, distorted, low quality, watermark, text artifacts");
        break;
      case "luma":
        optimizations.push("photorealistic, consistent character, smooth camera");
        if (model.supportsKeyframes) optimizations.push("keyframe-aware motion");
        break;
      case "kling":
        optimizations.push("high detail, physics-accurate motion");
        if (model.supportsCameraControl) optimizations.push("controlled camera: smooth pan, dolly, zoom");
        break;
      case "hailuo":
        optimizations.push("coherent narrative, clear subject focus");
        break;
    }

    const optimized = `${prompt}. ${optimizations.join(". ")}`;
    return optimized.slice(0, 2000); // Most providers have prompt length limits
  }

  /**
   * Generate video via provider API
   */
  async generateVideo(prompt, options = {}) {
    const {
      platform = this.defaultPlatform,
      qualityPreset = this.defaultQuality,
      duration = null, // Will use platform max if not specified
      imagePath = null, // For image-to-video
      seed = null,
      negativePrompt = null,
      cameraControl = null,
      motionBucket = null,
      cfgScale = null
    } = options;

    const selection = this.selectProvider(qualityPreset, platform);
    const { provider, model, spec } = selection;
    const videoDuration = duration || Math.min(spec.maxDuration, model.maxDuration);
    const optimizedPrompt = this.optimizePrompt(prompt, provider, model, platform);

    this.log(`🎬 Generating ${videoDuration}s video via ${provider.name} (${model.id})`);
    this.log(`📝 Prompt: ${optimizedPrompt.slice(0, 100)}...`);

    const startTime = Date.now();
    let result;

    try {
      result = await this.callProviderAPI(provider, model, {
        prompt: optimizedPrompt,
        duration: videoDuration,
        aspectRatio: spec.aspectRatio,
        imagePath,
        seed,
        negativePrompt,
        cameraControl,
        motionBucket,
        cfgScale
      });
    } catch (error) {
      this.log(`❌ Generation failed: ${error.message}`);

      // Try fallback providers if enabled
      if (this.enableFallback) {
        this.log(`🔄 Attempting fallback providers...`);
        return this.generateWithFallback(prompt, options, provider.id);
      }
      throw error;
    }

    const elapsed = Date.now() - startTime;
    const cost = model.costPerSec * videoDuration;

    // Save generation record
    const record = {
      id: `vid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      provider: provider.id,
      model: model.id,
      platform,
      qualityPreset,
      prompt: optimizedPrompt,
      originalPrompt: prompt,
      duration: videoDuration,
      aspectRatio: spec.aspectRatio,
      videoPath: result.videoPath,
      costUSD: cost,
      generationTimeMs: elapsed,
      status: "completed",
      metadata: result.metadata || {}
    };

    this.history.push(record);
    this.saveHistory();

    this.log(`✅ Video generated in ${(elapsed/1000).toFixed(1)}s - Cost: $${cost.toFixed(4)}`);
    this.log(`📁 Saved to: ${result.videoPath}`);

    return {
      videoPath: result.videoPath,
      metadata: record,
      costUSD: cost
    };
  }

  /**
   * Call specific provider API
   */
  async callProviderAPI(provider, model, params) {
    const apiKey = this.apiKeys[provider.id];
    if (!apiKey) throw new Error(`No API key for ${provider.name}`);

    switch (provider.id) {
      case "runway":
        return this.callRunwayAPI(provider, model, params, apiKey);
      case "pika":
        return this.callPikaAPI(provider, model, params, apiKey);
      case "luma":
        return this.callLumaAPI(provider, model, params, apiKey);
      case "kling":
        return this.callKlingAPI(provider, model, params, apiKey);
      case "hailuo":
        return this.callHailuoAPI(provider, model, params, apiKey);
      default:
        throw new Error(`Provider ${provider.id} not implemented`);
    }
  }

  /**
   * Runway API implementation
   */
  async callRunwayAPI(provider, model, params, apiKey) {
    const response = await this.httpRequest(`${provider.apiBase}/text-to-video`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: model.id,
        prompt: params.prompt,
        duration: params.duration,
        ratio: params.aspectRatio.replace(":", "_"), // e.g., "9_16"
        seed: params.seed
      })
    }, apiKey);

    const taskId = response.id;
    return await this.pollRunwayTask(taskId, apiKey);
  }

  async pollRunwayTask(taskId, apiKey) {
    const startTime = Date.now();
    while (Date.now() - startTime < this.maxPollTime) {
      const response = await this.httpRequest(`https://api.runwayml.com/v1/tasks/${taskId}`, {
        method: "GET",
        headers: { "Authorization": `Bearer ${apiKey}` }
      }, apiKey);

      if (response.status === "SUCCEEDED") {
        const videoUrl = response.output[0];
        const videoPath = await this.downloadVideo(videoUrl, `runway_${taskId}.mp4`);
        return { videoPath, metadata: { taskId, originalUrl: videoUrl } };
      }

      if (response.status === "FAILED") {
        throw new Error(`Runway generation failed: ${response.failureReason || "Unknown error"}`);
      }

      await this.sleep(this.pollInterval);
    }
    throw new Error("Runway polling timeout");
  }

  /**
   * Pika API implementation
   */
  async callPikaAPI(provider, model, params, apiKey) {
    const body = {
      model: model.id,
      prompt: params.prompt,
      duration: params.duration,
      aspect_ratio: params.aspectRatio,
      seed: params.seed
    };

    if (params.negativePrompt && model.supportsNegativePrompt) {
      body.negative_prompt = params.negativePrompt;
    }
    if (params.imagePath) {
      // Upload image first
      const imageUrl = await this.uploadImage(params.imagePath, apiKey, provider);
      body.image_url = imageUrl;
    }

    const response = await this.httpRequest(`${provider.apiBase}/generate`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    }, apiKey);

    const taskId = response.id || response.task_id;
    return await this.pollPikaTask(taskId, apiKey);
  }

  async pollPikaTask(taskId, apiKey) {
    const startTime = Date.now();
    while (Date.now() - startTime < this.maxPollTime) {
      const response = await this.httpRequest(`${PROVIDERS.pika.apiBase}/tasks/${taskId}`, {
        method: "GET",
        headers: { "Authorization": `Bearer ${apiKey}` }
      }, apiKey);

      if (response.status === "completed" || response.status === "success") {
        const videoUrl = response.video_url || response.output_url;
        const videoPath = await this.downloadVideo(videoUrl, `pika_${taskId}.mp4`);
        return { videoPath, metadata: { taskId, originalUrl: videoUrl } };
      }

      if (response.status === "failed") {
        throw new Error(`Pika generation failed: ${response.error || "Unknown error"}`);
      }

      await this.sleep(this.pollInterval);
    }
    throw new Error("Pika polling timeout");
  }

  /**
   * Luma Dream Machine API implementation
   */
  async callLumaAPI(provider, model, params, apiKey) {
    const body = {
      model: model.id,
      prompt: params.prompt,
      aspect_ratio: params.aspectRatio,
      duration: params.duration
    };

    if (params.imagePath) {
      const imageUrl = await this.uploadImage(params.imagePath, apiKey, provider);
      body.keyframes = { frame0: { type: "image", url: imageUrl } };
    }

    if (model.supportsLoop) body.loop = true;

    const response = await this.httpRequest(`${provider.apiBase}/generations`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    }, apiKey);

    const generationId = response.id;
    return await this.pollLumaTask(generationId, apiKey);
  }

  async pollLumaTask(generationId, apiKey) {
    const startTime = Date.now();
    while (Date.now() - startTime < this.maxPollTime) {
      const response = await this.httpRequest(`${PROVIDERS.luma.apiBase}/generations/${generationId}`, {
        method: "GET",
        headers: { "Authorization": `Bearer ${apiKey}` }
      }, apiKey);

      if (response.state === "completed") {
        const videoUrl = response.assets.video;
        const videoPath = await this.downloadVideo(videoUrl, `luma_${generationId}.mp4`);
        return { videoPath, metadata: { generationId, originalUrl: videoUrl } };
      }

      if (response.state === "failed") {
        throw new Error(`Luma generation failed: ${response.failure_reason || "Unknown error"}`);
      }

      await this.sleep(this.pollInterval);
    }
    throw new Error("Luma polling timeout");
  }

  /**
   * Kling API implementation
   */
  async callKlingAPI(provider, model, params, apiKey) {
    const body = {
      model_name: model.id,
      prompt: params.prompt,
      duration: params.duration,
      aspect_ratio: params.aspectRatio,
      cfg_scale: params.cfgScale || 0.5
    };

    if (params.negativePrompt) body.negative_prompt = params.negativePrompt;
    if (params.cameraControl) body.camera_control = params.cameraControl;
    if (params.imagePath) {
      const imageUrl = await this.uploadImage(params.imagePath, apiKey, provider);
      body.image_url = imageUrl;
    }

    const response = await this.httpRequest(`${provider.apiBase}/videos/text2video`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    }, apiKey);

    const taskId = response.task_id;
    return await this.pollKlingTask(taskId, apiKey);
  }

  async pollKlingTask(taskId, apiKey) {
    const startTime = Date.now();
    while (Date.now() - startTime < this.maxPollTime) {
      const response = await this.httpRequest(`${PROVIDERS.kling.apiBase}/videos/status/${taskId}`, {
        method: "GET",
        headers: { "Authorization": `Bearer ${apiKey}` }
      }, apiKey);

      if (response.task_status === "succeed") {
        const videoUrl = response.task_result.videos[0].url;
        const videoPath = await this.downloadVideo(videoUrl, `kling_${taskId}.mp4`);
        return { videoPath, metadata: { taskId, originalUrl: videoUrl } };
      }

      if (response.task_status === "failed") {
        throw new Error(`Kling generation failed: ${response.task_status_msg || "Unknown error"}`);
      }

      await this.sleep(this.pollInterval);
    }
    throw new Error("Kling polling timeout");
  }

  /**
   * Hailuo (MiniMax) API implementation
   */
  async callHailuoAPI(provider, model, params, apiKey) {
    const body = {
      model: model.id,
      prompt: params.prompt,
      aspect_ratio: params.aspectRatio
    };

    if (params.imagePath) {
      const imageUrl = await this.uploadImage(params.imagePath, apiKey, provider);
      body.image_url = imageUrl;
    }

    const response = await this.httpRequest(`${provider.apiBase}/video_generation`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    }, apiKey);

    const taskId = response.task_id;
    return await this.pollHailuoTask(taskId, apiKey);
  }

  async pollHailuoTask(taskId, apiKey) {
    const startTime = Date.now();
    while (Date.now() - startTime < this.maxPollTime) {
      const response = await this.httpRequest(`${PROVIDERS.hailuo.apiBase}/query/video_generation?task_id=${taskId}`, {
        method: "GET",
        headers: { "Authorization": `Bearer ${apiKey}` }
      }, apiKey);

      if (response.status === "Success") {
        const videoUrl = response.file_url;
        const videoPath = await this.downloadVideo(videoUrl, `hailuo_${taskId}.mp4`);
        return { videoPath, metadata: { taskId, originalUrl: videoUrl } };
      }

      if (response.status === "Failed") {
        throw new Error(`Hailuo generation failed: ${response.error || "Unknown error"}`);
      }

      await this.sleep(this.pollInterval);
    }
    throw new Error("Hailuo polling timeout");
  }

  /**
   * Generic HTTP request helper
   */
  async httpRequest(url, options, apiKey) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000); // 2 min timeout

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal
      });

      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorText}`);
      }

      return await response.json();
    } catch (error) {
      clearTimeout(timeout);
      if (error.name === "AbortError") throw new Error("Request timeout");
      throw error;
    }
  }

  /**
   * Upload image to provider (placeholder - implement per provider)
   */
  async uploadImage(imagePath, apiKey, provider) {
    // This would need provider-specific implementation
    // For now, return a placeholder - user would need to host image publicly
    this.log(`⚠️ Image upload not fully implemented for ${provider.name}. Use public image URL.`);
    return `file://${imagePath}`;
  }

  /**
   * Download video from URL
   */
  async downloadVideo(url, filename) {
    const filepath = path.join(VIDEO_DIR, filename);

    return new Promise((resolve, reject) => {
      const file = fs.createWriteStream(filepath);

      https.get(url, (response) => {
        if (response.statusCode !== 200) {
          reject(new Error(`Download failed: ${response.statusCode}`));
          return;
        }

        response.pipe(file);

        file.on("finish", () => {
          file.close();
          resolve(filepath);
        });
      }).on("error", (err) => {
        fs.unlink(filepath, () => {});
        reject(err);
      });
    });
  }

  /**
   * Fallback to next available provider
   */
  async generateWithFallback(prompt, options, failedProviderId) {
    const preset = QUALITY_PRESETS[options.qualityPreset || this.defaultQuality];
    const available = this.getAvailableProviders(preset.minQuality)
      .filter(p => p.id !== failedProviderId);

    for (const provider of available) {
      try {
        this.log(`🔄 Trying fallback: ${provider.name}`);
        // Temporarily override provider selection
        const originalSelect = this.selectProvider.bind(this);
        this.selectProvider = () => ({
          provider,
          model: provider.models[provider.defaultModel],
          preset,
          spec: PLATFORM_SPECS[options.platform || this.defaultPlatform]
        });

        const result = await this.generateVideo(prompt, options);

        this.selectProvider = originalSelect;
        return result;
      } catch (error) {
        this.log(`❌ Fallback ${provider.name} failed: ${error.message}`);
        continue;
      }
    }

    throw new Error("All providers failed");
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get generation statistics
   */
  getStats() {
    const total = this.history.length;
    if (total === 0) return { total: 0 };

    const completed = this.history.filter(h => h.status === "completed");
    const totalCost = completed.reduce((sum, h) => sum + (h.costUSD || 0), 0);
    const avgTime = completed.reduce((sum, h) => sum + (h.generationTimeMs || 0), 0) / completed.length;
    const byProvider = {};

    for (const h of completed) {
      byProvider[h.provider] = (byProvider[h.provider] || 0) + 1;
    }

    return {
      total,
      completed: completed.length,
      totalCostUSD: totalCost,
      avgGenerationTimeMs: avgTime,
      byProvider,
      lastGenerated: completed[completed.length - 1]?.timestamp
    };
  }
}

/**
 * Batch generation for multiple prompts
 */
async function generateBatch(generator, prompts, options = {}) {
  const results = [];
  const concurrency = options.concurrency || 1;

  for (let i = 0; i < prompts.length; i += concurrency) {
    const batch = prompts.slice(i, i + concurrency);
    const batchPromises = batch.map(p =>
      generator.generateVideo(p.prompt, { ...options, ...p.options })
        .catch(err => ({ error: err.message, prompt: p.prompt }))
    );

    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);

    // Small delay between batches to avoid rate limits
    if (i + concurrency < prompts.length) {
      await generator.sleep(2000);
    }
  }

  return results;
}

module.exports = {
  AIVideoGenerator,
  PROVIDERS,
  QUALITY_PRESETS,
  PLATFORM_SPECS,
  generateBatch
};

// CLI entry point
if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    const prompt = args.find(a => a.startsWith("--prompt="))?.split("=")[1];
    const platform = args.find(a => a.startsWith("--platform="))?.split("=")[1] || "youtube_shorts";
    const quality = args.find(a => a.startsWith("--quality="))?.split("=")[1] || "balanced";
    const duration = parseInt(args.find(a => a.startsWith("--duration="))?.split("=")[1] || "0");

    if (!prompt) {
      console.log(`
Usage: node ai_video_generator.js --prompt="Your video prompt" [options]

Options:
  --prompt="..."       Video generation prompt (required)
  --platform=...       Target platform: youtube_shorts, tiktok, instagram_reels, etc.
  --quality=...        Quality preset: ultra, high, balanced, fast, cost_optimized
  --duration=...       Video duration in seconds (default: platform max)

Examples:
  node ai_video_generator.js --prompt="A futuristic cityscape at sunset, cinematic lighting" --platform=youtube_shorts --quality=high
  node ai_video_generator.js --prompt="Product demo of wireless headphones" --platform=instagram_reels --quality=balanced --duration=30
`);
      process.exit(1);
    }

    const generator = new AIVideoGenerator({ defaultQuality: quality, defaultPlatform: platform });
    const result = await generator.generateVideo(prompt, { platform, qualityPreset: quality, duration: duration || null });

    console.log("\n✅ Generation Complete!");
    console.log(`Video: ${result.videoPath}`);
    console.log(`Cost: $${result.costUSD.toFixed(4)}`);
    console.log(`Metadata:`, JSON.stringify(result.metadata, null, 2));
  })().catch(err => {
    console.error("❌ Error:", err.message);
    process.exit(1);
  });
}