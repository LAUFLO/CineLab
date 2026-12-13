# 08 能力清单

日期：2026-12-08
状态：现行
适用版本：v0.6.3
最后核对：2026-12-10

> 只写用户能感知的能力，三档状态：**已实现 / 部分实现 / 仅文档**。
> 2026-12-08：复核拉片结果布局、文本节点 Markdown 下载与视觉模型前置；文档新鲜度门禁忽略合并提交，避免合并后误报。
> 「部分实现」表示功能入口存在但行为不完整，方案里不能当已完成。
> 证据只列关键文件或测试；完整清单见 [_generated.md](_generated.md)。

## 已实现（可以当真）

| 模块 | 能力 | 证据 |
|---|---|---|
| 01 | 无限画布、节点、连线、分组、节点工具栏 | `src/shared/canvas-commands.ts`、`canvas-commands.test.ts` |
| 01 | 项目画布打开/保存/多画布 | `src/main/project/`、`src/shared/project-schema.ts` |
| 01 | 文本节点引用槽位与 @ 提及，文本内容拼入提示词 | `PromptBar.tsx`、`promptbar-model.tsx`、`MentionMenu.tsx` |
| 01 | 文本节点 Markdown 所见即所得：Milkdown、输入规则、无预览切换和格式工具栏 | `WysiwygMarkdownEditor.tsx`、`TextEditorDialog.tsx`、`text-markdown.ts` |
| 01 | 文本节点结构化文档：`doc` 元数据、剧本/分镜 Markdown 解析、解析错误定位、类型徽标与编辑器内类型选择 | `src/shared/story-schema.ts`、`src/shared/shotplan-schema.ts`、`src/shared/canvas-commands.ts`、`CineNodeView.tsx`、`TextEditorDialog.tsx` |
| 01 | 当前画布节点搜索：全部节点与分组、标题/类型/正文/提示词/模型/来源素材/输出文件、类型筛选、关键词高亮、选中居中 | `panels/NodeSearch.tsx`、`canvas/node-search.ts` |
| 01 | 结果/素材节点隐藏 PromptBar，保留 NodeToolbar；旧项目按输出 op/model 兜底 | `PromptBar.tsx`、`node-operation-specs.ts`、`stores/canvas/slices/assets.ts` |
| 02 | 多供应商模型配置、生成任务、参数预设 | `src/main/providers/`、`src/main/engine/` |
| 02 | 参数直传：key 即发送路径、legacyKey 归一化、wirePath 覆盖、transport 传输位置、路径校验、旧配置迁移 | `src/shared/param-path.ts`、`src/shared/param-wire-paths.ts`、`src/shared/model-param-defaults.json`、`src/main/migrations/model-params.ts` |
| 02 | 生成失败详情：保留上游原始响应，节点内直接展示与复制；音频节点紧凑错误面板 | `src/renderer/src/canvas/nodes/NodeErrorPanel.tsx`、`src/main/ipc/generate.ts` |
| 02 | 视频操作开放配置：显式 operations 优先，勾选时自动补模式；未声明模式的模型仍可尝试，失败返回上游错误 | `src/shared/provider-schema.ts`、`ModelConfigDialog.tsx`、`VideoOpNodeView.tsx` |
| 01 | 自动布局：分层 + 重心排序 + 居中；孤立节点网格区、多连通分量按行；全画布 / 选中 / 分组三种入口；异常时保持原位并提示 | `src/shared/canvas-layout.ts`、`src/renderer/src/stores/canvas/slices/history.ts` |
| 02 | 参考图/视频/音频输入、素材导入：画布上传只写入项目 `assets`（`scope: project`），保存到资产库为显式操作 | `src/shared/reference-inputs.ts`、`src/main/assets/`、`src/main/ipc/project.ts` |
| 02 | 配色库：单一库 + 官方徽标；色板编辑器支持色环、本地图片、画布图片三种创建方式（不提供色板规则选择），画布图片可按节点标题搜索，颜色以卡片编辑、支持 1–12 色；图片模式添加颜色会自动切回自定义色环，保证新颜色可继续调整；生成时统一用纯文字色值约束（颜色名称 + HEX），不发送色条参考图、不生成/保存色条 PNG；图片与视频生成同样生效；内置 18 个官方配色 | `src/shared/palette-schema.ts`、`palette-color.ts`、`palette-extract.ts`、`palette-prompt.ts`、`src/main/library/palettes.ts`、`src/main/ipc/palette.ts`、`PaletteLibraryDialog.tsx`、`PaletteRing.tsx`、`PromptBar.tsx` |
| 06 | 配色 Agent 工具：`palette_list/search/read/apply`；apply 只挂节点参数，MCP 默认待确认；写工具不开放 | `src/main/agent/tools/palette.ts`、`src/main/agent/main-tools.ts`、`src/renderer/src/agent/canvasBridge.ts` |
| 02 | 从画布图片创建配色：选择图片节点当前输出，复用 5 色提取；不做框选/裁剪 | `PaletteLibraryDialog.tsx`、`palette-utils.ts` |
| 02 | 首尾帧统一载荷与校验、MiniMax H3 role | `src/main/providers/media.ts`、`src/main/providers/minimax.ts`、`src/shared/reference-inputs.ts`；Agnes 首帧已真实复测 |
| 02 | 协议族 ModelContract、契约缺口与 golden 请求体 | `src/shared/model-contracts.ts`、`src/main/providers/__tests__/golden-bodies.test.ts`、`src/main/__tests__/capability-audit.test.ts` |
| 02 | 本地可信适配器 registry、esbuild 构建、utilityProcess 热重载、设置页管理 | `src/main/local-adapters/`、`src/shared/local-adapter.ts`、`SettingsPanel` |
| 02 | L4 sidecar（OpenAI / http-template）健康检查、版本与日志 | `src/main/local-adapters/registry.ts`、`docs/local-adapters.md` |
| 02 | http-template 条件字段、$map、状态/错误映射、多结果、HMAC 签名、显式 multipart、同步结果 | `src/main/providers/http-template.ts`、`http-template-dsl.test.ts` |
| 02 | 输出能力解析：比例/档位/像素映射、最近值、提示词兜底、首帧强制自适应；Seedream 1K·16:9 → 1424×800；生成前静默解析，不改原始请求；计划构建已拆到 `main/generation/plan.ts`；配置页直接编辑参数并自动推导 `profileOverrides`；请求预览与免费/付费测试入口已从配置页移除，Agent `provider_request_preview` / `provider_logs` 保留；新增 provider_inspect / provider_request_preview / provider_logs / provider_repair_request / provider_plugin_reload | `src/shared/output/`、`request-preview.ts`、`src/main/generation/plan.ts`、`src/main/engine/start-generation.ts`、`src/main/ipc/generate.ts`、`src/main/providers/request-capture.ts`、`src/main/local-adapters/host.ts`、`host-process.ts`、`node-http-capture.ts`、`proxy-fetch.ts`、`src/main/settings/model-migration.ts`、`src/main/agent/tools/provider.ts`、`src/main/agent/provider-tools.ts`、`ModelConfigDialog.tsx`、`preset-diff.ts`、`output-resolver.test.ts`、`plan.test.ts`、`request-preview.test.ts`、`preset-diff.test.ts`、`request-capture.test.ts`、`proxy-fetch.test.ts`、`node-http-capture.test.ts`、`model-migration.test.ts`、`provider-tools.test.ts` |
| 02 | 上游能力错误分类与一键修正：parameter/size/ratio/mode/auth/quota；安全补丁写入 profileOverrides；本地适配器只提示；`validateOutputContract` 接入审计脚本 | `src/shared/output/profile-error.ts`、`validation.ts`、`NodeErrorPanel.tsx`、`CineNodeView.tsx`、`output-profile-error.test.ts`、`output-validation.test.ts` |
| 02 | 9 个 P0 协议修正：OpenAI 图像质量/数量/尺寸、Vidu 四端点、Wan media[]/audio、百度蒸汽机 content[]、智谱 baseUrl/首尾帧/GLM 异步、Seedream 5.0 ID、Runway ratio/duration、Luma agents v1、Ideogram 4.6 v2 | `src/shared/protocol-templates.ts`、`protocol-templates.test.ts`、`src/main/providers/kling.ts` |
| 02 | P1/P2 长尾图像协议：Kling Image 4.0（`kling-image`，contents/settings、/tasks）、MiniMax H3-Image（`minimax-image` 同步）、百度 Air-Image（`baidu-image`，10 固定 size）、混元 Hy-Image 3.5（TokenHub）、Stability SD3.5（multipart + JSON base64，`outputMime`）、Gemini 3 Pro/3.1、Qwen 3.0 Pro/2.5、FLUX.2 Pro、FLUX 3 Image、Seedance 2.0、Wan 2.5 T2V/I2V、Kling 2.6、Runway Gen-4 Turbo、Luma Ray 2 旧版、混元视频 1.5、Moss SFT、Agnes 2.5、CogVideoX-3/CogView-3-Flash、Ideogram 4.5/4.0、Recraft V4、Leonardo Phoenix、Pika 2.5、Firefly Image 5；自定义 socket 连接级捕获 | `src/shared/provider-schema.ts`、`protocol-templates.ts`、`src/main/providers/kling.ts`、`flux.ts`、`http-template.ts`、`preset-variants.test.ts`、`kling.test.ts`、`http-template-dsl.test.ts` |
| 02 | 音频 P0：`audio.scene` 能力；Seed Audio 1.5（content[].role、无 duration、≤6min）、Seed TTS 3.0（X-Api-Key、JSONL、无 wav）、豆包音乐 v5（GenSong/GenBGM、AK/SK、QuerySong） | `src/main/providers/volcengine-audio.ts`、`volcengine-tts.ts`、`volcengine-music.ts`、`volcengine-audio.test.ts` |
| 02 | Google P0：Nano Banana 2.1（generateContent、imageConfig、14 比例）与 Veo 3.1（Vertex predictLongRunning / fetchPredictOperation、首尾帧 base64、4/6/8s、16:9/9:16、4K） | `src/main/providers/google.ts`、`google.test.ts` |
| 02 | Grok P1：Imagine Image 2.0（aspect_ratio + 1k/1.5k/2k + n≤10）与 Video 1.5 / Lite（request_id 轮询、首尾帧、reference_images、1–15s、480p–1080p） | `src/main/providers/xai.ts`、`xai.test.ts` |
| 02 | Recraft V4.1（4 个变体、ratio size、b64_json、矢量 SVG）与 FLUX 3.1（aspect_ratio + resolution / width-height、polling_url、最多 10 参考图） | `src/main/providers/recraft.ts`、`flux.ts`、`recraft-flux.test.ts` |
| 02 | FLUX 3 Video（无 3.1 Video）：/v1/flux-3-video、t2v/i2v keyframes、5–20s、hd–uhd、polling_url | `src/main/providers/flux.ts`、`recraft-flux.test.ts` |
| 02 | Gemini Omni 1.2 Flash：Interactions API、3–15s、360p–4K、首帧/参考图、inline 视频与轮询 | `src/main/providers/google.ts`、`google.test.ts` |
| 02 | ElevenLabs P1：TTS（v4/v4 turbo/v3/multilingual/flash）、Music v2.5、SFX v3、Dubbing v2（project→language→lossless_audio） | `src/main/providers/elevenlabs.ts`、`elevenlabs.test.ts` |
| 02 | Google 音频 P1：Gemini 3.8 Flash TTS（generateContent、AUDIO、WAV）与 Lyria 3（Interactions、clip 30s / pro 184s、MP3） | `src/main/providers/google.ts`、`google.test.ts` |
| 02 | Cartesia Sonic 3.6（/tts/bytes）、Fish S3 Pro（/v1/tts，model 头）、Stable Audio 3（multipart 202 + results 轮询） | `src/main/providers/cartesia.ts`、`fish-audio.ts`、`stability-audio.ts`、`cartesia-fish-stability.test.ts` |
| 02 | Suno 第三方实验：TTAPI /suno/v1/music + /suno/v2/fetch、chirp-v6 三档、low confidence、UI 标「第三方实验」 | `src/main/providers/suno.ts`、`suno.test.ts` |
| 02 | 视觉增强：抠像、视频抠像、智能去字幕走本地 LaMa；视频抠像在节点原位选择自动/框选（框外透明）；主体消除走云端视频编辑（Kling 3.0 Omni / Seedance 2.5），主体图作为参考图，源视频经云端存储上传；主体编辑在视频节点上直接框选（复用节点播放器），提交后自动删除源视频；本地 LaMa 保留给字幕擦除与图片局部修复 | `src/main/media/vision.ts`、`src/main/media/subtitle-detect.ts`、`src/main/storage/s3.ts`、`src/main/providers/kling.ts`、`src/renderer/src/canvas/nodes/InlineMattingEditor.tsx`、`SubjectEditOverlay.tsx`、`subject-edit-run.ts` |
| 02 | 扩图走配置图片模型的图生图：精确优先，无精确选项时自动选最接近尺寸；完全无法控制比例的模型置灰 | `src/shared/outpaint.ts`、`src/renderer/src/canvas/nodes/AiOperationDialog.tsx`、`NodeToolbar.tsx` |
| 02 | 本地人声/背景音分离：Demucs htdemucs、视频/音频源、无声视频 + 音频输出、FIFO 任务与取消；真实素材听感待验收 | `src/main/media/stems.ts`、`src/main/media/stem-tasks.ts`、`resources/stem-worker/worker.py` |
| 03 | 时间线、剪辑、转场、关键帧、字幕、音频 | `src/main/timeline/`、`src/shared/timeline-*` |
| 04 | StageDoc、机位、镜头、关键帧、Hermite 插值 | `src/shared/stage-schema.ts`、`stage-timeline.ts` |
| 04 | 语义镜头求解（单/双/群、过肩、不越轴） | `src/shared/stage-shot-intent.ts` |
| 04 | 整片时间线与镜头重叠/优先级 | `src/shared/stage-program.ts`、`stage-program.test.ts` |
| 04 | 整片播放与整片导出 | `stageStore`、`src/main/stage/export.ts` |
| 04 | 每镜白模片段 | `StageExportItems.clips`、`export.ts` |
| 04 | 每镜片段/分镜图/鸟瞰/镜头表/脚本（Agent 显式 `items` 可用，UI 不暴露） | `src/shared/stage-shot-list.ts`、`export.ts` |
| 04 | 光照预设（数量以 `stage-lighting.ts` 为准） | `src/shared/stage-lighting.ts`、`StageWindow` |
| 04 | 雨天/雪天粒子效果（视口实时 + 导出逐帧） | `src/shared/stage-lighting.ts`、`src/renderer/src/stage/stage-weather.ts` |
| 04 | 关节骨架与动作（数量以 `stage-motions.ts` 为准） | `src/shared/stage-motions.ts`、`stage-figure.ts` |
| 04 | 自动分镜与按对白分镜 | `stage-auto-coverage.ts`、`stage-dialogue.ts` |
| 04 | 单镜预演导出与截图回画布 | `src/main/stage/export.ts`、`StageWindow.tsx` |
| 04 | 分镜表 → 场组布局：剧本 → 分镜 → 场组从左到右排列，场组之间纵向堆叠；组内导演台与镜单元、关键帧与视频槽位均不重叠 | `src/shared/pipeline-layout.ts`、`pipeline-layout.test.ts` |
| 04 | 分镜表 → 导演台 StageDoc：场景主体占位、机位、语义镜头、相机轨迹 | `src/shared/stage-from-shotplan.ts`、`stage-from-shotplan.test.ts` |
| 04 | 预演时间区间导出：`startMs/endMs`，单镜相对镜头、整片相对成片时间线 | `src/main/stage/export.ts`、`src/shared/ipc-contract.ts` |
| 04 | 生成方式推断：复杂运镜→PREVIS、台词/近景→I2V、多角色→多参考、空镜→T2V；分镜表第十列可覆盖 | `src/shared/shotplan-mode.ts`、`shotplan-mode.test.ts` |
| 04 | 生成单元合并：同场连续短镜合并到模型下限，关键镜单独成单元，记录 `trimToMs` | `src/shared/shotplan-units.ts`、`shotplan-units.test.ts` |
| 06 | 预演编排 Agent 工具：`pipeline_get/plan/run`、`shotplan_get/to_stage` | `src/main/agent/tools/pipeline.ts`、`src/renderer/src/agent/pipelineBridge.ts` |
| 04 | 尾帧连续性：源视频完成后自动抽尾帧、建/更新「尾帧」image 节点、连到目标视频首帧、目标标记待更新 | `src/renderer/src/canvas/tail-frame.ts`、`stores/generation.ts` |
| 04 | 预演参考三模式：`reference-video` 连导演台、`first-frame` 抽预演首帧、`camera-only` 只留提示词 | `pipelineBridge.ts`、`preview-runner.ts` |
| 06 | 剧本转分镜骨架、分镜转提示词任务、按分镜组装时间线、文档类型设置与剧本/分镜写回 | `src/renderer/src/agent/pipelineBridge.ts`、`tools/pipeline.ts` |
| 06 | 剧本标准化：`story_standardize` 两阶段确认、标准格式校验、原文备份与恢复 | `pipelineBridge.ts`、`tools/pipeline.ts` |
| 06 | 流水线重试幂等：`updateNodeData` 支持全部画布节点类型，group/stage/video 都带 `pipelinePlan` 元数据，`pipeline_retry` 跳过已落地 change | `canvas-commands.ts`、`pipeline-retry.ts`、`pipelineBridge.ts` |
| 06 | 重跑布局保留位置：`pipeline_run` 默认按 changeId 跳过已创建节点（`force=true` 才重建），用户拖动后的 stage/video 位置不变 | `pipeline-retry.ts`、`pipelineBridge.ts`、`tools/pipeline.ts` |
| 06 | 场/镜聚焦：`pipeline_focus` 按 sceneId 定位场组，按 shotId 定位视频节点；子节点用绝对坐标 `setCenter`，场组按尺寸自动退远、单镜保持 2 倍 | `pipelineBridge.ts`、`tools/pipeline.ts`、`stores/ui.ts`、`Canvas.tsx` |
| 07 | 流水线元数据持久化：cine/stage/group 的 `doc`、`pipelinePlan`、`pipelineEdgeChanges`、生成单元字段不再被项目 schema 剥离 | `project-schema.ts`、`project-schema.test.ts` |
| 02 | Agnes Video 2.5 Flash：keyframe 模式不发送 `aspect_ratio`，避免服务端 400；`generation_batch` 按分镜时长传 `duration` | `providers/agnes.ts`、`agnes.test.ts`、`pipelineBridge.ts` |
| 06 | 技能用途分类：上传时选编剧/导演/提示词，按项目 > 全局 > 内置解析 | `src/shared/pipeline-skills.ts`、`SkillImportDialog.tsx` |
| 04 | 预演切片缓存：StageDoc 哈希 + 每镜时间区间，未变时复用预演视频，变化时返回失效镜头；导出视频连到对应 PREVIS 视频节点并写 `previsRef` | `src/renderer/src/stage/previs-cache.ts`、`pipelineBridge.ts` |
| 04 | 视频等待状态：有上游尾帧依赖的新视频标 waiting，上游完成自动清除 | `canvas-schema.ts`、`pipelineBridge.ts`、`tail-frame.ts` |
| 01 | 分镜表行级双击定位：双击分镜表 Markdown 表格行，直接定位对应视频节点；双击非行区域打开镜头列表 | `CineNodeView.tsx`、`ShotplanLocatorDialog.tsx` |
| 06 | 批量生成授权提交：`generation_batch` 默认只列清单，`submit=true` 才提交；MCP 默认拒绝，需在设置中开启「允许外部 Agent 提交生成」 | `pipelineBridge.ts`、`tools/pipeline.ts`、`write-runner.ts` |
| 06 | 计划真实取消：运行中的计划可被 `pipeline_cancel` 中断并返回剩余变更 | `pipelineBridge.ts` |
| 06 | 官方三棒角色映射：`pipeline-roles.json` 让内置技能自动进入流水线 | `resources/skills/pipeline-roles.json`、`skills-admin.ts` |
| 06 | CineBot 流水线意图分流：明确指令在同一轮内 `pipeline_plan` → `pipeline_run`（强确认后直接建架子）；模糊意图只读状态并询问范围；节点「确认」徽标等同对话确认 | `src/main/agent/pi/prompt.ts`、`tools/pipeline.ts` |
| 05 | 拉片洞察：剧情结构 / 情绪曲线 / 宏观分析自动生成三个文本节点，纵向 1 列打组；CineBot 可读取与创建 | `stores/film-study.ts`、`agent/tools/film.ts` |
| 05 | 切镜/转场、首中尾帧、逐镜理解、取证与复核、分场（模型选代表镜）、风格、镜头四节点（首/尾/视频/文本）、分镜表、两步拉片流程、音频三按钮（整轨/人声/背景音）；音轨转录词级时间并入镜头台词、提示词兜底拼装、拉片卡完整度预检、音效峰值事件；分镜表为文本节点，所有文本节点可下载 Markdown；需要配置支持图片输入的视觉模型，未配置时不能开始拉片 | `src/main/film-study/`、`stores/film-study.ts`、`StudyNodeCard.tsx`、`assets.ts` |
| 06 | CineBot 工具、生成提案、会话、技能 | `src/main/agent/` |
| 06 | 技能文件夹/ZIP 导入、SKILL.md 校验、卡片启用开关 | `src/main/agent/skills-import.ts`、`SkillsSection.tsx`、`SkillImportDialog.tsx` |
| 06 | 本地可信适配器 MCP server（HTTP + stdio）、认证与工具（数量见 `_generated.md`） | `src/main/mcp/`、`docs/mcp.md` |
| 06 | MCP 工具从 `AGENT_TOOLS` 投影，工具名与 CineBot 统一 | `src/main/mcp/auto-tools.ts`、`src/shared/agent-tools.ts` |
| 06 | MCP 项目/适配器/工作台打开等 专属工具（数量见 `_generated.md`） | `src/main/mcp/exclusive-tools.ts`、`src/main/mcp/write-runner.ts` |
| 06 | MCP 写工具分级：高影响流水线写工具默认 `pending_confirmation`，生成类工具默认 `disabled`；只读模式优先；生成开关可在设置页开启 | `src/main/mcp/write-runner.ts`、`auto-tools.ts`、`McpSettingsSection.tsx` |
| 06 | MCP 独立 scope：`allowAnyNode` 不依赖画布选中节点 | `src/shared/agent.ts`、`src/renderer/src/mcp/commandBridge.ts` |
| 06 | 四个 bridge 改为 handler 表，仅保留少量 `call.name ===` 兼容分支 | `src/renderer/src/agent/canvasBridge.ts`、`timelineBridge.ts`、`stageBridge.ts`、`filmBridge.ts` |
| 02 | 提示词模板与风格库工具：`preset_*` / `style_*` 读写 | `src/main/agent/tools/library.ts`、`src/main/agent/main-tools.ts` |
| 02 | 素材入库与人声/背景音分离 Agent 工具 | `src/main/agent/tools/media.ts`、`src/main/agent/main-tools.ts` |
| 03 | 剪辑室字幕文件导出 Agent 工具 | `src/main/agent/tools/timeline.ts`、`src/renderer/src/agent/timelineBridge.ts` |
| 04 | 导演台截图回画布 Agent 工具 | `src/main/agent/tools/stage.ts`、`src/renderer/src/agent/stageBridge.ts` |
| 06 | 技能管理 Agent 工具：启用/禁用、创建、导入 SKILL.md | `src/main/agent/tools/skill-admin.ts`、`src/main/agent/main-tools.ts` |
| 06 | 项目管理 Agent 工具：创建/打开/导出 | `src/main/agent/tools/project.ts`、`src/renderer/src/agent/projectBridge.ts` |
| 06 | 同步 CRUD 命令映射 `toCommands` | `src/shared/agent-commands.ts`、`src/renderer/src/agent/canvasBridge.ts` |
| 06 | 统一工具入口 `commandHandlers` | `src/renderer/src/agent/commandHandlers.ts` |
| 06 | 长任务 handler 白名单校验 | `handler-allowlist.json`、`scripts/check-agent-coverage.mjs` |
| 06 | MCP 设置页工具清单：中文标题、悬浮代码名、搜索与只读/写/危险筛选、危险项红色 | `src/renderer/src/panels/McpSettingsSection.tsx` |
| 06 | Agent 能力覆盖率校验：工具声明、handler、MCP 元数据 | `scripts/check-agent-coverage.mjs`、`agent-coverage-exempt.json` |
| 06 | MCP 时间线/导演台/拉片工具复用 CineBot 执行器 | `src/main/mcp/auto-tools.ts`、`src/renderer/src/agent/timelineBridge.ts`、`stageBridge.ts`、`filmBridge.ts` |
| 07 | IPC、preload、设置、素材库、安全、更新 | `src/main/ipc/`、`src/preload/` |
| 07 | 版本更新内容：CHANGELOG 当前版本段落写入 `latest*.yml` 和 GitHub Release，设置页 Markdown 展示 | `scripts/changelog.mjs`、`scripts/release-notes.mjs`、`electron-builder*.yml`、`SettingsPanel.tsx` |
| 07 | 模型配置弹窗保存直接写入 models.json；Agent pending 自动应用 | `SettingsPanel.tsx`、`src/main/settings/models-watch.ts` |
| 07 | 资产库根目录迁移：预检、复制、校验、切换，旧目录移入回收站，进度与取消 | `src/main/library/migrate-root.ts`、`LibraryMigrateDialog.tsx` |
| 07 | 生成完成系统通知（主进程 Notification + 品牌图标，点击聚焦窗口） | `src/main/ipc/index.ts`、`src/renderer/src/stores/generation.ts` |
| 10 | 通用 UI 组件库、设置/素材库面板、主题 | `src/renderer/src/components/ui/`、`panels/` |
| 10 | 设置页 9 分区、旧深链接别名、快捷键自定义、技能全部显示、导入与卡片启用开关 | `SettingsPanel.tsx`、`ShortcutsSettingsSection.tsx`、`SkillsSection.tsx`、`SkillImportDialog.tsx` |
| 02 | 官方/自定义风格库（官方风格（数量以 `styles.json` 为准，当前 75 个））：按输入框居中的 620×480 浮窗、一行 8 列小封面、分类浏览、单击即应用并关闭、单选胶囊（内联提示词首行、× 角标）；资产库“风格”与风格库同源展示；已补齐 40 种 AI 画风中的 32 个新增风格 | `src/main/library/styles.ts`、`docs/style-library/styles.json`、`src/shared/style-schema.ts`、`style-prompt.ts`、`StyleLibraryDialog.tsx`、`PromptBar.tsx`、`LibraryWindow.tsx`、`StyleFolderGrid.tsx`、`style-prompt.test.ts` |
| 02 | 动作姿势库：Shisei 线稿（CC0，std+upper+sexy，231 组 / 1,011 视角，不含 duo）、动作姿势库浮窗、多选 @ 引用、参考图槽位、生成前移除 @ 标记、用户多视角组 CRUD、official/global 引用、视频全能参考、Agent pose_*、导出可选打包姿势图、卡片式网格与二级分类筛选、胶囊背景外扩、视角点加大、名称与视角分隔符统一为全角、新建表单三列、官方分类只读与自定义分类 CRUD（分类元数据不映射物理目录）、分类弹窗控件统一 28px 高、自定义分类横向排列且关闭在最右、资产库特殊库只展示一级入口、目录计数固定列对齐 | `docs/pose-library/poses.json`、`src/shared/pose-schema.ts`、`pose-mention.ts`、`src/main/library/poses.ts`、`PoseLibraryDialog.tsx`、`PoseForm.tsx`、`PoseFolderGrid.tsx`、`PoseCategoryDialog.tsx`、`PromptBar.tsx`、`agent/tools/library.ts`、`official-poses.test.ts` |
| 02 | 预设提示词：按输入框居中的 620×480 浮窗、三列卡片（标题行操作 + 全文预览）、名称胶囊任意位置插入、发送原位展开、风格置顶；胶囊宽度对齐占位、绿色无图标、连续插入不重叠；资产库“使用”插入正文；官方预设「画面去脏」只读，不可修改删除 | `docs/prompt-library/presets.json`、`src/main/library/templates.ts`、`src/shared/prompt-preset.ts`、`PresetPromptDialog.tsx`、`PromptBar.tsx`、`promptbar-model.tsx`、`LibraryWindow.tsx`、`prompt-preset.test.ts` |
| 02 | 资产库提示词卡片：按钮行统一 28px、卡片等高、新建入口位于面包屑右侧；官方项隐藏编辑/删除并显示「官方」徽标 | `TemplateGrid.tsx`、`LibraryWindow.tsx` |
| 10 | 官方社群：关于与更新页展示 QQ 群（群号可复制）、飞书交流群与 Discord 社区（可打开/复制链接） | `SettingsPanel.tsx`、`src/shared/community.ts`、`src/main/ipc/index.ts` |
| 02 | 模型配置引导：无模型时优先引导下载 model-config Skill，交给外部 Agent 生成 models.json；手动配置保留 | `SettingsPanel.tsx`、`src/main/settings/model-skill.ts`、`resources/model-config-skill/SKILL.md` |
| 02 | 工作流模板：保存画布子图为资产库 `工作流/` 目录包；本地上传/生成节点转 `workflowSlot` 占位；导演台文档打包，拉片/剪辑室占位；支持重命名、删除、更新、导入导出 zip；`modelKey`/`params` 按节点持久化 | `src/main/workflows/`、`src/main/library/workflows.ts`、`src/shared/workflow-schema.ts`、`WorkflowSaveDialog.tsx`、`WorkflowGrid.tsx`、`PromptBar.tsx` |
| 07 | 关闭确认（后台运行/退出）、系统托盘品牌 logo 与 Electron 原生右键菜单；保存失败拦截、「不再提示」仅记忆后台运行 | `src/main/tray/`、`src/renderer/src/App.tsx`、`CloseConfirmDialog.tsx`、`preferences.ts` |
| 04 | GLB 导入与真实模型渲染（视口 + 导出等待加载），失败回退 wireframe | `src/main/ipc/scene.ts`、`src/renderer/src/stage/stage-scene.ts`、`stage-render.ts` |
| 04 | 预演导出回画布：单镜标题为镜头名、整片为「<导演台名> · 成片」，不自动成组，不生成结构 JSON/提示词节点 | `src/renderer/src/stage/preview-runner.ts`、`src/main/stage/export.ts` |
| 02 | model 资产入库到 `assets/model/`，支持 `.glb` / `.gltf` | `src/main/assets/ingest.ts`、`src/main/ipc/scene.ts` |
| 02 | 图片数量批量：供应商一次只返回一张时由客户端补发单张请求凑足所选张数，共用取消信号与按张数映射的进度 | `src/main/engine/start-generation.ts`、`start-generation.test.ts` |
| 06 | 对话式白模预演编排：动作轨工具、批量计划确认、previs Skill SOP | `resources/skills/stage-previs/SKILL.md`、`src/main/agent/tools/stage.ts`、`stageBridge.ts` |
| 06 | 导演台上下文一致性：每轮精简快照 + `stage_get` 摘要扩展 + 写前软提示 | `src/shared/stage-snapshot.ts`、`pi/prompt.ts`、`pi/tools.ts`、`stageBridge.ts` |
| 04 | 手绘路径与运镜：自由曲线、相机/对象/跟随路径、Line2 3D 显示、控制点拖拽/Alt 高度、时间关键帧/速度曲线、手动关键帧保留 | `src/shared/stage-paths.ts`、`src/renderer/src/stage/StageWindow.tsx`、`StageViewport.tsx`、`StagePathInspector.tsx` |
| 04 | 参考图上传与连线：本地图片写入项目资产、创建 image 节点、图片→导演台连线、替换旧入边 | `src/renderer/src/stage/StageWindow.tsx`、`stores/canvas/slices/assets.ts`、`graph.ts` |
| 04 | 机位可视化摆位：导演视角拖机身改位置、拖注视点手柄改朝向（Alt 改高度）；选中机位不再强制切机位视角，列表双击预览画面 | `src/renderer/src/stage/StageViewport.tsx`、`stageStore.ts`、`StageWindow.tsx`、`StageInspector.tsx` |
| 04 | 新手三步向导：空场景浮层引导选起点、加人物、一键分镜；节奏三档与单人/双人/群戏预设复用自动分镜；语义术语面板折叠为高级设置 | `src/renderer/src/stage/StageBeginnerGuide.tsx`、`StageWindow.tsx`、`ShotInspector.tsx`、`StageTimeline.tsx` |
| 04 | 出片闭环增强：导出 toast 带「查看节点」定位、导出前渲染耗时提示、超 5 分钟确认与超 30 分钟拦截、UI/Agent 共用单导出锁 | `src/renderer/src/stage/StageWindow.tsx`、`stores/ui.ts`、`components/Toast.tsx`、`agent/stageBridge.ts` |
| 10 | 全屏面板顶部 40px 拖拽区：导演台、剪辑室、设置、项目中心、节点搜索、快捷键、历史与 Dialog | `WindowDragStrip.tsx`、`StageWindow.tsx`、`StudioWindow.tsx` |
| 01 | 表情调整覆盖层：5×5 情绪盘、本地人脸检测（MediaPipe BlazeFace worker，WASM 从 npm 包内、模型与 3D 头 glb 从本地 assets 以 Vite `?url` 引入）、人脸框选与蒙版、3D 头预览 | `src/renderer/src/canvas/emotion/face-detector.worker.ts`、`face-detection.ts`、`EmotionHeadPreview.tsx`、`assets/` |

## 部分实现（别当已完成）

| 模块 | 能力 | 现状 | 证据 |
|---|---|---|---|
| 02 | 图层分离：模型 `layer` 分层 + 本地图层合成 | P0–P6 已实施：节点内框选（工具栏/PromptBar 就地切换，提交后恢复）、四种输入、多选区（最多 4）、图层叠加、拖动/缩放、拖出/拖回、已分离放回、合并写回、对应 Agent 工具；P5 组件在线更新已发布（v0.5.6），详见下一行 | `src/renderer/src/canvas/nodes/LayerSplitOverlay.tsx`、`LayerEditorOverlay.tsx`、`layer-compose.ts`、`src/main/agent/tools/canvas.ts` |
| 02 | 节点内联操作编辑器 | 源内容操作（清单见 `node-operation-specs.ts`）已改为节点内 UI：裁剪、框选抠图、框选去字幕、画面裁切、扩图、重绘、擦除、元素编辑、打光、多角度、色彩校正、人像质感、片段截取、宫格切分、九宫格生成、深度动作捕捉、720 度全景图、画面推演；空模型显示去配置提示，面板内容滚动/按钮固定，提示词框完整边框；拖动隐藏浮层、媒体尺寸自愈完成；真实模型生成已用真实 Key 复测通过（用户确认 2026-12-02） | `NodeInlineEditorHost.tsx`、`InlinePromptEditor.tsx`、`InlineMaskEditor.tsx`、`InlineSphereEditor.tsx`、`InlineOutpaintEditor.tsx`、`InlineModelField.tsx`、`infrastructure.css`、`media-size.ts` |
| 02 | 图片/视频元素编辑统一：图片节点为「元素编辑」父项 + 悬浮二级菜单（元素替换/元素消除/元素修改），与视频节点一致；框选主体后裁出主体图，提示词按「图 1 中与图 N 相同的主体」做参考图匹配（Agnes 实测：用「图 N」和「移除」，不能用「参考图 N」「消除」），图片侧只发原图 + 框选裁图、不传 mask，替换图作为后续参考图；图片走 image.i2i（Data URI 参考图），视频走 Kling Omni / Seedance；旧蒙版入口保留为兼容别名 | `src/shared/subject-edit-prompt.ts`、`src/shared/generation.ts`、`src/renderer/src/canvas/nodes/ImageSubjectEditor.tsx`、`subject-edit-run.ts`、`SubjectEditOverlay.tsx`、`node-operations.ts`、`operation-model-guard.ts` |
| 02 | 组件在线更新 | 已完成（v0.5.6）：六组件 checkUpdates、24h 持久化缓存、启动后台检查、更新按钮/红点、任务占用阻断；四个组件 manifest 与 `vision-models` v2 已上传，隔离实例 v1→v2 更新跑通；修复 `portable` 平台校验 | `src/main/components/service.ts`、`src/main/components/manifest.ts`、`src/main/ipc/components.ts`、`src/renderer/src/panels/ComponentsSection.tsx`、`src/renderer/src/stores/components.ts` |
| 02 | 本地运行时组件平台矩阵 | 应用发布 Win x64 / macOS arm64 / macOS x64，组件需同矩阵；现 arm64 的 `depth-runtime` 与 `whisper-runtime` 已构建，x64 构建脚本与 CI 已补齐（Intel 的 torch 锁 2.2.2，arm64 保持 2.8.0）：`build-depth-runtime-macos.mjs`、`build-whisper-macos.mjs`、`build-depth-macos.yml` 支持 `CINELAB_MAC_ARCH=x64` | `scripts/build-depth-runtime-macos.mjs`、`scripts/build-whisper-macos.mjs`、`.github/workflows/build-depth-macos.yml` |
| 02 | 自动字幕模型 | 默认 Whisper large-v3-turbo q5_0（574 MB，MIT），whisper.cpp v1.7.6 直接支持；转录输出含词级时间（-ojf）供拉片与剪辑室共用；替换原 base（148 MB），组件页体积自动读取 manifest；已装 base 的老用户按旧版识别并提示更新（manifest v2），安装后自动删除旧 `ggml-base.bin` | `src/main/components/manifest.ts`、`src/main/components/installer.ts`、`src/main/components/service.ts`、`src/main/timeline/transcribe.ts` |
| 04 | 场景图 → 白膜 | VLM 解析已消费 sizeClass/facing/room/scale/pitch；深度校准未接，`depth` 默认为空 | `src/main/scene/analyze.ts`、`src/shared/stage-from-scene-build.ts` |
| 04 | 舞台对象资产 | 只有 human/box/sphere/plane/gltf/crowd；无家具/建筑/自然资产库 | `src/shared/scene-object-presets.ts` |

| 06 | Agent 运行时 v3（pi） | M1–M3 已接入动态 import、v2 会话、确认、撤销、自动续跑、前端新事件；M4 四空间回归通过（canvas/stage 真模型，timeline/film 桥接），正式 asar 已复测通过（用户确认 2026-12-02） | `src/main/agent/pi/` |
| 12 | 界面中英双语 | 全量完成：P0 基础设施、P1 壳层与设置、P2 画布与节点、P3 剪辑室与导演台、P4 节点操作 labelKey + CineBot + 内置内容、P5 英文 e2e 8 页面与 `check:i18n --strict`；561 处主进程裸 Error 已错误码化（仅剩 7 处取消语义），`errors` 拆为 `errors` + `errors-app`（21 namespace）；新建默认名称按当前语言生成，旧数据保留原名；资产库目录固定英文并自动迁移 | `src/shared/i18n/`、`src/main/i18n/`、`src/renderer/src/i18n/`、`scripts/check-i18n.mjs` |

## 仅文档 / 计划中

| 模块 | 能力 | 文档 | 状态 |
|---|---|---|---|
| 04 | 四视图、EDL | 同上 | 按需 |

## 维护规则

1. 能力状态变化时，只改本表，不改方案文档的「已实现」表述。
2. 新增能力：先有代码与测试，再标「已实现」；只有文档的标「仅文档」。
3. 删除能力：从本表移除，并在对应模块文档的「已知限制」里说明。
4. 每季度或每次发版核对一次；`docs/README.md` 的最后核对日期同步更新。
5. 文档漂移由 `check:docs` 自动核对（版本头、日期先后、MCP 工具数与 React Flow 版本断言、`AGENTS.md` 路径）；能力文档新鲜度由 `check:doc-freshness --strict` 阻断；模块归属单一真相源为 `scripts/code-map-modules.json`。
