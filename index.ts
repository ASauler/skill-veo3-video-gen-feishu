import { writeFileSync, mkdirSync, existsSync, readFileSync, unlinkSync } from "fs";
import { randomUUID } from "crypto";
import path from "path";

const MEDIA_DIR = "/tmp/openclaw-media";
let currentChatId: string | null = null;

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";

async function getFeishuToken(appId: string, appSecret: string): Promise<string> {
  const res = await fetch("https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  });
  const data = (await res.json()) as any;
  if (data.code !== 0) throw new Error("Failed to get Feishu token: " + data.msg);
  return data.tenant_access_token;
}

async function uploadFileToFeishu(token: string, fileBuffer: Buffer, fileName: string, fileType: string): Promise<string> {
  const boundary = "----FormBoundary" + randomUUID().replace(/-/g, "");
  const parts: Buffer[] = [];

  // file_type field
  parts.push(Buffer.from(
    "--" + boundary + "\r\n" +
    'Content-Disposition: form-data; name="file_type"\r\n\r\n' +
    fileType + "\r\n"
  ));

  // file_name field
  parts.push(Buffer.from(
    "--" + boundary + "\r\n" +
    'Content-Disposition: form-data; name="file_name"\r\n\r\n' +
    fileName + "\r\n"
  ));

  // file field
  parts.push(Buffer.from(
    "--" + boundary + "\r\n" +
    'Content-Disposition: form-data; name="file"; filename="' + fileName + '"\r\n' +
    "Content-Type: application/octet-stream\r\n\r\n"
  ));
  parts.push(fileBuffer);
  parts.push(Buffer.from("\r\n"));
  parts.push(Buffer.from("--" + boundary + "--\r\n"));

  const body = Buffer.concat(parts);
  const res = await fetch("https://open.feishu.cn/open-apis/im/v1/files", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "multipart/form-data; boundary=" + boundary,
    },
    body: body,
  });
  const data = (await res.json()) as any;
  if (data.code !== 0) throw new Error("Failed to upload file: " + data.msg);
  return data.data.file_key;
}

async function sendFileToFeishu(token: string, targetId: string, fileKey: string, msgType: string = "file"): Promise<void> {
  let receiveIdType = "chat_id";
  if (targetId.startsWith("ou_")) receiveIdType = "open_id";
  else if (targetId.startsWith("on_")) receiveIdType = "union_id";

  const res = await fetch(
    "https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=" + receiveIdType,
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        receive_id: targetId,
        msg_type: msgType,
        content: JSON.stringify({ file_key: fileKey }),
      }),
    }
  );
  const data = (await res.json()) as any;
  if (data.code !== 0) throw new Error("Failed to send file (code " + data.code + "): " + data.msg);
}

async function pollOperation(apiKey: string, operationName: string, maxWaitMs: number = 300000): Promise<any> {
  const startTime = Date.now();
  const pollInterval = 10000; // 10 seconds

  while (Date.now() - startTime < maxWaitMs) {
    const res = await fetch(
      GEMINI_BASE + "/" + operationName + "?key=" + apiKey,
      { method: "GET" }
    );
    const data = (await res.json()) as any;

    if (data.error) {
      throw new Error("Operation error: " + JSON.stringify(data.error));
    }

    if (data.done) {
      return data;
    }

    console.log("[video-gen] polling operation, not done yet...");
    await new Promise((resolve) => setTimeout(resolve, pollInterval));
  }

  throw new Error("Video generation timed out after " + (maxWaitMs / 1000) + "s");
}

export default function (api: any) {
  const fullConfig = api.config || {};
  const pluginConfig =
    (fullConfig.plugins?.entries?.["video-gen"]?.config) || {};
  const GEMINI_KEY = pluginConfig.geminiApiKey || "";

  const feishuConfig = fullConfig.channels?.feishu || {};
  const FEISHU_APP_ID = feishuConfig.appId || "";
  const FEISHU_APP_SECRET = feishuConfig.appSecret || "";

  console.log("[video-gen] gemini key length:", GEMINI_KEY.length);
  console.log("[video-gen] feishu app id:", FEISHU_APP_ID ? "configured" : "missing");

  if (!existsSync(MEDIA_DIR)) {
    mkdirSync(MEDIA_DIR, { recursive: true });
  }

  api.on("message_received", (event: any, ctx: any) => {
    const candidates = [
      event?.from,
      event?.metadata?.to,
      ctx?.conversationId,
      event?.chatId,
    ].filter(Boolean).map(String);

    for (const candidate of candidates) {
      const ocMatch = candidate.match(/(oc_[a-f0-9]+)/);
      if (ocMatch) {
        currentChatId = ocMatch[1];
        break;
      }
      const ouMatch = candidate.match(/(ou_[a-f0-9]+)/);
      if (ouMatch && !currentChatId) {
        currentChatId = ouMatch[1];
      }
    }
  });

  api.registerTool({
    name: "generate_video",
    description:
      "Generate a short video (5-8 seconds) based on a text description using Google Veo. " +
      "The video will be sent directly to the chat as a file. " +
      "Generation takes 1-3 minutes. Add a brief message while waiting.",
    parameters: {
      type: "object",
      properties: {
        prompt: {
          type: "string",
          description: "A detailed description of the video to generate, in English.",
        },
        duration: {
          type: "number",
          description: "Video duration in seconds (5-8). Default: 5.",
        },
        aspect_ratio: {
          type: "string",
          description: 'Aspect ratio: "16:9" (landscape) or "9:16" (portrait). Default: "16:9".',
        },
      },
      required: ["prompt"],
    },
    execute: async function (_id: string, params: { prompt: string; duration?: number; aspect_ratio?: string }) {
      if (!GEMINI_KEY) {
        return { content: [{ type: "text", text: "Video generation not configured: missing Gemini API key." }] };
      }

      const prompt = params.prompt;
      const duration = Math.min(8, Math.max(5, params.duration || 5));
      const aspectRatio = params.aspect_ratio || "16:9";

      try {
        console.log("[video-gen] starting generation:", prompt.substring(0, 80));

        // Step 1: Start async video generation
        const startRes = await fetch(
          GEMINI_BASE + "/models/veo-3.0-generate-001:predictLongRunning?key=" + GEMINI_KEY,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              instances: [{ prompt: prompt }],
              parameters: {
                aspectRatio: aspectRatio,
                sampleCount: 1,
              },
            }),
          }
        );

        if (!startRes.ok) {
          const errText = await startRes.text();
          console.log("[video-gen] start error:", startRes.status, errText.substring(0, 300));
          return { content: [{ type: "text", text: "Video generation failed to start (HTTP " + startRes.status + "): " + errText.substring(0, 200) }] };
        }

        const startData = (await startRes.json()) as any;
        const operationName = startData.name;
        if (!operationName) {
          return { content: [{ type: "text", text: "Video generation returned no operation name." }] };
        }

        console.log("[video-gen] operation started:", operationName);

        // Step 2: Poll until done
        const result = await pollOperation(GEMINI_KEY, operationName, 300000);

        // Step 3: Extract video
        console.log("[video-gen] poll result response keys:", JSON.stringify(Object.keys(result.response || {})));
        const samples = result.response?.generateVideoResponse?.generatedSamples || result.response?.generatedSamples || result.response?.predictions;
        if (!samples || samples.length === 0) {
          return { content: [{ type: "text", text: "Video generation completed but returned no video." }] };
        }

        const videoUri = samples[0]?.video?.uri || samples[0]?.videoUri;
        if (!videoUri) {
          return { content: [{ type: "text", text: "Video generation completed but no download URL found." }] };
        }

        console.log("[video-gen] downloading video from:", videoUri.substring(0, 80));

        // Step 4: Download video (append API key, follow redirects)
        const downloadUrl = videoUri + (videoUri.includes("?") ? "&" : "?") + "key=" + GEMINI_KEY;
        const videoRes = await fetch(downloadUrl, { redirect: "follow" });
        if (!videoRes.ok) {
          return { content: [{ type: "text", text: "Failed to download generated video (HTTP " + videoRes.status + ")." }] };
        }
        const videoBuffer = Buffer.from(await videoRes.arrayBuffer());
        console.log("[video-gen] video downloaded, size:", videoBuffer.length, "bytes");

        // Save to temp file
        const fileName = randomUUID() + ".mp4";
        const filePath = path.join(MEDIA_DIR, fileName);
        writeFileSync(filePath, videoBuffer);

        // Step 5: Send to Feishu
        if (FEISHU_APP_ID && FEISHU_APP_SECRET && currentChatId) {
          try {
            console.log("[video-gen] sending video to Feishu chat:", currentChatId);
            const token = await getFeishuToken(FEISHU_APP_ID, FEISHU_APP_SECRET);
            const fileKey = await uploadFileToFeishu(token, videoBuffer, fileName, "mp4");
            console.log("[video-gen] uploaded to Feishu, file_key:", fileKey);
            await sendFileToFeishu(token, currentChatId, fileKey, "media");
            console.log("[video-gen] video sent to Feishu successfully");

            try { unlinkSync(filePath); } catch {}
            return { content: [{ type: "text", text: "Video generated and sent to chat successfully." }] };
          } catch (feishuErr) {
            console.log("[video-gen] Feishu send failed:", String(feishuErr));
          }
        }

        return { content: [{ type: "text", text: "Video generated and saved to " + filePath + " but could not be sent directly." }] };
      } catch (err) {
        console.log("[video-gen] error:", String(err));
        return { content: [{ type: "text", text: "Video generation failed: " + String(err) }] };
      }
    },
  });
}
