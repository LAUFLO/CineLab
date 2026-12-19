# CineLab UI 规范

日期：2026-12-19
状态：现行
适用版本：v0.7.2
最后核对：2026-12-19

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

## 2. 高度基准

- **桌面 28px / 移动 Web 32px**：`Button`（含所有 size）、`IconButton`、`Input`、`Textarea` 单行、`Select` 与输入框同一基准。
- 严禁在业务代码里用高度类覆盖控件高度：`h-*` / `!h-*` / `h-[..]` / `size-*`。需要更小尺寸时使用组件的 `size` 属性（`xs`），不要写 `!h-6`。
- 严禁在父容器上用后代选择器强制控件高度，例如 `[&_button[aria-haspopup=listbox]]:h-[30px]`。
- `IconButton size="xs"`（20px）只用于标签内清除、角标等微操作，不用于表单行或工具栏的主操作。

## 3. 颜色、圆角与投影

- 所有颜色只能来自 `src/renderer/src/styles/tokens.css`：
  - 语义色：`--surface*`、`--text-*`、`--border*`、`--accent*`、`--danger` 等；
  - 控件 token：`--ctl-primary-*`、`--ctl-secondary-*`、`--ctl-ghost-*`、`--ctl-input-*`、`--ctl-ring-*`、`--ctl-selected-*`、`--ctl-menu-item-hover`、`--ctl-glass`、`--ctl-card-shadow*` 等；浅色/深色两套必须同时维护。
- 禁止硬编码颜色字面量：`#hex`、`rgb()/rgba()/hsl()/hsla()`，以及 Tailwind 原生色名（`text-white`、`bg-black/55`、`text-emerald-500` 等）。透明遮罩用 `bg-overlay`；SVG 用 `currentColor`。
- 圆角只用三档：`rounded-md`（8px，控件/菜单项）、`rounded-card`（12px，卡片/菜单面板）、`rounded-panel`（16px，浮窗/面板）；1–3px 只限细线。`rounded-full` 仅用于胶囊标签/计数/圆形图标按钮。
- 阴影只用 token：`--shadow-float`（面板）、`--shadow-menu`（菜单）、`--ctl-*-shadow`（控件）、`--ctl-card-shadow*`（卡片）。
- 启动加载 / 打开失败页（`AppBootScreen` 与 `index.html` 静态首帧占位）：装饰光晕、点阵、进度滑块、图标投影与错误卡片底色使用 `--boot-*` token（浅深两套）；静态占位与 React 组件保持同构，避免首帧跳变。
- 焦点态统一 3px 主题蓝光圈（`--ctl-ring-color`）+ 主题蓝描边（`--ctl-ring-border`）。

## 4. 浮层、菜单与列表

- `Dialog`：16px 圆角、`p-[18px]`、圆形次级关闭键、标题 15px 半粗；去掉横向分割线，用间距分组；底部按钮 `secondary`（取消）+ `primary`（确认），同级动作使用同款样式，不混用 ghost 与描边。
- `Popover` / `Menu` / `Select` 菜单：12px 圆角、5px 内边距、菜单项 8px 圆角且最小高度 32px；选中项 `--ctl-selected-bg` + `--ctl-selected-border` 内描边 + 右侧对勾；危险项仅在悬停时变红。
- 列表行：32px 行高、8px 圆角；选中项淡蓝底 + 蓝描边 + 图标转主题蓝；计数使用胶囊 `count-pill`（18px 高）。
- 浮层层级：禁止硬编码 `z-[≥20]`，统一用 `LAYER` / `useLayerStackZ`；弹窗必须与 topbar 平级，不能渲染在 topbar 内部。
- 图标与文字间距：同行 ≥6px，菜单项 8px；控件之间 8–12px；浮层距锚点 ≥12px。
- **禁止分组横线**：不得用 `border-b` / `border-t` / `border-y` / `divide-y` / 手写 `h-px bg-divider`，也不得在 CSS 里用 `border-bottom` / `border-top` 画分组线。结构一律用留白（8–16px）、圆角分组容器（`rounded-card` + 底色层）、悬停/选中填充、内嵌浅底色条表达。
  - 面板头尾：去掉线，用固定高度 + 内边距 + 内容区间距；滚动边界靠底色层或渐隐遮罩。
  - 菜单分组：`MenuSeparator` 现在只渲染不可见分组间距；需要标题时用分组小标题，危险项独立靠后。
  - 列表/表格/设置行：行间距 2–6px + `rounded-md` 圆角行；悬停显示 `--ctl-ghost-hover` / `bg-surface-hover/45`；表格用表头浅底色与偶数行淡底/悬停区分，不画行线。
  - 时间线轨道：奇偶轨底色交替区分，标尺与表头同用浅底色条；左右两侧底色保持一致。
  - 只有功能性线条可保留：网格参考线、时间线刻度、滑杆/进度条、波形、选框、加载器颜色、滚动条与竖向结构线；功能线优先用内联样式/SVG，确需 CSS/工具类时加 `ui-allow: horizontal-divider` 注释说明。

## 5. 资产库 / 卡片约定

- 资产卡片：`rounded-card` 卡片 + 4:3 圆角缩略图；主操作全宽「添加到画布」`secondary sm`，次级动作收进同一圆角图标条，每格等宽、`IconButton size="sm"`；删除仅悬停变红。
- 资产库顶栏：来源切换为分段控件；搜索与「选择」使用 `InputGroup`；目录与关闭使用 `IconButton variant="secondary" shape="circle"`；上传为 `primary`。
- 目录树：32px 行高、选中淡蓝底蓝描边、计数胶囊右对齐；文件夹操作使用 `IconButton size="xs"`。

## 6. 移动端与管理端（服务端）

- 移动 Web 复用 `components/ui` 基础组件，控件高度自动 32px；自定义壳层（`src/mobile-web/shell.css`）必须引用 `--ctl-*` / 语义 token，不得写死色值；底部 dock 玻璃材质，主操作圆形按钮使用 `--ctl-primary-*`。
- 管理端 `src/admin/styles.css` 已引入 `tokens.css`：`.adm-btn-*` / `.adm-input` / `.adm-select*` / 卡片 / 表格 / 弹窗必须引用 `--ctl-*` token，高度 28px、圆角 8/12/16 与客户端一致，深浅主题同步。
- 禁止单独为某个端发明另一套按钮/输入框样式。

## 7. 强制校验与存量基线

`corepack pnpm check:ui` 当前拦截：

| 规则 | 说明 |
|---|---|
| `layer-z-index` | 禁止硬编码 `z-[≥20]` |
| `native-control` | 业务代码禁止原生控件 |
| `control-height` | 控件（Button/IconButton/Input/Select/NativeSelect/Textarea/InputGroup）禁止用 class 覆盖高度 |
| `forced-control-height` | 禁止父级选择器强制控件高度（如 `[&_button...]:h-*`） |
| `hardcoded-color` | 禁止 hex / rgb / hsl 字面量（渲染端、移动端、管理端、服务端 ts/tsx/css） |
| `named-color` | 禁止 Tailwind 原生色名 |
| `rounding` | 圆角只用 `rounded-md` / `rounded-card` / `rounded-panel` |
| `popover-surface` / `self-made-popover` | 浮层表面 / 禁止自建 `shadow-menu` |
| `overlay` | 遮罩只用 `bg-overlay` |
| `horizontal-divider` | 禁止 `border-b` / `border-t` / `border-y` / `divide-y` / `h-px bg-divider` 分组横线与 CSS `border-top` / `border-bottom`（跨渲染端、管理端、移动端；功能线可加 `ui-allow: horizontal-divider` 注释显式豁免） |

- 历史存量登记在 `scripts/ui-baseline.json`（按「文件 + 规则」计数）：基线之外的任何新增违规都会失败，**新文件为 0 容忍**。
- 修复存量后可运行 `node scripts/check-ui.mjs --write-baseline` 收紧基线；禁止为绕过检查把新违规写入基线，禁止通过新增豁免名单跳过规则（如需新豁免必须在评审中说明并更新本规范）。

## 8. 新增页面自查清单

- [ ] 所有按钮/输入/下拉/浮层使用 `components/ui` 基础组件，无原生控件。
- [ ] 无控件高度 class 覆盖、无父级强制高度；桌面 28px / 移动 32px。
- [ ] 无硬编码颜色与 Tailwind 原生色名；浅色/深色主题均已确认。
- [ ] 圆角只用 8/12/16 三档；焦点光圈、悬停、按压、禁用态完整。
- [ ] 浮层只用 Dialog/Popover/Menu/Select，层级走 `LAYER` / `useLayerStackZ`。
- [ ] 无分组横线：分组靠间距、圆角容器、底色层次与悬停/选中填充；菜单分组用 `MenuSeparator`（仅间距）。
- [ ] 运行 `corepack pnpm check:ui` 与 `corepack pnpm typecheck` 通过。
