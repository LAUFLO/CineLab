import { createWriteStream, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createCnbClient, DEFAULT_REPO } from './cnb-assets.mjs'

const GITHUB_REPO = 'LAUFLO/CineLab'
const DEFAULT_TAGS = ['depth-components-v1', 'vision-components-v1']

// 旧命名的中间产物：build-macos.yml 下载它、改名成 vision-models-v1.zip 再上传。
// 客户端从不直接请求，镜像过来只会白占 502 MB，且每次 cron 都要重下。
const SKIP_ASSETS = new Set(['vision-models-win32-x64-v1.zip'])
const DRY_RUN = process.argv.includes('--dry-run')
const FORCE = process.argv.includes('--force')
const REPO = option('--repo') ?? DEFAULT_REPO
const TAGS = options('--tag').length > 0 ? options('--tag') : DEFAULT_TAGS
const TOKEN = process.env.CNB_TOKEN ?? ''
const GITHUB_TOKEN = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? ''

function option(name) {
  const index = process.argv.indexOf(name)
  if (index === -1) return undefined
  const value = process.argv[index + 1]
  return value && !value.startsWith('--') ? value : undefined
}

function options(name) {
  const result = []
  for (let i = 0; i < process.argv.length; i += 1) {
    if (process.argv[i] !== name) continue
    const value = process.argv[i + 1]
    if (value && !value.startsWith('--')) result.push(value)
  }
  return result
}

function log(message) {
  console.log('[cnb-components] ' + message)
}

function fail(message) {
  console.error('[cnb-components] ' + message)
  process.exit(1)
}

function mb(bytes) {
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

async function githubRelease(tag) {
  const headers = { Accept: 'application/vnd.github+json' }
  if (GITHUB_TOKEN) headers.Authorization = 'Bearer ' + GITHUB_TOKEN
  const res = await fetch(
    'https://api.github.com/repos/' + GITHUB_REPO + '/releases/tags/' + tag,
    { headers }
  )
  const text = await res.text()
  if (!res.ok) {
    throw new Error(
      'GitHub release ' + tag + ' -> ' + res.status + ' ' + text.slice(0, 200)
    )
  }
  return JSON.parse(text)
}

async function download(url, filePath) {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body) {
    throw new Error('download ' + url + ' -> ' + res.status)
  }
  await pipeline(Readable.fromWeb(res.body), createWriteStream(filePath))
}

async function mirrorTag(client, tag, workDir) {
  const release = await githubRelease(tag)
  const assets = (release.assets ?? [])
    .filter((asset) => !SKIP_ASSETS.has(asset.name))
    .map((asset) => ({
      name: asset.name,
      size: asset.size,
      url: asset.browser_download_url
    }))

  log(tag + '：GitHub 资产 ' + assets.length + ' 个')

  let cnbRelease = null
  try {
    cnbRelease = await client.findRelease(tag)
  } catch (error) {
    if (!DRY_RUN) throw error
    log(
      tag +
        '：无法读取 CNB 状态（' +
        (error?.message ?? error).slice(0, 80) +
        '）'
    )
  }

  if (!cnbRelease) {
    if (DRY_RUN) {
      log(tag + '：CNB 上不存在该版本，将创建')
      for (const asset of assets)
        log('  将上传 ' + asset.name + ' (' + mb(asset.size) + ')')
      return
    }
    try {
      cnbRelease = await client.createRelease(tag, {
        name: 'CineLab 组件 ' + tag,
        target: tag
      })
    } catch (error) {
      // 组件 tag 可能还没推到 CNB，退到 main 建 tag，资产本身不受影响。
      log(
        tag +
          '：以 tag 建版本失败，改用 main 作为起点（' +
          error.message.slice(0, 120) +
          '）'
      )
      cnbRelease = await client.createRelease(tag, {
        name: 'CineLab 组件 ' + tag,
        target: 'main'
      })
    }
    log(tag + '：已创建 CNB 版本（id ' + cnbRelease.id + '）')
  }

  const detail = await client.getRelease(cnbRelease.id).catch(() => cnbRelease)
  const existing = new Map(
    (detail.assets ?? []).map((asset) => [asset.name, asset.size])
  )

  let uploaded = 0
  let skipped = 0

  for (const asset of assets) {
    const current = existing.get(asset.name)
    if (!FORCE && current === asset.size) {
      skipped += 1
      continue
    }
    if (DRY_RUN) {
      log(
        '  将上传 ' +
          asset.name +
          ' (' +
          mb(asset.size) +
          ')' +
          (current === undefined ? '' : ' [覆盖]')
      )
      continue
    }

    const filePath = join(workDir, tag + '-' + asset.name)
    log('  下载 ' + asset.name + ' (' + mb(asset.size) + ')')
    await download(asset.url, filePath)
    log('  上传 ' + asset.name)
    await client.uploadFile(cnbRelease.id, filePath, asset.name)
    rmSync(filePath, { force: true })
    uploaded += 1
  }

  if (!DRY_RUN) {
    // 组件版本不能标记 make_latest，否则会把应用更新源指向一个没有 latest.yml 的版本。
    await client.publishRelease(cnbRelease.id)
    log(tag + '：完成，上传 ' + uploaded + ' 个，跳过 ' + skipped + ' 个')
  }
}

if (!DRY_RUN && !TOKEN) fail('缺少 CNB_TOKEN 环境变量')

const client = createCnbClient({ token: TOKEN, repo: REPO })
const workDir = mkdtempSync(join(tmpdir(), 'cinelab-cnb-components-'))
let failed = false

for (const tag of TAGS) {
  try {
    await mirrorTag(client, tag, workDir)
  } catch (error) {
    failed = true
    console.error(
      '[cnb-components] ' + tag + ' 失败：' + (error?.message ?? error)
    )
  }
}

rmSync(workDir, { recursive: true, force: true })
if (failed) process.exit(1)
