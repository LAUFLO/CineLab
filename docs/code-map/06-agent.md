# 06 CineBot 与 Agent

日期：2026-11-30
状态：现行
适用版本：v0.7.2
最后核对：2026-12-15

## 这个模块负责什么

CineBot 会话、工具注册与执行、生成提案、技能、能力审计。

## 不负责什么

- 不做具体生成逻辑（见 02）。
- 不做画布/导演台/时间线的具体命令实现（见 01/03/04），只调用它们的工具。

## 角色与权限

| 类型 | 取值 |
|---|---|
| `AgentProfileId` | `canvas`、`clip`、`film`、`stage` |
| `AgentPermissionMode` | `read-only`、`current`、`full-access` |
| `AgentScope` | 项目路径、画布 id、选中节点、生成模型、时间线 id、剪辑节点 id、选中片段、播放头 |

工具按 profile 与 mode 过滤：`filterAgentTools(AGENTS_TOOLS, profile, mode)` → `toModelTools`。

## MCP server

外部 Agent 通过 `src/main/mcp/` 连接 CineLab：内置 Streamable HTTP server（`127.0.0.1` + Bearer token），以及 stdio 桥接进程。MCP 不再手写工具注册：`auto-tools.ts` 遍历 `AGENT_TOOLS`，按每个工具的 `mcp` 元数据投影工具（数量见 `_generated.md`），再合并 8 个专属工具（项目、适配器、打开剪辑室/导演台、生成提交）。工具名与 CineBot 一致；参数直接使用 `AgentToolDefinition.parameters` 的 JSON Schema，低层 `Server` 注册 `tools/list` 与 `tools/call`，`schema-validate.ts` 做轻量预校验。写操作按工具分级：`mcp.confirm` 标记的高影响工具默认返回 `pending_confirmation`，生成类工具默认 `disabled`，其余写工具直接执行；只读模式优先。配置与安全说明见 `docs/mcp.md`。

## 工具分组

`src/main/agent/tools/index.ts` 聚合 13 组（完整清单见 `_generated.md`）：

| 组 | 文件 | 负责 |
|---|---|---|
| 画布 | `canvas.ts` | 节点、连线、文本、分组、节点操作、拉片 |
| 生成 | `generation.ts` | 生成目录、生成提案、模型选择 |
| 导演台 | `stage.ts` | 对象、机位、镜头、语义镜头、世界、场景图、预演导出 |
| 流水线 | `pipeline.ts` | 分镜表读取、场组/导演台/视频占位编排、分镜转 StageDoc、按生成方式展开关键帧/预演节点链、剧本转分镜骨架、分镜转提示词任务、按分镜组装时间线 |
| 时间线 | `timeline.ts` | 片段、轨道、字幕、导出、节拍 |
| 拉片 | `film.ts` | 拉片读取、自动拉片、导出 |
| 能力 | `capability.ts` | 能力目录、模型能力查询 |
| 技能 | `skills.ts` | 技能列表、读取、执行 |

工具确认由 `toolConfirmationReason` 统一判断，例如删除片段、删除静音、导出成片、删除节点/连线、覆盖文本、节点操作、删除导演台对象、执行流水线计划、分镜转导演台等。完整清单见 [_generated.md](_generated.md) 与 `docs/agent-capabilities.md`。

## 运行时

桌面端 CineBot 使用 `src/main/agent/pi/runtime.ts`（pi-coding-agent）：

- 单轮工具调用不设次数上限，直到模型不再调用工具或用户取消；
- 默认工具超时 `TOOL_TIMEOUT_MS = 30_000`；
- 长任务单独放宽：字幕/静音/分镜/节拍 5–15 分钟，导出/自动拉片/节点操作 30 分钟；
- 主进程通过 `pi/loader.ts` 动态 import ESM-only 的 pi-coding-agent；
- `pi/runtime.ts` 用 `createAgentSession` 创建会话，保留 `startTurn/cancelTurn/resolve*` API；
- `pi/model-runtime.ts` 自定义 `streamSimple`，复用 `httpFetch`；
- `pi/session.ts` 只读写 `.cinelab/agent/sessions/v2`，`pi/session-lock.ts` 提供单写者锁；
- `pi/tools.ts` 用 `Type.Unsafe` 把已注册工具转成 `customTools`；
- 权限和确认规则仍由 CineLab 拥有，extension `tool_call` 内联在 `pi/runtime.ts`；
- 工具执行成功后，`pi/runtime.ts` 会把 `change.createdNodeIds` 同步进当前回合 scope，保证同一轮内可继续修改、连接或对新建节点登记提案；

执行路径有两条：

1. **主进程工具**：`main-tools.ts` 直接查目录、发请求、读项目文件；
2. **渲染进程操作**：通过 `AgentApi.toolResult` 与五个 bridge（`canvasBridge`、`filmBridge`、`stageBridge`、`timelineBridge`、`pipelineBridge`）把工具调用落到对应 store/UI。

## 生成提案

`AgentProposal`：`id`、`sessionId`、`turnId`、`status`、`request: GenerateRequest`、`outputTarget`（`version` / `new-node`）、`nodeTitle`、`modelName`、`capability`、`count`、`createdAt/expiresAt`、`submittedAt`、`runId`、`error`。

- 存储：`.cinelab/agent/proposals`；
- 生命周期：`pending` → `submitting` → 提交到 `generationQueue`；过期由 `isProposalExpired` 判断；
- `new-node` 提案会在画布上创建占位节点并连线，结果写回新节点；`version` 提案写回当前节点版本栈；
- 提案把「模型/能力/参数」在主进程补全，渲染进程只提交草稿（`AgentProposalDraft`）。

## 会话与压缩

- 目录：`.cinelab/agent/sessions/v2/`（pi 运行时会话）；
- `session.ts` 负责创建、加载、追加消息、标题、快照；
- 上下文压缩由 pi 运行时内置处理，不再维护独立的压缩实现；
- 会话 id 形如 `main-<base36>-<uuid4>`，有长度与字符校验。

## 技能

- 来源：内置 `resources/skills`、全局 `userData/skills`、项目 `.cinelab/skills`；
- `skills.ts` 负责列表、读取、路径校验、大小限制；
- `skills-admin.ts` / `skills-config.ts` 负责安装、覆盖、启用状态；
- `skills-import.ts` 负责文件夹/ZIP 导入：SKILL.md 校验、文件白名单、冲突检测、原子替换；
- 设置页默认显示全部技能，卡片开关控制 `enabled`；禁用后 `listSkills`、`skill_read` 和 Agent 面板都不再返回；
- 技能可被 Agent 以 `skill` 工具调用，正文与引用文件分开读取。

## 能力审计

- `src/main/agent/capabilities/registry.ts` 从 `AGENT_TOOLS` 投影出 `AGENT_CAPABILITIES`，不重复维护执行逻辑；
- `src/main/__tests__/capability-audit.test.ts` 校验工具与能力注册的一致性；
- `docs/agent-capabilities.md` 与 `_generated.md` 的工具清单由 `check:docs` 对齐。

## 渲染进程

| 文件 | 作用 |
|---|---|
| `AgentPanel.tsx` | 对话、工具状态、提案卡片 |
| `agentStore.ts` | 消息、会话、提案、工具调用的前端状态 |
| `canvasBridge.ts` | 画布工具落到 canvas store，内部用 handler 表分发 |
| `filmBridge.ts` | 拉片工具落到 film-study store，内部用 handler 表分发 |
| `stageBridge.ts` | 导演台工具落到 stage store，内部用 handler 表分发 |
| `timelineBridge.ts` | 时间线工具落到 timeline store，内部用 handler 表分发 |

## 数据流

```
AgentPanel
  → window.api.agent.chat
  → runtime（主进程）
  → tool call
      ├─ main-tools（主进程直接执行）
      └─ 渲染进程 bridge（经 AgentApi.toolResult 回传）
  → tool result
  → 下一轮 / 最终回复
  → session JSONL
```

## 当前状态

移动端 Agent 经同一会话 API 完整对话（渲染侧 mobileBridge 命令桥，与 canvasBridge 同模式），未新增工具。
| 能力 | 状态 | 证据 |
|---|---|---|
| 工具注册、过滤、确认 | 已实现 | `tools/index.ts`、`tools.test.ts` |
| 会话读写、标题 | 已实现 | `session.ts`、`session.test.ts`（压缩由 pi 内置） |
| 生成提案 | 已实现 | `proposals.ts`、`proposals.test.ts` |
| 技能 | 已实现 | `skills.ts`、`skills-admin.ts`、`skills-import.ts`、`skills.test.ts`、`skills-import.test.ts` |
| 能力审计 | 已实现 | `capabilities/registry.ts`、`capability-audit.test.ts` |
| 四个 bridge | 已实现 | `src/renderer/src/agent/*Bridge.ts` |
| v3 运行时（pi） | 已实现 | `src/main/agent/pi/*`；M1–M3 已接入；M4 四空间回归通过（canvas/stage 真模型，timeline/film 桥接），正式 asar 已复测通过（用户确认 2026-12-02） |
| 对话式白模预演编排 | 已实现 | `resources/skills/stage-previs/SKILL.md`、`stage_set_action_track`、`stage_previs_plan` |
| 批量预演计划确认 | 已实现 | `stageBridge.ts` 经 `UIStore.requestConfirm` 展示计划全文，仅 Skill 批量流程使用 |
| 导演台上下文一致性 | 已实现 | `stage-snapshot.ts` 每轮精简快照、`stageContext()`、`stageSummary` 扩展、写工具前软提示 |
| 错误提示与重试 | 已实现 | `AgentPanel` 错误卡片保留模型厂商原文，按钮下置；`agentStore.retryLastTurn` 重新发送最后一轮 |
| 工具失败聚合 | 已实现 | `ThoughtGroup` 相邻同工具失败合并，原因限两行，失败项浅红底 |
| 自动字幕工具描述 | 已实现 | `timeline_auto_subtitles` 与 pi 提示同步 Whisper large-v3-turbo；仍要求先安装本地运行时与模型 | `src/main/agent/tools/timeline.ts`、`src/main/agent/pi/prompt.ts` |

## 已知限制

- 工具列表随代码变化，新增工具必须同步 `docs/agent-capabilities.md`，否则 `check:docs` 失败。
- 渲染进程 bridge 依赖对应界面/store 可用；自动化测试覆盖有限。
- 长任务有独立超时，导出/拉片可能等待数分钟。
- 提案结果写回依赖节点仍存在；删除源节点会使提案失效。
- v3 运行时的 thinking/compaction/retry/queue 事件已发送，但前端展示在 M3 接入。
- v1 会话只保留冷备，不在界面展示，也不读取。

## 常见改动入口

| 想改什么 | 先看 |
|---|---|
| 新增工具 | `src/main/agent/tools/*.ts` + `docs/agent-capabilities.md` |
| 工具确认规则 | `src/main/agent/tools/index.ts` 的 `toolConfirmationReason` |
| 运行时/超时 | `src/main/agent/pi/runtime.ts`、`pi/timeouts.ts` |
| 提案 | `src/main/agent/proposals.ts`、`src/shared/agent-proposal.ts` |
| 会话 | `src/main/agent/session.ts`、`pi/session.ts` |
| 技能 | `src/main/agent/skills.ts`、`skills-admin.ts` |
| 前端 | `src/renderer/src/agent/AgentPanel.tsx`、`agentStore.ts` |
| 能力审计 | `src/main/agent/capabilities/`、`src/main/__tests__/capability-audit.test.ts` |

## 文件与导出（自动生成）

<!-- AUTO:files:start -->
| 文件 | 行数 |
|---|---|
| `src/main/agent/__tests__/pipeline-roles.test.ts` | 25 |
| `src/main/agent/capabilities/registry.ts` | 22 |
| `src/main/agent/capabilities/types.ts` | 91 |
| `src/main/agent/main-tools.ts` | 903 |
| `src/main/agent/model.ts` | 279 |
| `src/main/agent/pi/events.ts` | 126 |
| `src/main/agent/pi/loader.ts` | 34 |
| `src/main/agent/pi/model-runtime.ts` | 725 |
| `src/main/agent/pi/permissions.ts` | 28 |
| `src/main/agent/pi/prompt.ts` | 168 |
| `src/main/agent/pi/resources.ts` | 41 |
| `src/main/agent/pi/runtime.ts` | 597 |
| `src/main/agent/pi/session-lock.ts` | 53 |
| `src/main/agent/pi/session.ts` | 245 |
| `src/main/agent/pi/timeouts.ts` | 20 |
| `src/main/agent/pi/tools.ts` | 142 |
| `src/main/agent/proposals.ts` | 508 |
| `src/main/agent/provider-tools.ts` | 193 |
| `src/main/agent/session.ts` | 9 |
| `src/main/agent/skills-admin.ts` | 642 |
| `src/main/agent/skills-config.ts` | 127 |
| `src/main/agent/skills-import.ts` | 485 |
| `src/main/agent/skills.ts` | 217 |
| `src/main/agent/tools/canvas.ts` | 744 |
| `src/main/agent/tools/capability.ts` | 137 |
| `src/main/agent/tools/errors.ts` | 11 |
| `src/main/agent/tools/film.ts` | 578 |
| `src/main/agent/tools/generation.ts` | 373 |
| `src/main/agent/tools/index.ts` | 196 |
| `src/main/agent/tools/library.ts` | 596 |
| `src/main/agent/tools/media.ts` | 78 |
| `src/main/agent/tools/palette.ts` | 121 |
| `src/main/agent/tools/pipeline.ts` | 757 |
| `src/main/agent/tools/project.ts` | 89 |
| `src/main/agent/tools/provider.ts` | 251 |
| `src/main/agent/tools/scope.ts` | 10 |
| `src/main/agent/tools/skill-admin.ts` | 131 |
| `src/main/agent/tools/skills.ts` | 98 |
| `src/main/agent/tools/stage.ts` | 1432 |
| `src/main/agent/tools/timeline.ts` | 1014 |
| `src/main/agent/tools/workflow.ts` | 104 |
| `src/main/mcp/auto-tools.ts` | 168 |
| `src/main/mcp/catalog.ts` | 11 |
| `src/main/mcp/config.ts` | 54 |
| `src/main/mcp/exclusive-tools.ts` | 243 |
| `src/main/mcp/schema-validate.ts` | 169 |
| `src/main/mcp/server.ts` | 228 |
| `src/main/mcp/stdio-bridge.ts` | 104 |
| `src/main/mcp/tool-types.ts` | 26 |
| `src/main/mcp/write-runner.ts` | 162 |
| `src/renderer/src/agent/AgentPanel.tsx` | 1329 |
| `src/renderer/src/agent/agentStore.ts` | 1297 |
| `src/renderer/src/agent/canvasBridge.ts` | 1487 |
| `src/renderer/src/agent/commandHandlers.ts` | 73 |
| `src/renderer/src/agent/filmBridge.ts` | 620 |
| `src/renderer/src/agent/mobileBridge.ts` | 144 |
| `src/renderer/src/agent/panel/ContextRing.tsx` | 55 |
| `src/renderer/src/agent/panel/MessageActions.tsx` | 33 |
| `src/renderer/src/agent/panel/MessageBubble.tsx` | 38 |
| `src/renderer/src/agent/panel/ProposalCard.tsx` | 172 |
| `src/renderer/src/agent/panel/ThoughtGroup.tsx` | 131 |
| `src/renderer/src/agent/panel/utils.tsx` | 156 |
| `src/renderer/src/agent/pipelineBridge.ts` | 2455 |
| `src/renderer/src/agent/projectBridge.ts` | 87 |
| `src/renderer/src/agent/stageBridge.ts` | 1077 |
| `src/renderer/src/agent/timelineBridge.ts` | 1093 |
| `src/renderer/src/mcp/commandBridge.ts` | 185 |
| `src/shared/agent-commands.ts` | 40 |
| `src/shared/agent-proposal.ts` | 140 |
| `src/shared/agent-tools.ts` | 76 |
| `src/shared/agent.ts` | 268 |
| `src/shared/capabilities.ts` | 460 |
| `src/shared/mcp-command.ts` | 14 |
| `src/shared/pipeline-retry.test.ts` | 161 |
| `src/shared/pipeline-retry.ts` | 69 |
| `src/shared/pipeline-skills.test.ts` | 51 |
| `src/shared/pipeline-skills.ts` | 46 |
| `src/shared/skills.ts` | 309 |
| `src/shared/stage-snapshot.ts` | 86 |
<!-- AUTO:files:end -->

<!-- AUTO:exports:start -->
| 文件 | 导出 |
|---|---|
| `src/main/agent/capabilities/registry.ts` | `AGENT_CAPABILITIES` |
| `src/main/agent/capabilities/types.ts` | `CapabilityConfirmation`、`AgentCapability`、`toAgentCapability`、`listAgentCapabilities`、`capabilitiesForProfile`、`capabilitySummary` |
| `src/main/agent/main-tools.ts` | `MainToolResult`、`executeMainTool` |
| `src/main/agent/model.ts` | `AgentRuntimeModel`、`AgentChatMessage`、`AgentChatResult`、`listAgentModels`、`listTextModels`、`resolveTextModel` |
| `src/main/agent/pi/events.ts` | `createAgentTurn`、`syncScopeWithChange`、`mergeChange`、`textOfContent`、`usageOf`、`looksLikePreamble` |
| `src/main/agent/pi/loader.ts` | `loadPiCodingAgent`、`loadPiAi` |
| `src/main/agent/pi/model-runtime.ts` | `PiModelHandle`、`createPiModelRuntime` |
| `src/main/agent/pi/permissions.ts` | `piPermissionBlock`、`piConfirmationReason` |
| `src/main/agent/pi/prompt.ts` | `systemPromptFor`、`stageContext`、`attachmentContext`、`referenceContext`、`generationModelsContext` |
| `src/main/agent/pi/resources.ts` | `PiResourceInput`、`createPiResourceLoader` |
| `src/main/agent/pi/runtime.ts` | `AgentTurnCallbacks`、`startTurn`、`cancelTurn`、`resolveToolResult`、`resolveConfirmation`、`getActiveTurnInfo` |
| `src/main/agent/pi/session-lock.ts` | `acquirePiSessionLock` |
| `src/main/agent/pi/session.ts` | `piSessionDirectory`、`createPiSessionId`、`findPiSessionPath`、`listPiSessions`、`createPiSession`、`openPiSessionManager`、`loadPiSession`、`renamePiSession`、`deletePiSession`、`compactPiSession` |
| `src/main/agent/pi/timeouts.ts` | `TOOL_TIMEOUT_MS`、`LONG_TOOL_TIMEOUTS`、`toolTimeoutMs` |
| `src/main/agent/pi/tools.ts` | `PiToolRuntime`、`createPiTools` |
| `src/main/agent/proposals.ts` | `setProposalChangeListener`、`proposalDirectory`、`createProposal`、`activeProposal`、`submitProposal`、`cancelProposal`、`deleteSessionProposals`、`updateProposalFromRun` |
| `src/main/agent/provider-tools.ts` | `ProviderInspectInput`、`ProviderPreviewInput`、`inspectProviderCatalog`、`providerRequestPreview`、`filterProviderLogLines` |
| `src/main/agent/session.ts` | `requireProjectRoot` |
| `src/main/agent/skills-admin.ts` | `isBinaryPath`、`skillScopeDirectory`、`listSkillAdmin`、`createSkill`、`saveSkill`、`deleteSkill`、`readSkillFile`、`listSkillFiles`、`importSkillFiles`、`removeSkillFile`、`cloneSkill`、`setSkillOverride`、`skillDirectoryFor`、`skillFileFor`、`ensureScopeDirectory` |
| `src/main/agent/skills-config.ts` | `SkillOverride`、`SkillOverrides`、`skillOverrideKey`、`loadSkillOverrides`、`saveSkillOverride`、`removeSkillOverride` |
| `src/main/agent/skills-import.ts` | `previewSkillImport`、`installSkillImport`、`discardSkillImport`、`cleanupStaleSkillImports` |
| `src/main/agent/skills.ts` | `SkillLocation`、`isWithin`、`builtinSkillsDirectory`、`globalSkillsDirectory`、`projectSkillsDirectory`、`skillLocations`、`readSkillManifest`、`listSkills`、`readSkill`、`skillCatalogPrompt` |
| `src/main/agent/tools/canvas.ts` | `CANVAS_TOOLS`、`validateCanvasToolArgs` |
| `src/main/agent/tools/capability.ts` | `CAPABILITY_TOOLS`、`validateCapabilityToolArgs` |
| `src/main/agent/tools/errors.ts` | `AgentToolError` |
| `src/main/agent/tools/film.ts` | `FILM_TOOLS`、`validateFilmToolArgs` |
| `src/main/agent/tools/generation.ts` | `GENERATION_TOOLS`、`validateGenerationToolArgs` |
| `src/main/agent/tools/index.ts` | `AGENT_TOOLS`、`getTool`、`toolConfirmationReason`、`assertToolAllowed` |
| `src/main/agent/tools/library.ts` | `LIBRARY_TOOLS` |
| `src/main/agent/tools/media.ts` | `MEDIA_TOOLS` |
| `src/main/agent/tools/palette.ts` | `PALETTE_TOOLS` |
| `src/main/agent/tools/pipeline.ts` | `PIPELINE_TOOLS`、`validatePipelineToolArgs` |
| `src/main/agent/tools/project.ts` | `PROJECT_TOOLS` |
| `src/main/agent/tools/provider.ts` | `PROVIDER_TOOLS`、`validateProviderToolArgs` |
| `src/main/agent/tools/scope.ts` | `assertSelectedNode` |
| `src/main/agent/tools/skill-admin.ts` | `SKILL_ADMIN_TOOLS` |
| `src/main/agent/tools/skills.ts` | `SKILL_TOOLS`、`validateSkillToolArgs` |
| `src/main/agent/tools/stage.ts` | `STAGE_TOOLS`、`validateStageToolArgs` |
| `src/main/agent/tools/timeline.ts` | `TIMELINE_TOOLS`、`validateTimelineToolArgs` |
| `src/main/agent/tools/workflow.ts` | `WORKFLOW_TOOLS` |
| `src/main/mcp/auto-tools.ts` | `buildMcpTools`、`MCP_TOOL_CATALOG`、`mcpToolCatalog`、`registerMcpTools` |
| `src/main/mcp/config.ts` | `McpStdioConfig`、`McpServerConfig`、`mcpConfigPath`、`createMcpToken`、`readMcpConfig`、`writeMcpConfig`、`removeMcpConfigSync` |
| `src/main/mcp/exclusive-tools.ts` | `MCP_EXCLUSIVE_TOOLS` |
| `src/main/mcp/schema-validate.ts` | `JsonSchema`、`ValidationResult`、`validateJsonSchema` |
| `src/main/mcp/server.ts` | `startMcpServer`、`stopMcpServer`、`McpServerStatus`、`mcpStatus`、`mcpConfigSnapshot`、`resetMcpToken` |
| `src/main/mcp/tool-types.ts` | `McpToolMeta`、`McpToolDefinition` |
| `src/main/mcp/write-runner.ts` | `registerMcpCommandIpc`、`result`、`errorResult`、`sendCommand`、`runWrite`、`runGenerationWrite`、`runRead` |
| `src/renderer/src/agent/AgentPanel.tsx` | `AgentPanel` |
| `src/renderer/src/agent/agentStore.ts` | `AgentMessage`、`AgentActivity`、`agentTurnChangeCount`、`AGENT_CONTEXT_BUDGET_TOKENS`、`AGENT_KEEP_RECENT_MESSAGES`、`AgentContextStats`、`agentContextStats`、`useAgentStore` |
| `src/renderer/src/agent/canvasBridge.ts` | `executeCanvasTool` |
| `src/renderer/src/agent/commandHandlers.ts` | `executeAgentTool`、`initAgentBridge` |
| `src/renderer/src/agent/filmBridge.ts` | `FilmToolResult`、`executeFilmTool` |
| `src/renderer/src/agent/mobileBridge.ts` | `initMobileBridge` |
| `src/renderer/src/agent/panel/ContextRing.tsx` | `ContextRing` |
| `src/renderer/src/agent/panel/MessageActions.tsx` | `MessageActions` |
| `src/renderer/src/agent/panel/MessageBubble.tsx` | `MessageBubble` |
| `src/renderer/src/agent/panel/ProposalCard.tsx` | `ProposalCard` |
| `src/renderer/src/agent/panel/ThoughtGroup.tsx` | `buildRows`、`ThoughtGroup` |
| `src/renderer/src/agent/panel/utils.tsx` | `toolLabel`、`relativeTime`、`modelNameOf`、`MentionItem`、`renderInline`、`RenderItem`、`buildRenderItems` |
| `src/renderer/src/agent/pipelineBridge.ts` | `PipelineToolResult`、`PIPELINE_TOOL_NAMES`、`isPipelineToolName`、`executePipelineTool` |
| `src/renderer/src/agent/projectBridge.ts` | `ProjectToolResult`、`executeProjectTool` |
| `src/renderer/src/agent/stageBridge.ts` | `StageToolResult`、`executeStageTool` |
| `src/renderer/src/agent/timelineBridge.ts` | `TimelineToolResult`、`executeTimelineTool` |
| `src/renderer/src/mcp/commandBridge.ts` | `initMcpCommandBridge` |
| `src/shared/agent-commands.ts` | `agentToolCommands` |
| `src/shared/agent-proposal.ts` | `PROPOSAL_TTL_MS`、`proposalExpiresAt`、`isProposalExpired`、`NormalizedParams`、`normalizeGenerationParams`、`proposalCount`、`proposalStatusLabel` |
| `src/shared/agent-tools.ts` | `AgentToolScope`、`McpToolCategory`、`AgentToolMcpMeta`、`AgentToolDefinition`、`filterAgentTools` |
| `src/shared/agent.ts` | `AgentProfileId`、`AgentPermissionMode`、`AgentScope`、`AgentAttachment`、`AgentReference`、`AgentChatRequest`、`AgentModelInfo`、`AgentGenerationModels`、`AgentSessionInfo`、`AgentUsage`、`AgentProposalStatus`、`AgentProposal`、`AgentProposalDraft`、`AgentToolCall`、`AgentToolResult`、`AgentTurnChange`、`AgentTurnStatus`、`AgentTurn`、`AgentEvent`、`AgentSessionMessage`、`AgentSessionSnapshot`、`AgentToolCallRequest`、`AgentToolResultInput`、`AgentConfirmInput` …（共 26 个） |
| `src/shared/capabilities.ts` | `ModelInputFeature`、`ModelOutputFeature`、`AdapterCapability`、`CapabilityGapKind`、`CapabilityGap`、`EffectiveCapabilities`、`ADAPTER_CAPABILITIES`、`resolveAdapter`、`contractFor`、`normalizeFeatureSets`、`effectiveCapabilities` |
| `src/shared/mcp-command.ts` | `McpWriteCommand`、`McpWriteResult` |
| `src/shared/pipeline-retry.ts` | `PipelineNodeMetaSource`、`existingPipelineChangeIds`、`allPipelineChangeIds`、`PipelinePlanNodeSourceList`、`changesForRetry` |
| `src/shared/pipeline-skills.ts` | `ResolvedPipelineSkill`、`resolvePipelineSkills` |
| `src/shared/skills.ts` | `SkillScope`、`SKILL_PIPELINE_ROLES`、`SkillPipelineRole`、`SkillFrontmatter`、`SkillSummary`、`SkillAdminEntry`、`SkillFileEntry`、`SkillFileContent`、`SkillWriteInput`、`SkillOverrideInput`、`SkillUploadFolder`、`SkillUploadResult`、`SkillCloneInput`、`SkillImportKind`、`SkillImportScope`、`SkillImportPreview`、`SkillImportInstallInput`、`SkillMarkdownInspection`、`SkillReadResult`、`SKILL_NAME_PATTERN`、`MAX_SKILL_DESCRIPTION_LENGTH`、`MAX_SKILL_BODY_BYTES`、`MAX_SKILL_REFERENCE_BYTES`、`MAX_SKILL_PATH_LENGTH` …（共 32 个） |
| `src/shared/stage-snapshot.ts` | `STAGE_SNAPSHOT_MAX_CHARS`、`buildStageSnapshot` |
<!-- AUTO:exports:end -->
