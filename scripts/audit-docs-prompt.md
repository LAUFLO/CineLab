# 文档语义审计指令（发版前执行）

> 本文件入库。执行方式：在 OpenCode 中让 agent 按本指令逐条核对代码，产出偏移清单。
> 机器预检：先运行 `corepack pnpm audit:docs`（等价于 check:docs + 输出本提示词）。

## 红线

- **只读审计，禁止修改任何文件**（不 edit、不 write、不删除）。
- 判断以**代码为准**，文档声明不能当事实。
- 核对不到就写「未找到证据」，不要臆测。

## 范围

1. `docs/code-map/08-capabilities.md`（能力真相源，重点）
2. 现行文档：`docs/README.md`、`docs/architecture.md`、`docs/models.md`、`docs/ui-spec.md`、`docs/agent-capabilities.md`、`docs/branch-policy.md`、`docs/backlog.md`
3. 代码地图：`docs/code-map/00-overview.md`、`01-canvas.md`、`02-generation.md`、`03-clip-studio.md`、`04-director-stage.md`、`05-film-study.md`、`06-agent.md`、`07-storage-ipc.md`、`09-dev-workflow.md`、`10-ui.md`、`11-feature-index.md`
4. `docs/doc-impact.md`

## 方法（每份文档）

1. 读取全文，提取所有「已实现 / 部分实现 / 仅文档」声明、反引号引用的路径与符号、数字统计、版本与状态描述。
2. 用 `Test-Path` / `Select-String` / `rg` / `Get-Content` 核对实际代码：路径是否存在、符号是否存在、行为是否如文档所述。
3. 按四档判定每条声明：
   - **一致**：文档声明与代码吻合，给出核对过的代码证据
   - **头部过期**：正文仍准，但日期 / 版本 / 状态头过期
   - **正文偏移**：声明与代码不符（数字过期、功能已改名 / 删除、描述与行为不符）
   - **已失效**：描述的东西在代码里完全不存在
4. 每份文档至少核对 3 条最关键声明；08 和现行文档至少 5 条。

## 产出

写入 `scripts/tmp/doc-audit-<YYYY-MM-DD>.md`（临时、不入库），表格列：

| 判定 | 声明 | 代码证据 | 说明 | 建议处置 |
|---|---|---|---|---|

最后给出统计（一致 / 头部过期 / 正文偏移 / 已失效）和 Top 风险项。

## 后续

审计发现的问题按正常 PR 流程修复；`scripts/tmp/` 下的报告用完即删。
