# 08 能力清单

日期：2026-12-08
状态：现行
适用版本：v0.7.2
最后核对：2026-12-19
> 2026-12-19：移动端分组/分镜工具栏统一——选中普通分组或分镜组时，工具栏不再浮动在画布节点上方（窄屏偏移裁切），改为与多选栏一致的底部统一 dock 行（40px 圆角卡片、图标在上文字在下、32px 按钮、9.5px 标签、超宽横向滚动）；普通分组提供 重命名/排列/颜色/解组/批注/复制/删除，分镜组同步补齐移动端 批注/复制/删除；移动端隐藏节点上方浮动的 `AnnotationSelectionBar` 批注按钮（只读或非画布节点的批注入口并入通用单节点 dock）；底部通用节点 dock 在单选分组与框选单选时让位，避免双层 dock 重叠；打开项目中心/资产库/CineBot/取图时隐藏。
> 2026-12-19：项目中心首屏加载优化——本地最近项目与服务器列表并行加载，团队项目列表改为后台异步获取（`loadServers({ refreshProjects: false })` 跳过阻塞式 `refreshProjects`），不可达团队服务器的 5 秒超时不再阻塞最近项目卡片与骨架屏；移动 Web 实测点击进入项目中心 61ms 内显示本地项目卡（原先需等待两次 5 秒超时），桌面端与移动端一致。
> 2026-12-19：团队新建项目面板优化——空白项目卡片内嵌项目名称/可见范围表单（名称空时提示并聚焦），模板卡片整卡可点，客户端导入本地改为底部单个按钮，移动端隐藏导入本地。
> 2026-12-19：本地画布批注跨端同步——`project:write-annotations` 写入后广播 `project:annotations-changed`（路径与最新批注列表，经事件转发到移动端），桌面客户端与移动端实时互见新增、回复、标记解决与删除。
> 2026-12-19：移动端新建项目弹窗修复——关闭按钮固定在弹窗右上角，本地搜索框独占下一行；开放团队来源，可选择服务器创建团队空白项目/团队模板（移动端隐藏「导入本地」原生目录入口）；项目中心（含移动端）头部固定展示。
> 2026-12-19：顶栏更新入口重做——发现新版本/下载中/已下载时显示主题蓝旋转圆环（未悬浮为浅蓝圆底圆圈，悬浮展开胶囊显示「正在更新 N%」/点击更新/点击重启安装），点击直接开始下载或重启安装，不跳设置页；顶栏导出按钮图标改为上传式托盘箭头。
> 2026-12-19：合并 3D 模型节点与浮层层级治理到移动端改造——移动端层栈整体上移 1000（`MOBILE_LAYER_OFFSET`，confirm 同步上移），弹窗/菜单/选择器/节点原位编辑保持高于 dock、抽屉与媒体预览并保留打开顺序；同步 3D 模型节点与移动端配对能力。
> 2026-12-19：移动端 3D 模型与性能优化——移动端构建复制 `src/renderer/public/three/{basis,draco}` 解码器（修复 KTX2/Meshopt/Basis 模型一直「加载模型中」），CSP 放行 `wasm-unsafe-eval`，移动服务补齐 `.wasm/.glb/.gltf/.bin` MIME 与静态资源 404；`Model3dViewer` 改为按需渲染 + 离屏暂停，移动端关闭抗锯齿/像素比上限 1.5，卸载释放贴图/解码 Worker/WebGL 上下文；移动服务为文本静态资源启用 gzip 与 hashed assets 长缓存，媒体与解码器支持 ETag/Last-Modified 304 校验。
> 2026-12-19：移动端远程 RPC 适配与按设备会话有效期——`web-adapter` 通道全部在 `api-shim` 落地（`scene.uploadImage/uploadAsset/pickImage/pickModel/saveModelThumb`、`library.importAssets` 二进制上传；`team.exportProject/exportLibraryAsset/downloadMediaTask/downloadDeploymentSop` 走主进程临时下载 token 与浏览器下载），`team:download-library-asset`、`team:download-team-workflow-package`、`team:save-team-workflow` 恢复直通，`check-mobile-rpc` 校验 web-adapter 与垫片适配一致。配对会话有效期改为每台设备独立设置：配对弹窗选择本次设备时长（7 天/30 天/永久，默认 30 天），已配对设备行可单独调整并重算到期时间，移除全局「新设备有效期」，旧状态按原到期信息迁移。
> 2026-12-19：移动端手势与界面打磨——姿势库角度圆点单行均分且选中色改 `--accent`（移动端/桌面一致）；移动端轻点空白取消选中并切回全局 dock，双击空白进入框选待命（第二下按住可直接拖动，或双击松开后在空白处单指拖动）并绘制主题蓝选框选择节点（沿用 `boxSelecting` 排除分组；不弹提示 toast；松手后显示与主 dock 统一的图标+文字多选工具栏并居中不偏移，同时在选区外绘制与桌面 nodesselection 一致的圆角外框）；隐藏移动端重复的 `topbar-right` 与资产卡片右上角加号浮标；底部 dock 按可视视口底部定位；资产库与项目中心浮窗按 `--app-top/--app-height` 居中、去除重复安全区，项目中心滚动条贴右且内容左右留白一致；生成历史列表单列并禁止横向溢出。姿势库分类栏改为单行横向滚动、管理分类按钮固定右侧；移动 Web 补充 favicon/app-icon/Apple Touch 图标与 PWA manifest，浏览器链接卡片展示 CineLab 图标。
> 2026-12-15：跨端画布保存广播与自动重载（双向 300ms 实测）；移动端工具栏抽屉、重复双击菜单移除、空状态两行、最近项目选择器与新建项目表单。
> 2026-12-15：远端 Agent 回合绑定手机会话（事件/工具只在远端执行），旧移动端专用项目/画布路由删除。
> 2026-12-15：移动端事件订阅通道推导修复（首字母大写导致多余横杠），Agent 流式与进度事件在移动端实时可见。
> 2026-12-15：移动端 UI 与客户端对齐——项目中心恢复桌面圆角卡片与点阵边距（窄屏外边距 12px）；三个画布悬浮入口仅画布界面显示且层级低于项目中心/弹窗/遮罩；新增移动端设置/主题入口与窄屏设置页（导航横向滚动）；模板弹窗、项目表单、CineBot 面板窄屏自适应。
> 2026-12-15：移动端画布交互自适应——提示词输入条按视口宽度收敛并夹在视口内（避让底部悬浮入口），工具栏横向滚动；节点操作栏窄屏换行并夹在视口内；状态栏抽屉宽度随内容收缩；模型配置弹窗层级高于设置面板（设置页可正常打开）并适配窄屏。
> 2026-12-15：移动端按“画布遥控器”收口——移除移动端设置入口并拦截所有桌面级设置打开动作（提示请在桌面端完成）；隐藏剪辑室/导演台入口并在打开动作上拦截提示；隐藏导出项目/画布 PNG/工作流导入导出/批量与历史导出/在文件夹显示等桌面路径入口，保留单素材与文本下载；隐藏快捷键面板、更新提示等桌面专属入口。
> 2026-12-15：移动端触屏补齐与窄屏弹窗适配——底部工具抽屉新增撤销/重做按钮；长按画布空白打开画布菜单（粘贴/上传/标注/撤销重做）；多选条窄屏居中换行；选中节点连接端口命中区放大、节点操作栏按钮与画布小图标热区放大；ToolbarSettings/AiOperationDialog/SphereDialog 窄屏限制宽高；PromptBar 的风格库/配色/动作姿势库/预设提示词弹窗窄屏列数与表单堆叠；资产库 LibraryWindow 窄屏上下布局并提升层级。
> 2026-12-15：移动端可视视口与剩余窄屏弹窗适配——按 visualViewport 同步 `--app-height` / `--keyboard-inset`（应用高度随软键盘收缩、底部悬浮入口与抽屉避让键盘、PromptBar 按可见视口夹取）；补全深度捕捉/裁剪/修剪/名称/姿势分类/模板/团队资产与分享/资产库移动弹窗的窄屏最大宽高；节点原位编辑覆盖层（图层分离/图层编辑/主体编辑）面板宽度按视口收敛且工具条可横向滚动。
> 2026-12-16：移动端专属触屏交互重构（并同步上游项目中心新版头部/动效）——底部 dock 随选择切换（全局画布操作含加号 accent 强调；单选节点固定「提示词/工具栏/复制/断开连接/删除」并置灰不支持项，文本节点额外提供「编辑文本」入口；多选底部横向滚动条）；仅 PromptBar 提示词输入使用底部编辑抽屉（能力完整复用、`--keyboard-inset` 避让，画布引用收起浮窗），文本节点「提示词」打开 PromptBar 编辑提示词、「编辑文本」打开 TextEditorDialog；NodeToolbar 移动端为底部单行横向滚动工具栏（操作与固定动作横排、二级项锚定小菜单，不提供自定义工具栏入口）；其余浮窗统一不使用底部抽屉：四个库/提示词/配色库、生成历史、批注列表、协作评论、通知、文本/媒体编辑与大型表单/列表弹窗使用四周留白（左右 16px、上下 24px）、圆角边框阴影的 framed 浮动面板 + 模糊遮罩（`Dialog`/`Popover` `mobilePresentation="framed"`），独立表单/确认/项目模板/目录管理使用居中模态或居中浮窗卡片，顶部项目/画布/更多/上传/高级设置/模型/参数/提及/工具栏二级菜单与项目卡「更多」保持锚定浮层，`Menu` 上下文菜单在移动端也改为锚定菜单；「添加节点」为与客户端一致的纵向列表 + 搜索锚定浮层；移动端标准控件统一 36px（Button / IconButton / Input / Select 基础组件响应式高度，显式 `!h-*` 紧凑控件保持原尺寸），库头部搜索框随宽度自适应，动作姿势库与资产库姿势封面角度指示点改为 18px 触控按钮 + 8px 圆点不变形，动作姿势库卡片支持左右滑动切换视角（点击仍选中）；节点搜索改为顶部浮窗搜索面板；移动端隐藏需桌面设置的入口（项目中心团队服务器连接与登录设置入口，PromptBar 未配置模型、Agent 管理技能、节点错误面板检查配置/组件、AiOperation/InlineModel/InlineMotion/LayerSplit/Sphere/Study 配置按钮、只读横幅登录/升级）并提示去桌面端设置（新建项目弹窗保留本地/团队来源，可创建团队空白项目与团队模板）；桌面 hover-only 操作移动端常显、项目卡封面遮罩隐藏；项目中心同步新版左品牌右动作头部，搜索/历史/模板表单与媒体预览移动适配；`settings.openPanel` 拦截桌面设置。
> 2026-12-17：移动端浮窗全屏清理与资产库重做——资产库移动端改为 framed 浮窗（四周留白 16px、圆角 16px、边框阴影、遮罩 blur 6px）；头部两行（标题/本地·团队分段/选择/关闭 + 全宽搜索与清空）；导航只保留顶层分类胶囊 + 横向滚动面包屑 + 「目录」按钮，目录管理弹窗内提供当前目录「新建文件夹」并展示根路径；普通/团队资产卡改为 2 列 4:3 内嵌圆角缩略图 + 名称/大小/标签 + 「添加到画布」主操作 + 锚定「更多」菜单（导出/移动/重命名/编辑标签/删除，定位文件仍仅桌面端）；底部仅保留素材计数 + 「上传素材」主按钮，多选为两层操作条（已选/全选/清空/完成 + 移动到/合成视频/删除）；CineBot 面板改为 framed 浮窗 + 模糊遮罩 + 点遮罩关闭；移动端双击节点预览改为 framed 浮窗；媒体预览遮罩补 safe-area 与模糊；移动 Web 适配层 `project.pickCreate` / `project.pickOpen`（`api-shim` 的 `buildPanel`）由底部抽屉改为居中 framed 弹窗并补 `role="dialog"` / `aria-modal`。后续同日收紧：移动端标准控件由 36px 调整为 32px（Button / IconButton / Input / Select 与导航胶囊、路径/目录按钮、菜单项、目录行、新建项目与打开项目表单同步），PromptBar 底部抽屉结构保持不变；项目中心「选择工作流」模板弹窗移动端改为一排 2 列紧凑卡片（空白项目与工作流统一 16:9 缩略图，移动端隐藏统计文案，卡片操作按钮保持 24px）；项目中心头部移动端改为左品牌右动作单行（隐藏无用的「打开已有项目」按钮，保留「新建项目/刷新/主题/关闭」，刷新与主题均带边框，桌面端刷新同步为边框按钮）；移动 Web 新建项目表单新增可选「保存目录」输入，经 `project:create` 的 `parentDir` 参数在用户指定目录下创建项目（留空仍为文档目录 Documents/CineLab）；移动 Web 项目封面方法补齐 `project.readCover/coverCandidates/setCoverFromLocal/setCoverFromAsset/removeCover` 别名，选择本地封面改为手机选图→上传临时文件→`project:cover-set-local` 第二参数写入；移动端禁用 `AppTooltip` 自定义悬浮提示（仍移除原生 title，避免点击后提示滞留）；项目中心「选择工作流」弹窗中，空白项目的预览加号区域与工作流卡片预览区均可直接点击新建设定模板的项目（与底部「新建项目」按钮同逻辑，桌面/移动端一致）；设置「移动端配对」分区顺序调整为 配对与远程访问 → 已配对设备 → 服务器密码（低频高影响的密码设置沉底，初始密码提示条保留顶部），已配对设备「撤销」改为危险确认弹窗并带设备名与需重新扫码说明；新增「新设备有效期」设置（7 天 / 30 天默认 / 永久），仅影响之后新配对设备，设备列表展示有效期/永久有效/已失效，旧状态文件缺省按 30 天兼容。配对弹窗默认仅显示二维码与「编辑 / 刷新代码 / 复制链接」，点击「编辑」进入连接地址编辑态（输入框默认隧道地址，可改自定义域名/反向代理，显示「取消 / 保存」）；保存时校验并规范化 http(s) 后重建二维码与复制链接（token 路径自动生成，刷新代码沿用自定义地址；无效地址内联提示，取消恢复原地址；保存前经主进程请求该地址 `/api/health` 验证其确为本机 CineLab 移动服务，不可达/非 CineLab 地址拒绝保存并提示；编辑输入框下方提示默认使用自动分配隧道地址，也可填写自己的中继服务器/反向代理地址（需转发到本机 CineLab 并支持 WebSocket））。
> 2026-12-17：3D 模型节点（双击建节点/本地上传/图转3D 新建并连线，节点内旋转·缩放·全屏，连线导演台自动加入 gltf）；3D 生成接入 Seed3D 2.0 / Hyper3D Gen2 / Hitem3D 2.0 / Tripo H3.5·H3.1 / Meshy 7.5·6 Lite 共 7 个预设。

> 只写用户能感知的能力，三档状态：**已实现 / 部分实现 / 仅文档**。
> 2026-12-08：复核拉片结果布局、文本节点 Markdown 下载与视觉模型前置；文档新鲜度门禁忽略合并提交，避免合并后误报。
> 「部分实现」表示功能入口存在但行为不完整，方案里不能当已完成。
> 证据只列关键文件或测试；完整清单见 [_generated.md](_generated.md)。

## 已实现（可以当真）

| 模块 | 能力 | 证据 |
|---|---|---|
| 01 | 无限画布、节点、连线、分组、节点工具栏（默认主区按节点类型优化上限 6 可自定义；浮层入场、加号悬停放大、连线/生成完成脉冲、拖放提示，均服从减少动效开关） | `src/shared/canvas-commands.ts`、`canvas-commands.test.ts` |
| 01 | 项目画布打开/保存/多画布 | `src/main/project/`、`src/shared/project-schema.ts` |
| 01 | 文本节点引用槽位与 @ 提及，文本内容拼入提示词 | `PromptBar.tsx`、`promptbar-model.tsx`、`MentionMenu.tsx` |
| 01 | 文本节点 Markdown 所见即所得：Milkdown、输入规则、无预览切换和格式工具栏 | `WysiwygMarkdownEditor.tsx`、`TextEditorDialog.tsx`、`text-markdown.ts` |
| 01 | 文本节点结构化文档：`doc` 元数据、剧本/分镜 Markdown 解析、解析错误定位、类型徽标与编辑器内类型选择 | `src/shared/story-schema.ts`、`src/shared/shotplan-schema.ts`、`src/shared/canvas-commands.ts`、`CineNodeView.tsx`、`TextEditorDialog.tsx` |
| 01 | 当前画布节点搜索：全部节点与分组、标题/类型/正文/提示词/模型/来源素材/输出文件、空输入默认列表（最近定位分区 + 全部节点分区）、类型筛选、关键词高亮、选中居中 | `panels/NodeSearch.tsx`、`canvas/node-search.ts`、`canvas/node-search-history.ts` |
| 01 | 结果/素材节点隐藏 PromptBar，保留 NodeToolbar；旧项目按输出 op/model 兜底 | `PromptBar.tsx`、`node-operation-specs.ts`、`stores/canvas/slices/assets.ts` |
| 02 | 多供应商模型配置、生成任务、参数预设（含 PixVerse V7、Nano Banana 3、FLUX 3.1、HappyWan、Kling 4.5、Seedance 2.6、Krea 3 经 fal、百炼托管图像；预设已核对至 2026-12-16 发布批次） | `src/main/providers/`、`src/main/engine/` |
| 02 | 3D 模型生成：7 个预设（Seed3D 2.0 图生、Hyper3D Gen2 文/图生、Hitem3D 2.0 图生多视图、Tripo H3.5/H3.1 文/图生、Meshy 7.5/6 Lite 文/图生）；输入本地预检、Hitem3D 参考图自动转存公网 URL、zip 解包按格式落盘 | `src/main/providers/volcengine-3d.ts`、`tripo.ts`、`meshy.ts`、`src/shared/provider-schema.ts`、`src/main/engine/start-generation.ts`、`volcengine-3d.test.ts` |
| 01 | 3D 模型节点：卡片只显示 three 查看器（glb/gltf/obj，Meshopt/KTX2/Draco 解码，旋转·缩放·平移、视角记忆 `model3dView`、自动缩略图）；上方 NodeToolbar：「截图当前视角」菜单按钮展开背景二级菜单（透明 PNG/纯白底 #ffffff/深色底 #161618，默认纯白底，旧 surface 按深色，菜单选中态/色块，选择即截图并写 `model3dCaptureBg`）→图片节点并连线、环拍 6 视角分组组图（共用截图背景）、更多·生成：重贴图（节点原位内联编辑器 `InlineModel3dRetextureEditor`，复用 `NodeEditOverlayShell`）、更多·导演台：添加导演台机位（建立 `model3d → 导演台` 连线并把 glb/gltf 加入舞台对象，按对象位置添加当前视角机位，不自动打开导演台）、更多·编辑：重置视角（已删除「设为导演台参考图」）；下方全局 PromptBar：模型/参数/提示词、动作姿势库对 3D 开放（姿势角度图作为图片/多视图参考，超限由上游报错）、参考图不设客户端数量上限（连线图片+姿势图全部原样传给模型 API）、多图参考槽位视角角标分配（`model3dRefViews`）、参数逐项标题无 AI 水印，assetOnly 节点隐藏 | `src/renderer/src/canvas/nodes/Model3dViewer.tsx`、`Model3dNodeBody.tsx`、`model3d-actions.ts`、`model3d-roles.ts`、`InlineModel3dRetextureEditor.tsx`、`model3d-stage.ts`、`stage/stage-model-objects.ts`、`node-operations.ts`、`node-operation-runner.ts`、`PromptBar.tsx`、`promptbar/SlotViewRole.tsx`、`lib/gltf-loader.ts`、`Canvas.tsx`、`context-actions.ts`、`src/main/providers/volcengine-3d.ts`、`tripo.ts`、`meshy.ts` |
| 04 | 3D 模型节点连线导演台：glb/gltf 连上自动加入 gltf 对象，断线移除，非 glb 提示；舞台视口与导出均传 WebGLRenderer 给 robust glTF 加载器支持 KTX2/Basis/Meshopt，加载失败回退占位并提示一次；导演台/剪辑室内 CineBot 悬浮按钮与面板 z-[495] 可打开 | `src/renderer/src/stage/stage-model-edge-sync.ts`、`stage-scene.ts`、`StageViewport.tsx`、`stage-render.ts`、`StageWindow.tsx`、`AgentPanel.tsx` |
| 06 | 图片转3D Agent 提案（generation_propose operationId image-to-3d 新建节点并连线） | `src/renderer/src/agent/canvasBridge.ts`、`src/shared/node-operation-specs.ts` |
| 02 | 参数直传：key 即发送路径、legacyKey 归一化、wirePath 覆盖、transport 传输位置、路径校验、旧配置迁移 | `src/shared/param-path.ts`、`src/shared/param-wire-paths.ts`、`src/shared/model-param-defaults.json`、`src/main/migrations/model-params.ts` |
| 02 | 生成失败详情：保留上游原始响应，节点内直接展示与复制；音频节点紧凑错误面板 | `src/renderer/src/canvas/nodes/NodeErrorPanel.tsx`、`src/main/ipc/generate.ts` |
| 02 | 视频操作开放配置：显式 operations 优先，勾选时自动补模式；未声明模式的模型仍可尝试，失败返回上游错误 | `src/shared/provider-schema.ts`、`ModelConfigDialog.tsx`、`VideoOpNodeView.tsx` |
| 01 | 自动布局：分层 + 重心排序 + 居中；孤立节点网格区、多连通分量按行；全画布 / 选中 / 分组三种入口；异常时保持原位并提示 | `src/shared/canvas-layout.ts`、`src/renderer/src/stores/canvas/slices/history.ts` |
| 02 | 参考图/视频/音频输入、素材导入：画布上传只写入项目 `assets`（`scope: project`），保存到资产库为显式操作 | `src/shared/reference-inputs.ts`、`src/main/assets/`、`src/main/ipc/project.ts` |
| 02 | 配色库：单一库 + 官方徽标；色板编辑器支持色环、本地图片、画布图片三种创建方式（不提供色板规则选择），画布图片可按节点标题搜索，颜色以卡片编辑、支持 1–12 色；图片模式添加颜色会自动切回自定义色环，保证新颜色可继续调整；生成时统一用纯文字色值约束（颜色名称 + HEX），不发送色条参考图、不生成/保存色条 PNG；图片与视频生成同样生效；内置 18 个官方配色 | `src/shared/palette-schema.ts`、`palette-color.ts`、`palette-extract.ts`、`palette-prompt.ts`、`src/main/library/palettes.ts`、`src/main/ipc/palette.ts`、`PaletteLibraryDialog.tsx`、`PaletteRing.tsx`、`PromptBar.tsx` |
| 06 | 配色 Agent 工具：`palette_list/search/read/apply`；apply 只挂节点参数，MCP 默认待确认；写工具不开放 | `src/main/agent/tools/palette.ts`、`src/main/agent/main-tools.ts`、`src/renderer/src/agent/canvasBridge.ts` |
| 02 | 从画布图片创建配色：选择图片节点当前输出，复用 5 色提取；不做框选/裁剪 | `PaletteLibraryDialog.tsx`、`palette-utils.ts` |
| 02 | 首尾帧统一载荷与校验、MiniMax H3 role | `src/main/providers/media.ts`、`src/main/providers/minimax.ts`、`src/shared/reference-inputs.ts`；Agnes 首帧已真实复测 |
| 02 | 协议族 ModelContract、契约缺口与 golden 请求体 | `src/shared/model-contracts.ts`、`src/main/providers/__tests__/golden-bodies.test.ts`、`src/main/__tests__/capability-audit.test.ts` |
| 02 | 本地可信适配器 registry、esbuild 构建、utilityProcess 热重载、设置页管理 | `src/main/local-adapters/`、`src/shared/local-adapter.ts`、`SettingsPanel` |
| 02 | L4 sidecar（OpenAI / http-template）健康检查、版本与日志 | `src/main/local-adapters/registry.ts`、`docs/local-adapters.md` |
| 02 | http-template 条件字段、$map、状态/错误映射、多结果、HMAC 签名、显式 multipart、同步结果 | `src/main/providers/http-template.ts`、`http-template-dsl.test.ts` |
| 02 | 输出能力解析：比例/档位/像素映射、最近值、提示词兜底、首帧强制自适应；Seedream 1K·16:9 → 1424×800；生成前静默解析，不改原始请求；计划构建已拆到 `main/generation/plan.ts`；配置页直接编辑参数并自动推导 `profileOverrides`；请求预览与免费/付费测试入口已从配置页移除，Agent `provider_request_preview` / `provider_logs` 保留；新增 provider_inspect / provider_request_preview / provider_logs / provider_repair_request / provider_plugin_reload | `src/shared/output/`、`request-preview.ts`、`src/main/generation/plan.ts`、`src/main/engine/start-generation.ts`、`src/main/ipc/generate.ts`、`src/main/providers/request-capture.ts`、`src/main/local-adapters/host.ts`、`host-process.ts`、`node-http-capture.ts`、`proxy-fetch.ts`、`src/main/settings/model-migration.ts`、`src/main/agent/tools/provider.ts`、`src/main/agent/provider-tools.ts`、`ModelConfigDialog.tsx`、`preset-diff.ts`、`output-resolver.test.ts`、`plan.test.ts`、`request-preview.test.ts`、`preset-diff.test.ts`、`request-capture.test.ts`、`proxy-fetch.test.ts`、`node-http-capture.test.ts`、`model-migration.test.ts`、`provider-tools.test.ts` |
| 02 | 上游能力错误分类与一键修正：parameter/size/ratio/mode/auth/quota；安全补丁写入 profileOverrides；本地适配器只提示；`validateOutputContract` 接入审计脚本 | `src/shared/output/profile-error.ts`、`validation.ts`、`NodeErrorPanel.tsx`、`CineNodeView.tsx`、`output-profile-error.test.ts`、`output-validation.test.ts` |
| 02 | 9 个 P0 协议修正：OpenAI 图像质量/数量/尺寸、Vidu 四端点、Wan media[]/audio、百度蒸汽机 content[]、智谱 baseUrl/首尾帧/GLM 异步、Seedream 5.0 ID、Runway ratio/duration、Luma agents v1、Ideogram 4.6 v2 | `src/shared/protocol-templates.ts`、`protocol-templates.test.ts`、`src/main/providers/kling.ts` |
| 02 | P1/P2 长尾图像协议：Kling Image 4.0（`kling-image`，contents/settings、/tasks）、MiniMax H3-Image（`minimax-image` 同步）、百度 Air-Image（`baidu-image`，10 固定 size）、混元 Hy-Image 3.5（TokenHub）、Stability SD3.5（multipart + JSON base64，`outputMime`）、Gemini 3 Pro/3.1、Qwen 3.0 Pro/2.5、FLUX.2 Pro、FLUX 3 Image、Seedance 2.0、Wan 2.5 T2V/I2V、Kling 2.6、Runway Gen-4 Turbo、Luma Ray 2 旧版、混元视频 1.5、Moss SFT、Agnes 2.5、CogVideoX-3/CogView-3-Flash、Ideogram 4.5/4.0、Recraft V4、Leonardo Phoenix、Pika 2.5、Firefly Image 5；自定义 socket 连接级捕获 | `src/shared/provider-schema.ts`、`protocol-templates.ts`、`src/main/providers/kling.ts`、`flux.ts`、`http-template.ts`、`preset-variants.test.ts`、`kling.test.ts`、`http-template-dsl.test.ts` |
| 02 | 音频 P0：`audio.scene` 能力；Seed Audio 1.5（content[].role、无 duration、≤6min）、Seed TTS 3.0（X-Api-Key、JSONL、无 wav）、豆包音乐 v5（GenSong/GenBGM、AK/SK、QuerySong） | `src/main/providers/volcengine-audio.ts`、`volcengine-tts.ts`、`volcengine-music.ts`、`volcengine-audio.test.ts` |
| 02 | Google P0：Nano Banana 2.1（generateContent、imageConfig、14 比例）与 Veo 3.1（Vertex predictLongRunning / fetchPredictOperation、首尾帧 base64、4/6/8s、16:9/9:16、4K） | `src/main/providers/google.ts`、`google.test.ts` |
| 02 | Grok P1：Imagine Image 2.0（aspect_ratio + 1k/1.5k/2k + n≤10）与 Video 1.5 / Lite（request_id 轮询、首尾帧、reference_images、1–15s、480p–1080p） | `src/main/providers/xai.ts`、`xai.test.ts` |
| 02 | Recraft V4.1（4 个变体、ratio size、b64_json、矢量 SVG）与 FLUX 3.1（aspect_ratio + resolution / width-height、polling_url、最多 10 参考图） | `src/main/providers/recraft.ts`、`flux.ts`、`recraft-flux.test.ts` |
| 02 | FLUX 3 Video（无 3.1 Video）：/v1/flux-3-video、t2v/i2v keyframes、5–20s、hd–uhd、polling_url | `src/main/providers/flux.ts`、`recraft-flux.test.ts` |
| 02 | Gemini Omni 1.2 Flash：Interactions API、3–15s、360p–4K、首帧/参考图、inline 视频与轮询 | `src/main/providers/google.ts`、`google.test.ts` |
| 02 | ElevenLabs P1：TTS（v4/v4 turbo/v3/multilingual/flash）、Music v2.5、SFX v3、Dubbing v2（project→language→lossless_audio） | `src/main/providers/elevenlabs.ts`、`elevenlabs.test.ts` |
| 02 | Google 音频 P1：Gemini 3.8 Flash TTS（generateContent、AUDIO、WAV）与 Lyria 3（Interactions、clip 30s / pro 184s、MP3） | `src/main/providers/google.ts`、`google.test.ts` |
| 02 | Cartesia Sonic 3.6（/tts/bytes）、Fish S3 Pro（/v1/tts，model 头）、Stable Audio 3（multipart 202 + results 轮询） | `src/main/providers/cartesia.ts`、`fish-audio.ts`、`stability-audio.ts`、`cartesia-fish-stability.test.ts` |
| 02 | Suno 第三方实验：TTAPI /suno/v1/music + /suno/v2/fetch、chirp-v6 三档、low confidence、UI 标「第三方实验」 | `src/main/providers/suno.ts`、`suno.test.ts` |
| 02 | 视觉增强：抠像、视频抠像、智能去字幕走本地 LaMa；视频抠像在节点原位选择自动/框选（框外透明）；主体消除走云端视频编辑（Kling 3.0 Omni / Seedance 2.5），主体图作为参考图，源视频经云端存储上传；主体编辑在视频节点上直接框选（复用节点播放器），提交后自动删除源视频；本地 LaMa 保留给字幕擦除与图片局部修复 | `src/main/media/vision.ts`、`src/main/media/subtitle-detect.ts`、`src/main/storage/s3.ts`、`src/main/providers/kling.ts`、`src/renderer/src/canvas/nodes/InlineMattingEditor.tsx`、`SubjectEditOverlay.tsx`、`subject-edit-run.ts` |
| 02 | 扩图走配置图片模型的图生图：精确优先，无精确选项时自动选最接近尺寸；完全无法控制比例的模型置灰 | `src/shared/outpaint.ts`、`src/renderer/src/canvas/nodes/AiOperationDialog.tsx`、`NodeToolbar.tsx` |
| 02 | 本地人声/背景音分离：Demucs htdemucs、视频/音频源、无声视频 + 音频输出、FIFO 任务与取消；真实素材听感待验收 | `src/main/media/stems.ts`、`src/main/media/stem-tasks.ts`、`resources/stem-worker/worker.py` |
| 03 | 时间线、剪辑、转场、关键帧、字幕、音频 | `src/main/timeline/`、`src/shared/timeline-*` |
| 04 | StageDoc、机位、镜头、关键帧、Hermite 插值 | `src/shared/stage-schema.ts`、`stage-timeline.ts` |
| 04 | 语义镜头求解（单/双/群、过肩、不越轴） | `src/shared/stage-shot-intent.ts` |
| 04 | 整片时间线与镜头重叠/优先级 | `src/shared/stage-program.ts`、`stage-program.test.ts` |
| 04 | 整片播放与整片导出 | `stageStore`、`src/main/stage/export.ts` |
| 04 | 每镜白模片段 | `StageExportItems.clips`、`export.ts` |
| 04 | 每镜片段/分镜图/鸟瞰/镜头表/脚本（Agent 显式 `items` 可用，UI 不暴露） | `src/shared/stage-shot-list.ts`、`export.ts` |
| 04 | 光照预设（数量以 `stage-lighting.ts` 为准） | `src/shared/stage-lighting.ts`、`StageWindow` |
| 04 | 雨天/雪天粒子效果（视口实时 + 导出逐帧） | `src/shared/stage-lighting.ts`、`src/renderer/src/stage/stage-weather.ts` |
| 04 | 关节骨架与动作（数量以 `stage-motions.ts` 为准） | `src/shared/stage-motions.ts`、`stage-figure.ts` |
| 04 | 自动分镜与按对白分镜 | `stage-auto-coverage.ts`、`stage-dialogue.ts` |
| 04 | 单镜预演导出与截图回画布 | `src/main/stage/export.ts`、`StageWindow.tsx` |
| 04 | 分镜表 → 场组布局：剧本 → 分镜 → 场组从左到右排列，场组之间纵向堆叠；组内导演台与镜单元、关键帧与视频槽位均不重叠 | `src/shared/pipeline-layout.ts`、`pipeline-layout.test.ts` |
| 04 | 分镜表 → 导演台 StageDoc：场景主体占位、机位、语义镜头、相机轨迹 | `src/shared/stage-from-shotplan.ts`、`stage-from-shotplan.test.ts` |
| 04 | 预演时间区间导出：`startMs/endMs`，单镜相对镜头、整片相对成片时间线 | `src/main/stage/export.ts`、`src/shared/ipc-contract.ts` |
| 04 | 生成方式推断：复杂运镜→PREVIS、台词/近景→I2V、多角色→多参考、空镜→T2V；分镜表第十列可覆盖 | `src/shared/shotplan-mode.ts`、`shotplan-mode.test.ts` |
| 04 | 生成单元合并：同场连续短镜合并到模型下限，关键镜单独成单元，记录 `trimToMs` | `src/shared/shotplan-units.ts`、`shotplan-units.test.ts` |
| 06 | 预演编排 Agent 工具：`pipeline_get/plan/run`、`shotplan_get/to_stage` | `src/main/agent/tools/pipeline.ts`、`src/renderer/src/agent/pipelineBridge.ts` |
| 04 | 尾帧连续性：源视频完成后自动抽尾帧、建/更新「尾帧」image 节点、连到目标视频首帧、目标标记待更新 | `src/renderer/src/canvas/tail-frame.ts`、`stores/generation.ts` |
| 04 | 预演参考三模式：`reference-video` 连导演台、`first-frame` 抽预演首帧、`camera-only` 只留提示词 | `pipelineBridge.ts`、`preview-runner.ts` |
| 06 | 剧本转分镜骨架、分镜转提示词任务、按分镜组装时间线、文档类型设置与剧本/分镜写回 | `src/renderer/src/agent/pipelineBridge.ts`、`tools/pipeline.ts` |
| 06 | 剧本标准化：`story_standardize` 两阶段确认、标准格式校验、原文备份与恢复 | `pipelineBridge.ts`、`tools/pipeline.ts` |
| 06 | 流水线重试幂等：`updateNodeData` 支持全部画布节点类型，group/stage/video 都带 `pipelinePlan` 元数据，`pipeline_retry` 跳过已落地 change | `canvas-commands.ts`、`pipeline-retry.ts`、`pipelineBridge.ts` |
| 06 | 重跑布局保留位置：`pipeline_run` 默认按 changeId 跳过已创建节点（`force=true` 才重建），用户拖动后的 stage/video 位置不变 | `pipeline-retry.ts`、`pipelineBridge.ts`、`tools/pipeline.ts` |
| 06 | 场/镜聚焦：`pipeline_focus` 按 sceneId 定位场组，按 shotId 定位视频节点；子节点用绝对坐标 `setCenter`，场组按尺寸自动退远、单镜保持 2 倍 | `pipelineBridge.ts`、`tools/pipeline.ts`、`stores/ui.ts`、`Canvas.tsx` |
| 07 | 流水线元数据持久化：cine/stage/group 的 `doc`、`pipelinePlan`、`pipelineEdgeChanges`、生成单元字段不再被项目 schema 剥离 | `project-schema.ts`、`project-schema.test.ts` |
| 02 | Agnes Video 2.5 Flash：keyframe 模式不发送 `aspect_ratio`，避免服务端 400；`generation_batch` 按分镜时长传 `duration` | `providers/agnes.ts`、`agnes.test.ts`、`pipelineBridge.ts` |
| 06 | 技能用途分类：上传时选编剧/导演/提示词，按项目 > 全局 > 内置解析 | `src/shared/pipeline-skills.ts`、`SkillImportDialog.tsx` |
| 04 | 预演切片缓存：StageDoc 哈希 + 每镜时间区间，未变时复用预演视频，变化时返回失效镜头；导出视频连到对应 PREVIS 视频节点并写 `previsRef` | `src/renderer/src/stage/previs-cache.ts`、`pipelineBridge.ts` |
| 04 | 视频等待状态：有上游尾帧依赖的新视频标 waiting，上游完成自动清除 | `canvas-schema.ts`、`pipelineBridge.ts`、`tail-frame.ts` |
| 01 | 分镜表行级双击定位：双击分镜表 Markdown 表格行，直接定位对应视频节点；双击非行区域打开镜头列表 | `CineNodeView.tsx`、`ShotplanLocatorDialog.tsx` |
| 06 | 批量生成授权提交：`generation_batch` 默认只列清单，`submit=true` 才提交；MCP 默认拒绝，需在设置中开启「允许外部 Agent 提交生成」 | `pipelineBridge.ts`、`tools/pipeline.ts`、`write-runner.ts` |
| 06 | 计划真实取消：运行中的计划可被 `pipeline_cancel` 中断并返回剩余变更 | `pipelineBridge.ts` |
| 06 | 官方三棒角色映射：`pipeline-roles.json` 让内置技能自动进入流水线 | `resources/skills/pipeline-roles.json`、`skills-admin.ts` |
| 06 | CineBot 流水线意图分流：明确指令在同一轮内 `pipeline_plan` → `pipeline_run`（强确认后直接建架子）；模糊意图只读状态并询问范围；节点「确认」徽标等同对话确认 | `src/main/agent/pi/prompt.ts`、`tools/pipeline.ts` |
| 05 | 拉片洞察：剧情结构 / 情绪曲线 / 宏观分析自动生成三个文本节点，纵向 1 列打组；CineBot 可读取与创建 | `stores/film-study.ts`、`agent/tools/film.ts` |
| 05 | 切镜/转场、首中尾帧、逐镜理解、取证与复核、分场（模型选代表镜）、风格、镜头四节点（首/尾/视频/文本）、分镜表、两步拉片流程、音频三按钮（整轨/人声/背景音）；音轨转录词级时间并入镜头台词、提示词兜底拼装、拉片卡完整度预检、音效峰值事件；分镜表为文本节点，所有文本节点可下载 Markdown；需要配置支持图片输入的视觉模型，未配置时不能开始拉片 | `src/main/film-study/`、`stores/film-study.ts`、`StudyNodeCard.tsx`、`assets.ts` |
| 06 | CineBot 工具、生成提案、会话、技能 | `src/main/agent/` |
| 06 | 技能文件夹/ZIP 导入、SKILL.md 校验、卡片启用开关；frontmatter 支持单行与 `>`/`|` 多行 description | `src/main/agent/skills-import.ts`、`SkillsSection.tsx`、`SkillImportDialog.tsx`、`src/shared/skills.ts` |
| 06 | 本地可信适配器 MCP server（HTTP + stdio）、认证与工具（数量见 `_generated.md`） | `src/main/mcp/`、`docs/mcp.md` |
| 06 | MCP 工具从 `AGENT_TOOLS` 投影，工具名与 CineBot 统一 | `src/main/mcp/auto-tools.ts`、`src/shared/agent-tools.ts` |
| 06 | MCP 项目/适配器/工作台打开等 专属工具（数量见 `_generated.md`） | `src/main/mcp/exclusive-tools.ts`、`src/main/mcp/write-runner.ts` |
| 06 | MCP 写工具分级：高影响流水线写工具默认 `pending_confirmation`，生成类工具默认 `disabled`；只读模式优先；生成开关可在设置页开启 | `src/main/mcp/write-runner.ts`、`auto-tools.ts`、`McpSettingsSection.tsx` |
| 06 | MCP 独立 scope：`allowAnyNode` 不依赖画布选中节点 | `src/shared/agent.ts`、`src/renderer/src/mcp/commandBridge.ts` |
| 06 | 四个 bridge 改为 handler 表，仅保留少量 `call.name ===` 兼容分支 | `src/renderer/src/agent/canvasBridge.ts`、`timelineBridge.ts`、`stageBridge.ts`、`filmBridge.ts` |
| 02 | 提示词模板与风格库工具：`preset_*` / `style_*` 读写 | `src/main/agent/tools/library.ts`、`src/main/agent/main-tools.ts` |
| 02 | 素材入库与人声/背景音分离 Agent 工具 | `src/main/agent/tools/media.ts`、`src/main/agent/main-tools.ts` |
| 03 | 剪辑室字幕文件导出 Agent 工具 | `src/main/agent/tools/timeline.ts`、`src/renderer/src/agent/timelineBridge.ts` |
| 04 | 导演台截图回画布 Agent 工具 | `src/main/agent/tools/stage.ts`、`src/renderer/src/agent/stageBridge.ts` |
| 06 | 技能管理 Agent 工具：启用/禁用、创建、导入 SKILL.md | `src/main/agent/tools/skill-admin.ts`、`src/main/agent/main-tools.ts` |
| 06 | 项目管理 Agent 工具：创建/打开/导出 | `src/main/agent/tools/project.ts`、`src/renderer/src/agent/projectBridge.ts` |
| 06 | 同步 CRUD 命令映射 `toCommands` | `src/shared/agent-commands.ts`、`src/renderer/src/agent/canvasBridge.ts` |
| 06 | 统一工具入口 `commandHandlers` | `src/renderer/src/agent/commandHandlers.ts` |
| 06 | 长任务 handler 白名单校验 | `handler-allowlist.json`、`scripts/check-agent-coverage.mjs` |
| 07 | 画布保存乐观并发与多开冲突处理：`baseHash` 校验、磁盘 hash 缓存、允许多开开关、节点/连线三方自动合并、重叠冲突横幅、另存副本 | `project/manager.ts`、`shared/canvas-merge.ts`、`stores/project.ts`、`ProjectConflictBanner.tsx`、`save-canvas.test.ts`、`canvas-merge.test.ts` |
| 06 | MCP 设置页工具清单：中文标题、悬浮代码名、搜索与只读/写/危险筛选、危险项红色 | `src/renderer/src/panels/McpSettingsSection.tsx` |
| 06 | Agent 能力覆盖率校验：工具声明、handler、MCP 元数据 | `scripts/check-agent-coverage.mjs`、`agent-coverage-exempt.json` |
| 06 | MCP 时间线/导演台/拉片工具复用 CineBot 执行器 | `src/main/mcp/auto-tools.ts`、`src/renderer/src/agent/timelineBridge.ts`、`stageBridge.ts`、`filmBridge.ts` |
| 07 | 团队服务器 M7：备份调度/手动备份/恢复、备份 AES-256-GCM 加密、S3 兼容对象存储异地备份/列表/恢复、资产库配额与配额预警、多管理员审计告警白名单与登录/备份失败聚合、HTTPS/安全头/登录限流、管理页项目/成员/存储/备份管理、团队品牌水印与片头、结构化 JSON 日志与 requestId、CINELAB_FEATURES 灰度开关、镜像 tag 升级/回滚脚本 | `src/server/backup.ts`、`src/server/offsite.ts`、`src/server/alerts.ts`、`src/server/features.ts`、`src/server/log.ts`、`src/server/settings.ts`、`src/server/storage.ts`、`src/server/admin-page.ts`、`src/server/timeline-render.ts`、`src/server/http.ts`、`src/server/index.ts`、`scripts/server-upgrade.mjs`、`docs/team-server.md` |
| 07 | 移动端完整渲染端复用：手机/平板浏览器经 OpenTunnel 加载**与桌面同一套渲染端**（同一画布、节点工具栏、操作、设置），`window.api` 垫片经认证 RPC 直通主进程（全量放行），事件全量转发，媒体按 scope 直出、上传落项目 assets；窄屏自适应 + 双击建节点/双击全屏/长按菜单；3D 模型节点支持 KTX2/Basis 与 Draco/Meshopt 解码（移动端构建携带 `three` 解码器），查看器按需渲染并离屏暂停；移动服务对静态关联资源启用 gzip/长缓存并对媒体与解码器提供 ETag 304 校验；Web 适配文件选择与下载；项目中心保留客户端圆角卡片（窄屏 12px 外边距、无悬浮入口遮挡），画布悬浮入口仅画布显示且层级低于遮罩，提供设置/主题移动入口与窄屏设置页（导航横向滚动），模板/表单/CineBot 面板窄屏适配。旧轻量移动端 UI 已删除 | `src/mobile-web/`、`src/main/mobile/{rpc,rpc-registry,rpc-policy,event-tap,uploads,media-scope,server}.ts`、`src/renderer/src/components/MobileWebActions.tsx`、`scripts/check-mobile-rpc.mjs` |
| 07 | 团队服务器部署 SOP：设置页下载 Markdown、SOP 随安装包通过 extraResources 打包、复制 Agent 部署指令、打开下载文件所在文件夹 | `docs/server-deployment-sop.md`、`src/main/team/deployment-sop.ts`、`src/main/ipc/team.ts`、`src/renderer/src/panels/TeamSettingsSection.tsx`、`src/renderer/src/panels/DeploymentGuideDialog.tsx`、`electron-builder.yml`、`electron-builder.mac.yml`、`src/main/__tests__/server-deployment-sop.test.ts` |
| 07 | 团队服务器 M6：WebSocket 房间、presence 广播、客户端画布 ops 生成/深层字段合并应用、服务端转发前同步应用 ops 落盘、离线队列持久化与断线按序补发、光标/视口同步（仅同画布）、编辑中节点徽标与文本延迟合并、并发修改静默合并（无冲突横幅）、1000 节点延迟基准（全部 <200ms）、ACL/编辑租约校验、断线重连与在线人数 | `src/server/ws.ts`、`src/server/__tests__/ws.test.ts`、`src/main/team/realtime.ts`、`src/renderer/src/stores/team.ts`、`src/renderer/src/stores/team/canvas-ops.ts`、`src/renderer/src/stores/team/offline-queue.ts`、`src/renderer/src/stores/team/offline-queue-storage.ts`、`src/renderer/src/canvas/RemotePresenceOverlay.tsx`、`docs/team-server.md` |
| 07 | 团队服务器 M5：审计日志（登录/写/删/权限）、团队工作流/风格/提示词模板共享、项目模板包分享/实例化、模型参数预设共享（剔除 API Key）、管理员与个人审计 API、客户端审计入口 | `src/server/audit.ts`、`src/server/http.ts`、`src/server/projects.ts`、`src/main/team/config-share.ts`、`src/shared/model-presets.ts`、`ProjectCollabDialog.tsx`、`TeamAuditDialog.tsx`、`docs/team-server.md` |
| 07 | 团队服务器 M4：评论（成员 @ 浮窗 + `mentions` 通知、节点/时间码定位）、按用户通知与已读（顶部铃铛按钮+通知面板角标、批注 @我筛选）、WebSocket 实时通知推送、只读横幅联系 Owner 发起编辑权限申请（request-access 落记录通知 Owner、协作弹窗项目页签成员区批准/拒绝回告申请人、拒绝 24 小时冷却、横幅三态状态）、远端成员仅光标+姓名标签（无常驻视口框，点击标签跳转对方视口中心） | `src/server/collab.ts`、`src/server/notification-hub.ts`、`src/server/http.ts`、`src/server/ws.ts`、`src/main/team/client.ts`、`ProjectCollabDialog.tsx`、`collab-locate.ts`、`docs/team-server.md`；项目权限收敛为「团队可见 / 仅项目成员」两档可见性 + 成员角色，未加入成员的团队用户只读；项目管理员（manager）可管理成员/可见性但不能任命 manager 或转移所有权；Owner/admin 可通过客户端成员菜单转让项目所有权；删除项目仅 Owner/admin；旧客户端涉及 manager 的 PUT /team 返回 426；服务器管理员可在管理端角色操作中分配/取消 admin（不能改自己且至少保留一名 active admin） |
| 07 | 团队服务器 M8：远程项目 zip 导出、服务端 ffmpeg 抽帧/转码、媒体任务队列（进度/取消/结果下载）、时间线渲染（无 drawtext 的 ffmpeg 自动跳过水印、保留片头合并）、Whisper 转写 SRT、RVM 图片/视频抠像、客户端媒体入口 | `src/server/http.ts`、`src/server/media.ts`、`src/server/media-tasks.ts`、`src/server/timeline-render.ts`、`src/server/transcribe.ts`、`src/server/matting.ts`、`src/main/export/zip.ts`、`src/main/ipc/team.ts`、`TeamMediaDialog.tsx`、`docs/team-server.md` |
| 07 | 团队服务器 M3：团队资产库 content-addressed 存储、官方分区仅管理员可改、配置分类、上传/列表/下载/软删除/恢复 API、资产库本地/团队来源切换、加到画布本地缓存、teamAssetId 引用计数与删除保护、项目资产随包导入；**团队/本地资产库完全同构**（结构化特殊库上服务端：poses/styles/templates/palettes/workflows 五集合 + CRUD 路由，图片/封面/包体走内容寻址；客户端同一套网格与表单按数据源分流——本地含官方只读内容、团队数据全存服务器；提示词 `#名` token 携带 id（presetRefs）；姿势新增 team scope 下载落地；工作流包内 global 引用重绑；本地资产库补 PaletteFolderGrid 专属视图；普通资产 PATCH 补重命名/移动/标签；分享走结构化复制；工作流端点不限单文件大小） | `src/server/library.ts`、`src/server/http.ts`、`src/shared/team-schema.ts`、`src/main/team/client.ts`、`src/main/team/workflow-transfer.ts`、`src/main/team/asset-landing.ts`、`src/renderer/src/stores/team.ts`、`LibraryWindow.tsx`、`PaletteFolderGrid.tsx`、`docs/team-server.md` |
| 07 | 团队服务器 M2：自部署、账号/邀请码、项目列表、画布读写与乐观并发、项目 ACL、成员管理 UI、编辑租约、`concurrentEdit` 免独占租约与远程 409 三方合并、项目导入、时间线/导演台/拉片 JSON 远程读写、新建/软删除、资产 Range、浏览器管理页、API/客户端版本兼容与旧客户端只读、每项目写队列、多开生成锁、项目资产通道（本地投影工作区 + ingest 后流式 PUT 回传 + 持久化重试队列、assets-manifest 对账、GET 成员校验、doc DELETE、远程本地操作物化回传、ops 资产门控、播放失败态） | `src/server/`、`src/main/team/`、`src/main/ipc/team.ts`、`src/shared/team-version.ts`、`src/renderer/src/stores/generation.ts`、`src/renderer/src/stores/team.ts`、`src/renderer/src/stores/project.ts`、`TeamSettingsSection.tsx`、`ProjectTeamDialog.tsx`、`docs/team-server.md` |
| 07 | 团队项目统一中心与安全切换：居中文字 logo、本地/团队最近项目混排、1:1 封面卡片、当前项目作为首张卡片、统一新建弹窗（本地/团队来源切换，团队分支空白/模板/导入 + 可见范围；页头单行左品牌（20px）右动作（新建主按钮/打开次级/刷新带图标边框按钮且加载禁用，不加横向分隔线））、本地/团队封面更换（本地/任意画布/移除，未打开项目也可选画布；Owner/Editor 可写）、无封面统一 CineLab 图标占位、来源/角色/当前/只读/离线徽标、画布内覆盖层入口、统一保存→释放租约→断连→关闭→打开状态机；Owner/Manager/Editor 可写封面 | `ProjectCenter.tsx`、`ProjectListCard.tsx`、`ProjectCoverPickerDialog.tsx`、`TeamProjectCreatePanel.tsx`、`project-center-model.ts`、`switch-project.ts`、`TopBar.tsx`、`App.tsx`、`docs/team-server.md` |
| 07 | 团队权限/租约实时同步：服务端广播 `team_updated` / `lease_updated` / `member_removed` / `project_deleted` / `project_renamed`，客户端 `ProjectAccessState`、角色/同时编辑实时生效、只读原因横幅、刷新权限与重连兜底 | `src/shared/team-schema.ts`、`src/server/http.ts`、`src/server/ws.ts`、`src/server/lease.ts`、`src/server/index.ts`、`src/renderer/src/stores/team.ts`、`src/renderer/src/stores/team/access.ts`、`ProjectReadOnlyBanner.tsx`、`ProjectTeamDialog.tsx` |
| 07 | CineLab Server 管理端 SPA：侧边栏 + 顶部状态栏、概览/项目/成员/备份/存储/品牌/安全 7 Tab、项目管理（改名、成员权限与同时编辑开关、租约查看与强制释放、导出 ZIP、回收站恢复）、成员角色分配/取消管理员（至少保留一名）、hash 深链、独立加载、搜索/分页、深浅主题、中英、dirty 守卫、应用内 Dialog/Toast、401/403/离线/保存失败反馈、`/admin/assets/*` 静态托管、旧管理页 fallback | `src/admin/`、`src/shared/admin-schema.ts`、`src/server/http.ts`、`docs/team-server.md` |
| 01 | 本地画布批注：单击节点不显示批注；框选/多选显示统一选区工具栏（单选与多选逻辑一致）、`C` 快捷键、节点锚点跟随（节点框外扩 8px）、区域锚点固定、节点编号在虚线框外靠上/区域编号在右上角、视口裁剪与越界回退、重叠编号偏移、作者稳定配色、批注新建/详情统一为 460px 就地 Popover、打开详情收起节点工具栏与提示词输入框、新建批注期间同样隐藏工具栏但保留选区、头像+竖线时间线、任意评论/回复可回复且回复父级作者通知、每条顶部固定回复按钮、回复引用与 `回复 @某人` 同行并可点击定位、单条回复可删除且删除确认条内嵌卡片、回复与删除按钮右对齐、输入框按需出现、线程区约 3 条评论滚动、底部操作常驻、列表含回复摘要、`.cinelab/annotations/annotations.json`；写入后广播 `project:annotations-changed` 跨端实时同步（桌面窗口与移动端互见新增/回复/解决/删除） | `src/shared/annotation-schema.ts`、`src/renderer/src/canvas/annotation-model.ts`、`CanvasAnnotationLayer.tsx`、`MultiSelectBar.tsx`、`Canvas.tsx`、`CineNodeView.tsx`、`AnnotationComposer.tsx`、`AnnotationDetailDialog.tsx`、`AnnotationListDialog.tsx`、`src/renderer/src/stores/annotations.ts`、`src/main/project/manager.ts`、`src/main/ipc/project.ts`、`src/preload/index.ts`、`App.tsx` |
| 07 | 团队画布批注：`ProjectComment` 扩展 `anchorType/nodeIds/region/parentId`，评论中心全部/当前画布/未解决/@我筛选、区域定位、正文编辑、回复/解决/删除，`comment-created` / `comment-updated` / `comment-resolved` / `comment-deleted` 实时广播，通知带 `commentId/canvasId` 点击定位，Viewer 可批注、作者或 admin 可删除 | `src/shared/team-schema.ts`、`src/shared/annotation-schema.ts`、`src/server/collab.ts`、`src/server/http.ts`、`src/renderer/src/stores/team.ts`、`ProjectCollabDialog.tsx`、`annotation-model.ts`、`annotate-locate.ts`、`docs/team-server.md` |
| 07 | IPC、preload、设置、素材库、安全、更新 | `src/main/ipc/`、`src/preload/` |
| 07 | 版本更新：CNB 国内镜像与 GitHub 双源自动切换（并行探测 `latest.yml`、先到者胜、10 分钟缓存、失败回落默认源）；CHANGELOG 当前版本段落写入 `latest*.yml` 与两处 Release，设置页 Markdown 展示；顶栏更新按钮（发现新版本/下载中/已下载）未悬浮为浅蓝圆底 + 主题蓝旋转圆环，悬浮展开胶囊显示「正在更新 N%」/点击更新/点击重启安装，点击直接开始下载或重启安装，不跳设置页；顶栏导出按钮使用托盘向上箭头图标 | `src/main/update/sources.ts`、`src/main/update/service.ts`、`scripts/cnb-upload.mjs`、`scripts/changelog.mjs`、`scripts/release-notes.mjs`、`electron-builder*.yml`、`SettingsPanel.tsx`、`src/renderer/src/canvas/TopBar.tsx`、`src/renderer/src/components/Icon.tsx` |
| 07 | 模型配置弹窗保存直接写入 models.json；Agent pending 自动应用 | `SettingsPanel.tsx`、`src/main/settings/models-watch.ts` |
| 07 | 资产库根目录迁移：预检、复制、校验、切换，旧目录移入回收站，进度与取消 | `src/main/library/migrate-root.ts`、`LibraryMigrateDialog.tsx` |
| 07 | 生成完成系统通知（主进程 Notification + 品牌图标，点击聚焦窗口） | `src/main/ipc/index.ts`、`src/renderer/src/stores/generation.ts` |
| 10 | 通用 UI 组件库、浮层层级归属分组与运行时打开顺序栈、设置/素材库面板、主题 | `src/renderer/src/components/ui/`、`components/ui/layer-stack.ts`、`layers.tsx`、`scripts/check-ui.mjs`、`panels/` |
| 10 | 设置页两列布局（导航分组+搜索定位、页内页签分段）、旧深链接别名、快捷键自定义（含搜索）、技能全部显示、导入与卡片启用开关 | `SettingsPanel.tsx`、`ShortcutsSettingsSection.tsx`、`SkillsSection.tsx`、`SkillImportDialog.tsx` |
| 02 | 官方/自定义风格库（官方风格（数量以 `styles.json` 为准，当前 75 个））：按输入框居中的 620×480 浮窗、一行 8 列小封面、分类浏览、单击即应用并关闭、单选胶囊（内联提示词首行、× 角标）；资产库“风格”与风格库同源展示；已补齐 40 种 AI 画风中的 32 个新增风格 | `src/main/library/styles.ts`、`docs/style-library/styles.json`、`src/shared/style-schema.ts`、`style-prompt.ts`、`StyleLibraryDialog.tsx`、`PromptBar.tsx`、`LibraryWindow.tsx`、`StyleFolderGrid.tsx`、`style-prompt.test.ts` |
| 02 | 动作姿势库：Shisei 线稿（CC0，std+upper+sexy，231 组 / 1,011 视角，不含 duo）、动作姿势库浮窗、多选 @ 引用、参考图槽位、生成前移除 @ 标记、用户多视角组 CRUD、official/global 引用、图片/视频全能参考与 3D 模型节点图片参考（姿势图作为图片/多视图参考，不设客户端数量上限全部原样发给模型 API）、Agent pose_*、导出可选打包姿势图、卡片式网格与二级分类筛选、胶囊背景外扩、视角点加大、名称与视角分隔符统一为全角、新建表单三列、官方分类只读与自定义分类 CRUD（分类元数据不映射物理目录）、分类弹窗控件统一 28px 高、自定义分类横向排列且关闭在最右、资产库特殊库只展示一级入口、目录计数固定列对齐 | `docs/pose-library/poses.json`、`src/shared/pose-schema.ts`、`pose-mention.ts`、`src/main/library/poses.ts`、`PoseLibraryDialog.tsx`、`PoseForm.tsx`、`PoseFolderGrid.tsx`、`PoseCategoryDialog.tsx`、`PromptBar.tsx`、`agent/tools/library.ts`、`official-poses.test.ts` |
| 02 | 预设提示词：按输入框居中的 620×480 浮窗、三列卡片（标题行操作 + 全文预览）、名称胶囊任意位置插入、发送原位展开、风格置顶；胶囊宽度对齐占位、绿色无图标、连续插入不重叠；资产库“使用”插入正文；官方预设「画面去脏」只读，不可修改删除 | `docs/prompt-library/presets.json`、`src/main/library/templates.ts`、`src/shared/prompt-preset.ts`、`PresetPromptDialog.tsx`、`PromptBar.tsx`、`promptbar-model.tsx`、`LibraryWindow.tsx`、`prompt-preset.test.ts` |
| 02 | 资产库提示词卡片：按钮行统一 28px、卡片等高、新建入口位于面包屑右侧；官方项隐藏编辑/删除并显示「官方」徽标 | `TemplateGrid.tsx`、`LibraryWindow.tsx` |
| 10 | 官方社群：关于与更新页展示 QQ 群（群号可复制）、飞书交流群与 Discord 社区（可打开/复制链接） | `SettingsPanel.tsx`、`src/shared/community.ts`、`src/main/ipc/index.ts` |
| 02 | 模型配置引导：无模型时优先引导下载 model-config Skill，交给外部 Agent 生成 models.json；手动配置保留 | `SettingsPanel.tsx`、`src/main/settings/model-skill.ts`、`resources/model-config-skill/SKILL.md` |
| 02 | 工作流模板：保存画布子图为资产库 `工作流/` 目录包；本地上传/生成节点转 `workflowSlot` 占位；导演台文档打包，拉片/剪辑室占位；支持重命名、删除、更新、导入导出 zip；`modelKey`/`params` 按节点持久化 | `src/main/workflows/`、`src/main/library/workflows.ts`、`src/shared/workflow-schema.ts`、`WorkflowSaveDialog.tsx`、`WorkflowGrid.tsx`、`PromptBar.tsx` |
| 07 | 关闭确认（后台运行/退出）、系统托盘品牌 logo 与 Electron 原生右键菜单；任务栏/桌面图标再次点击统一唤醒最近活跃窗口（允许多开时同进程新建窗口）；保存失败拦截、「不再提示」仅记忆后台运行 | `src/main/tray/`、`src/renderer/src/App.tsx`、`CloseConfirmDialog.tsx`、`preferences.ts` |
| 04 | GLB 导入与真实模型渲染（视口 + 导出等待加载），失败回退 wireframe | `src/main/ipc/scene.ts`、`src/renderer/src/stage/stage-scene.ts`、`stage-render.ts` |
| 04 | 预演导出回画布：单镜标题为镜头名、整片为「<导演台名> · 成片」，不自动成组，不生成结构 JSON/提示词节点 | `src/renderer/src/stage/preview-runner.ts`、`src/main/stage/export.ts` |
| 02 | model 资产入库到 `assets/model/`，支持 `.glb` / `.gltf` | `src/main/assets/ingest.ts`、`src/main/ipc/scene.ts` |
| 02 | 图片数量批量：供应商一次只返回一张时由客户端补发单张请求凑足所选张数，共用取消信号与按张数映射的进度 | `src/main/engine/start-generation.ts`、`start-generation.test.ts` |
| 06 | 对话式白模预演编排：动作轨工具、批量计划确认、previs Skill SOP | `resources/skills/stage-previs/SKILL.md`、`src/main/agent/tools/stage.ts`、`stageBridge.ts` |
| 06 | 导演台上下文一致性：每轮精简快照 + `stage_get` 摘要扩展 + 写前软提示 | `src/shared/stage-snapshot.ts`、`pi/prompt.ts`、`pi/tools.ts`、`stageBridge.ts` |
| 04 | 手绘路径与运镜：自由曲线、相机/对象/跟随路径、Line2 3D 显示、控制点拖拽/Alt 高度、时间关键帧/速度曲线、手动关键帧保留 | `src/shared/stage-paths.ts`、`src/renderer/src/stage/StageWindow.tsx`、`StageViewport.tsx`、`StagePathInspector.tsx` |
| 04 | 参考图上传与连线：本地图片写入项目资产、创建 image 节点、图片→导演台连线、替换旧入边 | `src/renderer/src/stage/StageWindow.tsx`、`stores/canvas/slices/assets.ts`、`graph.ts` |
| 04 | 机位可视化摆位：导演视角拖机身改位置、拖注视点手柄改朝向（Alt 改高度）；选中机位不再强制切机位视角，列表双击预览画面 | `src/renderer/src/stage/StageViewport.tsx`、`stageStore.ts`、`StageWindow.tsx`、`StageInspector.tsx` |
| 04 | 新手三步向导：空场景浮层引导选起点、加人物、一键分镜；节奏三档与单人/双人/群戏预设复用自动分镜；语义术语面板折叠为高级设置 | `src/renderer/src/stage/StageBeginnerGuide.tsx`、`StageWindow.tsx`、`ShotInspector.tsx`、`StageTimeline.tsx` |
| 04 | 出片闭环增强：导出 toast 带「查看节点」定位、导出前渲染耗时提示、超 5 分钟确认与超 30 分钟拦截、UI/Agent 共用单导出锁 | `src/renderer/src/stage/StageWindow.tsx`、`stores/ui.ts`、`components/Toast.tsx`、`agent/stageBridge.ts` |
| 10 | 全屏面板顶部 40px 拖拽区：导演台、剪辑室、设置、项目中心、节点搜索、快捷键、历史与 Dialog | `WindowDragStrip.tsx`、`StageWindow.tsx`、`StudioWindow.tsx` |

## 部分实现（别当已完成）

| 模块 | 能力 | 现状 | 证据 |
|---|---|---|---|
| 02 | 图层分离：模型 `layer` 分层 + 本地图层合成 | P0–P6 已实施：节点内框选（工具栏/PromptBar 就地切换，提交后恢复）、四种输入、多选区（最多 4）、图层叠加、拖动/缩放、拖出/拖回、已分离放回、合并写回、对应 Agent 工具；P5 组件在线更新已发布（v0.5.6），详见下一行 | `src/renderer/src/canvas/nodes/LayerSplitOverlay.tsx`、`LayerEditorOverlay.tsx`、`layer-compose.ts`、`src/main/agent/tools/canvas.ts` |
| 02 | 节点内联操作编辑器 | 源内容操作（清单见 `node-operation-specs.ts`）已改为节点内 UI：裁剪、框选抠图、框选去字幕、画面裁切、扩图、重绘、擦除、元素编辑、打光、多角度、色彩校正、人像质感、片段截取、宫格切分、九宫格生成、深度动作捕捉、720 度全景图、画面推演；空模型显示去配置提示，面板内容滚动/按钮固定，提示词框完整边框；拖动隐藏浮层、媒体尺寸自愈完成；真实模型生成已用真实 Key 复测通过（用户确认 2026-12-02） | `NodeInlineEditorHost.tsx`、`InlinePromptEditor.tsx`、`InlineMaskEditor.tsx`、`InlineSphereEditor.tsx`、`InlineOutpaintEditor.tsx`、`InlineModelField.tsx`、`infrastructure.css`、`media-size.ts` |
| 02 | 图片/视频元素编辑统一：图片节点为「元素编辑」父项 + 悬浮二级菜单（元素替换/元素消除/元素修改），与视频节点一致；框选主体后裁出主体图，提示词按「图 1 中与图 N 相同的主体」做参考图匹配（Agnes 实测：用「图 N」和「移除」，不能用「参考图 N」「消除」），图片侧只发原图 + 框选裁图、不传 mask，替换图作为后续参考图；图片走 image.i2i（Data URI 参考图），视频走 Kling Omni / Seedance；旧蒙版入口保留为兼容别名 | `src/shared/subject-edit-prompt.ts`、`src/shared/generation.ts`、`src/renderer/src/canvas/nodes/ImageSubjectEditor.tsx`、`subject-edit-run.ts`、`SubjectEditOverlay.tsx`、`node-operations.ts`、`operation-model-guard.ts` |
| 02 | 组件在线更新 | 已完成（v0.5.6）：六组件 checkUpdates、24h 持久化缓存、启动后台检查、更新按钮/红点、任务占用阻断；四个组件 manifest 与 `vision-models` v2 已上传，隔离实例 v1→v2 更新跑通；修复 `portable` 平台校验；v0.7.1 起清单与资产支持 CNB 国内镜像（双源并行拉取、按命中源排序、校验失败换源），组件资产由 `cnb-mirror-components.mjs` 从 GitHub Release 同步 | `src/main/components/service.ts`、`src/main/components/manifest.ts`、`src/main/components/downloader.ts`、`src/main/ipc/components.ts`、`src/renderer/src/panels/ComponentsSection.tsx`、`src/renderer/src/stores/components.ts`、`scripts/cnb-mirror-components.mjs`、`scripts/cnb-assets.mjs`、`.github/workflows/mirror-components.yml` |
| 02 | 本地运行时组件平台矩阵 | 应用发布 Win x64 / macOS arm64 / macOS x64，组件需同矩阵；现 arm64 的 `depth-runtime` 与 `whisper-runtime` 已构建，x64 构建脚本与 CI 已补齐（Intel 的 torch 锁 2.2.2，arm64 保持 2.8.0）：`build-depth-runtime-macos.mjs`、`build-whisper-macos.mjs`、`build-depth-macos.yml` 支持 `CINELAB_MAC_ARCH=x64` | `scripts/build-depth-runtime-macos.mjs`、`scripts/build-whisper-macos.mjs`、`.github/workflows/build-depth-macos.yml` |
| 02 | 自动字幕模型 | 默认 Whisper large-v3-turbo q5_0（574 MB，MIT），whisper.cpp v1.7.6 直接支持；转录输出含词级时间（-ojf）供拉片与剪辑室共用；替换原 base（148 MB），组件页体积自动读取 manifest；已装 base 的老用户按旧版识别并提示更新（manifest v2），安装后自动删除旧 `ggml-base.bin` | `src/main/components/manifest.ts`、`src/main/components/installer.ts`、`src/main/components/service.ts`、`src/main/timeline/transcribe.ts` |
| 04 | 场景图 → 白膜 | VLM 解析已消费 sizeClass/facing/room/scale/pitch；深度校准未接，`depth` 默认为空 | `src/main/scene/analyze.ts`、`src/shared/stage-from-scene-build.ts` |
| 04 | 舞台对象资产 | 只有 human/box/sphere/plane/gltf/crowd；无家具/建筑/自然资产库 | `src/shared/scene-object-presets.ts` |

| 06 | Agent 运行时 v3（pi） | M1–M3 已接入动态 import、v2 会话、确认、撤销、自动续跑、前端新事件；M4 四空间回归通过（canvas/stage 真模型，timeline/film 桥接），正式 asar 已复测通过（用户确认 2026-12-02） | `src/main/agent/pi/` |
| 12 | 界面中英双语 | 全量完成：P0 基础设施、P1 壳层与设置、P2 画布与节点、P3 剪辑室与导演台、P4 节点操作 labelKey + CineBot + 内置内容、P5 英文 e2e 8 页面与 `check:i18n --strict`；561 处主进程裸 Error 已错误码化（仅剩 7 处取消语义），`errors` 拆为 `errors` + `errors-app`（21 namespace）；新建默认名称按当前语言生成，旧数据保留原名；资产库目录固定英文并自动迁移 | `src/shared/i18n/`、`src/main/i18n/`、`src/renderer/src/i18n/`、`scripts/check-i18n.mjs` |

## 仅文档 / 计划中

| 模块 | 能力 | 文档 | 状态 |
|---|---|---|---|
| 04 | 四视图、EDL | 同上 | 按需 |

## 维护规则

1. 能力状态变化时，只改本表，不改方案文档的「已实现」表述。
2. 新增能力：先有代码与测试，再标「已实现」；只有文档的标「仅文档」。
3. 删除能力：从本表移除，并在对应模块文档的「已知限制」里说明。
4. 每季度或每次发版核对一次；`docs/README.md` 的最后核对日期同步更新。
5. 文档漂移由 `check:docs` 自动核对（版本头、日期先后、MCP 工具数与 React Flow 版本断言、`AGENTS.md` 路径）；能力文档新鲜度由 `check:doc-freshness --strict` 阻断；模块归属单一真相源为 `scripts/code-map-modules.json`。
