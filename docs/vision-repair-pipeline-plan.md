# 视觉局部修复管线 P0+P1+P2 方案

日期：2026-11-28
状态：已实施（主体消除部分已被云端方案替代）
适用范围：本地视觉增强（字幕擦除、图片局部修复）

> 2026-11-28 更新：主体消除已改为云端视频编辑，见 [subject-edit-cloud-plan.md](subject-edit-cloud-plan.md)。本文的主体 mask 内容保留为 worker 历史能力，不再从主体消除入口调用。

## 1. 背景

当前 `repair-video` 把用户框选或自动检测出的矩形整块设为 mask，裁剪区域外扩 pad 后交给 LaMa 逐帧修复，再把整个 crop 写回原帧。结果是：

- 矩形内的背景被一起重建，大面积时只能生成低频模糊内容，暗部发黑；
- mask 外的 pad 区域也被模型输出覆盖，模糊范围比选区大；
- 没有羽化，边缘出现接缝和暗边；
- 字幕擦除只到矩形级，字幕之间的干净像素也被重建。

ToonFlow 在 `packages/nodes/videoNode/src/subtitleRepair.ts` / `subtitleMask.ts` 中实现了另一套局部修复流程：笔画级 mask、448 分块、64 padding、只合成 mask 像素。该流程与具体内容无关，可抽成通用管线。

## 2. 目标

- P0：抽出通用 `repair_region`，`repair-video` 和 `inpaint-image` 共用分块、羽化、只合成 mask 区域。
- P1：移植字幕笔画 mask，智能去字幕和框选 vision 模式使用笔画级 mask，失败回退矩形。
- P2：主体消除使用 InSPyReNet 主体 mask，替换矩形 mask，加帧间平滑与回退。
- 不换模型、不引入 OCR、不新增组件模型资产。

## 3. 现状与复用检查

| 项目 | 结论 |
|---|---|
| LaMa | 复用，不换模型 |
| InSPyReNet | P2 主体 mask（已实施） |
| `subtitleMask` | 从 ToonFlow 移植到 Python，输出 255=修复 |
| 分块/合成 | 抽成 `repair_region`，字幕、主体、图片重绘共用 |
| `detectSubtitleRect` | P1 不改返回结构，worker 内切行 |
| MI-GAN / OCR | 不引入 |
| `vision-models` 组件 | 不升版本；worker.py 随应用发布，组件只提供模型权重 |

## 4. P0 改动

### 4.1 worker.py

新增：

- `REPAIR_TILE = 448`
- `REPAIR_PADDING = 64`
- `REPAIR_MAX_TILES = 4`
- `REPAIR_FEATHER = 2.0`
- `feather_mask(mask_u8)`：mask -> 只向内的 0..1 羽化 alpha。
- `repair_region(vision, frame_bgr, mask_u8)`：按 mask bbox 分块，每块外扩 padding，只把 tile 内 mask 交给 LaMa，修复后按羽化 alpha 合成回原帧；mask 外严格保留原像素。
- 分块数超过 `REPAIR_MAX_TILES` 时回退单块，避免逐帧多次推理过慢。

`task_repair_video`：

- 不再整块 crop 写回；
- 每帧构造 mask（P0 为矩形，P1 为字幕笔画），调用 `repair_region`；
- 新增 `--mask-mode`，默认 `rect`；`parse_args` 使用 `parse_known_args`，旧 worker 可忽略未知参数。

`task_inpaint_image`：

- 改用 `repair_region`；
- 统一 mask 语义为 255=修复；PNG alpha 通道透明区域表示修复；
- 该任务当前无渲染入口，仅改 worker，不接前端。

### 4.2 类型与主进程

- `src/shared/media.ts`：新增 `VisionMaskMode = 'rect' | 'subtitle' | 'subject'`，`VisionTaskRequest.maskMode?`。
- `src/main/media/vision.ts`：`repair-video` 分支按需传 `--mask-mode`。

### 4.3 前端

- 智能去字幕：`executeSubtitle` smart 分支传 `maskMode: 'subtitle'`。
- 框选 vision 模式：`executeVisionRepair` 增加 `maskMode`，传 `'subtitle'`。
- `SubtitleDialog` 增加「快速擦除（delogo）/ AI 精修（笔画级修复）」切换，默认沿用当前入口模式。
- 主体消除传 `maskMode: 'subject'`，使用 InSPyReNet 主体蒙版（P2）。

## 5. P1 改动

### 5.1 字幕笔画 mask

在 worker.py 新增：

- `subtitle_mask_for_frame(frame_bgr, rect)`：返回 255=修复 的全帧 mask。
- `_subtitle_mask_line(rgb, box)`：移植 ToonFlow `subtitleMask.ts` 的对比度、颜色投票、主色/次色、距离变换和描边估计。
- `_split_subtitle_rows(gray)`：在矩形内做水平投影切行；失败时整块处理。

实现要求：

- 用 numpy/cv2 向量化，避免逐像素 Python 循环过慢；
- 输出 255=修复，直接交给 `repair_region`；
- mask 像素过少或异常时回退矩形 mask；
- 不依赖 OCR、不新增模型。

### 5.2 接线

- `maskMode === 'subtitle'` 时，`task_repair_video` 每帧生成笔画 mask；
- 智能去字幕和框选 vision 模式都传 `maskMode: 'subtitle'`；
- delogo 快速模式保留。

### 5.3 P2 主体蒙版

- `maskMode === 'subject'` 时，在框选内调用 `saliency_alpha_in_rect` 生成 InSPyReNet 主体 alpha；
- 与上一帧 alpha 做 `0.7 / 0.3` 平滑，减少逐帧抖动；
- `alpha > 0.5` 转 255，向外扩 2px；
- mask 过少时回退矩形，避免全黑或空结果；
- 主体消除入口传 `maskMode: 'subject'`。

## 6. 影响模块

- 02 生成与模型：`worker.py`、`vision.ts`、`media.ts`
- 01 画布：字幕/主体操作入口、`SubtitleDialog`
- 07 IPC：preload 类型随 `VisionTaskRequest` 更新
- 文档：`docs/code-map/02-generation.md`、`08-capabilities.md`、`11-feature-index.md`

不改：模型配置、Agent 工具清单、MCP 工具、`vision-models` 组件版本。

## 7. 验收

### P0

- 选区外（含 pad 区域）像素完全不变；
- 选区边缘无明显接缝/暗边；
- 主体消除模糊范围缩小到矩形内；
- `pnpm typecheck`、`pnpm test` 通过；
- 抠图、扩图、图层分离、视频抠像回归通过。

### P1

- 字幕笔画被移除，字幕之间背景纹理保留，mask 外像素改动率 < 1%；
- 复杂背景、描边字幕、双行字幕人工对比通过；
- 字幕 mask 失败时回退矩形且不报错；
- 性能不超过旧版 1.5 倍；
- 黄金样例 mask 与 ToonFlow TS 输出 IoU ≥ 0.9（人工抽查）；
- `corepack pnpm check:docs`、`check:ui` 通过。

### P2

- 主体消除只重建主体轮廓区域，不再重建整个框选矩形；
- 运动镜头下主体蒙版跟随，无明显逐帧闪烁；
- 显著性失败时回退矩形且不报错；
- 单主体 640×360 合成视频验收通过。

## 8. 实施顺序

1. P0 worker + 类型 + 主进程 + 前端传参；
2. P0 合成帧测试与现有功能回归；
3. P1 字幕 mask 移植、切行、回退；
4. P2 主体蒙版、帧间平滑、回退；
5. 真实素材验收与文档更新。

## 9. 决策记录

- 框选去字幕：在 `SubtitleDialog` 增加模式切换，默认沿用入口模式；不新增菜单项。
- `inpaint-image`：只改 worker，不接前端。
- `vision-models`：不升版本，worker 随应用发布。

## 10. 验证记录

2026-11-28：

- `python -m py_compile resources/vision-worker/worker.py` 通过。
- 合成图片 `inpaint-image`：640×360，透明笔迹框；修复后 mask 外 0 像素变化，mask 内 22367/24000 像素变化。
- 合成视频 `repair-video --mask-mode subtitle`：640×360、12 帧；字幕文字被移除，背景竖线保留；耗时 9.6 秒。
- 合成视频 `repair-video --mask-mode subject`：640×360、8 帧、移动主体；主体被移除，背景竖线保留；耗时 20.4 秒。LaMa 重建区域仍有轻微暗色纹理，属于模型能力边界。
- 纯色无主体视频 `--mask-mode subject`：显著性为空，回退矩形，2 帧任务正常完成（7.6 秒）。
- 字幕笔画 mask 合成测试：文字覆盖率 96.1%，背景误报 1.3%（膨胀前）；膨胀 6px 后细笔画末端不再残留。
- `corepack pnpm typecheck` 通过。
- `corepack pnpm test`：126 个测试文件、871 个测试通过。
- `corepack pnpm check:ui` 通过。
- `corepack pnpm check:docs`、`check:code-map` 通过。

## 11. 已知限制

- 字幕笔画蒙版仍是图像启发式；复杂花字、竖排、强描边可能回退矩形。
- 字幕检测 `detectSubtitleRect` 仍只看画面底部 45%；顶部字幕需要用框选。
- 视频仍限 10 秒，CPU 推理；主体蒙版依赖 InSPyReNet 显著性，框内多主体时可能只选中主显著对象，失败时回退矩形。
- 主体蒙版使用 0.7/0.3 帧间平滑，快速运动或场景切换时可能有短暂延迟。
- LaMa 在大面积主体区域仍可能留下纹理/暗色重建痕迹，后续可评估视频 inpainting 模型。
- `inpaint-image` 当前没有渲染进程入口，本次只改 worker。
