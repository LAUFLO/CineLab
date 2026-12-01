import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { groupsFromSection, sectionForVersion } from './changelog.mjs'

const root = process.cwd()
const checkOnly = process.argv.includes('--check')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const version = pkg.version

function readSection(file) {
  const changelog = readFileSync(join(root, file), 'utf8')
  return sectionForVersion(changelog, version)
}

function countItems(section) {
  return groupsFromSection(section).reduce(
    (count, group) => count + group.items.length,
    0
  )
}

const sectionZh = readSection('CHANGELOG.md')
const sectionEn = readSection('CHANGELOG.en.md')
const errors = []

if (!sectionZh) {
  errors.push(`CHANGELOG.md 缺少 [${version}] 段落，请先补更新内容再发版`)
} else if (countItems(sectionZh) === 0) {
  errors.push(`CHANGELOG.md 的 [${version}] 段落没有可发布的列表内容`)
}

if (!sectionEn) {
  errors.push(`CHANGELOG.en.md 缺少 [${version}] 段落，请同步英文条目`)
} else if (countItems(sectionEn) === 0) {
  errors.push(`CHANGELOG.en.md 的 [${version}] 段落没有可发布的列表内容`)
}

if (sectionZh && sectionEn) {
  const zhCount = countItems(sectionZh)
  const enCount = countItems(sectionEn)
  if (zhCount !== enCount) {
    errors.push(
      `CHANGELOG.md 与 CHANGELOG.en.md 的 [${version}] 条目数不一致：${zhCount} vs ${enCount}`
    )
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

const itemCount = countItems(sectionZh)

if (checkOnly) {
  console.log(
    `[release-notes] 校验通过：v${version}（中英各 ${itemCount} 条）`
  )
  process.exit(0)
}

const outputDir = join(root, '.tmp')
mkdirSync(outputDir, { recursive: true })

const zhNotes = `${sectionZh.trim()}\n`
const enNotes = `${sectionEn.trim()}\n`
const githubNotes = `${sectionZh.trim()}\n\n---\n\n## English\n\n${sectionEn.trim()}\n`

writeFileSync(join(outputDir, 'release-notes.md'), zhNotes, 'utf8')
writeFileSync(join(outputDir, 'release-notes.en.md'), enNotes, 'utf8')
writeFileSync(join(outputDir, 'release-notes.github.md'), githubNotes, 'utf8')

console.log(`[release-notes] 已生成 .tmp/release-notes.md（中文）`)
console.log(`[release-notes] 已生成 .tmp/release-notes.en.md（英文）`)
console.log(`[release-notes] 已生成 .tmp/release-notes.github.md（中英双语）`)
