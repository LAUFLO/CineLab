# 本地适配器

日期：2026-11-21
状态：现行
适用版本：v0.4.0
最后核对：2026-12-26

> 本地可信适配器（L3）：目录存在即自动加载，完全信任，不受官方能力白名单限制。
> 需要隔离时用 L4 sidecar，不在本文范围。

## 目录

```text
%APPDATA%\cinelab\adapters\<id>\
  manifest.json
  models.json
  adapter.ts        # 或 adapter.js
  node_modules\     # 可选；adapter 自己的依赖
  .build\           # CineLab 生成的构建产物
```

`<id>` 必须与 `manifest.id` 一致，只能包含字母、数字和连字符。

## manifest.json

```json
{
  "id": "echo",
  "version": "0.1.0",
  "type": "code",
  "entry": "adapter.ts",
  "models": "models.json"
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 适配器 ID，必须与目录名一致 |
| `version` | 否 | 默认 `0.0.0` |
| `type` | 否 | 当前只支持 `code`；`config` / `template` 预留 |
| `entry` | 否 | 默认 `adapter.ts`；也支持 `adapter.js` |
| `models` | 否 | 默认 `models.json` |

没有 `permissions` 字段：适配器拥有 CineLab 应用权限，权限声明没有意义。

## models.json

```json
{
  "provider": {
    "name": "Echo 本地适配器",
    "baseUrl": "",
    "headers": {},
    "apiKeyEnv": "ECHO_API_KEY"
  },
  "models": [
    {
      "id": "echo-image",
      "name": "Echo Image",
      "capability": "image.t2i",
      "remoteModel": "echo-image",
      "inputs": ["text"],
      "modes": ["t2i"],
      "params": []
    }
  ]
}
```

- `provider.name` 是设置页显示的供应商名称。
- `baseUrl` / `headers` / `apiKeyEnv` 会传给适配器；`apiKeyEnv` 从环境变量读取，不写进配置文件。
- 每个模型的 `adapter` 会被强制设为 `local:<id>`，`localAdapter` 设为 `<id>`。
- 模型字段与 `models.json` 的官方模型一致；`capability`、`remoteModel`、`params` 必填。

## Sidecar（L4）

Sidecar 是用户自己启动的本地 HTTP 服务。CineLab 只连接端点，不执行 sidecar 代码，也不负责启动/停止进程。

```json
{
  "id": "comfyui",
  "version": "0.1.0",
  "type": "sidecar",
  "protocol": "openai",
  "baseUrl": "http://127.0.0.1:8188/v1",
  "models": "models.json",
  "headers": {},
  "apiKeyEnv": "COMFY_API_KEY",
  "health": { "path": "/health", "intervalMs": 30000 }
}
```

- `protocol: "openai"`：模型使用 `openai-compat` adapter。
- `protocol: "http-template"`：模型使用 `http-template` adapter，模板从 `template.json` 读取；`models.json` 里的模型也可以自带 `template`。
- `baseUrl` 只允许 `127.0.0.1` / `localhost`，拒绝远程地址。
- `health.path` 以 `/` 开头时从主机根路径解析；例如 baseUrl 为 `/v1`、health 为 `/health`，请求 `http://127.0.0.1:8188/health`。
- 健康检查失败时适配器标记为 `error`，模型仍保留；服务恢复后自动回到 `ready`。
- 健康响应里的 `version` 会显示在设置页；没有时使用 manifest 版本。
- `apiKeyEnv` 从环境变量读取，健康检查和模型请求会带 `Authorization: Bearer <key>`。
- 当前需要 `models.json`；`/models` 自动发现按需实现。

## adapter.ts 接口

```ts
export default {
  async generate(input, ctx) {
    ctx.onProgress(20, '提交任务')
    // 付费测试时 ctx.fetch 会经主进程代理并记录脱敏请求/响应
    const response = await ctx.fetch(input.provider.baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: input.prompt }),
      signal: ctx.signal
    })
    const buffer = Buffer.from(await response.arrayBuffer())
    return [{ data: buffer, mime: 'image/png' }]
  }
}
```

`input`：

| 字段 | 说明 |
|---|---|
| `model` | `id`、`name`、`capability`、`remoteModel`、`params` |
| `provider` | `baseUrl`、`apiKey`、`secretKey`、`headers` |
| `prompt` | 最终提示词（已拼接主体/风格约束） |
| `params` | 当前参数值 |
| `refs` | `LoadedRef[]`：`dataUrl`、`base64`、`mime`、`role`、`media` |
| `video` | 可选，`dataUrl`、`mime` |
| `videoOptions` | 可选，视频操作参数 |
| `mask` | 可选，PNG data URL |

`ctx`：

| 字段 | 说明 |
|---|---|
| `onProgress(percent, message?)` | 上报进度 |
| `signal` | `AbortSignal`，取消生成时触发 |
| `fetch` | 统一 HTTP 客户端；付费测试时经主进程代理并自动记录脱敏请求/响应。推荐所有适配器使用 |

返回值：非空数组，每项：

```ts
{
  data: Uint8Array | Buffer
  mime: string
  text?: string
  layer?: AssetLayer
  textRecognition?: TextRecognition
}
```

当前不支持流式返回；一次返回完整结果。

## 构建与热重载

- `adapter.ts` 由 CineLab 用 esbuild 构建到 `.build/adapter.cjs`，`platform: node`、`format: cjs`、`packages: external`。
- 适配器自己的 npm 依赖需要安装在 `<id>/node_modules`；原生模块由适配器自己匹配 Electron ABI，CineLab 不负责编译。
- 保存 `adapter.ts` / `manifest.json` / `models.json` 后自动重建并重启该适配器的 utilityProcess。
- 文件监听按适配器 debounce 500ms；非原子写/半截文件会重试，仍失败则标记 `error`。
- 构建失败只把适配器标记为 `error`，不影响应用和其他适配器；修复后自动恢复。
- 每个适配器一个 utilityProcess；普通崩溃只拒绝当前请求并标记 `error`，下一次生成自动重启。
- 崩溃看门狗：60 秒内连续 3 次崩溃自动标记 `disabled`，停止加载并从供应商列表隐藏。
- 禁用后对适配器目录做内容 hash；Agent 重写代码导致 hash 变化时自动解除禁用并重新加载。
- 禁用或加载失败会写 `<id>/repair-request.json`，包含错误、最近日志、manifest 与模型列表，供 Agent 直接修复。
- 日志写入前会脱敏 `sk-*`、Bearer、api_key、secret、token；`repair-request.json` 同样使用脱敏后的日志。

## 状态与排查

- `window.api.localAdapters.list()` 返回适配器状态、错误和模型数；`disabled` 表示崩溃看门狗已自动禁用。
- 付费测试期间，host 会向适配器进程注入 `globalThis.fetch` 包装：使用 `fetch` 的本地适配器会把脱敏后的 method/URL/headers/body/status/响应体/耗时通过 host 通道回传，合并进 `ModelTestResult.requests`。
- `ctx.fetch` 是统一 HTTP 客户端：付费测试时经主进程代理，使用 `httpFetch` 与 capture sink，适合需要保证请求日志的适配器。
- `node:http` / `node:https` 的 `request` / `get` 也会在 host-process 被拦截，记录请求与文本响应；使用 axios 等基于 http/https 的客户端同样进入日志。
- 加载代码适配器时会审计源码，检测 `net` / `tls` / `dgram` / `http2` / `ws` / `undici` / `grpc` 等绕过标准 HTTP 栈的客户端。
- 检测到自定义 socket 时，host-process 会包装 `net` / `tls` / `dgram`，在付费测试期间记录**连接级日志**（`tcp://host:port`、`tls://host:port`、`udp://host:port`）；不会解密 TLS，也不会读取自定义协议帧，因此请求头/请求体仍可能不完整。
- 设置页会显示“连接级日志”警告。需要完整请求/响应日志时，改用 `ctx.fetch`、标准 `fetch` 或 `node:http` / `node:https`。

### 自定义 socket 完整捕获方案

- 默认策略：连接级日志 + 源码审计。`net` / `tls` / `dgram` 只记录目标 host/port 与连接时机，不解密 TLS，也不解析自定义协议帧。
- 完整捕获需要 MITM：生成本地 CA、让适配器信任该 CA，并通过本地代理转发；这会把用户凭据暴露给中间人，且会改变适配器信任模型，因此不默认启用。
- 需要完整请求日志的适配器，必须改用 `ctx.fetch`、标准 `fetch` 或 `node:http/https`；这是当前正式边界。
- `window.api.localAdapters.reload(id)` 手动重建。
- `window.api.localAdapters.repairPrompt(id)` 生成修复提示词，包含适配器目录、类型/版本、错误与最近 50 行脱敏日志，并指向 `<id>/repair-request.json`。
- 设置页在 `error` / `disabled` 状态显示「让 Agent 修复」：把提示词填入 CineBot 输入框并打开面板，用户检查后自行发送，不会自动重试或自动调用付费接口。
- `window.api.localAdapters.openDir()` 打开适配器目录。
- 构建错误会包含 esbuild 的原始信息；适配器 `console.log` / `console.error` 会转发到主进程日志。
- 崩溃禁用后优先读 `<id>/repair-request.json`；不要直接删目录，改文件后 hash 变化会自动恢复。

## 声明式适配器（config / template）

- `manifest.type: "config"`：不需要 `adapter.ts`，`models.json` 的 `provider.baseUrl` 指向任意 OpenAI 兼容端点，模型按 `openai-compat` 执行。
- `manifest.type: "template"`：不需要 `adapter.ts`，读取 `template.json` 并挂到每个模型，模型按 `http-template` 执行。
- 两者都至少需要一个模型；`provider.baseUrl` 必填，否则标记 `error` 并写 `repair-request.json`。
- 不启动 utilityProcess，不参与崩溃看门狗；文件变化仍走 500ms debounce 热重载。
- 声明式适配器 provider ID 为 `declarative:<id>`，运行时从 `provider.baseUrl` / `headers` / `apiKeyEnv` 读取。

### sidecar 模型发现

- sidecar（`protocol: "openai"`）可以省略 `models.json`，或让 `models` 为空数组；加载时自动请求 `baseUrl/models`（默认 OpenAI 兼容格式）。
- `manifest.discovery` 支持与 `models.json` provider 相同的发现配置（`openai` / `openrouter` / `litellm` / `custom`，可配 `path` / `fields` / `timeoutMs`）。
- `manifest.defaults` 为自动发现的模型提供默认声明：`capability`（缺省 `image.t2i`）、`modes`、`inputs`。发现失败只记录日志，不阻塞 sidecar 健康检查。

## 当前限制

- 当前支持 `type: "code"`、`type: "sidecar"`、`type: "config"`、`type: "template"`。
- 打包后的 esbuild 二进制需要 `asarUnpack`；已在安装包中验证通过（用户确认 2026-12-02）。
- sidecar 支持模型文件缺失时的 `/models` 自动发现；`http-template` 协议 sidecar 仍需 `models.json`。
- MCP 工具目前只覆盖本地适配器（`local_adapter_*`），项目/画布/生成等能力待后续扩展。
