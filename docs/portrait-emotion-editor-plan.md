# 人像质感调节与表情调整方案

日期：2026-11-29
状态：方案已确认，全量实施
适用版本：v0.5.7

## 1. 背景

本次一次性补齐两个图片节点的人像能力：

1. **人像质感调节**：把现有单强度滑杆升级为五组正交参数，降低 AI 磨皮感、改善人景与光影融合、补充皮肤/纹理/锐度控制。
2. **表情调整**：在图片上选择人脸，用 5×5 情绪坐标调整表情，只改目标人脸，保持身份、构图和其他人物不变。

参考了 LibTV 与 BeeFTV 的产品形态，但最终交互统一为 CineLab 已有的「图层分离」操作语言：

- 节点上方悬浮工具栏。
- 图片节点原位编辑，不打开 Dialog。
- 节点下方悬浮面板承载参数与生成。
- 打开时自动调整视口，关闭恢复。
- 编辑期间隐藏 PromptBar 和普通节点 chrome。

范围已确认：

- 两个功能都使用图层分离式原位覆盖层，不使用浮窗承载操作。
- 情绪预览使用实时 3D 头像，原生 three 渲染，资源先用 `facecap.glb`。
- 情绪文案先用 LibTV 的 25 个标签，后续可替换为 CineLab 自己的版本。
- 本地工具，不显示积分、消耗或预计费用。
- 一次性全量开发，不分一期/二期。
- 抽 `NodeEditOverlayShell` 后，图层分离、主体编辑、两个新功能和 15 个 `Inline*Editor` 全部迁移到新壳；先用人像质感做样板，再迁移其余，最终一次交付。

## 2. 目标与非目标

### 2.1 目标

- 人像质感：五组 × 三档，支持恢复默认、模型选择、生成与重试；比例/尺寸/数量继承参考图。
- 表情调整：自动人脸检测 + 手动框选、多人脸切换、5×5 情绪选择、实时 3D 预览；支持 mask 的模型保证只改目标人脸，多图参考模型走 LibTV 式降级并提示严格度。
- 两个功能共享同一套覆盖层布局、视口避让、键盘与生成后关闭逻辑。
- 结果新建节点，不覆盖原图；失败保留参数可重试。
- 深色/浅色主题、1280/1024 窄窗口可用。

### 2.2 非目标

- 不做视频人像/表情调整，只处理图片节点。
- 不做全局人像库、角色库或情绪收藏。
- 不做跨节点批量表情调整。
- 不显示积分、消耗或预计费用。
- 不把两个功能塞进 PromptBar 的参数行或 Popover。
- 不引入在线服务；人脸检测与 3D 预览都在本地完成。

## 3. 现状与已有实现检查

### 3.1 现状

| 能力 | 现状 |
|---|---|
| 人像质感 | `InlinePanelEditor.tsx` 的 portrait 分支：强度 0–100 滑杆、模型选择、补充提示词、节点下方面板 480px；三档 prompt 在 `node-operations.ts`。`strength` 只是组件内 `useState(60)`，没有持久化 |
| 表情调整 | 无 |
| 节点原位覆盖层 | `LayerSplitOverlay.tsx` 已实现：节点上方工具栏、图片原位框选、节点下方面板、视口避让、Esc/Delete/Ctrl+Z，共 912 行 |
| 图层编辑面板 | `LayerEditorPanel.tsx`：节点旁小面板，图层列表、显隐、锁定、放回 |
| 蒙版生成 | `runImageOperation` 支持 `mask`；主进程支持 `refs.mask`、OpenAI 兼容 `/images/edits` mask、本地适配器 mask |
| 人脸检测 | 无现成依赖；没有 `@mediapipe/tasks-vision`，Python `vision-worker` 主要做抠图/深度 |
| 3D 渲染 | `three ^0.187.0` 已有，导演台、全景查看器在用；没有 `@react-three/fiber` |
| 模型能力 | `mask` 输入特征已支持；`gpt-image-1`、`dall-e-3`、`agnes-image-2.5-flash` 支持 mask；`doubao-seedream` 不支持；`http-template` 适配器不声明 mask |

### 3.2 复用 / 扩展 / 新建

| 类型 | 内容 |
|---|---|
| 复用 | 图层分离的定位、工具栏、下方面板、视口避让、Esc/Delete/Ctrl+Z；`Button`/`IconButton`/`Select`/`Dialog`/`Popover`；`--selection-line`/`--selection-mask`/`--overlay`；`runImageOperation` 的 mask 通道；`three ^0.187.0`；`useBoxEditor` 的框选几何 |
| 扩展 | `useUIStore` 增加 `portraitActive`/`emotionActive` 或统一 `activeNodeEditor`；`NodeToolbar` 挂载两个覆盖层；`PromptBar`/`CineNodeView` 在编辑期间隐藏；`node-operation-specs` 把 portrait 从三档改为五组、登记 emotion；`inline-generation` 支持 `portraitTexture`/`emotionEdit` metadata 和多图参考 |
| 新建 | `NodeEditOverlayShell` 作为必做公共壳，先接入人像质感，再迁移图层分离、主体编辑、图层编辑和 15 个 `Inline*Editor`；`PortraitOverlay`、`PortraitPanel`、`portrait-texture.ts`、`EmotionOverlay`、`EmotionPanel`、`EmotionPad`、`EmotionHeadPreview`、`FaceBoxLayer`、`emotion-presets.ts`；MediaPipe 人脸检测 Worker |

## 4. 统一 UI 原则

### 4.1 结构

两个功能都按图层分离的四段式结构：

```text
① 节点上方悬浮工具栏（距图片顶部 52px，36px 高）
② 图片节点原位覆盖层（不打开 Dialog）
③ 节点下方悬浮面板（距图片底部 10px）
④ 视口自动避让 + 关闭恢复
```

### 4.2 共同规则

| 规则 | 说明 |
|---|---|
| 定位 | `cardRef.getBoundingClientRect()`，覆盖层固定到图片屏幕位置 |
| 工具栏 | `rounded-card`、`bg-surface-raised`、`border-border`、`shadow-float`、12px 标题 |
| 面板 | 宽 `min(720px, max(380px, rect.width))`，`rounded-panel`、`p-4`、`shadow-float` |
| 视口 | 下方空间不足时自动上移画布，关闭恢复原视口 |
| 互斥 | 同一时刻只能打开一个覆盖层；切换节点自动关闭 |
| 隐藏 | 编辑期间 `PromptBar` 和普通节点工具栏隐藏 |
| 键盘 | `Esc` 关闭；情绪额外支持 `Delete`、`Ctrl/Cmd+Z` |
| 生成 | 提交后关闭覆盖层，结果节点进入 loading，画布上看进度 |
| 计费 | 不显示积分、消耗、预计费用 |

### 4.3 状态

建议统一为一个字段，避免多个布尔打架：

```ts
activeNodeEditor: 'layer-split' | 'portrait' | 'emotion' | null
```

本次全量迁移，直接把 `layerSplitActive` 扩展为 `activeNodeEditor`；所有覆盖层读取同一字段，保证互斥。

## 5. 人像质感调节

### 5.1 入口

图片节点工具栏 →「人像」分组 →「人像质感」。点击后：

1. 校验节点有图片内容。
2. 读取节点已有 `portraitTexture`，没有则使用默认值。
3. 设置 `activeNodeEditor = 'portrait'`。
4. 打开 `PortraitOverlay`。

不再打开 `InlinePanelEditor`，也不再使用 PromptBar chip / Popover。

### 5.2 布局

```text
        ┌────────────────────────────────────────────────────┐
        │ × │ 人像质感 │ 恢复默认 │                          │  ← 52px
        └────────────────────────────────────────────────────┘

        ┌────────────────────────────────────────────────────┐
        │                                                    │
        │              图片节点原位（只读预览）                │
        │                                                    │
        └────────────────────────────────────────────────────┘

        ┌────────────────────────────────────────────────────┐
        │ 人像质感                                           │
        │                                                    │
        │ 人景融合   [轻度对齐] [自然融合] [深度融合]        │
        │ 光影融合   [柔和补光] [自然匹配] [氛围强化]        │
        │ 皮肤       [清透修饰] [自然肤质] [真实肌理]        │
        │ 纹理       [柔和纹理] [自然纹理] [颗粒质感]        │
        │ 锐度       [柔焦]     [标准清晰] [高清锐化]        │
        │                                                    │
        │ [模型 ▾]                                  [生成]   │
        └────────────────────────────────────────────────────┘
```

### 5.3 规格

| 项目 | 规格 |
|---|---|
| 面板宽度 | `min(720px, max(380px, rect.width))` |
| 面板内边距 | 16px，`rounded-panel`，`bg-surface-raised`，`border-border`，`shadow-float` |
| 标题 | 13px semibold，「人像质感」 |
| 分组行 | 5 行，每行 36px，行间距 6px |
| 左侧标签 | 64px，11px，`text-fg-subtle` |
| 右侧按钮 | 3 列等宽，`grid grid-cols-3 gap-1.5` |
| 按钮 | 高 30px，`rounded-md`，11px |
| 未选中 | `bg-surface-hover`，`text-fg-muted` |
| 选中 | `border-border-selected` + `bg-surface-raised` + `text-fg` |
| 恢复默认 | 顶部工具栏右侧文字按钮，10.5px `text-fg-subtle` |
| 底部参数 | 模型 `Select`、生成 `Button`；比例/尺寸/数量继承参考图 |
| 积分 | 不显示 |

### 5.4 参数

| 分组 | 字段 | 三档 | 默认 |
|---|---|---|---|
| 人景融合 | `personSceneFusion` | 轻度对齐 / 自然融合 / 深度融合 | 自然融合 |
| 光影融合 | `lightingFusion` | 柔和补光 / 自然匹配 / 氛围强化 | 自然匹配 |
| 皮肤 | `skin` | 清透修饰 / 自然肤质 / 真实肌理 | 自然肤质 |
| 纹理 | `texture` | 柔和纹理 / 自然纹理 / 颗粒质感 | 自然纹理 |
| 锐度 | `sharpness` | 柔焦 / 标准清晰 / 高清锐化 | 标准清晰 |

### 5.5 图片区

人像质感是整图处理，不需要框选：

- 图片保持原位，不额外加暗色背景。
- 覆盖一个透明交互层，阻止画布缩放/拖拽误操作。
- 图片上不叠加边框、不显示人脸框。
- 可选：图片左上角显示 10px 标签「整图处理」。

### 5.6 交互

- 切换任意档位立即更新面板状态，不需要「应用」。
- 「恢复默认」回到自然融合 / 自然匹配 / 自然肤质 / 自然纹理 / 标准清晰。
- 生成：
  1. 校验模型。
  2. 关闭覆盖层。
  3. 创建结果节点 `原图 · 人像质感`。
  4. 节点进入 loading。
- 失败保留节点参数，可直接重试。

### 5.7 旧三档菜单清理

事实：`InlinePanelEditor` 的 `strength` 只是组件内 `useState(60)`，没有写入节点、输出或 store；旧节点没有持久化的 `strength` 可以迁移。

清理动作：

- 删除 `node-operations.ts` 的 `natural / standard / strong` 三档菜单，portrait 只保留一个入口。
- 删除 `InlinePanelEditor` 的 portrait 分支，只保留 color-grade。
- `node-operation-specs.ts` 的 portrait 从 `itemRequired: true` + 三档改为五组参数；旧节点打开时使用默认值。
- 不再提供 `strength` 字段，也不做旧数据迁移。

### 5.8 prompt 构建

主进程读取 `portraitTexture`，按每组选项拼成：

```text
用户提示词
请基于参考图片进行人物质感调节，只优化下列视觉属性：
- 人景融合（自然融合）：自然融合人物与场景，统一边缘、色调和空间关系
- 光影融合（自然匹配）：让人物光向、色温与场景光线自然匹配
- 皮肤（自然肤质）：保留自然肤质、毛孔和真实肤色过渡
- 纹理（自然纹理）：保持服装、头发、皮肤和场景材质的自然纹理
- 锐度（标准清晰）：保持标准清晰度，细节自然且不过度锐化
必须保持原人物身份、五官、发型、服装、姿势、构图、场景和画面比例；不得新增或删除主体，不得添加文字、水印或标志。
```

选项文案与 prompt 放在 `src/shared/` 或 `src/renderer/src/canvas/portrait/portrait-texture.ts`，保持纯函数、可测试。

## 6. 表情调整

### 6.1 入口

图片节点工具栏 →「人像」分组 →「表情」。点击后：

1. 校验节点有图片内容。
2. 设置 `activeNodeEditor = 'emotion'`。
3. 打开 `EmotionOverlay`。
4. 自动检测人脸，只显示人脸框；用户点击某张人脸后才加入角色 chips；失败或未检测到时提示手动框选。

### 6.2 布局

```text
        ┌────────────────────────────────────────────────────┐
        │ × │ 表情调整 │ ↶ ↷ │ 手动框选 │                    │  ← 52px
        └────────────────────────────────────────────────────┘

        ┌────────────────────────────────────────────────────┐
        │                                                    │
        │           图片节点原位 + 人脸框覆盖                 │
        │                                                    │
        │        ┌──────────┐                                │
        │        │ 角色1     │                                │
        │        └──────────┘                                │
        │                                                    │
        └────────────────────────────────────────────────────┘

        ┌────────────────────────────────────────────────────┐
        │ [角色1] [角色2]                                     │
        │                                                    │
        │ ┌──────────────┐  ┌────────────────────────────┐   │
        │ │              │  │                            │   │
        │ │   3D 头像     │  │       5×5 情绪点阵          │   │
        │ │   210×210    │  │       210×210              │   │
        │ │              │  │                            │   │
        │ └──────────────┘  └────────────────────────────┘   │
        │                                                    │
        │ 情绪定位 [淡然自若]              [模型 ▾]   [生成] │
        └────────────────────────────────────────────────────┘
```

### 6.3 顶部工具栏

| 元素 | 规格 |
|---|---|
| 容器 | 36px 高，`rounded-card`，`bg-surface-raised`，`border-border`，`shadow-float` |
| 关闭 | 28×28 `IconButton`，`close` |
| 标题 | 12px medium，`face` 图标 + 「表情调整」 |
| 撤销/重做 | 28×28，`undo` / `redo`，只针对人脸框的增删/移动 |
| 手动框选 | 28px 高，`scan-face` 图标 + 11px 文字 |
| 分隔 | 1px `bg-divider`，高 16px |

### 6.4 人脸框

复用图层分离的视觉：

| 元素 | 样式 |
|---|---|
| 边框 | 1px `var(--selection-line)`，`box-shadow: 0 0 0 1px var(--overlay)` |
| 选中 | 8 个 10×10 把手，`rounded-[2px]`，`border` + `bg-surface` |
| 未选中其他人脸 | 边框透明度 55% |
| 标签 | 左上角 `-top-5`，`h-5`，`rounded-pill`，`bg-surface-raised`，10px |
| 非选区遮罩 | `var(--selection-mask)`，SVG `evenodd` 挖空人脸框 |

人脸框是矩形，方便用户理解和拖拽；生成时内部用椭圆羽化 mask，边缘更自然。

### 6.5 手动框选

- 点击「手动框选」→ 进入 `manual` 模式，光标十字。
- 在图片上拖拽画矩形，松开后新增「角色 N」；再次框选会替换上一次手动框选的角色，避免连续框选累积重复角色。
- 画的过程中显示半透明蓝色选区 + 1px 边框。
- `Esc` 退出手动模式；`Delete` 删除当前角色；`Ctrl/Cmd+Z` 撤销。
- 最多 4 个角色，超过提示「最多选择 4 个人物」。

### 6.6 节点下方面板

| 区域 | 规格 |
|---|---|
| 面板 | 宽 480px，`rounded-panel`，`p-4`，`shadow-float` |
| 角色卡片 | 只显示当前选中的角色，32px 高，`rounded-md`，24×24 人脸图标，`border-border-strong` + `bg-surface-hover`；点击图片上的其他人脸切换 |
| 3D 头像 | 210×210，`rounded-card`，`bg-surface`，灰色哑光头像，按情绪实时驱动 blendshape |
| 5×5 点阵 | 210×210，`rounded-card`，`bg-surface`，内边距 28px |
| 轴标签 | 10px `text-fg-subtle`，上激动 / 下平静 / 左亲近 / 右疏离 |
| 点 | 未选 6px / 同行同列 8px / 选中 12px 空心 + 2px accent |
| 选中光晕 | `0 0 0 5px color-mix(in srgb, var(--accent) 16%, transparent)` |
| 底部 | 情绪定位 + 模型选择 + 生成；比例/尺寸/数量继承参考图；模型选择器固定 220px、按 A/D/禁用三类显示；操作区不画分隔线；底部常驻路径说明 |
| 积分 | 不显示 |

### 6.7 5×5 情绪盘

- 5×5 网格，点击任意格点选中。
- 按住拖动，连续切换最近格点。
- 方向键移动选中；`aria-label="情绪强度"`，`aria-valuetext` 当前情绪名。
- 选中后底部「情绪定位」实时显示标签。
- 拖动时 32px 圆环跟随，最近格点放大。

### 6.8 生成

- 点击生成 → 关闭覆盖层 → 结果节点 `角色1 · 淡然自若` → loading。
- 结果节点独立，不自动打组；多人脸逐个生成时由用户在画布上自行整理。
- `emotionEdit` 写入节点 metadata，重试时重建 mask 和 prompt。
- 失败不丢参数。

### 6.9 状态

| 状态 | 表现 |
|---|---|
| 检测中 | 图片上覆盖半透明遮罩 + 顶部居中「正在识别人脸…」+ 细扫描线动画 |
| 检测到多人脸 | 人脸框全部显示，默认选中第一张，角色 chips 出现 |
| 未检测到 | 图片上居中提示「未识别到清晰人脸」+「手动框选」按钮 |
| 检测失败 | 同上，错误文案用 `text-danger`，提供「重试」 |
| 生成中 | 提交后关闭覆盖层，结果节点显示 loading |
| 生成失败 | 结果节点显示错误，可重试 |
| 关闭 | `Esc` 或 `×`，恢复视口 |

## 7. 实时 3D 头像

### 7.1 技术选型

- 原生 `three ^0.187.0`，不引入 `@react-three/fiber` / `@react-three/drei`。
- 资源：`facecap.glb`（three.js examples，MIT），保留 GLB 自带的 KTX2 皮肤贴图。
- 解码：`GLTFLoader` + `MeshoptDecoder` + `KTX2Loader`，basis transcoder 放在 `public/three/basis/`；CSP 允许 `worker-src blob:`。
- 懒加载：只有打开情绪面板时才加载 glb 并创建渲染器；three 已在包内。
- 回退：加载失败显示错误提示；关闭面板卸载 Canvas 和纹理。

### 7.2 渲染规格

| 项目 | 值 |
|---|---|
| 画布 | 210×210，`dpr` 上限 2，按需渲染 |
| 相机 | `fov: 38`，`position: [0, 0, 3.55]` |
| 材质 | 保留 GLB 皮肤贴图，`roughness: 0.62`，`metalness: 0` |
| 灯光 | ambient 0.45 + 主光 2.2 + 补光 0.55 + 轮廓光 0.9，ACES tone mapping |
| 背景 | 深灰 `#26272a`，与面板 `bg-surface` 融合 |
| 动画 | 只在 preset 变化时更新 blendshape 并重绘 |
| 降级 | 加载失败显示错误提示，不阻塞情绪盘操作 |

> 说明：`facecap.glb` 是 three.js 示例灰模，模型精度和皮肤细节低于 LibTV 的写实头像，渲染优化只能缩小观感差距，不能完全一致；需要对齐时应替换更高精度的 GLB。blendshape 查找同时支持 `eyeBlink_L` 和 `eyeBlinkLeft` 两种 ARKit 命名，替换模型时无需改映射；含肩膀的胸像模型会按 `Head_1` 自动放大取景。

### 7.3 情绪到 blendshape

使用 28 个 ARKit 风格通道，按 `intimacy` / `arousal` 连续计算：

```text
warmth     = max(0, intimacy / 2)
distance   = max(0, -intimacy / 2)
activation = max(0, arousal / 2)
calm       = max(0, -arousal / 2)
surprise   = activation * (1 - |intimacy| / 3)
sadness    = calm * (0.35 + distance * 0.65)
smile      = warmth * (0.24 + activation * 0.48 + calm * 0.12)
tension    = distance * (0.16 + activation * 0.46 + calm * 0.22)
```

映射到 `browInnerUp`、`eyeWide_L/R`、`mouthSmile_L/R`、`jawOpen`、`mouthFrown_L/R` 等通道。权重需要美术调，不直接照搬外部实现。

### 7.4 性能与许可

- 面板关闭时卸载 Canvas，释放 GPU。
- glb 放 `resources/models/`，按需加载。
- `facecap.glb` 是 MIT 资源，在 `THIRD_PARTY_NOTICES` 保留归属；商用前确认模型许可。
- 如果加载失败，回退静态头像，但保留情绪盘和生成能力。

## 8. 情绪文案

先用 LibTV 的 25 个标签，后续可替换为 CineLab 自己的版本。

|  | 亲近 ← |  |  |  | → 疏离 |
|---|---|---|---|---|---|
| **激动 ↑** | 欣然愉悦 | 骤然错愕 | 惊魂未定 | 心跳骤停 | 暴怒沉怒 |
|  | 浅然莞尔 | 难以置信 | 受惊后退 | 强忍悲戚 | 隐忍愠怒 |
|  | 含情凝望 | 欲言又止 | **淡然自若** | 警觉审视 | 眉宇凝霜 |
|  | 满眼宠溺 | 万般无奈 | 触景伤情 | 隐忍心伤 | 冷眼漠然 |
| **平静 ↓** | 积郁憋闷 | 默然垂泪 | 疲惫失神 | 哀悼压抑 | 疏离冷淡 |

- 中心「淡然自若」。
- 每个格点一条 prompt，3D 预览用连续权重插值。
- 生成时用格点对应的 prompt。
- 标签和 prompt 都放在 `emotion-presets.ts`，后续替换不影响 UI。

prompt 示例：

| 情绪 | 方向 |
|---|---|
| 欣然愉悦 | 自然明亮的笑，嘴角上扬，眼角微弯，脸颊轻抬 |
| 骤然错愕 | 眼睛睁大，眉毛抬起，嘴唇微张，面部略僵 |
| 淡然自若 | 中性、放松、情绪不外露，呼吸感自然 |
| 强忍悲戚 | 嘴唇轻抿，眉心微收，眼神克制 |
| 触景伤情 | 内眉抬起，嘴角下垂，眼神黯淡 |
| 惊魂未定 | 双眼睁大，面部紧绷，嘴唇后缩 |
| 疲惫失神 | 眉眼下沉，面部失去张力，眼神空洞 |

## 9. 数据模型与生成链路

### 9.1 portraitTexture

```ts
type PortraitTextureSettings = {
  personSceneFusion: 'light' | 'natural' | 'deep'
  lightingFusion: 'soft' | 'natural' | 'atmosphere'
  skin: 'clear' | 'natural' | 'real'
  texture: 'soft' | 'natural' | 'grain'
  sharpness: 'soft' | 'standard' | 'high'
}
```

存在节点参数或 metadata，生成时由主进程拼 prompt。

### 9.2 emotionEdit

```ts
type EmotionEdit = {
  sourceNodeId: string
  characterName: string
  presetId: string
  intimacy: number
  arousal: number
  label: string
  faceBox: { x: number; y: number; width: number; height: number }
  sourceWidth: number
  sourceHeight: number
  fullImage: true
}
```

存在结果节点 metadata，重试时重建 mask 和 prompt。

### 9.3 生成链路

**人像质感：**

```text
节点 portraitTexture
  → 主进程 buildPortraitTexturePrompt
  → 图片生成
  → 新节点
```

**表情：**

```text
人脸检测 / 手动框选 → faceBox
  → 5×5 → preset
  → 全图椭圆羽化 mask
  → 主进程 prompt + mask + 原图
  → 模型原生 mask 或降级
  → 新节点 metadata.emotionEdit
```

### 9.4 蒙版策略

按模型能力分三条路径：

1. **A 路径：模型支持 mask**
   - 在「设置 → 模型与运行时 → 编辑供应商 → 模型配置 → 图生图」勾选「蒙版」，保存后写入 `features: ['mask']`。
   - 传原图 + `refs.mask` + prompt。
   - 工程侧保证只改目标人脸。
   - 模型选择器正常显示。
2. **D 路径：模型不支持 mask，但支持多图参考**
   - 传原图 + 当前角色的人脸裁剪图 + bbox + prompt，采用 LibTV 式约束。
   - 不做本地融合；模型可能改到其他人脸或背景。
   - 模型选择器显示 10px 标签「严格度较低」。
   - 面板底部常驻提示「当前模型不支持蒙版，可能影响其他人脸」。
3. **禁用：模型只支持单图参考**
   - 模型选择器置灰，原因「需要支持多图参考或蒙版的模型」。
   - 如果当前节点模型属于这一类，打开面板仍显示人脸和情绪盘，但生成按钮禁用，底部提示换模型。
   - 不提供整图编辑降级。

mask 生成在渲染进程 canvas 完成：全图白底，人脸位置椭圆 `destination-out` 挖空，边缘径向羽化。D 路径不生成 mask，只裁剪人脸参考图。

### 9.5 结果节点

- 人像质感：`原图 · 人像质感`。
- 表情：`角色1 · 淡然自若`。
- 新建节点并连线，不覆盖原图。
- 生成中显示 loading，失败显示错误，可重试。

## 10. 组件与文件规划

### 10.1 新增

| 文件 | 作用 |
|---|---|
| `src/renderer/src/canvas/shared/NodeEditOverlayShell.tsx` | 必做：抽出节点矩形同步、工具栏、视口避让、面板定位；先接入人像质感，再迁移图层分离、主体编辑、图层编辑和 15 个 `Inline*Editor` |
| `src/renderer/src/canvas/portrait/PortraitOverlay.tsx` | 人像质感覆盖层 |
| `src/renderer/src/canvas/portrait/PortraitPanel.tsx` | 五组三档 + 模型/规格 + 生成 |
| `src/renderer/src/canvas/portrait/portrait-texture.ts` | 五组常量、默认值、prompt 构建 |
| `src/renderer/src/canvas/emotion/EmotionOverlay.tsx` | 情绪覆盖层 |
| `src/renderer/src/canvas/emotion/EmotionPanel.tsx` | 角色 chips + 3D + 5×5 + 生成 |
| `src/renderer/src/canvas/emotion/EmotionPad.tsx` | 5×5 点阵 |
| `src/renderer/src/canvas/emotion/EmotionHeadPreview.tsx` | 实时 3D 头像，原生 three + `facecap.glb` |
| `src/renderer/src/canvas/emotion/FaceBoxLayer.tsx` | 人脸框 + 手动框选 |
| `src/renderer/src/canvas/emotion/emotion-presets.ts` | LibTV 的 25 个情绪、坐标、prompt |
| `src/renderer/src/canvas/emotion/face-detector.worker.ts` | MediaPipe BlazeFace 本地人脸检测 |

### 10.2 改造

| 文件 | 改动 |
|---|---|
| `src/renderer/src/canvas/nodes/NodeToolbar.tsx` | 挂载 `PortraitOverlay` + `EmotionOverlay`；portrait 入口改为打开覆盖层 |
| `src/renderer/src/stores/ui.ts` | 把 `layerSplitActive` 扩展为 `activeNodeEditor`，覆盖 `layer-split` / `portrait` / `emotion` |
| `src/renderer/src/canvas/nodes/NodeInlineEditorHost.tsx` + 15 个 `Inline*Editor` | 迁移到 `NodeEditOverlayShell`，保留各自业务逻辑 |
| `src/renderer/src/canvas/nodes/LayerSplitOverlay.tsx` | 迁移到壳，保留框选/模型/提交逻辑 |
| `src/renderer/src/canvas/nodes/SubjectEditOverlay.tsx`、`LayerEditorOverlay.tsx` | 迁移到壳，保留各自业务 |
| `src/renderer/src/canvas/PromptBar.tsx` | `activeNodeEditor` 非空时隐藏 |
| `src/renderer/src/canvas/nodes/CineNodeView.tsx` | 编辑期间隐藏普通节点 chrome |
| `src/renderer/src/canvas/nodes/InlinePanelEditor.tsx` | 移除 portrait 分支，只保留 color-grade |
| `src/shared/node-operation-specs.ts` | portrait 从三档改为五组；emotion 标记为不开放 Agent |
| `src/renderer/src/canvas/nodes/inline-generation.ts` | 支持 `portraitTexture` / `emotionEdit` metadata 和多图参考 |
| `docs/ui-spec.md` | 新增两套覆盖层规格 |
| `docs/code-map/10-ui.md` | 更新 UI 地图 |
| `docs/code-map/08-capabilities.md` | 更新能力状态 |
| `docs/code-map/11-feature-index.md` | 增加关键词索引 |

## 11. Agent 能力

已确认：

- **portrait 开放给 Agent**：在 `src/main/agent/tools/` 登记，补 `mcp` 元数据和 handler；参数为五组枚举 + 模型/比例/分辨率/张数。
- **emotion 不开放**：在 `agent-coverage-exempt.json` 写明理由。

emotion 豁免理由：

> 表情调整依赖人脸框和 5×5 情绪坐标，需要视觉上下文和人工确认；当前 Agent 工具无法稳定表达目标人脸和情绪强度，先作为界面能力保留。

## 12. 验收

### 12.1 视觉

- 两个覆盖层的顶部工具栏位置、高度、圆角、阴影完全一致。
- 两个下方面板的宽度、圆角、内边距、底部按钮位置完全一致。
- 深色/浅色主题对比度正常。
- 人脸框在浅色图片、深色图片上都可见。
- 3D 头像的灰色材质、灯光、背景与面板融合。
- 5×5 点阵的轴标签、选中态、拖动圆环清楚。
- 窄窗口 1280px / 1024px 下面板不溢出，3D 头像可缩小或隐藏。
- 所有颜色、圆角、阴影走 tokens。

### 12.2 交互

- 打开任一覆盖层时，PromptBar 和普通节点工具栏隐藏。
- 两个覆盖层互斥，切换节点自动关闭。
- 人像质感五组切换、恢复默认、生成、失败重试。
- 表情自动检测 + 手动框选 + 多人脸切换 + 删除 + 撤销。
- 5×5 点击/拖动/方向键都能选。
- 3D 头像随情绪实时变化。
- 模型选择器：A 路径正常；D 路径带「严格度较低」标签；单图模型置灰并显示原因。
- 当前模型不可用时，生成按钮禁用，底部提示换模型；面板仍可打开查看人脸和情绪盘。
- 生成后关闭覆盖层，结果节点 loading；结果节点独立，不自动打组。
- 失败保留 `emotionEdit` / `portraitTexture`，重试不丢配置。
- Esc 关闭，视口恢复。

### 12.3 工程

- `corepack pnpm typecheck`
- `corepack pnpm test`
- `corepack pnpm check:ui`
- `corepack pnpm check:docs`
- `corepack pnpm check:agent-coverage`
- 真实模型跑一遍：人像质感五组、情绪单人、情绪多人、手动框选。

## 13. 风险与未确认

### 13.1 3D 渲染

- `three ^0.187.0` 已有，不引入 `@react-three/fiber`；用原生 three 渲染。
- `facecap.glb` 体积、加载时间、GPU 兼容性需要实测。
- 用 `frameloop="demand"`、`dpr=[1, 1.5]`，只在情绪变化时渲染；关闭面板卸载 Canvas。
- 如果性能不可接受，降级为预渲染 25 帧。

### 13.2 人脸检测

- 已确认引入 MediaPipe Tasks Vision + BlazeFace（Apache-2.0），渲染进程 Worker。
- 检测模型文件随包分发，注意许可和包体积。
- 检测失败必须能回退手动框选。

### 13.3 模型 mask

- A 路径：支持 mask 的模型，传 `refs.mask`，工程侧保证只改目标人脸。
- D 路径：不支持 mask 但支持多图参考，传原图 + 人脸裁剪图 + bbox + prompt；不做本地融合，UI 提示「严格度较低」。
- 单图模型禁用情绪调节，提示换模型。
- `http-template` 适配器不声明 mask，按能力交集判断，不能只看模型 `features`。

### 13.4 旧三档菜单

- `strength` 没有持久化，不存在数据迁移。
- 删除 `node-operations.ts` 的三档菜单和 `InlinePanelEditor` 的 portrait 分支。
- 旧节点打开时使用五组默认值。

### 13.5 性能

- 覆盖层打开时会调整视口，避免面板出屏；需要确认与用户手动平移不冲突。
- 3D 头像只在情绪变化时渲染，关闭面板卸载。
- 大图人脸框坐标换算需要按显示尺寸缩放，避免偏移。

### 13.6 未确认

- 实时 3D 头像的 blendshape 权重需要美术调；`facecap.glb` 的视觉风格是否需要替换待定。
- 人像质感五组 prompt 在不同模型上的效果需要真实 Key 验证。
- D 路径（人脸裁剪图 + bbox + prompt）只改目标人脸的成功率需要多模型对比。
- 多人脸上限 4 个是否足够，需要根据实际 UI 宽度确认。
- MediaPipe 模型文件的最终体积与分发许可需要确认。

## 14. 实施顺序

全量一次交付，内部按以下顺序推进：

1. **统一 shell**：抽 `NodeEditOverlayShell`（矩形同步、工具栏、视口避让、面板定位）。
2. **人像质感样板**：接入新壳，五组参数 + 模型/规格 + 生成，替换旧强度滑杆；删除旧三档菜单。
3. **情绪覆盖层骨架**：顶部工具栏、图片原位、角色 chips、下方面板。
4. **人脸框与手动框选**：复用图层分离的框/把手/遮罩；MediaPipe 检测。
5. **5×5 情绪盘 + 实时 3D 头像**：LibTV 文案、原生 three、`facecap.glb`。
6. **情绪生成链路**：A/D/禁用三条路径、prompt、metadata、重试。
7. **迁移存量编辑器**：图层分离、主体编辑、图层编辑、15 个 `Inline*Editor`。
8. **全量验收与文档**：ui-spec、code-map、capabilities、agent-coverage、真实模型验收。

## 15. 实施进度（2026-11-29）

已完成：

- `NodeEditOverlayShell` 建立，支持 `cardRef` 和直接传入 `rect` 两种定位方式。
- 人像质感五组三档覆盖层，旧三档菜单和强度滑杆已删除。
- 表情调整：5×5 情绪盘、LibTV 文案、MediaPipe BlazeFace、本地 3D 头像、A/D 双路径、`emotionEdit` metadata。
- 已迁移到壳：图层分离、光影校正、扩图、宫格切分、蒙版重绘/擦除/元素编辑、深度动作捕捉、片段截取、打光/多角度、裁剪/框选抠图/去字幕/画面裁切、主体编辑。
- 全量测试 905 项通过；`typecheck`、`check:ui`、`check:docs` 通过。

保留例外：

- `LayerEditorOverlay` 仍是节点内图层拖动/缩放/旋转，不套覆盖层壳；它的交互绑定在图层预览上，强行套壳会改变拖动语义。
- `SubjectEditOverlay` 的视频播放器和主体框选保留在 `VideoPlayer` 上，只有工具栏和面板接入壳。
