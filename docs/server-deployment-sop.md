# CineLab Server 部署 SOP

日期：2026-12-10
状态：现行
适用版本：v0.8.3
服务端版本：v0.1.0（Team API v1）
最后核对：2026-12-23
适用对象：Linux、Windows、macOS、Synology、QNAP、TrueNAS、Unraid、裸机 Node 22

> 本文是面向执行者的部署手册。你可以自己按步骤执行，也可以把本文交给支持本地文件和命令执行的 AI Agent（Codex、Claude Code、WorkBuddy、豆包工作等）执行。
>
> 安全底线：不要把 `8788` 直接暴露到公网。公网访问必须使用 HTTPS 和 `443`，或使用 Tailscale / ZeroTier 等私有组网。

---

## 目录

- [0. 开始之前](#0-开始之前)
- [1. 选择部署方式](#1-选择部署方式)
- [2. 通用准备](#2-通用准备)
- [3. Linux + Docker Compose（推荐）](#3-linux--docker-compose推荐)
- [4. Windows](#4-windows)
- [5. macOS](#5-macos)
- [6. NAS](#6-nas)
- [7. 裸机 Node 22](#7-裸机-node-22)
- [8. HTTPS 与公网访问](#8-https-与公网访问)
- [9. 客户端接入](#9-客户端接入)
- [10. 首次启动配置](#10-首次启动配置)
- [11. 运行时组件](#11-运行时组件)
- [12. 备份、恢复、升级、回滚](#12-备份恢复升级回滚)
- [13. 验收清单](#13-验收清单)
- [14. 故障排查](#14-故障排查)
- [15. 安全加固](#15-安全加固)
- [16. 卸载与迁移](#16-卸载与迁移)
- [17. 附录](#17-附录)

---

## 0. 开始之前

### 0.1 本文能做什么

按本文可以完成：

1. 在一台 Linux 服务器、Windows 主机、macOS、NAS 或裸机上部署 CineLab Server。
2. 配置数据目录、管理员账号、邀请码、HTTPS、备份和可选运行时。
3. 用 CineLab 客户端连接服务器并验证团队协作。
4. 执行备份、恢复、升级、回滚、迁移和常见故障排查。
5. 把本文直接交给外部 AI Agent，让它按步骤部署并输出验收结果。

### 0.2 命令约定

| 写法 | 含义 |
|---|---|
| `$` | Linux / macOS 普通用户 |
| `#` | Linux root 或 `sudo` |
| `PS>` | Windows PowerShell |
| `<...>` | 必须替换成你的实际值 |
| `host` | 运行服务器的主机 |
| `data/` | 服务器数据目录，容器内固定为 `/data` |

不要原样复制 `<...>` 占位符。所有密码、Token、密钥都不要写进 Git 仓库、聊天记录或公开日志。

### 0.3 Agent 执行协议

如果你是自动部署 Agent，必须遵守以下规则：

1. **完整阅读本文**，不要跳步，不要只执行某一节。
2. **先收集变量表**（见 0.5）。缺少必填项时停止并向用户询问，不要猜密码、路径、域名或端口。
3. **先检测环境**：操作系统、CPU 架构、Docker / Node 版本、端口占用、磁盘空间、目录权限、时区。
4. **只执行用户系统对应的路线**，不要把 Linux、Windows、NAS 的命令混用。
5. **每一步执行后运行验证命令**。验证失败立即停止，按第 14 节排查，不要继续下一步。
6. **修改或删除任何已有数据前先备份**。没有备份时不得执行 `down -v`、删除目录、覆盖 `data/` 等操作。
7. **不得把密码、Token、密钥写入日志、提交记录或最终报告**。首次启动日志可能出现初始密码，按 10.1 处理。
8. **不得把 `8788` 直接暴露到公网**。公网必须走 HTTPS / 443 或私有组网。
9. **部署完成后按第 13 节逐项验收**，输出结果表、访问地址、数据目录、备份位置和后续维护建议。
10. 如果用户的系统不在本文覆盖范围内，停止并说明原因，不要自创未经验证的部署方式。

### 0.4 停止条件

遇到以下任一情况，停止部署并报告：

- 缺少管理员密码、数据目录、端口或域名等必填变量。
- 目标端口被未知进程占用，且无法确认是否可以更换端口。
- 数据目录不可写，或所在磁盘剩余空间不足。
- Docker / Node 版本不满足要求。
- `/healthz` 连续 3 次验证失败。
- HTTPS 证书域名不匹配、已过期或证书链不完整。
- 已有 `data/` 目录但没有可用备份，且操作会覆盖或迁移数据。
- 需要删除数据、重建容器或执行 `down -v`，但用户没有明确确认。

### 0.5 部署变量表

先填写下表，再开始部署。

| 变量 | 必填 | 默认值 | 示例 | 说明 |
|---|---|---|---|---|
| `CINELAB_SERVER_TAG` | 是 | `0.7.0` | `0.7.0` | 客户端发布版本对应的镜像 tag |
| `CINELAB_HOST_DATA_DIR` | 是 | `./data` | `/opt/cinelab/data` | 宿主机数据目录，必须持久化 |
| `CINELAB_PORT` | 是 | `8788` | `8788` | 宿主机映射端口 |
| `CINELAB_BIND_ADDRESS` | 是 | `0.0.0.0` | `127.0.0.1` | 反向代理时建议只绑定本机 |
| `CINELAB_ADMIN_NAME` | 是 | `admin` | `admin` | 首次启动创建的管理员用户名 |
| `CINELAB_ADMIN_PASSWORD` | 是 | 随机生成 | 强密码 | 仅首次启动生效，见 10.1 |
| `CINELAB_SERVER_URL` | 公网必填 | `http://127.0.0.1:8788` | `https://team.example.com` | 客户端访问地址，也是升级脚本地址 |
| `CINELAB_TLS_CERT` | 内置 HTTPS 必填 | 空 | `/certs/fullchain.pem` | 容器内证书路径 |
| `CINELAB_TLS_KEY` | 内置 HTTPS 必填 | 空 | `/certs/privkey.pem` | 容器内私钥路径 |
| `CINELAB_BACKUP_KEY` | 强烈建议 | 空 | 长随机字符串 | 备份加密口令，丢失无法恢复 |
| `CINELAB_S3_ACCESS_KEY` | 异地备份必填 | 空 | `...` | 默认 S3 Access Key 环境变量 |
| `CINELAB_S3_SECRET_KEY` | 异地备份必填 | 空 | `...` | 默认 S3 Secret Key 环境变量 |
| `CINELAB_FFMPEG_PATH` | 否 | 自动探测 | `/usr/bin/ffmpeg` | 裸机自定义 ffmpeg 路径 |
| `CINELAB_WHISPER_BIN` | 转写必填 | 自动探测 | `/components/whisper-cli` | whisper-cli 路径 |
| `CINELAB_WHISPER_MODEL` | 转写必填 | 自动探测 | `/components/ggml-large-v3-turbo-q5_0.bin` | ggml 模型路径 |
| `CINELAB_PYTHON` | 抠像必填 | 自动探测 | `/components/python3` | Python 运行时 |
| `CINELAB_VISION_WORKER` | 抠像必填 | 自动探测 | `/app/resources/vision-worker/worker.py` | 抠像 worker |
| `CINELAB_VISION_MODELS` | 抠像必填 | 自动探测 | `/components/vision-models/models` | RVM / LaMa 模型目录 |
| `CINELAB_FONT_FILE` | 水印建议 | 自动探测 | `/usr/share/fonts/.../NotoSansCJK-Regular.ttc` | 水印字体 |
| `CINELAB_FEATURES` | 否 | 空 | `-teamMatting,offsiteBackup=0` | 灰度开关 |
| `TZ` | 否 | `Asia/Shanghai` | `Asia/Shanghai` | 容器时区 |

### 0.6 版本矩阵

| 组件 | 当前值 | 说明 |
|---|---|---|
| CineLab 客户端 | `0.7.0` | 安装包版本 |
| CineLab Server | `0.1.0` | `/healthz.version` 返回的服务端版本 |
| Team API | `1` | 请求头 `X-CineLab-Api-Version: 1` |
| 最低客户端 API | `1` | 低于该版本的写请求返回 426 |
| 最低客户端版本 | `0.6.0` | 低于该版本只读 |
| Docker 镜像 tag | `0.7.0` | 发布 tag，不等于服务端版本号 |

> 服务端版本 `0.1.0` 与客户端版本 `0.7.0` 是两套版本号，不要混淆。`/healthz.version` 返回 `0.1.0` 是正常的。

### 0.7 安全底线

- 公网只开放 `443`，`8788` 只监听内网或 `127.0.0.1`。
- 首次登录后立即修改管理员密码，并轮换邀请码。
- 备份必须加密，`CINELAB_BACKUP_KEY` 离线保存。
- 不把 `.env.server`、证书私钥、S3 密钥提交到 Git。
- 管理页只给管理员使用，尽量限制在 VPN / 内网。
- 定期升级 Docker、Node、CineLab Server，并做恢复演练。

---

## 1. 选择部署方式

| 路线 | 适用场景 | 推荐度 | 说明 |
|---|---|---|---|
| A. Linux + Docker Compose | 云服务器、VPS、迷你主机、工作室服务器 | 最推荐 | 稳定、易升级、易备份 |
| B. Windows + Docker Desktop | 单机试用、小团队 | 可用 | 依赖 Docker Desktop 登录与 WSL2 |
| C. Windows + WSL2 + Docker Engine | Windows 生产环境 | 推荐 | 比 Docker Desktop 更适合常驻 |
| D. macOS + Docker | 本地测试 | 仅测试 | 不适合长期生产 |
| E. Synology DSM 7 Container Manager | 群晖 NAS | 推荐 | 需先导入镜像 |
| F. QNAP Container Station | QNAP NAS | 推荐 | 需先导入镜像 |
| G. TrueNAS SCALE 24.10+ | TrueNAS | 可用 | 使用 Custom App / Docker |
| H. Unraid | Unraid | 可用 | Docker UI 或 Compose Manager |
| I. 裸机 Node 22 | 无 Docker、调试、特殊环境 | 可用 | 需要自己维护进程和依赖 |
| J. 已有服务器 + 反向代理 | 公网 HTTPS | 推荐 | Caddy / Nginx |
| K. 本机回环测试 | 单机验证 | 可用 | `http://127.0.0.1:8788` |

选择原则：

- 第一次部署优先选 **A. Linux + Docker Compose**。
- NAS 用户优先选 **E / F / G / H**，但不要直接在低端 ARM NAS 上构建镜像。
- Windows 生产优先选 **C. WSL2 + Docker Engine**，Docker Desktop 只做试用。
- 需要公网访问时，再加 **J. 反向代理 HTTPS**。

---

## 2. 通用准备

### 2.1 硬件建议

| 项目 | 最低 | 推荐 | 说明 |
|---|---|---|---|
| CPU | 2 核 | 4 核以上 | 转码、渲染、抠像会更吃 CPU |
| 内存 | 2 GB | 4–8 GB | 多人协作和媒体任务建议 8 GB |
| 磁盘 | 20 GB 空闲 | 100 GB 以上 | 项目素材、备份、团队资产库会持续增长 |
| 网络 | 局域网 | 千兆局域网 | 大素材上传建议有线网络 |
| 架构 | x86_64 | x86_64 | ARM NAS 仅建议做备份，不建议跑媒体任务 |

### 2.2 系统与运行时

| 组件 | 要求 |
|---|---|
| Linux | Ubuntu 22.04 / 24.04、Debian 12+，或其他现代 x86_64 发行版 |
| Windows | Windows 10/11 或 Windows Server 2019+ |
| macOS | macOS 13+，仅建议测试 |
| Docker | Docker Engine 24+，Docker Compose v2 |
| 裸机 Node | Node.js 22.x |
| Git | 任意近期版本，或使用 Release ZIP |
| 浏览器 | Chrome / Edge / Firefox 近期版本，用于管理页 |

检查命令：

```bash
docker version
docker compose version
node -v
git --version
```

Windows PowerShell：

```powershell
docker version
docker compose version
node -v
git --version
```

### 2.3 端口与网络

| 端口 | 用途 | 暴露范围 |
|---|---|---|
| `8788` | CineLab Server HTTP / HTTPS / WebSocket | 仅内网或 `127.0.0.1` |
| `443` | 反向代理 HTTPS | 公网 |
| `80` | ACME HTTP-01 证书申请（可选） | 公网 |

检查端口占用：

Linux：

```bash
sudo ss -lptn 'sport = :8788'
```

Windows：

```powershell
Get-NetTCPConnection -LocalPort 8788 -ErrorAction SilentlyContinue
```

如果端口被占用，优先改宿主机映射端口 `CINELAB_PORT`，不要改容器内部端口。

### 2.4 数据目录

必须使用持久化目录，并把整个目录挂载到容器 `/data`：

```text
data/
├─ projects/          # .cinelab 项目目录
├─ config/            # users.json、invite.json、server.json
├─ library/           # 团队资产库 index.json + files/
├─ collab/            # 评论
├─ branding/          # 片头 intro.mp4
├─ backups/           # 本地备份
├─ trash/             # 删除项目
├─ logs/              # 预留日志目录
├─ notifications.json
└─ audit.jsonl
```

要求：

- 目录必须可写。
- 不要放在会断连的 SMB / NFS 网络盘上；优先使用本机磁盘或 NAS 本地卷。
- 预留足够空间给 `projects/`、`library/`、`backups/`。
- 迁移或升级前备份整个 `data/`，不要只备份 `projects/`。

### 2.5 时间与时区

- 服务器时间必须准确，否则 S3 签名、TLS 证书和日志时间会异常。
- Linux 开启 NTP：

```bash
sudo timedatectl set-ntp true
timedatectl status
```

- Docker Compose 默认使用 `TZ=Asia/Shanghai`，可按实际地区修改。

### 2.6 密钥与密码

准备以下内容，并保存在密码管理器或离线位置：

- 管理员密码：至少 12 位，包含大小写、数字和符号。
- `CINELAB_BACKUP_KEY`：至少 32 位随机字符串。
- S3 Access Key / Secret Key（如果启用异地备份）。
- TLS 证书和私钥（如果启用 HTTPS）。
- 邀请码：首次启动后从管理页获取，注册完成后轮换。

不要把密钥写进：

- Git 仓库。
- 公开 Issue。
- 聊天记录。
- 最终验收报告。
- 容器日志。

### 2.7 部署前检查清单

- [ ] 已确认操作系统和 CPU 架构。
- [ ] 已确认 Docker / Node 版本。
- [ ] 已确认 `8788` 未被占用，或已准备替代端口。
- [ ] 已准备持久化数据目录。
- [ ] 已准备管理员密码和备份密钥。
- [ ] 已确认是否需要 HTTPS、域名、反向代理。
- [ ] 已确认是否需要 Whisper、抠像、字体。
- [ ] 已备份已有 `data/`（如果是升级或迁移）。
- [ ] 已确认公网不会直接暴露 `8788`。

---

## 3. Linux + Docker Compose（推荐）

### 3.1 安装 Docker

Ubuntu / Debian 快速安装：

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
newgrp docker
docker version
docker compose version
```

> 生产环境建议使用 Docker 官方 apt 仓库，并在执行安装脚本前审查内容。

### 3.2 获取源码

```bash
sudo mkdir -p /opt/cinelab
sudo chown -R "$USER":"$USER" /opt/cinelab
git clone https://github.com/LAUFLO/CineLab.git /opt/cinelab/app
cd /opt/cinelab/app
git fetch --tags
git checkout v0.7.0
```

如果仓库是私有的或没有 Git：

1. 从 GitHub Releases 下载对应版本的 Source ZIP。
2. 解压到 `/opt/cinelab/app`。
3. 确认目录内有 `Dockerfile.server`、`docker-compose.team.yml`、`package.json`。

### 3.3 生产用 Compose 文件

仓库自带的 `docker-compose.team.yml` 已使用完整 `./data:/data` 挂载并带健康检查，可以直接试用。生产部署建议使用下面的 `docker-compose.prod.yml`，显式管理宿主机数据路径、环境变量和 HTTPS，避免团队资产库、评论、品牌片头、通知、审计在容器重建后丢失。

创建 `/opt/cinelab/app/docker-compose.prod.yml`：

```yaml
services:
  cinelab-server:
    build:
      context: .
      dockerfile: Dockerfile.server
    image: cinelab/server:${CINELAB_SERVER_TAG:-0.7.0}
    container_name: cinelab-server
    ports:
      - "${CINELAB_BIND_ADDRESS:-0.0.0.0}:${CINELAB_PORT:-8788}:8788"
    env_file:
      - .env.server
    environment:
      - TZ=${TZ:-Asia/Shanghai}
      - CINELAB_DATA_DIR=/data
    volumes:
      - ${CINELAB_HOST_DATA_DIR:-./data}:/data
    restart: unless-stopped
    healthcheck:
      test:
        [
          "CMD",
          "node",
          "-e",
          "fetch('http://127.0.0.1:8788/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
        ]
      interval: 30s
      timeout: 5s
      retries: 3
      start_period: 30s
```

关键点：

- `./data:/data` 必须是整个目录，不要只挂载 `data/projects` 等子目录。
- `CINELAB_DATA_DIR=/data` 是容器内路径，不要改成宿主机路径。
- 不要把 `CINELAB_SERVER_PORT` 写进 `.env.server`；容器内部固定 `8788`，只改宿主机 `CINELAB_PORT`。
- 反向代理场景把 `CINELAB_BIND_ADDRESS` 设为 `127.0.0.1`。
- 局域网直连场景可设为 `0.0.0.0`，但必须配合防火墙。
- `server:upgrade` 不会自动读取 `.env.server` 或 `--env-file`。升级前必须先 `source` 导出变量，见 12.7，否则 `CINELAB_HOST_DATA_DIR` 会退回默认 `./data`，可能挂载到错误目录。

### 3.4 创建 `.env.server`

在 `/opt/cinelab/app/.env.server` 写入：

```dotenv
# Compose
CINELAB_SERVER_TAG=0.7.0
CINELAB_HOST_DATA_DIR=/opt/cinelab/data
CINELAB_PORT=8788
CINELAB_BIND_ADDRESS=0.0.0.0
TZ=Asia/Shanghai

# 服务端
CINELAB_ADMIN_NAME=admin
CINELAB_ADMIN_PASSWORD=replace-with-a-strong-password
CINELAB_BACKUP_KEY=replace-with-a-long-random-secret

# 可选：S3 异地备份
CINELAB_S3_ACCESS_KEY=
CINELAB_S3_SECRET_KEY=

# 可选：功能开关
CINELAB_FEATURES=
```

设置权限：

```bash
chmod 600 /opt/cinelab/app/.env.server
mkdir -p /opt/cinelab/data
```

`.env.server` 含密码和密钥，不要提交到 Git。如果当前仓库的 `.gitignore` 尚未包含它，请把它放到仓库外，并把 Compose 的 `env_file` 和升级命令改为绝对路径；或在本地 `.git/info/exclude` 中忽略。

如果密码或密钥包含 `$`、`#`、空格等字符，用单引号包裹，例如：

```dotenv
CINELAB_ADMIN_PASSWORD='my#password with spaces'
CINELAB_BACKUP_KEY='a-long-random-secret'
```

检查 Compose 解析结果：

```bash
cd /opt/cinelab/app
docker compose --env-file .env.server -f docker-compose.prod.yml config
```

### 3.5 启动

```bash
cd /opt/cinelab/app
docker compose --env-file .env.server -f docker-compose.prod.yml up -d --build
```

首次构建会下载 Node 镜像和依赖，时间取决于网络。查看日志：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml logs -f cinelab-server
```

首次启动日志应包含：

```text
[cinelab-server] v0.1.0 listening on 0.0.0.0:8788 (HTTP)
[cinelab-server] admin: http://localhost:8788/admin
[cinelab-server] projects: /data/projects
[cinelab-server] admin user: admin
[cinelab-server] initial admin password: ...
[cinelab-server] invite code: ...
```

> 首次启动日志可能包含明文管理员密码和邀请码。限制日志访问权限；登录后立即修改管理员密码并轮换邀请码。

### 3.6 验证

```bash
curl -fsS http://127.0.0.1:8788/healthz
```

预期返回：

```json
{
  "ok": true,
  "version": "0.1.0",
  "apiVersion": 1,
  "minClientApiVersion": 1,
  "minClientVersion": "0.6.0",
  "features": {
    "teamMatting": true,
    "offsiteBackup": true,
    "auditAlerts": true
  },
  "projects": 0,
  "users": 1,
  "https": false
}
```

检查容器状态：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml ps
```

预期 `STATUS` 为 `Up` 或 `Up (healthy)`。

打开管理页：

```text
http://<服务器IP>:8788/admin
```

用 `CINELAB_ADMIN_NAME` 和 `CINELAB_ADMIN_PASSWORD` 登录。如果首次启动没有设置密码，使用日志中的 `initial admin password`。

### 3.7 防火墙

局域网访问：

```bash
sudo ufw allow 8788/tcp
```

公网反向代理：

```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

不要把 `8788` 开放到公网。反向代理场景建议：

```dotenv
CINELAB_BIND_ADDRESS=127.0.0.1
```

### 3.8 开机自启

`restart: unless-stopped` 已配置容器自动重启。确保 Docker 服务开机自启：

```bash
sudo systemctl enable docker
```

---

## 4. Windows

### 4.1 Windows + Docker Desktop

适用：单机试用、小团队、Windows 10/11。

步骤：

1. 安装 Docker Desktop，选择 WSL2 后端。
2. 启动 Docker Desktop，确认：

```powershell
docker version
docker compose version
```

3. 安装 Git for Windows，克隆源码：

```powershell
git clone https://github.com/LAUFLO/CineLab.git C:\CineLab
cd C:\CineLab
git fetch --tags
git checkout v0.7.0
```

4. 复制第 3.3 节的 `docker-compose.prod.yml` 到 `C:\CineLab`。
5. 创建 `C:\CineLab\.env.server`，把 `CINELAB_HOST_DATA_DIR` 改成 Windows 路径，例如：

```dotenv
CINELAB_HOST_DATA_DIR=C:/CineLab/data
CINELAB_PORT=8788
CINELAB_BIND_ADDRESS=0.0.0.0
CINELAB_ADMIN_NAME=admin
CINELAB_ADMIN_PASSWORD=replace-with-a-strong-password
CINELAB_BACKUP_KEY=replace-with-a-long-random-secret
TZ=Asia/Shanghai
```

6. 启动：

```powershell
cd C:\CineLab
docker compose --env-file .env.server -f docker-compose.prod.yml up -d --build
```

7. 验证：

```powershell
Invoke-RestMethod http://127.0.0.1:8788/healthz | ConvertTo-Json -Depth 5
```

8. 开放局域网防火墙：

```powershell
New-NetFirewallRule -DisplayName "CineLab Server 8788" -Direction Inbound -Protocol TCP -LocalPort 8788 -Action Allow
```

注意事项：

- Docker Desktop 依赖用户登录，不适合无人值守生产环境。
- 确保 Docker Desktop 的 WSL2 后端已启用。
- 数据目录使用 Windows 路径时，Compose 中建议用 `/`，例如 `C:/CineLab/data`。
- 如果 Docker Desktop 无法访问 C 盘，检查 Settings → Resources → File Sharing。

### 4.2 Windows + WSL2 + Docker Engine

适用：Windows 生产环境、需要常驻运行。

步骤：

1. 安装 WSL2 和 Ubuntu：

```powershell
wsl --install -d Ubuntu
wsl --set-default-version 2
```

2. 进入 Ubuntu，安装 Docker：

```bash
sudo apt update
sudo apt install -y git curl
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
```

3. 启用 systemd（编辑 `/etc/wsl.conf`）：

```ini
[boot]
systemd=true
```

4. 重启 WSL：

```powershell
wsl --shutdown
```

5. 重新进入 Ubuntu，确认 Docker：

```bash
docker version
docker compose version
```

6. 在 WSL 文件系统内部署（不要放在 `/mnt/c`，性能较差）：

```bash
sudo mkdir -p /opt/cinelab
sudo chown -R "$USER":"$USER" /opt/cinelab
git clone https://github.com/LAUFLO/CineLab.git /opt/cinelab/app
cd /opt/cinelab/app
git fetch --tags
git checkout v0.7.0
```

7. 按第 3.3、3.4 节创建 Compose 和 `.env.server`，数据目录使用 `/opt/cinelab/data`。
8. 启动并验证：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml up -d --build
curl -fsS http://127.0.0.1:8788/healthz
```

9. Windows 主机通常可以直接访问 `http://127.0.0.1:8788`。如果局域网其他机器无法访问，添加端口转发：

```powershell
netsh interface portproxy add v4tov4 listenport=8788 listenaddress=0.0.0.0 connectport=8788 connectaddress=127.0.0.1
New-NetFirewallRule -DisplayName "CineLab Server 8788" -Direction Inbound -Protocol TCP -LocalPort 8788 -Action Allow
```

10. 检查端口转发：

```powershell
netsh interface portproxy show v4tov4
```

如果仍然不通，把 `connectaddress` 换成 WSL 的 IP：

```bash
wsl hostname -I
```

WSL 重启后 IP 可能变化，需要重新配置端口转发。

注意：

- WSL 关闭后容器会停止，确保 Docker 服务在 WSL 内自动启动。
- Windows 重启后需要确认 WSL 和 Docker 已恢复。
- 不建议把数据目录放在 `/mnt/c`，文件锁和性能都可能出问题。

### 4.3 Windows 裸机 Node 22

适用：没有 Docker、需要直接运行 Node。

1. 安装 Node.js 22 LTS 和 Git。
2. 克隆并构建：

```powershell
git clone https://github.com/LAUFLO/CineLab.git C:\CineLab
cd C:\CineLab
corepack enable
corepack pnpm install --frozen-lockfile
corepack pnpm build:server
```

3. 设置环境变量并启动：

```powershell
$env:CINELAB_DATA_DIR = "C:\CineLab\data"
$env:CINELAB_SERVER_PORT = "8788"
$env:CINELAB_ADMIN_NAME = "admin"
$env:CINELAB_ADMIN_PASSWORD = "replace-with-a-strong-password"
$env:CINELAB_BACKUP_KEY = "replace-with-a-long-random-secret"
node out/server/index.cjs
```

4. 验证：

```powershell
Invoke-RestMethod http://127.0.0.1:8788/healthz | ConvertTo-Json -Depth 5
```

5. 常驻运行可使用 NSSM（第三方工具）或任务计划程序。NSSM 示例：

```powershell
nssm install CineLabServer "C:\Program Files\nodejs\node.exe" "C:\CineLab\out\server\index.cjs"
nssm set CineLabServer AppDirectory "C:\CineLab"
nssm set CineLabServer AppEnvironmentExtra "CINELAB_DATA_DIR=C:\CineLab\data" "CINELAB_SERVER_PORT=8788" "CINELAB_ADMIN_NAME=admin" "CINELAB_ADMIN_PASSWORD=replace-me" "CINELAB_BACKUP_KEY=replace-me"
nssm start CineLabServer
```

6. 确认服务：

```powershell
Get-Service CineLabServer
```

注意：

- NSSM 需要单独下载并确认来源。
- 裸机部署需要自己维护 Node 进程、日志轮转和开机自启。
- ffmpeg 默认使用 `node_modules/ffmpeg-static/ffmpeg`；如果缺失，设置 `CINELAB_FFMPEG_PATH`。

---

## 5. macOS

适用：本地测试、单人验证。不建议长期生产。

1. 安装 Docker Desktop：

```bash
brew install --cask docker
open -a Docker
```

2. 确认 Docker：

```bash
docker version
docker compose version
```

3. 克隆源码：

```bash
git clone https://github.com/LAUFLO/CineLab.git ~/CineLab
cd ~/CineLab
git fetch --tags
git checkout v0.7.0
```

4. 按第 3.3、3.4 节创建 Compose 和 `.env.server`，数据目录使用 `~/CineLab/data`。
5. 启动并验证：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml up -d --build
curl -fsS http://127.0.0.1:8788/healthz
```

6. 打开管理页：

```text
http://127.0.0.1:8788/admin
```

注意：

- Apple Silicon 可能遇到镜像架构差异；如构建失败，改用 x86_64 服务器或预构建镜像。
- Docker Desktop 睡眠后会暂停容器，不适合作为团队常驻服务器。
- macOS 防火墙可能拦截局域网访问，按系统提示放行。

---

## 6. NAS

### 6.1 NAS 通用规则

1. **不要在低端 ARM NAS 上构建镜像**：构建慢，ffmpeg / Node 依赖可能不兼容。
2. **本文不假设 Docker Hub 上已有公共 `cinelab/server` 镜像**。如果 NAS 无法拉取镜像，先在 PC 或 x86 服务器构建，再导入 NAS：

```bash
# 在构建机
docker build -f Dockerfile.server -t cinelab/server:0.7.0 .
docker save cinelab/server:0.7.0 -o cinelab-server-0.7.0.tar
```

把 `cinelab-server-0.7.0.tar` 上传到 NAS，然后：

```bash
sudo docker load -i /path/to/cinelab-server-0.7.0.tar
sudo docker images | grep cinelab
```

3. **必须挂载整个 `/data` 目录**，不要只挂载子目录。
4. **确认 UID / GID**：如果 Compose 使用 `user:`，先查询 NAS 用户：

```bash
id <用户名>
```

然后 `chown -R <UID>:<GID> <数据目录>`。如果容器以 root 运行，确保目录对 root 可写。
5. **关闭数据卷休眠**：NAS 休眠会导致容器和 WebSocket 断连；至少对 CineLab 数据卷关闭休眠。
6. **不要用 SMB / NFS 挂载作为 `/data`**：文件锁、rename、权限可能不稳定。
7. **开启 NAS 快照 / 备份**：作为内置备份之外的第二层保护。
8. **公网访问加反向代理**：不要把 NAS 的 `8788` 直接映射到公网。

### 6.2 Synology DSM 7 Container Manager

前置条件：

- DSM 7.2 或更高版本。
- 已安装 Container Manager。
- 已启用 SSH（仅部署时临时使用）。

步骤：

1. 在 File Station 创建共享文件夹：

```text
/volume1/docker/cinelab/data
```

2. 在构建机上构建并导出镜像（见 6.1），上传到 NAS：

```text
/volume1/docker/cinelab/cinelab-server-0.7.0.tar
```

3. SSH 登录 NAS，导入镜像：

```bash
sudo docker load -i /volume1/docker/cinelab/cinelab-server-0.7.0.tar
sudo docker images | grep cinelab
```

4. 在 Container Manager → 项目 → 新增，项目名称填 `cinelab`，路径选择 `/volume1/docker/cinelab`。
5. 选择“创建 docker-compose.yml”，粘贴：

```yaml
services:
  cinelab-server:
    image: cinelab/server:0.7.0
    container_name: cinelab-server
    ports:
      - "8788:8788"
    environment:
      - TZ=Asia/Shanghai
      - CINELAB_DATA_DIR=/data
      - CINELAB_ADMIN_NAME=admin
      - CINELAB_ADMIN_PASSWORD=replace-with-a-strong-password
      - CINELAB_BACKUP_KEY=replace-with-a-long-random-secret
    volumes:
      - /volume1/docker/cinelab/data:/data
    restart: unless-stopped
```

6. 启动项目，查看日志，确认：

```text
[cinelab-server] v0.1.0 listening on 0.0.0.0:8788 (HTTP)
```

7. 在 NAS 本机验证：

```bash
curl -fsS http://127.0.0.1:8788/healthz
```

8. 浏览器打开：

```text
http://<NAS_IP>:8788/admin
```

9. 如果需要局域网访问，在 DSM 防火墙中放行 `8788`；如果需要公网，使用反向代理并只开放 `443`。

注意事项：

- Container Manager 的 Project 可能使用 `docker compose` v2，不要添加过时的 `version:` 字段。
- 如果项目启动失败，查看 Container Manager 日志或 SSH 执行 `sudo docker logs cinelab-server`。
- 如果使用 `user:` 指定非 root，先 `chown` 数据目录。
- 低端 ARM 群晖不建议跑转码 / 渲染 / 抠像。

### 6.3 QNAP Container Station

前置条件：

- QNAP Container Station 3.x。
- 已启用 SSH（临时）。

步骤：

1. 创建数据目录：

```text
/share/Container/cinelab/data
```

2. 在构建机导出镜像，上传到 NAS，SSH 导入：

```bash
sudo docker load -i /share/Container/cinelab/cinelab-server-0.7.0.tar
```

3. 打开 Container Station → 应用程序 → 创建。
4. 粘贴 Compose：

```yaml
services:
  cinelab-server:
    image: cinelab/server:0.7.0
    container_name: cinelab-server
    ports:
      - "8788:8788"
    environment:
      - TZ=Asia/Shanghai
      - CINELAB_DATA_DIR=/data
      - CINELAB_ADMIN_NAME=admin
      - CINELAB_ADMIN_PASSWORD=replace-with-a-strong-password
      - CINELAB_BACKUP_KEY=replace-with-a-long-random-secret
    volumes:
      - /share/Container/cinelab/data:/data
    restart: unless-stopped
```

5. 启动并验证：

```bash
curl -fsS http://127.0.0.1:8788/healthz
```

6. 浏览器打开 `http://<QNAP_IP>:8788/admin`。

注意：

- 不同 QNAP 固件的 Container Station 入口名称略有差异，认准“应用程序 / Application”。
- 如果 Compose 解析失败，检查缩进和引号。
- QNAP 防火墙默认可能阻止局域网访问，按需放行。

### 6.4 TrueNAS SCALE

适用：TrueNAS SCALE 24.10+（Docker 版 Apps）。更早的 Kubernetes 版本入口不同，见文末说明。

步骤：

1. 创建数据集：

```text
/mnt/<pool>/apps/cinelab/data
```

2. 设置权限（TrueNAS Apps 常用 UID/GID 为 `568:568`，以实际为准）：

```bash
sudo mkdir -p /mnt/<pool>/apps/cinelab/data
sudo chown -R 568:568 /mnt/<pool>/apps/cinelab/data
```

3. 把镜像导入 TrueNAS（如果本地没有构建环境）：

```bash
sudo docker load -i /mnt/<pool>/apps/cinelab/cinelab-server-0.7.0.tar
```

4. Apps → Custom App → 选择 YAML / Compose，粘贴：

```yaml
services:
  cinelab-server:
    image: cinelab/server:0.7.0
    container_name: cinelab-server
    ports:
      - "8788:8788"
    environment:
      - TZ=Asia/Shanghai
      - CINELAB_DATA_DIR=/data
      - CINELAB_ADMIN_NAME=admin
      - CINELAB_ADMIN_PASSWORD=replace-with-a-strong-password
      - CINELAB_BACKUP_KEY=replace-with-a-long-random-secret
    volumes:
      - /mnt/<pool>/apps/cinelab/data:/data
    restart: unless-stopped
```

5. 启动并验证：

```bash
curl -fsS http://127.0.0.1:8788/healthz
```

注意：

- 如果 Custom App 拒绝 `container_name`，删除该字段。
- 如果 Apps 强制从远程仓库拉取镜像，先用 SSH 导入本地镜像，或直接用 SSH + `docker compose` 运行同一份 YAML。
- TrueNAS 的 Apps 用户和数据集 ACL 可能导致权限问题；必要时先用 root 运行验证，再收紧权限。
- TrueNAS SCALE 旧版本（Kubernetes Apps）使用“Launch Docker Image”，需要把端口、环境变量、存储逐项填入，不能直接粘贴 Compose。

### 6.5 Unraid

方式一：Docker UI

1. 打开 Docker → Add Container。
2. Repository 填 `cinelab/server:0.7.0`。
3. Network 选 Bridge。
4. Port 映射：`8788` → `8788`。
5. Path 映射：`/mnt/user/appdata/cinelab/data` → `/data`。
6. 环境变量：
   - `CINELAB_DATA_DIR=/data`
   - `CINELAB_ADMIN_NAME=admin`
   - `CINELAB_ADMIN_PASSWORD=...`
   - `CINELAB_BACKUP_KEY=...`
   - `TZ=Asia/Shanghai`
7. Apply，查看日志，验证 `/healthz`。

方式二：Compose Manager 插件

1. 安装 Compose Manager。
2. 新建 Stack，粘贴与 6.3 相同的 Compose，把数据路径改为 `/mnt/user/appdata/cinelab/data`。
3. 启动并验证。

注意：

- 如果 Docker UI 只接受远程仓库，先用 SSH `docker load` 导入本地镜像，或使用 Compose Manager。
- Unraid 数组未启动时容器可能无法访问数据；设置“Start after array”。
- 不要使用 `/mnt/user` 下的网络共享路径作为容器内部数据目录。
- 低功耗设备跑媒体任务会比较慢。

---

## 7. 裸机 Node 22

适用：没有 Docker、需要直接调试、特殊系统。

### 7.1 Linux 构建

```bash
sudo apt update
sudo apt install -y git curl
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo corepack enable
```

创建用户和目录：

```bash
sudo useradd --system --home /opt/cinelab --shell /usr/sbin/nologin cinelab
sudo mkdir -p /opt/cinelab
sudo chown -R cinelab:cinelab /opt/cinelab
sudo -u cinelab git clone https://github.com/LAUFLO/CineLab.git /opt/cinelab/app
cd /opt/cinelab/app
sudo -u cinelab git fetch --tags
sudo -u cinelab git checkout v0.7.0
sudo -u cinelab corepack pnpm install --frozen-lockfile
sudo -u cinelab corepack pnpm build:server
```

确认构建产物：

```bash
ls -l /opt/cinelab/app/out/server/index.cjs
```

### 7.2 systemd

创建 `/etc/cinelab/server.env`：

```dotenv
CINELAB_DATA_DIR=/opt/cinelab/data
CINELAB_SERVER_PORT=8788
CINELAB_HOST=127.0.0.1
CINELAB_ADMIN_NAME=admin
CINELAB_ADMIN_PASSWORD=replace-with-a-strong-password
CINELAB_BACKUP_KEY=replace-with-a-long-random-secret
```

设置权限：

```bash
sudo chmod 600 /etc/cinelab/server.env
sudo mkdir -p /opt/cinelab/data
sudo chown -R cinelab:cinelab /opt/cinelab
```

创建 `/etc/systemd/system/cinelab-server.service`：

```ini
[Unit]
Description=CineLab Server
After=network.target

[Service]
Type=simple
User=cinelab
Group=cinelab
WorkingDirectory=/opt/cinelab/app
EnvironmentFile=/etc/cinelab/server.env
ExecStart=/usr/bin/node /opt/cinelab/app/out/server/index.cjs
Restart=always
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

启动：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now cinelab-server
sudo systemctl status cinelab-server
```

查看日志：

```bash
sudo journalctl -u cinelab-server -f
```

验证：

```bash
curl -fsS http://127.0.0.1:8788/healthz
```

### 7.3 macOS 裸机（测试）

```bash
cd ~/CineLab
corepack pnpm install --frozen-lockfile
corepack pnpm build:server
CINELAB_DATA_DIR="$HOME/CineLab/data" \
CINELAB_ADMIN_NAME=admin \
CINELAB_ADMIN_PASSWORD='replace-me' \
node out/server/index.cjs
```

长期运行建议用 `launchd`，或直接使用 Docker / Linux 服务器。

### 7.4 运行时组件

裸机需要自己准备：

- ffmpeg：`ffmpeg -version`，或设置 `CINELAB_FFMPEG_PATH`。
- Whisper：`CINELAB_WHISPER_BIN`、`CINELAB_WHISPER_MODEL`。
- 抠像：`CINELAB_PYTHON`、`CINELAB_VISION_WORKER`、`CINELAB_VISION_MODELS`。
- 字体：`CINELAB_FONT_FILE`。

详见第 11 节。

---

## 8. HTTPS 与公网访问

### 8.1 方案选择

| 方案 | 适用 | 说明 |
|---|---|---|
| 内置 HTTPS | 单机、小团队、已有证书 | 设置 `CINELAB_TLS_CERT` / `CINELAB_TLS_KEY` |
| Caddy 反向代理 | 公网、自动证书 | 配置简单，自动 HTTPS |
| Nginx 反向代理 | 已有 Nginx | 需要手动配置 WebSocket 和大请求体 |
| Tailscale / ZeroTier | 私有组网 | 不暴露公网，最安全 |
| Cloudflare Tunnel | 临时公网演示 | 需要 Cloudflare 账号，注意访问控制 |

### 8.2 内置 HTTPS

把证书挂载到容器：

```yaml
volumes:
  - ${CINELAB_HOST_DATA_DIR:-./data}:/data
  - /etc/cinelab/certs:/certs:ro
environment:
  - CINELAB_TLS_CERT=/certs/fullchain.pem
  - CINELAB_TLS_KEY=/certs/privkey.pem
```

重启：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml up -d
```

验证：

```bash
curl -k https://127.0.0.1:8788/healthz
```

`/healthz` 的 `https` 应为 `true`。客户端地址使用 `https://<域名>:8788`。

注意：

- 证书和私钥必须同时提供。
- 证书域名必须与访问地址一致。
- 自签名证书只用于测试；客户端可能需要额外信任配置。

### 8.3 Caddy 反向代理

安装 Caddy 后，`/etc/caddy/Caddyfile`：

```caddyfile
team.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:8788
}
```

重载：

```bash
sudo systemctl reload caddy
```

验证：

```bash
curl -I https://team.example.com/healthz
```

Caddy 会自动处理 WebSocket 和证书。确保：

- DNS 的 A / AAAA 记录指向服务器。
- 服务器开放 `80` 和 `443`。
- CineLab 只监听 `127.0.0.1:8788`。

### 8.4 Nginx 反向代理

在 `http` 上下文添加：

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
```

站点配置：

```nginx
server {
    listen 80;
    server_name team.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name team.example.com;

    ssl_certificate     /etc/letsencrypt/live/team.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/team.example.com/privkey.pem;

    client_max_body_size 100m;

    location / {
        proxy_pass http://127.0.0.1:8788;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
}
```

检查并重载：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

验证：

```bash
curl -I https://team.example.com/healthz
```

注意：

- `client_max_body_size` 至少 `100m`，否则项目导入、片头会上传失败。
- WebSocket 必须带 `Upgrade` / `Connection` 头，否则实时协作会断。
- 如果使用 Cloudflare，确认 WebSocket 已启用，并注意上传大小限制。

### 8.5 私有组网

Tailscale：

1. 服务器和客户端安装 Tailscale。
2. 登录同一 tailnet。
3. 客户端添加服务器地址：`http://100.x.y.z:8788`。
4. 不需要公网 IP、域名或证书。

ZeroTier 类似。私有组网是团队内部使用的最安全方式。

### 8.6 Cloudflare Tunnel（临时演示）

```bash
cloudflared tunnel --url http://127.0.0.1:8788
```

注意：

- 这只适合临时演示，不建议长期作为生产入口。
- 需要配置 Access / 身份验证，避免任何人拿到地址就能访问。
- 确认 WebSocket 和大文件上传正常。

### 8.7 防火墙与绑定

反向代理场景：

```dotenv
CINELAB_BIND_ADDRESS=127.0.0.1
```

只开放：

```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

验证 `8788` 没有对公网开放：

```bash
sudo ss -lptn 'sport = :8788'
```

应显示 `127.0.0.1:8788`，而不是 `0.0.0.0:8788`。

---

## 9. 客户端接入

### 9.1 安装客户端

从 GitHub Releases 下载对应平台的 CineLab 客户端：

```text
https://github.com/LAUFLO/CineLab/releases/latest
```

客户端版本必须 `>= 0.6.0`，推荐 `0.7.0`。低于最低版本的客户端会只读，写请求返回 426。

### 9.2 添加服务器

1. 打开 CineLab。
2. 进入“设置 → 团队服务器”。
3. 填写：
   - 名称：例如 `工作室服务器`
   - 地址：`http://<服务器IP>:8788` 或 `https://team.example.com`
4. 点击“测试连接”，确认返回版本。
5. 点击“添加”。
6. 选中服务器，点击“连接”。

### 9.3 登录或注册

管理员：

- 用户名：`CINELAB_ADMIN_NAME`，默认 `admin`
- 密码：`CINELAB_ADMIN_PASSWORD`，或首次启动日志中的初始密码

普通成员：

1. 向管理员获取邀请码。
2. 在“设置 → 团队服务器”输入用户名、密码、邀请码。
3. 点击“用邀请码注册”。
4. 注册成功后登录。

### 9.4 打开团队项目

当前版本入口：

1. 打开项目中心。
2. 进入“团队项目”。
3. 选择服务器。
4. 点击“刷新”。
5. 打开目标项目。

打开后：

- Owner / Editor 可编辑。
- Viewer 只读。
- 独占租约模式下，同一项目同一时间只允许一个 Editor / Owner 保存。
- `concurrentEdit=true` 时，多端可同时编辑，服务端按画布 hash 返回 409，客户端做三方合并。
- 当前客户端版本若没有「允许同时编辑」开关，保持默认 `false` 即可；服务端支持该字段，后续 UI 会开放。

### 9.5 邀请成员协作

1. 管理员在管理页获取邀请码，或轮换邀请码。
2. 成员用邀请码注册。
3. Owner 在“项目中心 → 团队项目卡片 → 更多/成员”中设置角色：
   - `viewer`：只读
   - `editor`：可编辑
   - `owner`：可管理权限
4. 角色、同时编辑开关和成员移除通过 WebSocket 实时生效，通常 1–2 秒内更新，无需重新打开项目；项目中心/权限弹窗也提供「刷新权限」兜底。

### 9.6 双客户端验证

准备两台客户端 A / B：

1. A 登录 Owner，打开项目。
2. B 登录 Editor，打开同一项目。
3. 确认在线人数显示 2。
4. A 修改节点，B 应看到同步。
5. B 修改节点，A 应看到同步。
6. 确认光标、视口、名字标签可见。
7. 在评论中 `@` 对方，确认通知到达。
8. 关闭 B，A 的在线人数应回落。

### 9.7 版本兼容

- 客户端版本低于 `0.6.0`：只读，写请求返回 426 `client_outdated`。
- API 版本低于 `1`：写请求返回 426。
- 服务端重启后，会话 token 失效，客户端需要重新登录。
- 服务端 `/healthz.version` 是 `0.1.0`，不是客户端版本。

---

## 10. 首次启动配置

管理页地址：

```text
http://<服务器IP>:8788/admin
```

启用 HTTPS 后：

```text
https://team.example.com/admin
```

### 10.1 管理员账号与初始密码

服务端首次启动时：

- 如果 `CINELAB_ADMIN_PASSWORD` 已设置，且还没有管理员，则用它创建管理员。
- 如果没有设置，且还没有管理员，则随机生成密码并打印到日志。
- 如果已经存在管理员，`CINELAB_ADMIN_PASSWORD` 不会修改已有密码。

重要：

- 首次启动日志可能包含明文初始密码和邀请码。
- 登录后立即在管理页重置管理员密码，或使用强密码后重新部署。
- 在管理页重置自己的密码会立即吊销当前会话，需要用新密码重新登录。
- 限制日志访问权限，不要把日志贴到公开渠道。
- 修改 `CINELAB_ADMIN_PASSWORD` 环境变量不会自动修改已有管理员密码。

### 10.2 轮换邀请码

1. 管理页找到“邀请码”。
2. 点击“轮换”。
3. 把新邀请码发给成员。
4. 旧邀请码立即失效。

邀请码也保存在：

```text
data/config/invite.json
```

### 10.3 存储与备份策略

管理页“存储与备份策略”可设置：

- 团队资产库配额（GB，0 表示不限）。
- 配额预警百分比（0 表示关闭）。
- 自动备份开关。
- 备份间隔（小时）。
- 备份保留份数。

默认值：

```text
storageQuotaBytes = 0
quotaAlertPercent = 80
backupEnabled = true
backupIntervalHours = 24
backupRetention = 7
```

建议：

- 首次部署后立即创建一份手动备份。
- 至少保留 7 份，重要团队保留 14–30 份。
- 配额按磁盘容量设置，不要占满系统盘。

### 10.4 S3 异地备份

管理页填写：

- Endpoint：例如 `https://s3.example.com`
- Region：例如 `us-east-1`
- Bucket
- Key Prefix：例如 `cinelab-backups`
- Access Key Env：默认 `CINELAB_S3_ACCESS_KEY`
- Secret Key Env：默认 `CINELAB_S3_SECRET_KEY`
- Path-style：兼容 MinIO 等自建 S3 时通常开启
- 启用异地备份

然后在 `.env.server` 或 Compose 中设置对应环境变量，重启服务端。

验证：

1. 管理页点击“立即备份”。
2. 刷新“异地备份”列表。
3. 确认出现 `prefix/<backup-id>.zip`。
4. 不要只看“已启用”，必须看到对象才算成功。

常见状态：

- `disabled`：未启用。
- `endpoint_missing`：Endpoint 为空。
- `bucket_missing`：Bucket 为空。
- `credentials_missing`：Access / Secret 环境变量未设置或为空。

### 10.5 团队品牌

管理页“团队品牌”可设置：

- 水印文字（最多 80 字符）。
- 水印位置：左上、右上、左下、右下。
- 水印不透明度：0–1，0 表示不显示。
- 片头 MP4 上传/移除。

片头保存到：

```text
data/branding/intro.mp4
```

注意：

- 内置备份不包含 `data/branding/`，升级或迁移前请额外备份整个 `data/`。
- 水印需要可用字体；Docker slim 镜像可能没有中文字体，需挂载字体并设置 `CINELAB_FONT_FILE`。
- 片头按时间线分辨率缩放补边后拼接。

### 10.6 成员管理

管理页“成员”可：

- 查看成员列表、状态、创建时间。
- 禁用 / 启用账号。
- 重置成员密码。
- 禁用账号会立即吊销会话。

注意：

- 重置密码会立即吊销该用户已有会话，需要重新登录。
- 管理员账号也在成员列表中；重置自己的管理员密码后，当前管理页会话会失效，需要用新密码重新登录。

### 10.7 项目管理

管理页“项目”可：

- 查看项目名、ID、画布数、大小、更新时间。
- 删除项目（移入 `data/trash/`）。

注意：

- 删除前先备份。
- 删除操作仅 Owner / admin 可执行。
- 项目扫描只在服务端启动时执行；手动复制项目目录后需要重启容器，或通过客户端新建/导入。

---

## 11. 运行时组件

### 11.1 ffmpeg

Docker 镜像已内置：

```text
/app/bin/ffmpeg
```

并设置：

```text
CINELAB_FFMPEG_PATH=/app/bin/ffmpeg
```

验证：

```bash
docker exec cinelab-server /app/bin/ffmpeg -version
```

裸机：

```bash
ffmpeg -version
```

如果不在 PATH，设置：

```dotenv
CINELAB_FFMPEG_PATH=/usr/bin/ffmpeg
```

用途：抽帧、转码、时间线渲染、转写音频提取、抠像视频处理。

### 11.2 Whisper 转写

服务端不内置 Whisper 模型。需要准备：

- `whisper-cli` 可执行文件。
- ggml 模型文件，例如 `ggml-large-v3-turbo-q5_0.bin`。

Docker 挂载示例：

```yaml
volumes:
  - ${CINELAB_HOST_DATA_DIR:-./data}:/data
  - /opt/cinelab/components:/components:ro
environment:
  - CINELAB_WHISPER_BIN=/components/whisper-runtime/whisper-cli
  - CINELAB_WHISPER_MODEL=/components/whisper-model-base/ggml-large-v3-turbo-q5_0.bin
```

注意：

- `whisper-cli` 必须有可执行权限。
- 模型文件较大，确保磁盘空间。
- 未配置时，转写任务返回失败，不影响其他媒体功能。

自动探测路径：

```text
%APPDATA%/cinelab/components
$XDG_CONFIG_HOME/cinelab/components
~/.config/cinelab/components
<当前工作目录>/components
```

### 11.3 抠像运行时

需要：

- Python 运行时。
- `resources/vision-worker/worker.py`。
- RVM / LaMa 模型目录。

Docker 挂载示例：

```yaml
volumes:
  - ${CINELAB_HOST_DATA_DIR:-./data}:/data
  - /opt/cinelab/components:/components:ro
  - /opt/cinelab/app/resources/vision-worker:/app/resources/vision-worker:ro
environment:
  - CINELAB_PYTHON=/components/depth-runtime/python/bin/python3
  - CINELAB_VISION_WORKER=/app/resources/vision-worker/worker.py
  - CINELAB_VISION_MODELS=/components/vision-models/models
```

注意：

- Python 运行时必须与容器架构一致（x86_64 / arm64）。
- 模型目录必须包含 worker 需要的文件。
- 视频抠像最长 10 秒，长边缩放到 480。
- 未配置时，抠像任务返回失败，不影响其他功能。

### 11.4 字体与水印

水印字体优先级：

1. `CINELAB_FONT_FILE`
2. Windows `arial.ttf` / `segoeui.ttf`
3. `/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf`
4. `/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc`
5. macOS `Arial.ttf`

Docker 挂载中文字体：

```yaml
volumes:
  - /usr/share/fonts:/usr/share/fonts:ro
environment:
  - CINELAB_FONT_FILE=/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc
```

如果找不到字体，水印会被跳过，不会导致渲染失败。

### 11.5 功能开关

`CINELAB_FEATURES` 支持：

```text
teamMatting
offsiteBackup
auditAlerts
```

示例：

```dotenv
CINELAB_FEATURES=-teamMatting,offsiteBackup=0,+auditAlerts
```

含义：

- `-teamMatting`：关闭抠像。
- `offsiteBackup=0`：关闭异地备份。
- `+auditAlerts`：开启审计告警。

验证：

```bash
curl -fsS http://127.0.0.1:8788/api/features
```

注意：

- 开关只影响服务端能力，不影响客户端界面显示。
- 关闭 `teamMatting` 后，`kind=matte` 返回 503 `feature_disabled`。

---

## 12. 备份、恢复、升级、回滚

### 12.1 内置备份覆盖范围

内置备份包含：

```text
projects/
trash/
library/
collab/
config/
notifications.json
audit.jsonl
```

不包含：

```text
branding/
logs/
backups/ 本身
```

因此：

- 只靠内置备份，迁移后可能丢失 `data/branding/intro.mp4`。
- 升级、迁移、重装前，建议额外备份整个 `data/` 目录。
- 备份文件在 `data/backups/<id>/`，包含 `manifest.json`。

### 12.2 全量数据目录备份（推荐）

停止服务后备份：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml stop
sudo tar -czf /opt/cinelab/cinelab-data-$(date +%Y%m%d-%H%M%S).tar.gz -C /opt/cinelab data
docker compose --env-file .env.server -f docker-compose.prod.yml start
```

Windows：

```powershell
docker compose --env-file .env.server -f docker-compose.prod.yml stop
Compress-Archive -Path C:\CineLab\data -DestinationPath C:\CineLab\cinelab-data-$(Get-Date -Format yyyyMMdd-HHmmss).zip
docker compose --env-file .env.server -f docker-compose.prod.yml start
```

建议把备份复制到另一块磁盘或 NAS，不要只留在同一台服务器。

### 12.3 立即创建内置备份

管理页“备份 → 立即备份”。

或 API：

```bash
TOKEN=$(curl -s -X POST http://127.0.0.1:8788/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"name":"admin","password":"<密码>"}' | jq -r .token)

curl -s -X POST http://127.0.0.1:8788/api/admin/backups \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"reason":"manual"}'
```

没有 `jq` 时，使用管理页操作即可。

### 12.4 备份加密

设置：

```dotenv
CINELAB_BACKUP_KEY=replace-with-a-long-random-secret
```

行为：

- 备份文件使用 AES-256-GCM 加密，文件头为 `CLB1`。
- `manifest.json` 保持可读。
- 恢复时必须提供同一密钥。
- 密钥丢失，加密备份无法恢复。

建议：

- 首次创建备份前就设置密钥。
- 把密钥保存在离线密码管理器。
- 更换密钥后，旧备份仍需旧密钥恢复。

### 12.5 异地备份

配置见 10.4。验证步骤：

1. 管理页“立即备份”。
2. 刷新“异地备份”。
3. 确认对象出现。
4. 用异地备份做一次恢复演练。

注意：

- S3 凭证只通过环境变量提供，不写入 `server.json`。
- 管理页只保存环境变量名，不保存密钥本身。
- 如果使用 MinIO，通常开启 Path-style。
- 服务器时间不准确会导致 S3 签名失败。

### 12.6 恢复

管理页“备份 → 恢复”：

1. 选择本地备份或异地备份。
2. 确认恢复。
3. 服务端会自动创建 `before-restore` 备份。
4. 恢复完成后重启服务端。

重启：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml restart
```

注意：

- 恢复会覆盖当前数据。
- 恢复加密备份时必须提供同一 `CINELAB_BACKUP_KEY`。
- 恢复后建议重新登录，并检查项目、成员、资产库。
- 会话 token 存在内存中，重启后失效。

### 12.7 升级（源码 + Docker Compose）

前提：

- 在源码目录执行。
- 已安装 Node / pnpm（用于运行升级脚本）。
- 已设置 `CINELAB_ADMIN_PASSWORD`，用于创建 pre-upgrade 备份。
- 已确认 `--url` 指向正确地址。

步骤：

```bash
cd /opt/cinelab/app
git fetch --tags
git checkout v0.7.0

# 关键：升级脚本不会读取 --env-file，必须先导出变量
set -a
. ./.env.server
set +a

CINELAB_ADMIN_PASSWORD='<管理员密码>' \
corepack pnpm server:upgrade \
  --tag 0.7.0 \
  --previous 0.6.2 \
  --compose docker-compose.prod.yml \
  --url http://127.0.0.1:8788
```

脚本行为：

1. 登录管理 API。
2. 创建 `pre-upgrade` 备份。
3. 用新 tag 执行 `docker compose up -d --build`。
4. 轮询 `/healthz`。
5. 健康检查失败时自动切回 `--previous` tag。

注意：

- `--dry-run` 只跳过 Docker 命令，仍会调用管理 API 创建 pre-upgrade 备份，不是完全无副作用的演练。
- 如果使用反向代理或 HTTPS，`--url` 要写实际地址。
- 如果 Compose 文件名不是默认的 `docker-compose.team.yml`，用 `--compose` 指定；生产环境应传 `docker-compose.prod.yml`。
- 升级脚本内部直接执行 `docker compose -f <compose> up -d --build`，不会带 `--env-file`。必须先 `set -a; . ./.env.server; set +a`，否则宿主机数据目录会退回默认值。
- 升级前仍然建议额外备份整个 `data/`。

### 12.8 回滚

```bash
cd /opt/cinelab/app
set -a
. ./.env.server
set +a
corepack pnpm server:rollback --tag 0.6.2 --compose docker-compose.prod.yml
```

或手动：

```bash
CINELAB_SERVER_TAG=0.6.2 docker compose --env-file .env.server -f docker-compose.prod.yml up -d --build
curl -fsS http://127.0.0.1:8788/healthz
```

注意：

- 回滚不会自动回滚数据；如果新版本已经写入数据，回滚前先备份。
- 数据库/JSON 结构如有变更，回滚可能需要同时恢复备份。

### 12.9 镜像导入式升级（NAS / 无源码）

1. 在构建机构建新镜像：

```bash
git checkout v0.7.0
docker build -f Dockerfile.server -t cinelab/server:0.7.0 .
docker save cinelab/server:0.7.0 -o cinelab-server-0.7.0.tar
```

2. 上传到 NAS，导入：

```bash
sudo docker load -i /path/to/cinelab-server-0.7.0.tar
```

3. 修改 Compose 中的 image tag：

```yaml
image: cinelab/server:0.7.0
```

4. 重建：

```bash
sudo docker compose up -d
```

5. 验证 `/healthz`。
6. 失败时把 tag 改回旧版本，重建。

### 12.10 迁移到新服务器

1. 旧服务器停止写入：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml stop
```

2. 备份整个 `data/` 和 `.env.server`。
3. 把数据复制到新服务器同一路径。
4. 在新服务器安装 Docker / Compose。
5. 复制 Compose 和 `.env.server`，确认 `CINELAB_HOST_DATA_DIR` 指向新路径。
6. 启动：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml up -d
```

7. 验证 `/healthz`、管理页、客户端。
8. 更新 DNS / 客户端地址。
9. 观察 24 小时后再下线旧服务器。

---

## 13. 验收清单

逐项执行并记录结果。

| # | 检查项 | 命令 / 操作 | 预期 |
|---|---|---|---|
| 1 | 容器运行 | `docker compose ... ps` | `Up` 或 `Up (healthy)` |
| 2 | 健康检查 | `curl -fsS http://127.0.0.1:8788/healthz` | `ok: true` |
| 3 | API 版本 | 查看 `/healthz` | `apiVersion: 1` |
| 4 | 最低客户端 | 查看 `/healthz` | `minClientVersion: "0.6.0"` |
| 5 | HTTPS 状态 | 查看 `/healthz.https` | 与部署方式一致 |
| 6 | 管理页 | 打开 `/admin` | 登录页正常 |
| 7 | 管理员登录 | 使用管理员账号 | 进入概览 |
| 8 | 项目/成员统计 | 概览页 | 数字与实际一致 |
| 9 | 邀请码 | 管理页邀请码 | 可查看、可轮换 |
| 10 | 客户端测试连接 | 设置 → 团队服务器 → 测试连接 | 返回版本 |
| 11 | 客户端登录 | 管理员或邀请码注册 | 成功 |
| 12 | 打开项目 | 团队项目 → 刷新 → 打开 | 画布正常 |
| 13 | 保存画布 | 修改节点并保存 | 服务端磁盘更新 |
| 14 | 重启持久化 | 重启容器后重新打开 | 项目仍在 |
| 15 | Viewer 只读 | 用 Viewer 打开 | 不可编辑 |
| 16 | Editor 编辑 | Owner 设置 Editor 后等待 1–2 秒 | 无需重开即可编辑 |
| 17 | 双端协作 | A/B 同时打开 | 在线人数 2，节点同步 |
| 18 | 光标/视口 | 移动指针和视口 | 对端可见 |
| 19 | 评论 @ | 评论中 @ 成员 | 对方收到通知 |
| 20 | 团队资产 | 上传/下载/加到画布 | 正常 |
| 21 | 媒体任务 | 抽帧/转码 | 完成并可下载 |
| 22 | 转写 | 配置 Whisper 后测试 | 输出 SRT |
| 23 | 抠像 | 配置运行时后测试 | 输出透明 PNG/WebM |
| 24 | 手动备份 | 管理页立即备份 | 生成备份记录 |
| 25 | 备份恢复 | 恢复并重启 | 数据回到备份时 |
| 26 | 异地备份 | 启用 S3 后备份 | 对象出现在列表 |
| 27 | 审计 | 管理页审计日志 | 有操作记录 |
| 28 | 登录限流 | 连续失败 20 次 | 返回 429 |
| 29 | HTTPS | `curl -I https://.../healthz` | 200，HSTS |
| 30 | 安全 | `ss -lptn` | 8788 未对公网开放 |

最终报告模板：

```text
CineLab Server 部署验收

访问地址：
管理页：
数据目录：
备份位置：
镜像版本：
服务端版本：
API 版本：

| 检查项 | 结果 | 证据 |
|---|---|---|
| 健康检查 | 通过 | ... |
| 管理页登录 | 通过 | ... |
| 客户端连接 | 通过 | ... |
| 项目打开 | 通过 | ... |
| 双端协作 | 通过 | ... |
| 备份 | 通过 | ... |
| HTTPS | 通过 | ... |

未通过项：
下一步：
```

不要在报告中写密码、Token、密钥。

---

## 14. 故障排查

### 14.1 Docker / 容器

**症状：`docker: command not found`**

- 检查是否安装 Docker。
- Linux：`sudo systemctl status docker`。
- Windows：启动 Docker Desktop。
- 重新登录 shell，使 `docker` 组权限生效。

**症状：`permission denied while trying to connect to the Docker daemon socket`**

```bash
sudo usermod -aG docker "$USER"
newgrp docker
```

或临时使用 `sudo docker ...`。

**症状：端口已被占用**

Linux：

```bash
sudo ss -lptn 'sport = :8788'
```

Windows：

```powershell
Get-NetTCPConnection -LocalPort 8788 -ErrorAction SilentlyContinue
```

处理：

- 停止占用进程，或修改 `CINELAB_PORT` 为其他宿主机端口。
- 不要修改容器内部端口，除非同时修改 Compose 映射和健康检查。

**症状：容器启动后反复重启**

```bash
docker logs --tail 200 cinelab-server
```

常见原因：

- 数据目录不可写。
- 环境变量格式错误。
- 端口冲突。
- 镜像架构不匹配。
- 磁盘满。

**症状：容器重建后数据丢失**

原因：只挂载了部分数据子目录，其他数据留在容器可写层。

处理：

1. 不要立即删除旧容器。
2. 尝试恢复：

```bash
docker cp cinelab-server:/data ./data-recovered
```

3. 停止容器，把 `data-recovered` 合并到宿主机 `data/`。
4. 修改 Compose 为完整挂载：

```yaml
volumes:
  - /opt/cinelab/data:/data
```

5. 重新启动并验证。
6. 以后升级前备份整个 `data/`。

### 14.2 网络与健康检查

**症状：`curl: (7) Failed to connect`**

检查：

```bash
docker compose ... ps
docker logs cinelab-server
sudo ss -lptn 'sport = :8788'
```

处理：

- 容器未启动。
- 端口映射错误。
- 绑定地址是 `127.0.0.1`，但从其他机器访问。
- 防火墙拦截。

**症状：`/healthz` 返回 404**

- 确认访问的是 `http://host:8788/healthz`，不是 `/api/healthz`。
- 确认没有被反向代理重写到其他路径。

**症状：HTTPS 访问失败，HTTP 正常**

- 确认 `CINELAB_TLS_CERT` / `CINELAB_TLS_KEY` 同时设置。
- 确认证书和私钥路径在容器内存在。
- 确认访问的是 `https://`。
- 自签名证书使用 `curl -k` 测试。

### 14.3 管理员与登录

**症状：管理页登录失败**

- 确认用户名是 `CINELAB_ADMIN_NAME`，默认 `admin`。
- 确认密码是首次启动日志中的密码，或你设置的环境变量密码。
- 修改 `CINELAB_ADMIN_PASSWORD` 不会修改已存在管理员密码。
- 如果忘记密码，见 14.10。

**症状：邀请码无效**

- 邀请码可能已被轮换。
- 从管理页获取最新邀请码。
- 确认注册时没有多余空格。
- 确认服务端已重启并加载最新 `invite.json`。

**症状：登录限流 429**

- 同一 IP 10 分钟内失败 20 次会触发。
- 等待 10 分钟，或从其他 IP 登录。
- 成功登录会清零。

**症状：客户端 401**

- 服务端重启后会话 token 失效，重新登录。
- Token 过期或被禁用账号吊销。
- 检查客户端服务器地址是否指向正确实例。

**症状：客户端 426 `client_outdated`**

- 客户端版本低于 `0.6.0`。
- 升级客户端到 `0.7.0`。
- 确认请求头 `X-CineLab-Api-Version: 1`。

### 14.4 客户端与 WebSocket

**症状：客户端能登录，但项目列表为空**

- 确认项目在 `data/projects/` 下，且目录以 `.cinelab` 结尾。
- 确认目录内有 `project.json`。
- 服务端只在启动时扫描项目；重启容器。
- 确认当前账号有项目可见权限。

**症状：打开项目只读**

- 当前账号是 Viewer。
- 独占租约被其他成员持有。
- 客户端版本过低。
- 项目被删除或成员被移除。
- 服务器离线。
- 后续版本会提供更细的只读原因提示。

**症状：实时协作不更新**

- 检查 WebSocket 是否被反向代理拦截。
- Nginx 必须配置 `Upgrade` / `Connection`。
- 检查 `proxy_read_timeout`，建议 600s。
- 浏览器管理页正常不代表 WebSocket 正常；用客户端验证。
- 服务器防火墙需允许 WebSocket 经过同一端口。

**症状：评论 @ 没有通知**

- 确认被提及成员在线或稍后重新打开项目。
- 确认 `notifications.json` 可写。
- 检查 WebSocket 是否连接。
- 检查通知角标是否需要刷新。

**症状：多人同时编辑冲突**

- 默认 `concurrentEdit=false`，同一时间只允许一个 Editor / Owner 保存。
- 开启 `concurrentEdit=true` 后，多端可同时编辑，冲突时客户端做三方合并。
- 如果冲突频繁，检查网络延迟和保存频率。

### 14.5 反向代理与 HTTPS

**症状：502 Bad Gateway**

- 后端未启动：`docker ps`。
- 代理地址错误：应为 `127.0.0.1:8788`。
- 容器绑定到 `127.0.0.1`，代理在另一台机器：改为内网地址或放到同一台机器。
- 防火墙拦截。

**症状：413 Request Entity Too Large**

- Nginx 增加：

```nginx
client_max_body_size 100m;
```

- 检查 Cloudflare 等上游的请求体限制。
- 项目导入客户端上限约 45MB，单文件 20MB；服务端硬上限 80MB。

**症状：WebSocket 连接失败 / 实时协作断开**

Nginx 必须包含：

```nginx
proxy_http_version 1.1;
proxy_set_header Upgrade $http_upgrade;
proxy_set_header Connection $connection_upgrade;
```

并定义 `map`。Caddy 默认支持 WebSocket。

**症状：HTTPS 证书错误**

```bash
curl -vI https://team.example.com/healthz
```

检查：

- 证书域名是否匹配。
- 证书是否过期。
- 证书链是否完整。
- 服务器时间是否准确。
- 是否被上游代理替换证书。

**症状：HSTS 导致无法回退 HTTP**

- 浏览器会记住 HSTS。
- 测试阶段不要长期使用 HSTS。
- 回退时清理浏览器 HSTS 设置，或使用新域名。

### 14.6 NAS 与权限

**症状：Permission denied / EACCES**

- 检查数据目录权限：

```bash
ls -ld /path/to/data
```

- 如果容器使用 `user:`，确保 UID/GID 匹配：

```bash
id <用户名>
sudo chown -R <UID>:<GID> /path/to/data
```

- 如果容器以 root 运行，确保目录对 root 可写。
- 检查 NAS ACL，不只检查 Linux 权限。

**症状：NAS 休眠后连接断开**

- 对 CineLab 数据卷关闭硬盘休眠。
- 或接受休眠后首次访问的延迟。
- 监控 NAS 日志，确认不是网络断连。

**症状：NAS 上构建镜像失败**

- 不要在低端 ARM NAS 上构建。
- 在 x86 PC/服务器构建，`docker save` 后导入。
- 确认镜像架构与 NAS 一致。

**症状：SMB/NFS 数据目录异常**

- 改用 NAS 本地卷。
- 不要用网络共享作为 `/data`。
- 文件锁、rename、权限可能导致 JSON 写入失败。

### 14.7 媒体运行时

**症状：抽帧/转码失败，提示 ffmpeg 缺失**

Docker：

```bash
docker exec cinelab-server /app/bin/ffmpeg -version
```

裸机：

```bash
ffmpeg -version
```

处理：

- 设置 `CINELAB_FFMPEG_PATH`。
- 确认二进制有执行权限。
- 确认架构匹配。

**症状：转写失败 `whisper_runtime_missing` / `whisper_model_missing`**

- 设置 `CINELAB_WHISPER_BIN` 和 `CINELAB_WHISPER_MODEL`。
- 确认文件存在且可执行。
- Docker 中确认已挂载到容器内路径。
- 检查模型文件名是否与代码期望一致。

**症状：抠像失败 `matting_runtime_missing`**

- 设置 `CINELAB_PYTHON`、`CINELAB_VISION_WORKER`、`CINELAB_VISION_MODELS`。
- 确认 Python 能运行：

```bash
/components/depth-runtime/python/bin/python3 --version
```

- 确认 worker 和模型路径存在。
- 确认架构一致。

**症状：水印不显示**

- 设置 `CINELAB_FONT_FILE`。
- 挂载中文字体。
- 确认字体路径在容器内存在。
- 水印文字为空或不透明度为 0 时不会显示。

### 14.8 备份、S3、磁盘

**症状：备份失败**

- 检查 `data/backups/` 权限和磁盘空间。
- 检查 `CINELAB_BACKUP_KEY` 是否设置。
- 查看服务端日志。
- 确认备份目录没有被其他进程占用。

**症状：恢复失败 `backup_key_required`**

- 恢复加密备份必须提供同一 `CINELAB_BACKUP_KEY`。
- 密钥丢失无法恢复，只能使用未加密备份或全量数据副本。

**症状：S3 异地备份未就绪**

检查管理页状态：

- `disabled`：未启用。
- `endpoint_missing`：Endpoint 为空。
- `bucket_missing`：Bucket 为空。
- `credentials_missing`：环境变量未设置。

检查：

```bash
docker exec cinelab-server printenv | grep CINELAB_S3
```

不要输出完整密钥；只看是否存在。

**症状：S3 上传失败**

- 检查 Endpoint、Region、Bucket。
- MinIO 通常需要 Path-style。
- 检查 Access / Secret 环境变量名是否与管理页一致。
- 检查服务器时间。
- 检查 TLS 证书。
- 查看服务端日志中的 S3 错误。

**症状：磁盘满**

```bash
df -h
du -sh data/*
```

处理：

- 清理旧备份（保留必要份数）。
- 扩容磁盘。
- 设置团队资产库配额。
- 清理 `data/trash/`（确认后）。
- 不要把系统盘占满。

### 14.9 项目与数据

**症状：项目不显示**

- 确认目录以 `.cinelab` 结尾。
- 确认有 `project.json`。
- 重启服务端触发扫描。
- 检查 `data/projects/` 权限。
- 检查服务端日志是否跳过损坏项目。

**症状：项目打开报错**

- 检查 `project.json` 是否合法 JSON。
- 检查画布/时间线文档是否存在。
- 从备份恢复。
- 查看服务端日志。

**症状：团队资产丢失**

- 检查 `data/library/` 是否完整挂载。
- 检查是否只挂载了 `data/projects`。
- 从备份恢复 `library/`。
- 检查资产是否被引用计数保护误删。

**症状：评论/任务丢失**

- 检查 `data/collab/` 是否完整挂载。
- 从备份恢复。
- 检查 `notifications.json`。

### 14.10 紧急：管理员密码丢失

前提：你能访问服务器文件系统，并已备份数据。

步骤：

1. 停止服务：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml stop
```

2. 备份配置：

```bash
cp data/config/users.json data/config/users.json.bak-$(date +%Y%m%d-%H%M%S)
```

3. 编辑 `data/config/users.json`，删除 `role` 为 `admin` 的用户条目。保持 JSON 合法，`users` 数组结构不变。
4. 在 `.env.server` 设置新的 `CINELAB_ADMIN_PASSWORD`。
5. 启动：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml up -d
```

6. 查看日志，确认创建了新的管理员。
7. 用新密码登录，立即重置密码并轮换邀请码。

注意：

- 删除管理员条目会改变用户 ID；admin 角色对所有项目视为 Owner，一般不影响项目访问。
- 操作前必须备份 `users.json` 和整个 `data/`。
- 如果还有其他管理员账号，优先用其他管理员重置密码，不要删除用户。

### 14.11 紧急：容器被删除 / 数据目录为空

1. 停止所有相关容器，避免继续写入。
2. 检查是否有备份：

```bash
ls -lah data/backups
ls -lah /path/to/backup
```

3. 如果旧容器还在：

```bash
docker cp cinelab-server:/data ./data-recovered
```

4. 恢复最近备份。
5. 修复 Compose 挂载为整个 `data/`。
6. 启动并验证。
7. 复盘：确认备份策略、监控、升级流程。

---

## 15. 安全加固

### 15.1 必做

- [ ] 修改默认管理员密码，使用至少 12 位强密码。
- [ ] 注册完成后轮换邀请码。
- [ ] 公网只开放 443，8788 只监听内网或 `127.0.0.1`。
- [ ] 启用 HTTPS，禁用公网 HTTP。
- [ ] 设置 `CINELAB_BACKUP_KEY`，并离线保存。
- [ ] `.env.server` 权限设为 `600`。
- [ ] 不把密钥提交到 Git。
- [ ] 定期升级 Docker、Node、CineLab Server。
- [ ] 定期做备份恢复演练。
- [ ] 监控磁盘、备份、登录失败和审计日志。

### 15.2 建议

- [ ] 使用 Tailscale / ZeroTier 私有组网，减少公网暴露。
- [ ] 管理页限制在 VPN / 内网。
- [ ] 反向代理增加 IP 允许列表或 Cloudflare Access。
- [ ] 容器使用非 root 用户运行（需要调整数据目录权限）。
- [ ] 只挂载必要目录，证书只读挂载。
- [ ] 关闭不需要的功能开关（如 `teamMatting`）。
- [ ] 定期检查 `data/audit.jsonl`。
- [ ] 为 NAS 数据卷开启快照。
- [ ] 设置配额预警，避免磁盘被占满。
- [ ] 保留至少一份异地/离线备份。

### 15.3 不要做

- 不要把 `8788` 直接映射到公网。
- 不要在 HTTP 下传输密码。
- 不要把 `.env.server`、证书私钥、S3 密钥提交到仓库。
- 不要使用弱密码或默认邀请码长期不换。
- 不要在没有备份的情况下执行 `docker compose down -v`。
- 不要把数据目录放在不可靠的 SMB/NFS 挂载上。
- 不要在低端 ARM NAS 上跑媒体任务。

---

## 16. 卸载与迁移

### 16.1 停止服务

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml stop
```

### 16.2 备份数据

```bash
sudo tar -czf cinelab-data-final-$(date +%Y%m%d-%H%M%S).tar.gz -C /opt/cinelab data
```

同时备份：

- `.env.server`
- Compose 文件
- TLS 证书（如果使用内置 HTTPS）
- S3 配置说明
- `CINELAB_BACKUP_KEY`（离线保存）

### 16.3 删除容器和镜像

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml down
docker rmi cinelab/server:0.7.0
```

注意：

- 本项目使用 bind mount，不是命名卷；`down` 不会删除 `data/`。
- 不要执行 `docker compose down -v`，除非你确认没有需要保留的命名卷。
- 删除 `data/` 前必须确认备份可用。

### 16.4 迁移到新服务器

1. 在新服务器安装 Docker / Compose。
2. 复制 `data/` 到新服务器。
3. 复制 Compose 和 `.env.server`。
4. 修改 `CINELAB_HOST_DATA_DIR`。
5. 启动并验证。
6. 更新 DNS / 客户端地址。
7. 观察 24 小时后再下线旧服务器。

### 16.5 彻底清理

只有在确认不再需要数据时：

```bash
docker compose --env-file .env.server -f docker-compose.prod.yml down
sudo rm -rf /opt/cinelab/data
```

执行前：

- 确认备份已复制到其他位置。
- 确认没有其他人仍在使用该服务器。
- 确认域名/端口已切换。

---

## 17. 附录

### 17.1 环境变量总表

| 变量 | 默认值 | 作用 |
|---|---|---|
| `CINELAB_HOST` | `0.0.0.0` | 监听地址 |
| `CINELAB_SERVER_PORT` | `8788` | 容器内 HTTP / HTTPS 端口 |
| `CINELAB_DATA_DIR` | `./data` | 数据目录；容器内固定 `/data` |
| `CINELAB_ADMIN_NAME` | `admin` | 首次启动管理员用户名 |
| `CINELAB_ADMIN_PASSWORD` | 随机 | 首次启动管理员密码 |
| `CINELAB_TLS_CERT` | 空 | 证书路径 |
| `CINELAB_TLS_KEY` | 空 | 私钥路径 |
| `CINELAB_FFMPEG_PATH` | 自动探测 | ffmpeg 路径 |
| `CINELAB_WHISPER_BIN` | 自动探测 | whisper-cli 路径 |
| `CINELAB_WHISPER_MODEL` | 自动探测 | ggml 模型路径 |
| `CINELAB_PYTHON` | 自动探测 | Python 运行时 |
| `CINELAB_VISION_WORKER` | 自动探测 | 抠像 worker |
| `CINELAB_VISION_MODELS` | 自动探测 | 抠像模型目录 |
| `CINELAB_FONT_FILE` | 自动探测 | 水印字体 |
| `CINELAB_BACKUP_KEY` | 空 | 备份加密口令 |
| `CINELAB_S3_ACCESS_KEY` | 空 | 默认 S3 Access Key |
| `CINELAB_S3_SECRET_KEY` | 空 | 默认 S3 Secret Key |
| `CINELAB_FEATURES` | 空 | 功能开关 |
| `TZ` | 系统时区 | 容器时区 |

Compose / 升级脚本变量：

| 变量 | 默认值 | 作用 |
|---|---|---|
| `CINELAB_SERVER_TAG` | `0.7.0` | 镜像 tag |
| `CINELAB_HOST_DATA_DIR` | `./data` | 宿主机数据目录 |
| `CINELAB_PORT` | `8788` | 宿主机映射端口 |
| `CINELAB_BIND_ADDRESS` | `0.0.0.0` | 宿主机绑定地址 |
| `CINELAB_SERVER_URL` | `http://127.0.0.1:8788` | 升级脚本 API 地址 |
| `CINELAB_COMPOSE_FILE` | `docker-compose.team.yml` | 升级脚本 Compose 文件 |
| `CINELAB_SERVER_PREVIOUS_TAG` | `latest` | 回滚 tag |

### 17.2 数据目录结构

```text
data/
├─ projects/
│  └─ <项目名>.cinelab/
│     ├─ project.json
│     ├─ team.json
│     ├─ canvases/
│     ├─ timelines/
│     ├─ stages/
│     ├─ study/
│     ├─ assets/
│     └─ .cinelab/history/
├─ config/
│  ├─ users.json
│  ├─ invite.json
│  └─ server.json
├─ library/
│  ├─ index.json
│  └─ files/
├─ collab/
├─ branding/
│  └─ intro.mp4
├─ backups/
│  └─ <backup-id>/
│     ├─ manifest.json
│     └─ ...
├─ trash/
├─ logs/
├─ notifications.json
└─ audit.jsonl
```

### 17.3 `/healthz` 示例

```json
{
  "ok": true,
  "version": "0.1.0",
  "apiVersion": 1,
  "minClientApiVersion": 1,
  "minClientVersion": "0.6.0",
  "features": {
    "teamMatting": true,
    "offsiteBackup": true,
    "auditAlerts": true
  },
  "projects": 0,
  "users": 1,
  "https": false
}
```

### 17.4 API 版本头

客户端和脚本请求 `/api/*` 时应带：

```text
X-CineLab-Api-Version: 1
X-CineLab-Client-Version: 0.7.0
```

低于最低版本的写请求返回 426 `client_outdated`；读请求保留，实现旧客户端只读。

### 17.5 常用命令速查

Linux：

```bash
# 启动
docker compose --env-file .env.server -f docker-compose.prod.yml up -d --build

# 停止
docker compose --env-file .env.server -f docker-compose.prod.yml stop

# 重启
docker compose --env-file .env.server -f docker-compose.prod.yml restart

# 日志
docker compose --env-file .env.server -f docker-compose.prod.yml logs -f cinelab-server

# 状态
docker compose --env-file .env.server -f docker-compose.prod.yml ps

# 健康检查
curl -fsS http://127.0.0.1:8788/healthz

# 进入容器
docker exec -it cinelab-server sh
```

Windows PowerShell：

```powershell
docker compose --env-file .env.server -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.server -f docker-compose.prod.yml logs -f cinelab-server
Invoke-RestMethod http://127.0.0.1:8788/healthz | ConvertTo-Json -Depth 5
```

### 17.6 维护记录

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-10 | 客户端 0.7.0 / 服务端 0.1.0 | 初版：多平台部署、Agent 协议、验收、故障排查、备份升级 |

---

## 附：快速开始（TL;DR）

如果你只想在一台 Linux 服务器上快速跑起来：

```bash
# 1. 安装 Docker
curl -fsSL https://get.docker.com | sudo sh
sudo systemctl enable --now docker

# 2. 获取源码
sudo mkdir -p /opt/cinelab
sudo chown -R "$USER":"$USER" /opt/cinelab
git clone https://github.com/LAUFLO/CineLab.git /opt/cinelab/app
cd /opt/cinelab/app
git fetch --tags
git checkout v0.7.0

# 3. 创建 .env.server（参考第 3.4 节）
# 4. 创建 docker-compose.prod.yml（参考第 3.3 节）
# 5. 启动
docker compose --env-file .env.server -f docker-compose.prod.yml up -d --build

# 6. 验证
curl -fsS http://127.0.0.1:8788/healthz

# 7. 打开管理页
# http://<服务器IP>:8788/admin
```

然后按第 9 节接入客户端，按第 13 节逐项验收。
