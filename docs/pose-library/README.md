# 动作姿势库资源

本目录是 CineLab 内置的动作姿势参考图库，随应用分发。

## 来源与许可

- 图片来源：[wquguru/shisei](https://github.com/wquguru/shisei) 的 `images/line/` 线稿。
- 图片与 Shisei 自有数据采用 **CC0 1.0**，可复制、修改、再分发，包括商业用途，无需署名。完整许可见 [LICENSE-images](LICENSE-images)。
- 代码与文档为 Apache-2.0；本目录只使用图片和 `desc_en` 数据。
- 姿势目录（选题、编号、名称、分类）来自上游 ai-pose-gallery，**不在 CC0 范围**。本库没有使用这些名称/编号/分类；中文名和英文名由 CineLab 根据 Shisei 的 `desc_en` 生成。

## 内容

- 系列：`std`（全身标准）、`upper`（上半身）、`sexy`（性感）。
- 排除：`duo`（双人）。
- 规模：231 个姿势组，1,011 个视角。
- 规格：`images/` 900×1200 WebP 线稿；`covers/` 300×400 WebP 封面。

视角映射：

| Shisei | CineLab |
|---|---|
| `front` | 正面 |
| `diag` | 斜侧 |
| `side` | 侧面 |
| `above` | 俯视 |
| `below` | 仰视 |

## 名称

- 中文名、英文名均由 `data/catalog.json` 的 `desc_en` 生成。
- 不使用 Shisei 的 `name_cn` / `name_jp` / `class_cn` / `class_jp` / `orig_id`。
- 手工校对结果保存在 [name-overrides.json](name-overrides.json)，导入脚本会优先使用；当前 231 条名称全部为可读名称，无编号兜底。
- 生成中间结果见 [names-draft.json](names-draft.json)，可继续人工校对。

## 重新生成

1. 下载 Shisei Release `shisei-all-v0.4.1.zip` 并解压；
2. 从 Shisei 仓库获取 `data/catalog.json`；
3. 准备 Python 3 + Pillow；
4. 运行：

```bash
python scripts/import-shisei-poses.py \
  --source <shisei-extract-dir> \
  --catalog <catalog.json> \
  --out docs/pose-library
```

脚本会重新生成 `poses.json`、`images/`、`covers/` 和 `names-draft.json`。

## 内容提示

本库包含暗示性人偶线稿（`sexy` 系列），仅用于个人创作、人体动态研究和合法艺术创作。请遵守当地法律，不要用于真人、未成年人或露骨内容。

## 版权

图片版权归 Shisei 作者所有，并以 CC0 1.0 放弃权利。CineLab 不对图片主张额外权利。若原作者提出异议，将从后续版本移除。
