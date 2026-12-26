# 11 功能索引

日期：2026-12-14
状态：现行
适用版本：v0.8.5
最后核对：2026-12-26
> 2026-12-26：移动端导演台视口控制区移出画面——`MobileStageViewport` 改为上方画布区（`clamp(190px, 28dvh, 270px)`，仅保留顶部玻璃 chip 与绘制/加载/空场景提示）+ 下方 `bg-surface` 控制区（变换分段控件含聚焦同轨 32px、播放行 + 单镜/整片切换）；画布内不再叠放播放条/变换条，机位视角与无选中时自动缩短；移动 Web 392×846 浅/深主题实拍与整片切换验证通过；证据：`.opencode/handover/evidence/mobile-web-stage-ui-{viewport,camera-view,dark}.png`。
> 2026-12-26：移动端导演台 UI 细节优化——顶部视角/天气/画幅 chip 统一为全局玻璃 `secondary`（`!bg-[var(--ctl-glass)]`），变换条/播放条/手绘提示统一 `STAGE_OVERLAY_PANEL_CLASS`（12px 圆角 + `--ctl-glass` + `--shadow-float`，去掉深色 `--media-scrim`/`h-11`/分隔线）；新增共享 `MobileStageCameraMovePresets` 卡片（5 个运镜预设单行横滑不换行、独立图标、当前预设高亮），机位/镜头面板共用；镜头面板重排为镜头选择行（prev/next/添加/删除）+ 运镜预设 + 智能分镜（两列）+ 当前镜头（时长、关键帧两列捕获、删除关键帧、0 帧提示）+ 成片顺序；`Icon.tsx` 新增 16 个语义图标并替换 dock/工具面板/运镜/路径/关键帧/保存/导出等误用图标；i18n 补 `mobile.cameraMovePresets` 等 6 键。验证：移动 Web 392×846 浅/深主题截图、预设置 `cw=sw=334` 无截断、点击推近生效、`window.__errs=[]`；证据：`.opencode/handover/evidence/2026-12-26-mobile-stage-ui-polish.md`。
> 2026-12-26：导演台截图画幅与成片干净画面修复——截图到画布按选中机位画幅 720p 短边输出无黑边 PNG（`resolveStageCaptureAspect`/`stageCaptureSize`；机位/导演视角均按选中机位画幅，临时重设渲染缓冲后取图并恢复视口），桌面/移动/Agent 共用 `StageViewport.registerCapture`；整片/每镜预演默认干净画面，不烧录镜号/时间码/台词字幕（移除 `composeOverlay`/`renderOverlay`/`labels`/`formatTimecode` 与 `render.shotLabel` 文案），台词仍保留在 `shot.caption` 供分镜表/分镜脚本。证据：`src/shared/stage-preview.ts`、`StageViewport.tsx`、`stage-render.ts`、`src/main/stage/export.ts`、`.opencode/handover/evidence/2026-12-26-stage-capture-export-fix.md`。
> 2026-12-25：移动端导演台全量适配——解除 `stageStore.openStage` 的移动端拦截与 `mobileWeb.stageDesktopOnly` 提示，恢复 AddNodeMenu/StageNodeView/移动节点 dock「打开导演台」入口；`StageWindow` 的 `isMobileWeb()` 分支渲染竖屏 `stage/mobile/*`（顶栏更多菜单、3D 视口卡片、对象/机位/镜头/属性/工具 dock 面板、`.cm-mobile-dock` + MobileAgentButton）：顶栏更多菜单（导入参考图/模型/全景背景、路径绘制、场景图→白模+视觉模型、导出设置/截图、撤销重做/保存）；视口卡片（导演/机位视角切换、光照预设名称/高亮、六画幅切换、播放条[回到开头/播放/单镜·整片/时间码/当前镜头]、变换工具条+聚焦、手绘覆盖层提示与取消、加载/空场景/新手向导）；面板（对象：添加基础对象/道具预设搜索/多选打组；机位：prev/next/添加/参数摘要/绑定镜头/一键运镜；镜头：镜头条/时长/成片条目上下移/移出/镜头库/成片时间条/相机关键帧+动作轨触控拖动/捕获与删除关键帧/自动分镜[主体多选]/按对白分镜 Dialog；属性：嵌入 `StageInspector` embedded 32px；工具：变换/视角/聚焦/播放范围/撤销重做/保存/删除/手绘路径/垂直拖动开关）；导出/隐私/长导出确认共用 `StageExportOverlays`/`StagePrivacyDialog` 与 `useStageExport`；`StageViewport` 移动性能档（`antialias:false`、像素比≤1.5、`touch-action:none`、多指点击抑制、点击阈值 10px、gizmo/控制点/注视点热区放大、`pathDragHeightMode` 垂直拖动替代 Alt）；`StageInspector`/`StagePathInspector` 增加 embedded 触控控件；`StageBeginnerGuide` 宽度响应式；桌面/移动共享抽取 `useStageExport`/`useStageCanvasBridge`/`useStageDraw`/`StageDrawOverlay`/`StageDialogs`/`stage-list-actions`，桌面端布局与行为不变。验证：`typecheck`、新增 `stage-list-actions.test.ts` 与 `mobile-stage-utils.test.ts`、stage 单测、`check:ui`（无新增违规）、`check:i18n`、`check:docs`。证据：`src/renderer/src/stage/mobile/*`、`src/renderer/src/stage/{useStageExport,useStageCanvasBridge,useStageDraw,stage-list-actions,stageEmbedded}.ts`、`StageWindow.tsx`、`StageViewport.tsx`、`StageInspector.tsx`、`StageDialogs.tsx`、`mockups/mobile-stage-design.{html,png}`、`.opencode/handover/evidence/2026-12-25-mobile-stage.md`。
> 2026-12-24：剪辑室成片节点简化与可见连线——剪辑室节点仅保留实时预览/导出/状态并恢复右侧输出 `+`；首次导出在右侧创建普通视频节点并连可见关系边（`data.relation='studio-film'`），后续导出追加版本不截断且边唯一；成片节点移除定制徽标/返回/删除版本入口，回归普通视频节点；删除关系边解绑、复制不复制成片与边；支持右侧 `+` 手动绑定视频节点；旧 `studio.outputs`、旧 `film`、上一版无连线项目加载迁移并按需补齐关系边。入口：`src/renderer/src/stores/studio-film.ts`、`src/renderer/src/stores/canvas/slices/{assets,graph,history}.ts`、`src/renderer/src/canvas/nodes/{StudioNodeView,CineNodeView}.tsx`、`src/renderer/src/studio/useTimelineExport.ts`。
> 2026-12-22：导演台当前光照预设名称显示——顶栏光照按钮显示当前预设名（雨天/雪天/日戏等），菜单本地化并高亮当前项，`resolveStageLightingPreset` 由光照值反查预设。
> 2026-12-22：导演台当前运镜名称显示——右侧「镜头」tab 一键运镜与时间线「运镜」按钮显示当前运镜名称（预设名/手绘路径/语义运镜/手动运镜/运镜预设），`StageShot.cameraMove` 持久化当前预设并在替换轨迹时清除，菜单当前预设高亮。
> 2026-12-22：导演台路径面板「重新生成轨迹」快捷按钮——未选中路径时也直接显示在路径列表下方；补相机关键帧 `source` 校验回归测试。
> 2026-12-21：导演台六种画幅与画幅切换修复——画幅扩展为 `16:9 / 9:16 / 4:3 / 3:4 / 21:9 / 1:1`；机位视角/播放按画幅居中加黑边、导演视角机位视锥按真实画幅；切换机位画幅同步绑定镜头 `shot.aspect` 与导出尺寸（720p 六种尺寸、1080p 等比）；导出混合画幅整片居中留黑；Agent 工具枚举同步；分镜 `2.39:1` 映射 `21:9`。
> 2026-12-21：导演台 UI 优化——预设/基础对象创建名与类型标签跟随客户端语言（`sharedLanguage`、`addPresetObject`、`stage_add_object`、分镜/场景图导入）；灯光/检查器 label 不换行；左侧「对象/机位/镜头」tab 与右侧「属性/镜头/灯光」tab，选中自动切换且灯光 tab 不打断。
> 2026-12-21：导演台手绘运镜保护与天气粒子覆盖——运镜预设/语义帧加 `source` 标记，路径重新生成自动替换预设/语义帧、保留手动帧；路径面板「重新生成轨迹」；套用预设 toast 提示可切回；雪/雨粒子盒随相机视距自适应（24–180m×18–80m）并围绕视线焦点，雪 1600 点/雨 1200 线。
> 2026-12-21：导演台整体优化——视口按需渲染/对象复用/单一播放时钟、历史结构共享与连续操作合并、导出并行 worker/二进制帧/硬件编码回退/质量档与导出设置对话框（分辨率/帧率/质量/区间/items）、14 个 stage 快捷键与保存状态机、道具白模预设菜单、运镜方向修正、动作轨编辑 UI、独立灯光实体、场景图深度校准、分镜→StageDoc 多角色/道具/动作轨、glTF 外部资源内嵌、9 个新 Agent 工具（注册 149 / MCP 156）、顶栏与菜单拆分。
> 2026-12-21：剪辑室整体优化（单一批次）——导出并行 worker/硬件编码/二进制帧通道/质量档，快速路径对默认空 V2 生效；预览播放头隔离与按容器分辨率绘制，裁剪/背景/逐词字幕高亮，WebAudio 预览淡入淡出与音量 0–4；Immer 历史结构共享与连续拖动合并；多选/框选/剪贴板、轨道管理、可编辑音量/淡入淡出/blend/crop/背景；字幕重叠截短、词级时间；文案成片、分镜组一键成片、音乐卡点；Agent 多轮时间线 diff；同节点多版本 references；保存状态机；新增 MCP/Agent 工具 5 个。
> 2026-12-20：http-template 支持音频与 3D 模型——音频与 3D 分支均可经 `adapter: "http-template"` 自定义模板生成（图像/视频原有路径保持不变）；模板新增 `{{uuid}}`（任务级 `runId`，重试一致）、`{{provider.origin}}`、request headers 变量解析、`poll.resultBaseUrl` + `poll.resultAuth` 相对地址鉴权下载、Content-Type/Content-Disposition 文件名与 MIME 识别、`outputMime` 兜底；音频结果保存为 MP3/WAV/OGG，3D 结果保存为 GLB/OBJ/FBX/STL/USDZ；自定义模型校验补 `model3d.generate`，3D http-template 自动推断 `text-to-3d` / `image-to-3d`；`docs/models.md` 与模型配置 Skill 同步。
> 2026-12-20：移动端 PromptBar、预览浮窗与网络恢复修复——PromptBar 底部选项区可横向滑动、发送/高级设置固定右侧，工具行移动端滑动增强并去掉重复展开按钮，输入框去除焦点蓝框；预览工具栏二级菜单挂载到预览遮罩内部避免被 `backdrop-filter` 遮住；移动 Web 网络请求失败转为 `mobileWeb.networkError` 本地化文案，自动保存网络失败静默退避重试；PromptBar 输入显式设定与镜像一致的字号/行高，修复 `@` 提及后光标错位。
> 2026-12-20：关于与更新页重构与启动超时兜底——产品身份卡改上下两行（`BrandIcon` + `BrandWordmark` + 版本胶囊；操作行仅保留 GitHub 仓库 / MIT 协议 / 打开日志目录三个 `secondary` 按钮），移除未上线的官网占位按钮、`ABOUT_WEBSITE_URL`、`globe` 图标与 `about.website*` 文案；更新合并为单 `SectionShell`，新增「更新记录」行复用 `ABOUT_CHANGELOG_URL`（GitHub Releases），`UpdateNotes`「完整日志」同址；官方社群统一为 `SettingGroup` + 三列提亮行块；`main.tsx` 挂载前偏好/语言/i18n 等待加 3s 超时兜底，`theme-init.js` 静态首帧加 12s 看门狗与「重新加载」按钮。
> 2026-12-20：设置页签分段控件与图标按钮回归修复——`SettingsTabs.tsx` 改下沉灰色轨道 + `secondary` 提亮选中项（`role=tablist/tab/aria-selected`、方向键/Home/End），统一模型与运行时/MCP/资产与存储页签；`Icon.tsx` 加 `shrink-0`；将 `TopBar`/`StatusBar`/`BottomBar`/`WorkflowManageDialog`/`MobileWebActions`/`ToolbarSettings`/`ModelConfigDialog`/`ModelAdvancedOverrides`/`StudioNodeView`/`AudioPlayer` 共 30 处被 `Button size="sm"` 的 `px-2.5` 挤压的图标按钮改为 `IconButton`，恢复 16px（紧凑 12–14px）图标与 28/32px 方形点击区；`docs/ui-kit.md` 记录纯图标按钮规范；`check:ui` 无新增（基线 101）、`typecheck` 通过。
> 2026-12-19：设置页分组与主题切换重做——`tokens.css` 新增 `--surface-inset` 与固定 `--theme-preview-*` token；`SectionShell.tsx` 拆出 `SectionHeading`/`SettingGroup`（下沉容器 + 可选 11px 二级标题），`Field.tsx` `SettingRow` 改 `min-h-[52px] rounded-md bg-surface-raised` 提亮行块 + 悬停 `bg-surface-hover`；`AppearanceSection` 主题切换改三列主题预览卡（深/浅/跟随系统固定迷你预览 + 18px 圆形对勾，radiogroup/radio/方向键切换），`useTheme.ts` 改共享外部 store 统一 App 顶栏与设置页主题状态；`GeneralSettingsSection` 语言/启动/生成接入 `SectionShell`/`SettingGroup`（默认模型/生成策略/历史记录三组），`CloudStorageSettingsSection`/`TeamSettingsSection`/`MobilePairingSection` 外层与自定义内容统一分组行块；新增 5 个中英分组标题 key；桌面浅/深实测正常，`check:ui` 无新增（基线 101）、`typecheck` 通过。
> 2026-12-19：死代码与交互门禁清理——删除无引用旧组件 `MobileSheet.tsx` 与未使用 `TimelineSummary` 导出，移除 `CineNodeView` 预览工具条空 `onExpand` 回调，仅清理无行为变化；`map:code` 同步文件与导出清单，`check:dead-code --strict` 新增 0、`check:interaction --strict` 0 条、`verify:ci` 通过。
> 2026-12-19：全仓设计规范审计与 P0→P2 修复——文字对比度与 10px 字号下限、Textarea/Switch/Select 原语圆角与 Select 12px 间距、管理端首帧主题/启动占位/弹窗关闭钮/旧兜底页重写、TopBar 与画布右键全量 `MenuItem`、媒体叠层 `--media-*` 与状态软底 token、133 个控件高度覆盖迁移/AgentPanel 等改 `IconButton`、移动端 shell 圆角与 `--cm-layer-*` token、`check:ui` 新规则与基线收紧到 101 处（`docs/ui-kit.md` 记录受控例外）。
> 2026-12-19：启动加载页与失败页——`AppBootScreen`（loading / error）：图标 + 字标 + 进度滑块 + `--boot-*` 光晕点阵；8s 慢网提示 / 30s 超时与重试、返回项目中心；`project.ts` `retryBootstrap` / `backToProjectCenter` / `bootstrapSeq` 与 `phase: 'error'` 接入；两个 `index.html` 静态首帧占位、`theme-init.js` 首帧主题、`window.ts` 底色随主题、`main.tsx` 偏好与语言并行。
> 2026-12-19：移动端剪辑室工具栏与素材区优化——移除时间线上方横向工具条 `.tools-row`，底部 dock 改「素材 / 属性 / 工具 / 导出」+ CineBot，「工具」在 dock 上方锚定 `MobileStudioToolsPanel`（编辑/字幕/时间线三组，按钮 32px、选中淡蓝底主题蓝字，开关/缩放保持打开、动作类关闭、Esc/点外关闭，`useMobileTimelineTools` 集中工具状态）；`MobileStudioTimeline` 改 `forwardRef` 暴露 `zoomBy(factor)`；预览卡片 stage 上限 `21dvh`，时间线外框与左侧固定添加列共享 `max-h-[min(214px,28dvh)]` 且纵向滚动同步，工作面板 `min-h-[160px]` 保证素材卡完整显示；素材横向列表支持鼠标拖动/Shift+滚轮横滑与右侧渐隐遮罩；新增 `mobile.tools` / `mobile.toolsEdit` 中英文案。真实移动 Web 验证：392×665/846、392×640、360×640 素材卡 96×81 完整可见，工具面板 332×301 距 dock 8px 不遮挡预览，时间线滚动同步 `addY 273→249`，吸附/磁性/缩放 100%→160%/切割 active/选择/Esc 均通过，素材拖动 0→100、Shift+滚轮 100→60、点击添加与撤销重做 1→2→1→2→1，`ERRORS []`。
> 2026-12-19：移动端剪辑室（对齐桌面全功能；导演台入口后于 2026-12-25 恢复）——`StudioWindow` 在移动 Web 下渲染竖屏布局（`studio/mobile/`）：顶栏（返回/标题/已保存/更多：画幅比、导出编码、导出字幕 VTT）、预览卡片（surface 卡片内按画幅比居中比例盒，9:16/16:9 等真实缩放留白；空态同比例虚线框；`renderer.ts` `ensureVideo` 改用 `getAttribute('src')` 比较修复移动 Web 相对 URL 视频预览黑屏）+ 播放条、底部 dock 复用画布 `.cm-mobile-dock`（40px/32px/14px）、时间线（工具行横滑：选择/切割/播放头分割/字幕/自动字幕/导入字幕/撤销/重做/吸附/磁性/缩放；左侧固定列每条轨道一枚着色「＋」添加按钮且横滑不动；右侧横滑标尺/轨道/片段/播放头/标记，奇偶底色交替、无横向分隔线；触控点选、选中片段大裁剪把手、长按拖动、切刀点按分割、纵向多轨）、工作面板（`flex-1` 填满、与 dock 8px 间距：素材四来源点击添加到目标轨道/主轨/音频轨；属性嵌入 `InspectorPane` 全量内容可展开/收起）、底部 dock（素材/属性/字幕/分割/导出 + CineBot）；导出成片复用 `StudioNodeView` 同链路（进度/取消/成片回写），支持导出 VTT；移除 `openStudio` 移动端拦截并恢复新增菜单、长按空白菜单、多选/分镜、剪辑室节点按钮与移动节点工具栏「剪辑室」入口；移除 `mobileWeb.studioDesktopOnly`。
> 2026-12-19：双击预览重做与空白双击菜单修复——图片/视频双击预览统一走 React 预览（媒体占满中部舞台、顶部标题+关闭、下方节点工具 dock：下载/主操作/入画布库/更多，操作经 `runNodeCommand` 复用 NodeToolbar，带菜单操作移动端转既有工具表，桌面端走 activate 默认流程），移动手势层双击节点改经 `requestNodePreview` 触发（音频/文本等仍走原生预览）；空白双击松开由 touchend 未移动分支显式打开建节点菜单（120ms 延迟避合成 click 关闭、菜单已开不重复，第二下按住拖动仍框选）。
> 2026-12-19：移动端选中已创建分组/分镜组时，分组工具栏统一迁入底部 dock 行（重命名/排列/颜色/解组/批注/复制/删除，分镜组同步补批注/复制/删除，图标+文字 40px 卡片可横滑），节点上方浮动的批注按钮并入底部 dock 不再显示，不再浮在画布节点上方造成偏移裁切。
> 2026-12-19：项目中心打开首屏加速——本地最近项目先渲染，服务器列表与团队项目列表后台异步加载，不可达团队服务器的 5 秒超时不再阻塞项目卡片（`loadServers({ refreshProjects: false })`）。
> 2026-12-19：同步 3D 模型节点与浮层层级治理，移动端层栈整体上移保证弹窗/菜单/选择器/节点原位编辑高于移动端固定浮层。
> 2026-12-19：移动端远程适配与体验修复——补齐二进制上传/下载 Web 适配并收紧 RPC 门禁；配对会话有效期改为按设备独立设置（配对弹窗选择+设备行下拉）；姿势库圆点单行主题蓝、轻点空白取消选中、双击空白拖动框选；隐藏重复顶部控件与资产卡加号；底部 dock 按可视视口定位，历史/资产库/项目中心浮窗修正居中、安全区、留白与横向滚动；姿势库分类单行横滑且管理分类固定右侧；移动 Web 补充 favicon/app-icon/manifest 展示 CineLab 图标；框选无提示 toast、松手显示统一多选 dock 与选区外框。
> 2026-12-17：移动端控件高度由 36px 收紧为 32px（Button/IconButton/Input/Select、导航胶囊、路径/目录按钮、菜单项与移动 Web 新建项目/打开项目表单）；项目中心「选择工作流」弹窗移动端改为一排 2 列 16:9 紧凑卡片（操作按钮 24px）；移动 Web 新建项目表单支持可选「保存目录」（`parentDir`），项目中心头部移动端按钮移至品牌 logo 右侧单行并隐藏「打开已有项目」、刷新/主题按钮补边框（桌面端刷新同步为边框按钮）；移动 Web 修复项目封面（补齐 cover RPC 别名，本地选图上传临时文件后经 `project:cover-set-local` 写封面），移动端禁用 `AppTooltip` 提示避免滞留；选择工作流弹窗的空白项目预览区与工作流卡片预览区支持点击直接新建项目（桌面/移动端一致）；设置「移动端配对」分区调整为 配对与远程访问 → 已配对设备 → 服务器密码，设备「撤销」增加危险二次确认弹窗；新增新设备会话有效期设置（7 天 / 30 天默认 / 永久），仅影响后续配对，设备列表展示到期时间；配对弹窗点击「编辑」后显示连接地址输入框与取消/保存（默认隧道 URL，可改自定义域名/反向代理并重建二维码，非法地址提示，保存前经 `/api/health` 校验地址可达且为 CineLab 服务，并提示可使用自己的中继服务器/反向代理（需支持 WebSocket））。
> 2026-12-17：移动端浮窗全屏清理与资产库重做——资产库移动端改为四周留白 16px + 圆角 16px + 边框阴影 + 模糊遮罩的 framed 浮窗（头部两行：标题/本地·团队分段/选择/关闭 + 全宽搜索与清空；顶层分类胶囊 + 面包屑 + 「目录」弹窗；2 列 4:3 圆角缩略图卡片 + 「添加到画布」+ 锚定「更多」菜单；底部计数 + 上传素材主按钮、多选两层操作条），团队资产卡同步精简；CineBot 面板、双击节点预览改为 framed 浮窗；移动 Web 适配层新建项目/打开已有项目表单由底部抽屉改为居中 framed 弹窗；媒体预览遮罩补 safe-area 与模糊。
> 2026-12-16：移动端专属触屏交互重构（并同步上游项目中心新版头部/动效）——底部 dock 上下文切换（全局 / 单节点固定「提示词/工具栏/复制/断开连接/删除」含置灰 / 多选条横向滚动），文本节点额外提供「编辑文本」；仅 PromptBar 提示词输入使用底部编辑抽屉（文本节点「提示词」走 PromptBar，独立「编辑文本」打开文本编辑器）；节点工具栏为底部单行横向滚动工具栏 + 二级锚定小菜单；CineBot 仅在未选中节点的全局工具栏右侧同一行出现；其余浮窗均不使用底部抽屉：库/历史/批注/协作/通知/文本与媒体编辑/大型表单列表改为四周留白、圆角边框与模糊遮罩的 framed 浮窗面板，独立表单/确认/项目模板/目录管理居中模态或居中浮窗卡片，顶部菜单/模型/参数/提及/二级菜单/项目卡更多/上下文菜单均保持锚定；节点搜索为顶部浮窗搜索面板；添加节点为与客户端一致的纵向列表 + 搜索锚定浮层，节点搜索为顶部浮窗；移动端 Button/IconButton/Input/Select 标准控件统一 32px（显式 `!h-*` 紧凑控件保留），卡片常规操作 28px、角度点 18px 触控/8px 圆点；动作姿势库卡片左右滑动切换视角，资产库姿势封面同步修复角度点；项目中心同步新版左品牌右动作头部，移动端隐藏团队服务器与需桌面设置的入口（团队来源/连接、未配置模型去设置、管理技能、检查配置/组件、内联配置按钮、只读登录/升级）；桌面 hover-only 常显、搜索/历史/模板表单与媒体预览适配；全局工具栏移除桌面选择/移动工具切换按钮。
> 2026-12-15：远端 Agent 回合与手机会话绑定；媒体 scoped URL、拖拽、双指缩放、长按菜单已完成端到端验收。
> 2026-12-15：移动端完整渲染端复用落地；事件订阅通道推导修复后，流式输出与进度事件在移动端实时同步。
> 2026-12-15：移动端 UI 与客户端对齐——项目中心圆角卡片、画布悬浮入口仅画布显示且低于遮罩、设置/主题移动入口与窄屏设置页、模板/表单/CineBot 窄屏适配；提示词输入条与节点操作栏视口自适应、状态栏抽屉内容宽度、模型配置弹窗层级与窄屏适配。
> 2026-12-15：移动端按“画布遥控器”收口——设置入口退场（桌面级设置统一拦截提示去桌面端）、剪辑室/导演台入口隐藏并拦截（后续分别于 2026-12-19、2026-12-25 恢复）、桌面路径导出/工作流导入导出/批量导出隐藏（保留单素材与文字下载）、快捷键与更新提示等桌面专属入口隐藏。
> 2026-12-15：移动端触屏补齐与窄屏弹窗适配——撤销/重做按钮、空白长按画布菜单（粘贴/上传/标注/撤销重做）、多选条窄屏换行、端口与按钮热区放大；ToolbarSettings/AiOperationDialog/SphereDialog、PromptBar 风格/配色/动作/预设弹窗、资产库 LibraryWindow 窄屏适配。
> 2026-12-15：移动端软键盘可视视口适配（`--app-height` / `--keyboard-inset`，底部入口/抽屉避让键盘、PromptBar 按可见视口夹取）；补全其余固定宽高弹窗与节点原位编辑覆盖层的窄屏约束。
> 2026-12-15：跨端画布同步、移动端工具栏抽屉/空状态自适应/打开与新建项目表单已落地。

> 2026-12-13：v0.7.0 集成——团队协作服务器与资产库同构、设置页两列重做、逐帧拉片完善（VLM 提示词兜底拼装、音轨转录词级时间并入镜头台词、拉片卡完整度预检、音效峰值事件）；时间线渲染在无 drawtext 的 ffmpeg 上跳过水印降级。
> 用途：出方案前先按关键词搜这张表，判断「已有实现」还是「需要新建」。
> v0.6.2 同步：模型适配扩展、模型配置简化、Discord 社群入口。
> 原则：搜到就复用或扩展；搜不到再读对应模块地图确认，最后才新建。
> 新增/删除能力后，同步更新本表与 [08-capabilities.md](08-capabilities.md)。

## 使用方式

1. 用需求里的关键词在本表搜索；
2. 命中：读「入口」文件，确认能否复用或加参数；
3. 未命中：读对应模块地图（01–10）与 `_generated.md`，确认是否已有类似能力；
4. 方案里写「已有实现检查」：复用 / 扩展 / 新建，并说明理由；
5. 实现后更新本表、08 与模块文档。

## 画布与节点

| 关键词 | 已有实现 | 入口 | 状态 |
|---|---|---|---|
| 节点类型 | text/image/video/audio/study/model3d/studio/film/video-op/stage | `src/shared/canvas-schema.ts` | 已实现 |
| 3D 模型节点 | 双击/本地上传 glb·gltf·obj/图片节点「转 3D 模型」新建并连线；卡片只显示 three 查看器（Meshopt/KTX2/Draco 解码、旋转/缩放/平移、视角记忆、自动缩略图）；上方 NodeToolbar：截图当前视角（点击展开背景二级菜单：透明/纯白底/深色 #161618，默认纯白，选背景即截图）、环拍 6 视角组图（共用背景）、更多·生成：重贴图（节点原位内联编辑器，同元素编辑）、更多·导演台：添加导演台机位（连线并加入模型 gltf 对象 + 按对象位置建机位）、更多·编辑：重置视角；下方 PromptBar（模型/参数/提示词、动作姿势库对 3D 开放、参考图不设客户端数量上限全部原样发 API、多图参考槽位角标视角分配，参数逐项标题、无 AI 水印）；连线导演台自动加入 gltf、断线移除 | `src/renderer/src/canvas/nodes/Model3dViewer.tsx`、`Model3dNodeBody.tsx`、`model3d-actions.ts`、`model3d-roles.ts`、`InlineModel3dRetextureEditor.tsx`、`model3d-stage.ts`、`src/renderer/src/stage/stage-model-objects.ts`、`node-operations.ts`、`node-operation-runner.ts`、`PromptBar.tsx`、`promptbar/SlotViewRole.tsx`、`lib/gltf-loader.ts`、`src/renderer/src/stage/stage-model-edge-sync.ts`、`src/main/providers/volcengine-3d.ts`、`tripo.ts`、`meshy.ts` | 已实现 |
| 连线、分组、框选 | `CanvasCommand` 8 种命令 | `src/shared/canvas-commands.ts` | 已实现 |
| 节点工具栏操作 | 操作数以 `node-operation-specs.ts` 为准；默认主区图片/视频各 6 项（生成与编辑高频项），上限 6 可在工具栏设置自定义；动效反馈见画布模块（浮层入场/加号放大/节点脉冲/拖放提示） | `src/shared/node-operation-specs.ts` | 已实现 |
| 视频画面裁切 | 6 档预设 + 自定义宽高比，居中裁切 | `src/shared/media.ts`、`src/renderer/src/canvas/nodes/VideoCropDialog.tsx`、`src/main/media/video.ts` | 已实现 |
| 文本节点所见即所得 | Milkdown 核心、Markdown 输入规则、无预览切换和格式工具栏 | `src/renderer/src/canvas/nodes/WysiwygMarkdownEditor.tsx`、`TextEditorDialog.tsx` | 已实现 |
| 文本节点结构化文档 | 剧本/分镜/锚定/备注四种 `doc`；剧本按 `【场景X】` 解析、分镜按九列表格解析（含生成方式/提示词列）；解析错误行号、类型徽标、编辑器内类型选择 | `src/shared/story-schema.ts`、`src/shared/shotplan-schema.ts`、`src/shared/canvas-commands.ts`、`CineNodeView.tsx`、`TextEditorDialog.tsx` | 已实现 |
| 节点搜索 | 当前画布全部节点/分组、标题/类型/正文/提示词/模型/来源素材/输出文件、空输入默认列表（最近定位分区 + 全部节点分区）、类型筛选、选中居中 | `src/renderer/src/panels/NodeSearch.tsx`、`src/renderer/src/canvas/node-search.ts`、`src/renderer/src/canvas/node-search-history.ts` | 已实现 |
| 整理画布 / 自动布局 | 分层 + 重心排序 + 居中；孤立节点网格、多分量按行；全画布 / 选中 / 分组入口；超 1500 节点降级；异常时保持原位并提示 | `src/shared/canvas-layout.ts`、`src/renderer/src/stores/canvas/slices/history.ts`、`GroupToolbar.tsx`、`MultiSelectBar.tsx` | 已实现 |
| 版本栈、上游引用 | `OutputRef` + `clearEdgeReferences` | `src/renderer/src/stores/canvas-model.ts` | 已实现 |
| 项目画布、多画布 | `.cinelab` 项目 | `src/main/project/manager.ts` | 已实现 |
| 素材库 | 全局/项目素材、标签、模板 | `src/main/library/` | 已实现 |
| 上传素材与 @ 引用 | 本地上传/上传素材写入项目 `assets`（`scope: project`），不自动进资产库；保存到资产库为显式操作；@ 菜单按 `scope:path` 去重 | `src/main/ipc/project.ts`、`src/main/assets/ingest.ts`、`src/renderer/src/canvas/context-actions.ts`、`promptbar-model.tsx` | 已实现 |
| 提示词栏、参数面板 | PromptBar、ModelMenu、ParamPanel | `src/renderer/src/canvas/PromptBar.tsx` | 已实现 |
| 节点生成配置持久化 | `modelKey` / `params` 随节点保存，切换节点恢复 | `src/shared/canvas-schema.ts`、`PromptBar.tsx` | 已实现 |
| 工作流模板、占位节点 | 画布子图保存为资产库 `工作流/` 目录包；`workflowSlot` 占位；导演台打包、拉片/剪辑室占位；导入导出 | `src/main/workflows/`、`src/main/library/workflows.ts`、`src/renderer/src/canvas/WorkflowSaveDialog.tsx`、`panels/library/WorkflowGrid.tsx` | 已实现 |
| 画布批注 | 单击节点不显示批注；框选/多选显示统一选区工具栏；460px 就地时间线卡片、任意评论/回复可回复、回复通知父级作者、每条顶部回复按钮、引用摘要与「回复 @」同行并可点击定位、单条回复可删除且确认条内嵌卡片、回复与删除按钮右对齐、打开详情收起节点工具栏与提示词输入框、新建批注期间同样隐藏工具栏但保留选区、输入框按需出现、线程区约 3 条评论滚动、底部操作常驻、列表含头像/回复摘要；节点框外扩 8px、区域固定、节点编号在虚线框外靠上/区域编号右上角、越界回退、编号/虚线层、视口裁剪、重叠偏移、作者配色；本地列表定位/解决/删除；本地批注写入广播 `project:annotations-changed` 跨端实时同步（桌面窗口与移动端互见新增/回复/解决/删除） | `src/shared/annotation-schema.ts`、`src/renderer/src/canvas/annotation-model.ts`、`CanvasAnnotationLayer.tsx`、`MultiSelectBar.tsx`、`Canvas.tsx`、`CineNodeView.tsx`、`AnnotationComposer.tsx`、`AnnotationDetailDialog.tsx`、`AnnotationListDialog.tsx`、`src/renderer/src/stores/annotations.ts`、`src/main/project/manager.ts`、`src/main/ipc/project.ts`、`src/preload/index.ts`、`App.tsx` | 已实现 |
| 团队批注/区域评论 | 评论中心全部/当前画布/未解决/@我；`Canvas 1 · 区域` 与「定位区域」；回复线程、正文编辑；`comment-created/updated/resolved/deleted` 实时；通知点击定位；Viewer 可批注 | `src/shared/team-schema.ts`、`src/server/collab.ts`、`src/server/http.ts`、`src/renderer/src/stores/team.ts`、`ProjectCollabDialog.tsx`、`annotate-locate.ts` | 已实现 |
| Server 管理端 SPA | 侧边栏 7 Tab、hash 深链、独立加载、搜索/分页、深浅主题、中英、dirty 守卫、应用内确认、静态资源托管、旧页 fallback | `src/admin/`、`src/shared/admin-schema.ts`、`vite.admin.config.ts`、`src/server/http.ts`、`e2e/server-admin.spec.ts` | 已实现 |
| 移动端远程操控（完整渲染端） | 浏览器加载与桌面同一套渲染端；配对后经 RPC 全量直通主进程，事件全量转发；媒体 range/缩略图、上传、下载；移动端专属触屏交互：底部 dock（全局画布操作/节点固定提示词·工具栏·复制·断开连接·删除并置灰不支持项、文本节点另带编辑文本/多选条横向滚动）、底部编辑浮窗（复用 PromptBar，画布引用时收起浮窗）、底部单行横向滚动节点工具栏（复用 NodeToolbar 操作与固定动作，二级项锚定小菜单，不再提供自定义工具栏入口）、仅 PromptBar 输入为底部抽屉，其余库/历史/批注/协作/通知/大型表单媒体编辑为四周留白 + 圆角 + 模糊遮罩的 framed 浮窗面板、顶栏下拉/上传/高级设置/多选分组/模型/参数/提及/上下文菜单保持锚定浮层、Dialog 默认居中模态（媒体编辑/列表选择类显式 framed）、Menu 上下文菜单锚定；全局 dock 不含桌面工具切换按钮；顶栏与底部工具栏统一 40px 高与圆角；CineBot 位于全局底部工具栏右侧同一行，加号按钮 accent 强调背景；标准控件统一 32px、动作姿势库支持左右滑动切换视角、隐藏需桌面设置的入口；添加节点为与客户端一致的纵向列表 + 搜索锚定浮层；桌面 hover-only 操作在移动端常显项目中心卡片网格与模板浮层（选择工作流弹窗移动端 2 列 16:9 卡片）、资产库 framed 浮窗（顶部顶层分类胶囊 + 面包屑/目录弹层、2 列 4:3 资产卡 + 更多锚定菜单）、CineBot framed 浮窗、搜索/历史/自定义工具栏底部浮层；触控手势（双击建节点/双击 framed 预览/长按菜单）、端口与按钮热区放大、软键盘 visualViewport 避让；`check:mobile-rpc` 门禁覆盖全部 preload 通道并校验 `api-shim` 通道解析一致性；移动端剪辑室功能已补齐：手机端字幕导入/ VTT 下载、轨道显隐静音锁定、磁性波纹裁剪与波纹删除、共享定格帧、按播放头裁剪、框选多选、素材播放头插入、自动字幕组件远程安装续跑、导出取消文案 | `src/mobile-web/`、`src/main/mobile/rpc*.ts`、`event-tap.ts`、`uploads.ts`、`media-scope.ts`、`src/renderer/src/stores/mobile-canvas.ts`、`src/renderer/src/canvas/mobile/`、`src/renderer/src/components/ui/{Dialog,Popover,Menu}.tsx`、`src/renderer/src/components/MobileWebActions.tsx` | 已实现 |

## 生成与模型

| 关键词 | 已有实现 | 入口 | 状态 |
|---|---|---|---|
| 模型供应商 | OpenAI 兼容、Kling、MiniMax、Sora、火山（含 Seedance 2.5/2.6）、Agnes、PixVerse、HTTP 模板（预设已核对至 2026-12-16 发布批次） | `src/main/providers/` | 已实现 |
| 适配器注册表与门禁 | 32 个内置适配器统一元数据/契约/运行时 handler；修复 firefly-image / kling-image / pixverse-video 校验；`check:adapter-registry` | `src/shared/adapter-registry.ts`、`src/main/providers/adapter-registry.ts`、`scripts/check-adapter-registry.mjs`、`src/shared/__tests__/adapter-registry.test.ts` | 已实现 |
| 声明式鉴权与 token 生命周期 | provider auth：bearer/header/query/hmac-sha256/jwt-hs256/token-exchange/oauth2-client-credentials/oauth2-refresh-token/google-service-account；内存 token 缓存与单飞刷新；`settings.json` 加密多密钥 | `src/shared/auth-strategy.ts`、`src/main/providers/auth.ts`、`src/main/auth/token-cache.ts`、`src/main/settings/store.ts` | 已实现 |
| 声明式模型发现与连接探针 | OpenAI/OpenRouter/LiteLLM/custom 格式、路径/查询/header 鉴权、元数据（上下文/模态/最大输出/价格）；probe/skipped 语义；sidecar 模型自动发现 | `src/shared/discovery.ts`、`src/main/providers/discovery.ts`、`src/main/local-adapters/manifest.ts`、`registry.ts` | 已实现 |
| 运行策略（超时/轮询/重试） | provider/模型 runtime 合并；timeoutMs/headerTimeoutMs/pollIntervalMs/pollMaxAttempts/retryDelaysMs/maxRetries；请求上下文覆盖全局超时 | `src/shared/runtime-policy.ts`、`src/main/providers/request-policy.ts`、`http.ts`、`start-generation.ts` | 已实现 |
| 模型目录 JSON 外置与覆盖 | 120 预设/41 协议模板/45 规则/32 契约外置 JSON；`userData/model-catalog.json` 覆盖与可选 `CINELAB_CATALOG_URL` 快照；Skill/文档从数据生成 | `src/shared/catalog/*.json`、`src/shared/catalog/hydrate.ts`、`runtime.ts`、`src/main/catalog/service.ts`、`scripts/check-model-skill.mjs` | 已实现 |
| 回放式契约测试 | replay fixtures（openai-compat/http-template/firefly）+ 适配器测试覆盖门禁（coverage.json） | `src/main/providers/__tests__/fixtures/`、`replay.test.ts`、`adapter-coverage.test.ts`、`helpers/replay.ts` | 已实现 |
| 生成模式 | 11 种归一化模式（含 text-to-3d / image-to-3d） | `src/shared/model-modes.ts` | 已实现 |
| 3D 模型生成（文生/图生） | Seed3D 2.0、Hyper3D Gen2、Hitem3D 2.0、Tripo H3.5/H3.1、Meshy 7.5/6 Lite，共 7 个预设；输入预检、Hitem3D 自动转存公网图 | `src/main/providers/volcengine-3d.ts`、`tripo.ts`、`meshy.ts`、`src/shared/provider-schema.ts` | 已实现 |
| 3D 多视图图生3D | 多张图片节点连入，PromptBar 槽位左上角标显示/切换视角（`SlotViewRole` 标准菜单，按 front/back/left/right/top/bottom 分配，写 `model3dRefViews` 并校验；单张或非多视图模型不显示）；Hitem3D `multi_images_bit`、Tripo `multiview-to-model`、Meshy `multi-image-to-3d` | `src/renderer/src/canvas/PromptBar.tsx`、`promptbar/SlotViewRole.tsx`、`model3d-roles.ts`、`volcengine-3d.ts`、`tripo.ts`、`meshy.ts` | 已实现 |
| 3D 重贴图 | Tripo `/models/texture`、Meshy `/openapi/v2/retexture`（保留几何重绘贴图，NodeToolbar「更多 → 重贴图」打开节点原位内联编辑器选模型+纹理提示词，复用元素编辑的 `NodeEditOverlayShell`） | `src/main/engine/start-generation.ts`、`tripo.ts`、`meshy.ts`、`InlineModel3dRetextureEditor.tsx` | 已实现 |
| 参数预设/约束 | `ParamDef` 条件（when/force/deny） | `src/shared/param-presets.ts` | 已实现 |
| 参数直传/字段名 | 参数 key 即发送路径、legacyKey 归一化、wirePath 覆盖、transport 传输位置、路径校验、旧配置迁移 | `src/shared/param-path.ts`、`src/shared/param-wire-paths.ts`、`src/shared/model-param-defaults.json`、`src/main/migrations/model-params.ts` | 已实现 |
| 生成队列 | 并发 2（1–4）、取消、事件 | `src/main/engine/queue.ts` | 已实现 |
| 参考输入 | 图/视频/音频、角色/遮罩 | `src/shared/reference-inputs.ts` | 已实现 |
| 扩图 | 生图模型图生图；精确优先，无精确选项时自动选最接近尺寸 | `src/shared/outpaint.ts`、`src/renderer/src/canvas/nodes/AiOperationDialog.tsx`、`node-operation-runner.ts` | 已实现 |
| 宫格/拼接/抽帧/裁剪/转码 | 媒体处理 | `src/main/media/` | 已实现 |
| 生图数量批量 | 供应商忽略 `n` 时客户端补发单张请求凑足所选张数；一次返回足够的模型零额外请求 | `src/main/engine/start-generation.ts`、`start-generation.test.ts` | 已实现 |
| 结果节点隐藏 PromptBar | 操作/AI/拉片/导演台/剪辑室结果只保留工具栏 | `PromptBar.tsx`、`node-operation-specs.ts`、`stores/canvas/slices/assets.ts` | 已实现 |
| 人声/背景音分离 | Demucs htdemucs、无声视频 + 音频、FIFO 任务 | `src/main/media/stems.ts`、`resources/stem-worker/worker.py` | 已实现 |
| 本地视觉修复 | 分块 LaMa、羽化、只合成 mask 区域；mask 外像素不变 | `resources/vision-worker/worker.py`、`src/main/media/vision.ts` | 已实现 |
| 字幕擦除 | 智能检测/框选；快速 delogo 或 AI 精修（笔画级蒙版，失败回退矩形） | `src/main/media/subtitle-detect.ts`、`node-operation-runner.ts`、`NodeToolbar.tsx`、`SubtitleDialog.tsx` | 已实现 |
| 元素编辑 | 云端视频编辑：框选元素、裁元素参考图、上传源视频、Kling Omni / Seedance 视频编辑；替换图支持本地/画布/资产库；需要配置云存储和视频编辑模型 | `node-operation-runner.ts`、`SubjectEditOverlay.tsx`、`kling.ts`、`src/main/storage/s3.ts` | 已实现（需配置云存储与模型） |
| 图片局部修复 | `inpaint-image` worker 已接分块/合成；当前无渲染入口 | `src/main/media/vision.ts`、`resources/vision-worker/worker.py` | 部分实现（无 UI 入口） |
| 素材入库 | `ingestAsset` | `src/main/assets/ingest.ts` | 已实现 |
| 3D 模型入库 | `kind:'model'` → `assets/model/`，`.glb` / `.gltf` | `src/main/assets/ingest.ts`、`src/main/ipc/scene.ts` | 已实现 |
| 错误文案与详情 | 配额/鉴权/超时；保留上游原始响应，节点内展示与复制；音频节点紧凑面板 | `src/main/engine/generation-error.ts`、`src/renderer/src/canvas/nodes/NodeErrorPanel.tsx`、`src/main/ipc/generate.ts` | 已实现 |
| 视频操作模型配置 | 显式 operations 优先；勾选操作自动补 video-edit / video-extend 模式；未声明模式仍可在操作节点尝试，失败返回上游错误 | `src/shared/provider-schema.ts`、`ModelConfigDialog.tsx`、`VideoOpNodeView.tsx` | 已实现 |
| 风格库、风格胶囊 | 官方只读（75 个）+ 自定义、按输入框居中浮窗（一行 8 列小封面）、分类浏览、单击即应用、单选胶囊内联输入框首行（× 角标）；资产库“风格”同源展示；已补齐 40 种 AI 画风中的 32 个新增风格 | `src/main/library/styles.ts`、`docs/style-library/styles.json`、`StyleLibraryDialog.tsx`、`PromptBar.tsx`、`LibraryWindow.tsx`、`StyleFolderGrid.tsx`、`src/shared/style-prompt.ts` | 已实现 |
| 配色库、文字配色约束 | 单一库 + 官方徽标；色板编辑器（自定义色环、本地图片、画布图片；画布图片支持节点搜索；颜色卡片编辑；图片模式添加颜色自动切回色环；无规则选择；最多 12 色）；120×40 长方形槽位；生成时由主进程拼接纯文字色值约束（颜色名称 + HEX），不发送色条参考图、不落盘色条 PNG；图片/视频、首帧/首尾帧/视频编辑统一生效；18 个内置官方配色 | `src/shared/palette-schema.ts`、`palette-color.ts`、`palette-extract.ts`、`palette-prompt.ts`、`src/main/library/palettes.ts`、`src/main/ipc/palette.ts`、`PaletteLibraryDialog.tsx`、`PaletteRing.tsx`、`palette-utils.ts`、`PromptBar.tsx` | 已实现（纯文字方案已实测） |
| 配色 Agent 工具 | `palette_list/search/read/apply`；apply 只挂图片/视频节点参数，MCP 默认待确认；写工具不开放 | `src/main/agent/tools/palette.ts`、`src/main/agent/main-tools.ts`、`src/renderer/src/agent/canvasBridge.ts` | 已实现（P1） |
| 从画布图片创建配色 | 调色板编辑器选择图片节点当前输出，复用 5 色提取；不做框选/裁剪 | `PaletteLibraryDialog.tsx`、`palette-utils.ts` | 已实现（P1） |
| 动作姿势库 | Shisei CC0 线稿（231 组 / 1,011 视角）、3D 模型节点图片参考（姿势图作图片/多视图参考，全部原样发 API 不做本地数量上限）、卡片式网格与二级分类、胶囊背景外扩、视角点加大、名称与视角分隔符统一为全角、新建表单三列、官方分类只读 + 自定义分类 CRUD、分类元数据不映射目录、分类弹窗控件统一 28px 高、自定义分类横向排列且关闭在最右、资产库特殊库只展示一级入口、目录计数固定列对齐、动作姿势库浮窗、多选 @ 引用、参考图槽位、生成前移除 @、用户多视角组、official/global 引用、视频全能参考、Agent pose_*、导出可选打包 | `docs/pose-library/poses.json`、`src/shared/pose-schema.ts`、`pose-mention.ts`、`src/main/library/poses.ts`、`PoseLibraryDialog.tsx`、`PoseForm.tsx`、`PoseFolderGrid.tsx`、`PoseCategoryDialog.tsx`、`PromptBar.tsx` | 已实现 |
| 预设提示词 | 资产库“提示词”同源、按输入框居中浮窗、CRUD、三列卡片（标题行操作 + 全文预览）、名称胶囊任意位置插入、胶囊不重叠（绿色无图标）、发送原位展开、风格置顶；官方「画面去脏」只读 | `docs/prompt-library/presets.json`、`src/main/library/templates.ts`、`src/shared/prompt-preset.ts`、`PresetPromptDialog.tsx`、`PromptBar.tsx`、`promptbar-model.tsx`、`LibraryWindow.tsx` | 已实现 |
| 资产库提示词卡片 | 按钮行统一尺寸、卡片等高、新建提示词在面包屑右侧；官方项隐藏编辑/删除并显示「官方」徽标 | `TemplateGrid.tsx`、`LibraryWindow.tsx` | 已实现 |
| 官方社群 | 关于与更新页展示 QQ 群号（复制）、飞书与 Discord 邀请链接（打开/复制） | `SettingsPanel.tsx`、`src/shared/community.ts`、`src/main/ipc/index.ts` | 已实现 |
| 模型配置 Skill 引导 | 无模型时优先引导下载 SKILL.md，交给 WorkBuddy / ChatGPT / 豆包等外部 Agent 生成 models.json；手动配置保留 | `SettingsPanel.tsx`、`resources/model-config-skill/SKILL.md` | 已实现 |

## 剪辑室

| 关键词 | 已有实现 | 入口 | 状态 |
|---|---|---|---|
| 时间线 | `TimelineDoc`、轨道/片段/标记 | `src/shared/timeline-schema.ts` | 已实现 |
| 剪辑、裁剪、分割 | `TimelineCommand`、`timeline-edit` | `src/shared/timeline-commands.ts` | 已实现 |
| 转场、关键帧 | transition/keyframes | `src/shared/timeline-transition.ts`、`timeline-keyframes.ts` | 已实现 |
| 字幕 | 字幕轨 + VTT 导出 | `src/shared/subtitles.ts`、`src/main/timeline/vtt.ts` | 已实现 |
| 自动字幕模型 | 默认 Whisper large-v3-turbo q5_0（574 MB），替换原 base（148 MB）；老用户识别旧版并提示更新，安装后清理旧权重 | `src/main/components/manifest.ts`、`src/main/components/installer.ts`、`src/main/components/service.ts`、`src/main/timeline/transcribe.ts` | 已实现（待真实转写验收） |
| 音频 | 音量/淡入淡出/变速/音效 | `src/shared/audio-fx.ts`、`src/main/timeline/audio-mix.ts` | 已实现 |
| 轨道显示/静音/锁定 | 轨道头按钮换为 `eye/eye-off`（隐藏轨道预览跳过+片段降透明）、音频轨 `volume/volume-mute`（`muted` 生效于预览与导出）、`lock/unlock`（锁定轨 UI 禁拖动/裁剪/切刀/拖入且命令层 `updateClip/setClipSpeed/setClipTransform/detachAudio/addClipsInSequence` 校验 locked）；顶栏移除素材池/检查器切换按钮，左右面板固定显示 | `TimelinePane.tsx`、`timeline-commands.ts`、`Icon.tsx`、`StudioTopBar.tsx`、`StudioWindow.tsx`、`stores/studio.ts`、`studio/persist.ts`、`MobileStudioTimeline.tsx` | 已实现 |
| 成片导出 | 独立成片视频节点 + 可见关系边：首次导出在剪辑室右侧创建普通视频节点（`cine/video` + `studioNodeId` + `assetOnly`）并连 `studio→film` 边（`data.relation='studio-film'`），后续导出向同一节点追加版本并选中最新，旧版本不截断且全部保留；剪辑室保留实时预览与右侧输出 `+`；删除关系边/成片节点解除关联，删除剪辑室保留成片并移除边；支持右侧 `+` 拖动绑定已有视频节点（非视频/已被占用拒绝）；旧项目加载迁移补齐/升级关系边且幂等 | `src/renderer/src/stores/studio-film.ts`、`src/renderer/src/studio/useTimelineExport.ts`、`src/renderer/src/canvas/nodes/StudioNodeView.tsx`、`src/renderer/src/canvas/NodeContextMenu.tsx`、`src/renderer/src/stores/canvas/slices/{graph,history,assets}.ts` | 已实现（成片节点即普通视频节点，无定制徽标/删除版本入口） |
| 转录、静音、节拍 | 时间线分析 | `src/main/timeline/transcribe.ts`、`analysis.ts` | 已实现 |
| 移动端剪辑室 | 竖屏布局（顶栏/预览+播放条/时间线/工作面板/底部 dock 素材·属性·工具·导出）；左侧固定列按轨道类型着色「＋」添加按钮（横滑与纵滚同步不动）；右侧横滑/纵滚标尺/轨道/片段/播放头/标记（奇偶底色交替无横线、触控点选/裁剪把手/长按拖动/切刀分割/纵向多轨）；dock「工具」上方锚定分组面板（选择/切割/分割/撤销/重做/字幕/自动字幕/导入字幕/吸附/磁性/缩放）；素材四来源点击添加到目标轨道（主轨/音频轨兜底，横向支持鼠标拖动/Shift+滚轮/渐隐遮罩）；属性嵌入 `InspectorPane`（展开/收起）；导出成片（进度/取消/成片回写）与 VTT；画幅比/导出编码；适配 `--app-top`/`--app-height` 与安全区；导演台入口已恢复（2026-12-25 全量适配） | `src/renderer/src/studio/mobile/MobileStudioLayout.tsx`、`MobileStudioTimeline.tsx`、`MobileStudioPanel.tsx`、`MobileStudioToolsPanel.tsx`、`useMobileTimelineTools.ts`、`useMobileStudioExport.ts`、`mobile-studio-utils.ts`、`StudioWindow.tsx`、`InspectorPane.tsx`、`stores/studio.ts` | 已实现 |

## 导演台与白模预演

| 关键词 | 已有实现 | 入口 | 状态 |
|---|---|---|---|
| 场景/机位/镜头 | `StageDoc`、`StageShot`、`StageCamera` | `src/shared/stage-schema.ts` | 已实现 |
| 移动端导演台 | 竖屏全量适配：顶栏更多菜单（导入/路径/场景图→白模/导出设置/截图/撤销重做/保存）、3D 视口卡片（视角/光照/画幅 chips、播放条、变换工具条+聚焦、手绘覆盖层、加载/空场景/新手向导）、dock 面板（对象：搜索添加基础对象/道具预设/多选打组；机位：prev/next/添加/参数摘要/绑定镜头/一键运镜；镜头：镜头条/时长/成片条目上下移/移出/镜头库/镜头轨（`MobileStageShotTrack`：标尺点跳、片段点选、长按 380ms 拖动重排、两侧把手拖动调时长、短滑横滚）/相机关键帧+动作轨触控拖动/捕获与删除关键帧/自动分镜/按对白分镜；属性：嵌入 `StageInspector` embedded 32px；工具：变换/视角/聚焦/播放范围/撤销重做/保存/删除/手绘路径/垂直拖动）、导出/隐私/长导出确认复用 `StageExportOverlays`/`StagePrivacyDialog`；`StageViewport` 移动性能档与热区/多指点击抑制/`pathDragHeightMode`；解除 `openStage` 拦截，恢复 AddNodeMenu/StageNodeView/移动节点 dock 入口；UI 细节：统一全局玻璃浮层（顶部 chip/变换条/播放条）、共享 `MobileStageCameraMovePresets` 横滑卡片、镜头面板分组重排、语义图标清理 | `src/renderer/src/stage/mobile/`、`MobileStageCameraMovePresets.tsx`、`MobileStageShotTrack.tsx`、`StageWindow.tsx`、`StageViewport.tsx`、`stageStore.ts`、`AddNodeMenu.tsx`、`StageNodeView.tsx`、`MobileCanvasDock.tsx`、`StageInspector.tsx`、`StagePathInspector.tsx`、`StageBeginnerGuide.tsx`、`StageDialogs.tsx`、`useStageExport.ts`、`useStageCanvasBridge.ts`、`useStageDraw.ts`、`stage-list-actions.ts`、`stageEmbedded.ts`、`Icon.tsx`、`stage-list-actions.test.ts`、`mobile-stage-utils.test.ts` | 已实现 |
| 手绘路径/运镜 | 自由曲线、相机/对象/跟随路径、Line2 3D、控制点、时间关键帧/速度曲线、手动关键帧保留 | `src/shared/stage-paths.ts`、`stage/StageWindow.tsx`、`StageViewport.tsx`、`StagePathInspector.tsx` | 已实现（核心） |
| 语义镜头 | 关系/距离/高度/构图求解 | `src/shared/stage-shot-intent.ts` | 已实现 |
| 整片时间线、重叠 | `StageProgramEntry` + `front` | `src/shared/stage-program.ts` | 已实现 |
| 整片播放 | `playbackScope='program'` | `src/renderer/src/stage/stageStore.ts` | 已实现 |
| 整片/每镜导出 | `exportPreview(scope/items)`（默认干净画面，不烧录镜号/时间码/字幕；台词仍保 `shot.caption` 供分镜表/脚本） | `src/main/stage/export.ts` | 已实现 |
| 每镜关键帧、鸟瞰、镜头表、脚本 | `StageExportItems` | `src/main/stage/export.ts`、`stage-shot-list.ts` | 已实现 |
| 光照预设 | 10 个氛围预设 | `src/shared/stage-lighting.ts` | 已实现 |
| 天气粒子 | 雨天/雪天，视口实时 + 导出逐帧 | `src/shared/stage-lighting.ts`、`src/renderer/src/stage/stage-weather.ts` | 已实现 |
| 人物动作 | 13 关节、17 个动作 | `src/shared/stage-motions.ts`、`stage-figure.ts` | 已实现 |
| 自动分镜 | 单/双/群、不越轴 | `src/shared/stage-auto-coverage.ts` | 已实现 |
| 按对白分镜 | 解析台词、按句切镜 | `src/shared/stage-dialogue.ts` | 已实现 |
| 场景图 → 白膜 | VLM + 校准（复用 depth 组件单帧深度校准，未安装/失败回退默认） | `src/main/scene/analyze.ts`、`src/main/scene/depth.ts` | 已实现（需 depth 组件） |
| 道具白模预设 | 添加对象菜单搜索/预设（50+ 预设，`stageObjectFromPreset`）；`stage_add_object` 支持 `preset` | `src/shared/scene-object-presets.ts`、`StageWindow.tsx`、`stageBridge.ts` | 已实现 |
| 动作轨编辑 | 时间线动作轨行（拖动/捕获）、检查器动作关键帧编辑、共享 `sampleActionTrack` | `StageTimeline.tsx`、`StageInspector.tsx`、`stageStore.ts` | 已实现 |
| 独立灯光实体 | `StageLight`（point/spot/directional）、add/update/removeLight、视口/导出渲染、Inspector 区块、Agent 灯光工具 | `stage-schema.ts`、`stage-commands.ts`、`stage-lights.ts`、`StageInspector.tsx` | 已实现 |
| 导出选项与性能 | 并行 worker/二进制帧/硬件编码回退/质量档；导出设置对话框（分辨率/帧率/质量/区间/items/密度） | `src/main/stage/export.ts`、`StageExportDialog.tsx`、`preload/stage-render.ts` | 已实现 |
| 导演台快捷键/保存状态机 | 14 个 stage 快捷键；保存状态机与失败重试 | `shortcuts.ts`、`useStageShortcuts.ts`、`useStageAutosave.ts`、`SaveStatus.tsx` | 已实现 |
| 视口按需渲染 | 静止零持续渲染、对象级复用、单一播放时钟、聚焦选中 | `stageViewportLoop.ts`、`StageViewport.tsx` | 已实现 |
| glTF 外部资源 | 导入内嵌外部 buffer/图片；加载 resourcePath | `src/main/assets/gltf-package.ts`、`gltf-loader.ts` | 已实现 |
| 分镜 → 导演台 | 场景主体占位、按角色多主体、关键词道具、动作 pose 轨、每镜机位、语义镜头 intent、相机轨迹求解、15 秒截断 | `src/shared/stage-from-shotplan.ts` | 已实现 |
| 截图回画布 | `stage.capture`（按选中机位画幅 720p 短边输出无黑边 PNG；导演视角也跟随选中机位画幅） | `src/main/ipc/stage.ts`、`src/renderer/src/stage/StageViewport.tsx`、`src/shared/stage-preview.ts` | 已实现 |
| GLB 导入与渲染 | `scene:pick-model` + `ingestAsset(model)` + GLTFLoader（仅导入不导出） | `src/main/ipc/scene.ts`、`src/renderer/src/stage/stage-scene.ts` | 已实现 |
| 预演导出命名 | 单镜用镜头名、整片用「<导演台名> · 成片」；不回画布成组，不生成结构 JSON/提示词节点 | `src/renderer/src/stage/preview-runner.ts`、`src/main/stage/export.ts` | 已实现 |
| 舞台 glTF 真实模型渲染 | 视口与导出均传 WebGLRenderer → createRobustGltfLoader(renderer)（Meshopt/KTX2/Basis/Draco），加载失败才回退占位人形并每个资源 toast 一次 | `src/renderer/src/stage/stage-scene.ts`、`StageViewport.tsx`、`stage-render.ts` | 已实现 |
| 导演台/剪辑室 CineBot | 不加顶栏按钮；AgentPanel 在 stage/clip 模式把悬浮按钮与面板提升到 z-[495]，面板 top-[100px] 避开顶栏，保留对应引导语/建议 | `src/renderer/src/agent/AgentPanel.tsx` | 已实现 |
| 场景字段消费 | sizeClass/facing/room/scale/pitch → 白模摆位与室内结构 | `src/shared/stage-from-scene-build.ts` | 已实现 |
| 对话式预演编排 | 动作轨工具 + 批量计划确认 + previs Skill SOP | `src/main/agent/tools/stage.ts`、`stageBridge.ts`、`resources/skills/stage-previs/SKILL.md` | 已实现 |
| 机位可视化摆位 | 导演视角 gizmo 拖机身改 position、注视点手柄拖 target；选中机位保留导演视角，列表双击预览画面 | `src/renderer/src/stage/StageViewport.tsx`、`stageStore.ts`、`StageWindow.tsx` | 已实现 |
| 新手三步向导 | 空场景浮层：选起点→加人物→一键分镜；节奏三档与单人/双人/群戏预设复用 `autoCoverage`；语义术语折叠为高级设置 | `src/renderer/src/stage/StageBeginnerGuide.tsx`、`StageWindow.tsx`、`ShotInspector.tsx` | 已实现 |
| 出片闭环增强 | 导出 toast 查看节点、长导出确认与单导出锁、CineBot 建议提示词升级 | `StageWindow.tsx`、`stores/ui.ts`、`components/Toast.tsx`、`AgentPanel.tsx` | 已实现 |
| 分镜 → 场组布局 | 剧本 → 分镜 → 场组从左到右排列，场组纵向堆叠；组内导演台在左、镜单元每行 3 个、剪辑室在右侧；场组高度同时容纳导演台和单元，互不重叠 | `src/shared/pipeline-layout.ts` | 已实现 |
| 分镜 → 导演台 | 场景主体占位、每镜一个机位、语义镜头 intent、相机轨迹求解、15 秒截断 | `src/shared/stage-from-shotplan.ts` | 已实现 |
| 预演编排工具 | `pipeline_get/plan/run/retry/cancel/focus`、`shotplan_get/to_stage`；计划只生成不写画布，执行时批量建场组/导演台/视频占位；重跑默认跳过已落地节点并保留用户拖动位置，聚焦按节点尺寸自适应缩放 | `src/main/agent/tools/pipeline.ts`、`src/renderer/src/agent/pipelineBridge.ts` | 已实现 |
| 预演时间区间导出 | `startMs/endMs`，单镜相对镜头、整片相对成片时间线；区间导出只出预演视频 | `src/main/stage/export.ts`、`src/shared/ipc-contract.ts` | 已实现（P1） |
| 生成方式推断 | 复杂运镜→PREVIS、台词/近景→I2V、多角色→多参考、备注首尾帧→首尾帧、空镜→T2V；分镜表第十列可覆盖 | `src/shared/shotplan-mode.ts` | 已实现（P2） |
| 生成单元合并 | 同场连续短镜合并到 4 秒下限，关键镜单独成单元，记录 `trimToMs`；计划按单元建 video 节点 | `src/shared/shotplan-units.ts`、`pipeline-layout.ts` | 已实现（P2） |
| 按模式展开节点链 | I2V/多参考加关键帧 image 节点并连视频；PREVIS 连该场导演台；T2V 只建 video | `src/renderer/src/agent/pipelineBridge.ts` | 已实现（P2） |
| 尾帧连续性 | A 生成完成自动抽尾帧，建/更新「尾帧」image 节点并连到 B 首帧，B 标待更新 | `src/renderer/src/canvas/tail-frame.ts`、`stores/generation.ts` | 已实现（P3） |
| 剧本转分镜骨架 | `story_to_shotplan` 返回场次骨架、目标结构和转换说明，CineBot 生成后写回 | `src/renderer/src/agent/pipelineBridge.ts` | 已实现（P4） |
| 分镜转提示词任务 | `shotplan_to_prompts` 返回逐镜任务、模型方言、锚定串和写回说明 | `src/renderer/src/agent/pipelineBridge.ts` | 已实现（P4） |
| 时间线组装 | `timeline_assemble` 按分镜顺序把有输出的视频节点连到剪辑室 | `src/renderer/src/agent/pipelineBridge.ts`、`studio/nodes.ts` | 已实现（P5） |
| 技能用途分类 | 上传时选编剧/导演/提示词；项目 > 全局 > 内置解析，计划里注明 | `src/shared/pipeline-skills.ts`、`SkillImportDialog.tsx` | 已实现（P6） |
| 文档类型与写回 | `document_set_kind` 设置备注/剧本/分镜/锚定；`story_save`、`shotplan_update` 新建或更新 doc 节点并解析 | `src/renderer/src/agent/pipelineBridge.ts` | 已实现（P4） |
| 预演参考模式 | `reference-video` 连导演台、`first-frame` 导出后抽首帧连视频、`camera-only` 只留提示词 | `src/renderer/src/agent/pipelineBridge.ts` | 已实现（P3/P6） |
| 预演切片缓存 | StageDoc 哈希 + 每镜时间区间；未变复用预演视频，变化返回失效镜头 | `src/renderer/src/stage/previs-cache.ts` | 已实现（P6） |
| 视频等待状态 | 有上游尾帧依赖的新视频标 waiting，上游完成自动清除 | `canvas-schema.ts`、`pipelineBridge.ts`、`tail-frame.ts` | 已实现（P6） |
| 分镜表双击定位 | 双击分镜表 Markdown 表格行直接定位对应视频节点；双击非行区域打开镜头列表 | `ShotplanLocatorDialog.tsx`、`CineNodeView.tsx` | 已实现（P6） |
| 时间线组装 | `timeline_assemble` 按分镜顺序创建 TimelineDoc 视频片段并保存，同时建剪辑室节点 | `pipelineBridge.ts`、`timeline-schema.ts` | 已实现（P5） |
| 批量生成授权提交 | `generation_batch` 默认清单，`submit=true` 才提交；MCP 默认不暴露 | `pipelineBridge.ts`、`tools/pipeline.ts` | 已实现（P6） |
| 计划真实取消 | `pipeline_cancel` 中断运行中的计划并返回剩余变更 | `pipelineBridge.ts` | 已实现（P6） |
| 官方三棒角色映射 | 内置技能通过 `pipeline-roles.json` 自动进入流水线 | `resources/skills/pipeline-roles.json`、`skills-admin.ts` | 已实现（P6） |
| 按镜增量重建 | `shotplan_rebuild_unit` 修改某镜生成方式，只删除并重建该镜单元，其他单元不动 | `pipelineBridge.ts`、`pipeline.ts` | 已实现（P6） |
| 预演片段接线 | 预演导出视频连到对应 PREVIS 视频节点，`previsRef` 记录起止时间和节点 | `pipelineBridge.ts`、`previs-cache.ts` | 已实现（P6） |
| 剧本标准化 | `story_standardize` 先返回问题等待确认，确认后写回标准格式并备份原文，可 restore | `pipelineBridge.ts`、`pipeline.ts` | 已实现（P6） |
| 流水线重试幂等 | group/stage/video/image 都写 `pipelinePlan`，重试跳过已创建 change | `canvas-commands.ts`、`pipeline-retry.ts` | 已实现（P6） |

## 逐帧拉片

| 关键词 | 已有实现 | 入口 | 状态 |
|---|---|---|---|
| 切镜、转场 | 硬切/跳切/溶解/划像/闪白 | `src/main/film-study/shot-detect.ts` | 已实现 |
| 首/中/尾帧 | 每镜三帧 | `src/main/film-study/auto.ts` | 已实现 |
| 逐镜理解 | 5 镜一批视觉模型 | `src/main/film-study/shots.ts` | 已实现（需视觉模型） |
| 确定性取证 | 标签、置信度、证据 | `src/main/film-study/production.ts` | 已实现 |
| VLM 复核 | 低置信镜头融合 | `src/main/film-study/production-review.ts` | 已实现 |
| 分场 | VLM 分场 + 每 10 镜兜底 | `src/main/film-study/scenes.ts` | 已实现（需视觉模型） |
| 镜头四节点 | 首帧 / 尾帧 / 视频 / 文本 | `src/renderer/src/stores/canvas/slices/assets.ts` | 已实现 |
| 风格档案 | 画风/色调/构图/运镜/节奏 | `src/main/film-study/style.ts` | 已实现（需视觉模型） |
| 镜头三节点 | 首帧/尾帧/文本，按场分组 | `src/renderer/src/canvas/nodes/StudyNodeCard.tsx` | 已实现 |
| 分镜表 | Markdown 表格文本节点，含制作方式；按钮/双击/右键定位；文本节点可下载 Markdown | `src/renderer/src/canvas/nodes/study-sheet.ts`、`CineNodeView.tsx` | 已实现 |
| 拉片结果布局 | 左列分镜表/洞察/风格，右列镜头组/场景/音频；洞察纵向 1 列；视频与图片同宽 | `stores/film-study.ts` `layoutStudyOutputs`、`assets.ts` | 已实现 |
| 单镜重跑 | 重抽首/中/尾帧 + 重跑该镜 | `src/main/film-study/service.ts` | 已实现（需视觉模型） |
| 拉片音频 | 整轨 / 人声 / 背景音三按钮 | `stores/film-study.ts`、`src/main/film-study/service.ts`、`src/main/media/stems.ts` | 已实现（人声/背景音需组件） |
| 模型前置 | 未配置视觉模型时禁止开始/重新拉片；单镜重跑与重新分场同样校验 | `src/shared/study-model.ts`、`src/main/film-study/model.ts` | 已实现 |
| 拉片洞察 | 剧情结构 / 情绪曲线 / 宏观分析三个文本节点，纵向 1 列打组；Agent 可读取与创建 | `stores/film-study.ts`、`agent/tools/film.ts` | 已实现 |
| 字幕 OCR、音频分轨、裁脸 | 未接 | — | 待做 |

## 图层分离与合成

| 关键词 | 已有实现 | 入口 | 状态 |
|---|---|---|---|
| 图层分离 | 模型 `layer` 分层；自动/提示词/框选/框选+提示词；pending 节点 + 连线 | `src/renderer/src/canvas/nodes/LayerSplitOverlay.tsx`、`layer-split-prompt.ts`、`src/renderer/src/stores/generation.ts` | 已实现（P6） |
| 图层叠加、背景锁定 | `layerGroupId` + `layerTransform` + Canvas 预览 | `LayerStackPreview.tsx`、`layer-compose.ts`、`src/shared/canvas-schema.ts` | 部分实现（P2） |
| 图层合并 | 本地 Canvas 合成，写回同一节点新版本；不调模型 | `layer-compose.ts`、`src/renderer/src/stores/canvas/slices/graph.ts`、`src/main/ipc/media.ts` | 部分实现（P2） |
| 图层拖出/拖回、已分离区、多组选择 | 独立节点 + 重新附着；面板显隐/锁定；100 版本保护 | `LayerEditorOverlay.tsx`、`src/renderer/src/stores/canvas/slices/assets.ts`、`src/renderer/src/canvas/Canvas.tsx` | 已实现（P3） |
| 图层分离内联编辑 | 节点上方工具栏与底部面板就地替换；多选区（最多 4）；提交后恢复 | `LayerSplitOverlay.tsx`、`NodeToolbar.tsx`、`PromptBar.tsx`、`src/renderer/src/stores/ui.ts` | 已实现（P6） |
| 节点内联操作编辑器 | 18 个源内容操作改为节点内 UI：框选/蒙版/方向球/扩图/时间条/宫格线/参数面板/生成提示词面板（720 全景、画面推演、九宫格生成）；拖动时隐藏浮层；媒体尺寸自愈 | `NodeInlineEditorHost.tsx`、`Inline*Editor.tsx`、`inline-generation.ts`、`src/renderer/src/styles/infrastructure.css`、`src/renderer/src/canvas/media-size.ts` | 已实现（真实生成已验证：用户确认 2026-12-02） |
| 元素编辑统一 | 图片节点「元素编辑」父项 + 二级菜单（元素替换/消除/修改），与视频一致；框选+裁主体图，图片提示词按「图 1 中与图 N 相同的主体」匹配参考图、不传 mask（Agnes 实测用「图 N」「移除」，不用「参考图 N」「消除」）；图片走 i2i，视频走视频编辑模型 | `src/shared/subject-edit-prompt.ts`、`ImageSubjectEditor.tsx`、`subject-edit-run.ts`、`SubjectEditOverlay.tsx` | 已实现（真实生成已复测通过：用户确认 2026-12-02） |
| 图层 Agent 工具 | `layer_merge` / `layer_detach` / `layer_attach` | `src/main/agent/tools/canvas.ts`、`src/renderer/src/agent/canvasBridge.ts` | 已实现（P4） |
| 组件在线更新 | 六组件 checkUpdates、24h 持久化缓存、更新按钮/红点、任务占用阻断；CNB 国内镜像双源（清单并行拉取、按命中源排序、校验失败换源） | `src/main/components/service.ts`、`src/main/components/manifest.ts`、`src/main/components/downloader.ts`、`src/main/ipc/components.ts`、`src/renderer/src/panels/ComponentsSection.tsx` | 已实现（v0.5.6；v0.7.1 起双源） |
| 本地运行时平台矩阵 | `depth-runtime` / `whisper-runtime` 按 Win x64、macOS arm64、macOS x64 构建；Intel 的 torch 锁 2.2.2 | `scripts/build-depth-runtime-macos.mjs`、`scripts/build-whisper-macos.mjs`、`.github/workflows/build-depth-macos.yml` | 已实现（待产物发布验证） |

## Agent 与存储

| 关键词 | 已有实现 | 入口 | 状态 |
|---|---|---|---|
| Agent 工具 | 画布/生成/导演台/时间线/拉片/能力/技能 | `src/main/agent/tools/` | 已实现 |
| 对话式白模预演 | stage-previs Skill、批量计划确认 Dialog、每轮精简场景快照 | `resources/skills/stage-previs/SKILL.md`、`src/shared/stage-snapshot.ts`、`stageBridge.ts` | 已实现 |
| 生成提案 | `AgentProposal`、`.cinelab/agent/proposals` | `src/main/agent/proposals.ts` | 已实现 |
| 会话 | `.cinelab/agent/sessions/*.jsonl` | `src/main/agent/session.ts`、`pi/session.ts` | 已实现 |
| 技能 | 内置/全局/项目三级、启用状态过滤、frontmatter 多行 description | `src/main/agent/skills.ts`、`skills-config.ts`、`src/shared/skills.ts` | 已实现 |
| 技能卡片 | 全部显示、卡片启用开关、Markdown 预览、124px 紧凑卡片 | `SkillsSection.tsx` | 已实现 |
| 技能导入 | 文件夹/ZIP、SKILL.md 校验（含 YAML 多行 description）、同名覆盖、原子安装 | `src/main/agent/skills-import.ts`、`SkillImportDialog.tsx` | 已实现 |
| 快捷键自定义 | 27 动作、录制、冲突检测、恢复默认 | `src/shared/shortcuts.ts`、`ShortcutsSettingsSection.tsx` | 已实现 |
| 设置页分区 | 9 分区、旧 library/components/objectPresets 别名、页签与导航选中蓝底 | `SettingsPanel.tsx`、`SettingsTabs.tsx` | 已实现 |
| 团队项目统一中心 | 居中文字 logo、本地/团队最近项目混排、1:1 封面、当前项目作为首张卡片、顶部团队菜单、页头单行左品牌右动作（新建/打开/刷新边框按钮，无横向分隔线；移动端隐藏「打开已有项目」，保留新建项目/刷新/主题/关闭单行并统一边框）、统一团队创建弹窗（空白/模板/导入 + 可见范围）、本地/团队封面更换（任意画布、未打开项目可选、移除）、CineLab 图标占位、来源/角色/当前/只读/离线徽标、画布内覆盖层、安全切换；移动端新建项目弹窗支持本地/团队来源切换与团队项目创建（空白项目/团队模板），关闭按钮固定在弹窗右上角，项目中心头部固定展示；团队新建面板空白项目卡片内嵌名称/可见范围表单，模板卡片整卡可点，客户端导入本地改为底部按钮 | `ProjectCenter.tsx`、`ProjectListCard.tsx`、`ProjectCoverPickerDialog.tsx`、`TeamProjectCreateDialog.tsx`、`TeamProjectCreatePanel.tsx`、`project-center-model.ts`、`switch-project.ts`、`TopBar.tsx` | 已实现 |
| 团队权限实时同步 | `team_updated`/`lease_updated`/`member_removed`/`project_deleted`/`project_renamed`、只读原因、刷新权限 | `src/server/http.ts`、`src/server/ws.ts`、`stores/team.ts`、`stores/team/access.ts`、`ProjectReadOnlyBanner.tsx` | 已实现 |
| 团队角色与所有权 | 两档可见性 + Owner/Manager/Editor/Viewer；Owner/admin 任命项目管理员、转让所有权（原 Owner 降级可选 editor/manager）；Manager 管理 editor/viewer 与可见性；管理端分配/取消服务器管理员 | `src/server/acl.ts`、`src/server/projects.ts`、`src/server/http.ts`、`src/server/auth.ts`、`ProjectMembersPanel.tsx`、`MembersPage.tsx`、`TeamSettingsSection.tsx` | 已实现 |
| 团队服务器部署 SOP | 设置页下载 Markdown、复制 Agent 部署指令、打开所在文件夹、安装包内置文档 | `TeamSettingsSection.tsx`、`DeploymentGuideDialog.tsx`、`src/main/team/deployment-sop.ts`、`docs/server-deployment-sop.md` | 已实现 |
| 项目存储 | `.cinelab` 目录、原子写入 | `src/main/project/manager.ts` | 已实现 |
| IPC/preload | `CineApi` | `src/shared/ipc-contract.ts`、`src/preload/index.ts` | 已实现 |
| 安全/更新/组件 | 外部链接、导航、更新、运行时组件 | `src/main/security/`、`update/`、`components/` | 已实现 |
| 版本更新内容 | CHANGELOG 当前版本段落写入 `latest*.yml` 与 GitHub / CNB 两处 Release；设置页 Markdown 展示 | `scripts/release-notes.mjs`、`scripts/cnb-upload.mjs`、`electron-builder*.yml`、`SettingsPanel.tsx` | 已实现 |
| 国内更新源 | CNB 与 GitHub 双源并行探测 `latest.yml`、先到者胜、10 分钟缓存、网络错误后失效重探 | `src/main/update/sources.ts`、`src/main/update/service.ts`、`.github/workflows/mirror-cnb.yml` | 已实现 |
| 顶栏更新入口 | 发现新版本/下载中/已下载时显示主题蓝旋转圆环（未悬浮浅蓝圆底圆圈，悬浮展开胶囊显示「正在更新 N%」/点击更新/点击重启安装），点击直接下载或重启安装，不跳设置页；顶栏导出按钮为托盘向上箭头图标 | `src/renderer/src/canvas/TopBar.tsx`、`src/renderer/src/components/Icon.tsx`、`src/shared/i18n/locales/*/canvas.json` | 已实现 |
| UI 组件库 | Button/Select/Menu/Popover/Dialog 等 | `src/renderer/src/components/ui/` | 已实现 |
| 浮层层级与归属分组栈 | 按归属分组（画布工具栏/工作台/设置）+ 组内打开顺序栈：后开浮层永远在上；顶层 Toast 1500 / Confirm 1600 / Tooltip 1700 / WindowControls 2000；禁止裸 `z-[≥20]` | `src/renderer/src/components/ui/layer-stack.ts`、`layers.tsx`、`scripts/check-ui.mjs` | 已实现 |
| 主题 | `tokens.css` | `src/renderer/src/styles/tokens.css` | 已实现 |
| 关闭确认与后台运行 | 每次关闭弹「后台运行/退出程序」，自动保存且失败拦截；「不再提示」仅记忆后台运行；托盘 logo + Electron 原生右键菜单（显示主窗口/退出）；图标点击统一唤醒最近活跃窗口（允许多开时同进程新建） | `src/main/tray/`、`App.tsx`、`CloseConfirmDialog.tsx`、`GeneralSettingsSection.tsx` | 已实现 |

## 界面与语言

| 关键词 | 已有实现 | 入口 | 状态 |
|---|---|---|---|
| 界面语言、中英切换 | `ui.language`（system/zh-CN/en-US）、即时生效、重启保持、菜单/托盘重建 | `src/shared/i18n/`、`src/main/i18n/`、`src/renderer/src/i18n/`、`Preferences.ui.language` | 部分实现 |
| 错误码翻译 | `AppError` / `IpcResult` / `handle`、`translateError`、`errors` namespace | `src/shared/errors.ts`、`src/main/ipc/handle.ts`、`src/renderer/src/i18n/translate-error.ts` | 部分实现 |
| 翻译资源校验 | key 集合、占位符、空值、排序、单文件 500 条 | `scripts/check-i18n.mjs` | 已实现 |
| 术语表 | 中英固定译法与排版规范 | `src/shared/i18n/GLOSSARY.md` | 已实现 |
| 文档漂移门禁 | 版本头/日期断言、MCP 工具数与 React Flow 版本断言、`AGENTS.md` 路径校验、能力文档 freshness strict、模块映射单一真相源 | `scripts/check-docs.mjs`、`scripts/check-doc-sync.mjs`、`scripts/code-map-modules.json` | 已实现 |

## 维护规则

1. 新增能力：在本表加一行，写清关键词、入口、状态。
2. 能力升级：更新状态与入口。
3. 能力删除：移除本表行，并在模块文档「已知限制」说明。
4. 本表是检索入口，不替代 08 的状态判断与模块地图的细节。
