# MCP server

日期：2026-12-03
状态：现行
适用版本：v0.8.3
最后核对：2026-12-23

> 外部 Agent 通过 MCP（Model Context Protocol）连接 CineLab。
> 只监听 `127.0.0.1`，使用 Bearer token 认证。
> 默认开启只读模式与写操作确认，生成类工具默认拒绝；三者都能在设置页调整。

## 1. 在应用内配置

打开「设置 → MCP」，可以完成全部配置：

- 查看 server 运行状态、版本、地址和端口；
- 显示 / 隐藏 / 复制 token，重置 token（旧 token 立即失效，客户端配置自动更新）；
- 一键复制 HTTP 或 stdio 的客户端配置，支持 Claude Desktop、Cursor、Cline、Windsurf、Codex、Trae、Qoder、WorkBuddy 等常用客户端；
- 打开 `mcp.json` 所在目录；
- 开关 MCP server、开关只读模式、开关写操作确认、允许外部 Agent 提交生成；
- 查看全部已注册工具及只读 / 写 / 危险标记。

修改开关后立即生效，不需要重启应用。关闭 server 会断开已连接的会话，并删除 `mcp.json`。

## 2. 配置文件

应用启动时在用户数据目录写入：

```text
Windows: %APPDATA%\cinelab\mcp.json
macOS:   ~/Library/Application Support/cinelab/mcp.json
```

```json
{
  "version": 1,
  "url": "http://127.0.0.1:7788/mcp",
  "token": "<随机 token>",
  "serverVersion": "0.4.6",
  "stdio": {
    "command": "C:\\...\\CineLab.exe",
    "args": ["C:\\...\\out\\main\\cinelab-mcp.js"],
    "env": { "ELECTRON_RUN_AS_NODE": "1" }
  },
  "pid": 1264,
  "startedAt": "2026-11-24T07:00:00.000Z"
}
```

- `token` 首次启动生成，之后跨重启复用；删除 `mcp.json` 会重新生成。
- 设置页可以重置 token；重置后旧 token 立即失效，已连接的客户端需要更新配置后重新连接，下方客户端配置会自动更新。
- 端口默认 `7788`，被占用时顺延到 `7789`–`7792`；实际地址以 `url` 为准。
- 文件权限为 `0600`；不要把 `mcp.json` 提交到仓库或发给别人。
- 应用正常退出或关闭 MCP server 时删除 `mcp.json`。

## 3. HTTP 配置

适合配置里能填 `url` 字段的客户端，需要 CineLab 保持运行。

```json
{
  "mcpServers": {
    "cinelab": {
      "url": "http://127.0.0.1:7788/mcp",
      "headers": {
        "Authorization": "Bearer <mcp.json 里的 token>"
      }
    }
  }
}
```

## 4. stdio 配置

适合只能填 `command` / `args` 字段的客户端。客户端会启动一个桥接进程，转发到本机 HTTP server；能力与 HTTP 完全一致。

客户端只支持 stdio 时，使用 `mcp.json` 里的 `stdio` 块：

```json
{
  "mcpServers": {
    "cinelab": {
      "command": "C:\\...\\CineLab.exe",
      "args": ["C:\\...\\out\\main\\cinelab-mcp.js"],
      "env": {
        "ELECTRON_RUN_AS_NODE": "1"
      }
    }
  }
}
```

`cinelab-mcp.js` 是薄桥接进程：通过 stdio 接收 MCP 消息，再转发到本地 HTTP server。它不承载业务逻辑，也不提供额外命令。

## 5. 只读模式

设置页开启「只读模式」后：

- 所有写工具直接返回 `MCP 当前为只读模式`，不弹确认框；
- 只读工具（项目、画布、模型、资产、能力、技能、拉片读取等）正常工作；
- 适合让外部 Agent 先分析项目，再由用户手动执行修改。

不提供「免确认」开关：写操作已经直接执行，只读模式是唯一的安全阀。

## 6. 工具

共 156 个工具，按类别如下。写工具直接执行，只读模式下全部拒绝。

### 6.1 适配器（8）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `local_adapter_list` | 列出本地适配器 | 是 |  |
| `local_adapter_reload` | 重载本地适配器 | 否 |  |
| `local_adapter_logs` | 读取适配器日志 | 是 |  |
| `provider_inspect` | 读取供应商/模型配置 | 是 |  |
| `provider_request_preview` | 预览模型请求 | 是 |  |
| `provider_logs` | 读取脱敏供应商日志 | 是 |  |
| `provider_repair_request` | 读取适配器修复请求与提示词 | 是 |  |
| `provider_plugin_reload` | 重载本地适配器（需确认） | 否 |  |

### 6.2 项目（8）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `project_list` | 最近项目 | 是 |  |
| `project_current` | 当前项目 | 是 |  |
| `project_create` | 创建项目 | 否 |  |
| `project_open` | 打开项目 | 否 |  |
| `project_export` | 导出项目 | 否 |  |
| `workflow_list` | 列出工作流 | 是 |  |
| `workflow_save` | 保存工作流 | 否 |  |
| `workflow_apply` | 应用工作流 | 否 |  |

### 6.3 画布（15）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `canvas_get` | 读取画布 | 是 |  |
| `canvas_remove_edge` | 删除连线 | 否 | 是 |
| `canvas_update_text` | 修改节点正文 | 否 |  |
| `canvas_update_title` | 修改节点标题 | 否 |  |
| `canvas_move_node` | 移动节点 | 否 |  |
| `canvas_add_node` | 创建节点 | 否 |  |
| `canvas_connect` | 连接节点 | 否 |  |
| `canvas_delete_node` | 删除节点 | 否 | 是 |
| `canvas_group` | 分组节点 | 否 |  |
| `canvas_ungroup` | 解散分组 | 否 |  |
| `canvas_node_operations` | 列出节点操作 | 是 |  |
| `canvas_node_operation` | 执行节点操作 | 否 |  |
| `layer_merge` | 合并图层 | 否 |  |
| `layer_detach` | 分离图层 | 否 |  |
| `layer_attach` | 放回图层 | 否 |  |

### 6.4 生成（2）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `generation_catalog` | 列出模型 | 是 |  |
| `generation_start` | 提交生成 | 否 |  |

### 6.5 剪辑室（24）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `timeline_get` | 读取时间线 | 是 |  |
| `timeline_set_video` | 设置画幅参数 | 否 |  |
| `timeline_select_clips` | 选择片段 | 是 |  |
| `timeline_move_clips` | 移动片段 | 否 |  |
| `timeline_trim_clip` | 裁剪片段 | 否 |  |
| `timeline_split_clips` | 切分片段 | 否 |  |
| `timeline_split_by_shots` | 按镜头切分 | 否 |  |
| `timeline_beat_markers` | 添加节拍标记 | 否 |  |
| `timeline_beat_split` | 按节拍切分 | 否 |  |
| `timeline_remove_clips` | 删除片段 | 否 | 是 |
| `timeline_update_clip` | 修改片段 | 否 |  |
| `timeline_set_track` | 设置轨道 | 否 |  |
| `timeline_add_marker` | 添加标记 | 否 |  |
| `timeline_auto_subtitles` | 自动字幕 | 否 |  |
| `timeline_remove_silence` | 删除静音 | 否 | 是 |
| `timeline_set_transition` | 设置转场 | 否 |  |
| `timeline_export` | 导出时间线 | 否 |  |
| `timeline_export_subtitles` | 导出字幕 VTT | 否 |  |
| `timeline_open` | 打开剪辑室（传 `nodeId` 打开已有，省略则创建） | 否 |  |
| `timeline_add_track` | 添加视频/音频/字幕轨道 | 否 |  |
| `timeline_update_track` | 重命名或调整轨道高度 | 否 |  |
| `timeline_remove_track` | 删除非主轨及其中片段（需确认） | 否 | 是 |
| `timeline_music_sync` | 音乐卡点：按节拍切分视频轨并可选转场/标记（需确认） | 否 |  |
| `timeline_script_film` | 文案成片：拆句、可选 TTS 配音并组装时间线（需确认，可能产生 TTS 费用） | 否 |  |

### 6.6 导演台（34）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `stage_get` | 读取导演台 | 是 |  |
| `stage_capabilities` | 读取导演台能力 | 是 |  |
| `stage_add_object` | 添加对象 | 否 |  |
| `stage_transform_object` | 变换对象 | 否 |  |
| `stage_add_camera` | 添加机位 | 否 |  |
| `stage_transform_camera` | 调整机位 | 否 |  |
| `stage_add_shot` | 添加镜头 | 否 |  |
| `stage_update_shot` | 修改镜头 | 否 |  |
| `stage_remove_shot` | 删除镜头 | 否 | 是 |
| `stage_set_camera_track` | 设置运镜 | 否 |  |
| `stage_set_background` | 设置背景 | 否 |  |
| `stage_update_object` | 修改对象 | 否 |  |
| `stage_export_preview` | 导出预演 | 否 |  |
| `stage_set_active_camera` | 切换活动机位 | 否 |  |
| `stage_remove_object` | 删除对象 | 否 | 是 |
| `stage_set_shot_intent` | 设置镜头意图 | 否 |  |
| `stage_clear_shot_intent` | 清除镜头意图 | 否 |  |
| `stage_auto_coverage` | 自动分镜 | 否 |  |
| `stage_dialogue_coverage` | 按对白分镜 | 否 |  |
| `stage_add_objects` | 批量添加对象 | 否 |  |
| `stage_from_scene_image` | 从场景图生成白膜 | 否 |  |
| `stage_set_action_track` | 设置动作轨 | 否 |  |
| `stage_previs_plan` | 预演计划确认 | 否 |  |
| `stage_capture` | 截图到画布 | 否 |  |
| `stage_open` | 打开导演台（传 `nodeId` 打开已有，省略则创建） | 否 |  |
| `stage_set_program` | 成片编排 | 否 |  |
| `stage_add_path` | 添加路径 | 否 |  |
| `stage_update_path` | 修改路径 | 否 |  |
| `stage_remove_path` | 删除路径 | 否 | 是 |
| `stage_set_path_visible` | 路径显隐 | 否 |  |
| `stage_set_lighting` | 设置光照 | 否 |  |
| `stage_add_light` | 添加灯光 | 否 |  |
| `stage_update_light` | 修改灯光 | 否 |  |
| `stage_remove_light` | 删除灯光 | 否 | 是 |

### 6.7 流水线（22）

| 工具 | 作用 | 只读 | 确认 | 生成 |
|---|---|---|---|---|
| `pipeline_get` | 读取流水线状态 | 是 |  |  |
| `pipeline_plan` | 生成预演编排计划 | 是 |  |  |
| `pipeline_run` | 执行预演编排 | 否 | 是 |  |
| `pipeline_retry` | 重跑流水线计划 | 否 | 是 |  |
| `pipeline_cancel` | 取消流水线计划 | 是 |  |  |
| `story_get` | 读取剧本结构 | 是 |  |  |
| `story_save` | 保存剧本 | 否 | 是 |  |
| `story_to_shotplan` | 剧本转分镜骨架 | 是 |  |  |
| `story_standardize` | 剧本转标准格式 | 否 |  |  |
| `shotplan_get` | 读取分镜表 | 是 |  |  |
| `shotplan_update` | 保存分镜表 | 否 | 是 |  |
| `shotplan_validate` | 校验分镜表 | 是 |  |  |
| `shotplan_to_stage` | 分镜转导演台 | 否 |  |  |
| `shotplan_to_prompts` | 分镜转提示词任务 | 是 |  |  |
| `shotplan_rebuild_unit` | 重建单镜单元 | 否 |  |  |
| `asset_get` | 读取资产锚定 | 是 |  |  |
| `asset_update` | 更新资产锚定 | 否 | 是 |  |
| `document_set_kind` | 设置文档类型 | 否 |  |  |
| `timeline_assemble` | 组装时间线 | 否 | 是 |  |
| `generation_batch` | 按生成单元建节点/提交 | 否 | 是 | 是 |
| `previs_render` | 导出场景预演 | 否 | 是 | 是 |

### 6.8 拉片（13）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `film_study_get` | 读取拉片 | 是 |  |
| `film_study_get_shot` | 读取镜头 | 是 |  |
| `film_study_update_shot` | 修改镜头 | 否 |  |
| `film_study_split_scenes` | 自动分场 | 否 |  |
| `film_study_auto` | 自动拉片 | 否 |  |
| `film_study_export` | 导出拉片 | 否 |  |
| `film_study_update_segment` | 修改段落 | 否 |  |
| `film_study_extract_subtitles` | 提取字幕 | 否 |  |
| `film_study_get_insights` | 读取拉片洞察 | 是 |  |
| `film_study_create_insights` | 创建拉片洞察节点 | 否 |  |

### 6.9 资产（3）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `library_search` | 搜索资产库 | 是 |  |
| `asset_ingest` | 素材入库 | 否 |  |
| `stem_separate` | 人声/背景音分离 | 否 |  |

### 6.10 提示词模板（6）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `preset_list` | 列出提示词模板 | 是 |  |
| `preset_search` | 搜索提示词模板 | 是 |  |
| `preset_read` | 读取提示词模板 | 是 |  |
| `preset_create` | 创建提示词模板 | 否 |  |
| `preset_update` | 修改提示词模板 | 否 |  |
| `preset_delete` | 删除提示词模板 | 否 | 是 |

### 6.11 风格（6）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `style_list` | 列出风格 | 是 |  |
| `style_search` | 搜索风格 | 是 |  |
| `style_read` | 读取风格 | 是 |  |
| `style_create` | 创建风格 | 否 |  |
| `style_update` | 修改风格 | 否 |  |
| `style_delete` | 删除风格 | 否 | 是 |

### 6.11.1 动作姿势（7）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `pose_list` | 列出动作姿势 | 是 |  |
| `pose_search` | 搜索动作姿势 | 是 |  |
| `pose_read` | 读取动作姿势 | 是 |  |
| `pose_create` | 创建动作姿势 | 否 |  |
| `pose_update` | 修改动作姿势 | 否 |  |
| `pose_delete` | 删除动作姿势 | 否 | 是 |
| `pose_apply` | 应用到画布节点 | 否 |  |

### 6.11.2 配色（4）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `palette_list` | 列出官方/用户配色 | 是 |  |
| `palette_search` | 按名称、颜色值或颜色名称搜索 | 是 |  |
| `palette_read` | 读取单个配色 | 是 |  |
| `palette_apply` | 把配色挂到图片/视频节点；默认待确认 | 否 |  |

### 6.12 能力（2）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `capability_catalog` | 能力目录 | 是 |  |
| `capability_search` | 搜索能力 | 是 |  |

### 6.13 技能（5）

| 工具 | 作用 | 只读 | 危险 |
|---|---|---|---|
| `skill_list` | 技能列表 | 是 |  |
| `skill_read` | 读取技能 | 是 |  |
| `skill_toggle` | 启用/禁用技能 | 否 |  |
| `skill_create` | 创建技能 | 否 |  |
| `skill_import` | 导入技能文件夹或 ZIP | 否 |  |

时间线工具要求剪辑室已打开，外部 Agent 可以先调用 `timeline_open({ nodeId })` 打开已有剪辑室；导演台工具需要 `nodeId`；拉片工具需要 `nodeId` 或 `studyId`。写工具复用 CineBot 的画布、时间线、导演台和拉片执行器，不直接改项目 JSON。

`generation_propose` 不暴露给 MCP，生成提案只走 CineBot 对话。

### 6.14 旧名迁移

之前版本使用过以下工具名，现已统一为 CineBot 名，不保留别名：

| 旧名 | 新名 |
|---|---|
| `node_create` | `canvas_add_node` |
| `node_update`（标题） | `canvas_update_title` |
| `node_update`（正文） | `canvas_update_text` |
| `node_move` | `canvas_move_node` |
| `node_delete` | `canvas_delete_node` |
| `node_connect` | `canvas_connect` |
| `node_disconnect` | `canvas_remove_edge` |
| `node_list` | `canvas_get`（传 `kind` 过滤） |
| `model_list` | `generation_catalog` |

## 7. 写操作执行

- 高影响写工具在「写操作确认」开启时返回 `pending_confirmation`，关闭后直接执行。
- 安全阀优先级：只读模式 > 生成开关 > 写操作确认。
- 删除节点、删除连线、删除片段、删除对象/镜头在工具清单中标记为危险操作。
- `generation_batch` / `previs_render` 只有在「允许外部 Agent 提交生成」开启后才能执行。
- 不提供批量删除、清空画布、删除项目、删除画布等能力。
- `generation_start` 只对已有节点提交生成，模型和参数由 CineLab 校验。
- 只读模式下所有写工具直接拒绝。

## 8. 安全

- 只绑定 `127.0.0.1`，不监听局域网。
- 所有请求必须带 `Authorization: Bearer <token>`；无 token 返回 401。
- token 仅写入用户数据目录，文件权限 `0600`，设置页默认打码显示。
- 写工具只通过 CineBot 执行器修改当前打开的项目，不直接写项目文件。
- `local_adapter_reload` 只接受已存在的适配器目录名，不能用于任意路径。
- 外部 Agent 仍可直接写 `adapters/<id>/`；文件监听会自动构建和重载。

## 9. 当前范围

- 已提供：适配器查询/重载/日志；项目列表与当前项目；画布摘要、节点增删改连线、分组、节点操作；生成目录与生成提交；剪辑室时间线读取、画幅、片段/轨道/标记/转场、按镜头切分、节拍、去静音、自动字幕与导出；导演台对象/机位/镜头/运镜/背景/世界/自动分镜/预演导出；拉片读取、修改、自动拉片、分场、字幕与导出；资产库搜索；能力目录、能力搜索与技能读取。
- 后续：项目创建/打开/导出、撤销与重做、生成提案（`generation_propose`）。

## 10. 排查

| 现象 | 检查 |
|---|---|
| 401 | 设置页或 `mcp.json` 的 token 是否与客户端配置一致 |
| 连接失败 | CineLab 是否运行；设置页 MCP 是否启用；端口是否被其他进程占用 |
| stdio 无响应 | 客户端是否设置 `ELECTRON_RUN_AS_NODE=1`；`mcp.json` 是否存在 |
| 写工具返回 `pending_confirmation` | 在设置 → MCP 关闭「写操作确认」，或由用户在应用内确认 |
| 生成工具返回 `disabled` | 在设置 → MCP 开启「允许外部 Agent 提交生成」 |
| 写工具被拒绝 | 是否开启了只读模式 |
| 工具返回适配器错误 | 调 `local_adapter_logs` 查看构建、进程输出 |
| token 变了 | 删除过 `mcp.json` 或重置过设置；重新复制新 token |
