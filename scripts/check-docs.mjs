import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'

const root = process.cwd()
const errors = []
const warnings = []
const pkgVersion = JSON.parse(read('package.json')).version

const CURRENT_DOCS = [
  'docs/README.md',
  'docs/architecture.md',
  'docs/ui-spec.md',
  'docs/models.md',
  'docs/backlog.md',
  'docs/branch-policy.md',
  'docs/agent-capabilities.md',
  'docs/mcp.md',
  'docs/team-server.md',
  'docs/server-deployment-sop.md'
]

const HISTORICAL_DOCS = []

const CODE_MAP_DOCS = [
  'docs/code-map/README.md',
  'docs/code-map/00-overview.md',
  'docs/code-map/01-canvas.md',
  'docs/code-map/02-generation.md',
  'docs/code-map/03-clip-studio.md',
  'docs/code-map/04-director-stage.md',
  'docs/code-map/05-film-study.md',
  'docs/code-map/06-agent.md',
  'docs/code-map/07-storage-ipc.md',
  'docs/code-map/08-capabilities.md',
  'docs/code-map/09-dev-workflow.md',
  'docs/code-map/10-ui.md',
  'docs/code-map/11-feature-index.md',
  'docs/code-map/12-i18n.md',
  'docs/code-map/_generated.md'
]

const PATH_PATTERN = /`((?:src|docs|scripts|resources|\.github)\/[^`\s]+)`/g

function read(path) {
  return readFileSync(join(root, path), 'utf8')
}

// 当前版本写入 package.json 的提交日期（按天比较），用于拦截「适用版本是新版、最后核对却停在旧版」。
function versionReleaseDay(version) {
  try {
    const output = execFileSync(
      'git',
      ['log', '-1', '--format=%ct', '-S', `"version": "${version}"`, '--', 'package.json'],
      { cwd: root, encoding: 'utf8' }
    ).trim()
    const ts = Number(output)
    return ts > 0 ? new Date(ts * 1000).toISOString().slice(0, 10) : ''
  } catch {
    return ''
  }
}

function walk(directory) {
  const absolute = join(root, directory)
  const entries = readdirSync(absolute, { withFileTypes: true })
  return entries.flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })
}

function stripFencedCode(text) {
  return text.replace(/```[\s\S]*?```/g, '')
}

function checkMeta() {
  for (const file of CURRENT_DOCS) {
    if (!existsSync(join(root, file))) {
      errors.push(`缺少现行文档：${file}`)
      continue
    }

    const text = read(file)
    const versionLine = text.match(/^适用版本[:：]\s*v?([^\s]+)/m)
    if (versionLine && versionLine[1] !== pkgVersion) {
      errors.push(`${file} 适用版本 ${versionLine[1]} 与 package.json ${pkgVersion} 不一致`)
    }
    if (!/^[ \t]*>?[ \t]*日期[:：]\s*\d{4}-\d{2}-\d{2}\s*$/m.test(text)) {
      errors.push(`${file} 缺少有效的「日期：YYYY-MM-DD」头`)
    }
    if (!/^[ \t]*>?[ \t]*状态[:：]\s*现行\s*$/m.test(text)) {
      errors.push(`${file} 状态必须为「现行」`)
    }
    if (!/^[ \t]*>?[ \t]*适用版本[:：]\s*v\d+\.\d+\.\d+\s*$/m.test(text)) {
      errors.push(`${file} 适用版本必须为「vX.Y.Z」`)
    }

    const verified = text.match(
      /^[ \t]*>?[ \t]*最后核对[:：]\s*(\d{4}-\d{2}-\d{2})\s*$/m
    )
    if (!verified) {
      errors.push(`${file} 缺少「最后核对：YYYY-MM-DD」头`)
    } else {
      const age = (Date.now() - Date.parse(`${verified[1]}T00:00:00Z`)) / 86400000
      if (age > 30) warnings.push(`${file} 最后核对已超过 30 天`)
      const created = text.match(
        /^[ \t]*>?[ \t]*日期[:：]\s*(\d{4}-\d{2}-\d{2})\s*$/m
      )
      if (created && created[1] > verified[1]) {
        errors.push(`${file} 日期 ${created[1]} 晚于最后核对 ${verified[1]}`)
      }
      const released = versionReleaseDay(pkgVersion)
      if (released && verified[1] < released) {
        errors.push(
          `${file} 最后核对 ${verified[1]} 早于适用版本 ${pkgVersion} 的发布日期 ${released}`
        )
      }
    }
  }
}

function checkHistoricalDocs() {
  for (const file of HISTORICAL_DOCS) {
    if (!existsSync(join(root, file))) {
      errors.push(`缺少历史文档：${file}`)
      continue
    }
    if (!/^[ \t]*>?[ \t]*状态[:：]\s*历史/m.test(read(file))) {
      errors.push(`${file} 必须标记为「状态：历史」`)
    }
  }
}

function checkLinks() {
  const files = [
    'README.md',
    'AGENTS.md',
    ...walk('docs')
      .filter((file) => file.endsWith('.md'))
      .filter((file) => !file.endsWith('-plan.md') && !file.split(/[\\/]/).includes('archive'))
  ]

  for (const file of files) {
    const text = stripFencedCode(read(file))
    const pattern = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
    let match
    while ((match = pattern.exec(text))) {
      let target = match[1].trim()
      if (!target) continue
      if (/^(https?:|mailto:|tel:|#)/i.test(target)) continue
      if (/(^|\/)archive\//.test(target) || /-plan\.md$/.test(target)) {
        errors.push(`${file} 引用了不入库的方案文档：${target}`)
        continue
      }
      if (target.startsWith('<') && target.endsWith('>')) {
        target = target.slice(1, -1)
      }
      target = target.split('#')[0]
      if (!target) continue
      const absolute = resolve(dirname(join(root, file)), target)
      if (!existsSync(absolute)) {
        errors.push(`${file} 链接不存在：${match[1]}`)
      }
    }
  }
}

function checkIndex() {
  const index = read('docs/README.md')
  const docs = walk('docs')
    .filter((file) => file.endsWith('.md'))
    .filter((file) => !file.endsWith('-plan.md') && !file.split(/[\\/]/).includes('archive'))
    .filter((file) => relative(root, join(root, file)) !== 'docs/README.md')

  for (const file of docs) {
    const name = basename(file)
    if (!index.includes(name)) {
      errors.push(`docs/README.md 未收录：docs/${name}`)
    }
  }

  const currentSection =
    index.split('## 1. 现行系统文档')[1]?.split('## 2.')[0] ?? ''

  if (!currentSection) {
    errors.push('docs/README.md 缺少「## 1. 现行系统文档」')
  }

  for (const file of CURRENT_DOCS) {
    const name = basename(file)
    if (!index.includes(name)) {
      errors.push(`docs/README.md 未收录：${file}`)
    }
    if (currentSection && !currentSection.includes(name)) {
      errors.push(`${file} 未列入「现行系统文档」表`)
    }
  }

  if (!read('README.md').includes('docs/README.md')) {
    errors.push('README.md 没有链接到 docs/README.md')
  }
}

function checkPathRefs() {
  for (const file of [...CURRENT_DOCS, 'README.md', 'AGENTS.md', ...CODE_MAP_DOCS]) {
    if (!existsSync(join(root, file))) continue

    const text = stripFencedCode(read(file))
    let match
    while ((match = PATH_PATTERN.exec(text))) {
      const target = match[1].replace(/[.,;:)\]}]+$/g, '')
      if (/[*<>{}|]|\.\.\./.test(target)) continue
      if (/^scripts\/tmp\//.test(target)) continue
      if (/(^|\/)archive\//.test(target) || /-plan\.md$/.test(target)) {
        errors.push(`${file} 引用了不入库的方案文档：${target}`)
        continue
      }
      if (!existsSync(join(root, target))) {
        errors.push(`${file} 引用的路径不存在：${target}`)
      }
    }
  }
}

function checkAgentTools() {
  const toolsDir = 'src/main/agent/tools'
  const files = readdirSync(join(root, toolsDir)).filter((file) =>
    file.endsWith('.ts')
  )
  const names = files.flatMap((file) =>
    [...read(`${toolsDir}/${file}`).matchAll(/^    name: '([^']+)'/gm)].map(
      (match) => match[1]
    )
  )
  const doc = read('docs/agent-capabilities.md')
  const count = doc.match(/当前注册\s+(\d+)\s+个工具/)

  if (!count) {
    errors.push('docs/agent-capabilities.md 缺少「当前注册 N 个工具」')
    return
  }
  if (Number(count[1]) !== names.length) {
    errors.push(`工具数量漂移：代码 ${names.length} 个，文档写 ${count[1]} 个`)
  }

  for (const name of names) {
    if (!doc.includes(name)) {
      errors.push(`docs/agent-capabilities.md 缺少工具：${name}`)
    }
  }
}

// 用户可见文档里的数字必须与代码一致；agent-capabilities.md 的「100」是 CineBot 工具数，不在此列。
function checkClaimNumbers() {
  const toolsDir = 'src/main/agent/tools'
  const files = readdirSync(join(root, toolsDir)).filter((file) => file.endsWith('.ts'))
  const names = files.flatMap((file) =>
    [...read(`${toolsDir}/${file}`).matchAll(/^    name: '([^']+)'/gm)].map(
      (match) => match[1]
    )
  )
  const hidden = files.reduce(
    (sum, file) => sum + [...read(`${toolsDir}/${file}`).matchAll(/expose:\s*false/g)].length,
    0
  )
  const exclusive = [
    ...read('src/main/mcp/exclusive-tools.ts').matchAll(/^    name: '([^']+)'/gm)
  ].length
  const expected = names.length - hidden + exclusive

  for (const file of ['README.md', 'README.en.md', 'docs/mcp.md']) {
    if (!existsSync(join(root, file))) continue
    for (const match of read(file).matchAll(/(\d+)\s+(?:个工具|tools)/g)) {
      if (Number(match[1]) !== expected) {
        errors.push(
          `${file} MCP 工具数写 ${match[1]}，实际 ${expected}（${names.length} 个 Agent 工具 - ${hidden} 个不暴露 + ${exclusive} 个专属）`
        )
      }
    }
  }

  const reactFlowMajor = Number(
    String(JSON.parse(read('package.json')).dependencies['@xyflow/react']).match(/^(\d+)/)?.[1] || 0
  )
  if (reactFlowMajor) {
    for (const file of ['AGENTS.md', 'docs/architecture.md', 'docs/code-map/00-overview.md']) {
      if (!existsSync(join(root, file))) continue
      for (const match of read(file).matchAll(/React Flow\s+v?(\d+)/g)) {
        if (Number(match[1]) !== reactFlowMajor) {
          errors.push(
            `${file} React Flow 写 ${match[1]}，依赖 @xyflow/react 为 ${reactFlowMajor}`
          )
        }
      }
    }
  }
}

function checkEvidenceAnchors() {
  const sourceFiles = []
  const scan = (directory) => {
    const absolute = join(root, directory)
    if (!existsSync(absolute)) return
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue
      const path = `${directory}/${entry.name}`
      if (entry.isDirectory()) scan(path)
      else if (/\.tsx?$/.test(entry.name)) sourceFiles.push(path.replace(/\\/g, '/'))
    }
  }
  scan('src')
  const byName = new Map()
  for (const file of sourceFiles) {
    const name = file.split('/').pop()
    if (!byName.has(name)) byName.set(name, [])
    byName.get(name).push(file)
  }

  for (const file of [...CURRENT_DOCS, ...CODE_MAP_DOCS]) {
    if (!existsSync(join(root, file))) continue
    for (const line of read(file).split(/\r?\n/)) {
      if (!line.startsWith('| ')) continue
      const cells = line.split('|')
      const evidence = cells[cells.length - 2] ?? ''
      for (const match of evidence.matchAll(/`([^`]+)`/g)) {
        const target = match[1].trim().replace(/[.,;:)\]}]+$/g, '')
        if (!/\.tsx?$/.test(target)) continue
        if (/^(src|docs|scripts|resources)\//.test(target)) continue
        if (/[*<>{}|]|\.\.\./.test(target)) continue
        const name = target.split('/').pop()
        const candidates = byName.get(name) ?? []
        if (!candidates.some((candidate) => candidate.endsWith(target))) {
          errors.push(`${file} 证据锚点无法解析：${target}（src 下无匹配文件）`)
        }
      }
    }
  }
}
function checkCodeMap() {
  for (const file of CODE_MAP_DOCS) {
    if (!existsSync(join(root, file))) {
      errors.push(`缺少代码地图：${file}`)
    }
  }

  const capabilities = 'docs/code-map/08-capabilities.md'
  if (existsSync(join(root, capabilities))) {
    const text = read(capabilities)
    for (const heading of ['## 已实现', '## 部分实现', '## 仅文档']) {
      if (!text.includes(heading)) {
        errors.push(`${capabilities} 缺少「${heading}」分档`)
      }
    }
  }

  for (const file of CODE_MAP_DOCS.filter((item) => /\/0[1-7]-|\/10-/.test(item))) {
    if (!existsSync(join(root, file))) continue
    const text = read(file)
    for (const key of ['files', 'exports']) {
      if (!text.includes(`<!-- AUTO:${key}:start -->`)) {
        errors.push(`${file} 缺少 AUTO:${key} 区`)
      }
    }
  }

  const generated = 'docs/code-map/_generated.md'
  if (existsSync(join(root, generated))) {
    const text = read(generated)
    for (const heading of ['## 模块规模', '## IPC 接口', '## Agent 工具', '## 测试清单']) {
      if (!text.includes(heading)) {
        errors.push(`${generated} 缺少「${heading}」`)
      }
    }
  }

  const readme = 'docs/code-map/README.md'
  if (existsSync(join(root, readme))) {
    const text = read(readme)
    for (const heading of ['## 30 秒速览', '## 需求 → 模块', '## 阅读顺序']) {
      if (!text.includes(heading)) {
        errors.push(`${readme} 缺少「${heading}」`)
      }
    }
  }

  const workflow = 'docs/code-map/09-dev-workflow.md'
  if (existsSync(join(root, workflow))) {
    const text = read(workflow)
    if (!text.includes('## 1. 方案阶段')) {
      errors.push(`${workflow} 缺少「## 1. 方案阶段」`)
    }
  }

  const featureIndex = 'docs/code-map/11-feature-index.md'
  if (existsSync(join(root, featureIndex))) {
    const text = read(featureIndex)
    for (const heading of ['## 使用方式', '## 画布与节点', '## 维护规则']) {
      if (!text.includes(heading)) {
        errors.push(`${featureIndex} 缺少「${heading}」`)
      }
    }
  }
}

checkMeta()
checkHistoricalDocs()
checkLinks()
checkIndex()
checkPathRefs()
checkAgentTools()
checkClaimNumbers()
checkCodeMap()
checkEvidenceAnchors()

if (warnings.length > 0) {
  console.warn('[check-docs] 警告：')
  for (const warning of warnings) console.warn(`- ${warning}`)
}

if (errors.length > 0) {
  console.error('[check-docs] 文档检查失败：')
  for (const error of errors) console.error(`- ${error}`)
  process.exit(1)
}

console.log(
  `[check-docs] 通过：${CURRENT_DOCS.length} 份现行文档、${CODE_MAP_DOCS.length} 份代码地图；版本头、日期、路径、链接、索引、MCP/React Flow 数字和 Agent 工具清单一致`
)
