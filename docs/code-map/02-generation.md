# 02 生成与模型

日期：2026-11-30
状态：现行
适用版本：v0.8.3
最后核对：2026-12-23
> 2026-12-21：剪辑室文案成片与生成编排同步——`pipelineBridge` 统一复用 `buildTimelineFromOutputs`，`script-film` 复用 `audio.tts` 生成结果，未改动模型供应商适配契约。
> 2026-12-20：http-template 支持音频与 3D 模型——`start-generation.ts` 音频与 3D 分支允许 `adapter: "http-template"` 走通用模板执行器（任务级 `runId` 传入 `{{uuid}}` 保证重试一致；图像/音频/3D 分别以 `image/png`、`audio/mpeg`、`model/gltf-binary` 作为下载 MIME 兜底）；模板引擎新增 `{{uuid}}`、`{{provider.origin}}` 变量，`submit.headers` / `poll.headers` / `auth.headers` 运行时解析模板变量，`poll.resultBaseUrl` + `poll.resultAuth` 支持按 origin 拼接相对结果地址并携带模板认证头下载，结果下载解析 Content-Type / Content-Disposition / URL 扩展名并支持 `outputMime` 兜底；`models-config.ts` 的 `CAPABILITIES` 补充 `model3d.generate`，`capabilities.ts` 与 `HTTP_TEMPLATE_CONTRACT` 补充 `text-to-3d` / `image-to-3d` 模式，`inferModelInputs` / `inferModelModes` 支持 http-template 3D 推断；`ingest.ts` 补充 `audio/ogg` 等 MIME 与 3D 扩展名映射；新增错误文案 `provider.downloadResultFailed`、`provider.taskTimeout` 中英双语。测试：`http-template-dsl.test.ts`、`http-template-dispatch.test.ts`、`models-config.test.ts`、`capabilities.test.ts`、`model-inputs.test.ts`、`ingest.test.ts`。
> 2026-12-19：生成资产入库缩略图最大宽度由 512px 调整为 320px（输出 `assets/thumb/<hash>.png`），降低缩略图体积；同步 `01-canvas` 图片缩略图说明。

## 这个模块负责什么

模型供应商、模型能力、生成队列、参数预设与约束、参考输入、媒体处理、素材入库。

## 不负责什么

- 不做画布节点交互（见 01）。
- 不做时间线与剪辑（见 03）。
- 不做导演台预演（见 04）。

## 能力与模式

`Capability` 8 种：`image.t2i`、`image.i2i`、`text.chat`、`video.t2v`、`audio.tts`、`audio.music`、`audio.scene`、`model3d.generate`。

`ModelModeId` 11 种归一化模式：`t2i`、`i2i`、`t2v`、`first-frame`、`first-last`、`reference`、`video-edit`、`video-extend`、`layer`、`text-to-3d`、`image-to-3d`。3D 模式输出 `model`。

`OperationSupport`：`native` / `prompted` / `none`，表示模型对视频操作（重拍、替换、续写）的原生支持程度。

设计原则：模式只描述「收什么、出什么」，字段映射交给适配器或 HTTP 模板；素材数量不在本地建模，超量直接展示接口错误。

## 供应商

| 适配器 | 文件 |
|---|---|
| OpenAI 兼容（图/文/音） | `providers/openai-compat.ts` |
| Kling | `providers/kling.ts`、`providers/auth.ts`（签票共享） |
| MiniMax | `providers/minimax.ts` |
| Sora | `providers/sora.ts` |
| 火山方舟 | `providers/volcengine.ts` |
| 火山方舟 3D（Seed3D 2.0 / Hyper3D Gen2 / Hitem3D 2.0） | `providers/volcengine-3d.ts` |
| Tripo（H3.5 / H3.1） | `providers/tripo.ts` |
| Meshy（7.5 / 6 Lite） | `providers/meshy.ts` |
| Agnes | `providers/agnes.ts` |
| 通用 HTTP 模板 | `providers/http-template.ts` |

公共件：`headers.ts`、`http.ts`、`model-body.ts`、`retry.ts`。

## 参数系统

`ParamDef` 支持 `select/number/text/boolean`，以及 v2 条件：

- `appliesTo`：只在某些模式出现；
- `when`：满足条件才显示；
- `force`：满足条件时锁定值；
- `forbid`：这些字段存在时不发送当前字段；
- `deny`：满足条件时禁用某些值。

`param-presets.ts` 提供跨模型的语义参数模板，`param-constraints.ts` 做约束校验。配置页添加模板时由 `param-wire-paths.ts` 的 `resolveParamWireField` 按 `model-param-defaults.json` 映射成当前模型的最终字段名；`transport: control` 的参数由模型自动计算，不出现在可添加列表里。

参数 `key` 是最终发送路径（支持 `a.b` / `a[0].b`），`legacyKey` 保存迁移前 key，`wirePath` 可选覆盖，`transport` 声明 `body` / `url` / `query` / `header` / `control`。`control` 只参与界面计算或 endpoint 选择，不发送。适配器按 `role` 取值并做值转换；`applyDeclaredParams` 对 preset 参数补缺失，对 user 参数允许覆盖。旧 `extraBody` 在启动时由 `src/main/migrations/model-params.ts` 迁移并备份；`omitBody` 保留为模型级默认字段删除数据。

## 生成队列

`engine/queue.ts`：

- 默认并发 8，可设 1/2/3/4/6/8；
- `enqueue`、`cancel`、`cancelAll`；
- 每个任务带 `nodeId`、`run(signal, onProgress)`；
- 事件：`queued`、`cancelled`、进度、完成。

`engine/start-generation.ts` 按 capability 分发到对应适配器（`http-template` 覆盖视频、图片、音频与 3D 模型）；参考图最多 32 张；视频分辨率表覆盖 16:9、9:16、1:1、4:3、3:4、21:9。

`generation/plan.ts` 是生成前计划构建入口：`resolveRequestMode` 从素材推断模式，`buildGenerationPlan` 调用 shared resolver 生成参数、提示词后缀与 warnings；`start-generation` 只消费计划结果。

`ipc/generate.ts` 的 `generate:test-model` 用 `model-test:*` 内部节点跑一次最小样本；事件不广播到渲染层，避免写入画布或生成历史。测试期间的 `httpFetch` 通过 `providers/request-capture.ts` 的 AsyncLocalStorage 捕获脱敏请求/响应，随 `ModelTestResult.requests` 返回配置页。本地适配器的 `globalThis.fetch` 在 host-process 捕获模式下通过 `http-log` 消息回传，host 按 `requestId` 合并；`ctx.fetch` 经主进程代理，`node:http/https` 的 `request/get` 由 `node-http-capture.ts` 拦截。

`engine/generation-error.ts` 把错误转成可读文案，优先识别配额问题（402/403 `insufficient_user_quota`），避免误报成 Key 无效。

`ipc/generate.ts` 广播错误时同时保留上游原始响应（`detail`，上限 2000 字符），日志记录 `code` 与 `rawMessage`；画布节点用 `NodeErrorPanel` 展示摘要与原文，支持复制。

`modelOperations` 采用显式优先：模型配置里保存的 `operations` 覆盖模式推导；勾选视频操作时自动补充 `video-edit` / `video-extend` 模式。未声明模式的模型仍可勾选操作并尝试生成，上游不支持时返回原始错误。

## 媒体与素材

`main/media/`：

- `grid.ts` 宫格切分；`stitch.ts` 拼接；
- `frames.ts` 抽帧；`video.ts`/`video-ops.ts` 视频操作；
- `depth.ts`/`depth-tasks.ts` 深度捕获；
- `vision.ts`/`vision-tasks.ts` 视觉任务；worker 随应用发布、组件只提供模型权重；`repair-video` 支持矩形与字幕笔画两种蒙版（`maskMode`），`repair_region` 按 448 分块、64 padding、只合成 mask 区域；字幕烧录字体按平台选择（Windows `Microsoft YaHei`，macOS `PingFang SC`）；
- `stems.ts`/`stem-tasks.ts` 人声/背景音分离：Demucs 复用本地 AI 运行时，代码随应用发布，模型按需下载；任务 FIFO、进度、取消，支持整段与分段流式推理；
- `process.ts`/`temp.ts` 本地 Python 进程与临时目录公共封装；
- `thumbnail.ts`/`proxy.ts` 缩略图与代理；
- `audio.ts`/`audio-peaks.ts`/`sound-library.ts` 音频；
- `paths.ts` 媒体路径解析；`ffmpeg.ts` 进程封装。

`main/assets/ingest.ts` 把生成结果写入项目资产并返回 `GeneratedAsset`；缩略图写入 `assets/thumb/<hash>.png`，最大宽度 320px（原 512px）。

## 数据流

```
Prompt Bar / 节点操作
  → GenerateApi.run
  → generationQueue
  → start-generation（按 capability 分发）
  → 供应商适配器
  → 输出文件 → ingestAsset
  → 画布节点 outputs（版本栈）
```

## 当前状态

| 能力 | 状态 | 证据 |
|---|---|---|
| 多供应商配置与模型拉取 | 已实现 | `main/providers/`、`providers/*.test.ts` |
| 3D 模型生成（7 个预设） | 已实现 | `providers/volcengine-3d.ts`（三模型共端点、`--flag` 文本串、Hitem3D 自动转存公网 URL、yauzl 解包 zip 按扩展名取文件）、`providers/tripo.ts`（图生先上传云存储取 URL）、`providers/meshy.ts`（v2 单次调用、image_url 支持 data URL）；**参考图不设客户端数量上限**：全部参考图原样上传并提交给上游，超出限制/视角问题由上游返回错误；预检错误码 `provider.modelPrecheckFailed` 仅保留文件格式/大小等上传前检查；测试 `volcengine-3d.test.ts`、`tripo.test.ts`、`meshy.test.ts` |
| 3D 多视图图生3D | 已实现 | `ReferenceInput.viewRole`（front/back/left/right/top/bottom）经 `LoadedRef` 透传到适配器，**所有参考图（连线图+姿势图）全部原样上传并提交，不做本地数量/重复视角/缺正面拦截**：Hitem3D 全部 image_url 入 content（前 4 个可用视图位拼 `--multi_images_bit`）；Tripo `inputs` 包含全部 refs（显式 viewRole 原样作键，缺省按 front/left/back/right 循环补位）走 `/generation/multiview-to-model`；Meshy `/openapi/v2/multi-image-to-3d` 的 `image_urls` 包含全部 refs（有 front 时置首）；Hyper3D/Seed3D 2.0 content 包含全部 image_url；超限或视角不合法由上游 API 报错；测试 `volcengine-3d.test.ts`、`tripo.test.ts`、`meshy.test.ts` |
| 3D 重贴图（白模→重贴图迭代） | 已实现 | 请求带 `retexture.path` 时 engine 分流：Tripo `POST /models/texture`（模型上传云存储取 URL，可选 `texture_prompt.text`，纹理模型按源模型版本选 v3.5/v3.0）、Meshy `POST /openapi/v2/retexture`（`model_url` + 必填 `texture_prompt`）；预设 `retexture: true` 标记 Tripo H3.5/H3.1、Meshy 7.5/6 Lite；`models-file`/`models-config` 透传 `retexture` 与 `maxImages` |
| 11 种归一化模式 | 已实现 | `model-modes.ts` |
| 参数预设/条件 | 已实现 | `param-presets.ts`、`param-constraints.ts` |
| 参数直传与字段路径 | 已实现 | `param-path.ts`、`param-wire-paths.ts`、`model-param-defaults.json`、`model-body.ts`、`migrations/model-params.ts` |
| 生成队列/取消/并发 | 已实现 | `engine/queue.ts` |
| 参考输入 | 已实现 | `reference-inputs.ts`、`model-inputs.test.ts` |
| 项目素材导入 | 已实现 | 画布上传写入项目 `assets/img`、`assets/vid`、`assets/aud`，`scope: project`；需要复用时通过节点工具栏/右键「保存到资产库」显式保存；`main/assets/ingest.ts`、`main/ipc/project.ts`、`renderer/src/canvas/context-actions.ts` |
| 首尾帧载荷与校验 | 已实现；Agnes 首帧已真实复测 | `main/providers/media.ts`、`reference-inputs.ts`、`minimax.test.ts` |
| 协议族契约与 golden 请求体 | 已实现 | `shared/model-contracts.ts`、`golden-bodies.test.ts`、`capability-audit.test.ts` |
| http-template 完整 DSL（S3a/S3b） | 已实现 | `providers/http-template.ts`、`http-template-dsl.test.ts` |
| http-template 音频与 3D 模型接入 | 已实现 | 音频/3D 分支复用 `providers/http-template.ts`：`{{uuid}}` 幂等键（任务级 `runId`，重试一致）、`submit/poll/auth.headers` 模板变量、`{{provider.origin}}`、`poll.resultBaseUrl` / `poll.resultAuth` 相对地址鉴权下载、Content-Type / Content-Disposition / URL 扩展名识别、`outputMime` 兜底、音频 MP3/WAV/OGG 与 3D GLB/OBJ/FBX/STL/USDZ 入库；`models-config.ts` 的 `CAPABILITIES` 补 `model3d.generate`，`capabilities.ts` / `HTTP_TEMPLATE_CONTRACT` 补 `text-to-3d` / `image-to-3d`，3D 自定义模型自动推断 inputs 与 modes；测试 `http-template-dsl.test.ts`、`http-template-dispatch.test.ts`、`models-config.test.ts`、`capabilities.test.ts`、`model-inputs.test.ts`、`ingest.test.ts` |
| 本地适配器 registry / utilityProcess | 已实现（S2a/S2b） | `main/local-adapters/`、`shared/local-adapter.ts`、设置页本地适配器区块 |
| L4 sidecar（OpenAI / http-template） | 已实现（S4） | `main/local-adapters/registry.ts`、`docs/local-adapters.md` |
| 媒体处理 | 已实现 | `main/media/`、`concat.test.ts` |
| 本地视觉局部修复 | 已实现：字幕笔画级蒙版、矩形回退、分块 LaMa、羽化与只合成 mask 区域；服务字幕擦除与图片局部修复 | `resources/vision-worker/worker.py`、`main/media/vision.ts`、`main/media/subtitle-detect.ts` |
| 云端元素编辑 | 已实现：点选 / 画笔 / 橡皮候选识别、多元素标记、替换 / 消除 / 修改三模式、元素与替换图参考、源视频流式上传与进度、云端清理、MP4/MOV 与 3–15 秒/300–6000px/24–60fps/4K 面积校验、Kling 3.0 Omni / Seedance 2.5 视频编辑；需要配置 S3 兼容存储和视频编辑模型 | `main/storage/s3.ts`、`main/providers/kling.ts`、`main/providers/volcengine.ts`、`main/engine/start-generation.ts`、`main/media/vision.ts`、`resources/vision-worker/worker.py`、`renderer/src/canvas/nodes/SubjectEditOverlay.tsx` |
| 图层分离（模型 `layer` + 本地合成） | 已实现 P0–P6：节点内框选、四种输入、图层叠加、拖动/拖出/拖回、合并写回与 Agent 工具 | `renderer/src/canvas/nodes/LayerSplitOverlay.tsx`、`layer-compose.ts`、`stores/canvas/slices/graph.ts` |
| 视频画面裁切 | 已实现；6 档预设 + 自定义宽高比，居中裁切 | `shared/media.ts`、`main/media/video.ts`、`renderer/src/canvas/nodes/VideoCropDialog.tsx` |
| 扩图（生图模型图生图） | 已实现；精确优先，无精确选项时自动选最接近的尺寸，完全无法控制比例的模型置灰 | `shared/outpaint.ts`、`renderer/src/canvas/nodes/AiOperationDialog.tsx`、`NodeToolbar.tsx` |
| 人声/背景音分离 | 已实现；真实素材听感待验收 | `main/media/stems.ts`、`stem-tasks.ts`、`resources/stem-worker/worker.py` |
| 错误文案与原文 | 已实现 | `generation-error.test.ts`、`src/renderer/src/canvas/nodes/NodeErrorPanel.tsx` |
| 图片数量批量 | 已实现：供应商忽略 `n` 时由客户端顺序补发单张请求凑足 1–4 张，共用取消信号并按张数映射进度 | `src/main/engine/start-generation.ts`、`src/main/engine/__tests__/start-generation.test.ts` |
| 官方/自定义风格库（官方 75 个） | 已实现 | `src/main/library/styles.ts`、`src/shared/style-schema.ts`、`src/shared/style-prompt.ts`、`src/renderer/src/canvas/StyleLibraryDialog.tsx`、`PromptBar.tsx` |
| 配色库（18 个官方配色） | 已实现：单一库 + 官方徽标、色环/本地图片/画布图片三种创建方式（画布图片支持节点搜索，颜色卡片编辑，图片模式添加颜色切回色环，无规则选择）、120×40 槽位；生成时由主进程拼接纯文字色值约束（颜色名称 + HEX），不发送色条参考图、不落盘色条 PNG；首尾帧/视频编辑同样走文字 | `src/shared/palette-schema.ts`、`palette-color.ts`、`palette-extract.ts`、`palette-prompt.ts`、`src/main/library/palettes.ts`、`src/main/ipc/palette.ts`、`PaletteLibraryDialog.tsx`、`PaletteRing.tsx`、`PromptBar.tsx` |
| 动作姿势库（Shisei CC0，231 组 / 1,011 视角） | 已实现；官方分类只读，自定义分类 CRUD，分类元数据不映射目录 | `docs/pose-library/`、`src/shared/pose-schema.ts`、`pose-mention.ts`、`src/main/library/poses.ts`、`PoseLibraryDialog.tsx`、`PoseCategoryDialog.tsx`、`PromptBar.tsx`、`PoseForm.tsx`、`PoseFolderGrid.tsx` |
| 预设提示词 | 已实现 | `src/shared/prompt-preset.ts`、`src/renderer/src/canvas/PresetPromptDialog.tsx`、`PromptBar.tsx`、`LibraryWindow.tsx`；名称胶囊原位展开，风格置顶 |

| 适配器注册表与统一分发 | 已实现 | `src/shared/adapter-registry.ts`、`src/main/providers/adapter-registry.ts`、`src/main/engine/start-generation.ts` |
| 声明式鉴权 / 发现 / 探针 / 运行策略 | 已实现 | `src/shared/auth-strategy.ts`、`src/shared/discovery.ts`、`src/shared/runtime-policy.ts`、`src/main/providers/{auth,discovery,request-policy}.ts` |
| 模型目录 JSON 外置与覆盖 | 已实现 | `src/shared/catalog/*.json`、`src/shared/catalog/{hydrate,runtime}.ts`、`src/main/catalog/service.ts` |
| 回放 fixtures 与适配器覆盖门禁 | 已实现 | `src/main/providers/__tests__/{replay,adapter-coverage}.test.ts`、`fixtures/` |

## 已知限制

- 模型能力由 `provider-schema.ts` 与模型清单决定；新增能力先改 schema 与适配器。
- 扩图只使用配置的图片模型；比例精确优先，没有精确选项时自动选最接近的尺寸，并在对话框中标注实际比例；完全无法控制比例的模型置灰。
- 生成结果的计费/预扣在供应商适配层，不在 UI。
- 参考素材数量由供应商 API 决定，本地不做上限建模。
- 首尾帧变量 `refs.firstFrame` / `refs.lastFrame` 已改为纯 base64；旧自定义模板需手动迁移到 `firstFrameDataUrl` / `lastFrameDataUrl`。
- MiniMax H3 `role`、Agnes 尾帧和 http-template 新变量已用真实 Key 复测通过（用户确认 2026-12-02，`REAL-API-VERIFY` gate）。Agnes 首帧已用真实 Key 生成 5.18 秒视频，首帧与输入图 SSIM 0.889。
- 官方模型保存时会校验协议族契约（字段、角色、模式），缺口会阻止保存；用户自定义模型只记录警告。
- Kling、火山和旧版 MiniMax 的尺寸/体积限制为通用推断（source confidence 为 medium），已按官方文档复核通过（用户确认 2026-12-02）。
- 本地适配器当前支持 `type: code` 与 `type: sidecar`；`config` / `template` 与 MCP 应用级工具留待后续。
- sidecar 需要 `models.json`，`/models` 自动发现尚未实现。
- 打包后的 esbuild 二进制已在安装包中验证通过（用户确认 2026-12-02）。
- 视频操作对模型支持程度不一，`OperationSupport` 只是声明，实际仍可能被供应商拒绝。
- 本地视觉修复仍限 10 秒、CPU 推理；字幕笔画蒙版是图像启发式，复杂花字/竖排可能回退矩形。
- 云端主体编辑需要配置 S3 兼容存储和视频编辑模型；源视频会上传到用户自己的 bucket；生成式重绘可能轻微改变未选中区域；Kling Omni 的真实 Key 兼容性已验证通过（用户确认 2026-12-02）。

## 常见改动入口

| 想改什么 | 先看 |
|---|---|
| 供应商/模型配置 | `src/shared/provider-schema.ts`、`src/main/providers/` |
| 生成分发 | `src/main/engine/start-generation.ts` |
| 队列/并发 | `src/main/engine/queue.ts` |
| 参数预设/约束 | `src/shared/param-presets.ts`、`param-constraints.ts` |
| 参考输入 | `src/shared/reference-inputs.ts` |
| 媒体处理 | `src/main/media/` |
| 素材入库 | `src/main/assets/ingest.ts` |
| 前端状态 | `src/renderer/src/stores/generation.ts`、`generation-history.ts` |
| 风格库/风格片段 | `src/main/library/styles.ts`、`src/shared/style-prompt.ts` |

## 文件与导出（自动生成）

<!-- AUTO:files:start -->
| 文件 | 行数 |
|---|---|
| `src/main/assets/gltf-package.ts` | 79 |
| `src/main/assets/ingest.ts` | 349 |
| `src/main/auth/token-cache.ts` | 52 |
| `src/main/catalog/service.ts` | 80 |
| `src/main/engine/generation-error.ts` | 66 |
| `src/main/engine/queue.ts` | 100 |
| `src/main/engine/start-generation.ts` | 561 |
| `src/main/generation/plan.ts` | 114 |
| `src/main/local-adapters/build.ts` | 64 |
| `src/main/local-adapters/declarative.ts` | 24 |
| `src/main/local-adapters/host-process.ts` | 334 |
| `src/main/local-adapters/host.ts` | 400 |
| `src/main/local-adapters/log.ts` | 17 |
| `src/main/local-adapters/manifest.ts` | 442 |
| `src/main/local-adapters/node-http-capture.ts` | 206 |
| `src/main/local-adapters/proxy-fetch.ts` | 147 |
| `src/main/local-adapters/registry.ts` | 667 |
| `src/main/local-adapters/repair-request.ts` | 94 |
| `src/main/local-adapters/runtime.ts` | 104 |
| `src/main/local-adapters/socket-capture.ts` | 192 |
| `src/main/local-adapters/source-audit.ts` | 50 |
| `src/main/local-adapters/watchdog.ts` | 89 |
| `src/main/media/audio-peaks.ts` | 140 |
| `src/main/media/audio.ts` | 138 |
| `src/main/media/concat.ts` | 306 |
| `src/main/media/depth-tasks.ts` | 97 |
| `src/main/media/depth.ts` | 261 |
| `src/main/media/export-encoding.ts` | 302 |
| `src/main/media/ffmpeg.ts` | 335 |
| `src/main/media/frames.ts` | 85 |
| `src/main/media/grid.ts` | 68 |
| `src/main/media/image.ts` | 90 |
| `src/main/media/paths.ts` | 60 |
| `src/main/media/process.ts` | 28 |
| `src/main/media/proxy.ts` | 101 |
| `src/main/media/range.ts` | 32 |
| `src/main/media/render-workers.ts` | 82 |
| `src/main/media/sound-library.ts` | 54 |
| `src/main/media/stem-tasks.ts` | 204 |
| `src/main/media/stems.ts` | 424 |
| `src/main/media/stitch.ts` | 88 |
| `src/main/media/subject-crop.ts` | 64 |
| `src/main/media/subtitle-detect.ts` | 204 |
| `src/main/media/temp.ts` | 19 |
| `src/main/media/thumbnail-plan.ts` | 25 |
| `src/main/media/thumbnail.ts` | 171 |
| `src/main/media/video-ops.ts` | 141 |
| `src/main/media/video.ts` | 247 |
| `src/main/media/vision-tasks.ts` | 102 |
| `src/main/media/vision.ts` | 453 |
| `src/main/providers/adapter-registry.ts` | 446 |
| `src/main/providers/agnes.ts` | 263 |
| `src/main/providers/auth.ts` | 396 |
| `src/main/providers/cartesia.ts` | 87 |
| `src/main/providers/discovery.ts` | 449 |
| `src/main/providers/elevenlabs.ts` | 453 |
| `src/main/providers/firefly.ts` | 133 |
| `src/main/providers/fish-audio.ts` | 80 |
| `src/main/providers/flux.ts` | 331 |
| `src/main/providers/google.ts` | 802 |
| `src/main/providers/headers.ts` | 30 |
| `src/main/providers/http-template.ts` | 1204 |
| `src/main/providers/http.ts` | 81 |
| `src/main/providers/image-batch.ts` | 80 |
| `src/main/providers/kling.ts` | 572 |
| `src/main/providers/media.ts` | 53 |
| `src/main/providers/meshy.ts` | 240 |
| `src/main/providers/minimax.ts` | 345 |
| `src/main/providers/model-body.ts` | 70 |
| `src/main/providers/openai-compat.ts` | 873 |
| `src/main/providers/pixverse.ts` | 313 |
| `src/main/providers/recraft.ts` | 100 |
| `src/main/providers/request-capture.ts` | 119 |
| `src/main/providers/request-policy.ts` | 17 |
| `src/main/providers/retry.ts` | 57 |
| `src/main/providers/sora.ts` | 257 |
| `src/main/providers/stability-audio.ts` | 126 |
| `src/main/providers/suno.ts` | 168 |
| `src/main/providers/tripo.ts` | 277 |
| `src/main/providers/volcengine-3d.ts` | 368 |
| `src/main/providers/volcengine-audio.ts` | 254 |
| `src/main/providers/volcengine-music.ts` | 245 |
| `src/main/providers/volcengine-tts.ts` | 133 |
| `src/main/providers/volcengine.ts` | 228 |
| `src/main/providers/xai.ts` | 260 |
| `src/main/storage/s3.ts` | 512 |
| `src/main/storage/store.ts` | 252 |
| `src/renderer/src/stores/generation-history.ts` | 151 |
| `src/renderer/src/stores/generation.ts` | 433 |
| `src/renderer/src/stores/stem-tasks.ts` | 307 |
| `src/renderer/src/stores/vision-tasks.ts` | 116 |
| `src/shared/__tests__/palette.test.ts` | 104 |
| `src/shared/adapter-inference.ts` | 69 |
| `src/shared/adapter-registry.ts` | 297 |
| `src/shared/auth-strategy.ts` | 285 |
| `src/shared/catalog/catalog-meta.json` | 9 |
| `src/shared/catalog/hydrate.ts` | 179 |
| `src/shared/catalog/model-contracts.json` | 769 |
| `src/shared/catalog/model-presets.json` | 11568 |
| `src/shared/catalog/model-rules.json` | 427 |
| `src/shared/catalog/protocol-templates.json` | 5087 |
| `src/shared/catalog/runtime.ts` | 31 |
| `src/shared/cloud-storage.ts` | 78 |
| `src/shared/discovery.ts` | 184 |
| `src/shared/filters.ts` | 108 |
| `src/shared/generation.ts` | 235 |
| `src/shared/http-template.ts` | 116 |
| `src/shared/local-adapter.ts` | 28 |
| `src/shared/media.ts` | 386 |
| `src/shared/model-contracts.ts` | 151 |
| `src/shared/model-modes.ts` | 328 |
| `src/shared/model-param-defaults.json` | 266 |
| `src/shared/model-presets.ts` | 58 |
| `src/shared/models-file-parse.ts` | 937 |
| `src/shared/operation-model-guard.ts` | 57 |
| `src/shared/operation-model-presets.ts` | 25 |
| `src/shared/outpaint.ts` | 414 |
| `src/shared/output/index.ts` | 9 |
| `src/shared/output/inference.ts` | 260 |
| `src/shared/output/presets.ts` | 146 |
| `src/shared/output/profile-error.ts` | 180 |
| `src/shared/output/profile.ts` | 159 |
| `src/shared/output/request-preview.ts` | 225 |
| `src/shared/output/resolver.ts` | 676 |
| `src/shared/output/types.ts` | 145 |
| `src/shared/output/validation.ts` | 412 |
| `src/shared/palette-color.ts` | 217 |
| `src/shared/palette-extract.ts` | 73 |
| `src/shared/palette-prompt.ts` | 52 |
| `src/shared/palette-schema.ts` | 111 |
| `src/shared/param-constraints.ts` | 107 |
| `src/shared/param-path.ts` | 300 |
| `src/shared/param-presets.ts` | 354 |
| `src/shared/param-wire-paths.ts` | 124 |
| `src/shared/pose-mention.ts` | 63 |
| `src/shared/pose-schema.ts` | 164 |
| `src/shared/prompt-preset.ts` | 95 |
| `src/shared/protocol-templates.ts` | 167 |
| `src/shared/provider-presets.ts` | 571 |
| `src/shared/provider-schema.ts` | 799 |
| `src/shared/reference-inputs.ts` | 202 |
| `src/shared/runtime-policy.ts` | 164 |
| `src/shared/style-prompt.ts` | 20 |
| `src/shared/style-schema.ts` | 76 |
| `src/shared/subject-edit-prompt.ts` | 124 |
| `src/shared/value-path.ts` | 23 |
<!-- AUTO:files:end -->

<!-- AUTO:exports:start -->
| 文件 | 导出 |
|---|---|
| `src/main/assets/gltf-package.ts` | `InlineGltfResult`、`inlineGltfResources` |
| `src/main/assets/ingest.ts` | `IngestInput`、`ingestAsset`、`IngestFileInput`、`ingestAssetFile`、`saveModelThumbnail` |
| `src/main/auth/token-cache.ts` | `TokenLoaderResult`、`getCachedToken`、`clearTokenCache` |
| `src/main/catalog/service.ts` | `catalogOverridePath`、`broadcastCatalogChanged`、`loadCatalogOverride`、`startCatalogService` |
| `src/main/engine/generation-error.ts` | `toGenerationAppError` |
| `src/main/engine/queue.ts` | `QueueJob`、`generationQueue` |
| `src/main/engine/start-generation.ts` | `loadRefs`、`startGeneration` |
| `src/main/generation/plan.ts` | `RequestModeInput`、`resolveRequestMode`、`GenerationPlanInput`、`BuiltGenerationPlan`、`buildGenerationPlan` |
| `src/main/local-adapters/build.ts` | `LocalAdapterBuildResult`、`resolveLocalAdapterEntry`、`buildLocalAdapter` |
| `src/main/local-adapters/declarative.ts` | `DeclarativeAdapterInput`、`DeclarativeAdapterDecision`、`declarativeAdapterDecision` |
| `src/main/local-adapters/host.ts` | `LocalAdapterOutput`、`LocalAdapterGenerateOptions`、`LocalAdapterHost` |
| `src/main/local-adapters/log.ts` | `redactSecrets` |
| `src/main/local-adapters/manifest.ts` | `LocalAdapterType`、`SidecarHealthConfig`、`LocalAdapterManifest`、`LocalAdapterProviderConfig`、`LocalAdapterData`、`parseManifest`、`parseModelsFile`、`readLocalAdapter` |
| `src/main/local-adapters/node-http-capture.ts` | `normalizeHttpRequest`、`installNodeHttpCapture` |
| `src/main/local-adapters/proxy-fetch.ts` | `ProxyFetchBody`、`ProxyFetchRequest`、`ProxyFetchResponse`、`serializeFetchRequest`、`proxyFetchInit`、`serializeFetchResponse`、`proxyFetchResponse` |
| `src/main/local-adapters/registry.ts` | `LocalProviderRuntime`、`localAdapterLogs`、`localAdaptersDir`、`listLocalAdapterStatuses`、`localAdapterProviders`、`localProviderRuntime`、`sidecarProviderRuntime`、`declarativeProviderRuntime`、`localModelIds`、`localAdapterRecord`、`localAdapterRepairPrompt`、`startLocalAdapterRegistry`、`stopLocalAdapterRegistry`、`reloadLocalAdapter` |
| `src/main/local-adapters/repair-request.ts` | `RepairRequestInput`、`RepairRequest`、`RepairPromptInput`、`buildRepairPrompt`、`writeRepairRequest`、`readRepairRequest` |
| `src/main/local-adapters/runtime.ts` | `generateWithLocalAdapter` |
| `src/main/local-adapters/socket-capture.ts` | `installSocketCapture` |
| `src/main/local-adapters/source-audit.ts` | `auditAdapterSource`、`auditLocalAdapterDir` |
| `src/main/local-adapters/watchdog.ts` | `WatchdogOptions`、`CrashDecision`、`AdapterWatchdog`、`hashAdapterDir` |
| `src/main/media/audio-peaks.ts` | `computeAudioPeaks` |
| `src/main/media/audio.ts` | `buildAtempoFilter`、`trimAudio`、`changeAudioSpeed` |
| `src/main/media/concat.ts` | `ConcatResolution`、`ConcatQuality`、`ConcatOptions`、`concatVideoFiles`、`concatVideos` |
| `src/main/media/depth-tasks.ts` | `startDepthTask`、`cancelDepthTask`、`cancelAllDepthTasks`、`listDepthTasks` |
| `src/main/media/depth.ts` | `DepthCaptureOptions`、`captureDepth` |
| `src/main/media/export-encoding.ts` | `ExportQuality`、`ExportEncodingSettings`、`EncodingPlan`、`resolveExportCrf`、`softwareEncoderArgs`、`hardwareEncoderArgs`、`frameWorkerCount`、`splitFrameRanges`、`canUseEncoder`、`hardwareCandidates`、`pickHardwareEncoder`、`resolveEncoding` |
| `src/main/media/ffmpeg.ts` | `ffmpegBinary`、`ffprobeBinary`、`RunFfmpegOptions`、`runFfmpeg`、`runFfmpegCapture`、`runFfmpegBuffer`、`probeMedia` |
| `src/main/media/frames.ts` | `extractFrame` |
| `src/main/media/grid.ts` | `splitGrid` |
| `src/main/media/image.ts` | `cropImage`、`cropImageRect` |
| `src/main/media/paths.ts` | `resolveInside`、`resolveMediaPath` |
| `src/main/media/process.ts` | `pythonBinary`、`killProcessTree` |
| `src/main/media/proxy.ts` | `ensureProxy` |
| `src/main/media/range.ts` | `ByteRange`、`parseByteRange` |
| `src/main/media/render-workers.ts` | `WorkerChannel`、`RenderChannelKind`、`ensureRenderChannel`、`attachRenderWorker` |
| `src/main/media/sound-library.ts` | `listSounds`、`importSound` |
| `src/main/media/stem-tasks.ts` | `startStemTask`、`cancelStemTask`、`cancelAllStemTasks`、`hasActiveStemTasks` |
| `src/main/media/stems.ts` | `StemOptions`、`disposeStemCache`、`separateStems` |
| `src/main/media/stitch.ts` | `stitchGrid` |
| `src/main/media/subject-crop.ts` | `subjectCrop` |
| `src/main/media/subtitle-detect.ts` | `SubtitleRect`、`detectSubtitleRect` |
| `src/main/media/temp.ts` | `withTempDir` |
| `src/main/media/thumbnail-plan.ts` | `thumbnailCacheKey` |
| `src/main/media/thumbnail.ts` | `mediaThumbnail` |
| `src/main/media/video-ops.ts` | `applyVideoSegmentResult` |
| `src/main/media/video.ts` | `trimVideo`、`extractSilentVideo`、`splitAv`、`cropVideo`、`removeSubtitles` |
| `src/main/media/vision-tasks.ts` | `startVisionTask`、`cancelVisionTask`、`cancelAllVisionTasks`、`listVisionTasks` |
| `src/main/media/vision.ts` | `VisionOptions`、`subjectCandidates`、`runVisionTask` |
| `src/main/providers/adapter-registry.ts` | `AdapterVideoRef`、`AdapterRunContext`、`AdapterHandler`、`ADAPTER_HANDLERS`、`resolveAdapterHandler` |
| `src/main/providers/agnes.ts` | `buildAgnesBody`、`generateVideoAgnes` |
| `src/main/providers/auth.ts` | `AuthProviderRuntime`、`ResolvedAuthRequest`、`AuthResolveOptions`、`klingAuthorization`、`hmacSha256`、`signJwtHs256`、`resolveProviderAuth`、`appendQueryParams`、`defaultBearerHeaders` |
| `src/main/providers/cartesia.ts` | `buildCartesiaBody`、`generateSpeechCartesia` |
| `src/main/providers/discovery.ts` | `DiscoveryProviderInput`、`discoverModels`、`testProviderConnection` |
| `src/main/providers/elevenlabs.ts` | `ElevenLabsVideoInput`、`buildElevenLabsTtsBody`、`generateSpeechElevenLabs`、`buildElevenLabsMusicBody`、`generateMusicElevenLabs`、`buildElevenLabsSfxBody`、`generateSfxElevenLabs`、`generateDubbingElevenLabs`、`generateAudioElevenLabs` |
| `src/main/providers/firefly.ts` | `generateImageFirefly` |
| `src/main/providers/fish-audio.ts` | `buildFishBody`、`generateSpeechFish` |
| `src/main/providers/flux.ts` | `buildFluxImageBody`、`generateImageFlux`、`buildFluxVideoBody`、`generateVideoFlux` |
| `src/main/providers/google.ts` | `buildOmniBody`、`generateVideoGeminiOmni`、`buildGeminiTtsBody`、`generateSpeechGemini`、`buildLyriaBody`、`generateMusicLyria`、`buildGeminiImageBody`、`generateImageGemini`、`buildVeoRequest`、`generateVideoVeo` |
| `src/main/providers/headers.ts` | `resolveCustomHeaders`、`mergeHeaders` |
| `src/main/providers/http-template.ts` | `ImageRef`、`HttpTemplateRunOptions`、`generateVideoHttpTemplate` |
| `src/main/providers/http.ts` | `httpFetch` |
| `src/main/providers/image-batch.ts` | `imageBatchCount`、`generateImageBatch` |
| `src/main/providers/kling.ts` | `KlingVideoInput`、`buildKlingBody`、`generateVideoKlingOmni`、`generateVideoKling`、`buildKlingImageBody`、`generateImageKling` |
| `src/main/providers/media.ts` | `LoadedRef`、`LoadedRefInput`、`normalizeMime`、`dataUrlToBase64`、`toLoadedRef` |
| `src/main/providers/meshy.ts` | `generateMeshy3d`、`retextureMeshy3d` |
| `src/main/providers/minimax.ts` | `generateVideoMinimax` |
| `src/main/providers/model-body.ts` | `ModelBodyRef`、`ModelBodyContext`、`applyModelRequestBody`、`applyModelRequestForm` |
| `src/main/providers/openai-compat.ts` | `ProviderRuntime`、`AdapterContext`、`ProviderOutput`、`ImageOutput`、`ReferenceImage`、`generateImage`、`generateSpeech`、`generateText`、`generateMusic` |
| `src/main/providers/pixverse.ts` | `buildPixVerseBody`、`generateVideoPixVerse` |
| `src/main/providers/recraft.ts` | `buildRecraftBody`、`generateImageRecraft` |
| `src/main/providers/request-capture.ts` | `RequestCaptureSink`、`withRequestCapture`、`currentRequestCapture`、`redactHeaders`、`serializeRequestBody`、`describeFetchRequest`、`recordRequestLog`、`captureResponse` |
| `src/main/providers/request-policy.ts` | `runWithRequestPolicy`、`currentRequestPolicy` |
| `src/main/providers/retry.ts` | `isRetryable`、`sleep`、`withRetry` |
| `src/main/providers/sora.ts` | `generateVideoSora` |
| `src/main/providers/stability-audio.ts` | `buildStableAudioForm`、`generateMusicStability` |
| `src/main/providers/suno.ts` | `buildSunoBody`、`generateMusicSuno` |
| `src/main/providers/tripo.ts` | `generateTripo3d`、`retextureTripo3d` |
| `src/main/providers/volcengine-3d.ts` | `generate3dArk` |
| `src/main/providers/volcengine-audio.ts` | `ArkAudioVideoInput`、`buildArkAudioBody`、`generateAudioArk` |
| `src/main/providers/volcengine-music.ts` | `signVolcRequest`、`buildVolcMusicBody`、`generateMusicVolcengine` |
| `src/main/providers/volcengine-tts.ts` | `buildSeedTtsBody`、`generateSpeechSeedTts` |
| `src/main/providers/volcengine.ts` | `ImageRef`、`ArkVideoInput`、`generateVideoArk` |
| `src/main/providers/xai.ts` | `buildGrokImageBody`、`generateImageGrok`、`buildGrokVideoBody`、`generateVideoGrok` |
| `src/main/storage/s3.ts` | `uploadToCloudStorage`、`uploadDataUrlToCloudStorage`、`retainCloudUpload`、`releaseCloudUpload`、`testCloudStorage`、`getCloudUploadStats`、`clearCloudUploads`、`cleanupStaleCloudUploads` |
| `src/main/storage/store.ts` | `getCloudStorageStatus`、`getCloudStorageConfig`、`saveCloudStorage`、`clearCloudStorage`、`recordCloudUpload`、`removeCloudUploadRecord`、`setCloudUploadRecords`、`listCloudUploads` |
| `src/renderer/src/stores/generation-history.ts` | `GenerationHistoryStatus`、`GenerationHistoryEntry`、`useGenerationHistoryStore` |
| `src/renderer/src/stores/generation.ts` | `useGenerationStore` |
| `src/renderer/src/stores/stem-tasks.ts` | `trackStemTask`、`subscribeStemTasks`、`cancelStemTaskFromNode`、`cancelAllTrackedStemTasks`、`confirmCancelStemTasks`、`retryStemTask` |
| `src/renderer/src/stores/vision-tasks.ts` | `trackVisionTask`、`cancelVisionTaskFromNode`、`subscribeVisionTasks` |
| `src/shared/adapter-inference.ts` | `ADAPTER_INFERENCE_RULES`、`AdapterInferenceInput`、`inferAdapterForModel` |
| `src/shared/adapter-registry.ts` | `ModelInputFeature`、`ModelOutputFeature`、`AdapterCapability`、`AdapterDefinition`、`ADAPTER_DEFINITIONS`、`BUILTIN_ADAPTER_IDS`、`ADAPTER_CAPABILITIES`、`isBuiltinAdapter`、`adapterAcceptsSourceVideo` |
| `src/shared/auth-strategy.ts` | `BearerAuth`、`HeaderAuth`、`QueryAuth`、`HmacAuth`、`JwtHs256Auth`、`TokenExchangeAuth`、`OAuth2ClientCredentialsAuth`、`OAuth2RefreshTokenAuth`、`GoogleServiceAccountAuth`、`ProviderAuth`、`AUTH_TYPES`、`parseProviderAuth`、`authNeedsSecret` |
| `src/shared/catalog/hydrate.ts` | `CatalogSnapshot`、`CatalogOverrideInput`、`mergeCatalogSnapshot` |
| `src/shared/catalog/runtime.ts` | `currentCatalogSnapshot`、`applyCatalogSnapshot` |
| `src/shared/cloud-storage.ts` | `CloudStorageConfig`、`CloudStorageInput`、`CloudStorageStatus`、`CloudUploadResult`、`CloudStorageTestResult`、`CloudUploadRecord`、`CloudUploadStats`、`CloudClearResult`、`DEFAULT_CLOUD_STORAGE` |
| `src/shared/discovery.ts` | `DiscoveryFormat`、`DISCOVERY_FORMATS`、`DiscoveryFields`、`ProviderDiscovery`、`ProviderProbe`、`DiscoveredModel`、`parseProviderDiscovery`、`parseProviderProbe` |
| `src/shared/filters.ts` | `DEFAULT_FILTER`、`FilterPreset`、`FILTER_PRESETS`、`canvasFilterString` |
| `src/shared/generation.ts` | `OutputKind`、`ReferenceMedia`、`Model3dViewRole`、`ReferenceRole`、`VideoRange`、`VideoSubjectMarkRect`、`VideoSubjectMark`、`ImageSubjectMark`、`VideoOperationOptions`、`ReferenceInput`、`LayerBounds`、`LayerBox`、`AssetLayer`、`TextRecognitionStyle`、`TextRecognitionRun`、`TextRecognitionLine`、`TextRecognition`、`GeneratedAsset`、`GenerateRequest`、`GenerationEvent`、`GenerateHandle`、`GenerationRequestLog`、`ModelTestResult` |
| `src/shared/http-template.ts` | `HttpTemplateMode`、`HttpTemplateSignType`、`HttpTemplateSign`、`HttpTemplateAuth`、`HttpTemplateMultipartFile`、`HttpTemplateMultipart`、`HttpTemplateSubmit`、`HttpTemplateCondition`、`HttpTemplateConditionalField`、`HttpTemplatePoll`、`HttpTemplate`、`LEGACY_KEYFRAME_VARIABLE_WARNING`、`hasLegacyKeyframeVariables` |
| `src/shared/local-adapter.ts` | `LocalAdapterStatusKind`、`LocalAdapterCaptureAudit`、`LocalAdapterStatus`、`LocalAdapterRepairPrompt` |
| `src/shared/media.ts` | `AspectRatioValue`、`parseAspectRatio`、`CenterCropRect`、`centerCropRect`、`AudioPeaksRequest`、`GridSplitRequest`、`GridSplitResult`、`StitchRequest`、`StitchResult`、`FrameMode`、`ExtractFrameRequest`、`ExtractFrameResult`、`StemMode`、`SplitAvMode`、`SplitAvRequest`、`SplitAvResult`、`StemTaskRequest`、`StemTaskResult`、`StemTaskStatus`、`StemTaskEvent`、`StemTaskStartResult`、`CropVideoRequest`、`CropVideoResult`、`AudioTrimRequest` …（共 55 个） |
| `src/shared/model-contracts.ts` | `ContractTransport`、`ModelContractFields`、`ModelContractTransports`、`ModelContractRoles`、`ModelContractLimits`、`ModelContractSource`、`ModelContract`、`ContractGap`、`OFFICIAL_CONTRACTS`、`applyContractCatalogOverride`、`contractForAdapter`、`isOfficialModel`、`contractGapsForAdapter` |
| `src/shared/model-modes.ts` | `ModelModeId`、`MediaKind`、`SlotRole`、`InputSlot`、`OperationSupport`、`ModelModeConfig`、`ModelModeDefinition`、`MODEL_MODE_DEFINITIONS`、`MODEL_MODE_LABEL`、`modelModeLabel`、`slotLabelText`、`isModelModeId`、`getModelModeDefinition`、`normalizeModeConfig`、`normalizeModelModes`、`modeMediaKinds`、`modeSupportsOperation`、`modeOperationIds`、`highestOperationSupport` |
| `src/shared/model-presets.ts` | `sanitizeProviderForShare`、`mergeModelPreset` |
| `src/shared/models-file-parse.ts` | `parseModelsFile`、`resolveModels`、`toModelsProvider` |
| `src/shared/operation-model-guard.ts` | `isModelAllowed`、`modelNotAllowedReason` |
| `src/shared/operation-model-presets.ts` | `OperationModelPreset`、`OPERATION_MODEL_PRESETS` |
| `src/shared/outpaint.ts` | `OUTPAINT_RATIOS`、`OutpaintRatio`、`OutpaintParamTarget`、`OutpaintSupport`、`OutpaintPlan`、`isOutpaintRatio`、`outpaintRatioOf`、`outpaintSupport`、`outpaintPrompt`、`planOutpaint` |
| `src/shared/output/inference.ts` | `inferOutputContract` |
| `src/shared/output/presets.ts` | `seedreamPresets`、`SEEDREAM_PIXEL_RULES`、`seedreamOutputContract`、`GPT_IMAGE_PIXEL_RULES`、`gptImageOutputContract`、`GEMINI_IMAGE_RATIOS`、`geminiImageOutputContract`、`FLUX_PIXEL_RULES`、`fluxOutputContract` |
| `src/shared/output/profile-error.ts` | `CapabilityErrorKind`、`CapabilitySuggestion`、`CapabilityErrorInput`、`classifyCapabilityError` |
| `src/shared/output/profile.ts` | `ModelProfileOverride`、`applyProfileOverrides`、`mergeProfileOverride` |
| `src/shared/output/request-preview.ts` | `RequestPreviewInput`、`RequestPreview`、`buildRequestPreview` |
| `src/shared/output/resolver.ts` | `ResolveGenerationInput`、`resolveGenerationPlan` |
| `src/shared/output/types.ts` | `ParamRole`、`OutputFallback`、`PixelRules`、`RatioSizePreset`、`OutputWire`、`ImageOutputStrategy`、`ImageOutputContract`、`VideoOutputStrategy`、`DurationResolutionRow`、`VideoOutputContract`、`AudioOutputStrategy`、`AudioOutputContract`、`OutputContract`、`GenerationEffective`、`GenerationWarning`、`GenerationPlan` |
| `src/shared/output/validation.ts` | `OutputContractIssue`、`OutputContractValidation`、`validateOutputContract` |
| `src/shared/palette-color.ts` | `HsvColor`、`normalizeHex`、`hexToRgb`、`rgbToHex`、`hexToHsv`、`hsvToHex`、`generatePalette`、`dragPaletteAnchor`、`addPaletteColors`、`describeColor` |
| `src/shared/palette-extract.ts` | `extractPaletteColors` |
| `src/shared/palette-prompt.ts` | `buildPalettePrompt` |
| `src/shared/palette-schema.ts` | `PALETTE_FOLDER`、`MAX_PALETTE_COLORS`、`PaletteRule`、`PaletteSource`、`PaletteValidationError`、`PaletteCard`、`PaletteSaveInput`、`paletteNameKey`、`validatePaletteName`、`normalizePaletteColors`、`validatePaletteColors`、`isPaletteRule`、`paletteFolderName` |
| `src/shared/param-constraints.ts` | `ParamEvalContext`、`EvaluatedParam`、`evaluateParam`、`applyParamConstraints` |
| `src/shared/param-path.ts` | `ParamPathToken`、`parseParamPath`、`isForbiddenParamPath`、`setParamPath`、`paramPathExists`、`resolveParamWirePath`、`isBodyParam`、`normalizeParamKeys`、`ResolvedParam`、`findParamByRole`、`ApplyDeclaredParamsOptions`、`applyDeclaredParams`、`applyDeclaredParamsForm` |
| `src/shared/param-presets.ts` | `ParamTemplate`、`PARAM_TEMPLATES`、`paramTemplatesFor` |
| `src/shared/param-wire-paths.ts` | `resolveParamWireField`、`migrateParamKeys`、`applyParamWirePaths` |
| `src/shared/pose-mention.ts` | `stripPoseMentions`、`hasPoseMention`、`removePoseMention` |
| `src/shared/pose-schema.ts` | `POSE_CATEGORIES`、`POSE_ANGLES`、`PoseAngle`、`POSE_ANGLE_KEYS`、`POSE_SERIES`、`PoseSeries`、`PoseSource`、`PoseCategorySource`、`PoseCategoryEntry`、`PoseView`、`PoseGroup`、`PoseRef`、`PoseViewInput`、`PoseSaveInput`、`poseNameKey`、`validatePoseName`、`validatePoseNameEn`、`validatePoseCategoryName`、`poseFolderName`、`poseMention`、`poseViewId`、`isPoseAngle` |
| `src/shared/prompt-preset.ts` | `PresetToken`、`findPresetTokens`、`expandPresetTokens` |
| `src/shared/protocol-templates.ts` | `ProtocolTemplate`、`ModelRule`、`RawModelRule`、`compileModelRules`、`PROTOCOL_TEMPLATES`、`MODEL_RULES`、`serializeModelRules`、`applyProtocolCatalogOverride`、`findProtocolTemplate`、`matchModelRule`、`mergeModeConfigs`、`mergeParamDefs`、`applyProtocolTemplate` |
| `src/shared/provider-presets.ts` | `ProviderPreset`、`HOT_PROVIDER_IDS`、`PROVIDER_PRESETS`、`findProviderPresetById`、`findProviderPresetByBaseUrl`、`recommendedModelsForPreset` |
| `src/shared/provider-schema.ts` | `Capability`、`MediaInput`、`MEDIA_INPUTS`、`MEDIA_INPUT_LABEL`、`MEDIA_INPUT_LABEL_KEY`、`mediaInputText`、`ProviderType`、`ParamOption`、`ParamCondition`、`ParamForce`、`ParamDeny`、`ParamTransport`、`ParamDef`、`paramLabelText`、`applyParamRoles`、`paramGroupText`、`paramDescriptionText`、`optionLabelText`、`ModelFeature`、`ConfigSource`、`ModelDef`、`ModelInferenceInput`、`inferModelInputs`、`inferModelModes` …（共 50 个） |
| `src/shared/reference-inputs.ts` | `ReferenceInputContext`、`referenceInputErrors`、`referenceInputError` |
| `src/shared/runtime-policy.ts` | `RuntimePolicy`、`RUNTIME_POLICY_LIMITS`、`parseRuntimePolicy`、`mergeRuntimePolicy` |
| `src/shared/style-prompt.ts` | `buildStyledPrompt` |
| `src/shared/style-schema.ts` | `STYLE_CATEGORIES`、`StyleCategory`、`StyleSource`、`StyleCard`、`StyleSaveInput`、`styleNameKey`、`validateStyleName`、`validateStylePrompt`、`styleFolderName` |
| `src/shared/subject-edit-prompt.ts` | `SubjectMarkLike`、`ImageSubjectPromptMark`、`SubjectEditMode`、`buildVideoSubjectPrompt`、`imageSubjectRefs`、`buildImageSubjectPrompt` |
| `src/shared/value-path.ts` | `getPathValue` |
<!-- AUTO:exports:end -->
