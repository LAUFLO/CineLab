# 05 逐帧拉片

日期：2026-11-30
状态：现行
适用版本：v0.5.9
最后核对：2026-12-02

## 这个模块负责什么

视频拉片、切镜、首/中/尾帧、逐镜理解、确定性取证、分场、场景/风格/音频聚合、分镜表、单镜重跑。

拉片产物直接进入画布：镜头四节点（首帧 / 尾帧 / 视频 / 文本）、分镜表、场景组、风格卡、音频组（整轨 / 人声 / 背景音）。

## 不负责什么

- 不做时间线剪辑（见 03）。
- 不做导演台预演（见 04）。
- 不做 Agent 工具注册（见 06）。
- 不做生成提交；拉片产物只建图，点生成仍走生成队列。

## 数据结构

`FilmStudy`（v1 兼容层）保留 `frames`、`segments`、`subtitles`、`macroAnalysis` 等旧字段；v2 新增：

- `shots: FilmStudyShot[]`：`index`、`startTime/endTime/duration`、`firstFrame/midFrame/lastFrame`、`clip?`、景别/机位/运镜/光线、`visualDescription`、`actionSummary`、`emotion`、`dialogue`、`sfx`、`production`、`imagePrompt/videoPrompt`、`status`。
- `scenes: FilmStudyScene[]`：`id`、`name`、`shots: [a,b]`、`location/daypart/lighting/palette`、`baseShot`、`basePath`。
- `style?: FilmStudyStyle`：`look/palette/composition/camera/pacing/prompt`。
- `audio?: FilmStudyAudio`：`bgmPath`、`vocalPath`、`backgroundPath`、`bgm`、`voicePaths`、`sfx`。

`FilmStudyV2` 的完整类型和校验在 `src/shared/film-study-v2.ts`；旧 study 不迁移。

## 流程

```
源视频节点
  → 拉片节点
  → 切镜（shot-detect.ts：硬切/跳切/溶解/划像/闪白）
  → 首/中/尾帧（auto.ts）
  → 逐镜理解（shots.ts，5 镜一批）
  → 确定性取证（production.ts）
  → VLM 复核低置信镜头（production-review.ts）
  → 风格档案（style.ts）
  → 分场（scenes.ts，失败每 10 镜兜底）
  → 画布：镜头四节点（首/尾/视频/文本）、分镜表、场景/风格/音频组
  → 音频：整轨（ffmpeg）/ 人声、背景音（Demucs，按需）
```

切镜在 4–8fps 缩略图上计算 64 桶直方图、帧间像素差、变化像素比例和亮度；渐变转场用半分辨率灰度缩略图判断。所有切点都会跳过「前后帧几乎一样」的候选（MAE < 20），避免同构图内的表情/位移被当成新镜头。

## 主进程

| 文件 | 职责 |
|---|---|
| `service.ts` | 抽帧、进度、取消、导出/打包、`study/<id>.json`、单镜重跑、重新分场 |
| `shot-detect.ts` | 切点检测、渐变转场、关键帧辅助 |
| `auto.ts` | 自动拉片编排：切镜、首/中/尾帧、逐镜、取证、风格、分场、镜头片段、输出 |
| `shots.ts` | 5 镜一批逐镜理解；支持单镜重跑 |
| `production.ts` | 确定性取证与标签 |
| `production-review.ts` | 低置信镜头 VLM 复核与融合 |
| `scenes.ts` | VLM 分场与兜底；模型选场景代表镜号 |
| `style.ts` | 视觉风格档案 |
| `analysis.ts` | 旧整片分析、SRT、分析包 |

## 渲染进程

| 文件 | 作用 |
|---|---|
| `canvas/nodes/StudyNodeCard.tsx` | 拉片节点卡片：摘要、四段进度、分析模型、9 项产物勾选（分镜表/镜头组/剧情洞察/镜头视频/场景/风格/整轨/人声/背景音），生成前配置与生成后按钮一致 |
| `canvas/nodes/FilmStudySheet.tsx` | 分镜表浮层；与画布分镜表文本节点共用同一行模型 |
| `canvas/nodes/study-sheet.ts` | 镜头 Markdown、分镜表（优先 shots，旧数据回退 segments）、风格档案、镜头分组 |
| `stores/film-study.ts` | 运行状态、拉片产物、音频提取、单镜重跑、保存/撤销 |

## 数据流

```
StudyNodeCard → FilmStudyApi.auto
  → main/film-study/auto.ts
  → service（抽帧）→ shot-detect（切点）→ shots（逐镜）→ production（取证）
  → style → scenes
  → study/<id>.json
  → 画布：拉片节点、镜头四节点、分镜表、场景/风格/音频组
  → extractStudyAudio：整轨 / 人声 / 背景音
```

## 当前状态

| 能力 | 状态 | 证据 |
|---|---|---|
| 切镜（硬切/跳切/溶解/划像/闪白） | 已实现 | `shot-detect.ts`、`shot-detect.test.ts` |
| 首/中/尾帧 | 已实现 | `auto.ts`、`shot_time` 单测 |
| 逐镜理解 | 已实现 | `shots.ts`、`shots.test.ts` |
| 确定性取证 | 已实现 | `production.ts`、`production.test.ts` |
| VLM 复核 | 已实现 | `production-review.ts`、`production-review.test.ts` |
| 分场 | 已实现（模型选场景代表镜号） | `scenes.ts`、`scenes.test.ts` |
| 风格/音频聚合 | 已实现 | `style.ts`、`service.ts` `extractStudyAudio` |
| 镜头四节点/分镜表 | 已实现 | `StudyNodeCard.tsx`、`FilmStudySheet.tsx`、`study-sheet.ts`、`assets.ts` `addShotNodes`；镜头组含首帧/尾帧/视频/文本 |
| 单镜重跑 | 已实现 | `service.ts`、`NodeContextMenu.tsx` |
| 拉片两步流程 | 已实现 | `film-study-runner.ts`、`StudyNodeCard.tsx`；先建节点，选模型/产物后开始 |
| 音频三按钮 | 已实现 | `StudyNodeCard.tsx`、`stores/film-study.ts` `addStudyAudio`、`stems.ts`；整轨/人声/背景音 |

## 已知限制

- 逐镜理解、风格档案依赖视觉模型；未配置时这些字段为空。
- 取证对实拍 / AI / 3D 的区分置信度较低，主要靠 R2 的 VLM 复核；复核也需要模型。
- 人声/背景音分离依赖 `stem-model` 组件；未安装时只提供整轨。
- 音效清单、字幕 OCR 尚未接入。
- 切镜阈值的「前后帧 MAE」用一条 AI 战争片标定，建议用真人对话、快剪、动态漫再校准。
- 文件名里的「N 镜」是生成分镜数，不等于成片镜头数。

## 常见改动入口

| 想改什么 | 先看 |
|---|---|
| 切镜/转场 | `src/main/film-study/shot-detect.ts` |
| 抽帧/单镜重跑/分场接口 | `src/main/film-study/service.ts` |
| 自动拉片编排 | `src/main/film-study/auto.ts` |
| 逐镜提示词/Schema | `src/main/film-study/shots.ts` |
| 取证规则 | `src/main/film-study/production.ts` |
| 复核融合 | `src/main/film-study/production-review.ts` |
| 风格/分场 | `src/main/film-study/style.ts`、`scenes.ts` |
| 拉片数据 | `src/shared/film-study.ts`、`src/shared/film-study-v2.ts` |
| 拉片卡片/分镜表 | `src/renderer/src/canvas/nodes/StudyNodeCard.tsx`、`study-sheet.ts` |
| Store | `src/renderer/src/stores/film-study.ts` |
| Agent 工具 | `src/main/agent/tools/film.ts` |

## 文件与导出（自动生成）

<!-- AUTO:files:start -->
| 文件 | 行数 |
|---|---|
| `src/main/film-study/analysis.ts` | 367 |
| `src/main/film-study/auto.ts` | 1040 |
| `src/main/film-study/production-review.ts` | 304 |
| `src/main/film-study/production.ts` | 239 |
| `src/main/film-study/scenes.ts` | 256 |
| `src/main/film-study/service.ts` | 956 |
| `src/main/film-study/shot-detect.ts` | 529 |
| `src/main/film-study/shots.ts` | 286 |
| `src/main/film-study/style.ts` | 190 |
| `src/renderer/src/stores/film-study.ts` | 970 |
| `src/shared/film-study-v2.ts` | 298 |
| `src/shared/film-study.ts` | 226 |
<!-- AUTO:files:end -->

<!-- AUTO:exports:start -->
| 文件 | 导出 |
|---|---|
| `src/main/film-study/analysis.ts` | `AI_SCHEMA`、`packageFrameName`、`buildAiPrompt`、`buildAiReadme`、`buildAiProject`、`normalizeFilmStudyAnalysis`、`parseSrt`、`buildSrt` |
| `src/main/film-study/auto.ts` | `cancelAutoFilmStudy`、`splitByInterval`、`mergeToLimit`、`shotFrameTimes`、`autoFilmStudy` |
| `src/main/film-study/production-review.ts` | `VlmVerdict`、`buildReviewPrompt`、`parseReview`、`fuseProduction`、`reviewProduction` |
| `src/main/film-study/production.ts` | `ShotFeatures`、`ProductionResult`、`computeShotFeatures`、`classifyProduction`、`analyzeProduction` |
| `src/main/film-study/scenes.ts` | `buildScenePrompt`、`fallbackScenes`、`parseScenes`、`splitScenes` |
| `src/main/film-study/service.ts` | `cancelFilmStudy`、`loadFilmStudy`、`saveFilmStudy`、`extractStudyAudio`、`createFilmStudyContactSheet`、`exportFilmStudyAnalysisPackage`、`importFilmStudyAnalysis`、`extractFilmStudySubtitles`、`importFilmStudySubtitles`、`analyzeFilmStudy`、`resplitFilmStudyScenes`、`exportFilmStudyBundle`、`buildFilmStudyMarkdown`、`extractFilmStudy` |
| `src/main/film-study/shot-detect.ts` | `FrameStats`、`CutKind`、`DetectedCut`、`GradualTransition`、`analyzeVideoFrames`、`detectGradualTransitions`、`detectShotCuts`、`detectMotionPeaks`、`buildCandidateTimes` |
| `src/main/film-study/shots.ts` | `buildShotPrompt`、`parseShotAnalysis`、`analyzeShots` |
| `src/main/film-study/style.ts` | `buildStylePrompt`、`parseStyle`、`aggregateStyle` |
| `src/renderer/src/stores/film-study.ts` | `buildStructureMarkdown`、`buildEmotionMarkdown`、`buildMacroMarkdown`、`createInsightNodes`、`refreshStudySheetNode`、`useFilmStudyStore` |
| `src/shared/film-study-v2.ts` | `FILM_STUDY_V2_SCHEMA`、`FilmStudyFrame`、`FilmStudyShot`、`FilmStudyScene`、`FilmStudyStyle`、`FilmStudyAudio`、`FilmStudyV2`、`FilmStudyV2Input`、`sortScenes` |
| `src/shared/film-study.ts` | `FilmStudyFrame`、`FilmStudySegment`、`FilmStudyMacroAnalysis`、`FilmStudyStoryLine`、`FilmStudyAudiencePoint`、`FilmStudySubtitle`、`FilmStudySummary`、`FilmStudy`、`FilmStudyOutputOptions`、`FilmStudyAudioMode`、`FilmStudyAutoRequest`、`FilmStudyAutoAsset`、`FilmStudyAutoResult`、`FilmStudyExtractRequest`、`FilmStudyExtractResult`、`FilmStudyExportResult`、`FilmStudyProgress` |
<!-- AUTO:exports:end -->
