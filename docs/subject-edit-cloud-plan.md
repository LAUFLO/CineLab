# 元素编辑云端视频编辑方案

日期：2026-11-28
状态：已实施（2026-11-29 更新：主体编辑改名为「元素编辑」，二级为元素替换 / 元素消除 / 元素修改；独立「元素替换」操作与节点已彻底删除，旧项目加载时移除节点并保留结果）
适用范围：视频节点「元素编辑」

## 1. 背景

当前主体消除走本地视觉管线：框选矩形 → InSPyReNet 主体 mask → LaMa 逐帧修复 → 只合成 mask 区域。该方案对小面积主体有效，但大面积主体、复杂背景、运动镜头下会出现低频模糊、暗色重建和时序不一致。

对 LibTV 的调研确认，其「主体消除 / 主体修改 / 主体替换」不是 LaMa 类逐帧修复，而是：

1. 前端用视觉点选服务识别主体，返回候选 `label + bbox`；
2. 按 bbox 裁出主体参考图；
3. 拼自然语言提示词；
4. 调用可灵 `kling-v3-omni` 的 `videoEdit2video` 生成式视频编辑；
5. 以源视频 + 主体参考图 + 提示词重绘整段视频。

LibTV 不向模型传 mask，主体只作为参考图。真正的「抹除 + 背景补全」由视频编辑模型完成。

CineLab 已有 `video-edit` 模式、`GenerateRequest.videoOptions`、多供应商适配器和结果入库管线，具备复用基础。本方案把主体消除从「本地视觉任务」改为「云端视频编辑模型操作」，并采用能力驱动设计，不把某个具体模型写死。

## 2. 目标与原则

- 主体消除只走云端视频编辑模型，不做本地 LaMa 兜底。
- 模型能力驱动：任何声明支持 `subject-remove` / `subject-modify` / `subject-replace` 的 `video-edit` 模型都可使用。
- Kling 3.0 Omni 只是首个内置模型预设，不是唯一实现。
- 没有可用模型时使用通用提示，不点名具体模型，避免未来新增模型后文案过期。
- 本地 LaMa 继续服务字幕擦除、图片局部修复，不受影响。
- 不新增厂商专用 IPC；复用现有生成队列、供应商适配器和素材入库。

## 3. 现状与复用检查

| 项目 | 结论 |
|---|---|
| `video-edit` 模式 | 复用；当前用于片段重拍、元素替换 |
| `VideoOperationOptions` | 扩展；增加 `subjectMarks` |
| `GenerateRequest` / 生成队列 | 复用，不新增 IPC |
| `ingestAsset` / 结果节点 | 复用 |
| Kling 适配器 | 扩展；新增 `/v1/videos/omni-video` |
| 火山方舟适配器 | 扩展；`video-edit` 分支识别主体操作，作为可选模型 |
| http-template | 复用；用户可自行声明支持 |
| `object-remove` | 改造；移除本地 vision 分支，改为云端 |
| 本地 LaMa / InSPyReNet | 保留给字幕擦除、图片修复；主体消除不再调用 |
| 主体编辑对话框 | 新建 `SubjectEditDialog.tsx` |

## 4. 总体架构

```text
视频节点「主体消除」
  → 查找可用模型（video-edit + subject-remove）
  → 有模型：打开 SubjectEditDialog
  → 无模型：通用空状态
  → 截帧 + 标记主体 + 裁主体参考图
  → 构造 GenerateRequest（video-edit + subject-remove）
  → 适配器（Kling Omni / 火山方舟 / HTTP 模板）
  → 云端视频编辑
  → ingestAsset → 新建结果节点
```

主体消除不再经过 `startVisionTask`，不再调用 `maskMode: 'subject'`。

## 5. 类型与能力声明

### 5.1 操作类型

`src/shared/operation-schema.ts`：

```ts
export type VideoOperationId =
  | 'shot-retake'
  | 'element-replace'
  | 'extend'
  | 'subject-remove'
  | 'subject-modify'
  | 'subject-replace'
```

新增定义：

| id | 标签 | 说明 |
|---|---|---|
| `subject-remove` | 主体消除 | 移除主体并自然融合背景 |
| `subject-modify` | 主体修改 | 按描述修改主体 |
| `subject-replace` | 主体替换 | 用参考图替换主体 |

### 5.2 模式声明

`src/shared/model-modes.ts` 的 `video-edit`：

```ts
{
  id: 'video-edit',
  operations: [
    'shot-retake',
    'element-replace',
    'subject-remove',
    'subject-modify',
    'subject-replace'
  ]
}
```

模型配置可以按操作声明支持程度：

```ts
{
  id: 'video-edit',
  operations: {
    'shot-retake': 'native',
    'element-replace': 'native',
    'subject-remove': 'native',
    'subject-modify': 'native',
    'subject-replace': 'native'
  }
}
```

`OperationSupport` 继续使用 `native / prompted / none`。未声明的操作视为 `none`，不出现在可选模型列表。

### 5.3 能力发现

新增 `src/shared/model-capabilities.ts`（或在 `provider-schema.ts` 内实现）：

```ts
export function modelsSupportingOperation(
  models: ModelDef[],
  operation: VideoOperationId
): ModelDef[]
```

筛选条件：

- 模型已启用；
- 支持视频输出；
- 包含 `video-edit` 模式；
- `modelOperationSupport(model, 'video-edit', operation) !== 'none'`。

UI 只依赖该函数，不依赖具体模型名。

## 6. 模型适配器

### 6.1 Kling Omni（首个内置预设）

`src/main/providers/kling.ts` 新增 `generateVideoKlingOmni`。

请求：

```http
POST /v1/videos/omni-video
```

```json
{
  "model_name": "kling-v3-omni",
  "prompt": "<<<video_1>>>中，移除<<<image_1>>>中的主体，移除后背景自然融合。保持镜头运动、光线、人物、背景结构和未选中区域不变。",
  "image_list": [{ "image_url": "..." }],
  "video_list": [{
    "video_url": "...",
    "refer_type": "base",
    "keep_original_sound": "yes"
  }],
  "mode": "pro",
  "sound": "off"
}
```

轮询：

```http
GET /v1/videos/omni-video/{task_id}
```

约束：

- 输出时长跟随源视频，不传 `duration`；
- `sound` 必须 `off`，用 `keep_original_sound` 控制音频；
- 有视频时图片 + 主体 ≤ 4；
- 源视频 3–15 秒、MP4/MOV、200MB 以内。

`src/shared/model-contracts.ts` 新增 `KLING_OMNI_CONTRACT`；`src/shared/protocol-templates.ts` 新增 `kling-omni` 模板；`src/shared/provider-presets.ts` 的 Kling 推荐模型增加 `kling-v3-omni`。

### 6.2 火山方舟（已有适配器）

`src/main/providers/volcengine.ts` 的 `isEdit` 扩展到三个主体操作：

```ts
const isEdit =
  operation === 'shot-retake' ||
  operation === 'element-replace' ||
  operation === 'subject-remove' ||
  operation === 'subject-modify' ||
  operation === 'subject-replace'
```

`omni_reference_task_type` 继续传 `edit`。是否默认可选取决于真实 Key 验证；方案上先声明为 `prompted`，验证通过后再改 `native`。

### 6.3 通用 HTTP 模板

`http-template` 已支持 `video-edit` 和 `{{refs.images}}`。用户在模型配置里声明 `subject-remove` 后即可出现在可选列表。

## 7. 请求数据结构

`src/shared/generation.ts` 扩展：

```ts
export interface VideoSubjectMark {
  id: string
  frameTime: number
  rect: { x: number; y: number; width: number; height: number }
  label?: string
  description?: string
  imageDataUrl: string
  replaceImageDataUrl?: string
}

export interface VideoOperationOptions {
  operation: VideoOperationId
  range?: VideoRange
  direction?: 'forward' | 'backward'
  subjectMarks?: VideoSubjectMark[]
}
```

渲染进程负责：

1. 按 `frameTime` 截帧；
2. 按 `rect` 裁主体图；
3. 最长边 720px，JPEG 0.92；
4. 转 data URL 放入 `subjectMarks[].imageDataUrl`。

主进程负责：

1. 把 data URL 转成模型需要的 base64 / URL；
2. 按操作拼提示词；
3. 组装 `image_list` / `video_list`。

## 8. 提示词模板

统一使用模型引用语法，由适配器转换（Kling 用 `<<<video_1>>>` / `<<<image_1>>>`，其他模型可转成 `@Video1` / `@Image1`）。

### 主体消除

```text
<<<video_1>>>中，移除<<<image_1>>>中的主体，移除后背景自然融合。
保持镜头运动、光线、人物、背景结构和未选中区域不变。
```

### 主体修改

```text
<<<video_1>>>中，将<<<image_1>>>中的主体修改为：{description}。
保持镜头运动、光线、其他人物和背景结构不变。
```

### 主体替换

```text
<<<video_1>>>中，将<<<image_1>>>中的主体替换为<<<image_2>>>。
保持镜头运动、光线、其他人物和背景结构不变。
```

多主体用「；」连接。每个主体最多一句，避免提示词过长。

## 9. 交互设计

### 9.1 菜单

「视频 → 主体编辑 → 主体消除 / 修改 / 替换」直接在视频节点上进入框选覆盖层，复用节点自带播放器，不再打开弹窗，也不再提供「本地快速 / 云端精修」二选一。

没有任何可用模型时：

- 菜单项置灰；
- 点击显示通用提示：

```text
当前没有可用的视频编辑模型，暂时无法使用主体消除。
请添加支持主体编辑的模型后再试。
```

不出现具体模型名称。

### 9.2 主体编辑对话框

新建 `src/renderer/src/canvas/nodes/SubjectEditDialog.tsx`：

```text
┌─────────────────────────────────────────────┐
│ 主体消除                              ×      │
├─────────────────────────────────────────────┤
│              视频画面 + 选区                  │
├─────────────────────────────────────────────┤
│ 点选   框选   画笔   橡皮    [画笔大小]        │
├─────────────────────────────────────────────┤
│ 帧缩略图时间轴  1  2  3 ...                  │
├─────────────────────────────────────────────┤
│ 标记 1：主体 1   [缩略图]  [删除]             │
│ 标记 2：主体 2   [缩略图]  [删除]             │
├─────────────────────────────────────────────┤
│ 模型：[自动选择 ▼]        [取消]  [开始消除]   │
└─────────────────────────────────────────────┘
```

P0 范围：

- 框选；
- 单帧标记；
- 单主体；
- 模型自动选择。

P1 范围：

- 点选 / 画笔 / 橡皮；
- 多主体；
- 主体候选卡片；
- 主体修改 / 主体替换。

### 9.3 模型选择

- 只有一个可用模型：显示模型名，不可切换；
- 多个可用模型：下拉选择，默认最近使用；
- 不显示未配置的模型；
- 不写死任何模型。

## 10. 空状态与错误

| 场景 | 文案 |
|---|---|
| 无可用模型 | 当前没有可用的视频编辑模型，暂时无法使用主体消除。请添加支持主体编辑的模型后再试。 |
| 模型不支持当前操作 | 当前模型不支持主体消除，请切换其他视频编辑模型。 |
| 视频超过 15 秒 | 当前仅支持 15 秒以内的视频，请先裁剪。 |
| 视频格式不支持 | 仅支持 MP4 / MOV 视频。 |
| 生成失败 | 主体消除失败：{供应商错误} |
| 参考图过多 | 主体数量超过当前模型上限，请减少标记。 |

所有文案不出现具体模型名。

## 11. 本地 LaMa 的处理

- `object-remove` 执行路径不再调用 `startVisionTask({ kind: 'repair-video', maskMode: 'subject' })`。
- `worker.py` 的 `subject` mask 模式可以保留，但不从主体消除入口调用。
- 字幕擦除、图片局部修复继续使用 `repair-video` / `inpaint-image`。
- `node-operations.ts` 的 `object-remove` 去掉 `requires: vision-component`，改为运行时检查可用视频编辑模型。
- 失败时显示供应商错误，不回退本地 LaMa。

## 12. 改动点

| 文件 | 改动 |
|---|---|
| `src/shared/operation-schema.ts` | 新增三个主体操作 |
| `src/shared/model-modes.ts` | `video-edit` 声明三个新操作 |
| `src/shared/provider-schema.ts` | 操作支持推断、能力发现 |
| `src/shared/generation.ts` | `VideoSubjectMark`、`subjectMarks` |
| `src/shared/model-contracts.ts` | 新增 `KLING_OMNI_CONTRACT` |
| `src/shared/protocol-templates.ts` | 新增 `kling-omni` 模板 |
| `src/shared/provider-presets.ts` | Kling 推荐模型增加 `kling-v3-omni` |
| `src/main/providers/kling.ts` | `generateVideoKlingOmni` |
| `src/main/providers/volcengine.ts` | `isEdit` 扩展三个主体操作 |
| `src/main/engine/start-generation.ts` | 允许 Kling 接收视频输入，分发 Omni |
| `src/renderer/src/canvas/nodes/node-operations.ts` | 主体消除菜单、去掉 vision-component 依赖 |
| `src/renderer/src/canvas/nodes/node-operation-runner.ts` | 云端主体消除执行 |
| `src/renderer/src/canvas/nodes/SubjectEditDialog.tsx` | 新建主体编辑器 |
| `src/shared/node-operation-specs.ts` | Agent 操作登记 |

不改：`worker.py` 的字幕/图片修复逻辑、`vision-models` 组件版本、现有字幕擦除入口。

## 13. 影响模块

- 01 画布：主体消除入口、`SubjectEditDialog`、结果节点。
- 02 生成与模型：Kling Omni 适配器、契约、协议模板、能力发现。
- 06 Agent：`canvas_node_operation` 的 `object-remove` 参数与新增操作登记。
- 07 IPC：复用现有生成请求，不新增厂商专用 IPC。
- 08 能力清单：主体消除改为云端模型驱动。
- 11 功能索引：更新主体消除条目。
- 文档：`docs/models.md`、`docs/ui-spec.md`、本方案。

## 14. 验收

### 功能

- [ ] 配置支持 `subject-remove` 的模型后，主体消除可用；
- [ ] 未配置模型时，显示通用提示，不点名具体模型；
- [ ] 框选主体 → 云端生成 → 新建结果节点；
- [ ] 主体消失，背景自然融合，镜头运动保留；
- [ ] 原视频音频保留；
- [ ] 15 秒以内 MP4/MOV 正常；超限提示；
- [ ] 生成失败显示供应商错误，不静默回退。

### 兼容

- [ ] 字幕擦除仍走本地 LaMa；
- [ ] 图片局部修复仍走本地 LaMa；
- [ ] 片段重拍、元素替换不受影响；
- [ ] 火山方舟视频编辑不受影响；
- [ ] Agent 的 `object-remove` 仍可执行。

### 工程

- [ ] `corepack pnpm typecheck`
- [ ] `corepack pnpm test`
- [ ] `corepack pnpm check:docs`
- [ ] `corepack pnpm check:code-map`
- [ ] `corepack pnpm check:ui`
- [ ] `corepack pnpm check:agent-coverage`

## 15. 实施顺序

1. 类型与能力声明：操作类型、模式声明、能力发现函数。
2. Kling Omni 适配器：请求、轮询、契约、协议模板、推荐模型。
3. 主体编辑对话框：框选、截帧、裁图、提交。
4. 执行路径：`object-remove` 改为云端，移除本地分支。
5. 空状态与错误：通用文案、模型选择、限制提示。
6. Agent 与文档：操作登记、能力清单、模型文档。
7. 真实素材验收：人物、物体、移动镜头、复杂背景。

## 16. 决策记录

### 16.1 产品与范围

- P0 只做主体消除；主体修改 / 主体替换放 P1。
- 已升级为「主体编辑」父菜单：更多 → 主体编辑 → 主体消除 / 主体修改 / 主体替换；弹窗内不再切换模式，对应模式由菜单项传入。
- 无可用模型时菜单可见但置灰，点击弹通用空状态，不点名具体模型。
- 输出新建结果节点，保留原视频。
- 提交前只提示「将消耗模型额度」，不估算金额。
- 默认保留原声；超过 15 秒拒绝并提示先裁剪。

### 16.2 交互

- P0 只做框选，单主体；点选 / 画笔 / 多主体放 P1。
- 主体参考图直接裁框选矩形，不用 InSPyReNet 细化 mask。
- 允许拖动时间轴选帧，选主体最清晰的一帧。
- 提示词使用固定模板，不提供用户输入框。
- 生成失败手动重试，不自动重试。
- 多个可用模型时默认最近使用，可手动切换。
- 2026-11-29 更新：交互已从弹窗迁移到画布覆盖层。点击「主体编辑」子项后直接在视频节点上框选；播放、进度条、时间显示复用 `VideoPlayer`；框选完成自动截取当前帧；节点下方浮层面板负责模型选择与提交。原 `SubjectEditDialog` 已移除。

### 16.3 模型

- 只内置 Kling 3.0 Omni；火山方舟保留适配器，但暂不声明主体操作，等真实 Key 验证后再开。
- 模型能力声明采用「协议模板给默认 + 模型配置可覆盖」。
- 输出分辨率默认跟随源视频高度：≥1080 用 1080p，其余用 720p；模型未声明分辨率参数时不传，交给服务端默认。避免低分辨率源视频无谓升档多付费。
- 内置预设但不自动启用，用户配置 Key 后启用。
- 能力发现按 `video-edit` + `subject-remove` 筛选，不写死模型名。

### 16.4 Agent 与兼容

- 对外保留 `object-remove`；内部 operation 使用 `subject-remove`。
- Agent 参数完整时直接提交，提交前弹「将消耗模型额度」确认；缺 `rect` / `frameTime` 时回退 UI。
- 保留 worker 的 subject 能力，前端不再调用；本地 LaMa 只服务字幕擦除和图片局部修复。
- 旧项目不迁移；旧结果节点照常显示。
- 不新增厂商专用 IPC，复用现有生成队列和 `video-edit` 模式。

### 16.5 技术默认

- `VideoSubjectMark` 放在 `videoOptions.subjectMarks`。
- 渲染进程截帧裁图，最长边 720px、JPEG 0.92、data URL 传入。
- 中文提示词模板，适配器转成 `<<<video_1>>>` / `@Video1` 等模型语法。
- 参考图上限前端校验 + 供应商错误透传。
- 超时长 / 格式在打开对话框时检测，提交时兜底。
- 结果节点命名 `{原节点} · 主体消除`。
- 错误码复用 `generation-error.ts` 的 401/402/403/429 分类。
- 生成中关闭对话框，节点显示 pending；失败保留对话框状态，允许改选区重试。

### 16.6 验收

- 合成视频验证主体消失、背景保留、时长/音频正确。
- 真实素材需要用户提供 1–2 条：一条人物、一条物体，最好有移动镜头和复杂背景。
- 工程检查：`typecheck`、`test`、`check:docs`、`check:code-map`、`check:ui`、`check:agent-coverage`。

## 17. 风险与已知限制

- 生成式编辑会重绘未选中区域，可能轻微改变周围画面；提示词加「保持其他画面不变」，UI 需说明。
- 云端按秒计费，提交前需提示消耗。
- 模型能力声明依赖用户配置正确；首次失败后给出供应商错误。
- 有视频时参考图 + 主体数量受限，多主体需限制标记数。
- 15 秒上限；长视频需先裁剪，后续可评估分段。
- 不同模型的引用语法、参数不同，由适配器隔离。

## 18. 调研证据

| 证据 | 内容 | 级别 |
|---|---|---|
| LibTV 前端常量 | `model: "kling-v3-omni"`、`modeType: "videoEdit2video"` | 高 |
| LibTV 提交结构 | `prompt + imageList(主体截图) + videoList(源视频)`，无 mask | 高 |
| LibTV 提示词模板 | `移除{主体}，移除后背景自然融合` | 高 |
| LibTV 限制 | 15 秒、MP4/MOV、4K 面积、主体数 4/2 | 高 |
| 可灵官方文档 | `/v1/videos/omni-video`，`video_list.refer_type=base`，输出跟随源视频 | 高 |
| LibTV 主体识别后端 | `/api/vision/click_suggest`，具体算法未公开 | 低 |

## 19. 云端存储设计

视频编辑模型的官方接口要求源视频是公网 URL；图片可以用 Base64。CineLab 需要一层通用的云端素材存储。

### 19.1 配置

设置页新增「云端存储」区块，独立于模型配置：

| 字段 | 说明 |
|---|---|
| 启用 | 总开关 |
| Endpoint | S3 兼容端点，如 `https://s3.us-east-1.amazonaws.com` |
| Region | 区域 |
| Bucket | 存储桶 |
| Access Key ID | 访问密钥 |
| Secret Access Key | 私密密钥，`safeStorage` 加密保存 |
| 公共访问地址 | 可选；公共读 bucket 直接拼接 URL |
| 路径前缀 | 默认 `cinelab` |
| 预签名有效期 | 默认 3600 秒 |
| Path Style | 默认开启，兼容 MinIO / OSS / TOS |

### 19.2 上传流程

1. 用户点击「开始消除」；
2. 主进程按文件 SHA-256 检查内存缓存；
3. 未缓存则上传到 bucket，得到 key；
4. 公共读直接拼 URL；私有 bucket 生成预签名 GET URL；
5. 上传过程按字节回报进度；
6. 把 URL 交给模型适配器；
7. 上传失败中止任务，不发模型请求；
8. 任务取得对象引用（引用计数 +1）；
9. 任务成功、失败或取消后释放引用，最后一个使用者释放时删除对象。

### 19.3 范围

- 只上传本次云端任务需要的输入：源视频、主体图（主体图也可走 Base64）；
- 生成结果下载到本地，不自动上传；
- 结果再次作为输入时按哈希复用缓存；
- URL 过期或配置变更时自动重传；
- 生成结束后自动删除本次上传的源视频，按引用计数避免多个任务共用同一对象时误删；
- 进程异常退出可能残留，超过 24 小时的对象在下次启动时清理；
- 设置页「清理已上传文件」保留为手动兜底，会跳过正在被任务使用的对象。

### 19.4 隐私

首次使用时提示：云端主体消除会把本次源视频上传到用户配置的对象存储，不会上传项目中的其他素材。

## 20. 模型配置优化

### 20.1 P0（已实施）

1. **视频编辑预设**：新增 `kling-omni` 与 `seedance-2-5-edit` 两个 `MODEL_PRESETS`，自动带出 `modes`、`operations`、`params`。
2. **用途选择**：模型配置页增加「生成视频 / 视频编辑 / 主体编辑」，选主体编辑时自动勾选 `video-edit` 和三个主体操作。
3. **能力标签**：模型配置弹窗标题下方显示当前模式和操作标签；标签来自编辑中的 `modes` / `operations`。
4. **存储依赖提示**：主体编辑用途显示「需要公网视频输入」；主体编辑对话框检查云端存储，未配置时显示提示并禁用提交。
5. **预设恢复规则**：保留用户改过的参数；「恢复预设默认值」可恢复 `modes` / `operations` / `params`；旧配置不写 `modes` 时不自动获得主体能力。
6. **提交前视频校验**：主体编辑校验 3–15 秒、300–6000px、24–60fps、4K 面积；不满足直接提示裁剪或换素材。

### 20.2 P1（主体修改/替换已实施，其余待做）

- 主体修改 / 主体替换：已实施，对话框支持消除 / 修改 / 替换三模式、多标记、描述输入、替换图选择。
- 主体候选识别：已实施点选 / 画笔 / 橡皮，调用本地 InSPyReNet 返回候选 bbox + 缩略图，可点选候选填入框选；画笔笔迹自动转选区并触发识别。
- 「测试视频编辑」按钮：上传 3 秒小样片，验证 Key、存储、模型、参数。
- 按用途分组视图。
- 多存储绑定（模型可覆盖全局 bucket）。
- 成本预估。

## 21. Mock 验证记录

2026-11-28：

- `src/main/storage/__tests__/s3.test.ts`：path-style 签名 PUT、预签名 GET、公共读 URL、哈希缓存、连接测试（PUT/GET/DELETE）和读取失败。
- `src/main/providers/__tests__/kling.test.ts`：Omni 请求体、`{{video}}` / `{{image:N}}` 转 `<<<video_1>>>` / `<<<image_1>>>`、`keep_original_sound` 开关、本地 data URL 拒绝。
- `src/main/providers/__tests__/volcengine.test.ts`：主体操作触发 `omni_reference_task_type: edit`、`ratio: adaptive`、`duration: -1`、公网视频 URL、主体图参考。
- `src/main/engine/__tests__/subject-edit.test.ts`：主体图合并进 refs、源视频自动上传、Kling 适配器收到公网 URL 和 `subject-remove`。
- `corepack pnpm test`：129 个测试文件、882 个测试通过。
- 修复 `aws4` 预签名：改用 `signQuery: true`，预签名 URL 现在包含 `X-Amz-Signature`。

未做：真实 S3、真实 Kling/Seedance Key 的端到端生成。

## 22. 未确认项

- 火山方舟 Seedance 2.5 的主体消除真实效果与参数，需要真实 Key 验证。
- Kling Omni 在 CineLab 现有 Kling 鉴权方式下的兼容性，需要真实 Key 验证。
- 多主体提示词在不同模型上的稳定性，需要真实素材对比。
- 主体候选识别（P1）的本地实现精度，需要合成与真实素材验证。
