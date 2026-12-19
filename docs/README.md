# CineLab 文档索引

日期：2026-12-03
状态：现行
适用版本：v0.7.2
最后核对：2026-12-14

> 远程仓库只保留稳定契约、参考文档和一份精简的归档。过程记录、截图和批次 evidence 放本地 `.opencode/`，不入库。

## 1. 现行系统文档

这些文档描述当前实现，功能合并后必须同步更新。

| 文档 | 内容 | 最后更新 |
|---|---|---|
| [README](../README.md) | 产品介绍、功能、技术栈、快速开始 | 2026-11-16 |
| [architecture.md](architecture.md) | 主进程架构、项目文件格式、Provider、IPC、存储 | 2026-11-14 |
| [ui-spec.md](ui-spec.md) | 布局、节点、Prompt Bar、工具栏、主题、CineBot/剪辑/导演台/拉片、项目中心与团队项目 | 2026-12-10 |
| [ui-kit.md](ui-kit.md) | UI 规范：控件选型、高度基准、token/圆角、浮层与列表、资产库、移动端/管理端与强制校验 | 2026-12-19 |
| [models.md](models.md) | `models.json` 格式与 Provider 配置 | 2026-11-15 |
| [backlog.md](backlog.md) | 剩余待办（当前能力见 code-map/08-capabilities.md） | 2026-11-30 |
| [branch-policy.md](branch-policy.md) | 分支类型、main 保护、PR 与清理流程 | 2026-11-13 |
| [agent-capabilities.md](agent-capabilities.md) | CineBot 当前工具、参数、确认和撤销 | 2026-11-18 |
| [mcp.md](mcp.md) | MCP server：设置页配置、HTTP/stdio、133 个工具、只读模式与排查 | 2026-12-05 |
| [team-server.md](team-server.md) | 自部署团队服务器：Docker/WSL2/NAS 部署、账号、管理端 SPA、API、项目 ACL、客户端画布读写、统一项目中心与实时权限 | 2026-12-11 |
| [server-deployment-sop.md](server-deployment-sop.md) | 团队服务器部署 SOP：Linux/Windows/macOS/NAS/裸机、HTTPS、备份升级、验收与故障排查，可交给外部 Agent 执行 | 2026-12-10 |

## 2. 参考文档

> 方案文档（`*-plan.md`）只存本地 `.opencode/plans/`，不入库；下表只列入库的参考文档。

不要求与代码逐行同步，只在设计或排查时查阅。

| 文档 | 内容 |
|---|---|
| [agent-runtime-v3-spike.md](agent-runtime-v3-spike.md) | M0 spike 报告：动态 import、最小闭环、包体与安装包结论 |
| [agent-full-scope.md](agent-full-scope.md) | Agent 完整范围总表 |
| [clip-studio-backlog.md](clip-studio-backlog.md) | 剪辑室后续项 |
| [doc-impact.md](doc-impact.md) | 代码路径 → 文档影响映射 |
| [local-adapters.md](local-adapters.md) | 本地可信适配器：目录、manifest、接口、构建与热重载 |
| [pose-library/README.md](pose-library/README.md) | 动作姿势库来源、CC0、视角映射与重新生成 |

## 3. 代码地图

入库的代码上下文，跨机器同步；出方案前先读。能力判断以代码为准。

| 文档 | 内容 |
|---|---|
| [code-map/README.md](code-map/README.md) | 模块索引、需求→模块、阅读顺序 |
| [code-map/00-overview.md](code-map/00-overview.md) | 技术栈、进程模型、目录职责、项目结构 |
| [code-map/01-canvas.md](code-map/01-canvas.md) | 画布、节点、连线、项目画布 |
| [code-map/02-generation.md](code-map/02-generation.md) | 供应商、模型、生成任务、参数、参考输入 |
| [code-map/03-clip-studio.md](code-map/03-clip-studio.md) | 时间线、剪辑、字幕、音频 |
| [code-map/04-director-stage.md](code-map/04-director-stage.md) | 导演台、StageDoc、语义镜头、白模导出 |
| [code-map/05-film-study.md](code-map/05-film-study.md) | 拉片、自动分镜、分镜表 |
| [code-map/06-agent.md](code-map/06-agent.md) | CineBot、工具、提案、会话、技能 |
| [code-map/07-storage-ipc.md](code-map/07-storage-ipc.md) | 项目存储、IPC、preload、设置、安全 |
| [code-map/08-capabilities.md](code-map/08-capabilities.md) | 已实现 / 部分实现 / 仅文档 |
| [code-map/09-dev-workflow.md](code-map/09-dev-workflow.md) | 方案、实施、更新地图、校验 |
| [code-map/10-ui.md](code-map/10-ui.md) | 通用 UI 组件、设置/素材库面板、主题与样式 |
| [code-map/11-feature-index.md](code-map/11-feature-index.md) | 按关键词查已有实现，防重复造轮子 |
| [code-map/12-i18n.md](code-map/12-i18n.md) | 界面语言、翻译资源、错误码 |
| [code-map/_generated.md](code-map/_generated.md) | 自动生成的模块规模、IPC、Agent 工具、测试清单 |

## 4. 工程与协作

| 文档 | 内容 |
|---|---|
| [doc-impact.md](doc-impact.md) | 代码路径 → 文档影响映射 |
| [../SECURITY.md](../SECURITY.md) | 漏洞报告与支持范围 |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | 开发、测试、PR 与发布约定 |

## 5. 维护约定

1. 现行文档头部必须写清：日期、状态（现行）、适用版本、最后核对。
2. `code-map/08-capabilities.md` 是唯一能力真相源，必须跟代码同步；其它文档按需同步。
3. 方案文档写在本地 `.opencode/plans/`，不入库；完成后把实施结论回写 `08-capabilities.md`。
4. 过程记录、截图、批次 evidence 放 `.opencode/`，不入库。
5. 新增文档先判断归属：现行系统文档、参考文档，二选一；方案过程文档写本地 `.opencode/plans/`，不入库。
6. 修改文档后执行 `corepack pnpm check:docs`。
