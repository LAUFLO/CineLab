import fs from "node:fs";
import path from "node:path";

const root = "src/renderer/src";
const uiDirectory = `${path.join(root, "components", "ui")}${path.sep}`;
const baselinePath = path.join("scripts", "ui-baseline.json");

/**
 * 浮层表面只在 components/ui 内定义：
 * - 菜单/浮层：Popover / Menu / Select
 * - 对话框：Dialog（DIALOG_PANEL）
 * - 大面板/窗口：shadow-float
 *
 * 2026-12-19 增强：控件高度统一校验（桌面 28px / 移动 32px，禁止业务代码覆盖高度或父级强制高度）
 * 与跨端硬编码颜色校验。历史存量走 scripts/ui-baseline.json（按 文件+规则 计数），
 * 新文件 / 新增违规为 0 容忍；可用 `node scripts/check-ui.mjs --write-baseline` 在清理后刷新基线。
 */

function walk(directory, extensions) {
  const result = [];
  if (!fs.existsSync(directory)) return result;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      result.push(...walk(full, extensions));
    } else {
      if (entry.name.includes(".test.") || entry.name.includes(".spec.")) continue;
      if (extensions.some((ext) => entry.name.endsWith(ext))) result.push(full);
    }
  }
  return result;
}

const CONTROL_COMPONENTS =
  "Button|IconButton|Input|Select|NativeSelect|Textarea|InputGroup";
const FORCED_CONTROL_HEIGHT_RE =
  /\[&[^\]]*(?:button|input|select|textarea|\[role)[^\]]*\]:!?h-(?:\[[^\]]+\]|\d)/;
// 圆角 token 扫描：裸 rounded(4px)、sm/lg/xl/2xl/3xl、方向变体与 >3px 任意值都拦截
const ROUNDING_TOKEN_RE =
  /(?:^|[\s"'`])((?:[^:\s"'`]+:)*!?rounded(?:-[^\s"'`]+)?)(?=[\s"'`]|$)/g;
const ROUNDING_ALLOWED = new Set(["md", "card", "panel", "full", "pill", "none"]);

function isAllowedRoundingToken(token) {
  const core = token.replace(/^(?:[^:\s"'`]+:)*!?/, "");
  const match = /^rounded(?:-(?:t|b|l|r|s|e|tl|tr|bl|br|se|sw|ne|nw))?(?:-(.+))?$/.exec(core);
  if (!match) return true;
  const suffix = match[1] ?? null;
  if (!suffix) return false;
  if (ROUNDING_ALLOWED.has(suffix)) return true;
  const arb = /^\[(?:(\d+(?:\.\d+)?)px|inherit|var\([^\]]+\))\]$/.exec(suffix);
  if (!arb) return false;
  return arb[1] === undefined || Number(arb[1]) <= 3;
}

function scanRoundingLines(lines, relative) {
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (
      !trimmed ||
      trimmed.startsWith("//") ||
      trimmed.startsWith("/*") ||
      trimmed.startsWith("*")
    ) {
      return;
    }
    const offending = [];
    for (const match of line.matchAll(ROUNDING_TOKEN_RE)) {
      if (!isAllowedRoundingToken(match[1])) offending.push(match[1]);
    }
    if (offending.length === 0) return;
    violations.push({
      file: relative,
      line: index + 1,
      rule: "rounding",
      message: `圆角只用 rounded-md / rounded-card / rounded-panel（圆点/胶囊用 rounded-full / pill）；1-3px 仅限细线，禁止裸 rounded(4px)、sm/lg/xl/方向大圆角或 >3px 任意值（${offending.slice(0, 3).join(" ")}）`
    });
  });
}

const CSS_RADIUS_ALLOWED_PX = new Set([0, 1, 2, 3, 8, 12, 16, 999]);

function isAllowedCssRadius(raw) {
  const value = raw.replace(/!important/g, "").trim();
  if (/var\(/.test(value)) return true;
  if (value === "0" || value === "inherit") return true;
  const px = [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  const pct = [...value.matchAll(/(\d+(?:\.\d+)?)%/g)].map((m) => Number(m[1]));
  if (px.some((n) => !CSS_RADIUS_ALLOWED_PX.has(n))) return false;
  if (pct.some((n) => n !== 50 && n !== 100)) return false;
  const stripped = value
    .replace(/(\d+(?:\.\d+)?)(?:px|%)/g, "")
    .replace(/(\/|,|\s)+/g, "")
    .trim();
  return stripped === "";
}

function scanCssRadiusAndLayers(file, relative) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (
      !trimmed ||
      trimmed.startsWith("//") ||
      trimmed.startsWith("/*") ||
      trimmed.startsWith("*")
    ) {
      return;
    }
    for (const match of line.matchAll(/border(?:-[a-z]+)*-radius\s*:\s*([^;]+);/g)) {
      if (isAllowedCssRadius(match[1])) continue;
      violations.push({
        file: relative,
        line: index + 1,
        rule: "css-radius",
        message: `CSS 圆角只用 8 / 12 / 16px（999px / 50% 圆点，1-3px 仅细线）：${match[1].trim().slice(0, 60)}`
      });
    }
    for (const match of line.matchAll(/z-index\s*:\s*([^;!]+)/g)) {
      const value = match[1].trim();
      if (!/^\d+$/.test(value) || Number(value) < 20) continue;
      violations.push({
        file: relative,
        line: index + 1,
        rule: "css-layer-z-index",
        message:
          "CSS 中 ≥20 的层级禁止散落硬编码；请使用 --cm-layer-* / --adm-layer-* / --layer-* 等层级 token"
      });
    }
  });
}
const HEIGHT_CLASS_RE = /^(?:[^:\s]+:)*!?(?:h|size)-(?!full$|auto$|px$).+/;
const HEX_COLOR_RE = /#[0-9a-fA-F]{3,8}\b/;
const COLOR_FN_RE = /\b(?:rgba?|hsla?)\(/;
const NAMED_COLOR_RE =
  /(?<![-\w])!?(?:bg|text|border|from|via|to|ring|fill|stroke|decoration|outline|shadow)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:\/\d+)?\b/;

const violations = [];
let tsxFileCount = 0;

function collectControlHeightViolations(file, content) {
  const tagRe = new RegExp(`<(${CONTROL_COMPONENTS})\\b[\\s\\S]*?>`, "g");
  let match;
  while ((match = tagRe.exec(content))) {
    const tag = match[0];
    // unstyled 是 Button/IconButton 的受控逃生口（色点、圆点、卡片等自定义外观）
    if (/\bunstyled\b/.test(tag)) continue;
    // checkbox/radio/range/color/file 不是 28px 文本控件，尺寸由原生语义与标签布局决定
    if (
      match[1] === "Input" &&
      /\btype="(?:checkbox|radio|range|color|file)"/.test(tag)
    ) {
      continue;
    }
    const classIndex = tag.search(/\bclassName=/);
    if (classIndex < 0) continue;
    const rest = tag.slice(classIndex);
    const attr =
      rest.match(/className="([^"]*)"/) ??
      rest.match(/className=\{`([^`]*)`\}|className=\{'([^']*)'\}/);
    const cls = attr?.[1] ?? attr?.[2] ?? attr?.[3] ?? "";
    if (!cls) continue;
    const offending = cls
      .split(/\s+/)
      .filter((token) => HEIGHT_CLASS_RE.test(token));
    if (offending.length === 0) continue;
    const line = content.slice(0, match.index).split("\n").length;
    violations.push({
      file,
      line,
      rule: "control-height",
      message: `控件高度禁止用 class 覆盖（${offending.slice(0, 3).join(" ")}${offending.length > 3 ? " …" : ""}）；请用 size 属性与统一 28px 桌面 / 32px 移动基准`
    });
  }
}

const H_DIVIDER_TOKEN =
  /(?:^|[\s"'`])(!?(?:[^:\s"'`]+:)*!?(?:border-[bt](?:-[^\s"'`]+)?|divide-y(?:-[^\s"'`]+)?))(?=[\s"'`]|$)/g;

function scanHorizontalDividersInLines(lines, relative, skipComments) {
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (
      skipComments &&
      (trimmed.startsWith("//") ||
        trimmed.startsWith("/*") ||
        trimmed.startsWith("*"))
    ) {
      return;
    }
    const allowed =
      line.includes("ui-allow: horizontal-divider") ||
      (index > 0 && lines[index - 1].includes("ui-allow: horizontal-divider"));
    if (allowed) return;
    const offending = [];
    for (const match of line.matchAll(H_DIVIDER_TOKEN)) {
      const token = match[1];
      // border-b-0 / border-t-0 / divide-y-0 是显式清零重置，不画线
      if (/-0$/.test(token)) continue;
      offending.push(token);
    }
    const manualDivider =
      /\bh-px\b/.test(line) && /\bbg-(?:divider|border)\b/.test(line);
    if (offending.length === 0 && !manualDivider) return;
    violations.push({
      file: relative,
      line: index + 1,
      rule: "horizontal-divider",
      message:
        "禁止用 border-b / border-t / divide-y / 手写 h-px bg-divider 画分组横线；请改用留白、圆角分组、底色层次或悬停填充（网格/刻度等功能线请用内联样式或 SVG，并用 ui-allow: horizontal-divider 注释说明）"
    });
  });
}

function scanCssHorizontalDividers(file, relative) {
  const content = fs.readFileSync(file, "utf8");
  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (
      trimmed.startsWith("/*") ||
      trimmed.startsWith("*") ||
      trimmed.startsWith("//")
    ) {
      return;
    }
    const allowed =
      line.includes("ui-allow: horizontal-divider") ||
      (index > 0 && lines[index - 1].includes("ui-allow: horizontal-divider"));
    if (allowed) return;
    if (/border-(?:top|bottom)\s*:(?!\s*0(?:\D|$))/.test(line)) {
      violations.push({
        file: relative,
        line: index + 1,
        rule: "horizontal-divider",
        message:
          "禁止用 border-top / border-bottom 画分组横线；请改用留白、圆角分组、底色层次或悬停填充（功能线用内联样式/SVG，并可用 ui-allow: horizontal-divider 注释说明）"
      });
    }
  });
}

function scanTsx(file, relative, isUiPrimitive) {
  const content = fs.readFileSync(file, "utf8");
  const lines = content.split(/\r?\n/);

  if (!isUiPrimitive) collectControlHeightViolations(relative, content);
  scanHorizontalDividersInLines(lines, relative, true);
  scanRoundingLines(lines, relative);

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const report = (rule, message) => {
      violations.push({ file: relative, line: lineNumber, rule, message });
    };

    for (const match of line.matchAll(/(^|[^\w-])!?z-\[(\d+)\]/g)) {
      if (Number(match[2]) >= 20) {
        report(
          "layer-z-index",
          "浮层层级禁止硬编码 z-[≥20]；请用 components/ui 的 LAYER / useLayerStackZ（同 stacking context 内 ≤15 的局部微层可保留）"
        );
      }
    }

    if (isUiPrimitive) return;

    if (FORCED_CONTROL_HEIGHT_RE.test(line)) {
      report(
        "forced-control-height",
        "禁止用父级选择器（如 [&_button...]:h-*）强制修改控件高度；请调整控件自身的 size / 统一基准"
      );
    }

    if (/<(select|button|input|textarea)\b/.test(line)) {
      report(
        "native-control",
        "业务代码禁止原生控件；请用 Button / Input / Textarea / NativeSelect"
      );
    }

    if (line.includes("shadow-menu") && /\bbg-surface\b(?!-)/.test(line)) {
      report("popover-surface", "shadow-menu 浮层请用 bg-surface-raised");
    }

    if (line.includes("shadow-menu")) {
      report(
        "self-made-popover",
        "浮层请用 Popover / Menu / Dialog；不要自建 shadow-menu"
      );
    }

    if (
      line.includes("fixed inset-0") &&
      (line.includes("bg-black/") || line.includes("bg-[color-mix"))
    ) {
      report("overlay", "遮罩统一用 bg-overlay，禁止自调遮罩色");
    }
  });
}

function scanColors(file, relative) {
  const content = fs.readFileSync(file, "utf8");
  const lines = content.split(/\r?\n/);
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const lineNumber = index + 1;
    const isComment =
      trimmed.startsWith("//") ||
      trimmed.startsWith("/*") ||
      trimmed.startsWith("*");
    if (isComment) return;
    const report = (rule, message) => {
      violations.push({ file: relative, line: lineNumber, rule, message });
    };
    if (HEX_COLOR_RE.test(line) || COLOR_FN_RE.test(line)) {
      report(
        "hardcoded-color",
        "禁止硬编码颜色字面量（hex / rgb / hsl）；请用 tokens.css 的语义变量或 --ctl-* 控件 token"
      );
    }
    if (NAMED_COLOR_RE.test(line)) {
      report(
        "named-color",
        "禁止使用 Tailwind 原生色名（如 text-white / bg-black）；请用语义色 token（text-fg / bg-surface 等）"
      );
    }
  });
}

// 1) 渲染端业务 tsx：结构规则 + 控件高度规则 + 颜色规则（styles/ 目录由 tokens 管理，跳过颜色扫描）
const tsxFiles = walk(root, [".tsx"]);
tsxFileCount = tsxFiles.length;
for (const file of tsxFiles) {
  const isUiPrimitive = file.startsWith(uiDirectory);
  const relative = file.slice(root.length + 1).replace(/\\/g, "/");
  scanTsx(file, relative, isUiPrimitive);
  if (relative.startsWith("styles/")) continue;
  scanColors(file, relative);
}

// 2) 管理端 / 移动端 / 服务端的 ts/tsx/css：颜色规则 + 强制控件高度
for (const extraDir of ["src/admin", "src/mobile-web", "src/server"]) {
  for (const file of walk(extraDir, [".ts", ".tsx", ".css"])) {
    const relative = file.replace(/\\/g, "/");
    scanColors(file, relative);
    if (file.endsWith(".css") || file.endsWith(".ts")) {
      scanCssHorizontalDividers(file, relative);
      scanCssRadiusAndLayers(file, relative);
    }
    if (file.endsWith(".tsx")) {
      const content = fs.readFileSync(file, "utf8");
      const lines = content.split(/\r?\n/);
      scanHorizontalDividersInLines(lines, relative, true);
      scanRoundingLines(lines, relative);
      const isAdminUiPrimitive =
        relative.replace(/\\/g, "/") === "src/admin/components/ui.tsx";
      lines.forEach((line, index) => {
        const trimmed = line.trim();
        const isComment =
          trimmed.startsWith("//") ||
          trimmed.startsWith("/*") ||
          trimmed.startsWith("*");
        if (
          !isAdminUiPrimitive &&
          !isComment &&
          /<(select|button|input|textarea)\b/.test(line)
        ) {
          violations.push({
            file: relative,
            line: index + 1,
            rule: "native-control",
            message:
              "业务代码禁止原生控件；请用 Button / Input / Textarea / NativeSelect（或管理端 components/ui 封装）"
          });
        }
        if (FORCED_CONTROL_HEIGHT_RE.test(line)) {
          violations.push({
            file: relative,
            line: index + 1,
            rule: "forced-control-height",
            message:
              "禁止用父级选择器强制修改控件高度；请调整控件自身的 size / 统一基准"
          });
        }
      });
    }
  }
}
for (const file of walk(root, [".css"])) {
  const relative = file.slice(root.length + 1).replace(/\\/g, "/");
  if (relative.startsWith("styles/")) continue; // tokens.css / infrastructure.css 是主题与基础设施层
  scanColors(file, relative);
  scanCssHorizontalDividers(file, relative);
  scanCssRadiusAndLayers(file, relative);
}
// 渲染端主题/基础设施 CSS 也校验圆角与层级 token（颜色仍由 tokens.css 统一维护）
for (const file of walk(path.join(root, "styles"), [".css"])) {
  const relative = file.slice(root.length + 1).replace(/\\/g, "/");
  scanCssRadiusAndLayers(file, relative);
}

const grouped = new Map();
for (const violation of violations) {
  const key = `${violation.file}::${violation.rule}`;
  const list = grouped.get(key) ?? [];
  list.push(violation);
  grouped.set(key, list);
}

const writeBaseline = process.argv.includes("--write-baseline");
if (writeBaseline) {
  const baseline = {};
  const sortedFiles = [...new Set(violations.map((v) => v.file))].sort();
  for (const file of sortedFiles) {
    const counts = {};
    for (const [key, list] of grouped) {
      const [groupFile, rule] = key.split("::");
      if (groupFile !== file) continue;
      counts[rule] = list.length;
    }
    baseline[file] = counts;
  }
  fs.writeFileSync(
    baselinePath,
    `${JSON.stringify(baseline, null, 2)}\n`,
    "utf8"
  );
  console.log(
    `[check-ui] 已写入基线 ${baselinePath}：${violations.length} 处存量（${sortedFiles.length} 个文件）`
  );
  process.exit(0);
}

const baseline = fs.existsSync(baselinePath)
  ? JSON.parse(fs.readFileSync(baselinePath, "utf8"))
  : {};
const failures = [];
let legacyCount = 0;
for (const [key, list] of grouped) {
  const [file, rule] = key.split("::");
  const allowed = baseline[file]?.[rule] ?? 0;
  legacyCount += Math.min(allowed, list.length);
  if (list.length <= allowed) continue;
  const fileHasBaseline = Boolean(baseline[file]);
  const excess = list.slice(allowed);
  if (!fileHasBaseline || allowed === 0) {
    failures.push(...excess);
  } else {
    // 老文件新增违规：聚合为一条，避免历史存量刷屏
    const first = excess[0];
    failures.push({
      file,
      line: first.line,
      rule,
      message: `规则 ${rule} 新增 ${list.length - allowed} 处（基线允许 ${allowed} 处，当前 ${list.length} 处）；请用统一组件/尺寸/token 修正，例如第 ${first.line} 行：${first.message}`
    });
  }
}

if (failures.length === 0) {
  console.log(
    `[check-ui] 通过：${tsxFileCount - walk(uiDirectory, [".tsx"]).length} 个业务 tsx，无新增违规（存量基线 ${legacyCount} 处）`
  );
  process.exit(0);
}

console.error(`[check-ui] 发现 ${failures.length} 处新增/超基线违规：`);
for (const failure of failures) {
  console.error(
    `- ${failure.file}:${failure.line} [${failure.rule}] ${failure.message}`
  );
}
process.exit(1);
