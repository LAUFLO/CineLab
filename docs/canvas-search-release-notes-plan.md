# 画布节点搜索与版本更新内容方案

日期：2026-11-29
状态：已实施（本地提交，未发布）
适用版本：v0.5.7

## 1. 背景

本次包含两个优化项：

1. 画布增加当前画布全部节点的搜索。
2. 每次版本更新都带上更新内容，并让用户在应用内和 GitHub Release 看到同一份说明。

范围已确认：

- 搜索只覆盖当前画布，不做跨画布/项目级搜索。
- 更新内容只增强设置页「关于与更新」，不新增顶部更新弹窗，不做更新后首次启动提示。
- 两项一起实施，先本地提交，不推送。

## 2. 画布节点搜索

### 2.1 现状

- 已有 `NodeSearch`，由 `Ctrl/Cmd+F` 打开，入口在 `src/renderer/src/panels/NodeSearch.tsx`。
- 只搜标题、类型名、文本节点正文。
- 排除分组节点，结果最多 12 条。
- 定位只居中，不选中节点。
- 输入框提示包含「提示词」，但代码没有搜索 `prompt`。
- 画布上没有可见的搜索入口。

### 2.2 改动

新增 `src/renderer/src/canvas/node-search.ts`：

- 把节点转成带权重的搜索条目。
- 覆盖标题、类型、正文、提示词、模型名、来源素材名、输出文件名、视频操作名、节点 ID。
- 分组节点可搜索，显示子节点数量。
- 返回匹配字段、片段和高亮范围。
- 结果按精确标题、标题前缀、标题包含、类型、内容依次排序。

改造 `NodeSearch.tsx`：

- 搜索当前画布全部节点。
- 初始只显示一条搜索条浮窗；输入并产生结果后再展开列表。
- 增加类型筛选。
- 匹配忽略空格，「镜02」可匹配「镜 02 首」；标题和类型支持少量字符跳过的模糊匹配。
- 结果最多 50 条，展示匹配字段和片段。
- 回车选中并居中目标节点；× 或 Esc 关闭。
- 使用 `useDeferredValue`，避免大画布输入卡顿。

在 `BottomBar` 增加可见搜索按钮，快捷键提示读取 `canvas.search` 自定义绑定。

### 2.3 验收

- 当前画布所有节点类型、分组、提示词、正文、输出文件名都能搜到。
- `Ctrl/Cmd+F` 和底部按钮都能打开。
- 回车后目标节点被选中并居中。
- 5000 节点画布输入无明显卡顿。
- 搜索逻辑有单元测试。

## 3. 版本更新内容

### 3.1 现状

- `CHANGELOG.md` 已维护版本记录。
- `UpdateStatus` 已有 `releaseNotes`，主进程会从 electron-updater 提取。
- 设置页只以纯文本展示。
- 打包产物的 `latest.yml` 没有 `releaseNotes`。
- GitHub Release 使用 `--generate-notes`，不是 CHANGELOG 内容。

### 3.2 改动

以 `CHANGELOG.md` 为唯一真相源：

```text
CHANGELOG.md
  → scripts/release-notes.mjs 校验并生成 .tmp/release-notes.md
  → electron-builder releaseInfo.releaseNotesFile
  → latest.yml / latest-mac.yml 的 releaseNotes
  → 应用内设置页「更新内容」
  → GitHub Release 正文
```

具体改动：

- 新增 `scripts/changelog.mjs`，统一解析版本段落。
- 新增 `scripts/release-notes.mjs`，支持生成与 `--check` 校验。
- `electron-builder.yml` 和 `electron-builder.mac.yml` 写入 `releaseInfo.releaseNotesFile`。
- 构建和发版脚本先生成 notes；Release workflow 使用同一份 notes 创建或更新 GitHub Release。
- 设置页用 Markdown 渲染更新说明，提供「完整日志」入口；没有说明时显示兜底文案。

### 3.3 验收

- 打包后的 `latest.yml` 包含 `releaseNotes`。
- `CHANGELOG.md` 缺少当前版本段落时，`check:release` 失败。
- 应用内设置页能正确显示更新内容。
- GitHub Release 正文与 CHANGELOG 当前版本一致。

## 4. 影响模块

| 模块 | 文件 |
|---|---|
| 画布搜索 | `src/renderer/src/canvas/node-search.ts`、`panels/NodeSearch.tsx`、`canvas/BottomBar.tsx` |
| 更新内容 | `scripts/changelog.mjs`、`scripts/release-notes.mjs`、`electron-builder*.yml`、`panels/SettingsPanel.tsx` |
| 发布流程 | `package.json`、`.github/workflows/release.yml`、`scripts/notify-feishu.mjs` |
| 文档 | `docs/code-map/01/07/08/10/11`、`docs/ui-spec.md`、`CONTRIBUTING.md`、`README*.md`、`CHANGELOG.md` |

## 5. 后续

- 跨画布搜索作为独立功能评估。
- 更新后首次启动「本次更新」作为独立功能评估。
