#!/usr/bin/env node
import { execFileSync } from 'node:child_process'

const args = process.argv.slice(2)
const option = (name, fallback = '') => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] ?? fallback : fallback
}
const has = (name) => args.includes(`--${name}`)

const url = option('url', process.env.CINELAB_SERVER_URL ?? 'http://127.0.0.1:8788')
const tag = option('tag', process.env.CINELAB_SERVER_TAG ?? 'latest')
const previous = option(
  'previous',
  process.env.CINELAB_SERVER_PREVIOUS_TAG ?? 'latest'
)
const admin = option('admin', process.env.CINELAB_ADMIN_NAME ?? 'admin')
const password = option('password', process.env.CINELAB_ADMIN_PASSWORD ?? '')
const composeFile = option(
  'compose',
  process.env.CINELAB_COMPOSE_FILE ?? 'docker-compose.team.yml'
)
const dryRun = has('dry-run')
const rollbackOnly = has('rollback')

function run(command, commandArgs, env = {}) {
  const line = `${command} ${commandArgs.join(' ')}`
  if (dryRun) {
    console.log(`[dry-run] ${line}`)
    return
  }
  console.log(`[upgrade] ${line}`)
  execFileSync(command, commandArgs, {
    stdio: 'inherit',
    env: { ...process.env, ...env }
  })
}

async function api(path, init = {}) {
  const response = await fetch(`${url.replace(/\/+$/, '')}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-CineLab-Api-Version': '1',
      'X-CineLab-Client-Version': '0.6.3',
      ...(init.headers ?? {})
    }
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(`${response.status} ${data.message ?? data.error ?? ''}`)
  }
  return data
}

async function waitHealthy(seconds = 60) {
  const deadline = Date.now() + seconds * 1000
  while (Date.now() < deadline) {
    try {
      const data = await api('/healthz')
      if (data.ok) {
        console.log(`[upgrade] healthy: ${url}`)
        return true
      }
    } catch {
      // 容器可能还在启动
    }
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  return false
}

function deploy(imageTag) {
  run('docker', ['compose', '-f', composeFile, 'up', '-d', '--build'], {
    CINELAB_SERVER_TAG: imageTag
  })
}

async function main() {
  console.log(`[upgrade] compose=${composeFile} tag=${tag} previous=${previous}`)
  if (!rollbackOnly) {
    if (!password) {
      throw new Error(
        'missing CINELAB_ADMIN_PASSWORD (or --password) for pre-upgrade backup'
      )
    }
    const login = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ name: admin, password })
    })
    const token = login.token
    const backup = await api('/api/admin/backups', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason: 'pre-upgrade' })
    })
    console.log(`[upgrade] pre-upgrade backup: ${backup.id}`)
  }

  deploy(tag)
  if (dryRun) return
  if (await waitHealthy()) {
    console.log(`[upgrade] deployed ${tag}`)
    return
  }

  console.error(`[upgrade] health check failed, rolling back to ${previous}`)
  deploy(previous)
  if (await waitHealthy()) {
    console.error(`[upgrade] rolled back to ${previous}`)
  }
  process.exit(1)
}

main().catch((error) => {
  console.error(`[upgrade] failed: ${error.message}`)
  process.exit(1)
})
