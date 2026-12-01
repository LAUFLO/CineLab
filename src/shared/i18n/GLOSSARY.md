# CineLab 中英术语表

本文件是新增文案的强制约定。翻译资源在 `src/shared/i18n/locales/`。

## 1. 固定译法

| 中文 | 英文 |
|---|---|
| 画布 | Canvas |
| 节点 | Node |
| 连线 | Edge |
| 剪辑室 | Clip Studio |
| 导演台 | Director Stage |
| 拉片室 | Film Study |
| 分镜 | Shot List |
| 白模预演 | Previs |
| 提案 | Proposal |
| 素材 | Asset |
| 素材库 / 资产库 | Library |
| 风格库 | Style library |
| 预设提示词 | Preset prompt |
| 时间线 | Timeline |
| 生成 | Generation |
| 模型 | Model |
| 供应商 | Provider |
| 提示词 | Prompt |
| 参考图 | Reference Image |
| 首帧 / 尾帧 | First Frame / Last Frame |
| 蒙版 | Mask |
| 图层 | Layer |
| 图层分离 | Layer split |
| 抠图 | Cutout |
| 主体 | Subject |
| 人像 | Portrait |
| 表情 | Expression |
| 元素消除 / 修改 / 替换 | Element removal / modification / replacement |
| 打光 | Lighting |
| 机位 | Camera angle |
| 景别 | Shot size |
| 色温 | Color temperature |
| 方位角 / 俯仰角 | Azimuth / Elevation |
| 抽帧 | Extract frame |
| 片段截取 | Trim clip |
| 宫格切分 | Grid split |
| 深度捕捉 | Depth capture |
| 去字幕 | Subtitle removal |
| 视频抠像 | Video matting |
| 人声分离 | Vocal separation |
| 音视频分离 | Split audio and video |
| 转场 | Transition |
| 关键帧 | Keyframe |
| 字幕 | Subtitle |
| 导出 | Export |
| 项目 | Project |
| 设置 | Settings |
| 快捷键 | Shortcuts |
| 内置 | Built-in |
| 官方 | Official |
| 跟随系统 | Follow system |
| 界面语言 | Language |

## 2. 不翻译

- 品牌名：`CineLab`、`CineBot`
- 技术术语：`API`、`MCP`、`JSON`、`Markdown`、`OCR`、`TTS`、`HTTP`
- 模型与供应商名称
- 用户数据：项目名、节点标题、自定义风格名、提示词

## 3. 风格

- 美式英语，简洁专业
- 按钮用祈使句 + Sentence case：`Delete node`、`Export settings`
- 设置项用名词短语：`Auto-save`、`Language`
- 错误文案给出下一步：`Failed to save project. Try again.`
- 不加感叹号，不用 `Please`

## 4. 排版

| 项目 | 中文 | 英文 |
|---|---|---|
| 省略号 | `…` | `...` |
| 日期 | `2026年12月1日` | `Dec 1, 2026` |
| 数字 | `1,234` | `1,234` |
| 插值 | `{{count}} 个片段` | `{{count}} clips` |

日期与数字统一走 `Intl.DateTimeFormat` / `Intl.NumberFormat`，不手写格式串。

## 5. Key 命名

```
<namespace>.<area>.<semantic>
```

- 全小写 camelCase 段
- 不用中文当 key
- 同一文案在不同上下文语义不同则拆 key
- 动态文案用插值 `{{name}}`
- 复数用 `_one` / `_other`
- JSON 内 key 按字母排序，单文件不超过 500 条
