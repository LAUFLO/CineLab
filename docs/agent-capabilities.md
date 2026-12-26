# CineBot 能力清单

日期：2026-12-19
状态：现行
适用版本：v0.8.5
> 移动端同步：手机经隧道配对后可与桌面端完整对话（同一会话服务、同一历史记录），经既有通道工作，未新增 Agent 工具。
最后核对：2026-12-26
> 2026-12-24：`timeline_export` 写回目标改为剪辑室右侧关联的成片视频节点（首次创建、后续追加版本并选中最新，旧版本保留），返回结果新增 `filmNodeId` 并保留 `studioNodeId/outputId/path` 等兼容字段；工具注册数与 MCP 目录数量不变（149 / 156）。
> 2026-12-22：模型适配层重构、模型目录外置与模型配置简化（含参考数量上限）；未新增或修改 Agent 工具，当前注册 149 个工具，MCP 工具目录 156 个。
> 2026-12-21：导演台整体优化新增 9 个工具：`stage_set_program`（成片编排）、`stage_add_path` / `stage_update_path` / `stage_remove_path`（需确认）/ `stage_set_path_visible`（路径增改与显隐）、`stage_set_lighting`（手调光照）、`stage_add_light` / `stage_update_light` / `stage_remove_light`（需确认，独立灯光实体）；`stage_add_object` 支持 `preset` 白模道具预设；`stage_get` 摘要补充 program/paths/lighting/lights；`stage_capabilities` 补充 lightKinds 与 propPresets。当前注册 149 个工具，MCP 工具目录 156 个。
> 2026-12-21：剪辑室整体优化新增 5 个工具：`timeline_add_track`、`timeline_update_track`、`timeline_remove_track`（需确认）、`timeline_music_sync`（需确认）、`timeline_script_film`（需确认，可能产生 TTS 费用）；`timeline_update_clip` 支持 `blend` / `crop`；`timeline_export` 支持 `quality` / `hardware` / `crf`；MCP 工具目录 147 个。
> 2026-12-20：http-template 支持音频与 3D 模型（模板变量、鉴权相对地址下载、模型能力校验与模式推断、模型配置 Skill 2.4.0），未新增或修改 Agent 工具，注册数仍为 135。
> 2026-12-20：移动端 PromptBar 布局、预览浮窗层级、PromptBar 输入框焦点样式与移动网络保存失败恢复，未新增或修改 Agent 工具，注册数仍为 135。
> 2026-12-20：关于与更新页重构与启动超时兜底（设置页 UI 与渲染端启动兜底），未新增或修改 Agent 工具，注册数仍为 135。
> 2026-12-19：清理无引用旧组件 `MobileSheet`、未使用类型 `TimelineSummary` 与预览工具条空回调，仅移除死代码，未改动 Agent 工具，注册数仍为 135。
> 2026-12-19：移动端剪辑室工具栏与素材区优化（移除时间线上方工具条，底部 dock「工具」弹出编辑/字幕/时间线面板，预览/时间线/素材区竖向预算与滚动同步、素材横滑手势），仅客户端 UI 调整，未新增 Agent 工具，注册数仍为 135。
> 2026-12-19：全仓 UI 设计规范审计与 P0→P2 整改（token/圆角/菜单/管理端/移动端/check:ui 门禁），未新增或修改 Agent 工具，注册数仍为 135。
> 2026-12-19：启动加载页与失败页 UI 重做（`AppBootScreen`、静态首帧占位与主题预解析），未新增或修改 Agent 工具，注册数仍为 135。
> 2026-12-19：合并 3D 模型节点与浮层层级治理到移动端改造；调整移动端层栈与配对设置交互，未新增 Agent 工具。
> 2026-12-17：3D 模型节点（查看/重贴图/连线导演台机位）、浮层层级分组栈与提示优化落地；未新增 Agent 工具，注册数仍为 135。
> 2026-12-16：新增 Nano Banana 3、FLUX Klein/3.1 Video、HappyWan、Kling 4.5、Pika H3、Vidu i2.5、Krea 3（经 fal）、PixVerse V7、Seedance 2.6/Flash 等模型预设（Seedance 2.6 模型 ID 待官方 API 上线后核对），模型配置技能自动枚举同步；未新增 Agent 工具。
> 2026-12-16：节点上方工具栏默认项优化（图片/视频各 6 项，上限统一为 6），未新增 Agent 工具。
> 2026-12-16：模型预设扩展不改变工具注册数（135 个不变）与确认规则。
> 2026-12-16：全应用动效补齐（菜单/弹窗/Toast 入场、按钮按压、加号悬停放大、节点入场与脉冲、拖放提示），未新增 Agent 工具。
> 2026-12-16：项目中心头部刷新动作改为幽灵文字按钮（加载时禁用），页头改为左品牌右动作单行布局（无横向分隔线）；未新增 Agent 工具。
> 2026-12-16：托盘后台运行时点击任务栏/桌面图标统一唤醒最近活跃窗口（允许多开时同进程新建窗口），未新增 Agent 工具。
> 2026-12-15：远端（手机）发起的 Agent 回合工具在手机渲染端执行，确认/拒绝走 RPC；桌面窗口不参与。
> 2026-12-15：移动端事件通道修复后，Agent 流式事件与工具确认在移动端实时可见（未新增工具）。
> 2026-12-15：`canvas_delete_node` 对已不存在的节点幂等返回成功（`alreadyDeleted: true`），避免重试/并发时误报失败；未新增工具。
关联：`docs/code-map/06-agent.md`
> v0.6.2 同步：模型配置协议与请求、预设差异自动推导、Discord 社群入口。
> v0.7.0 同步：135 个工具注册数不变；服务端时间线渲染在无 drawtext 的 ffmpeg 上跳过水印降级（不影响 Agent 工具面）。
> v0.7.2 同步：135 个工具注册数不变；项目权限管理走协作面板与管理端，未新增 Agent 工具。

当前注册 149 个工具，覆盖画布、剪辑室、导演台、拉片、生成提案、资产库、提示词模板、风格、配色、动作姿势、素材处理、项目管理、技能和技能管理。导演台新增成片编排、路径、光照与独立灯光工具，`stage_add_object` 支持道具预设。动作姿势库新增 7 个 `pose_*` 工具；风格库官方数量已扩展到 75 个，画布上传写入项目资产；均复用既有风格/素材工具，不新增风格工具。供应商排查新增 `provider_inspect`、`provider_request_preview`、`provider_logs`、`provider_repair_request`、`provider_plugin_reload`。模型配置新增「协议与请求」编辑和预设差异自动推导；官方社群新增 Discord 入口。配色已开放 `palette_list`、`palette_search`、`palette_read`、`palette_apply`：前三个只读，`palette_apply` 只给图片/视频节点挂配色参数；生成时由主进程拼接纯文字色值约束，不发送色条参考图；MCP 默认待确认；配色库写工具 `palette_create/update/delete` 不开放，写操作只走 UI。
本文件记录已开放给 CineBot 的能力、参数校验、确认规则和回合撤销方式。
所有写操作都走命令层；UI 和 Agent 共用执行器。

## 0. 全部工具索引

### 画布（12）

`canvas_get`、`canvas_update_title`、`canvas_update_text`、`canvas_move_node`、`canvas_add_node`、`canvas_connect`、`canvas_remove_edge`、`canvas_delete_node`、`canvas_group`、`canvas_ungroup`、`canvas_node_operations`、`canvas_node_operation`

### 生成与资产（5）

`generation_catalog`、`generation_propose`、`library_search`、`asset_ingest`、`stem_separate`

### 提示词、风格与动作姿势（19）

`preset_list`、`preset_search`、`preset_read`、`preset_create`、`preset_update`、`preset_delete`、`style_list`、`style_search`、`style_read`、`style_create`、`style_update`、`style_delete`、`pose_list`、`pose_search`、`pose_read`、`pose_create`、`pose_update`、`pose_delete`、`pose_apply`

动作姿势相关说明：`pose_apply` 会把姿势图加入目标节点的 `poseRefs`，并在提示词末尾插入 `@名称・视角`；官方姿势只读，自定义姿势可写。`pose_create` / `pose_update` 的 `views[].imagePath` 只接受本机绝对路径，`category` 可传官方分类或自定义分类名称。画布中的姿势胶囊按原文宽度对齐、背景外扩，名称与视角分隔符统一为全角，避免文字超出胶囊和光标偏移。新建动作姿势表单的名称、英文名称、分类三列一行。官方分类只读，自定义分类可在浮窗和资产库中新建、改名、删除；分类只存元数据，不生成物理子目录，资产库特殊库只展示一级入口。分类弹窗层级高于姿势浮窗，自定义分类横向排列可一行放多个，输入框与按钮统一 28px 高，新建/保存在左、关闭在最右；资产库目录计数使用固定宽度列右对齐。

### 配色（4）

`palette_list`、`palette_search`、`palette_read`、`palette_apply`

`palette_apply` 只修改图片/视频节点的配色参数，不会立即生成或给已有结果调色；生成时使用纯文字色值约束；MCP 默认返回 `pending_confirmation`。

### 导演台（33）

`stage_get`、`stage_capabilities`、`stage_add_object`、`stage_add_objects`、`stage_transform_object`、`stage_add_camera`、`stage_transform_camera`、`stage_add_shot`、`stage_update_shot`、`stage_remove_shot`、`stage_set_camera_track`、`stage_set_background`、`stage_update_object`、`stage_export_preview`、`stage_set_active_camera`、`stage_remove_object`、`stage_set_shot_intent`、`stage_clear_shot_intent`、`stage_auto_coverage`、`stage_dialogue_coverage`、`stage_from_scene_image`、`stage_capture`、`stage_set_action_track`、`stage_previs_plan`、`stage_set_program`、`stage_add_path`、`stage_update_path`、`stage_remove_path`、`stage_set_path_visible`、`stage_set_lighting`、`stage_add_light`、`stage_update_light`、`stage_remove_light`

### 流水线（22）

`pipeline_run` 默认幂等：已有节点按 changeId 跳过，保留用户拖动后的位置；`pipeline_focus` 按场或镜聚焦，场组自动退远、单镜保持 2 倍。

`pipeline_get`、`pipeline_plan`、`pipeline_run`、`pipeline_retry`、`pipeline_cancel`、`pipeline_focus`、`shotplan_get`、`shotplan_validate`、`shotplan_rebuild_unit`、`shotplan_to_stage`、`story_to_shotplan`、`story_standardize`、`shotplan_to_prompts`、`timeline_assemble`、`document_set_kind`、`story_save`、`shotplan_update`、`story_get`、`asset_get`、`asset_update`、`generation_batch`、`previs_render`

### 剪辑室（23）

`timeline_get`、`timeline_select_clips`、`timeline_set_video`、`timeline_move_clips`、`timeline_trim_clip`、`timeline_split_clips`、`timeline_split_by_shots`、`timeline_beat_markers`、`timeline_beat_split`、`timeline_remove_clips`、`timeline_update_clip`、`timeline_set_track`、`timeline_add_marker`、`timeline_auto_subtitles`、`timeline_remove_silence`、`timeline_set_transition`、`timeline_export`、`timeline_export_subtitles`、`timeline_add_track`、`timeline_update_track`、`timeline_remove_track`、`timeline_music_sync`、`timeline_script_film`

### 拉片（11）

`film_study_get`、`film_study_get_insights`、`film_study_create_insights`、`film_study_auto`、`film_study_update_segment`、`film_study_extract_subtitles`、`film_study_export`

### 能力与技能（7）

`capability_catalog`、`capability_search`、`skill_list`、`skill_read`、`skill_toggle`、`skill_create`、`skill_import`

### 供应商排查（5）

`provider_inspect`、`provider_request_preview`、`provider_logs`、`provider_repair_request`、`provider_plugin_reload`

### 项目（3）

`project_create`、`project_open`、`project_export`

`workflow_list`、`workflow_save`、`workflow_apply`

## 1. 画布

| 工具 | 能力 ID | 只读 | 确认 | 回合撤销 | 共用执行器 |
|---|---|---|---|---|---|
| `canvas_remove_edge` | `canvas.removeEdge` | 否 | 是 | 画布历史 | `useCanvasStore.removeEdges(ids, turnId)`，UI 边菜单同源 |
| `canvas_update_text` | `canvas.updateText` | 否 | 是 | 画布历史 | `CanvasCommand.updateText`，文本编辑器同源 |

参数校验：

- `canvas_remove_edge`：需要 `edgeId`，或 `sourceNodeId + targetNodeId`；两端必须在 scope 内；运行时校验连线存在且与选中节点相关。
- `canvas_update_text`：`nodeId` 必须选中；`text` 必须为字符串，最多 100000 字符；只允许文本节点。

`canvas_get` 现在额外返回最多 200 条连线摘要（`id / source / target / role`），便于查找 `edgeId`。

## 2. 剪辑室

| 工具 | 能力 ID | 只读 | 确认 | 回合撤销 |
|---|---|---|---|---|
| `timeline_set_video` | `timeline.setVideo` | 否 | 否 | 时间线历史 |
| `timeline_split_by_shots` | `timeline.splitByShots` | 否 | 是 | 时间线历史 |
| `timeline_beat_markers` | `timeline.beatMarkers` | 否 | 否 | 时间线历史 |
| `timeline_beat_split` | `timeline.beatSplit` | 否 | 是 | 时间线历史 |

实现说明：

- 画幅、分辨率、帧率、背景走 `TimelineCommand.setTimelineVideo` / `setTimelineBackground`。
- 镜头切分、节拍标记、节拍切分复用 `src/shared/timeline-tools.ts` 中的 `buildSplitByShotsPlan`、`buildBeatMarkerPlan`、`buildBeatSplitPlan`。
- UI 的自动粗剪确认卡和 Agent 工具共用 `src/renderer/src/studio/timeline-plan-runner.ts`。
- 同一轮 Agent 的多条时间线命令通过 `turnId` 合并为一条撤销记录。
- `timeline_set_video` 的宽高必须成对、为偶数且在 16-7680 / 16-4320 范围内；`fps` 为 1-120。
- 镜头切分要求未静音视频片段，节拍源要求未静音音频或视频片段。

## 3. 导演台

| 工具 | 能力 ID | 只读 | 确认 | 回合撤销 |
|---|---|---|---|---|
| `stage_add_objects` | `stage.addObjects` | 否 | 否 | 场景历史 |
| `stage_transform_camera` | `stage.transformCamera` | 否 | 否 | 场景历史 |
| `stage_add_shot` | `stage.addShot` | 否 | 否 | 场景历史 |
| `stage_update_shot` | `stage.updateShot` | 否 | 否 | 场景历史 |
| `stage_remove_shot` | `stage.removeShot` | 否 | 是 | 场景历史 |
| `stage_set_camera_track` | `stage.setCameraTrack` | 否 | 是 | 场景历史 |
| `stage_set_background` | `stage.setBackground` | 否 | 否 | 场景历史 |
| `stage_update_object` | `stage.updateObject` | 否 | 否 | 场景历史 |
| `stage_export_preview` | `stage.exportPreview` | 否 | 是 | 画布历史（导出节点） |
| `stage_set_shot_intent` | `stage.setShotIntent` | 否 | 否 | 场景历史 |
| `stage_clear_shot_intent` | `stage.clearShotIntent` | 否 | 否 | 场景历史 |
| `stage_auto_coverage` | `stage.autoCoverage` | 否 | 否 | 场景历史 |
| `stage_dialogue_coverage` | `stage.dialogueCoverage` | 否 | 否 | 场景历史 |
| `stage_from_scene_image` | `stage.fromSceneImage` | 否 | 是 | 场景历史（调用模型） |
| `stage_set_action_track` | `stage.setActionTrack` | 否 | 否 | 场景历史 |
| `stage_previs_plan` | `stage.previsPlan` | 否 | 否 | 无（仅确认批量计划） |
| `stage_set_program` | `stage.setProgram` | 否 | 否 | 场景历史 |
| `stage_add_path` | `stage.addPath` | 否 | 否 | 场景历史 |
| `stage_update_path` | `stage.updatePath` | 否 | 否 | 场景历史 |
| `stage_remove_path` | `stage.removePath` | 否 | 是 | 场景历史 |
| `stage_set_path_visible` | `stage.setPathVisible` | 否 | 否 | 场景历史 |
| `stage_set_lighting` | `stage.setLighting` | 否 | 否 | 场景历史 |
| `stage_add_light` | `stage.addLight` | 否 | 否 | 场景历史 |
| `stage_update_light` | `stage.updateLight` | 否 | 否 | 场景历史 |
| `stage_remove_light` | `stage.removeLight` | 否 | 是 | 场景历史 |

实现说明：

- 机位变换复用 `StageCommand.updateCamera`，UI 检查器同源。
- 镜头增删改、机位关键帧、背景分别复用 `StageCommand.addShot / updateShot / removeShot / setCameraTrack / setBackground`。
- 对象姿势、颜色和可见性复用 `StageCommand.setPose / setColor / setVisible`。
- 导出白模预演复用 `src/renderer/src/stage/preview-runner.ts`，UI 的 StageWindow 和 Agent 同源。
- Agent 写场景前会自动打开导演台，确保修改可见并进入场景撤销历史。
- 同一轮场景命令通过 `turnId` 合并为一条撤销记录；本轮撤销时 `agentStore.undoLastTurn` 会同时回退画布与场景。
- 导出参数：`shotId` 必填；`resolution` 为 `720p / 1080p`；`fps` 为 `24 / 30`。
- 语义镜头通过 `solveStageShotIntent` 解算成 `cameraTrack`；支持单/双/群体构图，Agent 只写关系，不猜坐标。
- 场景图通过 `scene:analyze` 调用用户配置的多模态文本模型，生成 objects/camera；图片会发送给该模型。
- `stage_add_object` 支持 `preset`（白模道具预设名或中文别名，与 `type` 至少提供一个）。
- 成片编排、路径、光照与独立灯光分别复用 `StageCommand.setProgram / addPath·updatePath·removePath·setPathVisible / setLighting / addLight·updateLight·removeLight`；光照预设不改动独立灯光实体。
- `stage_capabilities` 返回 `lightKinds` 与 `propPresets`（预设名 + 中文标签）。

## 4. 拉片

拉片不是独立工作台：主入口是视频节点上的「逐帧拉片」，结果直接回画布。工具同样按节点动作设计。

| 工具 | 能力 ID | 只读 | 确认 | 回合撤销 |
|---|---|---|---|---|
| `film_study_get` | `film.studyGet` | 是 | 否 | 不适用 |
| `film_study_get_insights` | `film.studyGetInsights` | 是 | 否 | 不适用 |
| `film_study_create_insights` | `film.studyCreateInsights` | 否 | 否 | 画布历史（洞察节点 + 分组） |
| `film_study_get_shot` | `film.studyGetShot` | 是 | 否 | 不适用 |
| `film_study_update_shot` | `film.studyUpdateShot` | 否 | 否 | 拉片快照 |
| `film_study_split_scenes` | `film.studySplitScenes` | 否 | 是 | 拉片快照 |
| `film_study_auto` | `film.studyAuto` | 否 | 是 | 画布历史（拉片节点 + 输出节点） |
| `film_study_update_segment` | `film.studyUpdateSegment` | 否 | 否 | 拉片快照 + 时间线式撤销提示 |
| `film_study_extract_subtitles` | `film.studyExtractSubtitles` | 否 | 是 | 拉片快照 |
| `film_study_export` | `film.studyExport` | 否 | 否（保存对话框确认） | 不适用 |

实现说明：

- `nodeId` 可以是拉片节点，也可以是它上游的视频节点；`studyId` 可直接指定。
- `film_study_get_insights` 读取拉片的剧情线、结构角色、观众情绪点与宏观分析；`film_study_create_insights` 在画布上创建剧情结构 / 情绪曲线 / 宏观分析三个文本节点并打成「剧情洞察」组。
- `film_study_get` 返回 L0 摘要：镜头数、场数、制作方式占比、场次；单镜细节用 `film_study_get_shot` 按镜号读取。
- `film_study_update_shot` 改单镜字段；`film_study_split_scenes` 只重跑分场。
- `film_study_auto` 需要已配置支持图片输入的视觉模型；未配置时返回错误且不创建拉片节点。
- `film_study_auto` 复用 `src/renderer/src/canvas/nodes/film-study-runner.ts` 创建拉片节点，并复用 `useFilmStudyStore.runAuto` 执行自动拉片。
- 拉片期间创建的拉片节点、镜头四节点（首帧/尾帧/视频/文本）、分镜表、场景/风格/音频节点通过 `beginToolTurn` 合并为一条画布撤销记录。
- `film_study_update_segment` 可修改标题、时间、类型、结构角色、景别、机位、运镜、光线、画面描述、提示词、人声、音乐和备注；修改前把整份 study 快照存入 `useFilmStudyStore.rememberFilmTurn`，本轮撤销时恢复。
- `film_study_extract_subtitles` 调用本地字幕运行时提取内嵌字幕；执行前确认，修改同样进入拉片快照。
- 输出选项：`storyboard / sheet / insight / motion / music`，默认生成分镜组、分镜表和剧情洞察。
- 导出格式：`markdown / bundle`；markdown 读取分镜表文本节点后保存，bundle 导出完整拉片包；使用原生保存对话框，用户可取消。

## 5. 测试覆盖

- `src/shared/__tests__/canvas-commands.test.ts`：`updateText`、非文本节点拒绝、`removeEdge`。
- `src/shared/__tests__/stage-commands.test.ts`：镜头增删改、机位关键帧、背景、预览效果。
- `src/shared/__tests__/node-operation-specs.test.ts`：节点操作参数和可执行性。
- `src/main/agent/__tests__/capabilities.test.ts`：能力注册表投影和能力搜索。
- `src/main/agent/__tests__/tools.test.ts`：新工具的参数校验、只读过滤、确认规则、时间线写工具标记。
- 现有 `timeline-tools.test.ts` 覆盖镜头切分和节拍计划生成。

## 6. 节点操作桥

| 工具 | 能力 ID | 只读 | 确认 | 回合撤销 |
|---|---|---|---|---|
| `canvas_node_operations` | `canvas.nodeOperations` | 是 | 否 | 不适用 |
| `canvas_node_operation` | `canvas.nodeOperation` | 否 | 按操作 | 画布历史 |

实现说明：

- `src/shared/node-operation-specs.ts` 声明每个操作是否 Agent 可执行、需要的 itemId、参数和确认规则。
- `src/renderer/src/canvas/nodes/node-operation-runner.ts` 是 UI 和 Agent 共用的执行器；UI 传入 dialog host，Agent 不传。
- Agent 可直接执行的操作：宫格切分、裁剪、深度动作捕捉、片段截取、分离音视频（含人声提取 / 背景音提取）、抽帧、逐帧拉片、画面裁切、去字幕、视频抠像、抠图、片段重拍、智能续写。
- 元素编辑（元素替换 / 消除 / 修改）需要打开界面选帧、框选元素并选择视频编辑模型，Agent 调用会返回需要 UI 的提示。
- `outpaint` 不再直接执行；它必须通过 `generation_propose` 选择图片模型，比例精确优先、无精确选项时自动近似，完全无法控制比例的模型返回可读错误。
- `video-crop` 的 `itemId=custom` 需要 `params.ratio`（例如 `4:5`）；不传或格式非法时 Agent 会收到可读错误。
- `split-av` 必须传 `itemId`：视频节点可用 `av` / `vocal` / `background`，音频节点只暴露 `vocal` / `background`；人声/背景音返回 `taskId`，完成后由界面自动写入。
- `cutout` 支持 `itemId: auto`（默认）和 `itemId: box`；`box` 需要 `params.rect`（原图像素坐标），否则只能走界面框选。
- `layer-split` 不再直接执行；它通过 `generation_propose` 选择声明 `layer` 模式的模型，支持自动（留空）、提示词、框选、框选 + 提示词；框选传 `params.rect`。
- 图层合并/分离/放回使用独立工具：`layer_merge`（本地 Canvas 合成，不调模型）、`layer_detach`（需确认，默认放源节点右侧，可选 `x/y/width/height`）、`layer_attach`（需确认，有下游连线或已编辑会拒绝）。
- `canvas_node_operations` 额外返回 `outputTarget`：`new-node` 表示执行后新建节点并连线，`version` 表示写回当前节点版本栈；规则见 `src/shared/node-operation-specs.ts` 与 [01 画布](code-map/01-canvas.md)。
- 需要模型或蒙版交互的 14 个操作显式标记 `executable: false`，提示词仍会通过 `canvas_node_operations` 返回。
- 其中 10 个模型类操作标记 `generationProposable: true`，Agent 用 `generation_propose` 传 `operationId` / `itemId` 自动复用提示词；3 个蒙版操作仍需界面涂抹。
- 生成提案同样遵循 `outputTarget`：`new-node` 操作在确认时创建占位节点并连线，主进程把 `request.nodeId` 改写到新节点后再入队；提案卡显示输出方式。
- 新增节点操作只需要改 `node-operations.ts`、`node-operation-specs.ts` 和 `node-operation-runner.ts`，不需要新增工具。

## 7. 生成提案扩展

`generation_propose` 新增：

- `operationId`：复用节点操作提示词，例如 `character-sheet`、`grid-generate`
- `itemId`：选择操作菜单项
- `mask`：PNG data URL 蒙版，仅图片编辑模型

传 `operationId` 时，目标节点当前图片会自动作为 reference，并写入 `request.op`。

## 8. 能力目录

| 工具 | 能力 ID | 只读 | 说明 |
|---|---|---|---|
| `capability_catalog` | `capability.catalog` | 是 | 返回当前空间、可用工具、选中节点操作、时间线摘要、导演台镜头、拉片摘要 |
| `capability_search` | `capability.search` | 是 | 按关键词搜索已注册工具，返回名称、说明、作用域、只读性和确认级别 |

`canvas_get` 的 `selectedNodes` 现在额外返回 `availableOperations`、`status` 和 `progress`；长任务可以用它查看节点进度。

## 8.1 供应商排查

| 工具 | 能力 ID | 只读 | 说明 |
|---|---|---|---|
| `provider_inspect` | `provider.inspect` | 是 | 读取供应商/模型配置、参数、输入、模式、输出契约和 `profileOverrides`；不返回 Key |
| `provider_request_preview` | `provider.requestPreview` | 是 | 用模型默认参数或覆盖参数构建 method/URL/headers/body 预览；不发送请求，认证头脱敏 |
| `provider_logs` | `provider.logs` | 是 | 读取脱敏后的本地适配器日志与主进程日志尾部；支持 providerId/adapterId 过滤 |
| `provider_repair_request` | `provider.repairRequest` | 是 | 读取 `repair-request.json` 与脱敏日志，返回修复提示词；不修改文件 |
| `provider_plugin_reload` | `provider.pluginReload` | 否 | 重载本地适配器进程；需用户确认，会中断运行中的请求 |

三个只读查询工具与两个适配器修复工具均为 `executor: main`；MCP 分类为「适配器」。

## 9. 已知限制

- 场景撤销依赖导演台处于打开状态；Agent 写场景会自动打开导演台，手动关闭后再次撤销会作用到当前场景。
- 拉片导出和场景导出的本地文件不会随画布撤销删除。
- 模型类节点操作通过 `generation_propose` 登记提案，用户确认后才提交；蒙版类操作仍需界面涂抹。
- 深度动作捕捉、抠图、视频抠像等长时间任务在启动后异步完成；回合撤销会移除占位节点，但不会取消已启动的本地任务。图层分离走模型生成任务，不依赖本地视觉组件。人声/背景音分离在占位节点、组或源视频被删除/撤销时会取消任务。
- 同一轮多个空间的修改分别进入画布、时间线、场景和拉片快照；跨空间撤销是逐域回退，不是单一原子事务。

## 10. 变更记录

- 2026-11-11：Phase 1–4 合并入 main。新增节点操作桥、能力目录、导演台镜头/运镜/背景、拉片段落编辑/字幕提取、生成提案 operationId/itemId/mask。
- 2026-11-10：Phase 1 首批工具（连线删除、文本正文、时间线画幅/镜头/节拍、导演台机位/预演、拉片读取/自动/导出）。

