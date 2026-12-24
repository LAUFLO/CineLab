# 07 存储、IPC 与安全

日期：2026-11-30
状态：现行
适用版本：v0.8.4
最后核对：2026-12-24
> 2026-12-23：移动 Web `api-shim` 补齐非约定命名通道别名（media 人声/深度/视觉任务 6 项、timeline 取消导出/转写、stage 取消导出、storage 上传统计、library 迁移取消、team 实时/封面/远端媒体 7 项），补 `generate.onEvent`→`generation:event` 与 `catalog` 命名空间；修正去动词前缀回退的首字母 kebab；`check-mobile-rpc` 增加 `api-shim` 解析一致性门禁（逐项模拟 preload invoke/send/event 解析并比对真实通道）。
> 2026-12-21：新增 `timeline-render` 专用 preload 与二进制帧通道；`server/http.ts` 兼容 Windows 透明加密文件 stat 与 `.tmp` rename EXDEV 回退；导出拼接清单改用 `.ffconcat` 规避透明加密阻断 ffmpeg。
> 2026-12-19：移动端配对会话有效期改为按设备独立设置：新增 `mobile:set-device-session-ttl` 通道与 `setDeviceSessionTtl`，`mobile:create-pairing-code` 支持可选 TTL 参数；`team:download-library-asset`、`team:download-team-workflow-package`、`team:save-team-workflow` 恢复 RPC 直通，团队导出/下载通道在远端事件下写临时文件并返回一次性 `/api/download/<token>` 地址；移动服务新增 `/api/upload/asset`、`/api/upload/library`、`/api/scene/model-thumb` 二进制上传端点。
跨端画布同步：`project:save-canvas` 成功后向窗口发送 `project:canvas-changed`（含 path/canvasId/hash/at/sourceDeviceId），事件转发覆盖所有已配对会话；渲染端 `applyRemoteCanvas` 在非脏、非保存中且非本端刚保存时重载，抑制窗口内不自动保存，避免回环。
远端发起的 Agent 回合使用固定窗口 id（-1001）：事件与工具调用只回到远端会话，工具在该会话的渲染端执行，确认/拒绝同样走 RPC；桌面窗口不参与远端回合。项目/画布切换改由渲染端自身 RPC（`project:open` / `project:switch-canvas`）完成，旧的 mobile 专用 `/api/projects`、`/api/canvases` 路由与 bridge 方法已删除。

## 这个模块负责什么

项目文件格式、主进程 IPC、preload 暴露、设置、素材库、导出、安全策略、更新、组件运行时。契约扩展：TimelineTranscribeSegment 新增可选 `words`；节点 `studySummary` 新增 `completeness` 字段（canvas-schema 与 project-schema 同步）。

## 不负责什么

- 不做画布/导演台业务逻辑（见 01/04）。
- 不做模型供应商适配（见 02）。

## 项目与目录

- 项目文件夹后缀 `.cinelab`；`project/manager.ts` 负责创建、打开、保存、最近项目、封面、模板。
- 原子写入：临时文件 + rename；画布保存用 hash 去重。
- 最近项目：`userData/recent-projects.json`。
- 默认项目目录：偏好设置里的 `project.defaultDir`，否则 `Documents/CineLab`。

项目根常见结构：

```
<project>.cinelab/
  canvases/<id>.json          画布
  timelines/<id>.json         时间线
  stages/<id>.json            导演台
  study/<id>.json             拉片
  assets/                     项目素材（含 study/<id>/frames）
  exports/                    导出物
  .cinelab/
    agent/sessions/*.jsonl    Agent 会话
    agent/proposals/          Agent 提案
    annotations/annotations.json  本地画布批注
    skills/                   项目技能
    pipeline/plans/*.json     流水线计划
```

## IPC 与 preload

`shared/ipc-contract.ts` 定义 `CineApi`；`preload/index.ts` 用 `contextBridge` 暴露，渲染进程不直接访问 Node/Electron。

IPC 模块（`main/ipc/`）：`app`、`project`、`workflow`、`settings`、`storage`、`generate`、`library`、`media`、`timeline`、`film-study`、`stage`、`agent`、`skills`、`components`、`export`、`scene`、`update`、`clipboard`、`local-adapters`、`mcp`（完整列表见 `_generated.md`）。

`project` 提供 `importAssets`：本地上传由主进程写入当前项目 `assets`（`scope: project`），不自动写入全局资产库；资产库保存仍走 `library.saveAssets`。

`project:read-annotations` / `project:write-annotations` 读写本地项目 `.cinelab/annotations/annotations.json`，校验 schema 后原子写入；团队批注不落本地文件，走评论 API。

`clipboard` 提供 `read`（把剪贴板素材读入项目）与 `write`（复制错误详情等文本）。生成失败的上游原始响应保存在 `cineNodeSchema` 的 `errorDetail`（上限 2000 字符），旧项目缺省为 `undefined`。

完整接口与方法见 [_generated.md](_generated.md) 的「IPC 接口」。

## 设置

`main/settings/`：

- `store.ts`：Provider/模型配置读写；
- `models-config.ts`：`models.json` 结构；
- `models-watch.ts`：文件监听；
- `apply.ts`：应用配置；
- `preferences.ts`：用户偏好；
- `capability-report.ts`：模型能力报告；
- `model-skill.ts`：模型技能。

## 素材库

`main/library/`：`config.ts`（根目录）、`store.ts`（索引/读写）、`styles.ts`、`poses.ts`、`tags.ts`/`tag-utils.ts`、`templates.ts`、`thumbs.ts`、`concurrency.ts`。

## 导出

`main/export/`：`project-export.ts`（整项目导出）、`zip.ts`（ZIP 封装）。时间线/导演台/拉片各自的导出在各模块内。

## 安全

- `security/external-url.ts`：白名单外部链接；
- `security/navigation.ts`：限制窗口导航；
- `window.ts`：窗口创建、关闭控制、错误日志；
- `main/tray/`：系统托盘（复用品牌 logo）、隐藏主窗口到后台、Electron 原生右键菜单；退出复用 `app.quit()` 与现有 `before-quit` 清理链；
- 渲染进程禁用 Node，所有文件/网络走主进程。

## 更新与组件

- `main/update/service.ts` + `sources.ts`：应用内更新与 CNB/GitHub 双源自动切换；
- `main/components/`：组件清单、下载、安装、ZIP 解压、服务（本地 AI 运行时、视觉、转录、人声分离模型等组件）；清单与资产均为 CNB / GitHub 双源：`manifest.ts` 并行拉取两个清单地址（先通过校验者胜出），`mirrorUrls` 把自家 GitHub Release 地址映射出 CNB 镜像并按命中源排序，`downloader.ts` 按序回退，sha256 不匹配时删除半成品换源重试；
- 更新内容：`scripts/release-notes.mjs` 从 `CHANGELOG.md` 提取当前版本段落，生成 `.tmp/release-notes.md`；electron-builder 的 `releaseInfo.releaseNotesFile` 写入 `latest.yml` / `latest-mac.yml`；设置页「关于与更新」渲染 `UpdateStatus.releaseNotes`，GitHub Release 正文复用同一份内容；`scripts/cnb-upload.mjs` 把同一批资产镜像到 `cnb.cool/LAUFLO/CineLab` 并标记 `make_latest`。
- 组件资产镜像：`scripts/cnb-mirror-components.mjs` 按 tag 从 GitHub Release 同步到 CNB（按体积跳过未变化附件，不标记 `make_latest`），由 `.github/workflows/mirror-components.yml`（tag push / 手动）触发，`depth-runtime.yml` 与 `build-macos.yml` 发布后也会调用；上传协议集中在 `scripts/cnb-assets.mjs`。

## 团队服务器（M2）

- 入口：`src/server/index.ts`，esbuild 打包为 `out/server/index.cjs`，由 `Dockerfile.server` 构建镜像。
- 端口：默认 `8788`；数据目录 `CINELAB_DATA_DIR`，项目放 `data/projects/*.cinelab`。
- 账号：`src/server/auth.ts`，`crypto.scrypt` 哈希，opaque token 会话；管理员由首次启动创建。
- 权限：`src/server/acl.ts` 读写项目内 `team.json`（owner/visibility/members，成员角色含 manager，`editPolicy` 兼容保留）；`canManageTeam` 覆盖 Owner/Manager，Manager 可管理 editor/viewer 与可见性、但不能任命 manager 或转移；`POST /api/projects/:id/transfer` 转移所有权并释放租约；扫描时缺省补 Owner=管理员、团队可见只读。
- 项目：`src/server/projects.ts` 扫描 `.cinelab`，返回 `ProjectMeta` + `CanvasData` + 画布 hash；支持画布写入、乐观并发、新建与软删除；资产按 Range 读取。
- HTTP：`src/server/http.ts` 提供 `/healthz`、登录/注册、项目列表/画布写入/新建/删除/ACL、资产、管理概览、项目/成员/存储/品牌/安全等独立管理 API 与邀请码。
- 管理端：`src/admin/` React SPA（登录、侧边栏、7 个 hash 路由 Tab、深浅主题、中英、搜索/分页、dirty 守卫、应用内 Dialog/Toast）；服务端托管 `/admin` 与 `/admin/assets/*`，构建为 `out/admin`，缺失时回退 `src/server/admin-page.ts`。`vite.admin.config.ts` + `scripts/build-admin.mjs` 构建，`scripts/build-server.mjs` 自动构建并打包；Docker 复制 `/app/out/admin` 并设置 `CINELAB_ADMIN_DIR`。
- 客户端：`src/main/team/`（配置与 token）、`src/main/ipc/team.ts`、`src/renderer/src/stores/team.ts`、`SettingsPanel` 的“团队服务器”、项目中心“团队项目”。
- 角色：Owner/Manager/Editor 可编辑并保存；Viewer 只读，`useProjectStore.readOnly` 禁止保存并隐藏编辑入口。Owner/Manager 可管理成员，Owner/admin 可任命 Manager、转移所有权、删除项目。

## 数据流

```
Renderer
  → preload（CineApi）
  → main/ipc/*
  → 业务模块（project/settings/library/...）
  → 项目文件 / userData / exports
```

## 当前状态

移动端改为**完整渲染端复用**：`src/mobile-web` 加载桌面渲染端，`window.api` 垫片经隧道走 `/rpc` 直通主进程通道注册表（全量放行，用户已确认）；事件经 `webContents.send` 包装全量转发；媒体走 `/api/media/{scope}/{path}`，上传走 `/api/upload/{project,temp}`；旧轻量 UI 已删除。覆盖门禁 `check:mobile-rpc`（同时校验 `api-shim` 对 preload 全量方法的通道解析一致性）。团队服务器本体保持独立部署不变。
| 能力 | 状态 | 证据 |
|---|---|---|
| 项目打开/保存/最近/封面/模板 | 已实现 | `project/manager.ts`、`manager.test.ts` |
| IPC/preload | 已实现 | `ipc-contract.ts`、`main/ipc/` |
| 设置/模型配置 | 已实现 | `settings/`、`models-config.test.ts` |
| 素材库 | 已实现 | `library/`、`store.test.ts` |
| 导出/ZIP | 已实现 | `export/`、`project-export.test.ts` |
| 安全策略 | 已实现 | `security/`、`external-url.test.ts`、`navigation.test.ts` |
| 更新/组件 | 已实现 | `update/`、`components/`、`sources.test.ts` |
| 版本更新内容 | 已实现 | `scripts/changelog.mjs`、`scripts/release-notes.mjs`、`electron-builder*.yml`、`SettingsPanel.tsx` |
| 画布保存乐观并发：`baseHash` 校验、磁盘 hash 缓存、冲突错误码、节点/连线三方合并、另存副本 | 已实现 | `main/project/manager.ts`、`shared/canvas-merge.ts`、`shared/project-schema.ts`、`save-canvas.test.ts`、`canvas-merge.test.ts` |
| 多实例开关与冲突提示：`allowMultipleInstances`、冲突横幅、自动合并、重叠提示、载入最新/保留本地/另存副本 | 已实现 | `shared/preferences.ts`、`main/index.ts`、`renderer/src/components/ProjectConflictBanner.tsx` |
| 团队服务器 M7：备份调度/手动备份/恢复、备份加密、S3 兼容对象存储异地备份/恢复、资产库配额与配额预警、多管理员审计告警、HTTPS/安全头/登录限流、管理页项目/成员/存储/备份管理、团队品牌水印与片头、结构化 JSON 日志与 requestId、CINELAB_FEATURES 灰度开关、镜像 tag 升级/回滚 | 已实现 | `src/server/backup.ts`、`src/server/offsite.ts`、`src/server/alerts.ts`、`src/server/features.ts`、`src/server/log.ts`、`src/server/settings.ts`、`src/server/storage.ts`、`src/server/admin-page.ts`、`src/server/timeline-render.ts`、`src/server/http.ts`、`src/server/index.ts`、`scripts/server-upgrade.mjs`、`docs/team-server.md` |
| 团队服务器 M6：WebSocket 房间、presence 广播、客户端画布 ops 生成/字段级应用、离线队列持久化与断线按序补发、光标/视口同步、并发修改静默合并（无冲突横幅）、1000 节点延迟基准（全部 <200ms）、ACL/编辑租约校验、断线重连与在线人数 | 已实现 | `src/server/ws.ts`、`src/server/__tests__/ws.test.ts`、`src/main/team/realtime.ts`、`src/renderer/src/stores/team.ts`、`src/renderer/src/stores/team/canvas-ops.ts`、`src/renderer/src/stores/team/offline-queue.ts`、`src/renderer/src/stores/team/offline-queue-storage.ts`、`src/renderer/src/canvas/RemotePresenceOverlay.tsx`、`docs/team-server.md` |
| 07 | 团队服务器 M5：审计日志（登录/写/删/权限）、团队工作流/风格/提示词模板共享、项目模板包分享/实例化、模型参数预设共享（剔除 API Key）、管理员与个人审计 API、客户端审计入口 | 已实现 | `src/server/audit.ts`、`src/server/http.ts`、`src/server/projects.ts`、`src/main/team/config-share.ts`、`src/shared/model-presets.ts`、`ProjectCollabDialog.tsx`、`TeamAuditDialog.tsx`、`docs/team-server.md` |
| 团队服务器 M4：评论（成员 @ 浮窗 + `mentions` 通知、节点/时间码定位）、按用户通知与已读（入口角标+批注 @我筛选）、WebSocket 实时通知推送 | 已实现 | `src/server/collab.ts`、`src/server/notification-hub.ts`、`src/server/http.ts`、`src/server/ws.ts`、`src/main/team/client.ts`、`ProjectCollabDialog.tsx`、`collab-locate.ts`、`docs/team-server.md` |
| 团队服务器 M8：远程项目 zip 导出、服务端 ffmpeg 抽帧/转码、媒体任务队列（进度/取消/结果下载）、时间线渲染、Whisper 转写 SRT、RVM 图片/视频抠像、客户端媒体入口 | 已实现 | `src/server/http.ts`、`src/server/media.ts`、`src/server/media-tasks.ts`、`src/server/timeline-render.ts`、`src/server/transcribe.ts`、`src/server/matting.ts`、`src/main/export/zip.ts`、`src/main/ipc/team.ts`、`TeamMediaDialog.tsx`、`docs/team-server.md` |
| 团队服务器 M3：团队资产库 content-addressed 存储、官方分区仅管理员可改、配置分类、上传/列表/下载/软删除/恢复 API、资产库本地/团队来源切换、团队资产网格、加到画布本地缓存、teamAssetId 引用计数与删除保护、项目资产随包导入 | 已实现 | `src/server/library.ts`、`src/server/projects.ts`、`src/main/team/client.ts`、`TeamAssetGrid.tsx`、`canvas-schema.ts`、`docs/team-server.md` |
| 团队服务器 M2：账号/邀请码、项目列表、画布读写与乐观并发、项目 ACL、成员管理 UI、编辑租约、`concurrentEdit` 免独占租约与远程 409 三方合并、项目导入、时间线/导演台/拉片 JSON 远程读写、新建/软删除、资产 Range、浏览器管理页、版本兼容/旧客户端只读、每项目写队列、多开生成锁 | 已实现 | `src/server/`、`src/main/team/`、`src/main/ipc/{team,timeline,stage,film-study}.ts`、`src/shared/team-version.ts`、`src/renderer/src/stores/generation.ts`、`stores/team.ts`、`stores/project.ts`、`TeamSettingsSection.tsx`、`ProjectTeamDialog.tsx`、`docs/team-server.md` |
| 组件模型迁移 | 已实现 | `LEGACY_MODEL_FILES` 识别旧 `ggml-base.bin`、manifest v2 更新提示、安装后清理旧权重；测试覆盖旧版识别与清理 | `src/main/components/service.ts`、`installer.ts`、`__tests__/service.test.ts` |

## 已知限制

- IPC 合同变更会影响 preload 与渲染进程，改前先搜索所有调用点。
- 存储用 JSON/JSONL，不引入 SQLite 或原生模块。
- 项目目录里的 `.cinelab/agent`、`skills` 是运行时数据，迁移/备份要整目录保留。
- 组件运行时（深度/视觉/转录）未安装时相关功能不可用。
- 更新内容来自 `CHANGELOG.md`；当前版本段落缺失或为空时，发版脚本会失败。更新后首次启动提示尚未实现。
- 画布冲突已支持节点/连线三方自动合并与「另存副本」；重叠节点会保留本地并提示，需用户确认。
- 多开开关需重启应用生效；未连接服务器时，多实例仍靠 hash 冲突检测，不做实时同步。
- 团队服务器 M2–M8 主流程已落地；异地备份依赖 S3 兼容对象存储与对应环境变量。

## 常见改动入口

| 想改什么 | 先看 |
|---|---|
| IPC 合同 | `src/shared/ipc-contract.ts`、`src/main/ipc/` |
| preload | `src/preload/index.ts` |
| 项目文件 | `src/shared/project-schema.ts`、`src/main/project/manager.ts` |
| 设置/偏好 | `src/shared/preferences.ts`、`src/main/settings/` |
| 素材库 | `src/shared/library-schema.ts`、`src/main/library/` |
| 导出 | `src/main/export/` |
| 安全 | `src/main/security/`、`src/main/window.ts` |
| 更新/组件 | `src/main/update/`、`src/main/components/` |
| 更新内容 | `scripts/changelog.mjs`、`scripts/release-notes.mjs`、`electron-builder*.yml`、`SettingsPanel.tsx` |
| 团队服务器 | `src/server/`、`src/main/team/`、`src/main/ipc/team.ts`、`src/renderer/src/stores/team.ts`、`docs/team-server.md` |

## 文件与导出（自动生成）

<!-- AUTO:files:start -->
| 文件 | 行数 |
|---|---|
| `src/admin/App.tsx` | 375 |
| `src/admin/api.ts` | 372 |
| `src/admin/components/Brand.tsx` | 22 |
| `src/admin/components/Dialog.tsx` | 121 |
| `src/admin/components/Toast.tsx` | 70 |
| `src/admin/components/ui.tsx` | 394 |
| `src/admin/dirty.tsx` | 23 |
| `src/admin/env.d.ts` | 2 |
| `src/admin/i18n.tsx` | 653 |
| `src/admin/main.tsx` | 20 |
| `src/admin/model.ts` | 142 |
| `src/admin/pages/BackupsPage.tsx` | 312 |
| `src/admin/pages/BrandingPage.tsx` | 280 |
| `src/admin/pages/LoginPage.tsx` | 117 |
| `src/admin/pages/MembersPage.tsx` | 452 |
| `src/admin/pages/OverviewPage.tsx` | 210 |
| `src/admin/pages/ProjectsPage.tsx` | 843 |
| `src/admin/pages/SettingsPage.tsx` | 142 |
| `src/admin/pages/StoragePage.tsx` | 343 |
| `src/admin/useAdminResource.ts` | 55 |
| `src/main/components/downloader.ts` | 127 |
| `src/main/components/installer.ts` | 112 |
| `src/main/components/manifest.ts` | 335 |
| `src/main/components/service.ts` | 328 |
| `src/main/components/zip-extract.ts` | 163 |
| `src/main/export/project-export.ts` | 182 |
| `src/main/export/zip.ts` | 159 |
| `src/main/index.ts` | 277 |
| `src/main/ipc/agent.ts` | 488 |
| `src/main/ipc/clipboard.ts` | 43 |
| `src/main/ipc/components.ts` | 87 |
| `src/main/ipc/dialog.ts` | 7 |
| `src/main/ipc/export.ts` | 346 |
| `src/main/ipc/film-study.ts` | 264 |
| `src/main/ipc/generate.ts` | 195 |
| `src/main/ipc/handle.ts` | 59 |
| `src/main/ipc/index.ts` | 188 |
| `src/main/ipc/library.ts` | 381 |
| `src/main/ipc/local-adapters.ts` | 38 |
| `src/main/ipc/mcp.ts` | 42 |
| `src/main/ipc/media.ts` | 307 |
| `src/main/ipc/mobile.ts` | 105 |
| `src/main/ipc/palette.ts` | 73 |
| `src/main/ipc/pipeline.ts` | 28 |
| `src/main/ipc/project.ts` | 313 |
| `src/main/ipc/scene.ts` | 173 |
| `src/main/ipc/settings.ts` | 161 |
| `src/main/ipc/skills.ts` | 261 |
| `src/main/ipc/stage.ts` | 196 |
| `src/main/ipc/storage.ts` | 31 |
| `src/main/ipc/team.ts` | 1850 |
| `src/main/ipc/timeline.ts` | 216 |
| `src/main/ipc/update.ts` | 23 |
| `src/main/ipc/workflow.ts` | 177 |
| `src/main/library/concurrency.ts` | 26 |
| `src/main/library/config.ts` | 122 |
| `src/main/library/migrate-root.ts` | 271 |
| `src/main/library/palettes.ts` | 341 |
| `src/main/library/poses.ts` | 447 |
| `src/main/library/store.ts` | 568 |
| `src/main/library/styles.ts` | 332 |
| `src/main/library/tag-utils.ts` | 4 |
| `src/main/library/tags.ts` | 96 |
| `src/main/library/templates.ts` | 200 |
| `src/main/library/thumbs.ts` | 71 |
| `src/main/library/workflows.ts` | 318 |
| `src/main/logger.ts` | 34 |
| `src/main/menu.ts` | 63 |
| `src/main/migrations/model-params.ts` | 167 |
| `src/main/mobile/bridge.ts` | 51 |
| `src/main/mobile/downloads.ts` | 61 |
| `src/main/mobile/event-tap.ts` | 60 |
| `src/main/mobile/media-scope.ts` | 55 |
| `src/main/mobile/pairing.ts` | 380 |
| `src/main/mobile/rpc-policy.ts` | 56 |
| `src/main/mobile/rpc-registry.ts` | 36 |
| `src/main/mobile/rpc.ts` | 135 |
| `src/main/mobile/runtime.ts` | 249 |
| `src/main/mobile/server.ts` | 704 |
| `src/main/mobile/tunnel.ts` | 204 |
| `src/main/mobile/uploads.ts` | 139 |
| `src/main/pipeline/__tests__/storage.test.ts` | 58 |
| `src/main/pipeline/storage.ts` | 45 |
| `src/main/project/manager.ts` | 849 |
| `src/main/protocol.ts` | 172 |
| `src/main/security/external-url.ts` | 14 |
| `src/main/security/navigation.ts` | 32 |
| `src/main/settings/apply.ts` | 67 |
| `src/main/settings/capability-report.ts` | 31 |
| `src/main/settings/model-migration.ts` | 185 |
| `src/main/settings/model-skill.ts` | 20 |
| `src/main/settings/models-config.ts` | 265 |
| `src/main/settings/models-watch.ts` | 94 |
| `src/main/settings/preferences.ts` | 91 |
| `src/main/settings/store.ts` | 664 |
| `src/main/team/active.ts` | 25 |
| `src/main/team/asset-landing.ts` | 60 |
| `src/main/team/asset-sync.ts` | 357 |
| `src/main/team/client.ts` | 1505 |
| `src/main/team/config-share.ts` | 340 |
| `src/main/team/deployment-sop.ts` | 33 |
| `src/main/team/doc-projection.ts` | 133 |
| `src/main/team/realtime.ts` | 183 |
| `src/main/team/store.ts` | 159 |
| `src/main/team/workflow-transfer.ts` | 348 |
| `src/main/team/workspace.ts` | 129 |
| `src/main/tray/index.ts` | 132 |
| `src/main/tray/second-instance-action.ts` | 16 |
| `src/main/types/ffprobe-static.d.ts` | 11 |
| `src/main/update/service.ts` | 275 |
| `src/main/update/sources.ts` | 207 |
| `src/main/window.ts` | 163 |
| `src/main/workflows/build.ts` | 363 |
| `src/main/workflows/instantiate.ts` | 200 |
| `src/main/workflows/thumbnail.ts` | 137 |
| `src/mobile-web/api-shim.ts` | 894 |
| `src/mobile-web/bootstrap.ts` | 19 |
| `src/mobile-web/chrome.ts` | 21 |
| `src/mobile-web/env.d.ts` | 6 |
| `src/mobile-web/gestures.ts` | 545 |
| `src/mobile-web/viewport.ts` | 37 |
| `src/preload/index.d.ts` | 10 |
| `src/preload/index.ts` | 1167 |
| `src/preload/stage-render.ts` | 15 |
| `src/preload/timeline-render.ts` | 15 |
| `src/renderer/src/stores/__tests__/canvas-apply-latency.test.ts` | 173 |
| `src/renderer/src/stores/__tests__/canvas-ops.test.ts` | 98 |
| `src/renderer/src/stores/__tests__/offline-queue-storage.test.ts` | 68 |
| `src/renderer/src/stores/__tests__/offline-queue.test.ts` | 46 |
| `src/renderer/src/stores/components.ts` | 31 |
| `src/renderer/src/stores/depth-tasks.ts` | 76 |
| `src/renderer/src/stores/library.ts` | 583 |
| `src/renderer/src/stores/preferences.ts` | 322 |
| `src/renderer/src/stores/project.ts` | 1004 |
| `src/renderer/src/stores/settings.ts` | 73 |
| `src/renderer/src/stores/team.ts` | 1897 |
| `src/renderer/src/stores/team/access.ts` | 45 |
| `src/renderer/src/stores/team/canvas-ops.ts` | 158 |
| `src/renderer/src/stores/team/offline-queue-storage.ts` | 69 |
| `src/renderer/src/stores/team/offline-queue.ts` | 38 |
| `src/renderer/src/stores/update.ts` | 41 |
| `src/server/access-requests.ts` | 111 |
| `src/server/acl.ts` | 119 |
| `src/server/admin-page.ts` | 32 |
| `src/server/alerts.ts` | 177 |
| `src/server/audit.ts` | 84 |
| `src/server/auth.ts` | 294 |
| `src/server/backup.ts` | 367 |
| `src/server/collab.ts` | 299 |
| `src/server/config.ts` | 85 |
| `src/server/features.ts` | 39 |
| `src/server/http.ts` | 3995 |
| `src/server/index.ts` | 105 |
| `src/server/lease.ts` | 113 |
| `src/server/library.ts` | 1094 |
| `src/server/log.ts` | 28 |
| `src/server/matting.ts` | 195 |
| `src/server/media-tasks.ts` | 304 |
| `src/server/media.ts` | 205 |
| `src/server/notification-hub.ts` | 25 |
| `src/server/offsite.ts` | 183 |
| `src/server/projects.ts` | 1472 |
| `src/server/settings.ts` | 195 |
| `src/server/storage.ts` | 26 |
| `src/server/timeline-render.ts` | 348 |
| `src/server/transcribe.ts` | 243 |
| `src/server/ws.ts` | 304 |
| `src/shared/admin-schema.ts` | 165 |
| `src/shared/asset-schema.ts` | 20 |
| `src/shared/ipc-contract.ts` | 1332 |
| `src/shared/library-migration.ts` | 17 |
| `src/shared/library-schema.ts` | 106 |
| `src/shared/mobile-schema.ts` | 43 |
| `src/shared/models-file.ts` | 91 |
| `src/shared/preferences.ts` | 422 |
| `src/shared/project-schema.ts` | 601 |
| `src/shared/project-templates.ts` | 33 |
| `src/shared/team-schema.ts` | 490 |
| `src/shared/team-version.ts` | 48 |
| `src/shared/template-vars.ts` | 66 |
| `src/shared/update.ts` | 44 |
| `src/shared/workflow-schema.ts` | 88 |
<!-- AUTO:files:end -->

<!-- AUTO:exports:start -->
| 文件 | 导出 |
|---|---|
| `src/admin/App.tsx` | `App` |
| `src/admin/api.ts` | `AdminApiError`、`setUnauthorizedHandler`、`getToken`、`setToken`、`clearToken`、`AdminHealth`、`getHealth`、`AdminSessionUser`、`login`、`me`、`logout`、`getOverview`、`getProjects`、`getProjectDetail`、`deleteProject`、`renameProject`、`updateProjectTeam`、`forceReleaseLease`、`downloadProjectExport`、`getTrash`、`restoreTrash`、`purgeTrash`、`getUsers`、`setUserStatus` …（共 40 个） |
| `src/admin/components/Brand.tsx` | `AdminWordmark` |
| `src/admin/components/Dialog.tsx` | `Dialog`、`ConfirmDialog` |
| `src/admin/components/Toast.tsx` | `ToastProvider`、`useToast` |
| `src/admin/components/ui.tsx` | `ButtonVariant`、`ButtonSize`、`ButtonProps`、`Button`、`NavButton`、`FileInput`、`InputProps`、`Input`、`SelectProps`、`Select`、`Field`、`Switch`、`Card`、`PageHeader`、`SearchInput`、`Badge`、`Progress`、`LoadingState`、`EmptyState`、`ErrorState`、`Pagination`、`StatCard` |
| `src/admin/dirty.tsx` | `DirtyProvider`、`useDirtyGuard` |
| `src/admin/i18n.tsx` | `AdminLocale`、`I18nProvider`、`useI18n` |
| `src/admin/model.ts` | `ADMIN_ROUTES`、`AdminRoute`、`parseAdminRoute`、`routeHash`、`formatBytes`、`formatDate`、`pageCount`、`clampPage`、`paginate`、`filterProjects`、`filterUsers`、`filterBackups`、`filterOffsite`、`GB`、`toQuotaGb`、`fromQuotaGb`、`isDirty` |
| `src/admin/pages/BackupsPage.tsx` | `BackupsPage` |
| `src/admin/pages/BrandingPage.tsx` | `BrandingPage` |
| `src/admin/pages/LoginPage.tsx` | `LoginPage` |
| `src/admin/pages/MembersPage.tsx` | `MembersPage` |
| `src/admin/pages/OverviewPage.tsx` | `OverviewPage` |
| `src/admin/pages/ProjectsPage.tsx` | `ProjectsPage` |
| `src/admin/pages/SettingsPage.tsx` | `SettingsPage` |
| `src/admin/pages/StoragePage.tsx` | `StoragePage` |
| `src/admin/useAdminResource.ts` | `AdminResource`、`useAdminResource` |
| `src/main/components/downloader.ts` | `DownloadOptions`、`downloadFile` |
| `src/main/components/installer.ts` | `MODEL_FILES`、`LEGACY_MODEL_FILES`、`installComponentFiles` |
| `src/main/components/manifest.ts` | `ManifestSource`、`ManifestTarget`、`ComponentDefinition`、`GITHUB_RELEASE_BASE`、`CNB_RELEASE_BASE`、`COMPONENTS`、`COMPONENT_KINDS`、`mirrorUrls`、`fetchManifest` |
| `src/main/components/service.ts` | `componentsRoot`、`componentDirectory`、`listComponentStatus`、`checkComponentUpdates`、`installComponent`、`pauseComponent`、`removeComponent`、`isComponentInstalled` |
| `src/main/components/zip-extract.ts` | `ZipLimits`、`isSafeZipEntryName`、`isSymlinkEntry`、`extractZipSafely` |
| `src/main/export/project-export.ts` | `stageProjectExport`、`exportProjectWithAssets` |
| `src/main/export/zip.ts` | `zipDirectory` |
| `src/main/ipc/agent.ts` | `registerAgentIpc` |
| `src/main/ipc/clipboard.ts` | `registerClipboardIpc` |
| `src/main/ipc/components.ts` | `registerComponentsIpc` |
| `src/main/ipc/dialog.ts` | `dialogText` |
| `src/main/ipc/export.ts` | `registerExportIpc` |
| `src/main/ipc/film-study.ts` | `registerFilmStudyIpc` |
| `src/main/ipc/generate.ts` | `registerGenerateIpc` |
| `src/main/ipc/handle.ts` | `on`、`handle` |
| `src/main/ipc/index.ts` | `registerIpc` |
| `src/main/ipc/library.ts` | `ASSET_FILTERS`、`registerLibraryIpc` |
| `src/main/ipc/local-adapters.ts` | `registerLocalAdapterIpc` |
| `src/main/ipc/mcp.ts` | `registerMcpIpc` |
| `src/main/ipc/media.ts` | `registerMediaIpc` |
| `src/main/ipc/mobile.ts` | `registerMobileIpc` |
| `src/main/ipc/palette.ts` | `registerPaletteIpc` |
| `src/main/ipc/pipeline.ts` | `registerPipelineIpc` |
| `src/main/ipc/project.ts` | `registerProjectIpc` |
| `src/main/ipc/scene.ts` | `registerSceneIpc` |
| `src/main/ipc/settings.ts` | `registerSettingsIpc` |
| `src/main/ipc/skills.ts` | `registerSkillsIpc` |
| `src/main/ipc/stage.ts` | `registerStageIpc` |
| `src/main/ipc/storage.ts` | `registerStorageIpc` |
| `src/main/ipc/team.ts` | `registerTeamIpc` |
| `src/main/ipc/timeline.ts` | `registerTimelineIpc` |
| `src/main/ipc/update.ts` | `registerUpdateIpc` |
| `src/main/ipc/workflow.ts` | `registerWorkflowIpc` |
| `src/main/library/concurrency.ts` | `mapLimit` |
| `src/main/library/config.ts` | `defaultLibraryRoot`、`ensureLibrary`、`getLibraryRoot`、`setLibraryRoot`、`resetLibraryRoot` |
| `src/main/library/migrate-root.ts` | `cancelMigration`、`migrateLibraryRoot`、`migrateLibraryRootToDefault` |
| `src/main/library/palettes.ts` | `listPalettes`、`savePalette`、`deletePalette` |
| `src/main/library/poses.ts` | `officialPosesRoot`、`listPoseCategories`、`savePoseCategory`、`renamePoseCategory`、`deletePoseCategory`、`listPoses`、`savePose`、`deletePose`、`checkPoseRefs` |
| `src/main/library/store.ts` | `listAssets`、`listTree`、`listAllAssets`、`createFolder`、`renameFolder`、`deleteFolder`、`importFiles`、`addAsset`、`renameAsset`、`moveAsset`、`deleteAsset`、`revealPath`、`listCharacters` |
| `src/main/library/styles.ts` | `officialStylesRoot`、`listStyles`、`saveStyle`、`deleteStyle` |
| `src/main/library/tag-utils.ts` | `normalizeTags` |
| `src/main/library/tags.ts` | `AssetTagMap`、`readAssetTags`、`setAssetTags`、`moveAssetTags`、`deleteAssetTags`、`deleteFolderTags` |
| `src/main/library/templates.ts` | `listTemplates`、`saveTemplate`、`deleteTemplate` |
| `src/main/library/thumbs.ts` | `getThumbCacheInfo`、`clearThumbCache`、`cleanupThumbCache` |
| `src/main/library/workflows.ts` | `assertWorkflowSlug`、`workflowSlug`、`listWorkflows`、`readWorkflow`、`saveWorkflow`、`renameWorkflow`、`deleteWorkflow`、`exportWorkflowZip`、`importWorkflowZip` |
| `src/main/logger.ts` | `setupLogging`、`logDirectory` |
| `src/main/menu.ts` | `installApplicationMenu` |
| `src/main/migrations/model-params.ts` | `ModelsMigrationResult`、`migrateModelsFile`、`migrateModelsFileOnDisk` |
| `src/main/mobile/bridge.ts` | `MobileBridge`、`mainWindow` |
| `src/main/mobile/downloads.ts` | `prepareRemoteDownload`、`resolveRemoteDownload` |
| `src/main/mobile/event-tap.ts` | `RpcEventBroadcast`、`forwardToRemotes`、`installEventTap` |
| `src/main/mobile/media-scope.ts` | `MediaScope`、`ResolvedMedia`、`resolveScopedMedia` |
| `src/main/mobile/pairing.ts` | `PairingInitResult`、`RedeemResult`、`isStrongPassword`、`MobilePairingStore`、`mobileStateFilePath` |
| `src/main/mobile/rpc-policy.ts` | `ChannelKind`、`channelKind` |
| `src/main/mobile/rpc-registry.ts` | `RpcHandler`、`RpcListener`、`registerRpcHandler`、`registerRpcListener`、`getRpcHandler`、`getRpcListeners`、`listRpcChannels` |
| `src/main/mobile/rpc.ts` | `RpcCallContext`、`dispatchRpc`、`dispatchRpcSend` |
| `src/main/mobile/runtime.ts` | `MobileRuntime`、`initMobileRuntime`、`shutdownMobileRuntime`、`getMobileRuntime` |
| `src/main/mobile/server.ts` | `MobileServerDeps`、`MobileServer` |
| `src/main/mobile/tunnel.ts` | `MobileTunnelCallbacks`、`MobileTunnel` |
| `src/main/mobile/uploads.ts` | `MAX_UPLOAD_BYTES`、`UploadedTempFile`、`saveRequestToTemp`、`removeTemp`、`ingestIntoProject`、`keepTempForPath`、`saveRequestToNamedTemp`、`removeTempDir` |
| `src/main/pipeline/storage.ts` | `pipelinePlanDirectory`、`savePipelinePlan`、`loadPipelinePlan` |
| `src/main/project/manager.ts` | `setCurrentProjectRoot`、`getCurrentProjectRoot`、`defaultProjectsDir`、`migrateLegacyCanvas`、`readRecent`、`normalizeProjectCover`、`writeProjectCover`、`writeProjectCoverFromAsset`、`readProjectCover`、`listProjectCoverCandidates`、`removeProjectCover`、`createProject`、`openProject`、`saveCanvas`、`bootstrap`、`bootstrapOnce`、`renameProject`、`saveCanvasCopy`、`readCanvasSnapshot`、`createCanvas`、`switchCanvas`、`renameCanvas`、`deleteCanvas`、`closeProject` …（共 27 个） |
| `src/main/protocol.ts` | `ASSET_SCHEME`、`registerAssetScheme`、`registerAssetProtocol` |
| `src/main/security/external-url.ts` | `isAllowedExternalUrl` |
| `src/main/security/navigation.ts` | `isAllowedNavigation` |
| `src/main/settings/apply.ts` | `applyRuntimePreferences` |
| `src/main/settings/capability-report.ts` | `reportCapabilityGaps` |
| `src/main/settings/model-migration.ts` | `ModelMigrationResult`、`migrateModelsToProfileOverrides` |
| `src/main/settings/model-skill.ts` | `modelSkillPath`、`readModelSkill` |
| `src/main/settings/models-config.ts` | `modelsFilePath`、`pendingModelsFilePath`、`PendingModelsConfig`、`loadPendingModels`、`applyPendingModels`、`autoApplyPendingModels`、`discardPendingModels`、`LoadedModelsConfig`、`loadModelsConfig`、`saveModelsConfig`、`enqueueModelsWrite`、`upsertModelsProvider`、`removeModelsProvider`、`modelsConfigStatus`、`ensureModelsFile` |
| `src/main/settings/models-watch.ts` | `startModelsWatcher`、`stopModelsWatcher` |
| `src/main/settings/preferences.ts` | `getPreferences`、`getPreferencesSync`、`savePreferences`、`resetPreferences` |
| `src/main/settings/store.ts` | `ensureMigrated`、`listProviders`、`ResolvedProvider`、`resolveProvider`、`saveProvider`、`deleteProvider`、`getOperationBindings`、`saveOperationBindings`、`testConnection`、`fetchModels` |
| `src/main/team/active.ts` | `ActiveRemoteProject`、`setActiveRemote`、`getActiveRemote`、`clearActiveRemote` |
| `src/main/team/asset-landing.ts` | `ParsedTeamRef`、`parseTeamRef`、`landTeamAsset` |
| `src/main/team/asset-sync.ts` | `ActiveWorkspace`、`attachWorkspace`、`detachWorkspace`、`pendingUploadPaths`、`maybeEnqueueUpload`、`retryAllUploads`、`reconcileCanvasAssets`、`remoteAssetInput`、`prefetchAssets`、`ensureAssetsLocal` |
| `src/main/team/client.ts` | `encodedAssetPath`、`readProjectCover`、`readProjectAsset`、`uploadProjectAsset`、`downloadProjectAssetToFile`、`fetchAssetManifest`、`AccessRequestResult`、`requestProjectAccess`、`listAccessRequests`、`resolveAccessRequest`、`deleteDoc`、`setProjectCover`、`removeProjectCover`、`listProjectCoverCandidates`、`testConnection`、`login`、`register`、`logout`、`listProjects`、`listUsers`、`listComments`、`addComment`、`resolveComment`、`deleteComment` …（共 87 个） |
| `src/main/team/config-share.ts` | `buildSharePayload`、`importSharePayload` |
| `src/main/team/deployment-sop.ts` | `deploymentSopPath`、`readDeploymentSop` |
| `src/main/team/doc-projection.ts` | `materializeDoc`、`pushDoc`、`pushCreatedDoc`、`deleteRemoteDoc` |
| `src/main/team/realtime.ts` | `connectRealtime`、`ensureRealtime`、`disconnectRealtime`、`sendRealtimePresence`、`sendRealtimeOp` |
| `src/main/team/store.ts` | `listServers`、`addServer`、`removeServer`、`getServer`、`touchServer`、`saveSession`、`getSession`、`clearSession` |
| `src/main/team/workflow-transfer.ts` | `saveWorkflowToTeam`、`shareWorkflowToTeam`、`sharePoseToTeam`、`TeamWorkflowInstantiateResult`、`instantiateTeamWorkflow` |
| `src/main/team/workspace.ts` | `PROJECTION_MARKER`、`PENDING_UPLOADS_FILE`、`workspaceRootFor`、`ensureWorkspace`、`isProjectionRoot`、`listLocalAssets`、`localAssetExists`、`collectAssetPaths`、`localAssetAbsolute` |
| `src/main/tray/index.ts` | `registerTrayWindow`、`requestQuitFromTray`、`restoreMainWindow`、`rebuildTrayMenu`、`installTray`、`destroyTray` |
| `src/main/tray/second-instance-action.ts` | `SecondInstanceAction`、`decideSecondInstanceAction` |
| `src/main/update/service.ts` | `getUpdateStatus`、`checkForUpdates`、`downloadUpdate`、`installUpdate`、`openFallbackDownload`、`initUpdateService`、`shutdownUpdateService` |
| `src/main/update/sources.ts` | `CNB_RELEASES_URL`、`GITHUB_RELEASES_URL`、`FEED_TIMEOUT`、`FEED_CACHE_TTL`、`Feed`、`FEEDS`、`PendingInstaller`、`UpdateFileLike`、`UpdateInfoLike`、`hostOf`、`overrideFeed`、`probeFeed`、`resetFeedCache`、`resolveFeed`、`installerFor`、`releasesFallback`、`installerFallback`、`resolveInstallerFallback` |
| `src/main/window.ts` | `brandIconPath`、`allowWindowClose`、`allowAllWindowClose`、`themeWindowBackground`、`createMainWindow` |
| `src/main/workflows/build.ts` | `buildWorkflow` |
| `src/main/workflows/instantiate.ts` | `InstantiateOptions`、`InstantiateResult`、`instantiateWorkflow` |
| `src/main/workflows/thumbnail.ts` | `buildWorkflowThumbnail` |
| `src/mobile-web/api-shim.ts` | `installApiShim` |
| `src/mobile-web/chrome.ts` | `installChrome` |
| `src/mobile-web/gestures.ts` | `installGestures` |
| `src/mobile-web/viewport.ts` | `installViewport` |
| `src/renderer/src/stores/components.ts` | `useComponentsStore` |
| `src/renderer/src/stores/depth-tasks.ts` | `trackDepthTask`、`subscribeDepthTasks` |
| `src/renderer/src/stores/library.ts` | `PendingAdd`、`useLibraryStore` |
| `src/renderer/src/stores/preferences.ts` | `usePreferencesStore` |
| `src/renderer/src/stores/project.ts` | `useProjectStore` |
| `src/renderer/src/stores/settings.ts` | `useSettingsStore` |
| `src/renderer/src/stores/team.ts` | `dedupePresenceUsers`、`applyRemoteCanvasOps`、`useTeamStore` |
| `src/renderer/src/stores/team/access.ts` | `roleFromTeam`、`leaseAccess` |
| `src/renderer/src/stores/team/canvas-ops.ts` | `CanvasSnapshot`、`buildCanvasOps` |
| `src/renderer/src/stores/team/offline-queue-storage.ts` | `pendingOpsKey`、`loadPendingOps`、`savePendingOps`、`clearPendingOps` |
| `src/renderer/src/stores/team/offline-queue.ts` | `OfflineCanvasQueue` |
| `src/renderer/src/stores/update.ts` | `useUpdateStore` |
| `src/server/access-requests.ts` | `AccessRequestStore` |
| `src/server/acl.ts` | `TeamRole`、`Visibility`、`EditPolicy`、`ProjectTeam`、`defaultTeam`、`readTeam`、`writeTeam`、`canView`、`roleFor`、`canEdit`、`canManageTeam`、`canAssignManager` |
| `src/server/admin-page.ts` | `adminPage` |
| `src/server/alerts.ts` | `AlertContext`、`resetAlertThrottle`、`isAuditAlertAction`、`alertAuditEntry`、`storagePercent` |
| `src/server/audit.ts` | `AuditEntry`、`AuditInput`、`AuditLog` |
| `src/server/auth.ts` | `StoredUser`、`hashPassword`、`verifyPassword`、`UserStore`、`SessionEntry`、`SessionStore` |
| `src/server/backup.ts` | `BackupInfo`、`BackupStore`、`backupDue` |
| `src/server/collab.ts` | `CollabError`、`CollabStore` |
| `src/server/config.ts` | `SERVER_VERSION`、`ServerConfig`、`loadConfig`、`InviteStore` |
| `src/server/features.ts` | `FeatureName`、`featureFlags`、`featureEnabled` |
| `src/server/http.ts` | `ServerContext`、`LoginLimiter`、`createServer` |
| `src/server/lease.ts` | `Lease`、`LeaseError`、`LeaseStore` |
| `src/server/library.ts` | `LibraryError`、`AssetLibrary` |
| `src/server/log.ts` | `LogLevel`、`LogFields`、`logJson` |
| `src/server/matting.ts` | `planMatteVideo`、`matteImage`、`matteVideo` |
| `src/server/media-tasks.ts` | `MediaTaskInput`、`MediaTaskNotFoundError`、`MediaTaskQueue` |
| `src/server/media.ts` | `MediaProcessError`、`MediaCancelledError`、`runFfmpeg`、`extractFramePng`、`transcodeToMp4`、`VideoProbe`、`probeVideo` |
| `src/server/notification-hub.ts` | `NotificationHub` |
| `src/server/offsite.ts` | `OffsiteConfig`、`OffsiteObject`、`OffsiteStatus`、`offsiteStatus`、`putOffsite`、`listOffsite`、`getOffsite` |
| `src/server/projects.ts` | `IndexedProject`、`ProjectSnapshotPayload`、`ProjectError`、`PROJECT_EXT`、`isPngCover`、`ProjectDocKind`、`TrashEntry`、`ProjectIndex` |
| `src/server/settings.ts` | `WatermarkPosition`、`ServerBranding`、`ServerSettings`、`DEFAULT_BRANDING`、`DEFAULT_SETTINGS`、`normalizeSettings`、`SettingsStore` |
| `src/server/storage.ts` | `pathSize` |
| `src/server/timeline-render.ts` | `timelineDurationMs`、`TimelineBranding`、`renderTimeline` |
| `src/server/transcribe.ts` | `TranscriptSegment`、`parseWhisperJson`、`formatSrt`、`resolveWhisperRuntime`、`extractAudioWav`、`transcribeToSrt` |
| `src/server/ws.ts` | `attachCollabServer` |
| `src/shared/admin-schema.ts` | `AdminUserStatus`、`WatermarkPosition`、`AdminProjectRow`、`AdminUserRow`、`AdminBackupInfo`、`AdminBranding`、`AdminOffsite`、`AdminSettings`、`AdminStorageInfo`、`AdminOffsiteStatus`、`AdminBrandingIntro`、`AdminOverview`、`AdminProjectsResponse`、`AdminLeaseInfo`、`AdminProjectDetail`、`AdminTrashEntry`、`AdminTrashResponse`、`AdminUsersResponse`、`AdminInviteResponse`、`AdminStorageResponse`、`AdminBrandingResponse`、`AdminBackupsResponse`、`AdminOffsiteBackupsResponse`、`AdminSecurityResponse` |
| `src/shared/asset-schema.ts` | `AssetScope`、`ReferenceScope`、`AssetRef` |
| `src/shared/ipc-contract.ts` | `ThemeMode`、`AppInfo`、`ImportedProjectAsset`、`ProjectApi`、`TeamApi`、`WorkflowApi`、`CatalogApi`、`SettingsApi`、`StorageApi`、`GenerateApi`、`LibraryApi`、`ExportResult`、`ClipboardContent`、`ClipboardApi`、`ExportApi`、`MediaApi`、`ComponentsApi`、`TimelineExportProgress`、`TimelineExportResult`、`TimelineVideoCodec`、`TimelineExportQuality`、`TimelineExportSettings`、`TimelineTranscribeRequest`、`TimelineTranscribeSegment` …（共 55 个） |
| `src/shared/library-migration.ts` | `LibraryMigrateProgress`、`LibraryMigrateResult` |
| `src/shared/library-schema.ts` | `LibraryAssetKind`、`LibraryAsset`、`LibraryFolderNode`、`LibraryRootInfo`、`ThumbCacheInfo`、`SaveAssetInput`、`AddToLibraryInput`、`CharacterCard`、`PromptTemplate`、`TemplateInput`、`DEFAULT_LIBRARY_FOLDERS`、`CHARACTER_FOLDER`、`SCENE_FOLDER`、`AUDIO_FOLDER`、`PROMPT_FOLDER`、`STYLE_FOLDER`、`POSES_FOLDER`、`TEMPLATE_EXT` |
| `src/shared/mobile-schema.ts` | `MobileSessionTtl`、`MobileDeviceInfo`、`MobilePairingCodeResult`、`MobileTunnelState`、`MobileRemoteStatus`、`MobilePasswordChangeInput` |
| `src/shared/models-file.ts` | `ModelsFileModel`、`ModelsFileProvider`、`ModelsFile`、`ModelsConfigStatus` |
| `src/shared/preferences.ts` | `CapabilityGroup`、`CanvasScrollMode`、`CanvasGridStyle`、`ProxyMode`、`CloseAction`、`Preferences`、`PREFERENCES_VERSION`、`AUTO_SAVE_DELAYS`、`CLOSE_ACTIONS`、`GENERATION_CONCURRENCY`、`HISTORY_LIMITS`、`AUTO_RETRY_COUNTS`、`UI_SCALES`、`CACHE_CLEAN_DAYS`、`REQUEST_TIMEOUTS`、`DEFAULT_PREFERENCES`、`normalizePreferences` |
| `src/shared/project-schema.ts` | `nodeKindSchema`、`outputRefSchema`、`nodeStatusSchema`、`groupColorSchema`、`styleCardSchema`、`paletteCardSchema`、`cineNodeSchema`、`studioNodeSchema`、`stageNodeSchema`、`filmNodeSchema`、`videoOpNodeSchema`、`groupNodeSchema`、`canvasNodeSchema`、`cineEdgeSchema`、`canvasDataSchema`、`projectMetaSchema`、`ProjectMeta`、`CanvasData`、`PersistedCineNode`、`PersistedStudioNode`、`PersistedStageNode`、`PersistedFilmNode`、`PersistedNode`、`PersistedEdge` …（共 28 个） |
| `src/shared/project-templates.ts` | `ProjectTemplateId`、`ProjectTemplate`、`PROJECT_TEMPLATES`、`buildTemplateCanvas` |
| `src/shared/team-schema.ts` | `ServerRole`、`ProjectRole`、`ProjectTransferInput`、`ServerConfig`、`ServerUser`、`ServerSession`、`ServerProject`、`ProjectCoverCandidateInfo`、`ServerConnectionResult`、`ServerLoginInput`、`ServerRegisterInput`、`ServerAddInput`、`ServerProjectSnapshot`、`RemoteProject`、`AssetSyncState`、`ProjectAcl`、`LeaseInfo`、`ReadOnlyReason`、`ProjectAccessState`、`ImportCanvasFile`、`ImportDocFile`、`ImportProjectBundle`、`ImportAssetFile`、`TeamAssetKind` …（共 56 个） |
| `src/shared/team-version.ts` | `TEAM_API_VERSION`、`MIN_CLIENT_API_VERSION`、`MIN_CLIENT_VERSION`、`CLIENT_FEATURE_PROJECT_MANAGER`、`compareVersions`、`isClientVersionCompatible` |
| `src/shared/template-vars.ts` | `TemplateTokenResolver`、`replaceTemplateVariables`、`createTemplateResolver` |
| `src/shared/update.ts` | `UpdateState`、`UpdateFallbackKind`、`UpdateFallback`、`UpdateStatus`、`UpdateApi` |
| `src/shared/workflow-schema.ts` | `WORKFLOW_VERSION`、`WORKFLOW_FOLDER`、`MAX_WORKFLOW_NODES`、`MAX_WORKFLOW_EDGES`、`MAX_WORKFLOW_BYTES`、`WorkflowSlot`、`workflowSlotSchema`、`workflowMetaSchema`、`workflowPackageSchema`、`WorkflowPackage`、`WorkflowNode`、`WorkflowEdge`、`WorkflowMeta`、`WorkflowSummary`、`WorkflowSaveInput`、`WorkflowApplyResult`、`WorkflowImportResult`、`workflowNodeSlot` |
<!-- AUTO:exports:end -->
