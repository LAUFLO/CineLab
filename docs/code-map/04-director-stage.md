# 04 导演台与白模预演

日期：2026-11-30
状态：现行
适用版本：v0.6.1
最后核对：2026-12-19

## 这个模块负责什么

3D 片场、机位、镜头、语义镜头、整片/每镜预演、人物动作、光照预设、场景图→白膜。

## 不负责什么

- 不做视频生成（见 02）。
- 不做时间线剪辑（见 03）。
- 不做拉片/自动分镜分析（见 05）。
- 不做 Agent 工具注册与提案（见 06）。

## 常见改动入口

| 想改什么 | 先看 |
|---|---|
| 场景/机位/镜头/成片数据 | `src/shared/stage-schema.ts` |
| 命令与撤销 | `src/shared/stage-commands.ts` |
| 语义镜头求解 | `src/shared/stage-shot-intent.ts` |
| 相机插值 | `src/shared/stage-timeline.ts` |
| 整片时间线 | `src/shared/stage-program.ts` |
| 光照预设 | `src/shared/stage-lighting.ts` |
| 人物动作 | `src/shared/stage-motions.ts`、`src/renderer/src/stage/stage-figure.ts` |
| 自动分镜 | `src/shared/stage-auto-coverage.ts` |
| 按对白分镜 | `src/shared/stage-dialogue.ts` |
| 镜头表 | `src/shared/stage-shot-list.ts` |
| 场景图→白膜 | `src/main/scene/analyze.ts`、`src/shared/scene-draft.ts` |
| 分镜→StageDoc | `src/shared/stage-from-shotplan.ts` |
| 场级流水线布局 | `src/shared/pipeline-layout.ts` |
| 预演导出 | `src/main/stage/export.ts`、`src/renderer/src/stage/stage-render.ts` |
| 无限网格地面 | `src/renderer/src/stage/stage-ground.ts` |
| 导演台 UI | `src/renderer/src/stage/StageWindow.tsx`、`StageViewport.tsx` |
| 手绘路径/运镜 | `src/renderer/src/stage/StageWindow.tsx`、`StageViewport.tsx`、`StagePathInspector.tsx`、`src/shared/stage-paths.ts` |
| Agent 工具 | `src/main/agent/tools/stage.ts` |

## 数据模型

`DirectorStageDoc`：

- `objects: StageObject[]`：human / box / sphere / plane / gltf / crowd；位置、旋转、缩放、姿势、颜色、可见性、`assetPath`、`sourceNodeId`（模型节点连线同步来源）。
- `cameras: StageCamera[]`：位置、注视点、FOV、画幅。
- `shots: StageShot[]`：绑定机位、时长、画幅、机位关键帧、动作轨、`intent`（语义镜头）、`caption`（台词/备注）。
- `program?: StageProgram`：成片顺序与重叠。
- `lighting?: StageLightingOverride`：手调光照。
- `background`：纯色 / 全景图 / 模型。

`StageProgramEntry`：`shotId`、`startMs?`（缺省接上一条）、`front?`（重叠优先级）。
`StageProgram`：`version: 1`、`entries`。

关键常量（`STAGE_LIMITS`）：500 对象、24 机位、100 镜头、单镜 15 秒、相机 100 关键帧、动作 500 关键帧、成片 200 条。

## 数据流

```
画布导演台节点
  → StageWindow（全屏）
  → stageStore.applyCommands(StageCommand[])
  → StageDoc
  → main/stage/storage.ts
  → stages/<stageId>.json

播放：
stageStore.playbackScope = 'shot' | 'program'
  → programAt(buildProgramTimeline(doc), programMs)
  → 当前 shot + shotTimeMs
  → StageViewport 采样相机

整片/每镜导出：
StageWindow → stage.exportPreview({ scope: 'program', items })
  → main/stage/export.ts exportStageProgram
  → 隐藏 BrowserWindow + stage-render.html
  → 整片视频（不再附带结构 JSON/提示词）
  → ingestAsset → 画布节点（不自动成组）

单镜导出：
StageWindow → stage.exportPreview({ scope: 'shot', shotId })
  → exportStagePreview（旧路径，兼容）

场景图 → 白膜：
StageWindow → scene.analyze
  → VLM 输出场景 JSON
  → scene-draft 校验 → scene-calibrate 校准
  → StageObject[] + StageCamera
  → stageStore.applyCommands
```

## 对外接口

### IPC

- `stage.create / load / save / delete / duplicate`
- `stage.capture`（截图）
- `stage.exportPreview`（单镜或整片；`scope` 缺省 `shot`，支持 `items`、`frameDensity`）
- `stage.cancelExport`、`stage.onExportProgress`
- `scene.analyze`（场景图解析）
- `scene:pick-model`（选择并入库 GLB/glTF 模型）

### Agent 工具

- 读取：`stage_get`、`stage_capabilities`
- 对象：`stage_add_object`、`stage_update_object`、`stage_transform_object`、`stage_remove_object`
- 机位：`stage_add_camera`、`stage_transform_camera`、`stage_set_active_camera`
- 镜头：`stage_add_shot`、`stage_update_shot`、`stage_remove_shot`、`stage_set_camera_track`
- 语义镜头：`stage_set_shot_intent`、`stage_clear_shot_intent`
- 自动分镜：`stage_auto_coverage`、`stage_dialogue_coverage`
- 场景图：`stage_from_scene_image`
- 导出：`stage_export_preview`

完整参数见 [_generated.md](_generated.md) 与 `docs/agent-capabilities.md`。

## 当前状态

| 能力 | 状态 | 证据 |
|---|---|---|
| StageDoc / 机位 / 镜头 / 关键帧 | 已实现 | `src/shared/stage-schema.ts` |
| Hermite 相机插值 | 已实现 | `src/shared/stage-timeline.ts`、`stage-timeline.test.ts` |
| 语义镜头求解 | 已实现 | `src/shared/stage-shot-intent.ts`、`stage-shot-intent.test.ts` |
| 整片时间线/重叠优先级 | 已实现 | `src/shared/stage-program.ts`、`stage-program.test.ts` |
| 整片播放 | 已实现 | `stageStore.playbackScope/programMs`、`StageViewport` |
| 整片/每镜导出 | 已实现 | `src/main/stage/export.ts`、`StageExportItems` |
| 每镜片段/分镜图/鸟瞰/镜头表/脚本 | 已实现（仅 Agent 显式 `items` 启用，UI 已移除选项菜单） | `src/shared/stage-shot-list.ts`、`export.ts` |
| 10 个光照预设 | 已实现 | `src/shared/stage-lighting.ts`、`StageWindow` |
| 雨天/雪天粒子效果 | 已实现 | `src/shared/stage-lighting.ts`（weather 写入场景）、`stage-weather.ts`（视口 + 导出渲染共用） |
| 无限网格地面 | 已实现 | `src/renderer/src/stage/stage-ground.ts`；视口与导出共用 |
| 13 关节骨架 + 17 个动作 | 已实现 | `src/shared/stage-motions.ts`、`stage-figure.ts` |
| 自动分镜 | 已实现 | `src/shared/stage-auto-coverage.ts`、`StageTimeline` |
| 按对白分镜 | 已实现 | `src/shared/stage-dialogue.ts`、`StageTimeline` |
| 场景图→白膜 | 部分实现 | VLM 有，已消费 sizeClass/facing/room/scale/pitch；深度校准未接 |
| `gltf` 对象类型 | 已实现 | `assetUrl` + GLTFLoader 读取 `assetPath`；导出等待加载；仅自包含 `.glb` 保证完整 |
| 3D 模型节点连线同步 | 已实现 | `stage-model-edge-sync.ts` + `stage-model-objects.ts`：model3d 节点连到导演台节点且产物为 glb/gltf 时自动 addObject('gltf', assetPath)（按 `sourceNodeId` 幂等、多模型错开摆放），断线或换版移除重建；非 glb/gltf 仅 toast 提示不加入；3D 节点「添加导演台机位」在导演台窗口未打开时也补齐连线并写入对象 |
| 3D 节点视角联动 | 已实现 | `canvas/nodes/model3d-stage.ts`：点击「添加导演台机位」先建立 `model3d → 导演台` 连线并按 `sourceNodeId` 幂等把 glb/gltf 模型加入舞台对象，再以对象实际位置为基准把当前视角按模型高度归一化（2 单位高、落地 y=0）映射为 `StageCamera` 并设为激活机位（已连线导演台 > 打开中的导演台 > 现有导演台 > 新建；不自动打开导演台窗口）；3D 节点「设为导演台参考图」已移除，导演台窗口内导入参考图/从参考图生成场景保留 |
| 舞台 glTF 模型渲染 | 已实现 | `stage-scene.ts` 的 `loadStageModel` 接收 `StageObjectLoadOptions.renderer` 并调 `createRobustGltfLoader(renderer)`（Meshopt/KTX2/Basis/Draco）；`StageViewport` 实时视口与 `stage-render` 导出渲染均传 WebGLRenderer；加载失败仍回退线框占位人形，并由 StageViewport 每个失败 `assetPath` 提示一次 toast「模型加载失败，已用占位人形代替」 |
| 导演台内 CineBot | 已实现 | `AgentPanel.tsx` 在 `stageMode` 下把悬浮按钮与展开面板提升到 `z-[495]`（高于 StageWindow z-[480]，低于 Tooltip 500/弹层/Toast/WindowControls），面板 `top-[100px]` 避开导演台顶栏；保留导演台专属欢迎语与建议提示词 |
| GLB 入库与导入 | 已实现 | `scene:pick-model`、`ingestAsset(kind:'model')` → `assets/model/` |
| 预演导出命名与成组 | 已实现 | `preview-runner.ts`：单镜视频标题为镜头名，整片为「<导演台名> · 成片」；不自动成组 |
| 全屏窗口拖动 | 已实现 | `StageWindow` 顶部 40px `WindowDragStrip`，内容区 no-drag |
| 浮层层级 | 已实现 | `StageWindow` 遮罩 `z-[480]` 盖住画布工具栏/底栏/PromptBar；`WindowControls` `z-[2000]` 始终置顶 |
| 手绘路径与运镜 | 已实现（核心） | `StageWindow.tsx` 自由曲线、`StageViewport.tsx` Line2 路径/控制点、`stage-paths.ts` 关键帧生成、`StagePathInspector.tsx` 时间节点/速度曲线；多路径叠加、Shift 垂直平面、路径预设未做 |
| 路径逐点高度 | 已实现 | `StageViewport.tsx` 控制点平面拖动，按住 Alt 拖动改 Y；路径属性显示提示 |
| 参考图上传与连线 | 已实现 | `StageWindow.tsx` 的 `handleImportReference`：`scene.pickImage` → `canvas.addAssetNodes('image', assetOnly)` → `canvas.onConnect(image → stage)`；新图替换旧图片入边 |
| 机位可视化摆位 | 已实现 | `StageViewport.tsx` 的 `syncTransformControls` / `onTransformDragging` 支持把 gizmo 挂到相机机身并写 `updateCamera({position})`；注视点手柄复用控制点拖拽写 `updateCamera({target})`；`stageStore.selectCamera` 保留导演视角，机位列表双击预览画面 |
| 新手三步向导 | 已实现 | `StageBeginnerGuide.tsx` 空场景浮层：选起点（导入/生成参考图或空白）→ 加人物 → 一键分镜；节奏三档与单人/双人/群戏预设复用 `autoCoverage`；`ShotInspector` 术语面板折叠为高级设置；localStorage 记忆跳过状态 |
| 出片闭环增强 | 已实现 | Toast 支持操作按钮，导出完成可一键选中并定位回画布节点；导出前提示 720p/24fps，超 5 分钟确认、超 30 分钟拦截；`stageStore.exporting` 为 UI 与 Agent 共用单导出锁；CineBot 建议提示词升级为含运镜与导出的完整示例 |
| 分镜表 → StageDoc | 已实现（P1） | `src/shared/stage-from-shotplan.ts`、`stage-from-shotplan.test.ts`；场景主体占位、机位、语义镜头、相机轨迹、15 秒截断 |
| 场级流水线布局 | 已实现（P1） | `src/shared/pipeline-layout.ts`、`pipeline-layout.test.ts`；全片层 + 每场 group + 镜单元每行 3 个 + 剪辑室定位 |
| 预演时间区间导出 | 已实现（P1） | `src/main/stage/export.ts`、`src/shared/ipc-contract.ts`；`startMs/endMs`，区间导出只出预演视频 |

## 已知限制

- `gltf` 仅保证自包含 `.glb` 完整显示；外部依赖的 `.gltf` 可能丢贴图，加载失败会回退 wireframe 人形。
- 「从参考图生成」的深度校准仍未接入，比例依赖 VLM 提示与 `calibration.scale`。
- 场景图的深度校准未接入，比例可能失准。
- 舞台对象没有影视资产库（只有基础几何/人群）。
- 分镜 → StageDoc 目前只创建主体占位和机位，未从「画面内容」生成布景/道具，动作轨未接（P2/P3）。
- 整片导出逐帧渲染，时长与分辨率决定耗时；取消会清理临时文件。
- 成片最多 200 条 entry，单镜 15 秒。

## 下一步

整片/每镜预演、重叠优先级、光照预设与人物动作已实施（见 [08 能力清单](08-capabilities.md)）。后续可选项：

1. 场景图深度校准（P2）；
2. glTF 场景导出与 `.gltf` 外部资源支持（按需，当前只导入不导出）；
3. 四视图/EDL（按需）；
4. 影视资产库（不做，保持盒子白模定位）。

## 文件与导出（自动生成）

<!-- AUTO:files:start -->
| 文件 | 行数 |
|---|---|
| `src/main/scene/analyze.ts` | 197 |
| `src/main/stage/export.ts` | 850 |
| `src/main/stage/storage.ts` | 159 |
| `src/renderer/src/stage/ShotInspector.tsx` | 329 |
| `src/renderer/src/stage/StageBeginnerGuide.tsx` | 249 |
| `src/renderer/src/stage/StageInspector.tsx` | 472 |
| `src/renderer/src/stage/StagePathInspector.tsx` | 546 |
| `src/renderer/src/stage/StageTimeline.tsx` | 832 |
| `src/renderer/src/stage/StageViewport.tsx` | 1302 |
| `src/renderer/src/stage/StageWindow.tsx` | 1559 |
| `src/renderer/src/stage/preview-runner.ts` | 208 |
| `src/renderer/src/stage/previs-cache.ts` | 84 |
| `src/renderer/src/stage/stage-active.ts` | 10 |
| `src/renderer/src/stage/stage-figure.ts` | 143 |
| `src/renderer/src/stage/stage-from-scene.ts` | 64 |
| `src/renderer/src/stage/stage-ground.ts` | 88 |
| `src/renderer/src/stage/stage-model-edge-sync.ts` | 95 |
| `src/renderer/src/stage/stage-model-objects.ts` | 77 |
| `src/renderer/src/stage/stage-path-bridge.ts` | 24 |
| `src/renderer/src/stage/stage-render.ts` | 413 |
| `src/renderer/src/stage/stage-scene.ts` | 163 |
| `src/renderer/src/stage/stage-weather.ts` | 103 |
| `src/renderer/src/stage/stageStore.ts` | 1155 |
| `src/shared/pipeline-layout.test.ts` | 208 |
| `src/shared/pipeline-layout.ts` | 178 |
| `src/shared/pipeline-schema.ts` | 111 |
| `src/shared/scene-analyze.ts` | 22 |
| `src/shared/scene-calibrate.ts` | 71 |
| `src/shared/scene-draft.ts` | 126 |
| `src/shared/scene-object-presets.ts` | 106 |
| `src/shared/shotplan-mode.test.ts` | 66 |
| `src/shared/shotplan-mode.ts` | 80 |
| `src/shared/shotplan-units.test.ts` | 136 |
| `src/shared/shotplan-units.ts` | 106 |
| `src/shared/stage-auto-coverage.ts` | 205 |
| `src/shared/stage-camera-moves.ts` | 82 |
| `src/shared/stage-commands.ts` | 1198 |
| `src/shared/stage-dialogue.ts` | 142 |
| `src/shared/stage-from-scene-build.ts` | 126 |
| `src/shared/stage-from-shotplan.test.ts` | 124 |
| `src/shared/stage-from-shotplan.ts` | 176 |
| `src/shared/stage-lighting.ts` | 242 |
| `src/shared/stage-motions.ts` | 434 |
| `src/shared/stage-paths.ts` | 482 |
| `src/shared/stage-preview.ts` | 49 |
| `src/shared/stage-previs-reference.ts` | 14 |
| `src/shared/stage-program.ts` | 92 |
| `src/shared/stage-schema.ts` | 1085 |
| `src/shared/stage-shot-intent.ts` | 450 |
| `src/shared/stage-shot-list.ts` | 187 |
| `src/shared/stage-timeline.ts` | 209 |
<!-- AUTO:files:end -->

<!-- AUTO:exports:start -->
| 文件 | 导出 |
|---|---|
| `src/main/scene/analyze.ts` | `analyzeScene` |
| `src/main/stage/export.ts` | `exportStagePreview`、`exportStageProgram` |
| `src/main/stage/storage.ts` | `assertStageId`、`stageDirectory`、`ensureStageDir`、`createStageFile`、`loadStageFile`、`saveStageFile`、`duplicateStageFile`、`deleteStageFile` |
| `src/renderer/src/stage/ShotInspector.tsx` | `ShotInspector` |
| `src/renderer/src/stage/StageBeginnerGuide.tsx` | `StageBeginnerGuide` |
| `src/renderer/src/stage/StageInspector.tsx` | `StageInspector` |
| `src/renderer/src/stage/StagePathInspector.tsx` | `StagePathInspector` |
| `src/renderer/src/stage/StageTimeline.tsx` | `StageTimeline` |
| `src/renderer/src/stage/StageViewport.tsx` | `StageViewport` |
| `src/renderer/src/stage/StageWindow.tsx` | `StageWindow` |
| `src/renderer/src/stage/preview-runner.ts` | `StagePreviewExportResult`、`exportStagePreviewToCanvas` |
| `src/renderer/src/stage/previs-cache.ts` | `PrevisSliceRange`、`PrevisCacheEntry`、`stageDocHash`、`shotHash`、`getPrevisCache`、`setPrevisCache` |
| `src/renderer/src/stage/stage-active.ts` | `setActiveStageNode`、`activeStageNodeId` |
| `src/renderer/src/stage/stage-figure.ts` | `createStageFigure`、`applyStageFigurePose` |
| `src/renderer/src/stage/stage-from-scene.ts` | `GenerateStageFromSceneInput`、`GenerateStageFromSceneResult`、`generateStageFromScene` |
| `src/renderer/src/stage/stage-ground.ts` | `StageGround`、`createStageGround` |
| `src/renderer/src/stage/stage-model-edge-sync.ts` | `useStageModelEdgeSync` |
| `src/renderer/src/stage/stage-model-objects.ts` | `StageModelObjectInput`、`isStageGltfPath`、`buildStageModelObject`、`stageModelObjectCommands` |
| `src/renderer/src/stage/stage-path-bridge.ts` | `StagePathProjector`、`registerStagePathProjector`、`projectStagePathPoint` |
| `src/renderer/src/stage/stage-scene.ts` | `StageObjectLoadOptions`、`waitForStageModels`、`createStageObject`、`disposeObject3D` |
| `src/renderer/src/stage/stage-weather.ts` | `StageWeatherKind`、`StageWeather`、`createStageWeather` |
| `src/renderer/src/stage/stageStore.ts` | `StagePlaybackScope`、`StageViewMode`、`StageTransformMode`、`StageDrawMode`、`StagePathDraft`、`StageViewCapture`、`syncStageNodeSummary`、`useStageStore` |
| `src/shared/pipeline-layout.ts` | `PipelinePoint`、`PipelineSize`、`PipelineRect`、`PipelineShotSlot`、`PipelineLayoutUnit`、`PipelineSceneLayout`、`PipelineLayout`、`PipelineLayoutOptions`、`buildPipelineLayout` |
| `src/shared/pipeline-schema.ts` | `PipelineStage`、`PipelineChangeAction`、`PipelineRisk`、`PipelineChange`、`PipelineWarning`、`PipelineInputs`、`PipelinePlan`、`PipelineDocSnapshot`、`PipelineStateSnapshot`、`isPipelinePlan` |
| `src/shared/scene-analyze.ts` | `SceneAnalyzeInput`、`SceneAnalyzeResult` |
| `src/shared/scene-calibrate.ts` | `DepthStats`、`CalibratedScene`、`calibrateScene` |
| `src/shared/scene-draft.ts` | `SceneSetKind`、`SceneSizeClass`、`SceneDepthLayer`、`SceneFacing`、`SceneHeightHint`、`ScenePitchHint`、`SceneDraftObject`、`SceneDraftRoom`、`SceneDraftCamera`、`SceneDraft`、`SCENE_MAX_OBJECTS`、`parseSceneDraft` |
| `src/shared/scene-object-presets.ts` | `SceneObjectShape`、`SceneObjectPreset`、`builtinObjectPresets`、`findObjectPreset`、`FALLBACK_OBJECT_PRESET` |
| `src/shared/shotplan-mode.ts` | `InferredMode`、`inferGenerationMode`、`generationModePriority`、`strongestMode` |
| `src/shared/shotplan-units.ts` | `GenerationUnitSuggestion`、`SuggestGenerationUnitsOptions`、`suggestGenerationUnits` |
| `src/shared/stage-auto-coverage.ts` | `AutoCoverageMode`、`AutoCoverageOptions`、`AutoCoveragePlan`、`buildAutoCoverage` |
| `src/shared/stage-camera-moves.ts` | `CameraMovePreset`、`CAMERA_MOVE_PRESETS`、`buildCameraMoveTrack` |
| `src/shared/stage-commands.ts` | `StageCommand`、`StageEffect`、`StageChange`、`StageCommandResult`、`StageApplyResult`、`emptyStageChange`、`applyStageCommand`、`applyStageCommands`、`StageHistoryState`、`STAGE_HISTORY_LIMIT`、`createStageHistory`、`pushStageHistory`、`undoStageHistory`、`redoStageHistory` |
| `src/shared/stage-dialogue.ts` | `DialogueLine`、`parseDialogue`、`buildDialogueCoverage` |
| `src/shared/stage-from-scene-build.ts` | `StageDraftBuild`、`buildStageFromDraft` |
| `src/shared/stage-from-shotplan.ts` | `BuildStageFromShotPlanInput`、`BuildStageFromShotPlanResult`、`buildStageFromShotPlan` |
| `src/shared/stage-lighting.ts` | `StageTimeOfDay`、`StageLighting`、`StageLightingPreset`、`resolveStageLighting`、`STAGE_LIGHTING_PRESETS`、`applyLightingPreset` |
| `src/shared/stage-motions.ts` | `STAGE_BONES`、`StageBone`、`StagePoseName`、`BoneRotation`、`MotionFrame`、`StageMotion`、`STAGE_MOTIONS`、`sampleStageMotion`、`isStagePoseName` |
| `src/shared/stage-paths.ts` | `smoothPath`、`pathLength`、`positionAtT`、`tangentAtT`、`pathPointsWithHeight`、`smoothPathPoints`、`normalizeTimeKeys`、`atForTime`、`simplifyPathPoints`、`CameraTrackFromPathArgs`、`cameraTrackFromPath`、`mergeCameraTrack`、`ActionTrackFromPathArgs`、`actionTrackFromPath`、`mergeActionTrack`、`poseOnlyActionTrack`、`scalePathTimes`、`pathColor` |
| `src/shared/stage-preview.ts` | `StagePreviewResolution`、`StagePreviewSize`、`stagePreviewSize`、`stagePreviewFrameCount`、`previewSizeForShot` |
| `src/shared/stage-previs-reference.ts` | `STAGE_PREVIS_REFERENCE_PROMPT` |
| `src/shared/stage-program.ts` | `ProgramSegment`、`ProgramTimeline`、`buildProgramTimeline`、`programAt`、`formatTimecode` |
| `src/shared/stage-schema.ts` | `StageVec3`、`StageAspect`、`StageEasing`、`CameraTrackSmoothing`、`StageObjectType`、`StageBackgroundKind`、`StageTransform`、`StageObject`、`StageCamera`、`CameraKeyframe`、`STAGE_PATH_KINDS`、`StagePathKind`、`STAGE_PATH_TARGET_MODES`、`StagePathTargetMode`、`StagePathPoint`、`StagePathTimeKey`、`StagePath`、`ActionKeyframe`、`ActionTrack`、`StageCameraRelation`、`StageCameraDistance`、`StageCameraHeight`、`StageCameraAim`、`StageShotFraming` …（共 44 个） |
| `src/shared/stage-shot-intent.ts` | `StageShotSolveResult`、`solveStageShotIntent` |
| `src/shared/stage-shot-list.ts` | `StageShotRow`、`buildShotList`、`shotListToCsv`、`shotListToMarkdown` |
| `src/shared/stage-timeline.ts` | `SampledCamera`、`easingProgress`、`sampleCameraTrack` |
<!-- AUTO:exports:end -->
