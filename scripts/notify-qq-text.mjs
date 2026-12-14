import { appendFileSync, readFileSync } from 'node:fs'
import { groupsFromSection, sectionForVersion } from './changelog.mjs'
import {
  cnbLatestUrl,
  cnbReleaseUrl,
  githubLatestUrl
} from './release-links.mjs'

const MAX_CHARS = 1400
const ICON = { 新增: '✨', 变更: '🔧', 修复: '🐛', 已知限制: '⚠️' }

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const version = pkg.version
const changelog = readFileSync('CHANGELOG.md', 'utf8')
const section = sectionForVersion(changelog, version)

if (!section) {
  console.error(`[qq] CHANGELOG.md 缺少 [${version}] 段落`)
  process.exit(1)
}

const groups = groupsFromSection(section).filter(
  (group) => group.items.length > 0
)

if (groups.length === 0) {
  console.error(`[qq] CHANGELOG.md 的 [${version}] 段落没有可发送的条目`)
  process.exit(1)
}

function toPlain(text) {
  return text
    .replace(/^- /, '· ')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim()
}

const releaseUrl = cnbReleaseUrl(version)
const downloadUrl = cnbLatestUrl

const lines = [`🚀 CineLab v${version} 已发布`, '']

for (const group of groups) {
  const icon = ICON[group.title] ?? '•'
  const items = group.items.map(toPlain).filter(Boolean)
  if (items.length === 0) continue
  lines.push(`${icon} ${group.title} · ${items.length} 项`)
  lines.push(...items)
  lines.push('')
}

const tail = [
  '',
  `下载：${downloadUrl}`,
  `完整日志：${releaseUrl}`,
  `GitHub 备用：${githubLatestUrl}`
]
const budget = MAX_CHARS - tail.join('\n').length
const out = []
let size = 0
let cut = 0

for (let index = 0; index < lines.length; index += 1) {
  const line = lines[index]
  const cost = line.length + (out.length > 0 ? 1 : 0)
  if (size + cost > budget) {
    cut = lines.slice(index).filter((item) => item.startsWith('· ')).length
    break
  }
  out.push(line)
  size += cost
}

while (out.length > 0 && out[out.length - 1] === '') out.pop()

if (cut > 0) {
  out.push('', `… 其余 ${cut} 条见完整日志`)
}

const text = [...out, ...tail].join('\n')

console.log(text)

if (process.argv.includes('--summary')) {
  const summaryPath = process.env.GITHUB_STEP_SUMMARY
  if (!summaryPath) {
    console.warn('[qq] 未设置 GITHUB_STEP_SUMMARY，跳过摘要写入')
  } else {
    appendFileSync(
      summaryPath,
      `## QQ 群发版文案\n\n\`\`\`text\n${text}\n\`\`\`\n`
    )
    console.log('[qq] 已写入 GitHub Step Summary')
  }
}
