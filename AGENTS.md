> **新会话启动时，先 `git pull --ff-only`，再读 `docs/code-map/README.md` 与 `docs/code-map/08-capabilities.md`；出方案前按涉及模块读对应地图。`.opencode/handover` 只作本机补充，跨机器以 `docs/code-map/` 为准，能力真相源是 `08-capabilities.md`。**

# CineLab

本地运行的 AI 创作无限画布工具。围绕无限画布与节点式生成构建，模型接入完全开放，数据存在本地项目文件夹。

技术栈：Electron 45 + React 19 + React Flow 13 + Zustand + Tailwind 4 + TypeScript 7。

## 自动接续规则

1. 新会话开始：先读 `docs/code-map/README.md`，再读 `docs/code-map/08-capabilities.md`；需要细节时读对应模块地图。
2. 方案阶段：先查 `docs/code-map/11-feature-index.md`，再按「需求 → 模块」读 1–3 个模块地图；方案必须写「现状 / 已有实现检查（复用/扩展/新建）/ 改动点 / 影响模块 / 验收」；能力判断以代码为准；方案过程文档写在本地 `.opencode/plans/`，不入库，只作设计意图。
3. 每完成一个 frontier 项：更新 `state.json` 中对应 todo 状态，并在 `evidence/` 留一条验证记录；同时把功能状态回写 `docs/code-map/08-capabilities.md`。
4. 用户说「收工 / 交接 / 同步状态 / handover」：执行 handover skill，重新生成投影文件。
5. `state.json` 是任务进度的唯一真相源；`boot-packet.md` 与 `project_summary.md` 是只读投影，禁止反写。
6. 大功能（跨模块、涉及技术选型或外部依赖）在方案讨论确定后，必须先落 `.opencode/plans/<feature>-plan.md`（本地，不入库），再进入实现；方案变更先改文档再改代码。
7. 跨机器上下文以 `docs/code-map/` 为准；`.opencode/handover` 只作为本机补充，不作为跨机器真相源；能力状态只认 `docs/code-map/08-capabilities.md`。
8. 功能增删改后：运行 `corepack pnpm map:code` 更新自动区，更新对应模块、`08-capabilities.md` 与 `11-feature-index.md`，再运行 `corepack pnpm check:docs`；新增文件未归属模块时 `check:code-map` 会失败。
9. 模型配置改动后：同步更新 `resources/model-config-skill/SKILL.md`，运行 `corepack pnpm map:skill` 刷新自动枚举与指纹，再运行 `corepack pnpm check:docs`；`check:model-skill` 会拦截未同步的改动。

## 状态与工件路径约定

| 用途 | 路径 |
|---|---|
| 能力真相源 | `docs/code-map/08-capabilities.md` |
| 状态真相源 | `.opencode/handover/state.json` |
| 代码地图 | `docs/code-map/README.md` |
| 能力清单 | `docs/code-map/08-capabilities.md` |
| 接续包 | `.opencode/handover/boot-packet.md` |
| 项目概览 | `.opencode/handover/project_summary.md` |
| 验证证据 | `.opencode/handover/evidence/` |
| 文档索引 | `docs/README.md` |
| 分支规范 | `docs/branch-policy.md` |
| 界面规格 | `docs/ui-spec.md` |
| 技术架构 | `docs/architecture.md` |
| 模型配置 | `models.json`（用户数据目录） |
| 模型配置说明 | `docs/models.md` |
| 剩余待办 | `docs/backlog.md` |
| Agent 完整范围 | `docs/agent-full-scope.md` |
| CineBot 能力清单 | `docs/agent-capabilities.md` |
| 剪辑室 backlog | `docs/clip-studio-backlog.md` |
| 文档影响映射 | `docs/doc-impact.md` |
| 历史归档 | 已清理，不再保留归档目录 |

## 开发命令

```bash
corepack pnpm dev          # 启动 Electron + Vite
corepack pnpm dev:isolated # 独立测试实例：自动分配 CDP 端口和临时 userData
corepack pnpm typecheck    # 主进程 + 渲染进程类型检查
corepack pnpm test         # Vitest 单元测试
corepack pnpm check:encryption # 检查透明加密文件与 Git blob 是否为明文
corepack pnpm check:docs   # 检查文档状态、链接、索引和 Agent 工具清单
corepack pnpm map:code     # 更新代码地图自动区
corepack pnpm check:code-map # 校验代码地图是否最新
corepack pnpm check:ui     # 检查 UI 控件、圆角、浮层和硬编码色值
corepack pnpm build        # 构建
corepack pnpm dist:win     # 打包 Windows 安装包
corepack pnpm dist:mac     # 打包 macOS 安装包（需在 macOS 上运行）
```

> `pnpm` 不在 PATH 时统一用 `corepack pnpm`。

## UI 测试与多会话隔离

- 测试前先检查 `http://127.0.0.1:9222/json/version`。如果已有窗口响应，说明其他会话正在使用，禁止复用、关闭或 attach 这个实例。
- 使用 `corepack pnpm dev:isolated` 启动独立实例：自动分配空闲 CDP 端口（9222 被占时从 9223 起）并创建临时 userData。
- 脚本会打印 `CINELAB_DEBUG_PORT`，`scripts/cdp-*.mjs` 会自动读取该环境变量。
- 独立实例有独立的最近项目、设置和 `models.json`，首次进入欢迎页；测试项目在实例内创建或打开。
- 隔离实例可以在整个会话期间保持运行，测试结束不必关闭；重复执行 `dev:isolated` 会复用已运行实例，`--new` 才会强制新开。
- 不要用 `SetForegroundWindow` 或 `Stop-Process` 操作其他会话的 Electron 窗口。
- 收工时只关闭自己启动的隔离实例，不关闭其他会话的窗口。

## 硬性约定

- 主题颜色只通过 `src/renderer/src/styles/tokens.css` 的 CSS 变量引用，组件内禁止硬编码色值。
- 新增 UI 前先查 `src/renderer/src/components/ui/index.ts` 与 `docs/ui-kit.md`：下拉用 `Select`/`NativeSelect`，菜单/浮层用 `Menu`/`Popover`/`Dialog`，按钮/图标按钮用 `Button`/`IconButton`（含 `shape="circle"`），输入用 `Input`/`Textarea`，输入框加按钮用 `InputGroup`。禁止业务代码自建浮层或原生控件；提交前运行 `corepack pnpm check:ui`。
- UI 高度与样式硬约束：桌面控件统一 28px、移动 Web 32px，使用组件 `size` 属性；禁止业务代码在控件上写高度类（`h-*` / `!h-*` / `h-[..]` / `size-*`），禁止用父级选择器（如 `[&_button...]:h-*`）强制控件高度。颜色只用 `tokens.css` 语义 token 与 `--ctl-*` 控件 token，禁止 `#hex`、`rgb()/hsl()` 与 Tailwind 原生色名（`text-white` / `bg-black/55` 等）；圆角只用 `rounded-md`（8px）/`rounded-card`（12px）/`rounded-panel`（16px）。管理端 `.adm-*`、移动端 `shell.css` 自定义样式同样复用 token。`check:ui` 以 `scripts/ui-baseline.json` 管历史存量，新文件零容忍；不得将新违规写入基线或新增豁免绕过。
- 全局间距规则：浮层距锚点至少 12px，卡片内边距 12–16px，同一行控件间距 8–12px，输入框与内嵌按钮间距 6–8px；按钮、浮层、输入框不得贴边或互相贴合。优先用 flex/grid `gap` 和统一 padding，不用绝对定位硬贴。图标与同行文字必须保留间距（gap 不小于 6px，菜单项 8px），不得贴合。
- 禁止用横向分隔线分组：不得用 `border-b` / `border-t` / `border-y` / `divide-y` / 手写 `h-px bg-divider` 或 CSS `border-top` / `border-bottom`（`check:ui` 的 `horizontal-divider` 规则拦截）。分组一律用间距、圆角分组容器、底色层次、悬停/选中填充表达；菜单分组用 `MenuSeparator`（仅不可见间距），表格用表头浅底色与行悬停/偶数行淡底，时间线轨道用奇偶底色交替。仅网格/刻度/滑杆/波形/选框/加载器等功能线保留（优先内联样式或 SVG，必要时加 `ui-allow: horizontal-divider` 注释说明）。
- 需要看图的节点操作（选区域、选人脸、调图层、调人像参数）优先复用「图层分离」的节点原位覆盖层：节点上方工具栏 + 图片原位 + 节点下方面板 + 视口避让；能这样做就不用 Dialog/Popover 浮窗，只有纯轻量、无需看图的参数选择才用 Popover。
- 节点与画布的数据结构放在 `src/shared/`，前后端共用。
- 所有文件读写、模型请求走主进程，渲染进程禁止直接访问文件系统或外部 API。
- 左侧 `+` 只作为 target 接收连线，右侧 `+` 才发起下游生成。
- 节点卡片不带「尝试」列表，参数全部收进 prompt bar。
- 存储用 JSON / JSONL，不引入 SQLite 或原生模块。
- 弹窗必须与 topbar 平级，禁止渲染在 topbar 内部（会被层叠上下文压住，且顶部 40px 是窗口拖拽区）。
- 每次发版必须同步更新 `README.md` 与 `README.en.md`：当前版本、下载文件名、核心能力，并检查中英文结构与链接一致。
- 每次发版前执行 `corepack pnpm audit:docs` 做机器预检，并让 agent 按 `scripts/audit-docs-prompt.md` 做语义审计：逐条核对文档声明与代码事实，产出偏移清单到 `scripts/tmp/`（不入库），修复后才能发版。
- 新增功能必须评估 Agent 能力：开放则在 `src/main/agent/tools/` 登记并补 `mcp` 元数据与执行 handler；不开放则在 `agent-coverage-exempt.json` 写明理由。提交前运行 `corepack pnpm check:agent-coverage`。
- 用户可见文案必须中英双语：新增或修改时同时补 `src/shared/i18n/locales/{zh-CN,en-US}`。组件内用 `useTranslation`，模块级用 `i18n.getFixedT`，主进程与共享层用 `AppError` + 错误码（禁止裸 `throw new Error('中文')`），新建的默认名称用 `sharedT` / `t` 按当前语言生成。不翻译 Agent prompt、`resources/skills`、用户数据、逻辑匹配常量与提交给模型的 prompt。单 namespace 超过 500 条时按领域拆分并在 `resources.ts` 注册。提交前运行 `corepack pnpm check:i18n`（已并入 `check:docs`）。

## 已知环境注意事项

- pnpm 12 的构建白名单写在 `pnpm-workspace.yaml` 的 `allowBuilds`。
- Electron 二进制缺失时，用 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 执行 `node node_modules/electron/install.js`。
- TypeScript 7 的 `tsconfig` 不支持 `baseUrl`，`paths` 必须写 `./` 相对路径。
- `pnpm typecheck` 自动探测：本地 TypeScript 7 可用时直接使用，检测到加密导致的 `Invalid character` 时自动回退 `typescript@5.9.3`。
- 企业加密软件会对部分 `.ts` 透明加密：Node、Git、Vite 读明文，TS7 原生 `tsgo` 读密文并报 `Invalid character`。`pnpm check:encryption` 会列出受影响文件并检查 Git blob；推送前确认 Git 为明文。
