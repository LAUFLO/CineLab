# 09 开发流程

日期：2026-11-30
状态：现行
适用版本：v0.6.1
最后核对：2026-12-05

> 目标：让每次方案都基于**当前代码事实**，而不是文档里的「已完成」。
> 跨机器以本目录为准；`.opencode/handover` 只作为本机补充。

## 1. 方案阶段

每次让 AI 出方案前，按顺序：

1. 读 [README.md](README.md) 的「需求 → 模块」表，确定涉及 1–3 个模块。
2. 读 [08-capabilities.md](08-capabilities.md) 中相关行，确认哪些是**已实现 / 部分实现 / 仅文档**。
3. 读对应模块文档的「速查区」「当前状态」「已知限制」。
4. 需要接口/文件时读 [_generated.md](_generated.md)。
5. 只读相关代码，不全仓扫描。

方案必须包含五段：

```md
## 现状（依据 docs/code-map/0X-xxx.md）
- 已实现：...
- 部分实现：...
- 仅文档：...

## 已有实现检查（先查 docs/code-map/11-feature-index.md）
- 复用：...
- 扩展：...
- 新建：...

## 改动点
...

## 影响模块
- 04 导演台（主要）
- 06 Agent（新增工具）

## 验收
...
```

> 方案里禁止把「文档写了」当成「代码有」。能力状态以 08 为准。

### 方案文档格式（本地 `.opencode/plans/`）

方案是过程文档，只在开发中的机器上有意义，**不入库**。头部必须写：

```md
日期：YYYY-MM-DD
状态：<设计中 | 方案已确认 | 实施中 | 已实施待验收 | 已归档>
适用版本：vX.Y.Z
最后核对：2026-12-05
影响模块：01 画布 / 06 Agent / ...

> 本文件是设计快照，不代表已实现。实施状态以 `docs/code-map/08-capabilities.md` 为准，
> 代码事实以 `docs/code-map/` + 源码为准。
```

实施完成后把结论回写 08，状态改「已归档」，过程文档留本地备查。

## 2. 实施阶段

1. 方案确认后再改代码。
2. 大功能先落 `.opencode/plans/<feature>-plan.md`（本地，不入库），方案变更先改文档。
3. 改动跨模块时，按影响模块逐个核对现有逻辑，避免只改一处。

## 3. 更新地图

功能增删改后，必须同步：

| 变化 | 更新 |
|---|---|
| 新增/删除文件、导出符号 | 运行 `corepack pnpm map:code`（自动更新 AUTO 区与 `_generated.md`） |
| 能力状态变化 | 改对应模块文档的「当前状态」和 [08-capabilities.md](08-capabilities.md) |
| 新增或修改 Agent 工具 | 在 `src/main/agent/tools/` 登记并补 `mcp` 元数据与执行 handler，运行 `corepack pnpm check:agent-coverage` |
| 新增模块 | 在 `scripts/code-map-modules.json` 登记，并创建 `docs/code-map/<NN>-<name>.md` |
| 方案完成 | 方案文档留本地，实施结论回写 `08-capabilities.md`（唯一能力真相源） |

## 4. 校验

涉及 UI 的改动，除命令检查外必须在独立实例里实际打开界面验收，不能只跑单测和 typecheck：

- 布局：弹窗、卡片、文字不裁切、不换行溢出，尺寸和对齐符合预期；
- 层级：Popover、菜单、提示不被弹窗遮挡；
- 状态：选中、hover、空态、错误态、禁用态都要看一遍；
- 证据：至少截一张界面图或记录关键元素尺寸，写进交付说明。

启动隔离实例：`corepack pnpm dev:isolated --new`，只操作自己启动的实例。

提交前：

```bash
corepack pnpm map:code        # 更新自动区
corepack pnpm check:code-map  # 校验自动区是否最新
corepack pnpm check:docs      # 校验索引、链接、Agent 工具清单
corepack pnpm check:ui        # 涉及 UI 时
corepack pnpm typecheck
corepack pnpm test
```

`check:docs` 已包含 `check:code-map` 与 `check:doc-freshness --strict`；单独调试时可用 `check:code-map`。

## 5. 文档状态三档

| 状态 | 含义 | 写法 |
|---|---|---|
| 已实现 | 代码存在、有测试或可复现证据 | 模块文档「当前状态」+ 08 |
| 部分实现 | 入口存在，但行为不完整 | 必须写清缺什么、证据文件 |
| 仅文档 | 只有方案/设计，没有代码 | 只出现在方案与 08 的「仅文档」表 |

## 6. 与 handover 的关系

- `.opencode/handover` 只在本机，换电脑不同步，**不作为跨机器真相源**。
- 跨机器上下文以 `docs/code-map/` 为准。
- 本机 handover 与 `.opencode/plans/` 都只在本机，换电脑不同步；功能状态必须回写 `08-capabilities.md`。

## 7. 新会话启动

`AGENTS.md` 已写死启动顺序：

1. 读 `docs/code-map/README.md`；
2. 读 `docs/code-map/08-capabilities.md`；
3. 出方案前按涉及模块读对应地图。

## 8. 防回归门禁（2026-11-30 新增，2026-12-02 加固）

以下脚本用于防止死代码、UI 空壳与文档漂移，已接入 Windows / macOS / Release 三条 CI：

| 命令 | 作用 | 基线 |
|---|---|---|
| `corepack pnpm check:dead-code --strict` | 零引用导出、不可达文件、未使用 import | `dead-code-exempt.json` |
| `corepack pnpm check:interaction --strict` | 永久 disabled 按钮、空事件处理器 | `interaction-exempt.json` |
| `corepack pnpm check:docs` | 版本头/日期先后、链接与路径、MCP 工具数与 React Flow 主版本、Agent 工具清单；已含 `check:doc-freshness --strict` | 无（阻断） |
| `corepack pnpm check:doc-sync` | 模块文档出现在 diff 且「最后核对」实质更新；模块映射来自 `scripts/code-map-modules.json` | `doc-sync-exempt.json` |
| `corepack pnpm check:plan <方案>` | 方案提到的文件是否都在改动中 | `plan-exempt.json` |

新增豁免必须写明理由，禁止为让门禁通过而盲目加白名单。基线用 `--baseline` 生成，只记录已知项；门禁只拦新增问题。

**收工自检**：按方案执行完所有改动后，必须逐条核对方案中的每一项是否落地，不能仅凭门禁通过就宣布完成。门禁只校验已有条目，不会发现「应该新增但没新增」的遗漏。
