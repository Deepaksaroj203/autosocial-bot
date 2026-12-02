# 🎬 AI Video Automation System

> **Complete pipeline: AI Content → AI Video Generation → Multi-Platform Upload → Scheduling**
>
> Supports: **Runway Gen-3, Pika Labs, Luma Dream Machine, Kling, Hailuo (MiniMax)** + **YouTube Shorts, TikTok, Instagram Reels, LinkedIn, Twitter/X**

---

## 🌟 Overview

This system extends your existing Twitter/X automation bot with a **full AI video generation and distribution pipeline**:

```
┌─────────────┐     ┌──────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Content   │────▶│  AI Video Gen    │────▶│ Multi-Platform   │────▶│  Scheduled      │
│ Generation  │     │  (Multi-Provider)│     │  Upload          │     │  Automation     │
└─────────────┘     └──────────────────┘     └──────────────────┘     └─────────────────┘
```

### ✨ Key Features

| Feature | Description |
|---------|-------------|
| **Multi-Provider Video Gen** | Runway Gen-3, Pika, Luma, Kling, Hailuo with automatic fallback |
| **Quality Presets** | Ultra, High, Balanced, Fast, Cost-Optimized |
| **Platform Optimization** | Auto-adapts aspect ratio, duration, style per platform |
| **Multi-Platform Upload** | YouTube Shorts, TikTok, Instagram Reels, LinkedIn, Twitter |
| **Cost Tracking** | Per-video cost monitoring with daily budgets |
| **Error Handling** | Retries, fallback providers, interactive recovery |
| **Scheduling** | Windows Task Scheduler / cron integration |
| **Persistent Sessions** | Zero-login browser automation via Playwright |

---

## 🚀 Quick Start

### 1. Install Dependencies
```bash
cd twitter-auto-poster-bot-ai
npm install undici  # Required for AI video API calls
```

### 2. Configure API Keys
Copy `.env.video` to `.env` and add your API keys:

```bash
cp .env.video .env
# Edit .env with your keys
```

**Required:** `GEMINI_API_KEY` (for content generation)

**At least one video provider:**
- `RUNWAY_API_KEY` - Best cinematic quality
- `PIKA_API_KEY` - Creative, dynamic motion
- `LUMA_API_KEY` - Photorealistic, keyframe control
- `KLING_API_KEY` - High quality, camera control
- `HAILUO_API_KEY` - Fast, cost-effective

### 3. Test Video Generation
```bash
# Generate a test video
node ai_video_generator.js --prompt="Professional office setting with compliance documents, clean corporate aesthetic" --platform=youtube_shorts --quality=balanced

# Check available providers
node -e "const {AIVideoGenerator}=require('./ai_video_generator'); const g=new AIVideoGenerator(); console.log(g.getAvailableProviders())"
```

### 4. Test Upload (Interactive First Run)
```bash
# First run needs interactive login for each platform
node multi_platform_uploader.js --platform=youtube --video="./generated_videos/your_video.mp4" --title="Test Short" --description="Test upload" --interactive

# Run connect scripts for each platform first:
# connect_youtube.bat, connect_tiktok.bat, connect_instagram.bat, etc.
```

### 5. Run Full Automation
```bash
# Single video, default platforms (YouTube + TikTok + Reels)
node video_automation_orchestrator.js

# 3 videos, high quality
node video_automation_orchestrator.js --count=3 --quality=high

# Custom platforms
node video_automation_orchestrator.js --platforms=youtube,linkedin --target=youtube_video

# Show scheduling commands
node video_automation_orchestrator.js --schedule
```

### 6. Enable Scheduled Automation (Windows)
Right-click `setup_video_tasks.bat` and **Run as Administrator** (creates morning/evening tasks).

Or manually:
```batch
schtasks /create /tn "VideoAuto_Morning" /tr "C:\path\to\run_video_automation.bat" /sc daily /st 09:00 /f
schtasks /create /tn "VideoAuto_Evening" /tr "C:\path\to\run_video_automation.bat" /sc daily /st 19:00 /f
```

---

## 📁 File Structure

```
twitter-auto-poster-bot-ai/
├── ai_video_generator.js           # Core video generation (multi-provider)
├── multi_platform_uploader.js      # Unified uploader for all platforms
├── video_automation_orchestrator.js # Main pipeline orchestrator
├── run_video_automation.bat        # Windows launcher
├── setup_video_tasks.bat           # Task Scheduler installer
├── .env.video                      # Template for video API keys
├── generated_videos/               # Output directory (auto-created)
├── video_generation_log.json       # Generation history & costs
├── multi_platform_upload_history.json # Upload history
├── video_automation_state.json     # Daily limits & state
└── video_automation.log            # Runtime logs
```

---

## 🎯 Quality Presets

| Preset | Providers (Priority) | Min Quality | Max Cost/sec | Best For |
|--------|---------------------|-------------|--------------|----------|
| `ultra` | Runway → Luma → Kling | Ultra | $0.15 | Hero content, ads, hero shots |
| `high` | Runway → Pika → Kling → Luma | High | $0.10 | Regular high-quality content |
| `balanced` | Pika → Kling → Hailuo → Runway | High | $0.08 | **Daily content (recommended)** |
| `fast` | Hailuo → Pika → Kling | Medium | $0.06 | High-volume, quick turnaround |
| `cost_optimized` | Hailuo → Pika → Runway | Medium | $0.05 | Budget-conscious bulk generation |

---

## 📱 Platform Specifications

| Platform | Aspect Ratio | Max Duration | Max Caption | Best Quality |
|----------|--------------|--------------|-------------|--------------|
| YouTube Shorts | 9:16 | 60s | 5000 | 1080p/30fps |
| TikTok | 9:16 | 180s | 2200 | 1080p/30fps |
| Instagram Reels | 9:16 | 90s | 2200 | 1080p/30fps |
| Instagram Feed | 1:1 / 4:5 | 60s | 2200 | 1080p/30fps |
| LinkedIn | 16:9 / 1:1 | 600s | 3000 | 1080p/30fps |
| Twitter/X | 16:9 / 1:1 | 140s | 280 | 720p/30fps |

---

## ⚙️ Configuration

### Environment Variables (`.env`)

```env
# Video Generation
DEFAULT_VIDEO_QUALITY=balanced
DEFAULT_VIDEO_PLATFORMS=youtube,tiktok,instagram_reels
DEFAULT_TARGET_PLATFORM=youtube_shorts
MAX_VIDEOS_PER_DAY=5
MAX_DAILY_VIDEO_COST=10.00
WEBSITE_URL=https://yourwebsite.com

# Social Handles (for descriptions)
YOUTUBE_CHANNEL=@yourchannel
TIKTOK_HANDLE=yourhandle
INSTAGRAM_HANDLE=yourhandle
```

### Provider-Specific Options

```javascript
// In video_automation_orchestrator.js or custom script
const options = {
  platform: "youtube_shorts",      // Target platform spec
  qualityPreset: "high",           // Quality preset
  duration: 30,                    // Override duration (seconds)
  imagePath: "./assets/image.png", // Image-to-video (optional)
  seed: 12345,                     // Deterministic generation
  negativePrompt: "blurry, low quality", // For Pika/Kling
  cameraControl: { type: "pan", direction: "left" }, // Kling/Runway
  cfgScale: 0.5                    // Kling guidance scale
};
```

---

## 🔧 Advanced Usage

### Custom Content → Video Pipeline

```javascript
const { VideoAutomationOrchestrator } = require("./video_automation_orchestrator");

const orchestrator = new VideoAutomationOrchestrator({ headless: false });

// Generate from custom prompt
const result = await orchestrator.runCycle({
  count: 1,
  platforms: ["youtube", "tiktok"],
  qualityPreset: "high",
  targetPlatform: "youtube_shorts",
  customPrompt: "Your custom video prompt here",
  customMetadata: {
    title: "Custom Title",
    description: "Custom description with #hashtags",
    tags: ["#Custom", "#Tags"]
  }
});
```

### Batch Processing

```javascript
const { processBatch } = require("./video_automation_orchestrator");

const contentItems = [
  { prompt: "Video 1 prompt", metadata: { title: "Video 1" } },
  { prompt: "Video 2 prompt", metadata: { title: "Video 2" } },
  { prompt: "Video 3 prompt", metadata: { title: "Video 3" } }
];

const results = await processBatch(orchestrator, contentItems, {
  platforms: ["youtube", "instagram_reels"],
  qualityPreset: "balanced",
  delayMs: 30000 // 30s between videos
});
```

### Direct Video Generation (Without Orchestrator)

```javascript
const { AIVideoGenerator } = require("./ai_video_generator");

const generator = new AIVideoGenerator({ defaultQuality: "high" });

const result = await generator.generateVideo(
  "Cinematic product showcase of wireless headphones, modern studio lighting",
  { platform: "instagram_reels", qualityPreset: "high", duration: 30 }
);

console.log(result.videoPath, result.costUSD);
```

### Direct Multi-Platform Upload

```javascript
const { MultiPlatformUploader } = require("./multi_platform_uploader");

const uploader = new MultiPlatformUploader({ headless: false });

const { results, errors } = await uploader.uploadToMultiple(
  ["youtube", "tiktok", "instagram_reels", "linkedin"],
  "./generated_videos/video.mp4",
  {
    title: "My Video Title",
    description: "Description with #hashtags and links",
    tags: ["#tag1", "#tag2"]
  }
);
```

---

## 📊 Monitoring & Costs

### View Statistics
```bash
node video_automation_orchestrator.js --status
```

Output:
```json
{
  "state": {
    "dailyCost": 2.34,
    "dailyVideos": 3,
    "totalVideosGenerated": 47,
    "totalCost": 34.56
  },
  "runStats": { ... },
  "availableProviders": [
    { "id": "runway", "name": "Runway Gen-3 Alpha", ... },
    { "id": "pika", "name": "Pika Labs", ... }
  ]
}
```

### Cost Estimation

| Quality | 10s Video | 30s Video | 60s Video |
|---------|-----------|-----------|-----------|
| Ultra (Runway Gen-3) | $0.50 | $1.50 | $3.00 |
| High (Pika 2.0) | $0.24 | $0.72 | $1.44 |
| Balanced (Hailuo) | $0.18 | $0.54 | $1.08 |
| Cost Optimized | $0.12 | $0.36 | $0.72 |

*With fallback, actual cost may vary slightly*

---

## 🛠️ Troubleshooting

### "No providers available"
- Check `.env` has at least one video API key
- Verify key is valid at provider dashboard
- Run `node -e "require('./ai_video_generator').AIVideoGenerator.prototype.getAvailableProviders()"`

### "Generation timeout"
- Increase `MAX_POLL_TIME_MS` in `ai_video_generator.js`
- Check provider status page for outages
- Try lower quality preset

### "Upload failed - not logged in"
- Run platform connect script: `connect_youtube.bat`, `connect_tiktok.bat`, etc.
- Complete login in opened browser
- Session persists for future runs

### "Video too large / wrong format"
- Ensure video is MP4, H.264, under 2GB
- Check aspect ratio matches platform spec
- Use `ffmpeg` to convert if needed

### Rate Limits
- Built-in delays between uploads
- Adjust `concurrency` in `uploadToMultiple()`
- Add `delayMs` in batch processing

---

## 🔐 Security Notes

- API keys stored in `.env` (gitignored)
- Browser sessions in `.platform_user_data/` (gitignored)
- No passwords stored - uses OAuth/session cookies
- Cost tracking prevents runaway spending

---

## 📈 Extending the System

### Add New Video Provider
1. Add provider config to `PROVIDERS` in `ai_video_generator.js`
2. Implement `call<Provider>API()` and `poll<Provider>Task()`
3. Add API key to `.env.video` template

### Add New Upload Platform
1. Add platform config to `PLATFORM_CONFIGS` in `multi_platform_uploader.js`
2. Implement `uploadTo<Platform>()` method
3. Add connect script (`.bat` file)
4. Add user data dir to `.gitignore`

### Custom Content Sources
- Modify `generateContent()` in orchestrator
- Integrate RSS, APIs, databases, etc.
- Use existing `omnichannel_content.js` patterns

---

## 🤝 Integration with Existing Bot

This system **fully integrates** with your existing Twitter automation:

- Uses same `omnichannel_content.js` for content generation
- Shares `GEMINI_API_KEY` and niche profiles
- Reuses browser session infrastructure
- Compatible with existing scheduling (`daily_runner.js`)

### Run Both Systems
```bash
# Terminal 1: Text posts (existing)
node daily_runner.js

# Terminal 2: Video automation (new)
node video_automation_orchestrator.js --schedule
# Then install tasks with setup_video_tasks.bat
```

---

## 📄 License

MIT - Part of the twitter-auto-poster-bot-ai project

---

## 🙋 Support

- Check `video_automation.log` for detailed runtime logs
- Review `video_generation_log.json` for cost history
- Open issues on GitHub for bugs/feature requests