# 03 剪辑室

日期：2026-12-10
状态：现行
适用版本：v0.8.5
最后核对：2026-12-26

> 2026-12-24：成片节点简化与可见连线——`useTimelineExport` 导出成功后 `applyStudioFilmOutput`：首次在剪辑室右侧创建普通成片视频节点（`cine/video`，`assetOnly`，`studioNodeId`）并生成 `studio→film` 关系边（`data.relation='studio-film'`），后续每次导出向同一节点 `outputs` 头部追加版本并选中最新，旧版本全部保留，关系边唯一；剪辑室节点只显示实时预览与导出控制并恢复右侧 source handle；成片节点完全回归普通视频节点（移除定制徽标/返回入口/删除版本/右键入口）。删除剪辑室保留成片并移除边，删除关系边即解除关联，复制/副本不复制成片与边；支持从剪辑室右侧 `+` 拖动绑定已有视频节点（非视频/已被占用拒绝并 toast）。Agent `timeline_export` 同步写回成片节点与边并返回 `filmNodeId`（保留 `studioNodeId/outputId` 兼容）。证据：`src/renderer/src/studio/useTimelineExport.ts`、`src/renderer/src/agent/timelineBridge.ts`、`src/renderer/src/stores/studio-film.ts`、`src/renderer/src/stores/canvas/slices/graph.ts`、`src/renderer/src/stores/canvas/slices/history.ts`、`.opencode/handover/evidence/2026-12-24-studio-film-visible-edge.md`、`.opencode/plans/studio-film-visible-edge-simplify-plan.md`。

> 2026-12-23：移动端剪辑室功能补齐——手机端字幕导入经 `api-shim` 适配为浏览器选文件→`/api/upload/temp`→`timeline:import-subtitles(path)`，VTT 导出在主进程落盘后通过 `/api/media/project/...` 下载到手机；移动工具面板补齐轨道显示/隐藏、静音、锁定开关（`setTrackFlag`）与锁定轨添加校验；`magnet` 接入移动端裁剪 `ripple`，新增「波纹删除」；定格帧抽取为共享 `studio/freeze-frame.ts`（桌面快捷键与移动端共用）；新增按播放头删除左侧/右侧（批量 `trimClip`，支持磁性联动）；多选模式支持空白区域框选（`computeMarqueeSelection`，纯函数单测）；素材面板新增「轨道末尾 / 播放头」添加位置切换（`buildMobileAssetAdd`，播放头使用 `addClipsInSequence` insert）；自动字幕缺组件时确认后经 `components.install` 远程触发桌面安装、显示百分比并在安装完成后自动继续转写；导出中按钮改为显示「取消导出」。证据：`src/renderer/src/studio/freeze-frame.ts`、`src/renderer/src/studio/mobile/{MobileStudioTimeline,MobileStudioPanel,MobileStudioToolsPanel,MobileStudioLayout,useMobileTimelineTools,mobile-studio-utils}.tsx`、`src/mobile-web/api-shim.ts`、`scripts/check-mobile-rpc.mjs`、`src/renderer/src/studio/mobile/__tests__/mobile-studio-utils.test.ts`。

> 2026-12-22：导出编码与渲染 worker 抽取为共享模块（`src/main/media/export-encoding.ts`、`src/main/media/render-workers.ts`），剪辑室与导演台导出共用并行分段渲染、二进制帧通道与硬件编码探测/回退；保存状态改用共享 `components/SaveStatus.tsx`，`StudioTopBar` 移除本地 `SaveState` 类型。
> 2026-12-21：剪辑室整体优化（单一批次）——导出：快速路径改为只看非空视频轨（默认 V2 为空不再阻止），补齐背景/滤镜/关键帧/audioFx/轨道显隐/目标编码校验；完整导出拆分为并行隐藏窗口渲染 worker（上限 4，硬件编码上限 2）+ 二进制 preload 帧通道 + 独立音频混音 + 分段 concat，硬件编码自动探测失败回退软件；导出新增质量档（high/balanced/compact）与硬件加速开关，CRF 统一。预览：播放头订阅隔离到叶组件，预览画布按容器×DPR 自适应分辨率；渲染器增加 timeline 索引缓存与背景/裁剪/逐词高亮绘制，`muted` 改为仅静音音频不隐藏画面；音频预览改 WebAudio GainNode（音量 0–4、淡入淡出、关键帧、懒加载 lookahead）；缩略图改单帧共享缓存去重、代理加并发队列。编辑：Immer 结构共享替代全量 structuredClone，连续控件拖动合并历史；多选/框选/多选拖动/复制剪切粘贴/原地复制/全选；轨道添加/重命名/删除；Inspector 可编辑音量/淡入淡出/静音/blend/裁剪/背景；字幕重叠截短、自动字幕保留词级时间与逐词高亮样式；文案成片（TTS 节点组 + 字幕/音频/已连线素材循环）；分镜组一键成片；音乐卡点；Agent 多轮时间线 diff 展示；新增轨道/音乐卡点/文案成片/导出选项 Agent 与 MCP 工具（147 个）；保存状态机与错误重试、引用分析 memo、同节点多版本 references。验证：`typecheck`、新增 21 个单测、`check:ui`（0 新增）、`check:agent-coverage`、`check:i18n` 通过；`test` 除 4 个与本机临时目录 EXDEV 相关的既有 server http 用例外其余全通过。
> 2026-12-19：移动端剪辑室工具栏与素材区优化——移除 `MobileStudioTimeline` 时间线上方横向工具条 `.tools-row`，底部 dock 改为「素材 / 属性 / 工具 / 导出」+ `MobileAgentButton`（仍复用 `.cm-mobile-dock` 40px 高 / 32px 按钮 / 14px 圆角；切刀激活或自动字幕进行中时「工具」显示 active，`aria-haspopup="menu"` / `aria-expanded`）；新增 `MobileStudioToolsPanel.tsx`（锚定 dock 上方 `Popover`，不遮挡预览；三组圆角分组底、无横向分隔线：编辑=选择/切割/分割/撤销/重做、字幕=字幕/自动字幕（转写百分比与点击取消）/导入字幕、时间线=吸附/磁性/缩放 − 100% ＋；按钮 32px、选中淡蓝底主题蓝字，开关/缩放保持面板打开，动作类执行后关闭，Esc/点外关闭）与 `useMobileTimelineTools.ts`（集中工具状态、自动字幕/撤销重做/导入字幕回调）；`MobileStudioTimeline` 改 `forwardRef` 暴露 `zoomBy(factor)`（以时间线可视中心为锚点 0.5–4×）。竖向预算重新分配：预览卡片 stage 上限 `21dvh`（卡片 `calc(min(calc((100vw - 20px) * 0.5625), 21dvh) + 44px)`），时间线外框与左侧固定添加列共享 `max-h-[min(214px,28dvh)]`，右侧滚动区纵向滚动时 `onScroll` 同步左列 `scrollTop`（隐藏分界不偏移）；工作面板 `min-h-[160px]` 保障完整显示 96×81 素材卡；素材横向列表加 `touch-pan-x` / `overscroll-x-contain`、桌面鼠标按住拖动横滑（阈值 6px 且拖动后抑制 click 添加）、Shift+滚轮横滑与右侧渐隐遮罩。新增 `mobile.tools` / `mobile.toolsEdit` 双语 key。真实移动 Web（配对隔离 Electron + headless Edge 触控）验证：392×665/846 与 392×640/360×640 无工具条、dock 四键 40px/32px 不溢出，素材卡完整可见（96×81，fullyVisible true），时间线滚动同步 `scrollTop 0→24 / addY 273→249`，工具面板（392×665：332×301，距 dock 8px，面板底≤dock 顶、顶≥预览底）开关/切割 active/吸附磁性切换/缩放 100%→160%/Esc 关闭均通过，素材横滑拖动 0→100、Shift+滚轮 100→60、正常点击添加与撤销/重做计数 1→2→1→2→1、`ERRORS []`。
> 2026-12-19：剪辑室界面一致性与页签规范——`StudioTopBar` 顶栏信息去重：移除时长、画幅比 Select、fps，中间只保留「已保存」（画幅比/分辨率/帧率由右侧属性面板承载）；`InspectorPane` 页签容器由 `h-[38px] items-stretch` 改 `flex items-center gap-1.5 px-2 py-1`，页签统一 `Button size="xs"`（28px 桌面 / 32px 移动、8px 圆角），选中态 `--ctl-selected-bg` 淡蓝底 + `text-accent` 主题蓝字（原 38px 拉伸背景过高）；同步清理 `MaterialPool` 页签固定 `h-[26px]` 为同款 `size="xs"` + 相同选中态；移动端 `MobileStudioLayout` 播放条移入预览卡片底部，复用 `PreviewPane` 结构（`gap-1.5`、`h-[38px]` 行、`MEDIA_BTN_CLASS` 26px 圆形媒体按钮：回到开头/播放/时间码/静音）并移除卡片外独立播放行与蓝色 primary 播放钮，卡片高度 `calc(min(calc((100vw - 20px) * 0.5625), 24dvh) + 44px)`，与客户端一致。真实双端验证：桌面顶栏文本仅 `…已保存…`，Inspector/MaterialPool 页签高度均 28px；移动卡片 372×247、媒体按钮 26×26 且 `outsidePlayerButtons: 0`，9:16 视频预览非黑 49/49；`ERRORS []`。
> 2026-12-19：客户端剪辑室顶栏精简与轨道控制生效——`StudioTopBar` 移除素材池/属性面板两个切换按钮，`StudioWindow` 固定渲染素材池与属性面板，`stores/studio.ts` 与 `studio/persist.ts` 移除 `leftOpen/rightOpen/toggleLeft/toggleRight`（仅保留 `timelineRatio`）；轨道头两个文本符号按钮替换为 `Icon` 并绑定 `setTrackFlag`：视频/字幕轨 `eye`/`eye-off` 切换显示隐藏（隐藏时预览跳过该轨、片段降透明度），音频轨 `volume`/`volume-mute` 切换 `muted`（预览与导出音频混音均生效），所有轨 `unlock`/`lock` 切换 `locked`（warning 色高亮）；锁定轨在 `TimelinePane`/`MobileStudioTimeline` 禁止拖动/裁剪/切刀/拖入（仅可选中、不渲染裁剪把手），`timeline-commands.ts` 的 `updateClip/setClipSpeed/setClipTransform/detachAudio/addClipsInSequence` 增加 locked 校验；新增 `timeline-track-flags.test.ts`。真实桌面 Electron 验证：隐藏 V1 预览采样 `avg 125→0`、显示恢复 `avg 125`；锁定 V1 拖动片段 `left 0px` 不变且把手 `0`，解锁后拖动 `0→56.794px`、把手恢复 `2`；A1 静音/取消静音标签切换正常；顶栏仅剩返回/画幅比/关闭等功能，`ERRORS []`。
> 2026-12-19：移动端剪辑室（对齐桌面全功能）——`StudioWindow` 按 `isMobileWeb()` 渲染 `src/renderer/src/studio/mobile/` 竖屏布局：顶栏（返回/标题/已保存/更多：画幅比、导出编码、导出 VTT、时长与帧率）、预览卡片（`bg-surface` 卡片 + 居中比例盒，切画幅时比例盒真实缩放；空时间线同比例虚线框；右上角玻璃画幅 chip）+ 播放条、底部 dock 复用画布 `.cm-mobile-dock`（40px 高 / 32px 按钮 / 14px 圆角）、`renderer.ts` `ensureVideo` 改用 `getAttribute('src')` 比较修复移动 Web 相对 URL 每帧重设 `video.src` 导致的预览黑屏、时间线（工具行横滑：选择/切割/播放头分割/字幕/自动字幕/导入字幕/撤销/重做/吸附/磁性/缩放；左侧固定列每条轨道一枚按轨道类型着色「＋」添加按钮，横向滑动轨道时不动；右侧横滑标尺/轨道/片段/播放头/标记，轨道奇偶底色交替无横向分隔线；触控点选切属性、选中片段 14px 裁剪把手、长按 380ms 移动、切刀点按分割、点空白跳播放头、纵向多轨滚动）、播放条（回到开头/播放/时间码/静音，不显示额外片段名 chip）；工作面板（`flex-1` 填满剩余高度、与 dock 间距 8px：素材卡横向顶部对齐、按内容高度显示（96px 宽 3:2 缩略图），画布素材/资产库/音效/上传点击添加到目标轨道或主轨/音频轨，目标轨道 chip 可取消；属性面板嵌入 `InspectorPane`（新增 `embedded`）全量属性/画面/音频并可展开/收起）、底部 dock（素材/属性/字幕/分割/导出[进度/可取消] + `MobileAgentButton`）。导出成片复用 `StudioNodeView` 同链路；`openStudio` 移除移动端拦截并恢复画布入口（`AddNodeMenu`、`CanvasContextMenu`、`MultiSelectBar`、`StoryboardToolbar`、`StudioNodeView`、`MobileNodeToolsBar`）；导演台入口已于 2026-12-25 恢复（见 04 导演台与白模预演）。

## 这个模块负责什么

时间线、剪辑、转场、关键帧、字幕、音频处理与成片导出。

转录（transcribe.ts）：输出新增词级时间（-ojf 的 tokens 合并为词），"transcribeMediaFile" 供拉片复用；句子级行为不变。

## 不负责什么

- 不做视频生成（见 02）。
- 不做拉片分析（见 05）。
- 不做导演台 3D 场景（见 04）。

## 数据模型

`TimelineDoc`：

- `id`、`name`、`video`（画幅/帧率/编码设置）、`background`；
- `tracks`（≤50）：`kind` 为 `video`、`audio`、`subtitle`；
- `clips`（≤5000）：`kind` 为 `video`、`image`、`audio`、`text`、`layer`、`transition`；
- `markers`（≤500）；`linkage` 控制音视频联动；
- `createdAt/updatedAt`。

`TimelineClip` 关键字段：`trackId`、`startMs`、`durationMs`、`sourceInMs`、`media`（`scope/path/nodeId/outputId/kind/width/height`）、`transform`（scale/offset/rotation/stretch）、`crop`、`filter`（亮度/对比/饱和/模糊/灰度/棕褐/色相/反相/暗角）、`text`（字体/字号/描边/阴影/背景）、`keyframes`（position/scale/rotation/opacity/volume）、`transitions`、`speed`、`volume`。

常量：`MIN_CLIP_MS = 1000/60`、图片默认 5s、文字默认 4s、转场默认 500ms/最短 100ms、`MAX_CLIPS = 5000`、`MAX_TRACKS = 50`。

## 命令层

`TimelineCommand` 是纯数据命令，覆盖：

- 片段：`addClip`、`addClips`、`addClipsInSequence`、`moveClips`、`trimClip`、`splitClips`、`splitAt`、`removeClips`、`removeRanges`、`updateClip`、`setClipSpeed`、`setClipTransform`、`detachAudio`
- 轨道：`addTrack`、`removeTrack`、`setTrackFlag`（visible/muted/locked）
- 时间线：`setTimelineVideo`、`setTimelineBackground`、`setLinkage`、`closeGaps`
- 标记：`addMarker`、`removeMarker`
- 批量：`batch`

`applyCommand(doc, command)` 与 `applyCommands(doc, commands)` 都是纯函数：先 `structuredClone`，再应用、`normalizeClips`、必要时匹配画布画幅，返回新文档，入参不变。

编辑模式 `EditMode = 'insert' | 'overwrite'`；编辑原语在 `timeline-edit.ts`：`trimClip`、`splitAt`、`cutRange`、`removeClips`、`removeRanges`、`moveClips`、`insertClips`、`closeGaps`、`normalizeClips`。

## 主进程

| 文件 | 职责 |
|---|---|
| `storage.ts` | `timelines/<id>.json` 读写与校验 |
| `export.ts` | ffmpeg 导出；先尝试 `stream-copy`，不满足再走滤镜/逐帧 |
| `fast-path.ts` | 单视频轨、首尾相接、无效果/文字时直接拼接 |
| `stream-copy.ts` | 码流签名一致时 `-c copy`，避免重编码 |
| `audio-mix.ts` | 多轨音量、淡入淡出、变速、音效滤镜 |
| `transcribe.ts` | 字幕转录（依赖组件与媒体探测） |
| `analysis.ts` | 静音/节拍等时间线分析 |
| `vtt.ts` | 字幕轨导出 WebVTT |

## 渲染进程

`src/renderer/src/studio/`：

- `StudioWindow.tsx`：剪辑室全屏窗口；
- `TimelineCanvas.tsx` / `TimelinePane.tsx`：时间线画布与轨道；
- `PreviewStage.tsx` / `PreviewPane.tsx`：预览与播放；预览区按画幅比例自适应（比例盒），播放条按钮复用视频节点媒体按钮样式并支持静音；
- `InspectorPane.tsx`：片段属性；
- `MaterialPool.tsx`：素材池；
- `BezierEditor.tsx`：贝塞尔缓动；
- `ClipMedia.tsx`：片段媒体渲染；
- `useTimelineAudio.ts`：音频预听；团队项目素材本地 probe 失败时仍尝试播放音轨，支持静音；
- `docCache.ts` / `persist.ts` / `references.ts`：缓存、保存、上游引用。

Store：`stores/timeline.ts`、`stores/studio.ts`。

## 数据流

```
画布剪辑室节点
  → StudioWindow
  → timelineStore 命令
  → applyCommand(s)
  → TimelineDoc
  → timelines/<id>.json

导出：
StudioWindow → TimelineApi.export
  → main/timeline/export.ts
  → fast-path / stream-copy / 滤镜管线
  → ffmpeg → exports/*.mp4
  → 关联成片视频节点（新版本追加到 outputs，选中最新；旧版本保留）
  → 剪辑室→成片节点可见关系边（data.relation='studio-film'）
```

## 当前状态

| 能力 | 状态 | 证据 |
|---|---|---|
| 时间线读写/命令 | 已实现 | `timeline-schema.test.ts`、`timeline-commands.test.ts` |
| 剪辑/裁剪/关键帧 | 已实现 | `timeline-edit.test.ts`、`timeline-keyframes.test.ts` |
| 转场/吸附/布局 | 已实现 | `timeline-transition.test.ts`、`timeline-snap.test.ts` |
| 字幕导入/导出 | 已实现 | `subtitles.test.ts`、`vtt.ts` |
| 音频处理 | 已实现 | `audio-fx.test.ts`、`audio-mix.ts` |
| 成片导出 | 已实现 | `main/timeline/export.ts`；`useTimelineExport` / `applyStudioFilmOutput` 写回右侧普通成片视频节点并生成/保持唯一可见关系边（版本栈不截断，旧版本全部保留，旧项目加载迁移补边） |
| 转录/分析 | 已实现 | `transcribe.ts`、`analysis.ts` |
| 自动字幕模型 | 已实现 | 默认 Whisper large-v3-turbo q5_0（574 MB）；老用户识别旧 base 并提示更新，安装后清理旧权重 | `transcribe.ts`、`src/main/components/manifest.ts`、`service.ts`、`installer.ts` |
| 全屏窗口拖动 | 已实现 | `StudioWindow` 顶部 40px `WindowDragStrip`，内容区 no-drag |
| 预览画幅比例 | 已实现 | `PreviewPane` 比例盒（`min(100cqw, 100cqh * ratio)`），画布剪辑室节点预览同源 |
| 团队素材加载 | 已实现 | `assetUrl` 优先本地投影缓存，未缓存走服务端 HTTP；`handleAsset` 返回 `Access-Control-Allow-Origin: *`，供 canvas 绘制 |
| 预览静音 | 已实现 | 播放条音量按钮切换 `PreviewStage` 的 `muted`，写入 `useTimelineAudio` |
| 轨道头显示/静音/锁定开关 | 已实现 | `TimelinePane.tsx`（`eye/eye-off`、`volume/volume-mute`、`lock/unlock` + `setTrackFlag`，锁定轨禁止拖动/裁剪/切刀）、`timeline-commands.ts`（锁定校验）、`renderer.ts`、`Icon.tsx`（新增 `eye-off`）、`timeline-track-flags.test.ts` |
| 顶栏精简 | 已实现 | `StudioTopBar.tsx`（移除素材池/检查器切换按钮）、`StudioWindow.tsx`、`stores/studio.ts`、`studio/persist.ts`（固定显示左右面板） |
| 移动端剪辑室布局 | 已实现 | `src/renderer/src/studio/mobile/MobileStudioLayout.tsx`、`StudioWindow.tsx`、`stores/studio.ts`（移动端放行；dock 素材/属性/工具/导出） |
| 移动端时间线 | 已实现 | `src/renderer/src/studio/mobile/MobileStudioTimeline.tsx`、`mobile-studio-utils.ts`、`MobileStudioToolsPanel.tsx`、`useMobileTimelineTools.ts`（固定添加列、横滑轨道、触控手势、左列纵向同步、dock 上方工具面板） |
| 移动端素材/属性面板 | 已实现 | `src/renderer/src/studio/mobile/MobileStudioPanel.tsx`、`InspectorPane.tsx`（`embedded`；素材横向拖动/Shift+滚轮/渐隐、min-h 160px 完整可见） |
| 移动端导出 | 已实现 | `src/renderer/src/studio/mobile/useMobileStudioExport.ts`（成片导出进度/取消/成片回写、VTT 字幕） |
| 移动端预览与画幅比例 | 已实现 | `MobileStudioLayout.tsx`（surface 卡片内比例盒居中缩放、空态虚线比例框）、`renderer.ts`（`ensureVideo` 用 `getAttribute('src')` 比较，修复移动 Web 预览黑屏） |
| 移动端字幕导入/导出闭环 | 已实现 | `api-shim.ts`（`timeline.importSubtitles` 选文件上传/`timeline.exportVtt` 下载到手机）、`server.ts`（`.vtt/.srt` MIME） |
| 移动端轨道 controls / 磁性波纹 / 定格帧 / 按播放头裁剪 | 已实现 | `MobileStudioToolsPanel.tsx`、`useMobileTimelineTools.ts`、`MobileStudioTimeline.tsx`、`freeze-frame.ts`、`TimelinePane.tsx`（共用） |
| 移动端框选多选 / 播放头插入素材 | 已实现 | `MobileStudioTimeline.tsx`（marquee）、`MobileStudioPanel.tsx`（添加位置切换）、`mobile-studio-utils.ts`（`computeMarqueeSelection`、`buildMobileAssetAdd`）、`mobile-studio-utils.test.ts` |
| 移动端自动字幕组件远程安装续跑 | 已实现 | `useMobileTimelineTools.ts`（确认→`components.install`→`components.onEvent` 进度→自动转写） |

## 已知限制

- 时间线与导演台镜头是两套模型，联动时先确认字段映射。
- 导出依赖 ffmpeg 与项目 `exports` 目录；长片导出耗时。成片视频节点为普通视频节点，无专属版本删除入口，旧版本与文件全部保留，长期导出需留意 `exports/` 磁盘占用。
- `MAX_CLIPS = 5000`、`MAX_TRACKS = 50`；超大工程要拆分。
- 转录依赖组件运行时与 Whisper large-v3-turbo 模型，未安装时不可用；模型约 574 MB。
- 字幕烧录字体按平台选择：Windows 用 `Microsoft YaHei`，macOS 用 `PingFang SC`。

## 常见改动入口

| 想改什么 | 先看 |
|---|---|
| 时间线数据/命令 | `src/shared/timeline-schema.ts`、`timeline-commands.ts` |
| 剪辑/裁剪/吸附 | `timeline-edit.ts`、`timeline-tools.ts`、`timeline-snap.ts` |
| 关键帧/转场 | `timeline-keyframes.ts`、`timeline-transition.ts` |
| 字幕 | `subtitles.ts`、`subtitle-presets.ts`、`main/timeline/vtt.ts` |
| 音频 | `audio-fx.ts`、`sound-schema.ts`、`main/timeline/audio-mix.ts` |
| 导出 | `main/timeline/export.ts`、`fast-path.ts`、`stream-copy.ts` |
| 时间线 UI | `src/renderer/src/studio/` |
| 移动端剪辑室 | `src/renderer/src/studio/mobile/`、`StudioWindow.tsx`、`stores/studio.ts` |
| Store | `src/renderer/src/stores/timeline.ts`、`studio.ts` |

## 文件与导出（自动生成）

<!-- AUTO:files:start -->
| 文件 | 行数 |
|---|---|
| `src/main/timeline/analysis.ts` | 260 |
| `src/main/timeline/audio-mix.ts` | 205 |
| `src/main/timeline/export-plan.ts` | 23 |
| `src/main/timeline/export.ts` | 550 |
| `src/main/timeline/fast-path.ts` | 59 |
| `src/main/timeline/render-workers.ts` | 6 |
| `src/main/timeline/storage.ts` | 92 |
| `src/main/timeline/stream-copy.ts` | 144 |
| `src/main/timeline/transcribe.ts` | 423 |
| `src/main/timeline/vtt.ts` | 57 |
| `src/renderer/src/stores/studio.ts` | 94 |
| `src/renderer/src/stores/timeline.ts` | 240 |
| `src/renderer/src/studio/BackgroundPicker.tsx` | 174 |
| `src/renderer/src/studio/BezierEditor.tsx` | 122 |
| `src/renderer/src/studio/ClipMedia.tsx` | 87 |
| `src/renderer/src/studio/ExportOptions.tsx` | 109 |
| `src/renderer/src/studio/InspectorPane.tsx` | 1922 |
| `src/renderer/src/studio/MaterialPool.tsx` | 365 |
| `src/renderer/src/studio/MusicBeatSyncDialog.tsx` | 236 |
| `src/renderer/src/studio/PreviewPane.tsx` | 105 |
| `src/renderer/src/studio/PreviewStage.tsx` | 93 |
| `src/renderer/src/studio/ScriptFilmDialog.tsx` | 233 |
| `src/renderer/src/studio/StudioTopBar.tsx` | 73 |
| `src/renderer/src/studio/StudioWindow.tsx` | 387 |
| `src/renderer/src/studio/TimelineCanvas.tsx` | 116 |
| `src/renderer/src/studio/TimelinePane.tsx` | 1712 |
| `src/renderer/src/studio/assets.ts` | 102 |
| `src/renderer/src/studio/audio-schedule.ts` | 62 |
| `src/renderer/src/studio/docCache.ts` | 28 |
| `src/renderer/src/studio/freeze-frame.ts` | 93 |
| `src/renderer/src/studio/mobile/MobileStudioLayout.tsx` | 565 |
| `src/renderer/src/studio/mobile/MobileStudioPanel.tsx` | 717 |
| `src/renderer/src/studio/mobile/MobileStudioTimeline.tsx` | 1194 |
| `src/renderer/src/studio/mobile/MobileStudioToolsPanel.tsx` | 375 |
| `src/renderer/src/studio/mobile/mobile-studio-utils.ts` | 177 |
| `src/renderer/src/studio/mobile/useMobileStudioExport.ts` | 19 |
| `src/renderer/src/studio/mobile/useMobileTimelineTools.ts` | 541 |
| `src/renderer/src/studio/nodes.ts` | 421 |
| `src/renderer/src/studio/persist.ts` | 76 |
| `src/renderer/src/studio/references.ts` | 125 |
| `src/renderer/src/studio/renderer.ts` | 697 |
| `src/renderer/src/studio/scope.ts` | 8 |
| `src/renderer/src/studio/script-film.ts` | 328 |
| `src/renderer/src/studio/timeline-plan-runner.ts` | 39 |
| `src/renderer/src/studio/timeline-render.ts` | 48 |
| `src/renderer/src/studio/useTimelineAudio.ts` | 187 |
| `src/renderer/src/studio/useTimelineExport.ts` | 197 |
| `src/shared/audio-fx.ts` | 55 |
| `src/shared/script-film.ts` | 208 |
| `src/shared/sound-schema.ts` | 24 |
| `src/shared/subtitle-presets.ts` | 86 |
| `src/shared/subtitles.ts` | 68 |
| `src/shared/timeline-clipboard.ts` | 132 |
| `src/shared/timeline-commands.ts` | 392 |
| `src/shared/timeline-diff.ts` | 140 |
| `src/shared/timeline-edit.ts` | 471 |
| `src/shared/timeline-history.ts` | 116 |
| `src/shared/timeline-index.ts` | 86 |
| `src/shared/timeline-keyframes.ts` | 194 |
| `src/shared/timeline-layout.ts` | 66 |
| `src/shared/timeline-schema.ts` | 412 |
| `src/shared/timeline-snap.ts` | 31 |
| `src/shared/timeline-subtitles.ts` | 114 |
| `src/shared/timeline-tools.ts` | 426 |
| `src/shared/timeline-transition.ts` | 64 |
<!-- AUTO:files:end -->

<!-- AUTO:exports:start -->
| 文件 | 导出 |
|---|---|
| `src/main/timeline/analysis.ts` | `analyzeMedia` |
| `src/main/timeline/audio-mix.ts` | `AudioInput`、`AudioFilterPlan`、`collectAudioInputs`、`buildAudioFilters` |
| `src/main/timeline/export-plan.ts` | `sourceCodecMatches` |
| `src/main/timeline/export.ts` | `TimelineExportOptions`、`exportTimeline` |
| `src/main/timeline/fast-path.ts` | `canUseSimpleConcat` |
| `src/main/timeline/storage.ts` | `assertTimelineId`、`ensureTimelineDir`、`loadTimelineFile`、`saveTimelineFile`、`duplicateTimelineFile` |
| `src/main/timeline/stream-copy.ts` | `tryExportStreamCopy` |
| `src/main/timeline/transcribe.ts` | `mergeWhisperTokens`、`transcribeClip`、`transcribeTimeline`、`hasActiveTranscriptions`、`transcribeMediaFile`、`transcribe` |
| `src/main/timeline/vtt.ts` | `exportVtt` |
| `src/renderer/src/stores/studio.ts` | `StudioTab`、`useStudioStore` |
| `src/renderer/src/stores/timeline.ts` | `TimelineTool`、`ClipReferenceIssue`、`TimelineDispatchOptions`、`useTimelineStore` |
| `src/renderer/src/studio/BackgroundPicker.tsx` | `BackgroundPicker` |
| `src/renderer/src/studio/BezierEditor.tsx` | `BezierEditor` |
| `src/renderer/src/studio/ClipMedia.tsx` | `ClipMedia` |
| `src/renderer/src/studio/ExportOptions.tsx` | `ExportOptionsProps`、`ExportOptions` |
| `src/renderer/src/studio/InspectorPane.tsx` | `InspectorPane` |
| `src/renderer/src/studio/MaterialPool.tsx` | `MaterialPool` |
| `src/renderer/src/studio/MusicBeatSyncDialog.tsx` | `MusicBeatSyncDialog` |
| `src/renderer/src/studio/PreviewPane.tsx` | `PreviewPane` |
| `src/renderer/src/studio/PreviewStage.tsx` | `PreviewStage` |
| `src/renderer/src/studio/ScriptFilmDialog.tsx` | `ScriptFilmDialog` |
| `src/renderer/src/studio/StudioTopBar.tsx` | `StudioTopBar` |
| `src/renderer/src/studio/StudioWindow.tsx` | `StudioWindow` |
| `src/renderer/src/studio/TimelineCanvas.tsx` | `TimelineCanvasProps`、`TimelineCanvas` |
| `src/renderer/src/studio/TimelinePane.tsx` | `TimelinePane` |
| `src/renderer/src/studio/assets.ts` | `PoolAsset`、`poolFromNodes`、`poolFromLibrary`、`assetToClip`、`formatDuration` |
| `src/renderer/src/studio/audio-schedule.ts` | `AUDIO_LOOKAHEAD_MS`、`AudioScheduleItem`、`buildAudioSchedule`、`timelineGainAt`、`sourceSecondsAt` |
| `src/renderer/src/studio/docCache.ts` | `getCachedTimeline`、`setCachedTimeline`、`invalidateTimelineCache` |
| `src/renderer/src/studio/freeze-frame.ts` | `freezeFrameAtPlayhead` |
| `src/renderer/src/studio/mobile/MobileStudioLayout.tsx` | `MobileStudioLayout` |
| `src/renderer/src/studio/mobile/MobileStudioPanel.tsx` | `MobileStudioPanelProps`、`MobileStudioPanel` |
| `src/renderer/src/studio/mobile/MobileStudioTimeline.tsx` | `MobileStudioTimelineProps`、`MobileStudioTimelineHandle`、`MobileStudioTimeline` |
| `src/renderer/src/studio/mobile/MobileStudioToolsPanel.tsx` | `MobileStudioToolsPanel` |
| `src/renderer/src/studio/mobile/mobile-studio-utils.ts` | `TRACK_LANE_HEIGHT`、`TRACK_GAP`、`TRACK_LANE_PADDING`、`MobileAssetPlacement`、`RATIO_OPTIONS`、`TRACK_LETTER`、`TrackTone`、`TRACK_TONE`、`ADD_BUTTON_ACTIVE_CLASS`、`clipToneClass`、`trackKindOfAssetCompatible`、`resolveAssetTrack`、`trackEndMs`、`MarqueeRect`、`computeMarqueeSelection`、`buildMobileAssetAdd`、`subtitleTextStyle` |
| `src/renderer/src/studio/mobile/useMobileStudioExport.ts` | `useMobileStudioExport` |
| `src/renderer/src/studio/mobile/useMobileTimelineTools.ts` | `MobileTimelineToolsOptions`、`useMobileTimelineTools`、`MobileTimelineToolsState` |
| `src/renderer/src/studio/nodes.ts` | `createStudioAt`、`createStudioAtViewportCenter`、`createStudioFromNode`、`createStudioFromNodes`、`uploadAssetsToStudio`、`uploadToStudio`、`syncStudioAfterSave`、`AssembleTimelineOutput`、`buildTimelineFromOutputs`、`assembleStudioFromNodes` |
| `src/renderer/src/studio/persist.ts` | `StudioLayout`、`loadTimeline`、`clearLegacyTimeline`、`loadLayout`、`saveLayout` |
| `src/renderer/src/studio/references.ts` | `ClipReferenceIssues`、`StudioReferences`、`referenceOutputIds`、`analyzeClipReferences`、`referencesFromDoc`、`upstreamSignature` |
| `src/renderer/src/studio/renderer.ts` | `MEDIA_READY_EVENT`、`mediaKeyOf`、`RendererPools`、`createPools`、`RenderInput`、`SourceRect`、`cropSourceRect`、`renderTimeline`、`waitForMedia` |
| `src/renderer/src/studio/scope.ts` | `studioOpen` |
| `src/renderer/src/studio/script-film.ts` | `RunScriptFilmInput`、`RunScriptFilmResult`、`runScriptFilm` |
| `src/renderer/src/studio/timeline-plan-runner.ts` | `ApplyTimelinePlanOptions`、`applyTimelinePlan` |
| `src/renderer/src/studio/useTimelineAudio.ts` | `useTimelineAudio` |
| `src/renderer/src/studio/useTimelineExport.ts` | `TimelineExportHookOptions`、`useTimelineExport` |
| `src/shared/audio-fx.ts` | `DEFAULT_AUDIO_FX`、`audioFxFilters` |
| `src/shared/script-film.ts` | `ScriptSegment`、`ScriptFilmSegmentInput`、`ScriptVisualInput`、`ScriptFilmPlanInput`、`ScriptFilmPlan`、`estimateSpeechDurationMs`、`splitScriptSegments`、`buildScriptFilmPlan` |
| `src/shared/sound-schema.ts` | `SoundAsset`、`SoundManifest`、`ImportedSound` |
| `src/shared/subtitle-presets.ts` | `SubtitlePreset`、`SUBTITLE_PRESETS` |
| `src/shared/subtitles.ts` | `SubtitleCue`、`parseSubtitle` |
| `src/shared/timeline-clipboard.ts` | `TimelineClipboardData`、`collectClipsForCopy`、`createClipboardData`、`PasteClipboardOptions`、`buildPasteCommands`、`buildDuplicateCommands` |
| `src/shared/timeline-commands.ts` | `TimelineCommand`、`applyCommand`、`applyCommands` |
| `src/shared/timeline-diff.ts` | `ClipFieldChange`、`TimelineClipChange`、`TimelineTrackChange`、`TimelineDiff`、`diffTimeline` |
| `src/shared/timeline-edit.ts` | `EditMode`、`sliceClipWords`、`rippleShift`、`splitAt`、`insertClips`、`cutRange`、`TimeRange`、`removeRanges`、`ClipMove`、`moveClips`、`trimClip`、`splitClips`、`removeClips`、`closeGaps`、`dependentsOf`、`BeatCutOptions`、`syncTrackToBeats`、`normalizeClips` |
| `src/shared/timeline-history.ts` | `HISTORY_LIMIT`、`HISTORY_COALESCE_WINDOW_MS`、`TimelineHistory`、`createHistory`、`pushHistory`、`pushHistoryCoalesced`、`HistoryStep`、`undo`、`redo`、`dispatch`、`HistoryState` |
| `src/shared/timeline-index.ts` | `TimelineIndex`、`buildTimelineIndex`、`findActiveClips` |
| `src/shared/timeline-keyframes.ts` | `EvaluatedClip`、`KeyEase`、`evaluateClipKeys`、`volumeExpression` |
| `src/shared/timeline-layout.ts` | `EMPTY_VIEW_SPAN_MS`、`VisibleRange`、`RulerSteps`、`rulerSteps`、`formatTimecode`、`docDurationMs` |
| `src/shared/timeline-schema.ts` | `TIMELINE_SCHEMA_VERSION`、`DEFAULT_BACKGROUND_COLOR`、`MIN_CLIP_MS`、`DEFAULT_IMAGE_DURATION_MS`、`DEFAULT_TEXT_DURATION_MS`、`MIN_TRANSITION_MS`、`MAX_CLIPS`、`MAX_TRACKS`、`timelineTrackKindSchema`、`timelineClipKindSchema`、`timelineMediaRefSchema`、`clipTransformSchema`、`clipCropSchema`、`clipFilterSchema`、`textStrokeSchema`、`textShadowSchema`、`textBackgroundSchema`、`clipWordSchema`、`wordHighlightSchema`、`textStyleSchema`、`clipKeyPropertySchema`、`clipKeySchema`、`TIMELINE_TRANSITION_TYPES`、`transitionInSchema` …（共 59 个） |
| `src/shared/timeline-snap.ts` | `snapValue`、`snapTargets` |
| `src/shared/timeline-subtitles.ts` | `DEFAULT_SUBTITLE_MIN_MS`、`SubtitleCueLike`、`DEFAULT_WORD_HIGHLIGHT`、`resolveSubtitleOverlaps`、`subtitleWordsToClipWords`、`resolveActiveWordIndex`、`createSubtitleTextStyle`、`isWordSequenceUsable` |
| `src/shared/timeline-tools.ts` | `TimelinePlan`、`RemoveSilenceOptions`、`buildRemoveSilencePlan`、`SplitByShotsOptions`、`buildSplitByShotsPlan`、`BeatMarkerOptions`、`buildBeatMarkerPlan`、`BeatSplitOptions`、`buildBeatSplitPlan`、`MusicBeatSyncOptions`、`buildMusicBeatSyncPlan` |
| `src/shared/timeline-transition.ts` | `TransitionState`、`transitionState` |
<!-- AUTO:exports:end -->
