import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const preload = readFileSync('src/preload/index.ts', 'utf8')
const invokes = [...new Set([...preload.matchAll(/invoke\(\s*'([^']+)'/g)].map((m) => m[1]))]
const events = [...new Set([...preload.matchAll(/ipcRenderer\.on\(\s*'([^']+)'/g)].map((m) => m[1]))]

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
if (missingHandlers.length > 0 || missingAdapters.length > 0 || deadEvents.length > 0) process.exit(1)
console.log('[mobile-rpc] 通过：所有 preload 通道都有落地（主进程直通 / Web 适配 / 事件转发）')