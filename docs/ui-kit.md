# CineLab UI 规范

日期：2026-12-19
状态：现行
适用版本：v0.8.2
最后核对：2026-12-22

> 所有新增或修改的页面、组件（客户端、移动 Web、管理端/服务端）都必须遵守本规范。提交前运行 `corepack pnpm check:ui`，违规会被拦截。

## 1. 控件选型

| 场景 | 必须使用 | 说明 |
|---|---|---|
| 按钮 | `Button` | `variant`: `primary` / `secondary` / `ghost` / `danger`；`size`: `xs` / `sm` / `md` / `lg` / `none` |
| 纯图标按钮 | `IconButton` | `shape`: `square`（默认，8px 圆角）/ `circle`（关闭弹窗、悬浮、媒体、发送） |
| 单行输入 | `Input` | 支持 `size` |
| 多行输入 | `Textarea` | |
| 输入框 + 内嵌按钮 | `InputGroup` + `InputGroupInput` + `InputGroupButton` + `InputGroupSeparator` | 搜索 + 选择、输入 + 主操作等组合字段 |
| 下拉选择 | `Select` / `NativeSelect` | 禁止原生 `<select>` |
| 弹窗 | `Dialog` | 圆形次级关闭按钮、无横向分割线 |
| 锚定菜单 / 浮层 | `Popover` / `Menu` | 禁止自建 `shadow-menu` 浮层 |
| 轻提示 | `Toast` | |

业务代码禁止原生 `<button>` / `<input>` / `<textarea>` / `<select>`。

- **纯图标按钮一律用 `IconButton`**：`label` 同时作 `aria-label` / `title`，标准方形 `size="sm"`（28px 桌面 / 32px 移动，8px 圆角），圆形用 `shape="circle"`；紧凑 12–14px 图标仍用 `IconButton size="sm"` 或 `xs`。禁止用 `Button size="sm"` + 固定 `w-7` / `w-[30px]` + `p-0` 拼图标按钮：`size` 自带 `px-2.5` 会覆盖 `p-0`，把 flex SVG 挤成 8–10px。`Icon` 默认带 `shrink-0`，标准图标 16px（紧凑操作 12–14px）。

## 2. 高度基准

- **桌面 28px / 移动 Web 32px**：`Button`（`xs`/`sm`/`md`/`lg` 均 28/32，只区分内边距和字号；不再用 `size="none"` + `h-*` 模拟标准按钮）、`IconButton`（`sm`/`md` 28/32，`lg` 44 仅用于悬浮圆形主入口）、`Input`、`Textarea` 单行、`Select` 与输入框同一基准。
- 严禁在业务代码里用高度类覆盖控件高度：`h-*` / `!h-*` / `h-[..]` / `size-*`。需要不同尺寸时使用组件的 `size` 属性，不要写 `!h-6`。
- 严禁在父容器上用后代选择器强制控件高度，例如 `[&_button[aria-haspopup=listbox]]:h-[30px]`。
- **受控例外（不写高度类，或由现有例外基线登记）**：
  - `Button` / `IconButton` 的 `unstyled` 逃生口：色点、色块、色板圆点、自定义卡片等完全自绘元素；
  - `Input type="checkbox" | "radio" | "range" | "color" | "file"`：按原生语义尺寸，不套用 28px；
  - 卡片/瓷砖式按钮（技能卡、技能导入卡、工作流封面、调色板 200px 上传区）与媒体覆盖层控件（视频播放 44px、全景工具 34px、节点 OCR/状态胶囊 22–34px）；空画布快捷按钮按 `docs/ui-spec.md §8` 保持 44px；
  - 节点/侧栏密集 chrome 中的微型操作（≤24px，如标签清除 `×`、时间线轨道可见/锁定小钮、批注编号、曲线时间点按钮）仅限图标/单字操作，不用于表单或常规工具栏文字按钮。

## 3. 颜色、圆角与投影

- 所有颜色只能来自 `src/renderer/src/styles/tokens.css`：
  - 语义色：`--surface*`、`--text-*`、`--border*`、`--accent*`、`--danger` 等；
  - 控件 token：`--ctl-primary-*`、`--ctl-secondary-*`、`--ctl-ghost-*`、`--ctl-input-*`、`--ctl-ring-*`、`--ctl-selected-*`、`--ctl-menu-item-hover`、`--ctl-glass`、`--ctl-card-shadow*` 等；浅色/深色两套必须同时维护。
  - 表面层级：`--surface`（下沉/普通面）、`--surface-raised`（弹窗/行块/卡片）、`--surface-hover`（悬停）、`--surface-inset`（设置分组下沉容器：深色 `#121214` / 浅色 `#ededf0`）。
  - 固定媒体/预览 token：`--media-*` 与 `--theme-preview-dark-*` / `--theme-preview-light-*`（主题预览卡示意，固定不随主题变化），不得在业务 TSX 写 hex。
- 禁止硬编码颜色字面量：`#hex`、`rgb()/rgba()/hsl()/hsla()`，以及 Tailwind 原生色名（`text-white`、`bg-black/55`、`text-emerald-500` 等）。透明遮罩用 `bg-overlay`；SVG 用 `currentColor`。
- 文字对比度：`--text-1/2/3` 在 `--canvas-bg`、`--surface`、`--surface-hover` 上均需 ≥4.5:1（当前 `--text-2` 浅色 `#5f5f68` / 深色 `#9e9ea6`，`--text-3` 浅色 `#6e6e78` / 深色 `#8f8f97`）。最小字号 10px（仅限数字徽标/计数/kbd 微标签，其余提示与正文 ≥11px）。
- 媒体叠层（固定在视频/图片上，不随浅深主题变化）：用 `--media-scrim` / `--media-scrim-strong`、`--media-chip-bg` / `--media-chip-bg-strong` / `--media-chip-bg-soft`、`--media-chip-hover`、`--media-hover`、`--media-border` / `--media-border-strong`、`--media-text`、`--media-text-shadow`、`--media-placeholder-*`；禁止在节点/媒体覆盖层直接写 `bg-black/45`、`text-white`、`bg-white`（透明封面底用 `--capture-bg-white`）。
- 状态软底用语义色调：错误 `bg-danger/10 text-danger`，成功 `bg-success/10 text-success`；不要写 `bg-[rgba(239,68,68,0.08)]`。
- `tokens.css` 中有意保留的功能性渲染色（3D 对象默认色、时间轴字幕默认色、遮罩笔刷色、色轮色相、`Canvas` 选区/缩略图配色）不在 UI token 范围，登记在基线例外。
- 圆角只用三档：`rounded-md`（8px，控件/菜单项）、`rounded-card`（12px，卡片/菜单面板）、`rounded-panel`（16px，浮窗/面板）；1–3px 只限细线。`rounded-full` 仅用于胶囊标签/计数/圆形图标按钮。
- 阴影只用 token：`--shadow-float`（面板）、`--shadow-menu`（菜单）、`--ctl-*-shadow`（控件）、`--ctl-card-shadow*`（卡片）。
- 启动加载 / 打开失败页（`AppBootScreen` 与 `index.html` 静态首帧占位）：装饰光晕、点阵、进度滑块、图标投影与错误卡片底色使用 `--boot-*` token（浅深两套）；静态占位与 React 组件保持同构，避免首帧跳变。
- 焦点态统一 3px 主题蓝光圈（`--ctl-ring-color`）+ 主题蓝描边（`--ctl-ring-border`）。

## 4. 浮层、菜单与列表

- `Dialog`：16px 圆角、`p-[18px]`、圆形次级关闭键、标题 15px 半粗；去掉横向分割线，用间距分组；底部按钮 `secondary`（取消）+ `primary`（确认），同级动作使用同款样式，不混用 ghost 与描边。
- `Popover` / `Menu` / `Select` 菜单：12px 圆角、5px 内边距、菜单项 8px 圆角且最小高度 32px；选中项 `--ctl-selected-bg` + `--ctl-selected-border` 内描边 + 右侧对勾；危险项仅在悬停时变红。浮层/下拉距锚点统一 **12px**（`Select` 与管理端 `.adm-select-menu` 均为 12px）。菜单项优先复用 `Menu/MenuItem`（TopBar 项目菜单、画布右键、节点右键统一 32px 行 / 13px 字号），不要另写 38/42px 的菜单按钮。
- 列表行：32px 行高、8px 圆角；选中项淡蓝底 + 蓝描边 + 图标转主题蓝；计数使用胶囊 `count-pill`（18px 高）。
- 浮层层级：禁止硬编码 `z-[≥20]`，统一用 `LAYER` / `useLayerStackZ`；弹窗必须与 topbar 平级，不能渲染在 topbar 内部。
- 图标与文字间距：同行 ≥6px，菜单项 8px；控件之间 8–12px；浮层距锚点 ≥12px。
- **禁止分组横线**：不得用 `border-b` / `border-t` / `border-y` / `divide-y` / 手写 `h-px bg-divider`，也不得在 CSS 里用 `border-bottom` / `border-top` 画分组线。结构一律用留白（8–16px）、圆角分组容器（`rounded-card` + 底色层）、悬停/选中填充、内嵌浅底色条表达。
  - 面板头尾：去掉线，用固定高度 + 内边距 + 内容区间距；滚动边界靠底色层或渐隐遮罩。
  - 菜单分组：`MenuSeparator` 现在只渲染不可见分组间距；需要标题时用分组小标题，危险项独立靠后。
  - 列表/表格/设置行：行间距 2–6px + `rounded-md` 圆角行；悬停显示 `--ctl-ghost-hover` / `bg-surface-hover/45`；表格用表头浅底色与偶数行淡底/悬停区分，不画行线。
  - 时间线轨道：奇偶轨底色交替区分，标尺与表头同用浅底色条；左右两侧底色保持一致。
  - 只有功能性线条可保留：网格参考线、时间线刻度、滑杆/进度条、波形、选框、加载器颜色、滚动条与竖向结构线；功能线优先用内联样式/SVG，确需 CSS/工具类时加 `ui-allow: horizontal-divider` 注释说明。
- 设置页分组（2026-12-19）：`SectionShell` = 分组标题 + `SettingGroup` 下沉容器（`rounded-card border bg-[var(--surface-inset)] p-1.5`，行间 `gap-1`）；`SettingRow` 为提亮行块（`rounded-md bg-surface-raised`、最小高 52px、`px-3 py-2.5`、悬停 `border-border` + `bg-surface-hover`），不再靠横线；长分区用二级小标题（11px `font-semibold text-fg-muted`）拆为多个 `SettingGroup`。非行内容（空态、状态提示、表单卡）也包成 `rounded-md bg-surface-raised` 行块，避免直接落在下沉底上。
- 主题选择（2026-12-19）：`外观与画布` 顶部为三列主题预览卡（`grid-cols-3 gap-3`，≤600px 单列），每张含深/浅/分屏迷你预览 + 标签 + 说明 + 18px 圆形对勾；外层 `role="radiogroup"`、卡片 `role="radio"` + `aria-checked`，选中 `border-border-selected` + `bg-[var(--ctl-selected-bg)]`，支持点击、方向键与 Home/End 切换。`theme/useTheme.ts` 为全局单一主题 store，App 顶栏切换与设置页三卡共用状态，禁止再在设置页复制 `localStorage` / `dataset.theme` 逻辑。
- 设置页内页签（2026-12-20）：`SettingsTabs` 改为灰色下沉分段轨道（吸顶外层保持全宽 `bg-surface-raised` 遮罩，内层轨道 `inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-card bg-[var(--surface-inset)] p-1`）；页签 `Button size="sm"`（28/32px）+ `rounded-md` + `px-3`，选中用 `secondary` 提亮胶囊 + `!font-medium`，未选 `ghost` + `text-fg-muted`，不再用实心蓝底；`role="tablist"` / `role="tab"` / `aria-selected`，支持左右方向键与 Home/End；模型与运行时、MCP、资产与存储共用。

## 5. 资产库 / 卡片约定

- 资产卡片：`rounded-card` 卡片 + 4:3 圆角缩略图；主操作全宽「添加到画布」`secondary sm`，次级动作收进同一圆角图标条，每格等宽、`IconButton size="sm"`；删除仅悬停变红。
- 资产库顶栏：来源切换为分段控件；搜索与「选择」使用 `InputGroup`；目录与关闭使用 `IconButton variant="secondary" shape="circle"`；上传为 `primary`。
- 目录树：32px 行高、选中淡蓝底蓝描边、计数胶囊右对齐；文件夹操作使用 `IconButton size="xs"`。

## 6. 移动端与管理端（服务端）

- 移动 Web 复用 `components/ui` 基础组件，控件高度自动 32px；自定义壳层（`src/mobile-web/shell.css`）必须引用 `--ctl-*` / 语义 token，不得写死色值；底部 dock 玻璃材质（16px 圆角、内层按钮 8px 圆角），主操作圆形按钮使用 `--ctl-primary-*`。移动端壳层级统一用 `--cm-layer-*` token（selection 680 / marquee 695 / dock 700 / agent-trigger 710 / fixed backdrop 879 / panel 880 / library 900 / agent-layer 939 / agent-panel 940 / media 950 / preview 9000 / ask 10000），不散落魔法数。
- 管理端 `src/admin/styles.css` 已引入 `tokens.css`：`.adm-btn-*` / `.adm-input` / `.adm-select*` / 卡片 / 表格 / 弹窗必须引用 `--ctl-*` token，高度 28px、圆角 8/12/16 与客户端一致，深浅主题同步；管理端层级用 `--adm-layer-*`。Dialog 关闭钮为 28px 圆形次级按钮 + 图标、带 150–160ms 进场淡入（`prefers-reduced-motion` 关闭），侧栏 `.adm-nav-item` 有焦点环。
- 管理端首帧：`src/admin/index.html` 在 `<head>` 同步加载 `/admin/theme-init.js`（服务端 CSP 仅允许 `script-src 'self'`）预解析 `cinelab-admin-theme`，`#root` 内置静态品牌启动占位，React 挂载后替换。
- 管理端业务页不写原生 `<button>/<input>`：使用 `components/ui` 的 `Button` / `Input` / `FileInput`（隐藏文件框）/ `NavButton`（侧栏导航）。
- 禁止单独为某个端发明另一套按钮/输入框样式；管理端现有 `adm-*` 封装须与上面的 token/尺寸/焦点/圆角规范保持一致。

## 7. 强制校验与存量基线

`corepack pnpm check:ui` 当前拦截：

| 规则 | 说明 |
|---|---|
| `layer-z-index` / `css-layer-z-index` | 禁止 TSX 硬编码 `z-[≥20]`；CSS 中 ≥20 的 `z-index` 必须走 `--cm-layer-*` / `--adm-layer-*` / `--layer-*` token |
| `native-control` | 渲染端与 admin/mobile TSX 禁止原生控件；admin 封装层与 `FileInput` / `NavButton` 收口在 `components/ui` |
| `control-height` | 控件（Button/IconButton/Input/Select/NativeSelect/Textarea/InputGroup）禁止用 class 覆盖高度；`unstyled` 与 checkbox/radio/range/color/file 输入为受控例外 |
| `forced-control-height` | 禁止父级选择器强制控件高度（如 `[&_button...]:h-*`；滑块伪元素不误报） |
| `hardcoded-color` | 禁止 hex / rgb / hsl 字面量（渲染端、移动端、管理端、服务端 ts/tsx/css） |
| `named-color` | 禁止 Tailwind 原生色名（`var(--capture-bg-white)` 等变量名不误报） |
| `rounding` | TSX（含 `components/ui` 原语）圆角只用 `rounded-md` / `rounded-card` / `rounded-panel`（圆点/胶囊 `rounded-full` / `pill`，1–3px 仅细线）；拦截裸 `rounded`(4px)、`sm/lg/xl/2xl/3xl`、方向变体与 >3px 任意值 |
| `css-radius` | CSS `border-radius` 同样只允许 8/12/16px、999px/50% 与 1–3px 细线（含 `styles/` 基础设施层） |
| `popover-surface` / `self-made-popover` | 浮层表面 / 禁止自建 `shadow-menu` |
| `overlay` | 遮罩只用 `bg-overlay` |
| `horizontal-divider` | 禁止 `border-b` / `border-t` / `border-y` / `divide-y` / `h-px bg-divider` 分组横线与 CSS `border-top` / `border-bottom`（跨渲染端、管理端、移动端；功能线可加 `ui-allow: horizontal-divider` 注释显式豁免） |

- 历史存量登记在 `scripts/ui-baseline.json`（按「文件 + 规则」计数）：基线之外的任何新增违规都会失败，**新文件为 0 容忍**。2026-12-19 审计后基线由 384 处收紧到 **101 处 / 41 个文件**：其中 65 处为受控尺寸例外（卡片/微操作/媒体覆盖层），36 处为有意保留的功能性渲染色（3D/字幕/遮罩/色轮/`admin-page.ts` 兜底页变量）。
- 修复存量后可运行 `node scripts/check-ui.mjs --write-baseline` 收紧基线；禁止为绕过检查把新违规写入基线，禁止通过新增豁免名单跳过规则（如需新豁免必须在评审中说明并更新本规范）。

## 8. 新增页面自查清单

- [ ] 所有按钮/输入/下拉/浮层使用 `components/ui` 基础组件，无原生控件。
- [ ] 无控件高度 class 覆盖、无父级强制高度；桌面 28px / 移动 32px。
- [ ] 无硬编码颜色与 Tailwind 原生色名；浅色/深色主题均已确认，文字对比度 ≥4.5:1、最小字号 10px。
- [ ] 媒体叠层用 `--media-*` token，状态软底用 `bg-danger/10` / `bg-success/10`，管理端与移动端壳层用各自层级 token。
- [ ] 圆角只用 8/12/16 三档；焦点光圈、悬停、按压、禁用态完整。
- [ ] 浮层只用 Dialog/Popover/Menu/Select，层级走 `LAYER` / `useLayerStackZ`。
- [ ] 无分组横线：分组靠间距、圆角容器、底色层次与悬停/选中填充；设置页下沉分组 + 圆角行块 + 二级小标题，主题切换三列预览卡并与全局主题状态同步；菜单分组用 `MenuSeparator`（仅间距）。
- [ ] 纯图标按钮统一使用 `IconButton`，没有 `Button size="sm/xs"+固定宽+p-0` 挤压图标；`Icon` 不被 flex 压缩。
- [ ] 运行 `corepack pnpm check:ui` 与 `corepack pnpm typecheck` 通过。
