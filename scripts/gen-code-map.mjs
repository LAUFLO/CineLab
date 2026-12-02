import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const check = process.argv.includes('--check')
const audit = process.argv.includes('--audit')
const errors = []
const SOURCE_RE = /\.(ts|tsx)$/

const MODULES = JSON.parse(
  readFileSync(join(root, 'scripts/code-map-modules.json'), 'utf8')
)


function normalize(path) {
  return path.replace(/\\/g, '/')
}

function walk(path) {
  const absolute = join(root, path)
  if (!existsSync(absolute)) return []
  const stat = statSync(absolute)
  if (stat.isFile()) return SOURCE_RE.test(path) ? [normalize(path)] : []
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const child = normalize(join(path, entry.name))
    if (entry.name === 'node_modules' || entry.name === 'dist') return []
    if (entry.name === '__tests__') return []
    return walk(child)
  })
}

function linesOf(path) {
  return readFileSync(join(root, path), 'utf8').split(/\r?\n/).length
}

function moduleFiles(module) {
  const set = new Set()
  for (const dir of module.dirs ?? []) {
    for (const file of walk(dir)) set.add(file)
  }
  for (const file of module.files ?? []) {
    if (existsSync(join(root, file))) set.add(file)
  }
  return [...set].sort()
}

function exportsOf(path) {
  const text = readFileSync(join(root, path), 'utf8')
  const names = []
  const pattern =
    /^export\s+(?:async\s+)?(?:function|const|class|type|interface|enum)\s+([A-Za-z0-9_]+)/gm
  let match
  while ((match = pattern.exec(text))) names.push(match[1])
  return [...new Set(names)]
}

function replaceBlock(text, key, content) {
  const start = `<!-- AUTO:${key}:start -->`
  const end = `<!-- AUTO:${key}:end -->`
  const startIndex = text.indexOf(start)
  const endIndex = text.indexOf(end)
  if (startIndex < 0 || endIndex < 0 || endIndex < startIndex) {
    errors.push(`缺少 AUTO 区：${key}`)
    return text
  }
  return `${text.slice(0, startIndex + start.length)}\n${content}\n${text.slice(endIndex)}`
}

function buildFileTable(files) {
  if (!files.length) return '（无）'
  const rows = files.map((file) => `| \`${file}\` | ${linesOf(file)} |`)
  return ['| 文件 | 行数 |', '|---|---|', ...rows].join('\n')
}

function buildExportTable(files) {
  if (!files.length) return '（无）'
  const rows = []
  for (const file of files) {
    const names = exportsOf(file)
    if (!names.length) continue
    const shown = names.slice(0, 24)
    const suffix = names.length > shown.length ? ` …（共 ${names.length} 个）` : ''
    rows.push(`| \`${file}\` | ${shown.map((name) => `\`${name}\``).join('、')}${suffix} |`)
  }
  if (!rows.length) return '（无导出）'
  return ['| 文件 | 导出 |', '|---|---|', ...rows].join('\n')
}

function buildGenerated() {
  const scaleRows = MODULES.map((module) => {
    const files = moduleFiles(module)
    const lines = files.reduce((sum, file) => sum + linesOf(file), 0)
    const label = existsSync(join(root, module.file))
      ? `[${module.name}](./${module.file.split('/').pop()})`
      : `${module.name}（待创建）`
    return `| ${module.id} | ${label} | ${files.length} | ${lines} |`
  })

  const ipcPath = 'src/shared/ipc-contract.ts'
  const ipcRows = []
  if (existsSync(join(root, ipcPath))) {
    const text = readFileSync(join(root, ipcPath), 'utf8')
    const apiPattern = /export interface (\w+Api)\s*\{([\s\S]*?)\n\}/g
    let api
    while ((api = apiPattern.exec(text))) {
      const methods = [...api[2].matchAll(/^\s{2}(\w+)\(/gm)].map((m) => m[1])
      if (methods.length) ipcRows.push(`| \`${api[1]}\` | ${methods.map((m) => `\`${m}\``).join('、')} |`)
    }
  }

  const toolsDir = 'src/main/agent/tools'
  const toolRows = []
  if (existsSync(join(root, toolsDir))) {
    for (const file of readdirSync(join(root, toolsDir))
      .filter((name) => name.endsWith('.ts'))
      .sort()) {
      const text = readFileSync(join(root, toolsDir, file), 'utf8')
      const pattern = /id: '([^']+)',\s*\n\s*name: '([^']+)'/g
      let match
      while ((match = pattern.exec(text))) {
        const endBrace = text.indexOf('\n  },', match.index)
        const endArray = text.indexOf('\n  }\n]', match.index)
        const ends = [endBrace, endArray].filter((index) => index >= 0)
        const end = ends.length ? Math.min(...ends) : text.length
        const block = text.slice(match.index, end)
        toolRows.push(
          `| \`${match[2]}\` | \`${match[1]}\` | ${block.includes('requiresConfirm: true') ? '是' : ''} | ${block.includes('readOnly: true') ? '是' : ''} |`
        )
      }
    }
  }

  const nodeDir = 'src/renderer/src/canvas/nodes'
  const nodeRows = existsSync(join(root, nodeDir))
    ? readdirSync(join(root, nodeDir))
        .filter((name) => name.endsWith('.tsx'))
        .sort()
        .map((name) => `| \`${name}\` |`)
    : []

  const tests = []
  const collectTests = (dir) => {
    if (!existsSync(join(root, dir))) return
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue
      const child = normalize(join(dir, entry.name))
      if (entry.isDirectory()) collectTests(child)
      else if (/\.test\.(ts|tsx)$/.test(entry.name)) tests.push(child)
    }
  }
  collectTests('src')
  tests.sort()

  return `# 代码地图附录（自动生成）

> 由 \`scripts/gen-code-map.mjs\` 生成，不要手工修改。
> 更新：\`corepack pnpm map:code\`；校验：\`corepack pnpm check:code-map\`。

## 模块规模

| 编号 | 模块 | 文件 | 行数 |
|---|---|---|---|
${scaleRows.join('\n')}

> 只统计互斥归属的目录/文件；renderer 的节点组件统一归 01，其他模块在正文中引用。

## IPC 接口

| 接口 | 方法 |
|---|---|
${ipcRows.length ? ipcRows.join('\n') : '| （未解析到） | |'}

## Agent 工具

| 工具 | id | 需确认 | 只读 |
|---|---|---|---|
${toolRows.length ? toolRows.join('\n') : '| （未解析到） | | | |'}

## 节点组件

| 文件 |
|---|
${nodeRows.length ? nodeRows.join('\n') : '| （未解析到） |'}

## 测试清单

${tests.map((file) => `- \`${file}\``).join('\n')}
`
}

function updateModule(module, dryRun) {
  const path = join(root, module.file)
  if (!existsSync(path)) return false
  const files = moduleFiles(module)
  const original = readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
  let text = replaceBlock(original, 'files', buildFileTable(files))
  text = replaceBlock(text, 'exports', buildExportTable(files))
  if (dryRun) {
    if (text !== original) {
      errors.push(`${module.file} 的 AUTO 区不是最新，请运行 map:code`)
    }
    return true
  }
  if (text !== original) writeFileSync(path, text, 'utf8')
  return true
}

function updateGenerated(dryRun) {
  const path = join(root, 'docs/code-map/_generated.md')
  const next = buildGenerated()
  if (dryRun) {
    if (!existsSync(path)) {
      errors.push('缺少 docs/code-map/_generated.md')
      return
    }
    const current = readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
    if (current !== next) {
      errors.push('docs/code-map/_generated.md 不是最新，请运行 map:code')
    }
    return
  }
  writeFileSync(path, next, 'utf8')
}

function pathCovered(relativePath) {
  for (const module of MODULES) {
    for (const dir of module.dirs ?? []) {
      if (relativePath === dir || relativePath.startsWith(`${dir}/`)) return true
    }
    for (const file of module.files ?? []) {
      if (relativePath === file) return true
    }
  }
  return false
}

function auditCoverage() {
  const uncovered = []
  const scan = (directory) => {
    for (const entry of readdirSync(join(root, directory), {
      withFileTypes: true
    })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue
      if (entry.name === '__tests__') continue
      const relativePath = normalize(join(directory, entry.name))
      if (entry.isDirectory()) scan(relativePath)
      else if (/\.(ts|tsx|css)$/.test(entry.name) && !pathCovered(relativePath)) {
        uncovered.push(relativePath)
      }
    }
  }
  scan('src')
  if (uncovered.length) {
    errors.push(
      `未归属文件（请登记到 scripts/gen-code-map.mjs 的 MODULES）：\n${uncovered
        .map((file) => `  - ${file}`)
        .join('\n')}`
    )
  }
}

let touched = 0
if (!audit || check) {
  for (const module of MODULES) if (updateModule(module, check)) touched += 1
  updateGenerated(check)
}
if (check || audit) auditCoverage()

if (errors.length) {
  console.error('[code-map] 检查失败：')
  for (const error of errors) console.error(`- ${error}`)
  process.exit(1)
}

console.log(
  check
    ? `[code-map] 通过：${touched} 个模块地图与代码一致，文件覆盖完整`
    : audit
      ? `[code-map] 覆盖通过：src 下所有文件都已归属`
      : `[code-map] 已更新：${touched} 个模块地图（其余待创建）`
)
