<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/readme-wordmark-dark.png">
    <img src="docs/brand/readme-wordmark-light.png" alt="CineLab" width="360">
  </picture>
</p>

<p align="center">
  本地优先的 AI 创作工作台 · 无限画布 · 从剧本到成片
</p>

<p align="center">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-6E40C9.svg"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-1F7A8C.svg">
  <a href="https://github.com/LAUFLO/CineLab/releases/latest"><img alt="Version" src="https://img.shields.io/github/v/release/LAUFLO/CineLab?label=version&color=9A6700"></a>
  <a href="https://atomgit.com/LAUFLO/CineLab"><img alt="AtomGit 代码托管" src="https://img.shields.io/badge/AtomGit-%E4%BB%A3%E7%A0%81%E6%89%98%E7%AE%A1-DA203E?logo=atomgit&logoColor=white"></a>
</p>

<p align="center">
  <a href="https://cnb.cool/LAUFLO/CineLab/-/releases"><img alt="国内下载" src="https://img.shields.io/badge/%E5%9B%BD%E5%86%85%E4%B8%8B%E8%BD%BD-CNB-2EA44F"></a>
  <a href="https://github.com/LAUFLO/CineLab/releases/latest"><img alt="GitHub 下载" src="https://img.shields.io/badge/GitHub-%E4%B8%8B%E8%BD%BD-181717?logo=github&logoColor=white"></a>
  <a href="docs/README.md"><img alt="文档" src="https://img.shields.io/badge/%E6%96%87%E6%A1%A3-Docs-2563EB"></a>
  <a href="https://applink.feishu.cn/client/chat/chatter/add_by_link?link_token=ee4gcf5b-e0c4-4ede-b6e8-524abb223c01"><img alt="飞书交流群" src="docs/brand/readme/feishu-badge.svg"></a>
  <a href="https://discord.gg/nM8tMaXeR"><img alt="Discord 社区" src="https://img.shields.io/badge/Discord-%E7%A4%BE%E5%8C%BA-5865F2?logo=discord&logoColor=white"></a>
  <a href="https://qun.qq.com/universal-share/share?ac=1&authKey=Q9ARD0p6c%2BkqnN5F4k%2BMysAX18yETDp%2F9OGNOL%2F%2FVL8eXMcotGtyMs26DyaLTKXH&busi_data=eyJncm91cENvZGUiOiIxMTM2NDMzODU4IiwidG9rZW4iOiJ2Q2ViQmtJSHBQSzh6UlFXVWI2QmtxMUlIZDFzaC95VlFoY05IRXc3Z00rcWFRMjhjZndFMnduTWNPVzBxc1JOIiwidWluIjoiMTE3NTA4MjQyNCJ9&data=-6tZHhq9ZGRpIjIU2f63RJcsU31U4SfF5aNtH5G0T6Cc2rjp_X9mzFu4KQuIToGQb2ODE5RhHgQRjsTnXVDycA&svctype=4&tempid=h5_group_info"><img alt="QQ群：1136433858" src="https://img.shields.io/badge/QQ%E7%BE%A4-1136433858-ED7D31?logo=qq&logoColor=white"></a>
</p>

<p align="center">
  简体中文 | <a href="README.en.md">English</a>
</p>

<p align="center">
  <img src="docs/brand/readme/hero-canvas.png" alt="CineLab 无限画布：角色设定、分镜视频与剪辑室在同一张画布上串联">
</p>

<p align="center">
  <a href="https://github.com/LAUFLO/CineLab/releases/latest"><b>下载最新版本</b></a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="docs/README.md">文档</a> ·
  <a href="CHANGELOG.md">更新日志</a>
</p>

## 为什么是 CineLab

CineLab 是一个本地优先的 AI 创作工作台。图片、视频、音频、文本和 3D 模型生成都在同一张无限画布上完成；剧本、分镜、3D 模型与导演台预演、逐帧拉片、剪辑和 Agent 协作也都在同一个项目里。单人创作默认在本机完成；需要多人协作时，可自部署团队服务器，把项目和资产放上去实时共创；手机扫码配对后也能随时接手同一项目。

- **一张画布完成生成与编排**：节点、连线、参考素材、结果节点、分组、分镜组和版本栈都在画布上，不用在多个工具之间搬文件。供应商、模型、Base URL、API Key、请求头和参数全部开放可配。
- **从剧本到成片**：剧本和分镜文档、场组与镜头组、3D 模型生成、导演台预演、生成单元和时间线装配串成一条流水线；剪辑室负责成片时间线，逐帧拉片把参考片拆成可复刻的分镜。
- **3D 模型与手机协作**：文生 / 图生 3D、本地 glb / gltf / obj 查看与重贴图、截图和六视角环拍可直接回到画布，连线导演台即可预演；手机扫码后经隧道复用完整桌面渲染端，竖屏导演台与剪辑室支持触控编辑、预演导出成片与字幕。
- **Agent 可以接管**：CineBot 当前开放 149 项工具，外部 Agent 通过 MCP 使用同一套能力；生成提案确认后才提交，支持回合撤销与三级技能目录。
- **本地优先，也可选团队协作**：单人项目保存在你选择的 `.cinelab` 文件夹；自部署 CineLab Server 后，团队成员可在同一画布上看到彼此光标和编辑，支持批注、权限与编辑租约、离线补发和团队资产库。

## 快速开始

1. 从 [CNB 国内镜像](https://cnb.cool/LAUFLO/CineLab/-/releases) 或 [GitHub Releases](https://github.com/LAUFLO/CineLab/releases/latest) 下载对应平台的安装包并打开 CineLab。国内网络建议优先用 CNB，应用内更新会自动选择可用的源。
2. 在项目中心新建项目。
3. 打开设置 → 模型供应商，选择预设或填写 Base URL / API Key。
4. 回到画布，双击空白处或点击右侧 `+` 创建节点，输入提示词开始生成。
5. 需要本地字幕、深度捕捉、人声分离或视觉增强时，按界面提示下载对应组件；外部 Agent 接入见设置 → MCP。
6. （可选）团队协作：按 [部署 SOP](docs/server-deployment-sop.md) 在工作室服务器或本机部署 CineLab Server，拿到邀请码注册并登录后，在项目中心用「添加服务器」接入，打开团队项目即可实时协作。

## 下载与安装

当前版本 **v0.8.5**，完整变更见 [CHANGELOG.md](CHANGELOG.md)。

| 平台 | 推荐文件 | 系统要求 |
|---|---|---|
| Windows | `CineLab-0.8.5-x64.exe` | Windows 10 / 11 x64 |
| macOS (Apple Silicon) | `CineLab-0.8.5-arm64.dmg` | macOS 13+，Apple Silicon |
| macOS (Intel) | `CineLab-0.8.5-x64.dmg` | macOS 13+，Intel |

### Windows

- 安装包未做代码签名，SmartScreen 提示时选择「更多信息 → 仍要运行」。
- 项目数据保存在你选择的项目文件夹，配置保存在 `%APPDATA%\CineLab`。
- 卸载：Windows 设置 → 应用 → CineLab。

### macOS

- 提供 Apple Silicon（arm64）和 Intel（x64）两个安装包，请按芯片选择；最低 macOS 13。
- 安装包未签名、未公证，首次打开需右键 → 打开，或在「系统设置 → 隐私与安全性」放行。
- 深度捕捉、视觉增强和本地字幕组件会按平台自动下载，Apple Silicon 与 Intel 均可用；视觉增强依赖「本地 AI 运行时」。
- Windows 应用内更新会在 CNB 国内镜像与 GitHub 之间自动选择可用源；macOS 暂不支持自动更新，需要手动下载新版本；配置保存在 `~/Library/Application Support/CineLab`。

下载后可对照 Release 页的 `SHA256SUMS.txt` 校验安装包。检查或下载更新失败时，应用会提供「打开发布页」和「浏览器下载」入口，并按镜像代理 → GitHub 原始链接的顺序兜底。

## 功能导览

### 3D 模型节点：生成、查看与预演

- 文生 3D / 图生 3D：Seed3D 2.0、Hyper3D Gen2、Hitem3D 2.0、Tripo H3.5 / H3.1、Meshy 7.5 / 6 Lite 共 7 个预设；多图参考按视角分配。
- 本地 glb / gltf / obj 查看：节点卡片内旋转、缩放、平移，视角记忆与自动缩略图；支持重贴图、截图当前视角（透明 / 纯白 / 深色背景）和环拍六视角组图。
- glb / gltf 连线导演台自动加入场景对象，断线移除；节点工具栏可添加导演台机位，截图直接生成图片节点。

### 剪辑室：从素材到成片

![CineLab 剪辑室：实时预览、多轨时间线与属性面板](docs/brand/readme/feature-clip-studio.png)

- 视频、音频、字幕、图片多轨时间线：裁剪、切分、吸附、变速、音量、淡入淡出与转场；多选、框选与剪贴板，轨道显示/隐藏、静音与锁定；画布素材可直接连线进入剪辑室。导出的成片以普通视频节点出现在剪辑室右侧并自动连线，每次导出追加版本且旧版本保留，也可拖线把已有视频节点指定为成片节点。
- 自动粗剪：删静音、按镜头切分、节拍标记与节拍切分、文案成片与音乐卡点；本地 Whisper 字幕（逐词高亮），可导出 WebVTT。
- 实时预览与属性面板同屏；片段支持音量、淡入淡出、混合模式、裁剪与背景编辑；导出支持质量档、硬件编码探测与失败回退、并行分段渲染。

### 资产库：风格、姿势与项目素材

![CineLab 资产库：电影风格、动作姿势、配色与项目素材](docs/brand/readme/feature-asset-library.png)

- 内置 18 套官方配色、75 套官方风格、231 组 / 1,011 个动作姿势视角，以及提示词模板、道具、场景与工作流模板。
- 本地素材与项目素材统一管理，支持搜索、标签、多选批量操作与导入/导出。
- 接入团队服务器后，同一界面按「官方 / 本地 / 团队」数据源混排，团队数据集中保存在服务器上。

### CineBot 与 MCP：让 Agent 接管创作

![CineBot 会话面板：引用画布素材、生成提案确认后提交](docs/brand/readme/feature-cinebot.png)

- 应用内 **CineBot** 当前开放 149 项工具，覆盖画布、剪辑室、导演台、流水线、逐帧拉片、生成、资产库、提示词、风格、技能和项目。
- 生成提案确认后才提交；支持权限模式、回合撤销、项目内会话和三级技能目录，可从文件夹或 ZIP 导入技能并按全局 / 项目启用。
- 内置 **MCP** 服务（HTTP 与 stdio，仅监听本机，Bearer token 鉴权），当前开放 156 个工具，工具名与 CineBot 一致；写操作直接执行，只读模式开启后拒绝所有写工具。

### 移动端 Web：扫码配对、竖屏导演台与剪辑

<p align="center">
  <img src="docs/brand/readme/feature-mobile-studio.png" alt="CineLab 移动端 Web 剪辑室：预览播放条、四轨时间线与素材面板" width="340">
  <img src="docs/brand/readme/feature-mobile-stage.png" alt="CineLab 移动端 Web 导演台：3D 视口、镜头轨与分镜面板" width="340">
</p>

- 扫码配对即用：经隧道连接本机 CineLab（支持自定义中继 / 反向代理地址并校验连通），每台设备可单独设置 7 天 / 30 天 / 永久有效期，撤销前二次确认。
- 手机复用完整桌面渲染端：与桌面共享同一项目、CineBot 会话与历史记录；浏览和拖动画布、上传本地素材、发起生成、查看资产库，画布改动与桌面双向实时同步。
- 竖屏导演台：复用桌面 3D 渲染端，在手机上打开并操作导演台——顶栏菜单（导入参考图 / 模型 / 全景背景、手绘路径、场景图 → 白模、导出、截图、撤销 / 重做 / 保存）、对象 / 机位 / 镜头 / 属性 / 工具面板、触控镜头轨（长按重排、两侧把手调时长、标尺跳转）、相机与动作关键帧拖动、自动分镜与按对白分镜、一键运镜预设、六种画幅、白模预演导出与截图回画布（按所选画幅输出 PNG）。
- 竖屏剪辑室：预览播放条、多轨触控时间线（选择、切刀、播放头分割、裁剪、框选多选、长按拖动、吸附与磁性、波纹裁剪/删除、定格帧、按播放头裁剪、缩放、撤销重做）、轨道显示/隐藏与静音/锁定、字幕（自动字幕、手机导入字幕、缺少组件时确认安装并继续）、素材按轨道末尾/播放头添加、素材与属性面板、画幅比切换；支持导出成片（H.264 / HEVC / AV1）与 VTT 字幕下载。

### 更多能力

<details>
<summary><b>展开完整能力清单</b></summary>

**画布与生成**

- 节点自由摆放、拖线连接上下游，右侧 `+` 发起生成；多项目、多画布、自动保存、崩溃恢复和项目封面。
- 画布自动布局：按分层和重心整理全画布，也可只整理选中节点或分组；`Ctrl/Cmd+F` 搜索当前画布全部节点与分组。
- 图片节点在低缩放时加载 320px 缩略图，放大后加载原图；视频节点始终显示封面和播放按钮，点击后才真正播放。
- 分组、分镜组、2K 拼接和版本栈；结果节点只保留工具栏，不显示 PromptBar。
- 节点内联操作：裁剪、抠图、去字幕、画面裁切、扩图、重绘、擦除、元素编辑（图片 / 视频）、打光、多角度、色彩校正、人像质感、表情调整、片段截取、宫格切分、分镜拼接和深度动作捕捉。
- 人像质感五组 × 三档参数；表情调整 5×5 情绪盘、实时 3D 头像与自动/手动人脸框选，按模型能力选择蒙版或多图参考路径。
- 文本节点支持 Markdown 所见即所得；参考槽位支持图片、视频、音频和文本，`@` 提及文本节点。
- 配色库：18 套官方配色，支持色环、本地图片和画布图片取色；图片/视频节点可挂配色，生成时以文字色值引导画面色调。

**流水线、导演台与逐帧拉片**

- 剧本 / 分镜文档节点：Markdown 结构化解析、校验、确认和转标准格式，原文可备份与恢复。
- 3D 模型节点：文生 / 图生 3D（7 个预设）、本地 glb / gltf / obj 查看、重贴图、多图参考视角分配、截图当前视角 / 环拍六视角组图与导演台机位联动。
- 一条计划串起剧本 → 分镜 → 场组与镜头组 → 导演台预演 → 关键帧 / 视频生成 → 时间线装配；支持生成单元合并、首尾帧连续性、预演切片缓存、断点重试与计划取消。
- 内置肥龙编剧 / 导演 / 提示词三棒技能，上传或导入时按角色自动进入流水线。
- 导演台：three.js 3D 场景，人物素模、基础几何体、平面、群众阵列与本地 glTF；支持多机位、六种画幅（16:9 / 9:16 / 4:3 / 3:4 / 21:9 / 1:1）、手绘相机路径与一键运镜预设、语义镜头、动作轨、独立灯光、雨雪粒子与白模预演导出，视口截图可直接变成图片节点。
- 逐帧拉片：自动切镜并抽取首/中/尾帧，逐镜分析景别、机位、运镜、光线、画面、台词和提示词，统一输出 9 项产物（分镜表、镜头组、剧情洞察、镜头视频、场景、风格、整轨、人声、背景音）；支持 VLM 自动分场、沉淀到资产库与剧情结构/情绪曲线/宏观分析洞察。

**模型、资产与数据**

- 模型级能力配置：输入媒体、生成模式、参考音频/视频、参数面板和输出特性都按模型声明，输入能力在生成入口校验。
- 模型预设覆盖 Seedance 2.6 / 2.6 Flash、PixVerse V7、HappyWan、Pika H3、Kling 4.5、百炼图像、Krea 3、MAI Image 2.6、Nano Banana 3、FLUX Klein 与 FLUX 3.1 Video 等；3D 生成提供 7 个预设。
- `models.json` 可备份、迁移和版本管理；本地适配器运行在独立 utilityProcess 中，支持健康检查、版本、日志和热重载。
- 本地优先：项目保存在你选择的 `.cinelab` 文件夹，配置保存在用户数据目录；仅当显式配置云存储时才上传素材（见 `src/main/storage/s3.ts`）。
- 团队模式：项目与资产保存在自部署 CineLab Server 上，服务端支持加密备份与恢复、配额和审计；客户端按服务器独立保存登录会话（服务端重启不丢登录态），可同时配置多台服务器、一次只激活一台。
- 界面支持简体中文与英文，可跟随系统或手动切换；菜单、错误提示与新建默认名称随语言同步。

**本地媒体**

- 人声 / 背景音提取（Demucs）、深度动作捕捉、抽帧、裁切、音视频分离、去字幕和片段重拍。
- 视频智能抠像（自动或框选，框内保留主体、框外透明，输出带 alpha 的 WebM）；图片抠像、扩图、图层分离、宫格切分和分镜拼接同样在节点内完成。
- 画面裁切支持 16:9 / 9:16 / 1:1 / 4:3 / 3:4 / 21:9 与自定义宽高比；模型和运行时按需下载，不随安装包分发。

</details>

## 数据与备份

- 本地项目保存在你选择的 `.cinelab` 文件夹，包含画布、时间线、导演台、拉片、素材、Agent 会话和生成提案。
- 模型配置、设置和 MCP token 保存在用户数据目录：Windows 为 `%APPDATA%\CineLab`，macOS 为 `~/Library/Application Support/CineLab`。
- `models.json` 可以单独备份、迁移到另一台机器；项目可通过界面导出为压缩包，也可以调用 MCP `project_export`。
- 本地模式下所有数据留在本机；团队模式下项目和资产保存在自部署 CineLab Server 上。

## 文档

- [文档索引](docs/README.md)：现行文档、已实施方案和历史归档
- [代码地图](docs/code-map/README.md)：按模块查现状、入口和已有实现
- [更新日志](CHANGELOG.md)：每个版本的变更记录
- [技术架构](docs/architecture.md)：主进程架构、项目文件格式、Provider 接口和任务系统
- [模型配置](docs/models.md)：`models.json` 格式与 Provider 配置
- [界面规格](docs/ui-spec.md)：布局尺寸、节点结构、Prompt Bar 和工具栏清单
- [CineBot 能力清单](docs/agent-capabilities.md)：当前 149 项工具、参数校验、确认规则和回合撤销
- [MCP](docs/mcp.md)：HTTP / stdio 配置、156 个工具、只读模式和排查
- [团队服务器](docs/team-server.md)：自部署服务端能力、权限、实时同步与 API 说明
- [部署 SOP](docs/server-deployment-sop.md)：Windows / Linux / NAS 等平台部署、备份恢复与卸载步骤（设置页也可直接下载）

## 开发与贡献

环境要求、常用命令、项目结构、分支规范和 PR 检查见 [CONTRIBUTING.md](CONTRIBUTING.md)。项目仍在快速迭代中，欢迎提 Issue 和 PR；较大的改动建议先开 Issue 对齐方案。

## 反馈

Bug 和功能建议请提到 [GitHub Issues](https://github.com/LAUFLO/CineLab/issues)，提交前可以先搜索是否已有相同问题。安全漏洞请不要公开提 Issue，按照 [SECURITY.md](SECURITY.md) 的方式私下报告。

## 协议

[MIT](LICENSE)
