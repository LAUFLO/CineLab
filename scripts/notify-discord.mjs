import { readFileSync } from 'node:fs'
import { groupsFromSection, sectionForVersion } from './changelog.mjs'
import {
  cnbLatestUrl,
  githubLatestUrl,
  githubReleaseUrl
} from './release-links.mjs'

const dryRun = process.argv.includes('--dry-run')
const webhook =
  process.env.CINELAB_DISCORD_WEBHOOK ?? process.env.DISCORD_WEBHOOK ?? ''

if (!webhook && !dryRun) {
  console.warn('[discord] 未配置 CINELAB_DISCORD_WEBHOOK，跳过通知')
  process.exit(0)
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const version = pkg.version
const changelog = readFileSync('CHANGELOG.en.md', 'utf8')
const section = sectionForVersion(changelog, version)
const groups = groupsFromSection(section).filter(
  (group) => group.items.length > 0
)

if (!section) {
  console.error(`[discord] CHANGELOG.en.md 缺少 [${version}] 段落`)
  process.exit(1)
}

if (groups.length === 0) {
  console.error(
    `[discord] CHANGELOG.en.md 的 [${version}] 段落没有可发送的条目`
  )
  process.exit(1)
}

const ICON = {
  Added: '✨',
  Changed: '🔧',
  Fixed: '🐛',
  Engineering: '🛠️',
  'Known limitations': '⚠️'
}
const releaseUrl = githubReleaseUrl(version)
const downloadUrl = githubLatestUrl
const MAX_DESCRIPTION = 4096

function toDiscord(text) {
  return text
    .replace(/^- /, '• ')
    .replace(/`([^`]+)`/g, '`$1`')
    .trim()
}

const lines = []
for (const group of groups) {
  const icon = ICON[group.title] ?? '•'
  lines.push(`**${icon} ${group.title} · ${group.items.length}**`)
  for (const item of group.items) lines.push(toDiscord(item))
  lines.push('')
}

const tail = [
  `[Full changelog](${releaseUrl}) · [Download](${downloadUrl}) · [China mirror](${cnbLatestUrl})`
]
const body = [...lines, ...tail].join('\n')
const description =
  body.length > MAX_DESCRIPTION
    ? `${body.slice(0, MAX_DESCRIPTION - 80).trimEnd()}\n… and more in the full changelog`
    : body

const payload = {
  username: 'CineLab Releases',
  embeds: [
    {
      title: `🚀 CineLab v${version}`,
      url: releaseUrl,
      color: 0x5865f2,
      description,
      footer: { text: 'CineLab · Local AI creation canvas' },
      timestamp: new Date().toISOString()
    }
  ]
}

if (dryRun) {
  console.log(JSON.stringify(payload, null, 2))
  process.exit(0)
}

const response = await fetch(webhook, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload)
})
const text = await response.text()

if (!response.ok) {
  console.error(`[discord] 发送失败：${response.status} ${text}`)
  process.exit(1)
}

console.log(`[discord] v${version} 通知已发送`)
