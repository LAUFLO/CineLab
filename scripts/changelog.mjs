import { readFileSync } from 'node:fs'

export function readChangelog(root = '.') {
  return readFileSync(`${root}/CHANGELOG.md`, 'utf8')
}

export function readChangelogEn(root = '.') {
  return readFileSync(`${root}/CHANGELOG.en.md`, 'utf8')
}

export function sectionForVersion(changelog, version) {
  const escaped = version.replace(/\./g, '\\.')
  const re = new RegExp(
    `## \\[${escaped}\\][^\\n]*\\n([\\s\\S]*?)(?=\\n## \\[|$)`
  )
  return changelog.match(re)?.[1]?.trim() ?? ''
}

export function groupsFromSection(section) {
  const groups = []
  let current = null

  for (const line of section.split('\n')) {
    const heading = line.match(/^###\s+(.+)/)
    if (heading) {
      current = { title: heading[1].trim(), items: [] }
      groups.push(current)
      continue
    }
    if (current && line.trim().startsWith('- ')) {
      current.items.push(line.trim())
    }
  }

  if (groups.length === 0) {
    const items = section
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('- '))
    if (items.length > 0) groups.push({ title: '变更', items })
  }

  return groups
}
