# 模型配置作者手册

本文件是 `SKILL.md` 的补充，面向需要写 `models.pending.json`、协议模板或本地适配器的 Agent。

## 1. 先选通道

| 场景 | 写法 |
|---|---|
| 官方/中转站 OpenAI 兼容 | `models.pending.json` + 模型字段 |
| 自定义 HTTP 协议 | `http-template` 模板或 `manifest.type = "template"` |
| 只换 baseUrl / Key | `manifest.type = "config"` |
| 需要代码、WebSocket、复杂签名 | `manifest.type = "code"` + `adapter.ts` |

不要为了一个普通 OpenAI 兼容模型写代码适配器。

## 2. 模型字段

至少需要：

```json
{
  "id": "model-id",
  "name": "显示名",
  "capability": "image.t2i",
  "remoteModel": "上游模型名",
  "params": []
}
```

常用可选字段：

- `inputs`：文本/图片/视频/音频。
- `modes`：`t2i`、`i2i`、`reference`、`first-frame`、`first-last`、`video-edit`、`video-extend`。
- `features`：`layer`、`mask`、`ocr`、`multi-image`、`native-audio` 等。
- `adapter`：`openai-compat`、`http-template`、`kling-video`、`volcengine-video` 等。
- `output`：输出契约；不确定时先不写，让 resolver 推断。
- `extraBody` / `omitBody`：只改请求字段，不写代码。
- `source`：`kind`、`url`、`retrievedAt`、`verifiedAt`、`confidence`。

## 3. 参数角色

几何参数必须写 `role`，否则配置页与审计脚本会报错：

```json
{ "key": "size", "label": "尺寸", "type": "select", "role": "size" }
```

角色：`ratio`、`resolution`、`size`、`width`、`height`、`duration`、`fps`、`count`、`seed`、`quality`、`format`、`voice`、`speed`、`pitch`。

## 4. 输出契约

```json
{
  "strategy": "ratio-size-map",
  "wire": { "size": "size" },
  "ratios": ["1:1", "16:9"],
  "resolutions": ["1K", "2K"],
  "presets": [{ "tier": "1K", "ratio": "16:9", "width": 1424, "height": 800 }],
  "fallback": "nearest"
}
```

- `wire` 写实际请求字段名，支持点路径。
- 首帧/首尾帧强制自适应时用 `forceByMode`。
- 视频时长用 `duration.min/max/values`。
- 音频音色用 `voices`，格式用 `formats`。
- 不确定时先跑 `corepack pnpm check:output-contracts`。

## 5. 本地适配器目录

```text
<userData>/adapters/<id>/
  manifest.json
  models.json
  adapter.ts        # code
  template.json     # template
```

- `manifest.id` 必须与目录名一致。
- `config` 走 `openai-compat`，`template` 走 `http-template`，不启动进程。
- `code` 由 esbuild 构建到 `.build/adapter.cjs`，运行在 utilityProcess。
- 代码适配器发 HTTP 请优先用 `ctx.fetch`：付费测试会经主进程代理并记录脱敏请求/响应；用 `node:http` 等客户端不会进入测试请求日志。
- 不要读 Key：Key 来自 `models.json` 的 `apiKeyEnv` 或供应商配置。

## 6. 写入前检查

- `models.pending.json` 是完整配置（保留已有 providers/models）。
- `version: 1`。
- 每个 provider 有 `id`、`name`、`baseUrl`、非空 `models`。
- 几何参数有 `role`；select 有非空 options。
- 首尾帧变量语义正确：纯 base64 用 `refs.firstFrame`，data URL 用 `refs.firstFrameDataUrl`。
- 没有写入 API Key / Secret / Cookie。
- 写完后让用户在设置页确认应用，或等待 App 校验。
