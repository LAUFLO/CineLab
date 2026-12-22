---
name: stage-previs
description: 导演台对话式预演：从一句话或参考图出发，搭景摆位、机位分镜、动作运镜，导出白模预演并回画布当生成参考。
version: 1.1.0
---

# 导演台对话式预演

## 适用场景

用户在导演台里要求「把这个场景搭成雨夜街道，加两个人物，排一段 10 秒推拉镜头并导出预演」这类端到端预演时使用。当前已打开导演台，CineBot 处于 stage 模式，nodeId 已在系统提示中给出。

前置条件：自动分镜需要场景里至少有一个人物；「从参考图生成」需要先连接一张图片节点到导演台，并配置支持图片输入的视觉模型。不满足时先用 `stage_add_objects` 摆人物，或提示用户先连图。

## 流程

1. **读取现状**：先调用 `stage_get`，记录对象、机位、镜头、激活机位、关键帧、路径、成片编排与灯光；系统提示里的精简快照只作参考，不能替代 `stage_get`。
2. **取场景**：有参考图时调用 `stage_from_scene_image`，可同时传 `prompt` 描述一句话场景；没有参考图时用 `stage_add_objects` 分批搭建，每批 5–8 个对象，复杂场景分 2–3 批。需要白模道具时可用 `stage_add_object` 的 `preset`（如 `desk`、`chair`、`tree`、`路灯`，完整列表见 `stage_capabilities` 的 `propPresets`）。
3. **摆位与机位**：用 `stage_transform_object` 微调位置，用 `stage_add_camera` / `stage_transform_camera` 设置主机位；需要语义构图时用 `stage_set_shot_intent`，不要自己猜机位坐标。
4. **分镜与成片**：用 `stage_auto_coverage` 自动切镜；有台词时改用 `stage_dialogue_coverage` 按对白切镜；需要调整成片顺序/重叠时用 `stage_set_program`（entries 为空恢复默认顺序）。
5. **动作**：用 `stage_set_action_track` 为人物设置位置/旋转/姿势关键帧；objectId 与 shotId 必须来自 `stage_get`。
6. **运镜与路径**：用 `stage_set_camera_track` 设置镜头关键帧，按推近、拉远、环绕、跟拍或升降的思路编排；手绘路径可用 `stage_add_path` / `stage_update_path` / `stage_remove_path` / `stage_set_path_visible`（camera/object/follow）。
7. **光照与灯光**：用 `stage_set_lighting` 设置手调光照或天气（传 `{}` 恢复默认，不影响独立灯光）；用 `stage_add_light` / `stage_update_light` / `stage_remove_light` 管理独立灯光实体（point/spot/directional）。
8. **提交计划**：把第 2–7 步实际要执行的工具调用整理成结构化计划，调用 `stage_previs_plan`，等待界面确认。**未确认前不要执行批量写操作。**
9. **确认后执行**：用户允许后按计划逐条串行调用工具，每步检查返回结果；任一步失败就停止并说明原因。
10. **导出回画布**：调用 `stage_export_preview`；整片用 `scope=program`（不需要 shotId），单镜用 `scope=shot` 并带 shotId。可按需传 `resolution`（720p/1080p）、`fps`（24/30）、`quality`（high/balanced/compact）、`hardware`、`startMs/endMs` 区间与 `items`（clips/frames/overview/shotList/script）/`frameDensity`。导出只会把视频节点放回画布，不会附带结构 JSON、生成参考提示词，也不会自动成组。
11. **汇报**：一句话说明产物（对象数、镜头数、导出节点），提示用户可在导演台继续手动调整。

## 约束

- 所有对象、机位、镜头 ID 必须来自 `stage_get`，不要编造。
- 单工具的小修改（改一个对象名、设一个机位、单独导出一次）不需要计划确认，直接调用即可。
- 批量流程必须走 `stage_previs_plan`；用户取消时立即停止，不要继续执行剩余步骤。
- 写工具前若本轮尚未调用 `stage_get`，工具结果会给出软提示；收到后先补读再改。
- 不要创建画布节点或操作画布连线，除非导出工具自动完成。
- 用中文回复，简洁说明实际改了什么；工具报错时如实说明，不要声称已完成。
