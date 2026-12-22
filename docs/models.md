# models.json 模型配置

日期：2026-11-30
状态：现行
适用版本：v0.8.1
最后核对：2026-12-22

`models.json` 是 CineLab 唯一的模型供应商配置文件。设置页和手工编辑都直接修改这个文件，适合脚本或 Agent 批量新增模型，不用改代码。

## 文件位置

唯一位置：`%APPDATA%\cinelab\models.json`（设置页顶部会显示实际路径）。开发态和打包态使用同一个文件，不再读取仓库根。

示例见 `models.example.json`。仓库根的 `models.json` 已加入 `.gitignore`，不会被提交；需要时把示例复制到用户数据目录。

## 最小示例

```json
{
  "version": 1,
  "providers": [
    {
      "id": "my-relay",
      "name": "我的中转站",
      "type": "openai-compat",
      "baseUrl": "https://api.example.com/v1",
      "headers": {
        "x-app": "opencode",
        "x-client-version": "1.0.0"
      },
      "apiKeyEnv": "MY_RELAY_KEY",
      "models": [
        {
          "id": "gpt-image-1",
          "preset": "gpt-image-1"
        }
      ]
    }
  ]
}
```

## 字段

### provider

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 唯一标识，生成请求里的 `modelKey` 用它作为前缀 |
| `name` | 是 | 显示名称 |
| `type` | 否 | `openai-compat` 或 `kling`，默认 `openai-compat` |
| `adapter` | 否 | 默认执行器：`openai-compat`、`agnes-video`、`volcengine-video`、`http-template`、`minimax-video`、`minimax-legacy`、`kling-video`、`sora-video` |
| `baseUrl` | 是 | 接口根地址，例如 `https://api.example.com/v1` |
| `headers` | 否 | 附加到该供应商所有请求的自定义请求头，键值对；值支持 `${ENV_NAME}` 环境变量插值 |
| `apiKeyEnv` | 否 | 从该环境变量读取 API Key |
| `apiKey` | 否 | 明文 Key，不推荐 |
| `models` | 是 | 模型数组，至少一个 |

### model

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 模型唯一标识 |
| `preset` | 否 | 引用内置预设，见 `src/shared/provider-schema.ts` 的 `MODEL_PRESETS` |
| `name` | 无 preset 时必填 | 显示名称 |
| `capability` | 无 preset 时必填 | `image.t2i` / `image.i2i` / `text.chat` / `video.t2v` / `audio.tts` / `audio.music` / `audio.scene` / `model3d.generate` |
| `remoteModel` | 无 preset 时必填 | 请求里实际发送的模型 ID |
| `inputs` | 否 | 模型实际可接收的输入：`text` / `image` / `video` / `audio`；省略时按能力、模型名和模板推断 |
| `maxImages` | 否 | 参考图片数量上限；省略或 `0` 不本地限制，正整数时超出在发送前拦截 |
| `maxAudios` | 否 | 参考音频数量上限；省略或 `0` 不本地限制，正整数时超出在发送前拦截 |
| `maxVideos` | 否 | 参考视频数量上限；省略或 `0` 不本地限制，正整数时超出在发送前拦截 |
| `operations` | 否 | 模型支持的视频操作：`shot-retake` / `extend` / `subject-remove` / `subject-modify` / `subject-replace`；`element-replace` 仅兼容旧配置；省略时按 http-template 变量推断 |
| `adapter` | 否 | 覆盖 provider 的 adapter |
| `template` | 否 | `http-template` 执行器的提交/轮询模板 |
| `extraBody` | 否 | 旧请求体扩展；已废弃，仅兼容旧配置 |
| `omitBody` | 否 | 模型级默认字段删除（例如 Seedream 的 `n`）；UI 不展示，旧配置兼容 |
| `params` | 否 | 节点 PromptBar 里显示的参数，结构同 `ParamDef`；`key` 即发送路径，`wirePath` 可覆盖，`transport` 是传输位置 |
| `modes` | 否 | 能力模式，见「能力模式」 |
| `features` | 否 | 特性声明：`mask` / `last-frame` 为输入侧，`layer` / `ocr` / `rgba` / `sequential` / `audio` / `multi-shot` 为输出侧；`mask` 可在「模型配置 → 图生图」卡片勾选 |
| `family` | 否 | 同系列变体分组，仅用于 UI |
| `protocol` | 否 | 协议模板 ID，例如 `ark-video` |
| `source` | 否 | 能力来源：`kind` / `url` / `retrievedAt` / `confidence` |

`inputs` 是兼容字段。有 `modes` 时以 `modes` 为准；没有 `modes` 时用于 Prompt Bar 的模型置灰。

`operations` 是兼容字段。有 `modes` 时，片段重拍由 `video-edit` 模式默认推导；元素编辑（`subject-remove` / `subject-modify` / `subject-replace`）需要在模型配置里显式声明，不会因为声明了 `video-edit` 就自动获得。`element-replace` 已彻底删除；旧项目加载时会移除对应节点、保留结果节点，并提示用元素编辑重新提交。没有 `modes` 时仍按旧规则推断。操作支持级别分为 `native` / `prompted` / `none`。

### 能力模式

`modes` 是 v2 的能力声明，取代 `inputs` + `operations` 作为主要判断依据。每一项可以写成字符串，需要覆盖操作支持级别时再写成对象：

```json
{
  "modes": [
    "t2i",
    { "id": "video-edit", "operations": { "subject-replace": "native" } }
  ]
}
```

| 模式 | 含义 | 槽位 |
|---|---|---|
| `t2i` | 文生图 | 提示词 |
| `i2i` | 图生图 / 多参考图 / 蒙版编辑 | 提示词、参考图、蒙版 |
| `t2v` | 文生视频 | 提示词 |
| `first-frame` | 首帧生视频 | 提示词、首帧 |
| `first-last` | 首尾帧生视频 | 提示词、首帧、尾帧 |
| `reference` | 参考生视频 | 提示词、参考图/视频/音频 |
| `video-edit` | 视频编辑 / 元素编辑 | 提示词、源视频、主体或替换素材 |
| `video-extend` | 视频延长 | 提示词、源视频 |
| `layer` | 图层拆分 | 源图 |

- 旧配置不写 `modes` 时，从 `capability` + `inputs` + `operations` 推断。
- 组图、多镜头是 `features`，不是模式。
- 蒙版是图生图的可选输入：在「模型配置 → 图生图」卡片里勾选「蒙版」，保存后写入 `features: ['mask']`；取消勾选会移除。该能力供元素编辑和局部重绘使用，Prompt Bar 不再单独提供蒙版槽位。
- 设置页「模型配置」可以勾选/取消模式。

### 执行器边界

- 模型能力由 `features` / `modes` 声明，执行器不按模型名判断「支不支持」。
- 执行器只做协议映射：端点、字段名、编码方式；例如 Agnes 图生图走 `/images/generations` + `extra_body.image`。
- 参数格式和必填项可以在本地校验；厂商能力限制交给接口，节点顶部显示翻译后的摘要，详情区保留接口原文。
- Prompt Bar 会按当前节点已连的素材判断模型是否兼容。
- 素材数量不在本地建模：能收几张由供应商 API 决定。超量时照常发送，接口错误直接显示在节点上，用户删减素材后重新生成即可。

### 云端元素编辑

元素替换 / 消除 / 修改走云端视频编辑，不再使用本地 LaMa。需要两部分配置：

1. **云端存储**：设置 → 资产与存储 → 云端存储，填写 S3 兼容 Endpoint、Bucket、Access Key 和 Secret。私有 bucket 使用预签名 URL；公共读 bucket 可填公共访问地址。
2. **视频编辑模型**：添加支持 `subject-remove` 的模型。内置预设：
   - `kling-omni`：Kling 3.0 Omni，`mode` 默认 `pro`（1080P）。
   - `seedance-2-5-edit`：Seedance 2.5 视频编辑，默认 1080P。

主体图以 Base64 传给模型；源视频会自动上传到云端存储，再以公网 URL 传入。模型声明 `resolution` 参数时，元素编辑会按源视频高度自动选择档位（≥1080 用 1080p，其余用 720p），不额外升档。

生成结束（成功、失败或取消）后会自动删除本次上传的源视频；进程异常退出可能残留，超过 24 小时的对象会在下次启动时清理，也可在设置页手动清理。生成结果下载到本地，不自动回传。

### 协议模板与指纹规则

`protocol` 指向内置协议模板，例如 `ark-image`、`ark-video`、`kling-video`、`minimax-video`、`vidu-video`、`openai-image`。模板提供模式、槽位、参数和请求映射的默认值；指纹规则只写和模板不一样的地方。

同家族新模型通常不需要新增配置：模型 ID 匹配到规则后自动套模板。当前规则覆盖 Seedance 2.5/2.0、Seedream 5.5/5.0、MiniMax H3、Vidu Q4、可灵 4.0、Veo 3.1、Nano Banana 2、Wan 3、Qwen-Image 3、Runway Gen-4、Luma Ray 3、FLUX.2、Ideogram 4、Recraft V4、CogVideoX-3、GLM-Image、混元和百度蒸汽机。

标记为 `requires-adapter` 的模板只有能力声明，执行器仍需代码适配；在这些适配器落地前，界面上应视为「能力参考」，不要直接用于生成。

模板状态：

- `ready`：已有执行器，可直接使用。
- `draft`：字段按官方文档编写，但未真机验证；首次使用建议先跑最小请求。
- `requires-adapter`：只有能力声明，执行器仍需代码适配。

当前 `wan-video`、`runway-video`、`bfl-image` 已带 `http-template` 默认模板，状态为 `draft`。Runway 的 `promptImage` 已确认支持 base64 data URI；BFL 的 `input_image` 支持 URL 或 base64；Wan 的 `img_url` 字段仍需真机确认。

默认推断规则：

- `image.t2i`：`text`；Agnes 图像模型额外推断 `image`
- `image.i2i`：`text`、`image`
- `video.t2v`：非 http-template 默认 `text`、`image`；Agnes 2.5 Flash 为 `text`、`image`、`audio`，Agnes 2.5 标准版额外包含 `video`
- `http-template`：按模板中的 `image` / `keyframe` / `reference` / `video` 模式推断
- `model3d.generate`：内置预设按显式声明；`http-template` 默认推断 `text`、`image`，并推导 `text-to-3d` / `image-to-3d` 模式
- 文本、TTS、音乐：`text`

参数编辑器按模型能力提供模板：图片（尺寸/画幅比例/数量/质量）、视频（画幅比例/时长/分辨率/生成音频）、音频（声音/语速/格式）、文本（温度/最大 token）。下拉选项在编辑器中按「值|显示名」每行一个填写。

常用参数模板只携带语义 key（`duration` / `ratio` / `resolution` / `size` 等），添加时按当前模型的 wire 规则（`src/shared/model-param-defaults.json`）映射成最终字段名：Agnes 视频添加「时长」得到 `seconds`，可灵 4.0 得到 `settings.duration`；`transport: control` 的参数由模型自动计算，不会出现在可添加列表里。自定义模型没有内置预设时也按 `remoteModel` / `protocol` 匹配规则，不会再把旧 key 写进配置。

预设数据分三层，职责不要混用：

- `MODEL_PRESETS`（`src/shared/provider-schema.ts`）：一个内置模型一套参数、模式和输出契约，是能力真相源；经过 wire 规则后 `key` 就是最终发送字段名。
- `PROTOCOL_TEMPLATES`：一个协议族一套请求模板，同家族新模型优先复用，减少逐模型复制。
- `PARAM_TEMPLATES`（`src/shared/param-presets.ts`）：跨模型的语义参数模板，只用于配置页快捷添加，不直接决定发送字段名。

PromptBar 会把同一模型的全部参数合并成一个「生成设置」按钮，点击后按分组展示。分组名默认取参数名称，`ratio` 固定为「比例」；参数分组只由预设或 `models.json` / Agent 配置里的 `group` 决定，配置页不再提供分组编辑。`duration` 数字参数渲染为时长滑块。

预设升级规则：引用 `preset` 的模型，`params` 以预设为底稿按 `key` 合并——用户改过的同名参数覆盖预设，预设新增的参数自动补上；`inputs` / `operations` 不会被自动改写。模型配置页不展示预设差异，也不提供「恢复预设默认值」「脱离预设」按钮；页面保存时仍自动把改动写入 `profileOverrides`。

### params

```json
{
  "key": "ratio",
  "label": "比例",
  "type": "select",
  "options": [
    { "value": "16:9", "label": "16:9" },
    { "value": "9:16", "label": "9:16" }
  ],
  "defaultValue": "16:9"
}
```

- `type` 支持 `select`、`number`、`text`、`boolean`
- `select` 必须有 `options`
- `key` 就是最终发送路径；内置模型已迁移为 wire 字段名，例如 `seconds`、`aspect_ratio`、`size`
- `legacyKey` 仅用于把旧节点/旧配置的 key 归一化到新 key，不进入请求体
- `transport` 声明传输位置：`body`（默认）/ `url` / `query` / `header` / `control`；`control` 表示只用于界面计算或选择接口，不发送
- 比例选项的 `label` 写成 `16:9` 这类格式时，PromptBar 会自动显示比例网格
- `role`（可选）声明参数语义：`ratio` / `resolution` / `size` / `width` / `height` / `duration` / `fps` / `count` / `seed` / `quality` / `format` / `voice` / `speed` / `pitch`。生成前由 `src/shared/output/` 统一解析成上游字段；未声明时按 `key` 名称回退。例：Seedream 的 `size=1K` + `ratio=16:9` 会解析成 `size=1424x800`。

## 输出能力解析

内置预设和协议模板通过参数名推断输出契约，生成前由 `src/main/generation/plan.ts` 的 `buildGenerationPlan` 解析一次（模式推断 + 参数/提示词重写），`start-generation.ts` 只负责加载素材与分发：

- 比例 + 档位 → 像素：Seedream `1K/1.5K/2K` × `1:1/4:3/3:4/16:9/9:16/3:2/2:3/21:9`
- 任意像素：GPT Image、Qwen-Image、MOSS；校验 16 倍数、面积、边长和比例上限
- 比例 + 分辨率：Gemini 图像、多数视频模型
- 首帧 / 首尾帧：视频比例锁定为 `adaptive`，不再发送无效 `ratio`
- 无法精确控制时按最近值回退，并通过 `GenerationPlan.warnings` 记录；不改写用户的原始参数对象

测试：`src/shared/__tests__/output-resolver.test.ts`。Seedream 1K·16:9 的 golden 是 `1424x800`；计划构建的模式推断与提示词/参数重写在 `src/main/generation/__tests__/plan.test.ts`。

## 输出契约审计

`corepack pnpm check:output-contracts` 会扫描 `MODEL_PRESETS` 与协议模板：

- 每个图片/视频模型必须有可解析的 `OutputContract`
- 几何参数（`ratio` / `size` / `resolution` / `width` / `height` / `duration` 等）必须有 `role`
- 声明参数必须被对应适配器读取

该命令已并入 `check:docs`。旧配置没有写 `role` 时，会按 key 自动补齐（显式 role 优先）。`validateOutputContract` 还会静态校验策略与 wire、比例/尺寸、preset 像素、时长矩阵、音频音色/格式与 byMode 覆盖；审计脚本会把这些错误一起列出。

## 上游错误分类与一键修正

生成失败时，节点错误面板会调用 `classifyCapabilityError` 读取上游错误原文：

| 分类 | 典型错误 | 建议 |
|---|---|---|
| `parameter` | `unsupported parameter "style"` | 禁用该参数，写入 `profileOverrides.params.disable` |
| `size` | `invalid size` | 图片模型可切到 `native-ratio` 并禁用 size 参数 |
| `ratio` | `aspect ratio not supported` | 图片模型可切到 `native-size` 并禁用 ratio 参数 |
| `mode` | `mode i2i not supported` | 从 `profileOverrides.modes` 移除该模式 |
| `auth` / `quota` | 401 / 403 / 429 / quota | 只提示检查密钥、余额或限流，不改模型覆盖 |

行为：

- 有安全补丁时显示「应用建议」；点击后通过 `mergeProfileOverride` 写入该模型的 `profileOverrides`，不会自动重试付费请求。
- 本地适配器 / sidecar / 声明式适配器不写 `models.json`，只显示建议，避免覆盖插件配置。
- 无安全补丁（例如未知参数名、纯尺寸限制）只显示建议，不伪造修复。

## 预设覆盖（profileOverrides）

使用 `preset` 时，只写和预设不同的部分；应用顺序是「预设 → 用户覆盖」，预设升级不会覆盖用户改过的字段：

```json
{
  "id": "seedream-custom",
  "preset": "doubao-seedream-5-5",
  "profileOverrides": {
    "params": {
      "set": { "size": { "defaultValue": "1K" } },
      "disable": ["watermark"],
      "add": [
        {
          "key": "seed",
          "label": "随机种子",
          "type": "number",
          "role": "seed"
        }
      ]
    },
    "output": { "allowCustomSize": false }
  }
}
```

- `params.set` 只覆盖列出的字段
- `params.remove` 删除参数；`params.disable` 保留定义但不在界面显示、不发送
- `capability` / `inputs` / `modes` / `features` 整体替换
- `output` 与推断出的输出契约做浅合并
- `simulatePresetUpgrade` 用新预设 + 旧 override 预览升级结果，删除项不会回来

模型配置页不再显示「能力与输出」摘要卡，也不展示「预设对照」、差异列表、「恢复预设默认值」或「脱离预设」，没有「高级：能力与参数」折叠层。打开即可完整编辑，顺序为：输入能力 → 能力模式 → 生成参数 → 保存。

- 预设只是初始参数列表；可直接修改、删除任意参数，点「+ 添加参数」新增参数（显示名、接口字段名、类型、默认值、选项、范围）。
- 普通模型的参数行直接显示「字段名」，它对应最终发送路径；请求扩展、删除字段等仅在 `http-template` 或带自定义 `template` 模型的「协议与请求」面板中编辑。
- 保存时后台仍自动把当前编辑值与预设的差异写入 `profileOverrides`（未改字段继续跟随预设，删除的参数通过 `params.remove` 保持删除），页面不呈现这些差异概念。

### 旧配置迁移

启动时 `ensureMigrated` 会把带 `preset` 的旧模型字段转换为 `profileOverrides`：

- `modes` / `inputs` / `operations` / `features` 与预设不同时写入覆盖；
- `params` 与预设逐项对比：新增参数写 `add`，改值写 `set`，`disabled` 写 `disable`；
- 显式 `output` 与预设不同时写入覆盖；
- 带复杂槽位对象的 `modes` 保留旧字段，避免丢失槽位信息；
- 写入前备份 `models.json.bak`，迁移后 `profileOverrides` 非空即视为已覆盖。

迁移 golden 在 `src/main/settings/__tests__/model-migration.test.ts` 中对比 `resolveModels` 迁移前后的模式、输入、操作、特性和参数。

## 参数直传

参数列表是请求体字段的单一真相源。适配器先构造协议默认结构，再把模型声明的参数按 `key` / `wirePath` 补进去：

```json
{
  "key": "seconds",
  "label": "时长",
  "type": "number",
  "legacyKey": "duration"
}
```

- 普通字段：`key` 直接发送
- 嵌套字段：`key` 写 `settings.audio`、`response_format[0].duration`；用户也可用 `wirePath` 覆盖
- 值转换：适配器按 `role` 读取原值，转换成接口要求的字符串、枚举或单位后写入 `key`
- 参数直传只补缺失字段，不覆盖适配器已经转换好的值；用户自定义参数会按 `key` / `wirePath` 追加
- 核心字段 `model` / `prompt` / `content` / `messages` 不允许被参数覆盖
- 字段名含 `__proto__` / `constructor` / `prototype` 会被拒绝

### 传输位置

URL、Query、Header 和分支字段是接口协议要求，不能塞进 body：

| transport | 行为 |
|---|---|
| `body` | 按 `key` / `wirePath` 写入请求体（默认） |
| `url` | 适配器放入 URL 路径，例如 ElevenLabs `voice_id` |
| `query` | 适配器放入查询参数，例如 ElevenLabs `output_format` |
| `header` | 适配器放入请求头，例如 Fish `model_id` |
| `control` | 只用于界面计算或选择 endpoint / body 结构，不发送 |

模型配置的字段名下方会显示实际发送位置，避免界面显示与请求不一致。

### 旧配置迁移

启动时 `migrateModelsFileOnDisk` 会检测旧 `models.json`：

- 参数 `key` 迁移为 wire 字段名，旧 key 写入 `legacyKey`；
- `extraBody` 中的 `{{params.key}}` 映射转为参数 `key`；
- `omitBody` 中 Seedream 的 `n` 作为模型级默认字段删除数据；用户显式配置的 `n` 会重新写回；
- 写回前备份 `models.json.bak-<时间戳>`；
- 迁移后正常代码只认参数 `key` / `legacyKey`，不再读取 `extraBody`；`omitBody` 作为模型默认字段删除数据保留。

`http-template` 是例外：它完全由模板负责请求体，参数只作为 `{{params.key}}` 变量，参数 key 保持扁平简单名。

## Qwen Image 3.0（`dashscope-image`）

`qwen-image-3-0` 使用 `http-template` 的 DashScope 异步图像协议：

- 提交：`POST /api/v1/services/aigc/text2image/image-synthesis`，带 `X-DashScope-Async: enable`；
- 轮询：`GET /api/v1/tasks/{{taskId}}`，状态 `SUCCEEDED` / `FAILED` / `CANCELED`；
- 请求体：`model` + `input.prompt` + `parameters.size/n/prompt_extend/watermark`；
- `size` 使用 `宽*高`，宽高 512–2048，比例 1:8–8:1，例如 `1328*1328`、`1664*928`；
- `n` 支持 1–4，结果从 `output.results[]` 读取。

## Recraft V4.1 与 FLUX 3.1

### Recraft V4.1（`recraft-image`）

- 适配器 `recraft-image`
- Base URL：`https://external.api.recraft.ai/v1`
- `POST /images/generations`，`response_format: "b64_json"`
- 变体：`recraftv4_1`（1K）、`recraftv4_1_pro`（2K）、`recraftv4_1_vector`、`recraftv4_1_pro_vector`
- `size` 支持比例（`1:1`、`16:9` 等 14 种）；V4.1 不支持 curated `style`
- 光栅输出 `image_format` 为 `png` / `webp`；矢量固定 SVG
- `n` 1–6

### FLUX 3.1 Image（`flux-image`）

- 适配器 `flux-image`
- Base URL：`https://api.bfl.ai`
- `POST /v1/flux-3.1-image`，`x-key` 鉴权
- 提交返回 `polling_url`，轮询到 `status=Ready` 后下载 `result.sample`
- 输出控制：
  - `aspect_ratio`（16 种 + `auto`）
  - `resolution`（`1k` / `2k` / `4k` / `1MP`–`16MP`）
  - 或精确 `width` + `height`（0.25–16.82MP，边长 ≥177，比例 ≤8:1）
- `images` 最多 10 张参考图，支持 JSON data URL
- `mode` 为 `quality` / `fast`

### FLUX 3 Video（`flux-video`）

BFL 没有 FLUX 3.1 Video；当前视频模型是 **FLUX 3 Video**。

- 适配器 `flux-video`
- `POST https://api.bfl.ai/v1/flux-3-video`，`x-key` 鉴权
- 提交返回 `polling_url`，轮询到 `status=Ready` 后下载 `result.sample`
- `mode`：
  - `t2v`：文生视频
  - `i2v`：`keyframes`；一张是首帧，两张 `[[0, first], [duration, last]]` 是首尾帧
- 参数：`duration` 5–20s、`aspect_ratio`（8 种 + `auto`）、`resolution` `hd` / `fhd` / `qhd` / `uhd`、`generate_audio`、`safety_tolerance`

## Grok 图像与视频

### Grok Imagine Image 2.0（`grok-image`）

- 适配器 `grok-image`
- Base URL：`https://api.x.ai/v1`
- `POST /images/generations`，用 `b64_json` 直接取图
- 参数：`aspect_ratio`（15 种 + `auto`）、`resolution`（`1k` / `1.5k` / `2k`）、`quality`（`auto` / `low` / `medium`）、`n` 1–10
- 仅文生图；编辑接口不进入当前适配器

### Grok Imagine Video 1.5（`grok-video`）

- 适配器 `grok-video`
- `POST /videos/generations` → `request_id`
- `GET /videos/{request_id}` 轮询，`done` 后下载 `video.url`
- 参数：`duration` 1–15s、`aspect_ratio`、`resolution` 480p/720p/1080p、`generate_audio`
- 图生视频用 `image`，首尾帧用 `image` + `last_frame`，参考视频用 `reference_images`
- 图生视频忽略 `aspect_ratio`，输出跟随输入图片
- 1.5 Lite 不支持 `last_frame` / `keyframes`，仅文生和首帧

## Suno（第三方实验）

- **Suno 官方没有公开 API**：`platform.suno.com` 是 partner beta，没有公开开发者文档、模型 ID、字段 schema 或自助 Key。
- `suno-experimental` 使用 **TTAPI 第三方契约**，不是官方接口：
  - Base URL：`https://api.ttapi.io`
  - `POST /suno/v1/music`，`TT-API-KEY`
  - 模型头 `mv`：`chirp-v6` / `chirp-v6-wild` / `chirp-v6-mini`
  - `custom: true`，`title`、`tags`、`prompt`、`instrumental`、`duration` 10–360s、`audio_format`
  - 轮询 `GET /suno/v2/fetch?jobId=...`，取 `data.musics[].audioUrl`
- 预设名和 provider 都标「第三方实验」，`source.confidence` 为 `low`。
- 不要把它当作 Suno 官方模型，也不要使用第三方的 `chirp-v6` 作为官方模型 ID。

## Cartesia / Fish Audio / Stable Audio

### Cartesia Sonic 3.6（`cartesia`）

- Base URL：`https://api.cartesia.ai`
- `POST /tts/bytes`，`Authorization: Bearer` + `Cartesia-Version: 2026-08-14`
- 模型：`sonic-3.6` / `sonic-3.5` / `sonic-3`
- `voice` 传音色 ID；`output_format` 支持 MP3 / WAV 44.1kHz
- `generation_config` 支持 `speed` 0.6–1.5、`volume` 0.5–2
- 返回音频字节

### Fish Audio S3 Pro（`fish-audio`）

- Base URL：`https://api.fish.audio`
- `POST /v1/tts`，Bearer 鉴权，模型 ID 放 `model` 请求头
- 模型：`s3-pro` / `drama-3` / `s2.1-pro`
- 参数：`reference_id`（音色）、`format`、`sample_rate`、`prosody.speed/volume`
- 返回音频字节

### Stable Audio 3（`stability-audio`）

- Base URL：`https://api.stability.ai`
- `POST /v2beta/audio/stable-audio/text-to-audio`，multipart
- 模型固定 `stable-audio-3`
- `duration` 1–380s、`steps` 4–8、`cfg_scale` 1–25、`output_format` mp3/wav、`seed`
- 提交返回 202 + `id`；轮询 `GET /v2beta/audio/results/{id}`，202 继续、200 返回音频
- 可同时用于音乐与音效；SFX 预设把 duration 限制在 1–30s

## Google 图像与 Veo 视频

### Nano Banana 2.1（`gemini-image`）

- 适配器 `gemini-image`
- Base URL：`https://generativelanguage.googleapis.com`
- `POST /v1beta/models/gemini-nano-banana-2.1:generateContent`
- 鉴权：`x-goog-api-key`
- 参考图放 `contents[].parts[].inlineData`（最多 14 张），最后放文本
- 输出控制在 `generationConfig.imageConfig.aspectRatio / imageSize`，档位只支持 `1K` / `2K` / `4K`
- 支持 `1:4`、`4:1`、`1:8`、`8:1` 等 14 种比例

### Veo 3.1（`veo-video`）

- 适配器 `veo-video`
- Veo 3.1 Preview 已于 2026-10-22 从 Gemini API 关停；GA 走 Vertex（Gemini Enterprise Agent Platform）
- Vertex Base URL：`https://us-central1-aiplatform.googleapis.com/v1/projects/{PROJECT_ID}/locations/us-central1`，把 `{PROJECT_ID}` 换成 GCP 项目
- 鉴权：`Authorization: Bearer <OAuth access token>`，`apiKey` 填 access token（会过期，生产建议服务账号）
- 提交：`publishers/google/models/veo-3.1-generate-001:predictLongRunning`
- 轮询：`:fetchPredictOperation`，`done=true` 后取 `response.videos[].bytesBase64Encoded`
- 参数：`durationSeconds` 4/6/8、`aspectRatio` 16:9/9:16、`resolution` 720p/1080p/4k、`generateAudio`、`negativePrompt`
- 首帧/尾帧/参考图都以 base64 传入；首帧模式不发送 `aspectRatio`，由图片决定

### Gemini Omni 1.2 Flash（`gemini-omni`）

- 适配器 `gemini-omni`
- Gemini API：`POST /v1beta/interactions`，`x-goog-api-key`
- Vertex：`POST /v1beta1/projects/{PROJECT_ID}/locations/global/interactions`，Bearer access token
- 参数：`duration` 3–15s（`"10s"` 字符串）、`aspect_ratio` 16:9/9:16、`resolution` 360p/720p/1080p/4k
- 输入：文本 + 最多 6 张参考图；首帧自动推断 `image_to_video`，参考图推断 `reference_to_video`
- 输出从 `steps[].content[]` 中取 `type: "video"` 的 `data`（base64）或 `uri`
- 状态 `in_progress` 时轮询 `GET /interactions/{id}`，`completed` 后返回视频
- 原生带音频

### Gemini 3.8 Flash TTS（`gemini-tts`）

- 适配器 `gemini-tts`
- Gemini API：`POST /v1beta/models/{model}:generateContent`，`x-goog-api-key`
- 模型：`gemini-3.8-flash-tts` / `gemini-3.8-flash-lite-tts`
- 请求：`contents[].parts[].text` + `speechMetadata.style`，`generationConfig.responseModalities: ["AUDIO"]`，`speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName`
- 返回：`candidates[].content.parts[].inlineData`，默认完整 WAV（24kHz 单声道）
- 30 个预置音色，常用 Kore / Puck / Charon / Fenrir / Aoede / Leda / Orus / Zephyr / Sulafat / Achernar

### Lyria 3（`lyria`）

- 适配器 `lyria`
- Gemini API：`POST /v1beta/interactions`；Vertex：`/v1beta1/projects/{PROJECT_ID}/locations/global/interactions`
- 模型：
  - `lyria-3-clip-preview`：固定 30 秒 MP3
  - `lyria-3-pro-preview`：完整歌曲，最长 184 秒
- 输入：文本提示词 + 可选歌词；输出从 `steps[].content[]` 取 `type: "audio"`
- 支持 `data`（base64）与 `uri`；`in_progress` 轮询 `GET /interactions/{id}`
- 44.1kHz 立体声 MP3

## 音频模型

音频能力分三类：`audio.tts`（语音合成）、`audio.scene`（场景音频 / 翻配 / 分轨）、`audio.music`（歌曲 / 纯音乐）。三者走不同协议和鉴权，不能共用一个 Key。

### Seed TTS 3.0（`audio.tts`）

- 适配器 `volcengine-tts`
- Base URL：`https://voice.cn-beijing.volces.com`
- 鉴权：`X-Api-Key`，不是方舟 Bearer Key
- `POST /api/v3/text-to-speech/{voice_id}/streaming`，响应为 JSONL，逐个 `audio` 事件拼接
- 支持 `mp3` / `ogg_opus` / `pcm`，**没有 wav**
- 参数：`voice`（音色 ID）、`speed` 0.5–2、`pitch` -12–12、`volume` 0.5–2

### Seed Audio 1.5（`audio.scene`）

- 适配器 `ark-audio`
- 方舟同步接口：`POST /api/v3/contents/generations`
- 用 `content[].role` 区分任务：`reference_audio` / `reference_image` / `reference_video` / `separate_audio` / `dubbing_video`
- **没有 `duration` 参数**，时长由提示词控制；单次 ≤ 6 分钟
- 不能生成纯音乐，提示词必须包含台词；纯音乐走豆包音乐 GenBGM
- 视频翻配需要公网视频 URL，并传 `dubbing_config.target_language`
- 分轨 preset `seed-audio-1-5-stem` 固定 `task=separate`，输入一段音频，返回最多 6 条音轨

### 音色列表 UI

TTS 参数中 `role: "voice"` 的字段在 PromptBar 里使用专用音色列表：

- 竖向列出预设音色，显示名称与音色 ID
- 选中项高亮
- 支持「自定义音色 ID」，可粘贴任意音色
- ElevenLabs：George / Sarah / Daniel
- Cartesia：Skylar / Daniel / Jacqueline / Gemma / Archie
- Fish：E-Girl / Energetic Male
- Seed TTS：Tuanzi 3.0
- Gemini TTS：Kore / Puck / Charon 等 10 个

### 豆包音乐 v5（`audio.music`）

- 适配器 `volcengine-music`
- 火山 OpenAPI：`https://open.volcengineapi.com?Action=GenSongV4|GenBGM&Version=2024-08-12`
- 鉴权：AK/SK HMAC-SHA256（`apiKey` 填 AK，`secretKey` 填 SK）
- 歌曲 `GenSongV4` 必须显式 `ModelVersion: "v5.0"`；BGM 用 `Version: "v5.0"`
- 时长：歌曲 30–240s，BGM 30–120s；提交后轮询 `QuerySong`
- Suno 没有官方公开 API，不作为官方音频模型接入

## ElevenLabs（`elevenlabs`）

- Base URL：`https://api.elevenlabs.io/v1`
- 鉴权：`xi-api-key`
- 一个适配器按 `kind` 分四条线：
  - `tts`：`POST /text-to-speech/{voice_id}?output_format=...`；模型 `eleven_v4` / `eleven_v4_turbo` / `eleven_v3` / `eleven_multilingual_v2` / `eleven_flash_v2_5`；`voice_settings` 含 stability / similarity_boost，v4 不支持 speed
  - `music`：`POST /music`；`music_v2_5`；`music_length_ms` 3–600 秒；`force_instrumental`
  - `sfx`：`POST /sound-generation`；`eleven_text_to_sound_v3`；0.5–30 秒；`prompt_influence`
  - `dubbing`：`POST /dubbing/project` 上传源文件 → 项目 `ready` → 语言目标 `completed` → 下载 `outputs.lossless_audio`；模型 `dubbing_v2`
- 四个预设：`elevenlabs-tts`、`elevenlabs-music`、`elevenlabs-sfx`、`elevenlabs-dubbing`
- Dubbing 需要源视频/音频；SFX 与 Dubbing 都归入 `audio.scene`

## Sora 视频

`adapter: "sora-video"` 按 OpenAI Sora 风格提交任务。带参考图时优先用 multipart 的 `input_reference` 字段；接口返回 400/415 且错误涉及参考图或 content-type 时自动回退为 JSON data URL。`duration` 会映射为 `seconds`，其余字段按参数 `key` / `wirePath` 直传：

```json
{
  "id": "sora-2",
  "name": "Sora 2",
  "capability": "video.t2v",
  "remoteModel": "sora-2",
  "adapter": "sora-video",
  "inputs": ["text", "image"],
  "params": [
    { "key": "duration", "label": "时长", "type": "number", "defaultValue": 5, "min": 4, "max": 12 },
    { "key": "resolution", "label": "分辨率", "type": "select", "options": [
      { "value": "720p", "label": "720P" },
      { "value": "1080p", "label": "1080P" }
    ], "defaultValue": "720p" },
    { "key": "ratio", "label": "比例", "type": "select", "options": [
      { "value": "16:9", "label": "16:9" },
      { "value": "9:16", "label": "9:16" }
    ], "defaultValue": "16:9" },
    { "key": "generate_audio", "label": "生成音频", "type": "boolean", "defaultValue": true }
  ],
}
```

## P1/P2 视频/图像变体

除 P0 主模型外，以下变体已进入预设矩阵：

- `doubao-seedream-5-lite`：Seedream 5.0 Lite，1K / 1.5K，文生图/图生图。
- `wan-2-5-t2v` / `wan-2-5-i2v`：Wan 2.5 文生/图生视频，T2V 固定 `size` 像素枚举，I2V `resolution` 跟随输入，5/10s。
- `doubao-seedance-2-0`：Seedance 2.0，480P–4K，4–15s，支持参考图/视频。
- `doubao-seedance-2-5-flash`：Seedance 2.5 Flash（官方 ID `doubao-seedance-2-5-flash-261115`），480P/720P，4–30s，最多 10 张参考图 / 5 个参考视频 / 5 段参考音频。
- `kling-4-0-flash`：可灵 4.0 Flash，720P/1080P，3–15s。
- `kling-v2-6`：可灵 2.6，3–15s，可开原生音频，首帧/首尾帧。
- `kling-image-4-0`：可灵图像 4.0，2K/4K/8K，8 种比例，最多 10 张参考图。
- `minimax-h3-highspeed` / `minimax-h3-lite`：H3 高速版/轻量版，768P（Lite 仅 768P），4–10s。
- `minimax-h3-image`：H3-Image，2K/4K，`WIDTHxHEIGHT` 最大 2000 万像素。
- `qwen-image-3-0` / `qwen-image-3-0-pro` / `qwen-image-2-5`：通义千问图像，`宽*高` 任意像素。
- `gpt-image-2-5-sunburst` / `gpt-image-2-5-flare`：GPT Image 2.5 两档，quality 上限 high。
- `flux-2-pro`：FLUX.2 Pro，64–2048 边长、16 倍数、≤4MP，宽度/高度直传。
- `flux-3-image`：FLUX 3 Image，15 种比例、768–4K，`images[]` 最多 10 张参考图。
- `runway-gen4-turbo`：Runway Gen-4 Turbo，仅图生视频，2–10s，6 个像素比例。
- `luma-ray2`：Luma Ray 2 旧版 API，5/9s，540p–4K。
- `hy-video-v1-5`：混元视频 1.5，5s、720p、文生/图生。
- `ideogram-4-5` / `ideogram-4-0`：Ideogram 4.5 / 4.0，2K 与 1K–2K 分辨率。
- `recraft-v4`：Recraft V4，复用 `recraft-image`。
- `leonardo-phoenix`：Leonardo Phoenix 1.0，宽高 + 模式/对比度。
- `pika-2-5`：Pika 2.5 文生视频，480p–1080p、5/10s。
- `firefly-image-5`：Adobe Firefly Image 5，IMS OAuth 换 token 后同步生成。
- `moss-image-sft`：MOSS Image SFT，复用 `moss-image` 模板。
- `agnes-image-2.5`：Agnes 2.5 标准版，1K–4K。
- `gemini-3-pro-image` / `gemini-3-1-flash-image` / `gemini-3-1-flash-lite-image`：Gemini 图像，1K–4K（Lite 仅 1K）。
- `glm-image` / `cogview-4` / `cogview-3-flash`：智谱图像，复用 `zhipu-image` / `zhipu-image-async`。
- `cogvideox-3`：智谱视频，7 个 size + fps + duration + audio。
- `baidu-air-image`：百度 MuseSteamer Air Image，10 个固定 size。
- `hy-image-3-5-preview`：腾讯 TokenHub Hy-Image 3.5，支持 256–8192 边长与 4K。
- `stable-image-3-5` / `stable-image-3-5-medium`：Stability SD3.5，multipart + JSON base64。

变体只覆盖官方差异（分辨率、时长、参考数量、默认档位），协议由 `MODEL_RULES` 与对应模板承载。

### 可灵图像 4.0（`kling-image`）

- 提交：`POST /image-generation/kling-4.0`，Bearer 鉴权；
- 请求体：`contents[]`（`prompt` / `refer_image`）+ `settings.result_type/resolution/aspect_ratio/n`；
- 轮询：`GET /tasks?task_ids=...`，读取 `data[].outputs[]` 中 `type=image`；
- 分辨率 2K/4K/8K，比例 auto 与 8 种固定比例，不支持任意像素。

### MiniMax H3-Image（`minimax-image`）

- 同步：`POST /v1/images/generations`；
- 参数：`size`（`WIDTHxHEIGHT`，面积 655,360–20,000,000、比例 1:3–3:1）、`n` 1–10；
- 与 `aspect_ratio + area` 互斥，预设统一走 `size`；
- 返回 `data[].url`，适配器自动下载。

### 百度 Air-Image（`baidu-image`）

- 同步：`POST /v2/musesteamer/images/generations`，模型 `musesteamer-air-image`；
- 10 个固定 size：`1024x1024`、`1280x720`、`720x1280`、`1152x864`、`864x1152`、`1328x1328`、`1664x928`、`928x1664`、`1472x1104`、`1104x1472`；
- 非法 size 不支持静默降级，预设层用 `fixed` 契约拦截。

### 混元 Hy-Image 3.5（`hunyuan-image`）

- 同步：`POST /v1/wand/hunyuan-image/v35-generation`，Bearer 鉴权；
- 请求体：`model` + `size` + `messages[].content[]`（文本 + 可选参考图）；
- 输出：`choices[0].delta.image.url`；
- 边长 256–8192，面积 ≤ 16,777,216（4096×4096）。
- Hy-Image 3.0（`hy-image-v3`）已于 2026-11-12 官方下线，不再提供 preset；统一使用 3.5。

### Stability SD3.5（`stability-image`）

- 同步：`POST /v2beta/stable-image/generate/sd3`，multipart；
- Header `Accept: application/json`，从 JSON `image` 字段读取 base64；
- 模板新增 `outputMime`，避免把 base64 当 URL 下载；
- 文生图用 `aspect_ratio`，图生图用 `mode=image-to-image + image + strength`。

### 混元视频 1.5（`hunyuan-video`）

- 提交：`POST /v1/wand/hunyuan-video/generation`，Bearer 鉴权；
- 轮询：`GET /v1/wand/hunyuan-video/tasks/{task_id}`，状态 `queued/running/succeeded/failed`；
- 输出：`videos[].url`；
- 固定 5s、720p；文生支持 16:9/9:16/1:1/4:3/3:4，图生比例跟随首帧。

### Luma Ray 2（`luma-legacy-video`）

- 旧版 Dream Machine API：`POST /dream-machine/v1/generations`；
- 轮询：`GET /dream-machine/v1/generations/{id}`，状态 `state=completed`；
- 输出：`assets.video`；
- 5/9s，540p–4K，支持文生与首帧图生。
- 需要选择「Luma Ray 2（旧版）」供应商，因为旧版 API 与新 Ray 3.2 的域名和请求体不同。

### FLUX 3 Image（`flux-image`）

- `POST /v1/flux-3-image`，`x-key` 鉴权；
- 请求体：`prompt`、`images[]`、`aspect_ratio`、`resolution`、`grounding`；
- 15 种比例，`768sq/1k/1.5k/2k/4k`，`images` 最多 10 张；
- 不接受 `mode` 字段，适配器已按模型分支去掉。

### Runway Gen-4 Turbo（`runway-video`）

- 仅图生视频：`POST /v1/image_to_video`；
- 模型 `gen4_turbo`，`promptImage` 必填，`ratio` 为像素串；
- 2–10s，6 个固定像素比例。

### Ideogram 4.5 / 4.0

- 4.5：`POST /v2/image/generate/ideogram-4-5`，`size/quality/background/num_images`，同步返回 `data[].url`。
- 4.0：`POST /v2/image/generate/ideogram-4`，`resolution/rendering_speed/num_images`。
- 两者都使用 `Api-Key` 请求头，不与其他供应商共用。

### Leonardo Phoenix 1.0（`leonardo-image`）

- 提交：`POST /api/rest/v2/generations`，`model=phoenix-v1.0`；
- 参数：`parameters.width/height/quantity/mode/contrast`；
- 轮询：`GET /api/rest/v1/generations/{id}`，状态 `generations_by_pk.status=COMPLETE`；
- 结果：`generations_by_pk.generated_images[].url`。

### Pika 2.5（`pika-video`）

- 提交：`POST /v1/media/pika/pika-2.5/text-to-video`，`X-API-Key` 鉴权；
- 参数：`resolution` 480p–1080p、`duration_s` 5/10、`aspect_ratio`；
- 轮询：`GET /v1/media/jobs/{id}`，状态 `completed`；
- 结果：`output.video.url`。

### Adobe Firefly Image 5（`firefly-image`）

- 先向 `https://ims-na1.adobelogin.com/ims/token/v3` 用 Client ID / Secret 换 access token；
- 再调用 `POST https://firefly-api.adobe.io/v3/images/generate`；
- 请求体：`prompt`、`size.width/height`、`numVariations`；
- 结果：`outputs[].image.url`，适配器自动下载。

## Seedream 图层拆分与 OCR

内置预设 `doubao-seedream-5-5` 使用模型 ID `doubao-seedream-5-5-261028`，并声明：

- `layer_decomposition`：开启图层拆分，输出 1 张底图 + 多个图层
- `layer_max_images`：最多输出图片数，含底图，范围 2–100
- `text_recognition`：对规整文字图层返回 OCR 文本和样式
- `background`：`auto` / `opaque` / `transparent`；透明背景会自动确保 `output_format: png`
- 图层拆分场景不能传 `background`，适配器会自动删除

图层拆分需要一张参考图，建议在图片节点工具栏点「图层分离」后生成。结果会作为同一节点的多个输出展示：底图标记为「底图」，图层显示模型返回的名称；带 OCR 的图层右上角会出现 `OCR` 按钮，可查看识别文本。图层顺序、名称、描述和边界框保存在输出的 `layer` 字段，OCR 保存在 `textRecognition` 字段。

> Seedream 5.0 pro / flash 不支持组图，也不能发送 `n`；适配器内部不再发送 `n`。5.5 同样不支持组图。

## 视频适配器

| adapter | 适用 |
|---|---|
| `openai-compat` | 图片、文本、TTS、音乐，以及 OpenAI 风格视频 |
| `agnes-video` | Agnes Video 2.5 / 2.5 Flash |
| `volcengine-video` | 火山方舟 Seedance |
| `http-template` | 单步提交 + 单步轮询的 HTTP 服务（视频、图片、音频、3D 模型），例如智谱、Vidu、BeefTV |
| `minimax-video` | MiniMax H3 |
| `minimax-legacy` | MiniMax Hailuo 旧版（file_id 两步下载） |
| `kling-video` | 可灵（API Key 或 AccessKey/SecretKey JWT） |
| `sora-video` | OpenAI Sora 风格：`POST /videos` 提交，轮询 `/videos/{id}`，从 `/videos/{id}/content` 下载 |

> Agnes 官方 `/videos` 接口实测拒绝 `generate_audio` 和 `audio`（HTTP 400「不是允许的请求字段」)；不带这两个字段生成的视频默认带 AAC 音轨，因此没有音频开关。用户配置的这两个字段会照常发送并由接口报错，用户看到后自行删除或换模型；需要音频开关时请使用支持该字段的供应商或中转模型。

### 自定义协议（http-template）

界面上叫「自定义协议」。只有服务商提供「提交任务 + 轮询结果」两步 HTTP 接口时，才需要填这里。

`http-template` 适合协议简单、但字段和端点不是 OpenAI 格式的服务。模板支持：

- `auth.header` / `auth.prefix`：默认 `Authorization` + `Bearer `
- `submit.path`：字符串，或按 `text` / `image` / `keyframe` / `reference` / `video` 分别配置
- `submit.bodyByMode`：不同模式使用不同请求体
- `submit.headers` / `poll.headers` / `auth.headers`：支持模板变量，例如 `"Idempotency-Key": "{{uuid}}"` 会在提交时解析
- `submit.contentType`：`json`（默认）或 `multipart`
- `submit.omitEmpty`：删除模板里的空字段
- `poll.path` / `taskIdPath` / `statusPath` / `resultPath`
- 变量：`{{prompt}}`、`{{model}}`、`{{params.*}}`、`{{refs.firstFrame}}`（纯 base64）、`{{refs.lastFrame}}`（纯 base64）、`{{refs.firstFrameDataUrl}}`、`{{refs.lastFrameDataUrl}}`、`{{refs.firstFrameMime}}`、`{{refs.lastFrameMime}}`、`{{refs.frames}}`、`{{refs.image}}`、`{{refs.images}}`、`{{provider.baseUrl}}`、`{{provider.origin}}`（仅协议+域名，不含路径）、`{{provider.apiKey}}`、`{{provider.secretKey}}`、`{{video.dataUrl}}`、`{{video.base64}}`、`{{video.mime}}`、`{{video.start}}`、`{{video.end}}`、`{{video.duration}}`、`{{video.direction}}`、`{{video.operation}}`、`{{taskId}}`、`{{uuid}}`（同一次任务内重试保持一致的 UUID，适合做幂等键）
- 首尾帧变量从 data URL 改为纯 base64 是破坏性变更：旧模板不自动改写，配置对话框会提示；需要 data URL 的字段请使用 `firstFrameDataUrl` / `lastFrameDataUrl`。
- `submit.conditional`：按模式、参数或参考素材设置/删除顶层字段：
  ```json
  "conditional": [
    {
      "when": { "mode": "keyframe", "refs": ["firstFrame"] },
      "set": { "first_frame": "{{refs.firstFrame}}" },
      "remove": ["prompt_image"]
    }
  ]
  ```
- `$map`：把参考素材映射为对象数组，支持 `item.dataUrl` / `item.base64` / `item.mime` / `item.role` / `item.media`：
  ```json
  "images": {
    "$map": "refs.images",
    "$as": { "url": "{{item.dataUrl}}", "role": "{{item.role}}" }
  }
  ```
- `poll.statusMap`：自定义状态映射，优先于 `successValues` / `failValues`；`poll.errorPath` / `poll.errorMessagePath` 提取供应商错误；`poll.resultPaths` 返回多个结果。
- `auth.sign`：HMAC-SHA256 签名，支持 `{{method}}`、`{{path}}`、`{{timestamp}}`、`{{body}}`：
  ```json
  "auth": {
    "sign": {
      "type": "hmac-sha256",
      "secret": "{{provider.secretKey}}",
      "payload": "{{method}}\n{{path}}\n{{timestamp}}\n{{body}}",
      "header": "X-Signature",
      "timestampHeader": "X-Timestamp",
      "encoding": "hex"
    }
  }
  ```
- `submit.multipart`：显式指定文件字段和普通字段；文件 `source` 使用 data URL，例如 `{{refs.firstFrameDataUrl}}`：
  ```json
  "multipart": {
    "fields": { "prompt": "{{prompt}}" },
    "files": [
      { "field": "image", "source": "{{refs.firstFrameDataUrl}}", "filename": "first.png" }
    ]
  }
  ```
- 同步接口可用 `syncResultPath` 指定结果路径；省略时使用 `poll.resultPath`。
- `poll.resultBaseUrl`：结果地址是相对路径时的基准地址，支持 `{{provider.origin}}`；省略时用供应商 `baseUrl`。结果地址为带 `/v1` 前缀的绝对路径时（如 `/v1/3d/tasks/{taskId}/content`）应使用 origin，避免拼出重复前缀。
- `poll.resultAuth`：设为 `true` 时下载结果附带模板 `auth` 的认证头（Bearer 等）；无鉴权的预签名链接保持关闭（默认）。
- 音频与 3D 模型也可用 `adapter: "http-template"`：音频（`audio.tts` / `audio.music` / `audio.scene`）结果按 `poll.resultPath` 下载，支持 `outputMime` 兜底并识别 MP3 / WAV / OGG；3D（`model3d.generate`，支持 `text-to-3d` / `image-to-3d`）二进制结果按 Content-Type / Content-Disposition 保存为 GLB / OBJ / FBX / STL / USDZ 到现有 3D 资产目录。
- `provider.apiKey` / `provider.secretKey` 只用于模板请求，不要把包含这些变量的模板分享给他人。

音频示例（BeefTV `seed-audio-1.5`）：提交 `POST /v1/media/tasks`（body 含 `media_type: "audio"`、`operation: "synthesize"` 以及 `{{params.output_format}}` / `{{params.sample_rate}}` / `{{params.speed}}` / `{{params.pitch}}` / `{{params.volume}}` / `{{params.instructions}}` 等参数），轮询 `GET /v1/media/tasks/{{taskId}}`，`poll.resultPath` 取 `outputs[0].url`（无鉴权签名链接，保持 `resultAuth` 关闭）。音频节点的参数由 `model.params` 渲染后传入模板。

3D 示例（BeefTV `hy-3d-3.6-flash` 风格）：

```json
{
  "id": "hy-3d-3-6-flash",
  "name": "HY 3D 3.6 Flash",
  "capability": "model3d.generate",
  "remoteModel": "hy-3d-3.6-flash",
  "adapter": "http-template",
  "modes": ["text-to-3d", "image-to-3d"],
  "params": [
    {
      "key": "generate_type",
      "label": "生成类型",
      "type": "select",
      "options": [
        { "value": "text", "label": "文生" },
        { "value": "image", "label": "图生" }
      ],
      "defaultValue": "text"
    },
    { "key": "enable_pbr", "label": "PBR", "type": "boolean", "defaultValue": true }
  ],
  "template": {
    "auth": { "header": "Authorization", "prefix": "Bearer " },
    "submit": {
      "path": "/3d/tasks",
      "method": "POST",
      "contentType": "json",
      "headers": { "Idempotency-Key": "{{uuid}}" },
      "body": {
        "model": "{{model}}",
        "prompt": "{{prompt}}",
        "generate_type": "{{params.generate_type}}",
        "enable_pbr": "{{params.enable_pbr}}"
      },
      "conditional": [
        {
          "when": { "refs": ["image"] },
          "set": { "image_base64": "{{refs.image}}" },
          "remove": ["prompt"]
        }
      ],
      "omitEmpty": true
    },
    "poll": {
      "path": "/3d/tasks/{{taskId}}",
      "method": "GET",
      "taskIdPath": "task_id",
      "statusPath": "status",
      "successValues": ["completed"],
      "failValues": ["failed"],
      "errorPath": "error.code",
      "errorMessagePath": "error.message",
      "resultPath": "content_url",
      "resultBaseUrl": "{{provider.origin}}",
      "resultAuth": true,
      "download": true,
      "intervalMs": 3000,
      "maxAttempts": 300
    }
  }
}
```

供应商 `baseUrl` 使用 `https://api.beef.tv/v1` 时，提交路径 `/3d/tasks` 会拼成 `https://api.beef.tv/v1/3d/tasks`；轮询返回的相对 `content_url`（`/v1/3d/tasks/{task_id}/content`）通过 `resultBaseUrl: "{{provider.origin}}"` 拼成 `https://api.beef.tv/v1/3d/tasks/{task_id}/content`，并携带 `Authorization: Bearer <apiKey>` 下载。

视频编辑/续写接口使用 `mode: "video"`。当请求带 `video` 输入时，模板自动进入 video 模式：

```json
{
  "mode": "video",
  "submit": {
    "path": "/video/edit",
    "bodyByMode": {
      "video": {
        "model": "your-video-edit-model",
        "prompt": "{{prompt}}",
        "video": "{{video.dataUrl}}"
      }
    }
  },
  "poll": {
    "path": "/tasks/{{taskId}}",
    "taskIdPath": "id",
    "statusPath": "status",
    "resultPath": "result.url"
  }
}
```

如果接口要求 multipart 上传，把 `contentType` 设为 `multipart`，body 里的 data URL 会自动转成文件字段：

```json
{
  "mode": "video",
  "submit": {
    "path": "/upload/edit",
    "contentType": "multipart",
    "bodyByMode": {
      "video": {
        "model": "your-video-edit-model",
        "prompt": "{{prompt}}",
        "video": "{{video.dataUrl}}"
      }
    }
  },
  "poll": {
    "path": "/tasks/{{taskId}}",
    "taskIdPath": "id",
    "statusPath": "status",
    "resultPath": "result.url"
  }
}
```

为模型声明操作：

设置 → 模型与运行时 → 模型供应商配置 → 模型卡片「模型配置」，勾选「片段重拍 / 智能续写」；元素编辑需要勾选「元素替换 / 元素消除 / 元素修改」。操作时视频节点会列出所有视频模型，未声明对应操作、不是 http-template、缺少模板或未开启视频输入的模型会置灰，并显示原因。

模板需要声明 `videoResult`：

- `full`：接口返回完整视频，直接作为结果。
- `segment`：接口返回新增片段，由 CineLab 拼回源视频。

变量：

| 变量 | 说明 |
|---|---|
| `{{video.url}}` | 源视频公网 URL；需要云端存储的接口使用 |
| `{{video.start}}` | 区间开始秒数 |
| `{{video.end}}` | 区间结束秒数 |
| `{{video.duration}}` | 续写新增时长 |
| `{{video.direction}}` | `forward` / `backward` |
| `{{video.operation}}` | `shot-retake` / `extend` / `subject-remove` / `subject-modify` / `subject-replace` |

智谱示例：

```json
{
  "id": "zhipu-cogvideox-flash",
  "preset": "zhipu-cogvideox-flash"
}
```

智谱、Vidu、MiniMax、可灵的完整模型定义已经内置在 `MODEL_PRESETS` 里，设置面板的“快速添加”可以直接选。

## Key 优先级

1. 设置面板里保存的加密 Key（存于 `settings.json`）
2. `apiKeyEnv` 指向的环境变量
3. `apiKey` 明文字段：忽略，并在设置页显示警告

`models.json` 本身不保存 Key。设置面板保存时只把供应商与模型写入 `models.json`，Key 加密写入 `settings.json`。

## 与设置面板的关系

设置页「模型与运行时 → 模型供应商配置」的模型卡片可以打开「模型配置」，修改输入能力、视频操作、生成参数、能力模式和请求字段，并可配置「参考数量上限（可选）」：参考图、参考音频、参考视频各一个数字输入，留空或 `0` 表示不本地限制（保持原行为，交给上游校验），填正整数时 Prompt Bar 发送前与主进程生成前都会拦截超量请求。普通用户不需要直接编辑 `models.json`。

从「获取模型列表」或手动输入添加模型时，草稿模型会按与落盘加载相同的 `resolveModels` 规则补全预设的输入、模式、参数等，因此 Agnes 2.5 Flash 等带图生图能力的预设模型在保存前就会显示图片输入和图生图模式。配置弹窗打开时若模型只有 `preset` 且字段缺失，也会先用预设补齐。

供应商 `type`（`openai-compat` / `kling`）不在编辑表单展示：从供应商预设新建时自动带入，自定义供应商默认 `openai-compat`，已有可灵配置的类型保持不变。

保存模型时，官方内置模型会校验协议族契约（首帧/尾帧字段、角色名、支持模式）；契约不一致会阻止保存。用户自定义模型只记录警告，不阻塞保存。契约定义在 `src/shared/model-contracts.ts`，覆盖 8 个官方适配器。

「高级」里可以下载配置 Skill。Skill 是一个单文件 Markdown，交给任意 AI Agent 后，Agent 会读官方文档并生成或修正配置。Agent 应写入用户数据目录下的 `models.pending.json`；该文件必须是完整配置（包含现有全部供应商和模型），因为应用时会用 pending 整体替换 `models.json`，不是增量合并。CineLab 检测到 pending 后会自动校验并应用，应用前会备份 `models.json` 为 `models.json.bak`；只有 JSON/字段校验失败或配置为空时，才保留 pending 并在设置页提示。

- 设置面板直接读写 `models.json`：新增、编辑、删除供应商都会立即写入该文件
- Key/Secret 单独用 safeStorage 加密后保存在 `settings.json`
- 不存在“应用内配置”和“JSON 配置”两个来源，也不会出现只读条目
- 手工编辑 `models.json` 后会自动刷新，也可以点“重新加载”

### 官方文档核对记录

内置预设会按厂商官方文档核对并把文档 URL、核对日期、差异说明写入 `source`（`notes` 记录仍存在的限制）。

已核对批次（2026-12-22）：

- **Agnes**：`agnes-image-2.5-flash`（图文能力、`size` 1K-4K、`ratio` 8 档、`extra_body.image`、`extra_body.response_format`）；`agnes-video-2.5-flash` 补 `maxImages: 5`、`maxAudios: 3`（官方文档：size 固定 720P、seconds 4–12、图片最多 5 张、音频最多 3 段、不支持 videos）。
- **火山方舟 Seedance**：`doubao-seedance-2-5` / `2-5-flash` / `2-6` / `2-6-flash` / `2-0`。修正 2.5 Flash 模型 ID 为 `doubao-seedance-2-5-flash-261115`、2.6 为 `doubao-seedance-2-6-261215`、2.6 Flash 为 `doubao-seedance-2-6-flash-261215`；补齐参考数量上限（2.5/2.6：图 30/视频 10/音频 10；2.5 Flash：10/5/5；2.0：图 9/视频 3/音频 3）；修正 2.6 分辨率去掉 480p、2.5 Flash 去掉 1080p 且 duration 上限 30；2.6 补 `ark-video` 协议与完整模式；适配器对 2.6 也发送 `omni_reference_task_type`。仍存在实现缺口：`volcengine-video` 适配器暂未实现参考音频输入，目录未声明 `audio` 输入。
- **火山方舟 Seedream**：`doubao-seedream-5-5` / `doubao-seedream-5` / `doubao-seedream-5-flash` / `doubao-seedream-5-lite`。修正 `text_recognition` 默认值为官方默认 `false`；`doubao-seedream-5-lite` 模型 ID 修正为 `doubao-seedream-5-0-lite-260128`；`watermark` 本地默认 `false` 与官方默认 `true` 不同，属产品显式选择（避免默认加水印），已在 `source.notes` 记录。
- **可灵 Kling**：`kling-4-0` 补 `4k` 分辨率与 4:3/3:4/21:9/adaptive 比例、`maxImages: 10`/`maxVideos: 5`；`kling-4-0-flash` 分辨率改为仅 `720p`、时长上限 20s、比例补齐、参考上限同上；`kling-4-5-preview` 时长范围 3–45s、比例补齐 4:3/3:4/21:9；`kling-image-4-0`/`kling-omni` 补官方文档来源说明。
- **MiniMax**：`minimax-h3` 时长上限改为 15s、分辨率 768P/2K；`minimax-h3-highspeed` 与 `minimax-h3-lite` 分辨率改为 480P/768P、时长上限 15s；Lite 补齐首尾帧/多模态参考模式；补官方 API 文档来源说明。
- **部分已核对（其余字段待继续）**：Gemini Nano Banana 3 补 `i2i` 模式和 `maxImages: 14`；Ideogram 4.6 `size` 补 `auto/source`；Recraft V4.1、Runway Gen-4.5/Turbo、FLUX 3/3.1、ElevenLabs TTS/SFX、Qwen-Image 3.0、混元 Hy-Image 3.5 Preview 模型 ID 已对照官方文档并写入 `source`。Qwen-Image 3.0 官方支持图生图，但本地 `dashscope-image` 模板目前仅实现 t2i；Ideogram 4.6/4.5 官方支持参考图但本地模板仅实现 t2i；这些仍是实现缺口，目录未虚构能力。
- **Vidu / Firefly / xAI Grok / PixVerse**：`vidu-q4` 时长范围改为 3–16s，补 `maxImages: 15`/`maxAudios: 3`；`vidu-i2-5-solis`/`fos` 补 `maxImages: 10`；Firefly Image 5 确认官方端点与 `firefly_image`；Grok Imagine 1.5/2.0 模型 ID 与能力写入 `source`；PixVerse V7 已标注为“待真实接口核对”。
- **暂未取得官方字段、保持原样并标记待核对**：Suno `chirp-v6`、Stability Audio/Image、Cartesia Sonic 3.6、Fish Audio S3 Pro、Krea 3、Pika 2.5/H3 Flex、Luma Ray 2/3.2、MAI-Image 2.6、百度 `musesteamer-air-image`、Bailian Kling Long Image、Tripo/Meshy/Hyper3D/Seed3D/Hitem3D 3D 参数、火山方舟音频/语音/音乐/3D 细分参数，以及 Seedance 2.6 Flash 未公布限制。

## 从旧版本迁移

旧版本把设置页添加的供应商存在 `settings.json`。启动时会自动迁移：

- 供应商与模型元数据写入 `models.json`
- 加密 Key/Secret 留在 `settings.json`
- 迁移后删除旧的 `providers` 字段
- 同 id 条目保留 `models.json` 中已有的元数据，避免覆盖手工配置
- 带 `preset` 的旧模型会把 `modes` / `inputs` / `operations` / `params` / `features` / `output` 迁移为 `profileOverrides`，写前备份 `models.json.bak`
- 旧 preset ID 自动映射：`gpt-image-1` → `gpt-image-2-6`，`doubao-seedance` → `doubao-seedance-2-5`

## 适配器注册表

适配器元数据唯一来源是 `src/shared/adapter-registry.ts`（能力、媒体、特性、源视频声明），运行时执行分布在 `src/main/providers/adapter-registry.ts`。校验白名单、能力审计、模型配置 Skill 自动枚举和 `scripts/check-adapter-registry.mjs` 都由注册表派生；新增适配器时必须同时登记这两处并补充能力契约与测试。

当前内置适配器共 32 个：`openai-compat`、`agnes-video`、`sora-video`、`minimax-video`、`minimax-legacy`、`kling-video`、`kling-image`、`firefly-image`、`volcengine-video`、`volcengine-3d`、`tripo-3d`、`meshy-3d`、`http-template`、`ark-audio`、`volcengine-tts`、`volcengine-music`、`gemini-image`、`veo-video`、`grok-image`、`grok-video`、`recraft-image`、`flux-image`、`flux-video`、`pixverse-video`、`gemini-omni`、`elevenlabs`、`gemini-tts`、`lyria`、`cartesia`、`fish-audio`、`stability-audio`、`suno-experimental`。

`provider.auth` / `provider.discovery` / `provider.probe` / `provider.runtime` 与模型级 `runtime` 为可选字段；非法字段在校验时给出明确错误，不会静默覆盖。

### auth（供应商级鉴权策略）

缺省沿用旧行为（Bearer API Key 或适配器内置鉴权）。显式配置后，`openai-compat`、`http-template`、Google Gemini/Vertex 请求与模型发现/探针使用该策略：

| type | 说明 | 关键字段 |
|---|---|---|
| `bearer` | Authorization: Bearer apiKey | — |
| `header` | 自定义请求头 | `header`、`prefix` |
| `query` | URL 查询参数 Key | `param`、`prefix` |
| `hmac-sha256` | HMAC 签名头 | `header`、`timestampHeader`、`payload`、`encoding`、`secretField` |
| `jwt-hs256` | HS256 JWT（Kling 风格） | `header`、`ttlSeconds`、`secretField` |
| `token-exchange` | 先向 tokenUrl 换票 | `tokenUrl`、`body`、`resultPath`、`expiresPath`、`header`、`prefix` |
| `oauth2-client-credentials` | OAuth2 客户端凭证 | `tokenUrl`、`scope`、`clientAuth` |
| `oauth2-refresh-token` | OAuth2 刷新令牌 | `tokenUrl`、`scope`；refreshToken 存 secret 字段 |
| `google-service-account` | Google 服务账号 JWT 换 token | `scope`、`tokenUrl`；服务账号 JSON 存 secret 字段 |

动态令牌按 provider 与凭据指纹在内存缓存，过期前自动刷新；不落盘 access token。额外密钥字段（如 `clientSecret`、`refreshToken`、`serviceAccount`）由设置页加密保存到 `settings.json` 的 `providerKeys[id].encryptedSecrets`。

### discovery / probe（模型发现与连接测试）

`discovery.format` 支持 `openai` / `openrouter` / `litellm` / `custom`：

- `path` 以 `/` 开头时相对 Base URL 的 origin 解析；其余相对 Base URL 追加；省略时使用旧行为 `{baseUrl}/models`。
- `headers` / `query` 支持 `${ENV}` 插值；`resultPath` / `idPath` / `fields` 用于自定义响应结构。
- OpenRouter 解析 `context_length`、输入/输出模态、最大输出、价格；LiteLLM 解析 `model_info` 的上下文/视觉能力。
- 没有配置 `probe` 且不是 OpenAI 兼容类型的供应商，连接测试返回「跳过」而非误报失败；`probe` 支持 `method` / `path` / `headers` / `query` / `body` / `acceptStatus` / `successPath`。
- 本地 sidecar（`protocol: "openai"`）在缺少 `models.json` 或模型为空时按 `manifest.discovery`（缺省 `{ "format": "openai" }`）自动发现模型，并按 `manifest.defaults` 生成能力声明。

### runtime（运行策略）

provider 级 `runtime` 与模型级 `runtime` 合并（模型覆盖供应商），支持：`timeoutMs`（1000–1800000）、`headerTimeoutMs`（500–1800000）、`pollIntervalMs`（200–60000）、`pollMaxAttempts`（1–10000）、`retryDelaysMs`（最多 5 项，每项 0–60000）、`maxRetries`（0–5）。覆盖优先级：provider/模型 runtime > 协议模板显式值 > 适配器默认值；未配置时继续使用全局请求超时与默认重试。模型级还可声明 headers（与供应商级 headers 合并，同名时模型级覆盖）。

## 模型目录数据与覆盖

模型预设、协议模板、模型规则与官方契约位于 `src/shared/catalog/`：

- `model-presets.json`（120 个预设）
- `protocol-templates.json`（41 个协议模板）
- `model-rules.json`（45 条模型名规则，正则以 `{ source, flags }` 保存）
- `model-contracts.json`（32 个官方契约）
- `catalog-meta.json`（计数与 schemaVersion）

运行时可选的本地覆盖文件为 `userData/model-catalog.json`，结构为 `{ schemaVersion: 1, presets?: [], protocolTemplates?: [], modelRules?: [], contracts?: {} }`：按 id / 正则键合并，校验失败时记录日志并回退内置目录。设置环境变量 `CINELAB_CATALOG_URL` 时启动后台拉取一次远端 JSON（10 秒超时，校验通过后写入覆盖文件并广播刷新），默认关闭。

## 校验

```bash
corepack pnpm models:check
```

也可以指定文件或直接校验示例：

```bash
node scripts/models-check.mjs models.example.json
node scripts/models-check.mjs --example
```

校验内容包括 JSON 结构、必填字段、capability、inputs、adapter、参数类型和重复 ID。`preset` 是否存在由应用启动时再次校验，设置面板会显示错误。

## 修改后生效

保存后自动生效。手工编辑 `models.json` 时应用会自动监听并刷新；也可以点设置页的“重新加载”。不需要重新打包。

## 常见错误

| 错误 | 原因 |
|---|---|
| `capability 必须是 ...` | capability 拼错或不在支持列表 |
| `inputs 只能是 ...` | 输入能力写错，可用值为 `text` / `image` / `video` / `audio` |
| `preset 不存在` | 引用了不存在的内置预设，改成完整模型字段或换一个 preset |
| `adapter 不支持` | adapter 还没实现，先使用 `openai-compat` |
| `apiKey` 被忽略 | 明文 Key 不安全，请改用设置页或 `apiKeyEnv` |
| `模型无法生成` | 参数 `key` 与执行器不一致，检查 `size` / `ratio` / `duration` 等约定 |
