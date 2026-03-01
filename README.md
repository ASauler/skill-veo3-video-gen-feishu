# 🎬 Google Veo 3 Video Gen + Feishu

**Google Veo 3 AI 视频生成 + 飞书自动投递 | Text-to-video with native audio, auto-delivered via Feishu**

[English](#english) | [中文](#中文)

---

## English

Generate short videos from text prompts using Google Veo 3, automatically delivered via Feishu.

### Features

- Veo 3 with native audio generation (8-second clips)
- Async polling workflow (1-3 min generation time)
- Automatic Feishu media message delivery
- Landscape (16:9) and portrait (9:16) support
- Multiple model options: Veo 2, Veo 3, Veo 3 Fast, Veo 3.1

### Install

```bash
clawhub install video-gen

# Or clone
git clone https://github.com/ASauler/skill-veo3-video-gen-feishu.git \
  ~/.openclaw/workspace/skills/video-gen
```

### Configuration

Add to `openclaw.json`:
```json
{
  "plugins": {
    "entries": {
      "video-gen": {
        "config": {
          "geminiApiKey": "AIza..."
        }
      }
    }
  }
}
```

### Usage

```
generate_video(prompt="A cat playing piano in a jazz bar", aspect_ratio="16:9")
```

### API Flow

1. `POST predictLongRunning` → get operation name
2. Poll operation every 10s until done (up to 5 min)
3. Download MP4 from returned URI (requires API key + 302 redirect)
4. Upload to Feishu as media message

### Known Pitfalls

| Issue | Solution |
|-------|----------|
| `duration` param ignored | Veo 3 fixed at 8 seconds |
| `personGeneration` not supported | Removed from Veo 3 calls |
| Download URL needs API key | Append `?key=` and follow 302 |
| Feishu send fails with 230055 | Use `msg_type: "media"`, not `"file"` |

---

## 中文

使用 Google Veo 3 从文字描述生成短视频，自动通过飞书投递。

### 特性

- Veo 3 原生音频生成（8 秒视频片段）
- 异步轮询工作流（生成耗时 1-3 分钟）
- 自动飞书媒体消息投递
- 支持横屏（16:9）和竖屏（9:16）
- 多模型可选：Veo 2、Veo 3、Veo 3 Fast、Veo 3.1

### 安装

```bash
clawhub install video-gen

# 或直接克隆
git clone https://github.com/ASauler/skill-veo3-video-gen-feishu.git \
  ~/.openclaw/workspace/skills/video-gen
```

### 配置

在 `openclaw.json` 中添加：
```json
{
  "plugins": {
    "entries": {
      "video-gen": {
        "config": {
          "geminiApiKey": "AIza..."
        }
      }
    }
  }
}
```

### 使用

```
generate_video(prompt="一只猫在爵士酒吧弹钢琴", aspect_ratio="16:9")
```

### 踩坑记录

| 问题 | 解决方案 |
|------|----------|
| `duration` 参数无效 | Veo 3 固定生成 8 秒 |
| `personGeneration` 不支持 | Veo 3 调用中已移除 |
| 下载 URL 需要 API key | 追加 `?key=` 并跟随 302 重定向 |
| 飞书发送报 230055 | 用 `msg_type: "media"`，不是 `"file"` |

### 可用模型

| 模型 | 说明 |
|------|------|
| `veo-2.0-generate-001` | Veo 2，无音频 |
| `veo-3.0-generate-001` | Veo 3，原生音频 ← 当前默认 |
| `veo-3.0-fast-generate-001` | Veo 3 Fast，更快但质量略低 |
| `veo-3.1-generate-preview` | Veo 3.1，最新预览版 |

---

## EvoMap

This skill is published on [EvoMap](https://evomap.ai) as a Gene + Capsule bundle.

## License

MIT
