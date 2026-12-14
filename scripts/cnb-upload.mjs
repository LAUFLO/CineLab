import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createCnbClient, DEFAULT_REPO } from './cnb-assets.mjs'

const REPO = option('--repo') ?? DEFAULT_REPO
const DIR = resolve(option('--dir') ?? 'release')
const TAG = option('--tag')
const NOTES_FILE = option('--notes')
const KEEP = Number(option('--keep') ?? '5')
const DRY_RUN = process.argv.includes('--dry-run')
const TOKEN = process.env.CNB_TOKEN ?? ''

function option(name) {
  const index = process.argv.indexOf(name)
  if (index === -1) return undefined
  const value = process.argv[index + 1]
  return value && !value.startsWith('--') ? value : undefined
}

function fail(message) {
  console.error('[cnb] ' + message)
  process.exit(1)
}

function log(message) {
  console.log('[cnb] ' + message)
}

/**
 * 上传顺序：安装包 -> blockmap -> 校验和 -> 更新元数据。
 * latest*.yml 必须最后上传，客户端才不会读到「有元数据但安装包缺失」的中间态。
 */
function rank(name) {
  if (/^latest(-mac|-linux)?\.yml$/i.test(name)) return 4
  if (/^SHA256SUMS/i.test(name)) return 3
  if (name.endsWith('.blockmap')) return 2
  if (/\.(exe|dmg|zip)$/i.test(name)) return 1
  return 0
}

function collectAssets(dir) {
  return readdirSync(dir)
    .filter((name) => /\.(exe|dmg|zip|blockmap|yml|txt)$/i.test(name))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
}

if (!TAG) fail('缺少 --tag（例如 --tag v0.8.0）')
if (!/^v\d+\.\d+\.\d+/.test(TAG)) fail('--tag 必须是 vX.Y.Z 形式，收到 ' + TAG)
if (!DRY_RUN && !TOKEN) fail('缺少 CNB_TOKEN 环境变量')

const assets = collectAssets(DIR)
if (assets.length === 0) fail('目录 ' + DIR + ' 里没有可上传的资产')
if (!assets.some((name) => rank(name) === 4)) {
  fail('缺少 latest.yml / latest-mac.yml，客户端无法检查更新')
}

log('仓库 ' + REPO + '，版本 ' + TAG + '，资产 ' + assets.length + ' 个：')
for (const name of assets) {
  log('  ' + rank(name) + ' ' + name)
}

if (DRY_RUN) {
  log('dry-run：不发起任何请求')
  process.exit(0)
}

const client = createCnbClient({ token: TOKEN, repo: REPO })
const notes = NOTES_FILE ? readFileSync(NOTES_FILE, 'utf8') : undefined

const existing = await client.findRelease(TAG)
const release = existing ?? (await client.createRelease(TAG, { body: notes }))
if (!existing) log('已创建草稿版本 ' + TAG + '（id ' + release.id + '）')
else log('复用已存在版本 ' + TAG + '（id ' + release.id + '）')

for (const name of assets) {
  const size = await client.uploadFile(release.id, join(DIR, name), name)
  log('已上传 ' + name + ' (' + size + ' bytes)')
}

await client.publishRelease(release.id, { makeLatest: true })
log('已发布 ' + TAG + ' 并标记为最新版本')

const removed = await pruneReleases(TAG)
if (removed.length > 0) log('已清理旧版本：' + removed.join(', '))

log('完成')

async function pruneReleases(keepTag) {
  if (!Number.isFinite(KEEP) || KEEP <= 0) return []
  let items
  try {
    items = await client.listReleases()
  } catch (error) {
    log('跳过清理：无法读取版本列表（' + error.message + '）')
    return []
  }
  const stale = items
    .filter((item) => item && item.tag_name !== keepTag)
    .slice(KEEP)
  const removed = []
  for (const item of stale) {
    await client.deleteRelease(item.id)
    removed.push(item.tag_name)
  }
  return removed
}