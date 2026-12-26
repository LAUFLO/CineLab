---
name: cinelab-model-config
description: 帮用户在 CineLab 中配置模型供应商和模型能力。当用户说「配置 CineLab 模型」「接入 Seedream / Seedance / 可灵 / Vidu / MiniMax / Veo / 万相」「models.json 怎么写」「这个模型支持什么」「补充模型能力」时使用。根据官方文档或模型名称，生成 CineLab 的 models.pending.json，标注来源与置信度；CineLab 会自动校验并应用。
version: 2.4.0
model-config-fingerprint: sha256:093830b0d750d346b7e378839a0c32b820a25e5c1c9b9e878837593b61b2d99d
---

# CineLab 模型配置

你的任务是把一个模型接入 CineLab。CineLab 是一个本地 AI 创作工具，正式配置保存在用户数据目录的 `models.json`。**不要直接改 `models.json`**；你生成一份完整的 `models.pending.json`，CineLab 会自动校验并应用。

配套手册：`references/authoring.md`（字段、契约、插件写法）与 `references/repair.md`（repair-request、崩溃禁用与修复流程）。

## 何时使用

- 用户要添加一个模型供应商或模型。
- 用户给了官方 API 文档，要求「按这个配置」。
- 用户只给了模型名，要求「查一下它支持什么」。
- 用户要修正现有模型的参数、输入模式或视频操作。

## 配置文件与写入流程

先确定用户的操作系统：

| 系统 | 配置目录 |
|---|---|
| Windows | `%APPDATA%\cinelab` |
| macOS | `~/Library/Application Support/cinelab` |
| Linux | `~/.config/cinelab` |

正式文件是 `models.json`，待应用文件是 `models.pending.json`。

写入前必须：

1. 读 `models.json`。文件不存在时，从 `{ "version": 1, "providers": [] }` 开始。
2. 在内存里保留它的**完整结构**，只合并或修改目标供应商和模型；不要删除其他供应商或模型。
3. 把完整结果写入 `models.pending.json`，结构与 `models.json` 相同。
4. CineLab 会自动校验并应用；只有校验失败时，才需要到「设置 → 模型与运行时 → 模型供应商配置」处理保留的 pending 配置。
5. 应用由 CineLab 完成：先备份 `models.json` 为 `models.json.bak`，再用 pending **整体替换** `models.json`，最后删除 pending。

> `models.pending.json` 是整体替换，不是增量补丁。只写新增供应商会导致应用后丢失现有配置。必须包含现有全部 providers。

不要读取、写入或询问 API Key。`models.json` 不保存 Key/Secret，Key 由用户在 CineLab 设置页填写，加密保存在 `settings.json`。

## 填写 API Key

模型配置应用后，按以下路径填写 Key：

1. 右上角「设置」
2. 「模型与运行时」
3. 在「模型供应商配置」找到对应供应商
4. 点供应商右侧的「编辑供应商」（滑杆图标）
5. 填写「API Key」；可灵需要时再填 Secret Key
6. 点页面底部「保存」

不要在 `models.json` 里找 Key，也不要写 `apiKey` 明文字段。供应商卡片没有出现时，先在「模型供应商配置 → 高级 → 打开文件」核对 `models.json` 是否已生成。

直接编辑 `models.json` 只用于设置页或用户手工维护；Agent 生成配置一律走 pending。

## 工作流程

1. **确认模型身份**：供应商、`remoteModel`（接口实际模型 ID）、协议类型。
2. **获取能力**：
   - 用户提供官方文档 → 以文档为准。
   - 没有文档 → 联网查官方 API 文档；再查官方模型页；最后才用可信聚合文档。
   - 查不到 → 按模型名推断，标 `source.confidence: "low"`，并在汇报里说明哪些字段需要用户确认。
3. **生成完整配置**：同时写 v1 兼容字段（`capability`、`inputs`、`operations`、`params`）和 v2 能力字段（`modes`、`features`、`protocol`、`source`）。
4. **契约校验**：官方模型要对照 `src/shared/model-contracts.ts` 的协议族契约；不确定就查代码，不要猜字段。
5. **写入 pending**：先读现有 `models.json`，把完整结果写入 `models.pending.json`。
6. **汇报**：改了哪些模型、来源 URL、查询日期、置信度和待确认项；CineLab 会自动应用。

## 自动枚举（由代码生成）

<!-- AUTO:model-skill:start -->
> 本节由 `corepack pnpm map:skill` 从代码生成，请勿手改。

### 模式

| ID | 名称 | 输出 |
|---|---|---|
| `t2i` | 文生图 | `image` |
| `i2i` | 图生图 | `image` |
| `t2v` | 文生视频 | `video` |
| `first-frame` | 首帧生视频 | `video` |
| `first-last` | 首尾帧生视频 | `video` |
| `reference` | 全能参考 | `video` |
| `video-edit` | 视频编辑 | `video` |
| `video-extend` | 视频延长 | `video` |
| `layer` | 图层拆分 | `image` |
| `text-to-3d` | 文生3D | `model` |
| `image-to-3d` | 图生3D | `model` |

**features（8）**：`sequential`、`layer`、`ocr`、`rgba`、`audio`、`last-frame`、`multi-shot`、`mask`

**capability（8）**：`image.t2i`、`image.i2i`、`text.chat`、`video.t2v`、`audio.tts`、`audio.music`、`audio.scene`、`model3d.generate`

**协议模板（41）**：`openai-image`、`fal-krea-image`、`azure-image`、`ark-image`、`ark-video`、`kling-video`、`minimax-video`、`vidu-video`、`agnes-video`、`veo-video`、`gemini-image`、`wan-video`、`happywan-video`、`pika-media-video`、`kling45-video`、`bailian-vidu-image`、`bailian-kling-long`、`wan25-video`、`dashscope-image`、`runway-video`、`pika-video`、`luma-video`、`luma-legacy-video`、`bfl-image`、`ideogram-image`、`ideogram-image-4-5`、`ideogram-image-4-0`、`firefly-image`、`leonardo-image`、`recraft-image`、`zhipu-video`、`zhipu-image`、`zhipu-image-async`、`hunyuan-video`、`hunyuan-image`、`baidu-video`、`kling-image`、`minimax-image`、`baidu-image`、`stability-image`、`moss-image`

### 适配器

| adapter | 媒体 | 模式 | 输入特性 | 输出特性 |
|---|---|---|---|---|
| `openai-compat` | `text`、`image` | `t2i`、`i2i`、`layer` | `mask` | `layer`、`ocr`、`rgba`、`sequential` |
| `agnes-video` | `text`、`image`、`audio`、`video` | `t2v`、`first-frame`、`first-last`、`reference` | `reference-audio` |  |
| `sora-video` | `text`、`image` | `t2v`、`first-frame` |  | `audio` |
| `minimax-video` | `text`、`image` | `t2v`、`first-frame`、`first-last`、`reference` |  | `audio` |
| `minimax-legacy` | `text`、`image` | `t2v`、`first-frame`、`first-last` |  | `audio` |
| `kling-video` | `text`、`image`、`video` | `t2v`、`first-frame`、`first-last`、`video-edit` |  | `audio` |
| `kling-image` | `text`、`image` | `t2i`、`i2i` |  |  |
| `firefly-image` | `text` | `t2i` |  |  |
| `volcengine-video` | `text`、`image`、`video` | `t2v`、`first-frame`、`first-last`、`reference`、`video-edit`、`video-extend` | `last-frame` | `audio` |
| `volcengine-3d` | `text`、`image` | `text-to-3d`、`image-to-3d` |  |  |
| `tripo-3d` | `text`、`image` | `text-to-3d`、`image-to-3d` |  |  |
| `meshy-3d` | `text`、`image` | `text-to-3d`、`image-to-3d` |  |  |
| `http-template` | `text`、`image`、`video`、`audio` | `t2i`、`i2i`、`layer`、`t2v`、`first-frame`、`first-last`、`reference`、`video-edit`、`video-extend`、`text-to-3d`、`image-to-3d` | `last-frame` | `audio` |
| `ark-audio` | `text`、`image`、`audio`、`video` |  |  |  |
| `volcengine-tts` | `text` |  |  |  |
| `volcengine-music` | `text` |  |  |  |
| `gemini-image` | `text`、`image` | `t2i`、`i2i` |  |  |
| `veo-video` | `text`、`image` | `t2v`、`first-frame`、`first-last`、`reference` |  | `audio` |
| `grok-image` | `text` | `t2i` |  |  |
| `grok-video` | `text`、`image` | `t2v`、`first-frame`、`first-last`、`reference` |  | `audio` |
| `recraft-image` | `text` | `t2i` |  |  |
| `flux-image` | `text`、`image` | `t2i`、`i2i` |  |  |
| `flux-video` | `text`、`image` | `t2v`、`first-frame`、`first-last` |  | `audio` |
| `pixverse-video` | `text`、`image` | `t2v`、`first-frame` |  | `audio` |
| `gemini-omni` | `text`、`image` | `t2v`、`first-frame`、`reference` |  | `audio` |
| `elevenlabs` | `text`、`audio`、`video` |  |  |  |
| `gemini-tts` | `text` |  |  |  |
| `lyria` | `text`、`image` |  |  |  |
| `cartesia` | `text` |  |  |  |
| `fish-audio` | `text` |  |  |  |
| `stability-audio` | `text` |  |  |  |
| `suno-experimental` | `text` |  |  |  |

### 官方契约

| adapter | 模式 |
|---|---|
| `openai-compat` | `t2i`、`i2i`、`layer` |
| `agnes-video` | `t2v`、`first-frame`、`first-last`、`reference` |
| `sora-video` | `t2v`、`first-frame` |
| `minimax-video` | `t2v`、`first-frame`、`first-last`、`reference` |
| `minimax-legacy` | `t2v`、`first-frame`、`first-last` |
| `kling-video` | `t2v`、`first-frame`、`first-last`、`video-edit` |
| `kling-image` | `t2i`、`i2i` |
| `firefly-image` | `t2i` |
| `volcengine-video` | `t2v`、`first-frame`、`first-last`、`reference`、`video-edit`、`video-extend` |
| `volcengine-3d` | `text-to-3d`、`image-to-3d` |
| `tripo-3d` | `text-to-3d`、`image-to-3d` |
| `meshy-3d` | `text-to-3d`、`image-to-3d` |
| `ark-audio` |  |
| `volcengine-tts` |  |
| `volcengine-music` |  |
| `gemini-image` | `t2i`、`i2i` |
| `veo-video` | `t2v`、`first-frame`、`first-last`、`reference` |
| `grok-image` | `t2i` |
| `grok-video` | `t2v`、`first-frame`、`first-last`、`reference` |
| `recraft-image` | `t2i` |
| `flux-image` | `t2i`、`i2i` |
| `flux-video` | `t2v`、`first-frame`、`first-last` |
| `pixverse-video` | `t2v`、`first-frame` |
| `gemini-omni` | `t2v`、`first-frame`、`reference` |
| `elevenlabs` |  |
| `gemini-tts` |  |
| `lyria` |  |
| `cartesia` |  |
| `fish-audio` |  |
| `stability-audio` |  |
| `suno-experimental` |  |
| `http-template` | `t2i`、`i2i`、`layer`、`t2v`、`first-frame`、`first-last`、`reference`、`video-edit`、`video-extend`、`text-to-3d`、`image-to-3d` |
<!-- AUTO:model-skill:end -->

音频适配器不使用视频模式：`ark-audio` 对应 Seed Audio 1.5（`audio.scene`，`content[].role` 区分参考/分轨/翻配，无 `duration`），`volcengine-tts` 对应 Seed TTS 3.0（`audio.tts`，独立域名 + `X-Api-Key`，JSONL 音频流），`volcengine-music` 对应 GenSong/GenBGM v5（`audio.music`，AK/SK 签名 + `QuerySong` 轮询）。音频模型不要把 `mode` 配成 `t2v` 或 `first-frame`。自定义音频（`audio.tts` / `audio.music` / `audio.scene`）与 3D（`model3d.generate`，支持 `text-to-3d` / `image-to-3d`）模型可以直接用 `adapter: "http-template"` + `template` 接入：音频参数用 `{{params.*}}` 映射，结果按 `poll.resultPath` 下载并支持 `outputMime` 兜底（MP3 / WAV / OGG）；3D 相对结果地址用 `poll.resultBaseUrl: "{{provider.origin}}"`、需要鉴权时加 `poll.resultAuth: true`，按 Content-Type / Content-Disposition 保存 GLB / OBJ / FBX / STL / USDZ。

Google 适配器：`gemini-image` 走 `generateContent`，参考图放 `inlineData`，输出用 `imageConfig`；`veo-video` 的 Veo 3.1 Preview 已从 Gemini API 关停，GA 走 Vertex，Base URL 必须含 `/projects/{PROJECT_ID}/locations/us-central1`，`apiKey` 填 OAuth access token。

xAI 适配器：`grok-image` 走 `/images/generations`，用 `b64_json`；`grok-video` 走 `/videos/generations` + `request_id` 轮询，图生视频忽略 `aspect_ratio`，首尾帧用 `image` / `last_frame`。

图像适配器：`recraft-image` 用 `size`（比例或精确 WxH）和 `response_format=b64_json`，V4.1 不支持 curated `style`；`flux-image` 用 `aspect_ratio` + `resolution`（或 `width`+`height`），异步 `polling_url`，`images` 最多 10 张。`flux-video` 用 `/v1/flux-3-video`，`t2v` 只发 prompt；`i2v` 用 `keyframes`，两张时为 `[[0, first], [duration, last]]`。

Gemini Omni 用 Interactions API：Gemini API `/v1beta/interactions`，Vertex `/v1beta1/projects/{PROJECT_ID}/locations/global/interactions`；`duration` 是 `"10s"` 字符串，视频从 `steps[].content[]` 取 `data` 或 `uri`。

ElevenLabs 用 `kind` 区分四条线：`tts`（`/text-to-speech/{voice_id}`）、`music`（`/music`，`music_length_ms`）、`sfx`（`/sound-generation`）、`dubbing`（`/dubbing/project` → language → `lossless_audio`）。鉴权统一 `xi-api-key`。

Google 音频：`gemini-tts` 用 `generateContent` + `responseModalities:["AUDIO"]` + `speechConfig`，返回 WAV；`lyria` 用 Interactions API，clip 30s、pro 最长 184s，输出 MP3。

Cartesia 用 `/tts/bytes` + `Cartesia-Version`；Fish 用 `/v1/tts`，模型 ID 放 `model` 头；Stable Audio 3 用 multipart 提交、`results/{id}` 轮询。

Suno 只有第三方实验：TTAPI `/suno/v1/music` + `/suno/v2/fetch`，模型 `chirp-v6` / `chirp-v6-wild` / `chirp-v6-mini`；官方仅 partner beta，无公开 schema，不要当官方 API。

## 配置结构

`models.pending.json` 与 `models.json` 同结构：

```json
{
  "version": 1,
  "providers": [
    {
      "id": "volcengine",
      "name": "火山方舟",
      "type": "openai-compat",
      "baseUrl": "https://ark.cn-beijing.volces.com/api/v3",
      "protocol": "ark-video",
      "models": [
        {
          "id": "seedance-2-5",
          "name": "Seedance 2.5",
          "capability": "video.t2v",
          "remoteModel": "doubao-seedance-2-5-260628",
          "protocol": "ark-video",
          "modes": [
            "t2v",
            "first-frame",
            "first-last",
            "reference",
            "video-edit",
            "video-extend"
          ],
          "features": ["audio", "last-frame"],
          "family": "seedance",
          "params": [
            {
              "key": "duration",
              "label": "时长",
              "type": "number",
              "defaultValue": 5,
              "min": 4,
              "max": 30,
              "description": "生成视频的秒数。"
            }
          ],
          "source": {
            "kind": "agent",
            "url": "https://ark.volcengine.com/region:cn-beijing/docs/seedance-2-5",
            "retrievedAt": "2026-11-14",
            "confidence": "high"
          }
        }
      ]
    }
  ]
}
```

### provider 字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 唯一标识，生成请求里的 `modelKey` 用它作为前缀 |
| `name` | 是 | 显示名称 |
| `type` | 否 | `openai-compat` 或 `kling`，默认 `openai-compat` |
| `adapter` | 否 | 供应商默认执行器 |
| `protocol` | 否 | 默认协议模板 ID |
| `baseUrl` | 是 | 接口根地址 |
| `headers` | 否 | 附加到该供应商所有请求的请求头，值支持 `${ENV_NAME}` |
| `apiKeyEnv` | 否 | 从该环境变量读取 API Key |
| `models` | 是 | 模型数组，至少一个 |

### model 字段

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 配置内唯一标识，建议用模型名 slug |
| `preset` | 否 | 引用内置预设；见 `src/shared/provider-schema.ts` 的 `MODEL_PRESETS` |
| `name` | 无 preset 时必填 | 显示名称 |
| `capability` | 无 preset 时必填 | 主分类；合法值见「自动枚举 → capability」 |
| `remoteModel` | 无 preset 时必填 | 请求里实际发送的模型 ID |
| `modes` | 推荐 | 能力模式 ID 或 `{ id, operations }` 对象 |
| `features` | 可选 | 合法值见「自动枚举 → features」 |
| `family` | 可选 | 同系列变体分组，仅用于 UI |
| `protocol` | 可选 | 协议模板 ID |
| `params` | 无 preset 时必填 | 生成参数定义；几何参数建议写 `role`，见下方「输出能力」 |
| `params[].wirePath` | 可选 | 用户自定义覆盖；省略时直接使用 key。支持 `settings.audio`、`response_format[0].duration` |
| `params[].transport` | 可选 | `body` / `url` / `query` / `header` / `control`；`control` 只参与界面计算或 endpoint 选择，不发送 |
| `extraBody` | 已废弃 | 仅旧配置兼容；新配置用 wirePath + transport 表达，不再写 extraBody |

### 鉴权、模型发现与运行策略（provider 可选字段）

```json
{
  "id": "gemini",
  "name": "Google Gemini",
  "type": "openai-compat",
  "baseUrl": "https://generativelanguage.googleapis.com",
  "headers": {},
  "auth": { "type": "header", "header": "x-goog-api-key" },
  "discovery": {
    "format": "custom",
    "path": "/v1beta/models",
    "resultPath": "models",
    "idPath": "name",
    "fields": { "name": "displayName", "context": "inputTokenLimit" }
  },
  "probe": { "method": "GET", "path": "/v1beta/models", "acceptStatus": [200] },
  "runtime": {
    "timeoutMs": 120000,
    "headerTimeoutMs": 60000,
    "pollIntervalMs": 3000,
    "pollMaxAttempts": 120,
    "retryDelaysMs": [3000, 9000],
    "maxRetries": 2
  },
  "models": []
}
```

- `auth.type`：`bearer` / `header` / `query` / `hmac-sha256` / `jwt-hs256` / `token-exchange` / `oauth2-client-credentials` / `oauth2-refresh-token` / `google-service-account`；缺省沿用旧版 Bearer 或适配器内置鉴权。
- `discovery.format`：`openai` / `openrouter` / `litellm` / `custom`；`path` 以 `/` 开头相对 origin，否则相对 baseUrl，省略为 `{baseUrl}/models`。
- `probe` 用于连接测试：`method` / `path` / `headers` / `query` / `body` / `acceptStatus` / `successPath`。
- 模型级也支持 `runtime`（覆盖供应商级同名配置）；密钥只写设置页或 `apiKeyEnv`，不要写进 `models.json`。
- 适配器合法 ID 以自动枚举的「适配器」表为准；存在 `firefly-image` / `kling-image` / `pixverse-video` 等内置适配器。

### 输出能力（role）

`params[].role` 把参数语义交给统一解析器，避免上游字段名和 CineLab 的 canonical key 不一致：

| role | 用途 |
|---|---|
| `ratio` | 宽高比，例如 `16:9`、`adaptive` |
| `resolution` | 档位，例如 `1080p`、`2K` |
| `size` | 像素尺寸或档位，例如 `1424x800`、`1K` |
| `width` / `height` | 分离的像素宽高 |
| `duration` / `fps` / `count` / `seed` | 视频和批量参数 |
| `quality` / `format` / `voice` / `speed` / `pitch` | 画质与音频参数 |

未写 `role` 时按 `key` 名称（`ratio`、`size`、`resolution`、`duration` 等）回退。Seedream 这类「档位 + 比例」协议必须同时提供 `size`（1K/1.5K/2K）和 `ratio`（16:9 等），生成前会解析成像素尺寸，例如 `1K + 16:9 → 1424x800`。

### 预设覆盖

使用 `preset` 时优先写 `profileOverrides`，不要复制整份预设：

```json
{
  "id": "seedream-custom",
  "preset": "doubao-seedream-5-5",
  "profileOverrides": {
    "params": {
      "set": { "size": { "defaultValue": "1K" } },
      "disable": ["watermark"]
    }
  }
}
```

应用顺序是「预设 → 覆盖」，预设升级后用户改过的字段仍保留。`params.add` 加参数，`params.remove` 删除，`params.disable` 保留定义但不显示/不发送；`output` 与推断契约浅合并。
| `omitBody` | 可选（内部） | 模型级默认字段删除，例如 Seedream 的 `n`；UI 不展示 |
| `adapter` | 可选 | 执行器；缺省按 `remoteModel` 或 provider 推断 |
| `localAdapter` | 可选 | 本地适配器 ID；`adapter` 为 `local:<id>` 时使用 |
| `template` | 可选 | `http-template` 执行器的提交/轮询模板 |
| `maxImages` | 可选 | 最多参考图片数量；`1` 表示只支持单图参考，缺省表示未声明、不限制 |
| `inputs` | 可选 | 旧字段，媒体类型集合 |
| `operations` | 可选 | 旧字段，视频操作 ID 集合 |
| `source` | 推荐 | 能力信息来源与置信度：`kind` / `url` / `retrievedAt` / `confidence` |

`source.kind` 可用 `preset` / `template` / `manual` / `agent`；`confidence` 用 `high` / `medium` / `low`。

### 预设 preset

- `preset` 引用内置预设，模型可以只写 `id` + `preset`，其余字段由预设提供。
- `params` 以预设为底稿按 `key` 合并：用户改过的同名参数覆盖预设，预设新增的参数自动补上。
- `inputs` / `operations` 不会被预设自动改写。
- 查找预设：`src/shared/provider-schema.ts` 的 `MODEL_PRESETS`。
- 不确定 preset 是否存在时，写完整字段，不要猜 preset ID。

## 模式说明

模式 ID、名称和输出以「自动枚举 → 模式」为准；下表补充槽位语义。

`modes` 里每一项可以是字符串，也可以是对象：

```json
{
  "modes": [
    "t2i",
    { "id": "video-edit", "operations": { "subject-replace": "native" } }
  ]
}
```

| 模式 | 含义 | 槽位 |
|---|---|---|
| `t2i` | 文生图 | 提示词 |
| `i2i` | 图生图（多参考图 / 蒙版编辑） | 提示词、参考图 1..N、蒙版 0..1 |
| `t2v` | 文生视频 | 提示词 |
| `first-frame` | 首帧生视频 | 提示词、首帧 1 |
| `first-last` | 首尾帧生视频 | 提示词、首帧 1、尾帧 1 |
| `reference` | 全能参考（参考生视频） | 提示词、参考图/视频/音频 0..N |
| `video-edit` | 视频编辑 / 元素编辑 | 提示词、源视频 1、元素参考图 0..1 |
| `video-extend` | 视频延长 | 提示词、源视频 1 |
| `layer` | 图层拆分（工具栏「图层分离」使用，不在 Prompt Bar 显示） | 源图 1 |

规则：

- 对象形式只支持 `id` 和 `operations`；**没有 `slots` 字段**，不要写 `slots` 覆盖。
- 素材数量不在本地建模：能收几张由供应商 API 决定，超量时接口错误直接显示在节点上。
- 组图是 `features: ["sequential"]`，不是模式。
- 蒙版是 `i2i` 的槽位，不是模式；只有 `features: ["mask"]` 的模型才会走局部重绘。设置页「模型配置 → 图生图」卡片里有「蒙版」勾选开关，勾选后保存会自动写入该 feature。
- 主体参考并入 `reference`，不单独开模式。
- 首帧/首尾帧与参考生视频通常互斥；不要把两组槽位混在一个模式里。
- 只声明文档明确支持的模式。宁可不写，也不要猜。
- `layer` 模式只服务工具栏「图层分离」，Prompt Bar 不再显示该模式；`layer_decomposition` / `layer_max_images` / `text_recognition` 参数应加 `appliesTo: ["layer"]`。

## 视频操作

`video-edit` 和 `video-extend` 可以在模式对象里覆盖操作支持级别：

```json
{
  "id": "video-edit",
  "operations": {
    "shot-retake": "native",
    "subject-replace": "native"
  }
}
```

级别：

- `native`：API 原生任务类型。
- `prompted`：只能靠提示词模拟，效果不保证。
- `none`：不支持。

视频操作 ID：

| ID | 名称 | 模板建议变量 |
|---|---|---|
| `shot-retake` | 片段重拍 | `{{video.start}}` / `{{video.end}}` |
| `extend` | 智能续写 | `{{video.duration}}` / `{{video.direction}}` |
| `subject-remove` | 元素消除 | `{{refs.images}}` |
| `subject-modify` | 元素修改 | `{{refs.images}}` |
| `subject-replace` | 元素替换 | `{{refs.images}}` |

`video-edit` 默认只带 `shot-retake`。元素编辑（元素替换 / 消除 / 修改）必须显式声明，否则视频节点的「元素编辑」不会显示这三个入口：

```json
{
  "id": "video-edit",
  "operations": {
    "subject-remove": "native",
    "subject-modify": "native",
    "subject-replace": "native"
  }
}
```

不要因为模型「能输入视频」就声明 `video-edit`。参考视频、源视频、待延长视频是三种不同语义。

配置界面现在允许直接勾选视频操作：勾选时会自动补 `video-edit` / `video-extend` 模式。显式保存的 `operations` 优先于模式推导，未声明模式的模型也可以在操作节点中尝试生成；上游不支持时返回原始错误，不会在配置阶段拦截。官方文档没写明是否支持时，可以按用户确认勾选，实际效果以上游返回为准。

## 参数约束

参数可以声明：

```json
{
  "key": "ratio",
  "label": "比例",
  "type": "select",
  "options": [
    { "value": "adaptive", "label": "自适应" },
    { "value": "16:9", "label": "16:9" }
  ],
  "defaultValue": "adaptive",
  "appliesTo": ["t2v", "reference"],
  "force": { "when": { "mode": "first-last" }, "value": "adaptive" },
  "deny": { "when": { "mode": "t2v" }, "values": ["adaptive"] }
}
```

| 字段 | 作用 |
|---|---|
| `type` | `select` / `number` / `text` / `boolean` |
| `wirePath` | 可选覆盖；省略时直接使用 key；支持 `a.b` 和 `a[0].b` |
| `transport` | 传输位置；`url` / `query` / `header` / `control` 不参与 body 直传 |
| `group` | 可选；配置页不提供编辑，默认取参数名称；只在 JSON/Agent 配置中需要合并多个参数时填写 |
| `appliesTo` | 只在这些模式显示 |
| `when` | 满足条件才显示 |
| `force` | 满足条件时锁定值；可以写数组 |
| `deny` | 满足条件时禁用某些值；可以写数组 |
| `forbid` | 这些字段存在时不发送当前字段 |
| `allowCustom` | 允许 Prompt Bar 直接输入自定义值；显式 `false` 会覆盖几何参数的默认允许，未写时才按 key 回退 |

`select` 必须有非空 `options`。只写文档能确认的约束；不确定时留空，不要编造。

配置页的「常用参数」模板（`src/shared/param-presets.ts`）只携带语义 key，添加时会用 `resolveParamWireField` 按 `model-param-defaults.json` 映射成当前模型的最终字段名；`transport: control` 的参数由模型自动计算，不会出现在可添加列表里。自定义模型即使没有内置预设，也按 `remoteModel` / `protocol` 匹配规则，避免把 `duration`、`ratio` 这类旧语义名直接写进请求。

## 协议模板与执行器

`protocol` 指向内置协议模板，提供模式、槽位、参数和请求映射的默认值。当前模板 ID 以「自动枚举 → 协议模板」为准。

模板状态：

- `ready`：已有执行器，可直接使用。
- `draft`：字段按官方文档编写，但未真机验证；首次使用建议先跑最小请求。
- `requires-adapter`：只有能力声明，执行器仍需代码适配；不要直接用于生成。

执行器 `adapter`：

- 官方：以「自动枚举 → 官方契约」为准。
- 本地：`local:<id>`，由本地适配器提供。

不确定模板是否存在时，直接写完整的 `modes` 和 `params`，不要填一个不存在的 `protocol`。

## 自定义协议（http-template）

界面上叫「自定义协议」。只有当服务商提供「提交任务 + 轮询结果」或同步 HTTP 接口时，才用它。它适合临时接入新厂商；WebSocket、分片上传、多阶段回调、复杂签名仍然需要代码适配。

### 顶层结构

```json
{
  "adapter": "http-template",
  "template": {
    "auth": { "header": "Authorization", "prefix": "Bearer " },
    "submit": {
      "path": "/v1/videos",
      "method": "POST",
      "contentType": "json",
      "body": {
        "model": "{{model}}",
        "prompt": "{{prompt}}",
        "image": "{{refs.image}}",
        "duration": "{{params.duration}}"
      }
    },
    "poll": {
      "path": "/v1/videos/{{taskId}}",
      "taskIdPath": "id",
      "statusPath": "status",
      "successValues": ["completed"],
      "failValues": ["failed", "cancelled"],
      "resultPath": "video_url"
    }
  }
}
```

### 字段

| 字段 | 说明 |
|---|---|
| `auth.header` / `auth.prefix` | 默认 `Authorization` + `Bearer ` |
| `auth.headers` | 固定请求头 |
| `auth.sign` | HMAC-SHA256 签名，见下 |
| `submit.path` | 字符串，或按 `text` / `image` / `keyframe` / `reference` / `video` 分别配置 |
| `submit.headers` / `poll.headers` | 支持模板变量，例如 `"Idempotency-Key": "{{uuid}}"` |
| `submit.body` / `submit.bodyByMode` | 默认请求体 / 按模式覆盖 |
| `submit.contentType` | `json`（默认）或 `multipart` |
| `submit.omitEmpty` | 删除模板里的空字段 |
| `submit.conditional` | 按模式、参数或参考素材设置/删除顶层字段 |
| `submit.multipart` | 显式指定文件字段和普通字段 |
| `poll.path` / `taskIdPath` | 轮询路径和任务 ID 路径 |
| `poll.statusPath` / `successValues` / `failValues` | 状态判断 |
| `poll.statusMap` | 自定义状态映射，优先于 successValues / failValues |
| `poll.errorPath` / `errorMessagePath` | 提取供应商错误码/错误消息 |
| `poll.resultPath` / `resultPaths` | 单个结果 / 多结果路径 |
| `poll.resultBaseUrl` | 结果地址为相对路径时的基准，支持 `{{provider.origin}}`（省略用供应商 `baseUrl`） |
| `poll.resultAuth` | 下载结果时附带模板 `auth` 的 Bearer 等认证头；签名链接不要开启 |
| `poll.intervalMs` / `maxAttempts` / `download` | 轮询间隔、最大次数、是否下载结果 |
| `sync` / `syncResultPath` | 同步接口；提交响应直接包含结果，不走轮询 |
| `videoResult` | `full`（完整视频）或 `segment`（新增片段） |
| `outputMime` | 结果缺少 Content-Type / 扩展名时的 MIME 兜底（如 `audio/ogg`、`model/gltf-binary`） |
| `mode` | `text` / `image` / `keyframe` / `reference` / `video` |

`successValues` / `failValues` 匹配不区分大小写。排查「后台已完成但客户端一直生成中」时，先看轮询日志里的 `status` 是否命中 `successValues`，再确认 `resultPath` 与响应字段一致。

### 可用变量

| 变量 | 含义 |
|---|---|
| `{{prompt}}` | 提示词 |
| `{{model}}` | 接口模型 ID |
| `{{params.*}}` | 生成参数，例如 `{{params.duration}}`；http-template 只支持扁平 key，不把 `a.b` 解析成嵌套路径 |
| `{{refs.firstFrame}}` | 首帧纯 base64 |
| `{{refs.firstFrameDataUrl}}` | 首帧 data URL |
| `{{refs.firstFrameMime}}` | 首帧 MIME |
| `{{refs.lastFrame}}` | 尾帧纯 base64 |
| `{{refs.lastFrameDataUrl}}` | 尾帧 data URL |
| `{{refs.lastFrameMime}}` | 尾帧 MIME |
| `{{refs.frames}}` | 首帧和尾帧的 data URL 数组 |
| `{{refs.image}}` | 第一张参考图 data URL |
| `{{refs.images}}` | 所有参考图 data URL 数组 |
| `{{refs.audio}}` / `{{refs.audios}}` | 第一段/所有参考音频 data URL |
| `{{refs.subject}}` / `{{refs.subjects}}` | 主体参考图（高级用法） |
| `{{refs.style}}` / `{{refs.styles}}` | 风格参考图（高级用法） |
| `{{refs.mask}}` | 蒙版 PNG data URL |
| `{{video.dataUrl}}` / `{{video.base64}}` / `{{video.mime}}` | 源视频 |
| `{{video.url}}` | 源视频公网 URL（S3 预签名），云端编辑接口用 |
| `{{video.start}}` / `{{video.end}}` | 编辑区间秒数 |
| `{{video.duration}}` / `{{video.direction}}` / `{{video.operation}}` | 续写参数 |
| `{{provider.baseUrl}}` / `{{provider.apiKey}}` / `{{provider.secretKey}}` | 供应商信息，仅用于模板请求 |
| `{{provider.origin}}` | 供应商根地址（协议 + 域名 + 端口），适合拼接相对结果路径 |
| `{{taskId}}` | 轮询任务 ID |
| `{{uuid}}` | 同一次任务内重试保持一致的 UUID，适合做 `Idempotency-Key` 等幂等键 |
| `{{method}}` / `{{path}}` / `{{timestamp}}` / `{{body}}` | 仅用于 `auth.sign` 的签名 payload |

首尾帧语义是破坏性变更：`{{refs.firstFrame}}` / `{{refs.lastFrame}}` 是**纯 base64**；需要 data URL 时用 `firstFrameDataUrl` / `lastFrameDataUrl`。旧模板不会自动改写，配置对话框会提示。

### 条件字段

```json
{
  "conditional": [
    {
      "when": { "mode": "keyframe", "refs": ["firstFrame"] },
      "set": { "first_frame": "{{refs.firstFrameDataUrl}}" },
      "remove": ["prompt_image"]
    }
  ]
}
```

`when` 可以组合 `mode`、`params`（全部相等）、`refs`（角色名或媒体类型）。

### $map

把参考素材映射为对象数组：

```json
{
  "images": {
    "$map": "refs.images",
    "$as": {
      "url": "{{item.dataUrl}}",
      "role": "{{item.role}}"
    }
  }
}
```

`item` 支持 `dataUrl` / `base64` / `mime` / `role` / `snakeRole` / `media` / `mediaType`。

`$map` 也可以传数组，把多个来源合并成一个 media 数组：

```json
{
  "media": {
    "$map": ["refs.images", "refs.audios"],
    "$as": { "type": "{{item.mediaType}}", "url": "{{item.dataUrl}}" }
  }
}
```

`item.mediaType` 把图片映射为 `reference_image`、音频映射为 `reference_audio`；`item.snakeRole` 把 `firstFrame` 转成 `first_frame`。

### HMAC 签名

```json
{
  "auth": {
    "sign": {
      "type": "hmac-sha256",
      "secret": "{{provider.secretKey}}",
      "payload": "{{method}}\n{{path}}\n{{timestamp}}\n{{body}}",
      "header": "X-Signature",
      "timestampHeader": "X-Timestamp",
      "encoding": "hex"
    }
  }
}
```

`encoding` 支持 `hex` / `base64`。`provider.apiKey` / `provider.secretKey` 只用于模板请求，不要把包含这些变量的模板分享给他人。

### multipart

`contentType: "multipart"` 时，body 里的 data URL 会自动转成文件字段。需要精确控制字段时用显式 `multipart`：

```json
{
  "submit": {
    "path": "/upload",
    "contentType": "multipart",
    "multipart": {
      "fields": { "prompt": "{{prompt}}" },
      "files": [
        {
          "field": "image",
          "source": "{{refs.firstFrameDataUrl}}",
          "filename": "first.png"
        }
      ]
    }
  }
}
```

文件 `source` 使用 data URL；普通字段放 `fields`。

### 同步接口

```json
{
  "sync": true,
  "syncResultPath": "data.video_url",
  "submit": { "path": "/generate", "body": { "prompt": "{{prompt}}" } },
  "poll": { "path": "/unused", "taskIdPath": "id", "resultPath": "video_url" }
}
```

同步接口也必须保留 `poll` 结构；省略 `syncResultPath` 时使用 `poll.resultPath`。

### 视频编辑/续写

带 `video` 输入时，模板自动进入 video 模式。用 `videoResult` 声明返回类型：

- `full`：接口返回完整视频，直接作为结果。
- `segment`：接口返回新增片段，由 CineLab 拼回源视频。

### 元素编辑的输入与分辨率

- 视频编辑模型需要公网视频 URL；CineLab 会把源视频上传到用户配置的 S3 兼容存储，再把预签名 URL 传入。
- 生成结束（成功、失败或取消）后自动删除本次上传；异常退出超过 24 小时的残留会在下次启动时清理。
- 模型声明 `resolution` 参数时，元素编辑按源视频高度自动选档：≥1080 用 1080p，其余用 720p；不要给元素编辑写死 1080p。
- `http-template` 用 `{{video.url}}` 取公网 URL；主体图走 `{{item.dataUrl}}` 或 `refs`，不占云端存储。

### 反例

- **WebSocket / SSE**：模板只支持 HTTP 轮询或同步响应。遇到这种协议，停下来告诉用户「需要代码适配或本地适配器」。
- **分片上传、多阶段回调**：模板只支持单次提交。遇到这种协议，停下来。
- **HMAC-SHA256 以外的复杂签名 / 临时 token**：模板只支持固定 header、Bearer 和 HMAC 签名；其他签名方式需要代码适配。
- **结果不是 HTTP 可下载的 URL**：需要代码适配。

### 校验清单

- `submit.path` 和 `poll.path` 以 `/` 开头。
- `poll.taskIdPath`、`statusPath`、`resultPath` 能在响应里找到。
- `statusMap` / `successValues` / `failValues` 与文档一致。
- `resultPaths` 是数组；多结果时每个路径都能找到。
- 结果 URL 是可直接下载的媒体地址（视频 / 图片 / 音频 / 3D 模型）；必要时声明 `videoResult`、`poll.resultBaseUrl` / `poll.resultAuth` 或 `outputMime`。
- 变量语义正确：首尾帧纯 base64，data URL 用 `*DataUrl`。
- 签名 header、encoding、payload 与文档一致。
- 不要猜轮询端点。文档里没有就停下来。

## 常见失败排查

| 现象 | 优先检查 |
|---|---|
| 后台显示已完成，CineLab 一直是生成中 | `poll.resultPath` 与响应字段是否一致；轮询日志 `[http-template] poll ... status=... values=N` 里 `values=0` 就是没取到结果 |
| 状态明明完成却判失败 | `successValues` 是否包含该状态；大小写已不敏感 |
| 提交成功但下载结果 401/403 | 结果地址是代理接口而不是预签名对象存储；设置 `poll.resultBaseUrl`（相对路径时常用 `{{provider.origin}}`）并在需要鉴权时开启 `poll.resultAuth: true` |
| 结果地址是网页而不是媒体文件 | `resultPath` 指错了层级，找真正的 mp4 / 图片字段 |
| 元素编辑入口不显示 | 模型没有显式声明 `subject-*` 操作，见「视频操作」 |

## 官方模型契约

官方模型（来自内置预设或官方协议模板）保存时会按 `src/shared/model-contracts.ts` 的协议族契约校验：

- 官方适配器列表以「自动枚举 → 官方契约」为准。
- 校验首帧/尾帧字段、传输格式（data URL / base64 / URL / binary）、角色名和支持模式。
- 契约不一致会阻止保存；用户自定义模型只记录警告。
- `http-template` 的字段由模板决定，不做字段级契约校验。

生成官方模型配置前，先查对应契约；不要凭产品页猜字段。契约来源 URL 和日期会随代码维护。

## 本地适配器

以下情况不要硬写 `models.json` 或 `http-template`，改用本地适配器：

- 需要执行自定义代码、处理 WebSocket/SSE、分片上传或多阶段回调。
- 需要 HMAC-SHA256 以外的签名、临时 token、复杂鉴权。
- 需要连接本地服务或 sidecar。

本地适配器目录：

```text
%APPDATA%\cinelab\adapters\<id>\
  manifest.json
  models.json
  adapter.ts        # 或 adapter.js
```

- `models.json` 的模型字段与官方模型一致；`capability`、`remoteModel`、`params` 必填。
- `manifest.type` 支持 `code`、`sidecar`、`config`、`template`：`code` 系统会设 `adapter = local:<id>`；`config` 走 `openai-compat`；`template` 读取 `template.json` 走 `http-template`。
- 同名模型覆盖在设置页「本地适配器」中管理；不要擅自覆盖官方模型。
- Agent 默认只生成 `models.json`/`models.pending.json` 配置，不生成 `adapter.ts`；需要代码适配时告诉用户走本地适配器或让开发者处理。

### 修复已有适配器

1. 先读 `<id>/repair-request.json`，里面有错误、最近日志、manifest 与模型列表；日志已脱敏，不要试图还原或索取 API Key。
2. 再读目录里的 `manifest.json`、`models.json`，代码适配器加 `adapter.ts`，模板适配器加 `template.json`。
3. 直接修改适配器目录内的文件；保持 `manifest.id` 与目录名一致，不要改内置预设，不要删除用户目录。
4. 保存后 App 会在 500ms 内热加载；若适配器已被崩溃看门狗标记 `disabled`，文件 hash 变化会自动解除禁用并重新加载。
5. 声明式 `config`/`template` 失败优先检查 `provider.baseUrl` 是否为空、`models` 是否为空、`template.json` 是否合法。
6. 修完汇报改了哪些文件、原因，以及下次加载的预期结果；没有日志或错误依据时不要假装修复。

## 文档提取要点

从官方文档里优先找：

1. 支持的生成模式（文生、图生、首尾帧、参考生、编辑、延长）。
2. 每种模式的输入数量上限和角色。
3. 分辨率、时长、比例、音频、水印、输出格式的取值范围和默认值。
4. 模式之间的互斥规则。
5. 哪些参数只在某些模式下有效。
6. 模型变体差异（Standard / Fast / Lite / Pro / Max）。
7. 首尾帧/参考素材的传输方式（base64、data URL、公网 URL、multipart）。

不要把产品页的宣传能力当成 API 能力。只写 API 文档里能调用的部分。

## 执行器边界

- 能力由 `features` / `modes` 声明；执行器不按模型名判断「支不支持」。
- 执行器只做协议映射：端点、字段名、编码方式；例如 Agnes 图生图走 `/images/generations` + `extra_body.image`。
- 参数格式和必填项可以在本地校验；厂商能力限制交给接口，节点顶部显示翻译后的摘要，详情区保留接口原文，不预先拦截。
- 不要因为官方文档没列某个字段就写死「不支持」；先原样传参，让接口返回结果或错误。

## 校验清单

写入 pending 前逐项检查：

- [ ] `models.pending.json` 是完整配置，包含现有 `models.json` 的全部 providers 和 models。
- [ ] `version` 是 `1`。
- [ ] 每个 provider 有唯一 `id`、`name`、`baseUrl`、非空 `models`。
- [ ] 每个 model 有唯一 `id`；没有 preset 时有 `name`、`capability`、`remoteModel`、`params`。
- [ ] `modes` 只用「自动枚举 → 模式」中的合法 ID；对象形式只写 `id` 和 `operations`，不写 `slots`。
- [ ] `features` 只用「自动枚举 → features」中的合法值。
- [ ] 只支持单图参考的模型声明 `maxImages: 1`；多图参考模型按实际上限声明。
- [ ] `params` 的 `type` 是 `select` / `number` / `text` / `boolean`；`select` 有非空 `options`。
- [ ] 参数字段名合法：支持 `a.b` / `a[0].b`，不允许 `__proto__` / `constructor` / `prototype`；`transport` 只使用 `body` / `url` / `query` / `header` / `control`。
- [ ] 官方模型已对照 `model-contracts.ts` 的字段、传输和模式。
- [ ] http-template 的路径、状态、结果路径、签名、multipart 变量都符合文档。
- [ ] 首尾帧变量：纯 base64 用 `refs.firstFrame` / `refs.lastFrame`；data URL 用 `firstFrameDataUrl` / `lastFrameDataUrl`。
- [ ] 没有写入 API Key、Secret、Cookie。
- [ ] 没有删除用户已有的其他供应商或模型。
- [ ] `source` 记录了 URL、日期和置信度。
- [ ] 已告知用户 CineLab 会自动校验并应用，以及填写 API Key 的正确路径。

## 汇报格式

写完后用中文简短汇报：

```text
已生成待应用配置：<models.pending.json 路径>
变更：火山方舟 → Seedance 2.5（新增首尾帧、参考生视频）
来源：<官方文档 URL>（2026-11-14，置信度 high）
应用方式：CineLab 自动校验并应用；校验失败时到 设置 → 模型与运行时 → 模型供应商配置 查看
填写 Key：设置 → 模型与运行时 → 模型供应商配置 → 编辑供应商 → API Key → 保存
需要确认：参考视频上限按 2.5 写成 10，如果实际是 2.0 请告诉我
```

## 安全约束

- 不处理 API Key、账号密码、Cookie。
- 不删除现有供应商或模型，除非用户明确要求。
- 不直接覆盖 `models.json`；只写 `models.pending.json`，由 CineLab 自动校验并应用。
- 应用前备份由 CineLab 完成；不要自己删除 `models.json.bak`。
- 不确定的字段不要编；标注置信度并交给用户确认。
- 不把第三方代理文档当成官方文档；来源里写清楚是哪个 URL。
