# 01 画布

日期：2026-11-30
状态：现行
适用版本：v0.7.2
最后核对：2026-12-15

## 这个模块负责什么

无限画布、节点、连线、分组、节点工具栏、提示词栏、画布状态与项目画布文件。

## 不负责什么

- 不做模型调用与生成任务（见 02）。
- 不做时间线剪辑（见 03）。
- 不做导演台 3D 场景（见 04）。

## 节点类型

| 层 | 取值 |
|---|---|
| `NodeKind`（媒体节点） | `text`、`image`、`video`、`audio`、`study` |
| `CanvasNodeKind`（画布节点） | 以上 + `studio`、`film`、`video-op`、`stage` |
| 节点组件 | `CineNodeView`、`StudioNodeView`、`StageNodeView`、`FilmNodeView`、`VideoOpNodeView`、`GroupNodeView` |

`NODE_META` 定义每类节点的默认尺寸与快捷模板：文本 348×348、图片 400×225、视频 400×225、音频 200×127、剪辑室 480×340、成片 480×320、视频操作 420×200、导演台 420×280、拉片 400×250。图片/视频实际卡片尺寸由 `mediaFrame` 和素材画幅决定。

## 数据模型

### 媒体节点 `CineNodeData`

关键字段：`kind`、`title`、`status`（idle/queued/running/done/error）、`text`、`doc`、`prompt`、`inputMode`、`style`、`poseRefs`、`outputs: OutputRef[]`、`selectedOutputId`、`progress`、`error`、`errorDetail`、`templates`、`assetOnly`、`mediaFrame`。`prompt`、`inputMode`、`style`、`poseRefs` 按节点保存；`style` 是 Prompt Bar 选择的风格快照，只影响生成提示词拼接，新建节点不继承；`poseRefs` 保存动作姿势引用快照，生成时作为参考图并移除提示词中的 @ 标记。`assetOnly` 表示素材/派生结果节点，隐藏 PromptBar，只保留 NodeToolbar；`mediaFrame` 为 `standard`（400 内容框）或 `compact`（240 内容框）。

图片/视频节点统一用 `mediaFrameNodeSize`：单节点 400×225 内容框，分组/批量 240×135 内容框；节点尺寸 = 媒体显示尺寸 + 2px 外描边 + 标题栏 28px，显示尺寸保留 2 位小数，生成完成后按输出真实宽高校准，保证边框内沿贴合画面。21:9 对应约 400×171。旧项目在 `loadCanvas` 中按分组、拉片/剪辑室来源和旧宽度推断档位并归一化；选中态用外环高亮，不挤占媒体区域。

生成失败时节点主体区展示 `NodeErrorPanel`：摘要、模型、上游原始响应和复制；音频节点使用紧凑模式。文本编辑器宽度 1200、高度 760，便于编辑分镜表。

## 自动布局

`arrangeNodes` 使用 `src/shared/canvas-layout.ts` 的 `layoutCanvasGraph`：按连线拓扑分层，层内重心排序，交叉数相同时用相邻交换缩短边总长度；节点在层内水平居中，各列垂直居中；孤立节点放在主图下方网格区，多连通分量按行排列。

- 全画布整理：状态栏「整理画布」或 `Alt+Shift+F`，从现有包围盒左上角开始，完成后 `fitView`
- 选中整理：多选工具栏「整理」（≥2 个选中），只处理选中顶层节点，碰撞时整体平移，`fitView` 选区
- 分组整理：分组「排列 → 整理」，有连线时分层，无连线时回退网格，完成后 `syncGroupBounds`

节点超过 1500 个时退化为分层 + 原 y 堆叠并提示；分组只有一层，不作为嵌套块处理。

视频操作节点（片段重拍 / 续写 / 元素操作）按模型显式 `operations` 放行：未声明 `video-edit` / `video-extend` 模式但勾选了操作的模型标记为「未声明模式」，仍可尝试生成；缺模式导致无法构造请求时提示在模型配置中补齐。

`OutputRef` 是一次生成结果：`id`、`path`、`scope`、`kind`、`model`、`width/height/duration/fps`、`parentOutputId`、`layer`、`textRecognition`。

### 专用节点

| 节点 | 数据要点 |
|---|---|
| 剪辑室 `StudioNodeData` | `timelineId`、`references`（画布节点 → outputId）、`upstreamAck`、`filmStatus` |
| 成片 `FilmNodeData` | `studioNodeId`、`filmStatus`、`upstreamAck` |
| 导演台 `StageNodeData` | `stageId`、`activeCameraId`、`objectCount/cameraCount/shotCount` |
| 视频操作 `VideoOpNodeData` | `operation`、`sourceNodeId`、`resultNodeId`、`range`（仅片段重拍）、`modelKey`；旧元素替换节点会在加载时移除，结果节点保留 |
| 分组 `GroupNodeData` | `color`、`mode`（normal/storyboard）、`ratio`、`gridCols/gridRows`、`showIndex` |

### 结构化文档节点

text 节点可带 `doc?: CanvasDocMeta`，把 Markdown 正文解析成结构化文档：

- `kind: 'script'`：按编剧 skill 的 `【场景X：地点 / 时间 / 视觉】` 格式解析；兼容 `## 场`。产出 `StoryDoc`（场次、台词、动作、转场、角色）。
- `kind: 'shotplan'`：按导演 skill 的九列表格解析，支持额外“生成方式”“提示词”两列；按 `### 场景 N` 分节。产出 `ShotPlan`。
- `kind: 'anchor'`：锚定串文本，可被 @ 提及拼入提示词。
- `kind: 'note'`：普通备注，不解析。

Markdown 仍是唯一真相源，`structured` 是解析缓存。`updateText` / `updateDocKind` 后重新解析，解析失败写 `parseError` 与 `parseIssues`（最多 50 条），节点标题旁显示文档类型徽标和黄色“解析失败”提示；内容变更自动清空 `confirmedAt`。`script` / `shotplan` 默认不参与提示词拼接，`anchor` / `note` 仍可被引用。

### 项目画布

`CanvasData`：`viewport` + `nodes`（≤5000）+ `edges`（≤10000）；项目文件用 `canvases[]` + `activeCanvasId` 支持多画布。

## 命令层

`CanvasCommand` 只有 10 种：

```ts
updateTitle / updateText / updateDocKind / updateNodeData / updatePrompt / moveNode
addNode / removeNode / connect / removeEdge
```

`applyCanvasCommand` / `applyCanvasBatch` 是纯函数，返回新状态 + `CanvasCommandChange`（创建/更新/删除的节点与连线、previousTitles/Texts/Positions）。撤销、Agent 回合回滚、生成提案的占位节点都复用这套 change。`updateText` 和 `updateDocKind` 会按节点 `doc.kind` 调用剧本/分镜解析器；`updateDocKind` 可同时携带新正文，避免类型切换与保存分两步。`updateNodeData` 用于尾帧连续性、流水线幂等元数据和 stale 标记，支持所有画布节点类型（cine、group、stage、studio、film、video-op）。

Store 切片：`viewport`、`graph`、`assets`、`groups`、`history`；`HISTORY_LIMIT = 60`。

## 连线与引用

- 左侧 `+` 只作为 target 接收连线，右侧 `+` 才发起下游生成（AGENTS.md 硬性约定）。
- 删除连线后，`clearEdgeReferences` 清理下游节点的 `sourceNodeId/sourcePath/sourceScope/sourceName`，且只在该上游没有任何剩余连线时清理。
- 分组使用 `childrenOf`、`absolutePosition`、`remapNodeReferences`、`remapEdges` 处理子节点坐标与引用。
- 分组颜色菜单为 5×2 圆形色点，当前色带选中环，不使用横向滚动条；色板为蓝、青、蓝绿、粉、棕、黄、橙、红、紫、灰。旧项目的绿/黄绿仍按原色显示。
- PromptBar 的 AutoLink 与 `@` 文本匹配按标题最长优先且不重叠，避免派生文本节点标题包含上游素材标题时误加参考图。
- 画布参考拾取支持连续多选：点击有效节点后保持拾取模式并追加参考；支持图片、视频、文本和音频节点，文本走文本上下文，音频仅视频节点可引用；返回节点/取消/Esc 结束。返回节点会重新选中并立即居中聚焦当前 PromptBar 节点。
- PromptBar 位置跟随节点，不吸附视口边缘；节点移出视窗时提示词框同步移出。

## 节点操作

`node-operation-specs.ts` 的 `NODE_OPERATION_AGENT_SPECS` 定义 27 个 agent spec，清单以源码为准：

具体操作清单以 `src/shared/node-operation-specs.ts` 为准，此处不再列举（避免与代码漂移）。

`split-av` 按节点类型返回不同菜单：视频节点为 `分离音视频 / 人声提取 / 背景音提取`，音频节点为 `音频分离 / 人声提取 / 背景音提取`；Agent 需要传 `itemId`。人声/背景音由 `stems.ts` 异步执行，普通分离仍走 ffmpeg。

每个操作带 `NodeOperationAgentSpec`：

- `executable`：Agent 能否无人值守执行；
- `requiresConfirm`：是否需要用户确认；
- `generationProposable`：能否走 `generation_propose` 携带 `operationId`；
- `itemRequired/itemOptions`：必须从菜单选一项；
- `params`：number/string/boolean/rect 参数。

`crop`、`grid-generate`、`character-sheet`、`relight`、`color-grade`、`portrait`、`inpaint`、`erase`、`element-edit` 等会新建结果节点并连线；只有 PromptBar 直接生成写回版本栈（`nodeOperationOutputTarget`）。

`cutout` 和 `layer-split` 支持 `auto` / `box` 两个子项：`box` 通过 `CropDialog` 框选 `rect`，传给视觉任务只在该区域计算显著性；不传 `rect` 时保持全图自动识别。

节点右键菜单中的带菜单操作复用工具栏的 `menu` 清单，在父项右侧弹出二级浮窗（`data-context-submenu`），不再用隐藏默认项直接执行；`Menu` 通过 `keepOpenSelector` 把 portal 子菜单视为内部点击。画布/连线右键菜单保持各自的直接操作。

## 数据流

```
UI（Canvas.tsx / PromptBar / NodeToolbar）
  → Zustand store（stores/canvas.ts + slices）
  → applyCanvasCommand
  → nodes/edges
  → project.saveCanvas

CineBot
  → canvas 工具
  → 同一套 command / generation_propose
  → 受影响节点与连线
```

## 当前状态
移动端 Web 壳复用同一画布与节点组件（`src/mobile-web` 加载渲染端）；画布与空状态增加了 `data-slot` 标记，仅用于窄屏自适应布局，桌面行为不变。

| 能力 | 状态 | 证据 |
|---|---|---|
| 节点、连线、分组、多选、对齐 | 已实现 | `src/shared/canvas-commands.ts`、`__tests__/canvas-commands.test.ts` |
| 项目画布打开/保存/多画布 | 已实现 | `src/shared/project-schema.ts`、`src/main/project/` |
| 节点工具栏与 27 个 agent spec | 已实现 | `node-operation-specs.ts`、`NodeToolbar.tsx` |
| 当前画布节点搜索 | 已实现 | `panels/NodeSearch.tsx`、`canvas/node-search.ts`；支持全部节点、分组、类型筛选和内容字段 |
| 画布批注 | 已实现 | `src/shared/annotation-schema.ts`、`canvas/annotation-model.ts`、`CanvasAnnotationLayer.tsx`、`AnnotationComposer.tsx`、`AnnotationListDialog.tsx`；本地批注持久化、节点跟随、视口裁剪、编号偏移、`z-50` 工具栏避让 |
| 版本栈与上游引用 | 已实现 | `CineNodeData.outputs`、`edge-references.ts` |
| Agent 操作节点 | 已实现 | `canvas.ts` 工具、`nodeOperationAgentSpec` |
| 分镜组/宫格 | 已实现 | `StoryboardToolbar.tsx`、`GroupNodeData` |
| 大画布渲染优化 | 已实现 | `CineNodeView.tsx`、`Canvas.tsx`、`infrastructure.css`；节点只订阅当前/父节点、viewport 不写 store、低缩放 LOD、拖动降级 |
| 图片缩略图 | 已实现 | `assets/ingest.ts` 写入 `thumbPath`（最大 512px）、`OutputRef` 持久化；`CineNodeView` 在画布缩放 <60% 时加载缩略图，≥60% 加载原图；预览与图层编辑始终用原图 |
| 上传素材与引用去重 | 已实现 | 画布上传只写入项目 `assets/img`、`assets/vid`、`assets/aud`（`scope: project`），不自动进资产库；需要复用时通过节点工具栏/右键「保存到资产库」显式保存；@ 菜单按 `scope:path` 去重；见 `src/main/ipc/project.ts`、`src/main/assets/ingest.ts`、`context-actions.ts`、`promptbar-model.tsx` |
| 分组整组删除 | 已实现 | `delete-actions.ts` `collectDeleteTarget`；框选全部子节点时组框一起删除 |
| 画布保存冲突提示 | 已实现 | `ProjectConflictBanner.tsx`、`stores/project.ts`；多实例保存冲突时暂停自动保存 |

## 已知限制

- 画布节点上限 5000、连线上限 10000；大项目要注意。
- 旧资产缺少 `thumbPath` 时按 `assets/img/<hash>` 推导缩略图路径，缩略图文件不存在再回退原图。
- 旧项目里已经引用全局资产库的上传节点不会自动迁移到项目，仍依赖资产库文件。
- 节点搜索只覆盖当前画布；跨画布搜索未实现。
- 撤销上限 60 步。
- 部分节点操作（蒙版类、需要对话框的）不能无人值守执行，只能走 UI 或生成提案。
- 生成逻辑不在此模块，节点只负责输入/输出与展示。
- 多实例同时编辑同一画布时，冲突只支持「载入最新 / 保留本地」，节点级自动合并不在此模块。

## 常见改动入口

| 想改什么 | 先看 |
|---|---|
| 节点数据/画布结构 | `src/shared/canvas-schema.ts` |
| 命令与撤销 | `src/shared/canvas-commands.ts`、`stores/canvas/slices/history.ts` |
| 节点操作规范 | `src/shared/node-operation-specs.ts` |
| 节点搜索 | `src/renderer/src/canvas/node-search.ts`、`src/renderer/src/panels/NodeSearch.tsx` |
| 画布 UI/连线 | `src/renderer/src/canvas/Canvas.tsx`、`edges/FlowEdge.tsx` |
| 节点工具栏 | `src/renderer/src/canvas/nodes/NodeToolbar.tsx` |
| 提示词栏 | `src/renderer/src/canvas/PromptBar.tsx`、`promptbar/` |
| Store | `src/renderer/src/stores/canvas.ts`、`canvas-model.ts`、`canvas/slices/` |

## 文件与导出（自动生成）

<!-- AUTO:files:start -->
| 文件 | 行数 |
|---|---|
| `src/renderer/src/canvas/AddNodeMenu.tsx` | 268 |
| `src/renderer/src/canvas/AlignmentGuides.tsx` | 30 |
| `src/renderer/src/canvas/AnnotationComposer.tsx` | 256 |
| `src/renderer/src/canvas/AnnotationDetailDialog.tsx` | 632 |
| `src/renderer/src/canvas/AnnotationListDialog.tsx` | 187 |
| `src/renderer/src/canvas/AnnotationSelectionBar.tsx` | 73 |
| `src/renderer/src/canvas/BottomBar.tsx` | 182 |
| `src/renderer/src/canvas/Canvas.tsx` | 1101 |
| `src/renderer/src/canvas/CanvasAnnotationLayer.tsx` | 218 |
| `src/renderer/src/canvas/CanvasContextMenu.tsx` | 259 |
| `src/renderer/src/canvas/EdgeContextMenu.tsx` | 43 |
| `src/renderer/src/canvas/GroupToolbar.tsx` | 268 |
| `src/renderer/src/canvas/MentionPicker.tsx` | 105 |
| `src/renderer/src/canvas/ModelAdvancedOverrides.tsx` | 247 |
| `src/renderer/src/canvas/MultiSelectBar.tsx` | 437 |
| `src/renderer/src/canvas/NodeContextMenu.tsx` | 590 |
| `src/renderer/src/canvas/PaletteLibraryDialog.tsx` | 908 |
| `src/renderer/src/canvas/PaletteRing.tsx` | 123 |
| `src/renderer/src/canvas/PoseForm.tsx` | 289 |
| `src/renderer/src/canvas/PoseLibraryDialog.tsx` | 599 |
| `src/renderer/src/canvas/PresetPromptDialog.tsx` | 343 |
| `src/renderer/src/canvas/PromptBar.tsx` | 3340 |
| `src/renderer/src/canvas/RemotePresenceOverlay.tsx` | 205 |
| `src/renderer/src/canvas/StatusBar.tsx` | 103 |
| `src/renderer/src/canvas/StoryboardToolbar.tsx` | 362 |
| `src/renderer/src/canvas/StyleLibraryDialog.tsx` | 494 |
| `src/renderer/src/canvas/TopBar.tsx` | 830 |
| `src/renderer/src/canvas/UpstreamWatcher.tsx` | 33 |
| `src/renderer/src/canvas/WorkflowSaveDialog.tsx` | 287 |
| `src/renderer/src/canvas/alignment.ts` | 114 |
| `src/renderer/src/canvas/annotate-locate.ts` | 88 |
| `src/renderer/src/canvas/annotation-model.ts` | 287 |
| `src/renderer/src/canvas/annotation-style.ts` | 3 |
| `src/renderer/src/canvas/context-actions.ts` | 321 |
| `src/renderer/src/canvas/delete-actions.ts` | 145 |
| `src/renderer/src/canvas/edges/FlowEdge.tsx` | 84 |
| `src/renderer/src/canvas/emotion/EmotionHeadPreview.tsx` | 241 |
| `src/renderer/src/canvas/emotion/EmotionOverlay.tsx` | 406 |
| `src/renderer/src/canvas/emotion/EmotionPad.tsx` | 161 |
| `src/renderer/src/canvas/emotion/EmotionPanel.tsx` | 150 |
| `src/renderer/src/canvas/emotion/FaceBoxLayer.tsx` | 200 |
| `src/renderer/src/canvas/emotion/emotion-presets.test.ts` | 16 |
| `src/renderer/src/canvas/emotion/emotion-presets.ts` | 78 |
| `src/renderer/src/canvas/emotion/face-detection.ts` | 146 |
| `src/renderer/src/canvas/emotion/face-detector.worker.ts` | 86 |
| `src/renderer/src/canvas/media-size.ts` | 83 |
| `src/renderer/src/canvas/mobile/MobileAgentButton.tsx` | 34 |
| `src/renderer/src/canvas/mobile/MobileCanvasDock.tsx` | 414 |
| `src/renderer/src/canvas/mobile/MobileNodeToolsBar.tsx` | 235 |
| `src/renderer/src/canvas/mobile/MobileSheet.tsx` | 112 |
| `src/renderer/src/canvas/node-motion.test.ts` | 29 |
| `src/renderer/src/canvas/node-motion.ts` | 59 |
| `src/renderer/src/canvas/node-search-history.test.ts` | 53 |
| `src/renderer/src/canvas/node-search-history.ts` | 35 |
| `src/renderer/src/canvas/node-search.test.ts` | 165 |
| `src/renderer/src/canvas/node-search.ts` | 415 |
| `src/renderer/src/canvas/nodes/AiOperationDialog.tsx` | 356 |
| `src/renderer/src/canvas/nodes/AudioActionBar.tsx` | 227 |
| `src/renderer/src/canvas/nodes/AudioPlayer.tsx` | 419 |
| `src/renderer/src/canvas/nodes/BoxHandles.tsx` | 48 |
| `src/renderer/src/canvas/nodes/CineNodeView.tsx` | 1752 |
| `src/renderer/src/canvas/nodes/CropDialog.tsx` | 159 |
| `src/renderer/src/canvas/nodes/DepthCaptureDialog.tsx` | 147 |
| `src/renderer/src/canvas/nodes/FilmNodeView.tsx` | 60 |
| `src/renderer/src/canvas/nodes/GroupNodeView.tsx` | 133 |
| `src/renderer/src/canvas/nodes/ImageSubjectEditor.tsx` | 521 |
| `src/renderer/src/canvas/nodes/InlineGridEditor.tsx` | 170 |
| `src/renderer/src/canvas/nodes/InlineMaskEditor.tsx` | 695 |
| `src/renderer/src/canvas/nodes/InlineMattingEditor.tsx` | 217 |
| `src/renderer/src/canvas/nodes/InlineModelField.tsx` | 72 |
| `src/renderer/src/canvas/nodes/InlineMotionEditor.tsx` | 241 |
| `src/renderer/src/canvas/nodes/InlineOutpaintEditor.tsx` | 236 |
| `src/renderer/src/canvas/nodes/InlinePanelEditor.tsx` | 225 |
| `src/renderer/src/canvas/nodes/InlinePromptEditor.tsx` | 268 |
| `src/renderer/src/canvas/nodes/InlineSphereEditor.tsx` | 416 |
| `src/renderer/src/canvas/nodes/InlineTimelineEditor.tsx` | 219 |
| `src/renderer/src/canvas/nodes/LayerEditorOverlay.tsx` | 467 |
| `src/renderer/src/canvas/nodes/LayerEditorPanel.tsx` | 175 |
| `src/renderer/src/canvas/nodes/LayerSplitOverlay.tsx` | 849 |
| `src/renderer/src/canvas/nodes/LayerStackPreview.tsx` | 66 |
| `src/renderer/src/canvas/nodes/MaskEditorDialog.tsx` | 426 |
| `src/renderer/src/canvas/nodes/ModelConfigDialog.tsx` | 1747 |
| `src/renderer/src/canvas/nodes/NodeEditOverlayShell.tsx` | 267 |
| `src/renderer/src/canvas/nodes/NodeErrorPanel.tsx` | 275 |
| `src/renderer/src/canvas/nodes/NodeInlineEditorHost.tsx` | 504 |
| `src/renderer/src/canvas/nodes/NodeToolbar.tsx` | 1853 |
| `src/renderer/src/canvas/nodes/PanoramaViewer.tsx` | 216 |
| `src/renderer/src/canvas/nodes/ShotplanLocatorDialog.tsx` | 55 |
| `src/renderer/src/canvas/nodes/SphereDialog.tsx` | 414 |
| `src/renderer/src/canvas/nodes/StageNodeView.tsx` | 124 |
| `src/renderer/src/canvas/nodes/StudioNodeView.tsx` | 854 |
| `src/renderer/src/canvas/nodes/StudyNodeCard.tsx` | 670 |
| `src/renderer/src/canvas/nodes/SubjectEditOverlay.tsx` | 929 |
| `src/renderer/src/canvas/nodes/SubtitleDialog.tsx` | 176 |
| `src/renderer/src/canvas/nodes/TextEditorDialog.tsx` | 174 |
| `src/renderer/src/canvas/nodes/ToolbarSettings.tsx` | 161 |
| `src/renderer/src/canvas/nodes/TrimDialog.tsx` | 121 |
| `src/renderer/src/canvas/nodes/VideoCropDialog.tsx` | 122 |
| `src/renderer/src/canvas/nodes/VideoOpNodeView.tsx` | 673 |
| `src/renderer/src/canvas/nodes/VideoPlayer.tsx` | 396 |
| `src/renderer/src/canvas/nodes/VideoPreview.tsx` | 230 |
| `src/renderer/src/canvas/nodes/WysiwygMarkdownEditor.tsx` | 179 |
| `src/renderer/src/canvas/nodes/erase-composite.ts` | 83 |
| `src/renderer/src/canvas/nodes/film-study-runner.ts` | 68 |
| `src/renderer/src/canvas/nodes/inline-generation.ts` | 135 |
| `src/renderer/src/canvas/nodes/layer-compose.ts` | 209 |
| `src/renderer/src/canvas/nodes/layer-split-prompt.ts` | 142 |
| `src/renderer/src/canvas/nodes/model-advanced-form.ts` | 58 |
| `src/renderer/src/canvas/nodes/model-config-save.test.ts` | 100 |
| `src/renderer/src/canvas/nodes/model-config-save.ts` | 64 |
| `src/renderer/src/canvas/nodes/model-profile-form.test.ts` | 84 |
| `src/renderer/src/canvas/nodes/model-profile-form.ts` | 134 |
| `src/renderer/src/canvas/nodes/node-operation-runner.ts` | 1606 |
| `src/renderer/src/canvas/nodes/node-operations.ts` | 859 |
| `src/renderer/src/canvas/nodes/playbackBudget.ts` | 95 |
| `src/renderer/src/canvas/nodes/preset-diff.test.ts` | 102 |
| `src/renderer/src/canvas/nodes/preset-diff.ts` | 121 |
| `src/renderer/src/canvas/nodes/reference-params.ts` | 45 |
| `src/renderer/src/canvas/nodes/study-sheet.ts` | 306 |
| `src/renderer/src/canvas/nodes/subject-edit-run.ts` | 120 |
| `src/renderer/src/canvas/nodes/text-markdown.ts` | 108 |
| `src/renderer/src/canvas/nodes/useBoxEditor.ts` | 133 |
| `src/renderer/src/canvas/palette-utils.ts` | 70 |
| `src/renderer/src/canvas/portrait/PortraitOverlay.tsx` | 151 |
| `src/renderer/src/canvas/portrait/PortraitPanel.tsx` | 128 |
| `src/renderer/src/canvas/portrait/portrait-texture.test.ts` | 59 |
| `src/renderer/src/canvas/portrait/portrait-texture.ts` | 189 |
| `src/renderer/src/canvas/promptbar-model.tsx` | 379 |
| `src/renderer/src/canvas/promptbar/MentionMenu.tsx` | 186 |
| `src/renderer/src/canvas/promptbar/ModelMenu.tsx` | 106 |
| `src/renderer/src/canvas/promptbar/ParamPanel.tsx` | 262 |
| `src/renderer/src/canvas/promptbar/UploadMenu.tsx` | 48 |
| `src/renderer/src/canvas/promptbar/VoiceList.tsx` | 81 |
| `src/renderer/src/canvas/promptbar/asset-name.ts` | 31 |
| `src/renderer/src/canvas/tail-frame.ts` | 136 |
| `src/renderer/src/canvas/useAnnotations.ts` | 52 |
| `src/renderer/src/stores/annotations.ts` | 320 |
| `src/renderer/src/stores/canvas-model.ts` | 335 |
| `src/renderer/src/stores/canvas.ts` | 220 |
| `src/renderer/src/stores/canvas/slices/assets.ts` | 905 |
| `src/renderer/src/stores/canvas/slices/graph.ts` | 952 |
| `src/renderer/src/stores/canvas/slices/groups.ts` | 860 |
| `src/renderer/src/stores/canvas/slices/history.ts` | 593 |
| `src/renderer/src/stores/canvas/slices/viewport.ts` | 27 |
| `src/renderer/src/stores/edge-references.ts` | 94 |
| `src/renderer/src/stores/mobile-canvas.ts` | 19 |
| `src/renderer/src/stores/toolbar.ts` | 70 |
| `src/shared/annotation-schema.ts` | 92 |
| `src/shared/canvas-commands.doc.test.ts` | 246 |
| `src/shared/canvas-commands.ts` | 433 |
| `src/shared/canvas-layout.ts` | 748 |
| `src/shared/canvas-merge.ts` | 385 |
| `src/shared/canvas-schema.ts` | 505 |
| `src/shared/components.ts` | 62 |
| `src/shared/image-edit-prompt.test.ts` | 105 |
| `src/shared/image-edit-prompt.ts` | 195 |
| `src/shared/node-operation-specs.ts` | 504 |
| `src/shared/operation-schema.ts` | 93 |
| `src/shared/shotplan-schema.test.ts` | 132 |
| `src/shared/shotplan-schema.ts` | 392 |
| `src/shared/shotplan-types.ts` | 65 |
| `src/shared/story-schema.test.ts` | 91 |
| `src/shared/story-schema.ts` | 286 |
| `src/shared/story-types.ts` | 40 |
<!-- AUTO:files:end -->

<!-- AUTO:exports:start -->
| 文件 | 导出 |
|---|---|
| `src/renderer/src/canvas/AddNodeMenu.tsx` | `AddNodeMenu` |
| `src/renderer/src/canvas/AlignmentGuides.tsx` | `AlignmentGuide`、`AlignmentGuides` |
| `src/renderer/src/canvas/AnnotationComposer.tsx` | `AnnotationComposer` |
| `src/renderer/src/canvas/AnnotationDetailDialog.tsx` | `AnnotationDetailDialog` |
| `src/renderer/src/canvas/AnnotationListDialog.tsx` | `AnnotationListDialog` |
| `src/renderer/src/canvas/AnnotationSelectionBar.tsx` | `AnnotationSelectionBar` |
| `src/renderer/src/canvas/BottomBar.tsx` | `BottomBar` |
| `src/renderer/src/canvas/Canvas.tsx` | `Canvas` |
| `src/renderer/src/canvas/CanvasAnnotationLayer.tsx` | `CanvasAnnotationLayer` |
| `src/renderer/src/canvas/CanvasContextMenu.tsx` | `CanvasContextMenu` |
| `src/renderer/src/canvas/EdgeContextMenu.tsx` | `EdgeContextMenu` |
| `src/renderer/src/canvas/GroupToolbar.tsx` | `GroupToolbar` |
| `src/renderer/src/canvas/MentionPicker.tsx` | `measureCaretPosition`、`MentionPicker` |
| `src/renderer/src/canvas/ModelAdvancedOverrides.tsx` | `ModelAdvancedOverrides` |
| `src/renderer/src/canvas/MultiSelectBar.tsx` | `MultiSelectBar` |
| `src/renderer/src/canvas/NodeContextMenu.tsx` | `NodeContextMenu` |
| `src/renderer/src/canvas/PaletteLibraryDialog.tsx` | `ColorBar`、`PaletteLibraryDialog` |
| `src/renderer/src/canvas/PaletteRing.tsx` | `PaletteRing` |
| `src/renderer/src/canvas/PoseForm.tsx` | `PoseFormDataSource`、`PoseForm` |
| `src/renderer/src/canvas/PoseLibraryDialog.tsx` | `PoseLibraryDialog` |
| `src/renderer/src/canvas/PresetPromptDialog.tsx` | `PresetPromptDialog` |
| `src/renderer/src/canvas/PromptBar.tsx` | `PromptBar` |
| `src/renderer/src/canvas/RemotePresenceOverlay.tsx` | `colorForPresence`、`RemotePresenceOverlay` |
| `src/renderer/src/canvas/StatusBar.tsx` | `StatusBar` |
| `src/renderer/src/canvas/StoryboardToolbar.tsx` | `StoryboardToolbar` |
| `src/renderer/src/canvas/StyleLibraryDialog.tsx` | `StyleLibraryDialog` |
| `src/renderer/src/canvas/TopBar.tsx` | `TopBar` |
| `src/renderer/src/canvas/UpstreamWatcher.tsx` | `UpstreamWatcher` |
| `src/renderer/src/canvas/WorkflowSaveDialog.tsx` | `WorkflowSaveDialog` |
| `src/renderer/src/canvas/alignment.ts` | `NodeBounds`、`AlignmentMatch`、`AlignmentResult`、`boundsOfNode`、`boundsOfNodes`、`computeAlignment` |
| `src/renderer/src/canvas/annotate-locate.ts` | `locateAnnotation` |
| `src/renderer/src/canvas/annotation-model.ts` | `ViewportLike`、`ScreenRect`、`ANNOTATION_MARKER_SIZE`、`isAnnotationComment`、`commentToAnnotation`、`nodeCanvasRegion`、`unionNodeRegion`、`unionRegions`、`nodesIntersectingRegion`、`annotationRegion`、`regionToScreen`、`screenRectVisible`、`focusViewportForRegion`、`AnnotationMarker`、`AnnotationMarkerInput`、`layoutAnnotationMarkers`、`annotationThreads` |
| `src/renderer/src/canvas/context-actions.ts` | `uploadMaterialsAt`、`copySelection`、`duplicateSelectionDeep`、`pasteAt`、`saveSelectionToLibrary` |
| `src/renderer/src/canvas/delete-actions.ts` | `collectDeleteTarget`、`requestDeleteSelection` |
| `src/renderer/src/canvas/edges/FlowEdge.tsx` | `FlowEdge` |
| `src/renderer/src/canvas/emotion/EmotionHeadPreview.tsx` | `EmotionHeadPreview` |
| `src/renderer/src/canvas/emotion/EmotionOverlay.tsx` | `EmotionOverlay` |
| `src/renderer/src/canvas/emotion/EmotionPad.tsx` | `EmotionPad` |
| `src/renderer/src/canvas/emotion/EmotionPanel.tsx` | `EmotionCharacter`、`EmotionPanel` |
| `src/renderer/src/canvas/emotion/FaceBoxLayer.tsx` | `FaceBoxLayer` |
| `src/renderer/src/canvas/emotion/emotion-presets.ts` | `CanvasEmotionPreset`、`canvasEmotionPresets`、`neutralEmotionPreset`、`clampEmotionAxis` |
| `src/renderer/src/canvas/emotion/face-detection.ts` | `CanvasFaceBox`、`CanvasFaceDetectionResult`、`detectCanvasFaces` |
| `src/renderer/src/canvas/emotion/face-detector.worker.ts` | `DetectedFace` |
| `src/renderer/src/canvas/media-size.ts` | `MediaSize`、`probeMediaSize`、`fitNodeToMedia`、`syncNodeSizeToMedia` |
| `src/renderer/src/canvas/mobile/MobileAgentButton.tsx` | `MobileAgentButton` |
| `src/renderer/src/canvas/mobile/MobileCanvasDock.tsx` | `MobileCanvasDock` |
| `src/renderer/src/canvas/mobile/MobileNodeToolsBar.tsx` | `MobileNodeToolsBar` |
| `src/renderer/src/canvas/mobile/MobileSheet.tsx` | `MobileSheet` |
| `src/renderer/src/canvas/node-motion.ts` | `markNodeJustCreated`、`consumeNodeJustCreated`、`pulseNodeCard` |
| `src/renderer/src/canvas/node-search.ts` | `NodeSearchKind`、`NodeSearchField`、`NodeSearchFieldValue`、`NodeSearchEntry`、`NodeSearchRange`、`NodeSearchMatch`、`CanvasNodeSearchOptions`、`buildNodeSearchIndex`、`searchNodeEntries`、`NodeSearchDefaultEntry`、`NodeSearchDefaultOptions`、`listDefaultEntries` |
| `src/renderer/src/canvas/nodes/AiOperationDialog.tsx` | `AiOperationDialog` |
| `src/renderer/src/canvas/nodes/AudioActionBar.tsx` | `AudioActionMode`、`AudioActionBarProps`、`AudioActionBar` |
| `src/renderer/src/canvas/nodes/AudioPlayer.tsx` | `timeLabel`、`AudioPlayer` |
| `src/renderer/src/canvas/nodes/BoxHandles.tsx` | `BoxHandles` |
| `src/renderer/src/canvas/nodes/CineNodeView.tsx` | `CineNodeView` |
| `src/renderer/src/canvas/nodes/CropDialog.tsx` | `CropDialog` |
| `src/renderer/src/canvas/nodes/DepthCaptureDialog.tsx` | `DepthCaptureDialog` |
| `src/renderer/src/canvas/nodes/FilmNodeView.tsx` | `FilmNodeView` |
| `src/renderer/src/canvas/nodes/GroupNodeView.tsx` | `GroupNodeView` |
| `src/renderer/src/canvas/nodes/ImageSubjectEditor.tsx` | `ImageSubjectEditor` |
| `src/renderer/src/canvas/nodes/InlineGridEditor.tsx` | `InlineGridEditor` |
| `src/renderer/src/canvas/nodes/InlineMaskEditor.tsx` | `InlineMaskEditor` |
| `src/renderer/src/canvas/nodes/InlineMattingEditor.tsx` | `InlineMattingEditor` |
| `src/renderer/src/canvas/nodes/InlineModelField.tsx` | `InlineModelField` |
| `src/renderer/src/canvas/nodes/InlineMotionEditor.tsx` | `InlineMotionEditor` |
| `src/renderer/src/canvas/nodes/InlineOutpaintEditor.tsx` | `InlineOutpaintEditor` |
| `src/renderer/src/canvas/nodes/InlinePanelEditor.tsx` | `InlinePanelEditor` |
| `src/renderer/src/canvas/nodes/InlinePromptEditor.tsx` | `InlinePromptEditor` |
| `src/renderer/src/canvas/nodes/InlineSphereEditor.tsx` | `InlineSphereEditor` |
| `src/renderer/src/canvas/nodes/InlineTimelineEditor.tsx` | `InlineTimelineEditor` |
| `src/renderer/src/canvas/nodes/LayerEditorOverlay.tsx` | `LayerEditorOverlay` |
| `src/renderer/src/canvas/nodes/LayerEditorPanel.tsx` | `LayerEditorPanel` |
| `src/renderer/src/canvas/nodes/LayerSplitOverlay.tsx` | `LayerSplitOverlay` |
| `src/renderer/src/canvas/nodes/LayerStackPreview.tsx` | `LayerStackPreview` |
| `src/renderer/src/canvas/nodes/MaskEditorDialog.tsx` | `MaskEditorDialog` |
| `src/renderer/src/canvas/nodes/ModelConfigDialog.tsx` | `ModelConfigDialog` |
| `src/renderer/src/canvas/nodes/NodeEditOverlayShell.tsx` | `NodeEditOverlayRect`、`NodeEditorMode`、`NodeEditOverlayShell` |
| `src/renderer/src/canvas/nodes/NodeErrorPanel.tsx` | `NodeErrorPanelProps`、`NodeErrorPanel` |
| `src/renderer/src/canvas/nodes/NodeInlineEditorHost.tsx` | `NodeInlineEditorHost` |
| `src/renderer/src/canvas/nodes/NodeToolbar.tsx` | `NodeToolbar` |
| `src/renderer/src/canvas/nodes/PanoramaViewer.tsx` | `PanoramaViewer` |
| `src/renderer/src/canvas/nodes/ShotplanLocatorDialog.tsx` | `ShotplanLocatorDialog` |
| `src/renderer/src/canvas/nodes/SphereDialog.tsx` | `SphereDialog` |
| `src/renderer/src/canvas/nodes/StageNodeView.tsx` | `StageNodeView` |
| `src/renderer/src/canvas/nodes/StudioNodeView.tsx` | `StudioNodeView` |
| `src/renderer/src/canvas/nodes/StudyNodeCard.tsx` | `StudyNodeCard` |
| `src/renderer/src/canvas/nodes/SubjectEditOverlay.tsx` | `SubjectEditOverlay` |
| `src/renderer/src/canvas/nodes/SubtitleDialog.tsx` | `SubtitleDialog` |
| `src/renderer/src/canvas/nodes/TextEditorDialog.tsx` | `TextEditorDialog` |
| `src/renderer/src/canvas/nodes/ToolbarSettings.tsx` | `ToolbarSettings` |
| `src/renderer/src/canvas/nodes/TrimDialog.tsx` | `TrimDialog` |
| `src/renderer/src/canvas/nodes/VideoCropDialog.tsx` | `VideoCropDialog` |
| `src/renderer/src/canvas/nodes/VideoOpNodeView.tsx` | `VideoOpNodeView` |
| `src/renderer/src/canvas/nodes/VideoPlayer.tsx` | `VideoPlayerHandle`、`MEDIA_BTN_CLASS`、`VideoPlayer` |
| `src/renderer/src/canvas/nodes/VideoPreview.tsx` | `VideoPreview` |
| `src/renderer/src/canvas/nodes/WysiwygMarkdownEditor.tsx` | `WysiwygMarkdownEditorHandle`、`WysiwygMarkdownEditor` |
| `src/renderer/src/canvas/nodes/erase-composite.ts` | `getMaskBounds`、`eraseComposite` |
| `src/renderer/src/canvas/nodes/film-study-runner.ts` | `createStudyNodeFromVideo`、`runFilmStudyAuto` |
| `src/renderer/src/canvas/nodes/inline-generation.ts` | `ImageModelOption`、`listImageModels`、`defaultParams`、`createOperationNode`、`RunImageOperationInput`、`runImageOperation` |
| `src/renderer/src/canvas/nodes/layer-compose.ts` | `LayerGroup`、`attachTransform`、`trimLayerOutputs`、`resolveLayerGroup`、`DrawLayerGroupOptions`、`drawLayerGroup`、`composeLayerGroup` |
| `src/renderer/src/canvas/nodes/layer-split-prompt.ts` | `LayerSplitMode`、`LayerSplitSource`、`layerSplitModeOf`、`clampAutoMax`、`layerMaxImages`、`normalizeLayerRect`、`buildLayerSplitPrompt`、`validateLayerSource` |
| `src/renderer/src/canvas/nodes/model-advanced-form.ts` | `ExtraBodyValueType`、`ExtraBodyRow`、`EXTRA_BODY_TYPE_LABEL`、`toExtraBodyRows`、`fromExtraBodyRows` |
| `src/renderer/src/canvas/nodes/model-config-save.ts` | `ModelConfigValue`、`applyModelConfigValue` |
| `src/renderer/src/canvas/nodes/model-profile-form.ts` | `deriveProfileOverride` |
| `src/renderer/src/canvas/nodes/node-operation-runner.ts` | `NodeOperationUiEffect`、`NodeOperationUiHost`、`NodeOperationRequest`、`NodeOperationResult`、`NodeOperationSummary`、`NodeOperationsSummary`、`listNodeOperations`、`startVideoMatting`、`executeNodeOperation` |
| `src/renderer/src/canvas/nodes/node-operations.ts` | `OperationContext`、`OperationMenuItem`、`OperationRequirementType`、`OperationRequires`、`OperationSection`、`NodeOutputTarget`、`NodeOperation`、`OPERATION_SECTION_KEYS`、`NODE_OPERATIONS`、`buildOperationPrompt`、`operationsForKind`、`defaultPrimaryForKind` |
| `src/renderer/src/canvas/nodes/playbackBudget.ts` | `acquireVideoPlayback`、`releaseVideoPlayback`、`acquireAudioPlayback`、`releaseAudioPlayback`、`pauseAllPlayback` |
| `src/renderer/src/canvas/nodes/preset-diff.ts` | `PresetDiff`、`diffPresetUpgrade` |
| `src/renderer/src/canvas/nodes/reference-params.ts` | `paramsForReference` |
| `src/renderer/src/canvas/nodes/study-sheet.ts` | `studyClock`、`segmentDuration`、`STUDY_TABLE_HEADERS`、`StudyTableRow`、`buildStudyTableRows`、`buildStudyTableMarkdown`、`buildShotMarkdown`、`buildStyleMarkdown`、`ShotGroup`、`groupShotsByScene` |
| `src/renderer/src/canvas/nodes/subject-edit-run.ts` | `SubjectEditMark`、`SubjectModelOption`、`RunSubjectEditInput`、`runSubjectEdit` |
| `src/renderer/src/canvas/nodes/text-markdown.ts` | `MARKDOWN_CONTENT_CLASS`、`MARKDOWN_CLASS`、`renderMarkdown` |
| `src/renderer/src/canvas/nodes/useBoxEditor.ts` | `Box`、`DragMode`、`useBoxEditor` |
| `src/renderer/src/canvas/palette-utils.ts` | `urlToDataUrl`、`extractPaletteFromDataUrl`、`pickColorFromDataUrl` |
| `src/renderer/src/canvas/portrait/PortraitOverlay.tsx` | `PortraitOverlay` |
| `src/renderer/src/canvas/portrait/PortraitPanel.tsx` | `PortraitPanel` |
| `src/renderer/src/canvas/portrait/portrait-texture.ts` | `PortraitTextureSettings`、`PortraitTextureSettingKey`、`PortraitTextureOption`、`PortraitTextureGroup`、`DEFAULT_PORTRAIT_TEXTURE_SETTINGS`、`PORTRAIT_TEXTURE_GROUPS`、`normalizePortraitTextureSettings`、`buildPortraitTexturePrompt` |
| `src/renderer/src/canvas/promptbar-model.tsx` | `WIDTH`、`placeholderFor`、`ModelOption`、`defaultParams`、`paramGroupName`、`paramLabel`、`ratioOf`、`MentionGroupName`、`RefKind`、`MentionKind`、`PickedRef`、`MentionItem`、`MAX_TEXT_CONTEXT`、`TextContext`、`Span`、`TitleSpan`、`matchTitleSpans`、`buildPromptWithContext`、`MENTION_GROUPS`、`normalizedMentionName`、`dedupeMentionItems`、`escapeRegExp`、`renderMentionText`、`renderPromptText` |
| `src/renderer/src/canvas/promptbar/MentionMenu.tsx` | `MentionMenu` |
| `src/renderer/src/canvas/promptbar/ModelMenu.tsx` | `ModelMenu` |
| `src/renderer/src/canvas/promptbar/ParamPanel.tsx` | `ParamPanel` |
| `src/renderer/src/canvas/promptbar/UploadMenu.tsx` | `UploadMenu` |
| `src/renderer/src/canvas/promptbar/VoiceList.tsx` | `VoiceList` |
| `src/renderer/src/canvas/promptbar/asset-name.ts` | `isOpaqueAssetName`、`readableAssetName` |
| `src/renderer/src/canvas/tail-frame.ts` | `createTailFrameForTargets` |
| `src/renderer/src/canvas/useAnnotations.ts` | `useAllAnnotations`、`useCanvasAnnotations`、`useAnnotation` |
| `src/renderer/src/stores/annotations.ts` | `AnnotationComposerDraft`、`useAnnotationStore` |
| `src/renderer/src/stores/canvas-model.ts` | `CineNode`、`StudioNode`、`StageNode`、`FilmNode`、`VideoOpNode`、`GroupNode`、`CanvasNode`、`CineEdge`、`commandTurns`、`isGroupNode`、`isStudioNode`、`isStageNode`、`isFilmNode`、`isVideoOpNode`、`nodeSize`、`nodeOutputs`、`selectedNodeOutput`、`Snapshot`、`NodeClipboard`、`HISTORY_LIMIT`、`cloneSnapshot`、`GroupArrangeMode`、`externalWrite`、`AddAssetLayout` …（共 36 个） |
| `src/renderer/src/stores/canvas.ts` | `CanvasStore`、`useCanvasStore` |
| `src/renderer/src/stores/canvas/slices/assets.ts` | `createAssetsSlice` |
| `src/renderer/src/stores/canvas/slices/graph.ts` | `createGraphSlice` |
| `src/renderer/src/stores/canvas/slices/groups.ts` | `createGroupsSlice` |
| `src/renderer/src/stores/canvas/slices/history.ts` | `createHistorySlice` |
| `src/renderer/src/stores/canvas/slices/viewport.ts` | `createViewportSlice` |
| `src/renderer/src/stores/edge-references.ts` | `clearEdgeReferences` |
| `src/renderer/src/stores/mobile-canvas.ts` | `MobileCanvasSheet`、`useMobileCanvasStore` |
| `src/renderer/src/stores/toolbar.ts` | `PinnedMap`、`useToolbarStore`、`TOOLBAR_MAX_PRIMARY` |
| `src/shared/annotation-schema.ts` | `annotationRegionSchema`、`AnnotationRegion`、`AnnotationAnchorType`、`canvasAnnotationSchema`、`CanvasAnnotation`、`localAnnotationsFileSchema`、`LocalAnnotationsFile`、`ANNOTATION_MAX_BODY`、`LOCAL_ANNOTATION_AUTHOR_ID`、`normalizeAnnotationRegion`、`normalizeNodeIds`、`normalizeMentions`、`normalizeAnnotationAnchorType` |
| `src/shared/canvas-commands.ts` | `CanvasCommandNode`、`CanvasCommandEdge`、`CanvasCommand`、`CanvasCommandChange`、`CanvasCommandState`、`CanvasCommandResult`、`emptyCanvasChange`、`applyCanvasCommand`、`applyCanvasBatch` |
| `src/shared/canvas-layout.ts` | `LayoutNodeInput`、`LayoutEdgeInput`、`LayoutOptions`、`LayoutResult`、`layoutCanvasGraph` |
| `src/shared/canvas-merge.ts` | `CanvasMergeResult`、`mergeCanvasChangesDeep`、`mergeCanvasChanges` |
| `src/shared/canvas-schema.ts` | `NodeKind`、`CanvasNodeKind`、`FilmStatus`、`NodeStatus`、`LayerTransform`、`DetachedLayerRef`、`OutputRef`、`LocalTaskRef`、`CanvasDocKind`、`CanvasDocIssue`、`CanvasDocMeta`、`CineNodeData`、`StudioNodeData`、`FilmNodeData`、`StageNodeData`、`VideoOpNodeData`、`GroupColor`、`GROUP_COLORS`、`GROUP_LABELS`、`GroupMode`、`GroupRatio`、`GROUP_RATIOS`、`GROUP_RATIO_LABEL`、`GROUP_RATIO_VALUE` …（共 44 个） |
| `src/shared/components.ts` | `ComponentKind`、`ComponentState`、`ComponentManifest`、`ComponentStatus`、`ComponentUpdateInfo`、`ComponentEvent` |
| `src/shared/image-edit-prompt.ts` | `ImageEditAction`、`SelectionKind`、`SelectionDescriptor`、`EditReference`、`ImageEditPlan`、`ERASE_INSTRUCTION`、`MOVE_INSTRUCTION`、`PANORAMA_PROMPT`、`TIME_PROMPTS`、`compileImageEditPrompt`、`buildRepaintPrompt`、`buildErasePrompt`、`buildElementEditPrompt` |
| `src/shared/node-operation-specs.ts` | `NodeOperationAgentSpec`、`NodeOperationParamType`、`NodeOperationParamSpec`、`NodeOperationOutputTarget`、`isResultOutputOp`、`isResultOutput`、`nodeOperationOutputTarget`、`NODE_OPERATION_AGENT_SPECS`、`nodeOperationAgentSpec`、`validateNodeOperationParams` |
| `src/shared/operation-schema.ts` | `VideoOperationId`、`VideoOperationDef`、`VIDEO_OPERATIONS`、`OperationBindings`、`isVideoOperation` |
| `src/shared/shotplan-schema.ts` | `ShotPlanIssue`、`ShotPlanParseResult`、`parseShotPlanMarkdown` |
| `src/shared/shotplan-types.ts` | `GenerationMode`、`PrevisMode`、`KeyframeSource`、`ShotContinuity`、`ShotPlanRow`、`ShotScene`、`ShotPlan` |
| `src/shared/story-schema.ts` | `StoryParseIssue`、`StoryParseResult`、`parseStoryMarkdown` |
| `src/shared/story-types.ts` | `StoryCharacter`、`StoryDialogue`、`StoryScene`、`StoryDoc` |
<!-- AUTO:exports:end -->
