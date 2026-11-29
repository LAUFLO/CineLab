import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { groupsFromSection, sectionForVersion } from './changelog.mjs'

const root = process.cwd()
const checkOnly = process.argv.includes('--check')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const version = pkg.version
const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8')
const section = sectionForVersion(changelog, version)
const errors = []

if (!section) {
  errors.push(`CHANGELOG.md 缺少 [${version}] 段落，请先补更新内容再发版`)
} else {
  const itemCount = groupsFromSection(section).reduce(
    (count, group) => count + group.items.length,
    0
  )
  if (itemCount === 0) {
    errors.push(`CHANGELOG.md 的 [${version}] 段落没有可发布的列表内容`)
  }
}

for (const readme of ['README.md', 'README.en.md']) {
  const text = readFileSync(join(root, readme), 'utf8')
  if (!text.includes(`v${version}`)) {
    errors.push(`${readme} 没有包含当前版本 v${version}`)
  }
}

if (errors.length > 0) {
  console.error('[release-notes] 校验失败：')
  for (const error of errors) console.error(`- ${error}`)
  process.exit(1)
}

if (checkOnly) {
  console.log(`[release-notes] 校验通过：v${version}`)
  process.exit(0)
}

const outputDir = join(root, '.tmp')
mkdirSync(outputDir, { recursive: true })
const outputPath = join(outputDir, 'release-notes.md')
writeFileSync(outputPath, `${section.trim()}\n`, 'utf8')
console.log(`[release-notes] 已生成 ${outputPath}`)
