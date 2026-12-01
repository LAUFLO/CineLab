import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = 'src/shared/i18n/locales'
const sourceRoots = ['src/main', 'src/shared', 'src/renderer/src']
const languages = ['zh-CN', 'en-US']
const strict = process.argv.includes('--strict')
const errors = []
const warnings = []

function fail(message) {
  errors.push(message)
}

function warn(message) {
  warnings.push(message)
}

function flatten(value, prefix = '', out = new Map()) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out)
    }
    return out
  }
  out.set(prefix, value)
  return out
}

function placeholders(text) {
  return [...String(text).matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)]
    .map((match) => match[1])
    .sort()
    .join(',')
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function checkObjectOrder(value, path) {
  const keys = Object.keys(value)
  const sorted = [...keys].sort()
  if (keys.join('\n') !== sorted.join('\n')) {
    warn(`${path}: keys not alphabetically sorted (${keys.join(', ')})`)
  }
  for (const [key, child] of Object.entries(value)) {
    if (child && typeof child === 'object' && !Array.isArray(child)) {
      checkObjectOrder(child, `${path}.${key}`)
    }
  }
}

const filesByLang = new Map()

for (const lang of languages) {
  const dir = join(root, lang)
  const files = readdirSync(dir).filter((name) => name.endsWith('.json'))
  const map = new Map()

  for (const file of files) {
    const path = join(dir, file)
    const raw = readFileSync(path, 'utf8')
    const data = readJson(path)
    const flat = flatten(data)
    map.set(file, flat)

    for (const [key, value] of flat) {
      if (typeof value !== 'string' || value.trim() === '') {
        fail(`${path}: empty value at ${key}`)
      }
    }

    for (const key of flat.keys()) {
      if (!/^[a-z][a-zA-Z0-9_]*(\.[a-z][a-zA-Z0-9_]*)*$/.test(key)) {
        fail(`${path}: invalid key "${key}"`)
      }
    }

    if (flat.size > 0 && !raw.includes('\n  "')) {
      warn(`${path}: expected 2-space indentation`)
    }
    if (flat.size > 500) {
      fail(`${path}: ${flat.size} keys exceeds 500`)
    }

    checkObjectOrder(data, path)
  }

  filesByLang.set(lang, map)
}

const [base, ...rest] = languages
const baseFiles = filesByLang.get(base)

for (const lang of rest) {
  const other = filesByLang.get(lang)
  for (const [file, baseMap] of baseFiles) {
    const otherMap = other.get(file)
    if (!otherMap) {
      fail(`missing ${lang}/${file}`)
      continue
    }

    for (const key of baseMap.keys()) {
      if (!otherMap.has(key)) fail(`${lang}/${file}: missing key ${key}`)
    }
    for (const key of otherMap.keys()) {
      if (!baseMap.has(key)) fail(`${lang}/${file}: extra key ${key}`)
    }

    for (const [key, value] of baseMap) {
      const target = otherMap.get(key)
      if (typeof target !== 'string' || typeof value !== 'string') continue
      if (placeholders(value) !== placeholders(target)) {
        fail(`${lang}/${file}: placeholder mismatch at ${key}`)
      }
    }
  }
}

// 源码级检查：属性值里内嵌 {t(...)} 会被原样渲染（例如 title="查看{t('x')}"）。
const sourceFiles = []
function walkSources(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '__tests__' || entry.startsWith('.')) continue
    const full = join(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) walkSources(full)
    else if (/\.(tsx?|mts)$/.test(full) && !/\.(test|spec)\.tsx?$/.test(full)) {
      sourceFiles.push(full)
    }
  }
}
for (const dir of sourceRoots) walkSources(dir)

for (const file of sourceFiles) {
  const lines = readFileSync(file, 'utf8').split('\n')
  lines.forEach((line, index) => {
    const trimmed = line.trim()
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return
    if (/=\s*"[^"]*\{t\(/.test(line) || /=\s*'[^']*\{t\(/.test(line)) {
      fail(`${file}:${index + 1}: JSX attribute embeds {t(...)} inside quotes`)
    }
  })
}

for (const [lang, filesMap] of filesByLang) {
  if (lang === base) continue
  for (const [file, flatMap] of filesMap) {
    for (const [key, value] of flatMap) {
      if (typeof value === 'string' && /[\u4e00-\u9fa5]/.test(value)) {
        fail(`${lang}/${file}: CJK text left untranslated at ${key}`)
      }
    }
  }
}

for (const message of warnings) console.warn(`[check-i18n] warn: ${message}`)
for (const message of errors) console.error(`[check-i18n] error: ${message}`)

if (errors.length > 0 || (strict && warnings.length > 0)) {
  console.error(
    `[check-i18n] failed: ${errors.length} error(s), ${warnings.length} warning(s)`
  )
  process.exit(1)
}

console.log(
  `[check-i18n] passed: ${baseFiles.size} namespaces x ${languages.length} languages, ${warnings.length} warning(s)`
)
