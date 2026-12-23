import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const preloadSource = readFileSync('src/preload/index.ts', 'utf8')
const invokes = [...new Set([...preloadSource.matchAll(/invoke\(\s*'([^']+)'/g)].map((m) => m[1]))]
const events = [...new Set([...preloadSource.matchAll(/ipcRenderer\.on\(\s*'([^']+)'/g)].map((m) => m[1]))]

const registered = new Set()
const emitted = new Set()

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else if (full.endsWith('.ts') && !full.includes('__tests__')) out.push(full)
  }
  return out
}

const ipcFiles = walk('src/main/ipc')
for (const file of ipcFiles) {
  const src = readFileSync(file, 'utf8')
  for (const m of src.matchAll(/\b(?:handle|on)\(\s*'([^']+)'/g)) registered.add(m[1])
}
// 非 ipc 目录里的 ipcMain.handle / on（如 mcp、tray）也纳入
for (const file of walk('src/main')) {
  if (file.startsWith(join('src', 'main', 'ipc'))) continue
  const src = readFileSync(file, 'utf8')
  for (const m of src.matchAll(/ipcMain\.(?:handle|on)\(\s*'([^']+)'/g)) registered.add(m[1])
}
let mainSource = ''
for (const file of walk('src/main')) {
  const src = readFileSync(file, 'utf8')
  mainSource += src + '\n'
  for (const m of src.matchAll(/webContents\.send\(\s*'([^']+)'/g)) emitted.add(m[1])
  for (const m of src.matchAll(/contents\.send\(\s*'([^']+)'/g)) emitted.add(m[1])
  for (const m of src.matchAll(/sender\.send\(\s*'([^']+)'/g)) emitted.add(m[1])
}

const policy = readFileSync('src/main/mobile/rpc-policy.ts', 'utf8')
const adapterBlock = policy.slice(policy.indexOf('const WEB_ADAPTER_CHANNELS'), policy.indexOf('const NOOP_CHANNELS'))
const adapters = new Set([...adapterBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]))

const shimSource = readFileSync('src/mobile-web/api-shim.ts', 'utf8')
const shimAdapters = new Set(
  [...shimSource.matchAll(/^\s*'([a-zA-Z0-9-]+\.[a-zA-Z0-9-]+)'\s*:/gm)].map((m) => m[1])
)
const namespaceToShim = {
  'film-study': 'filmStudy',
  'local-adapters': 'localAdapters'
}
function channelToShimKey(channel) {
  const [ns, ...rest] = channel.split(':')
  const method = rest
    .join(':')
    .split('-')
    .map((part, index) =>
      index === 0 ? part : part ? part[0].toUpperCase() + part.slice(1) : ''
    )
    .join('')
  return `${namespaceToShim[ns] ?? ns}.${method}`
}
const missingAdapters = [...adapters]
  .filter((channel) => !shimAdapters.has(channelToShimKey(channel)))
  .sort()

const knownAliasTargets = new Set(['export:text'])
const missingHandlers = invokes.filter(
  (channel) =>
    !registered.has(channel) && !adapters.has(channel) && !knownAliasTargets.has(channel)
)
const deadEvents = events.filter((channel) => !emitted.has(channel) && !mainSource.includes(`'${channel}'`))

console.log(`[mobile-rpc] preload invoke ${invokes.length} 个，主进程/适配覆盖 ${registered.size}/${adapters.size}`)
console.log(`[mobile-rpc] preload 事件 ${events.length} 个，主进程发送 ${emitted.size} 个通道`)

// ---------------- api-shim 解析一致性 ----------------

/** 提取对象/数组字面量内容（带简单字符串/模板字符串跳过） */
function extractLiteral(src, marker, open, close) {
  const markerIdx = src.indexOf(marker)
  if (markerIdx < 0) return ''
  const start = src.indexOf(open, markerIdx)
  if (start < 0) return ''
  let depth = 0
  let quote = null
  for (let i = start; i < src.length; i++) {
    const ch = src[i]
    if (quote) {
      if (ch === '\\') {
        i++
        continue
      }
      if (ch === quote) quote = null
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch
      continue
    }
    if (ch === open) depth++
    else if (ch === close) {
      depth--
      if (depth === 0) return src.slice(start + 1, i)
    }
  }
  return ''
}

function parseStringMap(marker) {
  const body = extractLiteral(shimSource, marker, '{', '}')
  const out = {}
  for (const m of body.matchAll(/['"]?([A-Za-z0-9_.-]+)['"]?\s*:\s*'([^']+)'/g)) out[m[1]] = m[2]
  return out
}

const SHIM_NAMESPACE_PREFIX = parseStringMap('const NAMESPACE_PREFIX')
const SHIM_INVOKE_ALIASES = parseStringMap('const INVOKE_ALIASES')
const SHIM_EVENT_ALIASES = parseStringMap('const EVENT_ALIASES')
const SHIM_SEND_METHODS = parseStringMap('const SEND_METHODS')
const SHIM_ADAPTER_KEYS = new Set(
  [...extractLiteral(shimSource, 'const ADAPTERS', '{', '}').matchAll(/^\s*'([A-Za-z0-9_.-]+)'\s*:/gm)].map(
    (m) => m[1]
  )
)
const SHIM_API_NAMESPACES = new Set(
  [...extractLiteral(shimSource, 'const API_NAMESPACES', '[', ']').matchAll(/'([^']+)'/g)].map((m) => m[1])
)

function collectPreloadEntries(src) {
  const lines = src.split(/\r?\n/)
  const entries = []
  const stack = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const open = line.match(/^(\s+)([A-Za-z0-9_]+):\s*\{\s*$/)
    if (open) {
      const indent = open[1].length
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop()
      stack.push({ name: open[2], indent })
      i++
      continue
    }
    const close = line.match(/^(\s*)\},?\s*$/)
    if (close) {
      const indent = close[1].length
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop()
      i++
      continue
    }
    const prop = line.match(/^(\s+)([A-Za-z0-9_]+):(.*)$/)
    if (prop) {
      const indent = prop[1].length
      if (stack.length && indent === stack[stack.length - 1].indent + 2) {
        const start = i
        let end = i + 1
        while (end < lines.length) {
          const l = lines[end]
          if (l.trim() === '') {
            end++
            continue
          }
          const ind = l.match(/^(\s*)/)[1].length
          if (ind < indent) break
          if (ind === indent && /^\s+[A-Za-z0-9_]+:/.test(l)) break
          if (ind === indent && /^\s+\},?\s*$/.test(l)) break
          end++
        }
        const block = lines.slice(start, end).join('\n')
        const calls = []
        for (const m of block.matchAll(/(?:^|[^\w.])(invoke|ipcRenderer\.send|ipcRenderer\.on)\(\s*'([^']+)'/g)) {
          calls.push({ kind: m[1], channel: m[2] })
        }
        entries.push({ path: [...stack.map((s) => s.name), prop[2]].join('.'), calls })
        i = end
        continue
      }
    }
    i++
  }
  return entries
}

const entries = collectPreloadEntries(preloadSource)
const parsedCounts = { invoke: 0, 'ipcRenderer.send': 0, 'ipcRenderer.on': 0 }
for (const entry of entries) {
  for (const call of entry.calls) parsedCounts[call.kind]++
}
const literalCounts = {
  invoke: [...preloadSource.matchAll(/invoke\(\s*'[^']+'/g)].length,
  'ipcRenderer.send': [...preloadSource.matchAll(/ipcRenderer\.send\(\s*'[^']+'/g)].length,
  'ipcRenderer.on': [...preloadSource.matchAll(/ipcRenderer\.on\(\s*'[^']+'/g)].length
}
const parseErrors = []
for (const kind of Object.keys(parsedCounts)) {
  if (parsedCounts[kind] !== literalCounts[kind]) {
    parseErrors.push(`preload 解析数量不一致 ${kind}: 解析 ${parsedCounts[kind]} / 文件 ${literalCounts[kind]}`)
  }
}

const kebab = (value) => value.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)
const prefixed = (ns) => SHIM_NAMESPACE_PREFIX[ns] ?? ns

function resolveShimInvoke(ns, method) {
  const key = `${ns}.${method}`
  if (SHIM_INVOKE_ALIASES[key]) return SHIM_INVOKE_ALIASES[key]
  const direct = `${prefixed(ns)}:${kebab(method)}`
  if (registered.has(direct)) return direct
  const stripped = method.replace(
    /^(save|open|pick|import|export|download|read|write|load|create|delete|remove|add|set|get|list|check|run|start|stop|cancel|update|apply|copy|move|rename|reveal|fetch|test|compact)/,
    ''
  )
  if (stripped && stripped !== method) {
    const normalized = stripped.charAt(0).toLowerCase() + stripped.slice(1)
    const alt = `${prefixed(ns)}:${kebab(normalized)}`
    if (registered.has(alt)) return alt
  }
  const suffix = `:${kebab(method)}`
  const candidates = [...registered].filter(
    (channel) => channel.startsWith(`${prefixed(ns)}:`) && channel.endsWith(suffix)
  )
  if (candidates.length === 1) return candidates[0]
  return null
}

function resolveShimEvent(ns, method) {
  const key = `${ns}.${method}`
  if (SHIM_EVENT_ALIASES[key]) return SHIM_EVENT_ALIASES[key]
  const raw = method.startsWith('on') ? method.slice(2) : method
  const name = raw ? raw.charAt(0).toLowerCase() + raw.slice(1) : raw
  return `${prefixed(ns)}:${kebab(name)}`
}

const shimResolutionErrors = []
const preloadNamespaces = new Set()
for (const entry of entries) {
  const [ns, method, ...rest] = entry.path.split('.')
  preloadNamespaces.add(ns)
  if (!method || rest.length) {
    shimResolutionErrors.push(`${entry.path}: 无法解析的嵌套 API 路径`)
    continue
  }
  const key = `${ns}.${method}`
  if (SHIM_ADAPTER_KEYS.has(key)) continue
  if (!entry.calls.length) {
    shimResolutionErrors.push(`${key}: preload 方法未找到 invoke/send/on 调用`)
    continue
  }
  for (const call of entry.calls) {
    if (call.kind === 'invoke') {
      const resolved = resolveShimInvoke(ns, method)
      if (!resolved) {
        shimResolutionErrors.push(
          `${key}: shim 无法解析通道（实际应为 ${call.channel}；别名 ${SHIM_INVOKE_ALIASES[key] ?? '未配置'}）`
        )
      } else if (resolved !== call.channel) {
        shimResolutionErrors.push(`${key}: shim 解析为 ${resolved}，但 preload 实际调用 ${call.channel}`)
      }
    } else if (call.kind === 'ipcRenderer.send') {
      const mapped = SHIM_SEND_METHODS[key]
      if (mapped !== call.channel) {
        shimResolutionErrors.push(
          `${key}: shim SEND_METHODS 为 ${mapped ?? '未配置'}，但 preload 实际发送 ${call.channel}`
        )
      }
    } else if (call.kind === 'ipcRenderer.on') {
      if (/^mobile\.on/.test(key) && key !== 'mobile.sendCanvasState') continue
      const resolved = resolveShimEvent(ns, method)
      if (resolved !== call.channel) {
        shimResolutionErrors.push(`${key}: shim 订阅 ${resolved}，但 preload 实际订阅 ${call.channel}`)
      }
    }
  }
}
for (const ns of preloadNamespaces) {
  if (!SHIM_API_NAMESPACES.has(ns)) {
    shimResolutionErrors.push(`shim API_NAMESPACES 缺少命名空间 ${ns}`)
  }
}

console.log(`[mobile-rpc] shim 一致性检查 ${entries.length} 个 API 方法，问题 ${shimResolutionErrors.length} 个`)

if (missingHandlers.length > 0) {
  console.error(`[mobile-rpc] 有 ${missingHandlers.length} 个 preload 调用既没有主进程 handler 也没有 Web 适配：`)
  for (const channel of missingHandlers.sort()) console.error('  ' + channel)
}
if (missingAdapters.length > 0) {
  console.error(`[mobile-rpc] ${missingAdapters.length} web-adapter channels missing in api-shim:`)
  for (const channel of missingAdapters) console.error(`  ${channel} -> ${channelToShimKey(channel)}`)
}
if (deadEvents.length > 0) {
  console.error(`[mobile-rpc] 有 ${deadEvents.length} 个 preload 订阅的事件主进程从未发送：`)
  for (const channel of deadEvents.sort()) console.error('  ' + channel)
}
if (parseErrors.length > 0) {
  console.error('[mobile-rpc] preload 解析校验失败：')
  for (const message of parseErrors) console.error('  ' + message)
}
if (shimResolutionErrors.length > 0) {
  console.error(`[mobile-rpc] api-shim 通道解析不一致 ${shimResolutionErrors.length} 处：`)
  for (const message of shimResolutionErrors.sort()) console.error('  ' + message)
}
if (
  missingHandlers.length > 0 ||
  missingAdapters.length > 0 ||
  deadEvents.length > 0 ||
  parseErrors.length > 0 ||
  shimResolutionErrors.length > 0
) {
  process.exit(1)
}
console.log('[mobile-rpc] 通过：所有 preload 通道都有落地（主进程直通 / Web 适配 / 事件转发）且 api-shim 解析一致')
