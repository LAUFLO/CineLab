# CineLab 团队服务器

日期：2026-12-09
状态：现行
阶段：M7 运维完善
适用版本：v0.7.2
服务端版本：v0.1.0
最后核对：2026-12-14

> 定位：团队自部署的 CineLab Server。项目仍以 `.cinelab` 文件夹存放在服务器上；客户端登录后浏览项目、按角色只读或编辑画布。
> 边界：M7 已实现备份调度/恢复、资产库配额、HTTPS/公网安全基线与管理页项目/成员/存储管理；M6 已实现离线队列持久化、断线补发、光标/视口同步、冲突撤销与 1000 节点延迟验收；多租户、OIDC、公网直连穿透属于后续。
> 部署步骤、平台命令、验收与排错以 [server-deployment-sop.md](server-deployment-sop.md) 为准；本文保留能力、API 与接口说明。

## 1. 部署

### Docker Compose（推荐）

```bash
docker compose -f docker-compose.team.yml up -d --build
```

> 仓库自带的 compose 已挂载完整 `data/` 目录并带健康检查。生产部署仍建议按 [server-deployment-sop.md](server-deployment-sop.md) 使用 `docker-compose.prod.yml`，显式管理宿主机数据路径、环境变量和 HTTPS。

使用版本 tag 部署与回滚：

```bash
CINELAB_SERVER_TAG=0.6.3 docker compose -f docker-compose.team.yml up -d --build
CINELAB_ADMIN_PASSWORD=... corepack pnpm server:upgrade --tag 0.6.3 --previous 0.6.2
corepack pnpm server:rollback --tag 0.6.2
```

`server:upgrade` 会先通过管理 API 创建 `pre-upgrade` 备份，再按 tag 启动并轮询 `/healthz`；健康检查失败自动切回 `--previous` tag。`server:rollback` 复用同一脚本直接回滚。

默认端口 `8788`，数据目录挂载在 `./data`：

```
data/
├─ projects/     # 把 .cinelab 项目放这里
├─ config/       # users.json、invite.json、server.json
├─ library/      # 团队资产库 index.json + files/（内容寻址）+ 特殊库集合 poses/styles/templates/palettes/workflows.json
├─ collab/       # 评论
├─ backups/      # 定时/手动备份
├─ trash/
├─ notifications.json
├─ audit.jsonl
└─ logs/
```

### Windows 主机

优先 Windows Server 或 Win10/11 + WSL2 + Docker Engine；Docker Desktop 可用于试用，但依赖用户登录，不作为生产推荐。

### HTTPS / 公网

- 内置 HTTPS：把证书与私钥挂载进容器，设置 `CINELAB_TLS_CERT=/certs/fullchain.pem`、`CINELAB_TLS_KEY=/certs/privkey.pem` 后重启。
- 反向代理：Caddy 示例 `team.example.com { reverse_proxy 127.0.0.1:8788 }`，只暴露 443；WebSocket 会自动升级。
- 公网暴露前先改管理员密码、轮换邀请码，并确认防火墙只开放 443。

### 转写运行时

转写任务不在镜像内捆绑 Whisper 模型。把 `whisper-cli` 与 ggml 模型挂载进容器，并设置 `CINELAB_WHISPER_BIN` 与 `CINELAB_WHISPER_MODEL`；未配置时任务返回失败，不影响其他媒体功能。

### 抠像运行时

抠像复用桌面端的 `resources/vision-worker/worker.py` 与 `vision-models`。容器部署需挂载 Python 运行时、worker 与模型目录，并设置 `CINELAB_PYTHON`、`CINELAB_VISION_WORKER`、`CINELAB_VISION_MODELS`；视频抠像最长 10 秒、长边缩放到 480。

### 品牌水印与片头

管理员在 `/admin` 的「团队品牌」面板保存水印文字/位置/不透明度，并上传 MP4 片头（保存到 `data/branding/intro.mp4`）。时间线渲染任务会自动应用这些设置；片头按时间线分辨率缩放补边后拼接，水印使用 `CINELAB_FONT_FILE` 或系统字体。Docker 镜像建议挂载中文字体并在需要时设置 `CINELAB_FONT_FILE`。

### 备份加密与异地备份

设置 `CINELAB_BACKUP_KEY` 后，本地备份中的项目/资产/配置/审计文件使用 AES-256-GCM 加密（`manifest.json` 保持可读）；恢复时必须提供同一密钥，缺失或不匹配会拒绝恢复。管理页「存储与备份策略」可启用 S3 兼容对象存储：填写 Endpoint、Region、Bucket、Key 前缀与 Access/Secret 环境变量名；配置对应环境变量后，每次本地备份会额外上传 `prefix/<backup-id>.zip`，异地恢复会下载并校验后覆盖本地数据。备份失败不会删除本地备份，错误记录在备份信息中。

### NAS

x86 + 4GB 内存以上的 NAS 可直接跑 Docker；低端 ARM 型号建议只做备份。群晖用 Container Manager 的 Project 导入同一份 compose。

## 2. 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `CINELAB_SERVER_PORT` | `8788` | HTTP 端口 |
| `CINELAB_HOST` | `0.0.0.0` | 监听地址 |
| `CINELAB_DATA_DIR` | `./data` | 数据目录 |
| `CINELAB_ADMIN_DIR` | `./out/admin` | 管理端 SPA 静态目录；Docker 默认 `/app/out/admin` |
| `CINELAB_ADMIN_NAME` | `admin` | 首次启动创建的管理员用户名 |
| `CINELAB_ADMIN_PASSWORD` | 随机 | 首次启动管理员密码；未设置时打印到日志 |
| `CINELAB_TLS_CERT` | 空 | HTTPS 证书文件路径；与私钥同时提供时启用 HTTPS |
| `CINELAB_TLS_KEY` | 空 | HTTPS 私钥文件路径 |
| `CINELAB_WHISPER_BIN` | 自动探测 | whisper-cli 路径；未设置时尝试 `%APPDATA%/cinelab/components/whisper-runtime` 等目录 |
| `CINELAB_WHISPER_MODEL` | 自动探测 | ggml Whisper 模型路径；未设置时尝试 `whisper-model-base` / `whisper-model` |
| `CINELAB_PYTHON` | 自动探测 | 抠像 Python 运行时；未设置时使用 `depth-runtime/python` |
| `CINELAB_VISION_WORKER` | 自动探测 | vision worker 路径；未设置时使用 `resources/vision-worker/worker.py` |
| `CINELAB_VISION_MODELS` | 自动探测 | RVM/LaMa 模型目录；未设置时使用 `vision-models/models` |
| `CINELAB_FONT_FILE` | 自动探测 | 水印字体文件；未设置时按 Windows/macOS/Linux 常见字体路径探测，找不到则跳过水印 |
| `CINELAB_BACKUP_KEY` | 空 | 备份加密口令；设置后本地备份文件使用 AES-256-GCM 加密，恢复需同一口令 |
| `CINELAB_S3_ACCESS_KEY` | 空 | 默认 S3 Access Key 环境变量；管理页可改成其他变量名 |
| `CINELAB_S3_SECRET_KEY` | 空 | 默认 S3 Secret Key 环境变量；管理页可改成其他变量名 |
| `CINELAB_FEATURES` | 空 | 灰度开关，如 `-teamMatting,offsiteBackup=0` 或 `+auditAlerts` |

## 3. 首次启动

1. 启动容器，查看日志：
   - 管理页地址：`http://<主机>:8788/admin`
   - 管理员用户名与初始密码
   - 邀请码
2. 浏览器打开管理页，用管理员账号登录。
3. 把已有 `.cinelab` 项目复制到 `data/projects/`，服务端启动时扫描；新增项目后重启容器或在管理页触发扫描（M2 提供）。
4. 客户端「设置 → 团队服务器」添加地址，用管理员账号或邀请码注册登录。
5. 项目中心「团队项目」打开服务器项目；Owner/Editor 可直接编辑画布，Viewer 只读。

## 4. 账号与权限

- 管理员：`admin` 角色，可进入管理页、轮换邀请码，对所有项目视为 Owner。
- 成员：通过邀请码注册，默认对项目为 Viewer。
- 密码使用 Node `crypto.scrypt` 哈希，存 `data/config/users.json`。
- 会话 token 存在服务端内存，重启后失效，需要重新登录。

项目权限存在项目内 `team.json`：

```json
{
  "ownerId": "user_...",
  "visibility": "team",
  "editPolicy": "members",
  "concurrentEdit": false,
  "members": [],
  "createdAt": "2026-12-09T00:00:00.000Z",
  "updatedAt": "2026-12-09T00:00:00.000Z"
}
```

- 服务器启动扫描项目时，缺少 `team.json` 的项目会自动补一份：`visibility=team`、`editPolicy=members`，Owner 为管理员。
- 新建项目默认 `visibility=team`；`POST /api/projects` 可传 `visibility`（`team` / `private`，`members` 作为旧别名归一到 `private`）覆盖默认值。
- `visibility=team` 时所有团队成员可见，未加入成员的人只读；`visibility=private`（含旧 `members`）仅 Owner 和成员可见。项目成员按 `owner/manager/editor/viewer` 获得角色；`manager`（项目管理员）可管理成员、可见性和同时编辑，但不能任命/撤销 manager、转移所有权或删除项目；`editPolicy` 仅为旧数据兼容保留，保存时统一写为 `members`。
- 项目成员可通过 `GET /api/projects/:id/team` 读取 ACL；Owner/manager/admin 可通过 `PUT` 修改，其中涉及 `manager`/`owner` 的变更仅 Owner/admin 可做，`ownerId` 不允许通过 `PUT` 修改。所有权转移使用 `POST /api/projects/:id/transfer`（Owner/admin），转移后原 Owner 按 `previousOwnerRole` 降为 `editor` 或 `manager`，并释放编辑租约。客户端「项目中心 → 团队项目卡片 → 更多/成员」与协作浮窗「设置」页签提供可见性、成员角色、项目管理员与所有权转移，保存/转移后通过 WebSocket 向项目房间广播 `team_updated` / `member_removed` / `lease_updated`。
- 删除项目仅 Owner/admin；客户端仅对 Owner/admin 渲染「危险操作」。旧客户端不支持 `manager` 时，`PUT /api/projects/:id/team` 只要涉及 `manager` 增删改就返回 426 `client_outdated`；新客户端通过 `X-CineLab-Client-Features: project-manager` 声明支持。
- 项目封面：`cover.png` 存在项目目录并写入 `project.json.cover`。`GET /api/projects/:id/cover` 允许可查看项目的成员读取；`PUT/DELETE` 仅 Owner/Editor/admin。客户端上传前统一裁切为 512×512 PNG，服务端校验 PNG 头和 1.5 MB 上限；列表通过 `ServerProject.cover` 返回版本号用于缓存刷新，更新后广播 `project_cover_updated`。导出/导入/项目模板会携带封面。
- 编辑租约：`concurrentEdit=false` 时，同一项目同一时间只允许一个 Editor/Owner 保存；客户端打开项目时获取，10 秒心跳续约，关闭或切回本地时释放；30 秒无心跳自动过期，服务端每 5 秒清理过期租约并广播 `lease_updated`。`concurrentEdit=true` 时客户端不占用独占租约，多个 Editor 可同时保存，服务端按画布 hash 返回 409，客户端按当前画布拉取最新快照做字段级深合并后静默同步基准 hash 重试保存（不弹横幅、不暂停自动保存）。

## 5. 管理端 SPA

`http://<主机>:8788/admin`（启用 HTTPS 后为 `https://`），浏览器直接打开，无需额外 Web 服务器。

- 独立 React SPA：左侧边栏 + 顶部状态栏，hash 深链 `#/overview`、`#/projects`、`#/members`、`#/backups`、`#/storage`、`#/branding`、`#/settings`。
- 复用主应用 `tokens.css`；支持浅色/深色、中英文、窄窗口抽屉导航。
- Tab 独立加载：概览、项目、成员、备份、存储、品牌、安全分别请求各自接口，操作后只刷新当前区块。
- 项目：名称/ID 搜索、分页、详情、删除确认。
- 成员与邀请：用户名/状态搜索、启用/禁用、重置密码、邀请码复制与轮换确认；现有管理员可通过角色操作把成员提升为管理员或取消管理员（不能修改自己，至少保留一名 active 管理员，变更写审计）。
- 备份：本地/异地列表、搜索、分页、立即备份、恢复确认；S3 配置入口跳转存储页。
- 存储与配额：配额、预警、备份策略、S3 配置；保存按钮仅在 dirty 时可用，切换 Tab/刷新/关闭页面前提示未保存。
- 团队品牌：水印文字/位置/透明度、片头启用、上传/移除与当前状态。
- 安全与设置：版本、API 版本、HTTPS、会话数、登录限流、功能开关、退出登录。
- 401 自动回登录页并保留当前 hash；403、服务器离线、保存失败均有行内错误或 Toast。
- 静态资源：`/admin` 返回 `out/admin/index.html`，`/admin/assets/*` 返回哈希资源；构建缺失时回退旧 `src/server/admin-page.ts`。
- 构建：`pnpm build:admin` 生成 `out/admin`；`pnpm build:server` 会自动构建管理端并打包服务端。Docker 镜像包含 `/app/out/admin`。
- 测试：`e2e/server-admin.spec.ts` 覆盖登录、Tab、深浅主题、深链、成员状态/重置/轮换、dirty 阻止切换、配额保存、品牌保存、备份创建/恢复、离线错误、项目详情/删除、401 回登录。

## 6. API（M2–M8）

```
GET  /healthz
GET  /api/features
POST /api/auth/login
POST /api/auth/register
POST /api/auth/logout
GET  /api/users/me
GET  /api/projects
POST /api/projects
POST /api/projects/import
POST /api/projects/:id/template
POST /api/library/assets/:id/instantiate-project
GET  /api/projects/:id
GET  /api/projects/:id/assets/*
GET  /api/projects/:id/cover
PUT  /api/projects/:id/cover
DELETE /api/projects/:id/cover
GET  /api/projects/:id/docs/:kind/:docId
GET  /api/projects/:id/export
POST /api/projects/:id/media/tasks
GET  /api/media/tasks/:id
POST /api/media/tasks/:id/cancel
GET  /api/media/tasks/:id/file
POST /api/projects/:id/media/frame
POST /api/projects/:id/media/transcode
PUT  /api/projects/:id/docs/:kind/:docId
POST /api/projects/:id/lease
POST /api/projects/:id/lease/renew
POST /api/projects/:id/lease/release
GET  /api/projects/:id/lease
POST /api/projects/:id/generation-locks
DELETE /api/projects/:id/generation-locks/:nodeId
PUT  /api/projects/:id/canvas
POST /api/projects/:id/delete
POST /api/projects/:id/rename
GET  /api/projects/:id/team
PUT  /api/projects/:id/team
GET  /api/users
GET  /api/library/assets
POST /api/library/assets
PATCH /api/library/assets/:id
GET  /api/library/assets/:id/file
DELETE /api/library/assets/:id
POST /api/library/assets/:id/restore
GET  /api/library/stats
GET  /api/library/poses
POST /api/library/poses
DELETE /api/library/poses/:id
GET  /api/library/pose-categories
POST /api/library/pose-categories
PATCH /api/library/pose-categories
DELETE /api/library/pose-categories/:name
GET  /api/library/styles
POST /api/library/styles
DELETE /api/library/styles/:id
GET  /api/library/templates
POST /api/library/templates
DELETE /api/library/templates/:id
GET  /api/library/palettes
POST /api/library/palettes
DELETE /api/library/palettes/:id
GET  /api/library/workflows
POST /api/library/workflows
PATCH /api/library/workflows/:id
DELETE /api/library/workflows/:id
GET  /api/library/workflows/:id/package
GET  /api/projects/:id/comments
POST /api/projects/:id/comments
PATCH /api/projects/:id/comments/:commentId
GET  /api/notifications
POST /api/notifications/read
GET  /api/admin/audit
GET  /api/audit/me
GET  /api/admin/overview
GET  /api/admin/projects
GET  /api/admin/projects/:id
GET  /api/admin/users
GET  /api/admin/invite
GET  /api/admin/storage
GET  /api/admin/branding
GET  /api/admin/security
POST /api/admin/invite
GET  /api/admin/settings
PUT  /api/admin/settings
GET  /api/admin/backups
POST /api/admin/backups
POST /api/admin/backups/restore
GET  /api/admin/backups/offsite
POST /api/admin/backups/offsite/restore
POST /api/admin/users/status
POST /api/admin/users/role
POST /api/projects/:id/transfer
POST /api/admin/branding/intro
DELETE /api/admin/branding/intro
POST /api/admin/users/password
```

- 项目导入：客户端读取 `.cinelab` 的 project.json、画布、时间线/导演台/拉片 JSON 与 `assets/` 文件，资产以 base64 随包上传；服务端校验相对路径后写入项目 `assets/`，单文件 20MB、总资产 80MB。
- 项目导出：`GET /api/projects/:id/export` 将项目目录打包为 zip（根目录 `<项目名>.cinelab`，包含 project.json、画布、时间线/导演台/拉片、team.json 与 assets，忽略 `.cinelab/history`）；客户端「团队项目」行内提供「导出」，保存到本地。
- 媒体任务队列：`POST /api/projects/:id/media/tasks` 创建 `frame`/`transcode`/`render`/`transcribe`/`matte` 任务；`render` 传 `timelineId`，服务端读取 `timelines/<id>.json` 并用 ffmpeg 合成视频轨/音频轨为 MP4；`transcribe` 传 `path`，用 ffmpeg 提取 16k 单声道 WAV 后调用 whisper-cli，输出 SRT；`matte` 传 `path` 与 `matteKind=image|video`，调用 vision worker（RVM）输出透明 PNG 或 WebM。任务返回 202，`GET /api/media/tasks/:id` 查询状态与进度，`POST /api/media/tasks/:id/cancel` 取消，`GET /api/media/tasks/:id/file` 下载结果。队列单并发，完成结果保留 10 分钟。
- 远程抽帧：同步接口 `POST /api/projects/:id/media/frame` 保留；任务接口内部用服务器 ffmpeg 抓取 PNG。
- 远程转码：同步接口 `POST /api/projects/:id/media/transcode` 保留；任务接口输出 H.264/AAC MP4（最长 600 秒），ffmpeg 进度按 `time=` 解析。
- Docker 镜像已把 `ffmpeg-static` 二进制复制到 `/app/bin/ffmpeg` 并设置 `CINELAB_FFMPEG_PATH`；裸机部署可用同名环境变量指向系统 ffmpeg。
- 项目导入说明：素材路径保持 `assets/...` 相对路径；应用到远程画布的节点输出可直接复用。
- `GET/PUT /docs/:kind/:docId` 读写时间线（`timelines`）、导演台（`stages`）、拉片（`study`）JSON；写入同样校验角色和租约。
- `PUT /canvas` 接收 `{ canvas, baseHash }`，服务端校验角色、租约与基准 hash；不一致返回 409/423。同项目画布与文档写操作由服务端串行队列执行。
- 客户端兼容：所有 `/api/*` 客户端发送 `X-CineLab-Api-Version` 与 `X-CineLab-Client-Version`；低于 `MIN_CLIENT_API_VERSION`/`MIN_CLIENT_VERSION` 的写请求返回 426 `client_outdated`，读请求保留，实现旧客户端只读。WebSocket 连接携带 `apiVersion`/`clientVersion`，旧客户端保持在线但 op 返回 `client_outdated`。`/healthz` 返回 `apiVersion`、`minClientApiVersion`、`minClientVersion`。
- 多开生成锁：`POST /api/projects/:id/generation-locks` 传 `{ nodeId, originId }`，同一节点已有其他 `originId` 时返回 409 `generation_conflict`；生成完成/失败/取消后客户端 `DELETE .../generation-locks/:nodeId` 释放。锁 10 分钟过期。
- 灰度开关：`GET /api/features` 返回 `teamMatting`/`offsiteBackup`/`auditAlerts`；`CINELAB_FEATURES` 可关闭对应能力，例如 `-teamMatting` 会让 `kind=matte` 返回 503 `feature_disabled`。
- 结构化日志：每个请求写入一行 JSON 到 stdout，含 `ts`、`level`、`msg`、`requestId`、`method`、`path`、`status`、`durationMs`；响应头 `X-Request-Id` 回显客户端传入值或自动生成。
- 资产库 `POST /api/library/assets` 接收 `{ name, kind, data(base64), tags?, section?, category? }`；服务端按 sha256 内容寻址，同内容不重复存文件；单文件上限 20MB。
- 团队资产分类：`category=workflow|style|template|project|model` 用于团队配置共享，可随 `GET /api/library/assets?category=` 过滤；配置包仍按 sha256 内容寻址存储。
- 配置共享：客户端把工作流导出包（zip）、风格包（style.json + 封面 base64）、提示词模板包（JSON）上传为 `text` 资产；模型参数预设包只包含模型清单、参数、操作绑定与供应商配置，剔除 `apiKey` 与 `authorization/api-key/token/secret/cookie` 类请求头；其他成员从团队资产导入后写入本地库，名称冲突时自动追加“（团队 N）”，模型预设合并时保留本地已有 API Key 与鉴权头。
- 项目模板包：`POST /api/projects/:id/template` 将项目结构（project.json、画布、时间线/导演台/拉片文档，不含媒体资产）打包为 `category=project` 的团队资产；`POST /api/library/assets/:id/instantiate-project` 以模板创建新的团队项目，可传 `{ name }` 覆盖项目名。客户端「团队项目」支持「分享为模板」与「从团队模板新建」。
- 团队品牌：管理员在 `/admin` 设置水印文字、位置、不透明度，并可上传 MP4 片头（`data/branding/intro.mp4`）；渲染时间线时自动叠加水印并拼接片头。水印字体可用 `CINELAB_FONT_FILE` 指定，未找到字体时跳过水印。
- `GET /api/library/assets/:id/file` 支持 Range；`DELETE` 为软删除，`POST /restore` 恢复。
- 评论：所有项目成员可读可写；作者或 Editor/Owner 可标记解决；评论框输入 `@` 弹出当前项目成员列表，发送时解析 `@成员名` 并写入 `mentions`，被提及成员收到通知。
- 通知：按用户存储，支持 `GET /api/notifications` 与 `POST /api/notifications/read`；客户端在 TopBar 有独立铃铛入口（未读角标+通知面板），协作浮窗不再设通知页签，提及通知在批注「@我」筛选中查看。
- 审计：`data/audit.jsonl` 追加操作元数据（登录、画布/文档保存、创建/删除、权限、历史）；管理员可读全部，成员可读自己的。
- 实时协作：`/ws?token=&projectId=` 建立 WebSocket；服务端按项目房间广播 presence 与 ops，校验可见性、角色和编辑租约；客户端断线自动重连（1s→30s 退避）。客户端把画布变更按节点/连线做差异生成带 `canvasId` 的 `canvas-ops`（node-add / node-patch / node-remove / edge-add / edge-remove），data 按普通对象递归到叶节点生成深层补丁（删除的键以 null 表示），对端深合并应用；服务端在转发前同步把 ops 应用到存储画布（内存缓存 + 防抖落盘），快照立即可见；重连后若本地无未保存改动则重新拉取服务端快照补全并回到自己所在的画布。保存合并拉快照走轻量通道（不重连已建立的实时连接、不触发本地工作区重挂），避免瞬时只读翻转卸载输入框打断正在进行的输入法组字。
- `POST /projects` 接收 `{ name, visibility? }`，创建空项目，当前用户为 Owner；`visibility` 缺省为 `team`，可传 `private` / `members`。
- `POST /delete` 把项目移入 `data/trash/`，仅 Owner/admin。
- 备份：服务端启动后每 60 秒检查一次；无备份或距上次超过 `backupIntervalHours` 时自动创建，创建后按 `backupRetention` 清理旧备份。备份包含 `projects/`、`trash/`、`library/`、`collab/`、`config/`、`notifications.json`、`audit.jsonl`，写入 `data/backups/<id>/` 并附 `manifest.json`；设置 `CINELAB_BACKUP_KEY` 时文件加密。
- 恢复：`POST /api/admin/backups/restore` 需要 `{ id, confirm: true }`；恢复前自动创建 `before-restore` 备份，恢复后重新加载用户、资产库、邀请码与项目索引，建议重启服务端以确保所有内存状态一致。
- 配额：`storageQuotaBytes` 限制团队资产库文件总占用（按 sha256 去重后的实际文件大小），上传超限返回 413 `quota_exceeded`；0 表示不限制。`quotaAlertPercent` 控制配额预警：用量首次达到阈值时写入 `storage.quota_warning` 审计并推送给所有管理员（24 小时内不重复）。`PUT /api/admin/settings` 支持部分字段更新，未提供字段沿用当前值。
- 多管理员审计告警：仅白名单事件（登录失败、项目删除、成员变更、存储配额、恢复、成员状态、密码重置、备份失败）通过通知中心和 WebSocket 推送给其他启用中的管理员；定时/手动备份成功、设置与品牌变更只写审计不告警。登录失败按用户名 10 分钟聚合，备份失败 30 分钟聚合；通知标题与正文使用可读文案。
- 备份加密：设置 `CINELAB_BACKUP_KEY` 后，备份文件使用 AES-256-GCM 加密；缺少密钥时拒绝恢复加密备份。
- 异地备份：管理页配置 S3 兼容对象存储后，每次备份上传 `prefix/<backup-id>.zip`；`GET /api/admin/backups/offsite` 列出对象，`POST /api/admin/backups/offsite/restore` 传 `{ key, confirm: true }` 下载、解压并恢复。
- 成员管理：管理员可禁用/启用账号（禁用时立即吊销会话）与重置密码；审计记录操作。

鉴权：`Authorization: Bearer <token>`；资产 URL 额外支持 `?token=`，供 `<img>` / `<video>` 直接加载。

## 7. 客户端

- 设置 → 团队服务器：添加地址、测试连接、登录 / 邀请码注册。
- 设置 → 团队服务器：提供「下载部署文档」，保存 `docs/server-deployment-sop.md` 后可复制一段部署指令交给外部 AI Agent，也可打开下载文件所在文件夹；文档随安装包打包，缺失时提示重装或从 GitHub 获取。
- 统一项目中心：本地与团队项目同网格展示，带「本地 / 团队 · 服务器名 / Owner·Editor·Viewer / 当前 / 只读 / 离线」徽标，支持全部/本地/团队筛选、服务器筛选和搜索；画布内从左上角菜单直接打开覆盖层，无需先关闭当前项目；项目卡片操作收在底部一行，团队次级操作在「更多」菜单。
- 项目切换：统一走保存/冲突检查 → 释放租约 → 断开实时连接 → 关闭 → 打开；保存失败或冲突时保留当前项目，成功后更新当前标记和最近项目。
- 团队项目：新建项目、导入本地项目、导出远程项目 zip、从团队模板新建项目、分享项目为模板、打开项目；项目「更多」菜单提供媒体、导出、分享为模板；媒体可对 `assets/...` 视频远程抽帧、转码、转写字幕、图片/视频抠像，也可输入 `timelineId` 渲染时间线，提交后显示任务进度并可取消，完成后保存到本地。
- 权限与租约实时同步：服务端广播 `team_updated` / `lease_updated` / `member_removed` / `project_deleted` / `project_renamed`；Editor 被授予权限后 1–2 秒内自动可编辑，收回后立即只读，同时编辑开关变化实时生效；被移出项目、项目删除、服务器离线、登录失效等只读原因在顶部横幅分别提示，并提供刷新权限/返回项目中心/重新登录等操作。项目中心当前卡片和权限弹窗都提供「刷新权限」兜底。
- Owner/Editor 打开后可编辑画布，自动保存走服务端 `PUT /canvas`；Viewer 或租约被他人持有时为只读，顶部显示「只读访问」横幅。
- 本地画布冲突：保存前校验 `baseHash`；冲突时按 base/local/remote 做字段级深合并并静默继续保存（同叶保留本地），重试多次仍无法保存时才显示横幅兜底，可「保留本地」「载入最新」或「另存副本」（新画布，不覆盖对方内容）。
- 时间线、导演台、拉片文档通过 `GET/PUT /docs` 远程读写；主进程按当前远程项目自动路由，渲染层无需区分本地/远程。
- 团队资产库：与本地资产库完全同构（顶部「本地 / 团队」来源切换；同一套文件夹分流、专属网格与表单，普通文件夹补齐重命名/移动/标签/导出/批量操作；本地多出官方只读内容，团队数据全部存放在服务器）。特殊库（动作姿势/风格/提示词模板/配色/工作流）在服务器是结构化集合（`poses.json` 等五文件），封面/视角图/工作流包体走内容寻址文件；权限沿用通用资产（全员可见可读，本人或管理员可编辑/删除，official 分区仅管理员）。加到画布会下载到本地资产库缓存，并在节点输出写入 `teamAssetId`；服务器按画布引用计数阻止删除被引用资产。提示词预设 token 携带模板 id（节点 presetRefs），改名不失效；动作姿势引用走 `team` scope，生成时自动下载落地；工作流包内全局素材引用保存时重绑为团队资产 id、实例化时下载落地。
- 配置共享：本地资产库在工作流/风格/提示词/动作姿势/配色目录显示「分享到团队」，走结构化复制直接建团队同构条目（姿势逐视角图上传、工作流逐素材重绑）；旧 category 信封资产（workflow/style/template）仍保留为普通资产可下载，不再自动出现于专属网格。项目模板与模型预设仍走既有 category 信封链路；设置 → 模型配置提供「分享参数到团队」，导入模型预设后自动刷新模型列表。
- 项目协作：TopBar 右侧「协作」入口点击打开锚定浮窗（含批注索引与设置两个页签，设置含基本信息/成员权限/同时编辑开关/删除项目）；批注页为索引收件箱（筛选带计数、点击条目定位画布节点并打开详情，不在浮窗内回复），写批注与回复在画布批注上进行；未读通知在顶部铃铛按钮显示角标，点击打开通知面板（标记已读/跳转定位），提及通知亦可在批注「@我」筛选中查看；浮窗头部显示在线人数/离线状态。画布批注输入 `@` 显示成员浮窗，选中或手动输入成员名都会生成提及通知，经 WebSocket 实时推送给目标用户，角标立即更新。
- 评论定位：评论可附带节点 id 与时间码；协作面板显示「定位节点」「跳转时间码」入口，点击后选中并居中对应节点，或把时间线播放头跳到对应秒数并打开剪辑室。
- 同时编辑：开启 `concurrentEdit` 后两端不申请独占租约；远程保存返回 409 时客户端按当前画布拉取服务器最新快照，按 base/local/remote 做字段级深合并（与实时 ops 同粒度，不同叶互不覆盖）；统一静默处理：同步 hash 并以合并结果重试保存（同叶冲突保留本地），重试用尽延后自动重试；断线拉取失败同样不弹横幅、不挡保存，恢复连接后自动对账收敛。本地项目仍保留横幅兜底。
- 实时连接：打开远程项目自动连接 WebSocket，presence 随项目打开上报；关闭/切回本地断开并重连。客户端订阅画布 store，150ms 去抖生成增量 ops；收到远端 ops 时抑制回发并更新本地基线；断线期间变更按 server/project/canvas 写入 localStorage 队列，重开项目时恢复、本地重放并在重连后按批次顺序补发；队列上限 500 批，存储失败时保留内存队列。presence 上报视口（x/y/zoom）、指针位置（流坐标）与正在编辑的节点（editingNodeId），33ms 定时尾节流且未变化不发送；画布叠加层只显示与本地同画布成员的光标箭头与名字（不同画布互不显示），节点标题旁显示“谁正在编辑”；文本类字段（prompt/doc）在节点被任一方编辑期间延迟应用，就绪后合并。
- 并发修改：实时字段级深合并静默收敛，服务端不再下发同节点并发修改通知；确需回退时使用导出的项目 ZIP 或服务端整站备份恢复。
- 设置 → 团队服务器：管理员可打开「审计日志」，查看操作元数据。
- 远程资产由客户端按服务器 URL 加载；只有「加到画布」的团队资产会缓存到本地资产库。

## 8. 安全

- 局域网可 HTTP + Bearer token；公网必须 HTTPS：可直接用 `CINELAB_TLS_CERT` / `CINELAB_TLS_KEY` 启用内置 HTTPS，或用 Caddy/Nginx 反向代理并只暴露 443。仍推荐 Tailscale/ZeroTier 组网。
- HTTPS 模式下返回 `Strict-Transport-Security`；所有响应带 `X-Content-Type-Options`、`Referrer-Policy`、`X-Frame-Options`，管理页额外带 CSP。
- 登录失败按来源 IP 限流：10 分钟内 20 次失败后返回 429，成功登录会清零。
- 管理页只允许 admin 角色；管理员 API 每次请求重新校验角色。
- 资产路径做项目根内校验，防止路径穿越。
- 邀请码可轮换；成员移除与 ACL 变更通过 `team.json` 生效。
- 备份包含账号哈希、项目与资产，需按敏感数据保护；恢复接口需要 `confirm: true` 且仅管理员可调用。

## 9. 当前限制

- 画布、时间线、导演台、拉片 JSON 已支持远程读写；远程项目可导出 zip、按时间抽帧、转码 MP4、渲染时间线、转写字幕、图片/视频抠像、分享/实例化项目模板、共享模型参数预设、按团队品牌加水印与片头。
- 编辑租约与字段级合并已实现：节点 data 按 key 生成 patch，远端按 key 深合并；并发修改静默收敛，不下发冲突通知，无单项目版本回退功能。
- 项目导入只带 JSON 文档与 `assets/` 素材；单文件超过 20MB 或总资产超过 80MB 会被拒绝。
- 团队资产库已接入资产网格、加到画布本地缓存和引用计数删除保护；official 分区仅管理员可上传/删除/恢复；项目资产随包导入已支持；远程抽帧/转码/时间线渲染/转写/抠像已支持；项目模板、模型参数预设与团队品牌已支持。
- 项目资产通道：远程项目在客户端打开时物化本地投影工作区（userData/team-workspaces/，纯缓存）；上传、生成与本地媒体操作产物经 ingest 后流式 `PUT /api/projects/:id/assets/<path>`（上限 500MB、hash 幂等、需编辑权与租约）回传服务器，断网时进入持久化队列自动续传，引用未就位资产的画布 ops 暂缓出网；打开项目时按 `GET /assets-manifest` 对账补传缺失文件；图片/缩略图/音频自动预取到投影、视频走服务器 Range 直连并边播边下；剪辑室/导演台/拉片的本地操作经文档物化（拉取 doc 到投影、操作后回传、支持 DELETE doc）执行；远程项目导出走服务端 zip，本地打包被显式拦截。服务端需升级到含上述端点的构建后客户端资产同步才生效。
- 编辑权限申请：只读成员在横幅上点「联系 Owner」调 `POST /api/projects/:id/request-access`，服务端落一条申请记录并向 Owner 发带申请人 actorId 的系统通知（WS 实时推送 + 通知列表）；Owner 在协作浮窗「项目」页签的成员区看到申请中标记并可批准/拒绝（`POST /access-requests/resolve`，仅 Owner/admin），批准即把申请人设为编辑者并回告申请人、拒绝进入 24 小时冷却；pending 期间重复申请不重发，已有编辑权直接返回不发送。申请/处理记录由 `GET /access-requests` 提供（Owner 看全部、本人看自己的），横幅按钮据此显示已申请/被拒绝状态。远端成员视口不常驻渲染，仅显示光标与姓名标签，点击标签可跳转到对方视口中心。
- 管理页项目运营：项目详情可改名、编辑成员权限（含同时编辑开关）、查看并强制释放编辑租约、导出 ZIP；软删除项目进入回收站（`GET /api/admin/trash` 列表 + `POST /api/admin/trash/restore` 恢复），管理员的强制释放与恢复均记审计。
- 协作 M4 已有服务端 API 与客户端对话框；评论支持节点/时间码定位；评论/@通知通过 WebSocket 实时推送。
- 审计 M5 已有审计 API 与客户端入口；团队工作流/风格/提示词模板共享已接入。
- 实时 M6 已实现客户端 ops 生成/应用、离线队列持久化与重连补发、光标/视口同步、并发修改静默合并；1000 节点延迟基准全部低于 200ms；5000 节点生成 10.64ms/应用 190.33ms，50 WebSocket 在线验证通过。
- 版本兼容/生成锁/写队列/日志/灰度/升级回滚已补齐：API 版本头、旧客户端写 426、`originId` 生成锁、每项目写队列、JSON request 日志、`CINELAB_FEATURES`、镜像 tag 与 `server:upgrade`/`server:rollback`。
- 成员管理已接入客户端；服务器级成员与配额管理已接入管理页。
- 项目扫描只在服务端启动时执行；新增项目后需重启，或通过客户端新建项目。
- 团队资产在「加到画布」时会下载到本地资产库缓存；未缓存过的远程资产在断线后不可用。
- 备份调度依赖服务端常驻运行；服务端停机期间不会生成定时备份。

## 10. 验收（M2）

- `GET /healthz` 返回版本、项目数、成员数。
- 管理员可登录管理页并看到项目/成员列表。
- Owner 打开项目可修改画布并保存，磁盘内容更新；Viewer 打开为只读，保存不写盘。
- `baseHash` 过期时保存返回 409，客户端出现冲突提示。
- 新建项目出现在列表；删除项目进入 `data/trash/`。
- Owner 在「项目中心 → 团队项目卡片 → 更多/成员」添加成员并设为 Editor，Editor 无需重开，1–2 秒内实时变为可编辑；收回权限后立即只读。
- 第二个 Editor 在第一个持有租约时打开为只读，提示“项目正在被其他成员编辑”。
- 项目导入：导入本地 `.cinelab` 后出现在列表，画布、时间线、导演台 JSON 与 `assets/` 文件写入服务器，资产相对路径保持可访问。
- 项目导出：`GET /api/projects/:id/export` 返回 `application/zip`，zip 首字节为 `PK`，根目录 `<项目名>.cinelab/` 包含 project.json、画布与 assets；客户端「团队项目」行内「导出」选择保存路径。
- 远程媒体：`POST /media/frame` 返回 PNG（PNG 签名 `89504e47`）；`POST /media/transcode` 返回 MP4（偏移 4 为 `ftyp`）；越界路径返回 404。
- 媒体任务：创建 frame 任务返回 202，轮询到 `done` 且 `progress=100`，下载结果 PNG 签名正确；transcode 任务可取消，取消后状态为 `cancelled`；render 任务读取时间线并输出 MP4（`ftyp` 正确）。
- 时间线渲染：服务端读取 `timelines/timeline_smoke.json`，将视频轨合成为 4091 字节 MP4，任务进度 100。
- 远程转写：对 3 秒英文语音 `assets/speech.wav` 创建 `transcribe` 任务，完成后下载 SRT：`Hello CineLab. This is a remote transcription test.`，任务进度 100。
- 远程抠像：对 `assets/matte-smoke.png` 创建 `matte`/`image` 任务，完成后下载 37446 字节 PNG，IHDR color type=6（RGBA 透明通道），任务进度 100。
- 远程项目打开后，时间线/导演台/拉片通过服务器加载，保存回到服务器。
- 团队资产库：上传同一内容两次只占一份文件；本地/团队来源切换正常；团队网格显示资产并支持上传/删除/加到画布；删除被画布引用的资产返回 409；恢复后重新出现；文件 Range 请求返回 206。
- 协作：任意成员可评论；评论框输入 `@` 显示成员浮窗，选择或手动输入 `@admin` 均可生成未读提及通知；通知可标记已读。
- 同时编辑：开启 `concurrentEdit` 后 A/B 均非只读；A 新建节点后 B 自动合并保存，无红色冲突错误；两端双向节点同步、光标/视口同步通过。5 个成员在线时，每人看到其他 4 人的光标与视口方框，颜色按用户 ID 分配、名字标签区分。
- 评论定位：带节点 id 的评论显示「定位节点」，点击后节点被选中且视口居中；带时间码的评论显示「跳转时间码」，点击后播放头跳到对应毫秒并打开剪辑室。
- 实时通知：成员评论 @admin 后，admin 的 WebSocket 立即收到 `notification` 事件，角标无需刷新即更新。
- 团队资产：official 分区资产仅管理员可删除/恢复，普通成员操作返回 403。
- 配置共享：本地工作流/风格/提示词模板共享到团队后，团队列表按 category 显示；另一客户端导入后本地库出现同名配置，工作流 zip 包可解析且无警告。
- 项目模板：`POST /api/projects/:id/template` 返回 201 且资产 `category=project`；模板文件包含画布与文档、不含 assets；`POST /api/library/assets/:id/instantiate-project` 返回新项目，画布数量一致且项目 ID 不同。冒烟：2421 字节模板 → `project_44babf34` / `Template Smoke`，画布 1 个。
- 模型参数预设：共享包不包含 `apiKey` 与鉴权头；导入后合并模型清单，保留本地 API Key 与请求头，新增供应商无需 Key 即可出现在模型列表。
- 团队品牌：`PUT /api/admin/settings` 保存水印并校验不透明度裁剪到 0–1；`POST/DELETE /api/admin/branding/intro` 上传/移除片头并在 overview 返回存在状态；渲染任务输出包含水印与片头。冒烟：1905 字节片头 + 水印渲染输出 5479 字节 / 1.5 秒。
- 审计：管理员可读全部日志，成员可读自己的；成员访问管理员审计 403。
- 实时：两个 WebSocket 客户端进入同一项目房间，presence 数量从 1 变 2；成员上报 nodeId 后另一客户端收到更新；Editor op 被转发给另一客户端，Viewer op 返回 `forbidden`；两个 Editor 先后修改同一节点，后发送方不收到冲突事件。
- 实时客户端：本机修改节点标题后，外部 WebSocket 客户端在同房间收到 `canvas-ops` 的 `node-patch`；外部发送 patch 时画布节点标题同步更新；断开外部连接后在线人数回落。
- 离线补发：断开 WebSocket（代理中断）后连续修改同一节点两次，`pendingOps` 为 2；恢复连接后外部客户端依次收到两次 patch，顺序保持，`pendingOps` 清零且不触发全量拉取。
- 队列持久化：断线修改后 localStorage 出现对应 server/project/canvas 的队列；刷新渲染进程并重新打开项目，队列内容先本地重放再补发，画布保留离线修改，队列与存储键清除。
- 光标/视口同步：外部客户端发送带 `viewport`/`cursor` 的 presence 后，画布叠加层出现对应视口边框与光标标签；本机移动视口或指针后，外部客户端收到更新的 presence。
- 并发合并：成员 A/B 先后修改同一节点的不同字段，双端深合并收敛一致，无冲突事件与横幅。
- 1000 节点延迟：`corepack pnpm vitest run src/renderer/src/stores/__tests__/canvas-ops.test.ts src/renderer/src/stores/__tests__/canvas-apply-latency.test.ts src/server/__tests__/ws.test.ts --reporter=verbose`；生成 1000 node-add、1000 节点中单编辑 diff、WebSocket 转发 1000 ops、远端应用 1000 ops 均 <200ms。
- 5000 节点/50 在线：生成 5000 node-add 10.64ms、远端应用 5000 ops 190.33ms（均 <1s）；50 个 WebSocket 同时在线 81ms 内 presence 返回 50 个用户。
- 版本兼容：`/healthz` 返回 `apiVersion=1`、`minClientVersion=0.6.0`；旧版本头写请求返回 426 `client_outdated`，读请求仍为 200。
- 结构化日志：响应头回显 `X-Request-Id`，stdout 每请求一行 JSON 含 `requestId`/`status`/`durationMs`；单元测试覆盖 `logJson`。
- 生成锁：同一节点 `origin-a` 持锁时 `origin-b` 获取返回 409 `generation_conflict`；释放后可重新获取。
- 写队列：同一项目两个并发画布保存只有一个成功，另一个返回 `conflict`。
- 画布批注：`ProjectComment` 扩展 `anchorType` / `nodeIds` / `region` / `parentId`；创建区域批注后同房间客户端收到 `comment-created`，编辑评论正文收到 `comment-updated`，解决收到 `comment-resolved`，删除收到 `comment-deleted`。
- 批注通知：回复任意批注/回复时通知直接父级作者；@ 通知、回复通知与项目新评论通知带 `commentId`、`canvasId`；同一用户只发一条（@ / 回复 / Owner 通知去重），自己回复自己不通知；客户端点击后切换项目/画布、缩放到区域、闪烁高亮并打开线程。
- 批注权限：Viewer 可创建与 @ 成员；作者/Editor/Owner/admin 可解决；正文编辑仅作者或 admin；删除仅作者本人或 admin；服务端过滤非项目成员的 mention，不产生通知。
- 批注 e2e：`playwright test e2e/annotation.spec.ts` 通过（单节点、空白区域 `C`、多选、持久化、本地列表解决/删除、批注层 z-50 且编号不遮挡工具栏）；`e2e/team-ui.spec.ts` 通过团队批注实时创建、@admin 通知定位、评论中心区域定位、解决实时同步、回复实时显示与编辑 `comment-updated` 实时同步。
- 团队 e2e：`playwright test e2e/team-server.spec.ts` 通过（登录、创建项目、上传资产、分享项目模板、按分类查询）。
- 团队 UI e2e：`playwright test e2e/team-ui.spec.ts` 通过（统一项目中心本地/团队徽标、画布内切换、授权/收权、同时编辑开关、成员移除、项目删除、服务器离线、权限弹窗刷新权限）。
- 管理端 e2e：`playwright test e2e/server-admin.spec.ts` 通过（登录、7 个 Tab、深浅主题、英文界面、hash 深链、成员禁用/启用/重置/轮换、dirty 阻止切换、配额保存、品牌保存、备份创建/恢复、离线错误、项目详情/删除、401 回登录）；`vitest` 覆盖路由/分页/筛选/配额换算与服务端新 API。
- 备份：创建备份后 `data/backups/<id>/manifest.json` 记录条目与大小；修改项目文件后恢复，项目内容回到备份时状态，并自动生成 `before-restore` 备份；超过保留份数的旧备份被清理。
- 备份加密：设置 `CINELAB_BACKUP_KEY` 后，备份文件以 `CLB1` 开头且不含明文；同一密钥可恢复，缺少密钥时恢复报 `backup_key_required`。
- 异地备份：S3 兼容对象存储（测试用本地 S3 mock）上传 zip 后可按 key 列表、下载并恢复项目；备份信息返回 `offsiteKey`。
- 配额预警：用量达到 `quotaAlertPercent` 后写入 `storage.quota_warning` 审计并通知其他管理员，24 小时内不重复。
- 多管理员审计告警：管理员 A 修改敏感设置后，管理员 B 收到 `kind=system` 通知；普通成员不会收到。
- 本地冲突：字段级深合并非重叠修改无提示并自动保存；同一节点不同字段同时修改静默合并，同叶保留本地；「另存副本」创建新画布，原画布保持不变。
- 配额：设置 `storageQuotaBytes=5` 后上传超过 5 字节的资产返回 413 `quota_exceeded`；设为 0 后可继续上传。
- 管理页：概览显示资产库/项目/备份占用与配额；可保存备份策略、立即备份、恢复、删除项目、禁用/启用成员、重置密码。
- HTTPS：配置证书与私钥后启动日志显示 `HTTPS`，`/healthz` 返回 `https: true`，响应带 HSTS；未配置时保持 HTTP。
- 登录限流：同一来源 10 分钟内失败 20 次后返回 429 `rate_limited`，成功登录清零。
- 服务端重启后 token 失效，客户端需重新登录。
