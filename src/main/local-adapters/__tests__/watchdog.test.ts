import { afterEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { AdapterWatchdog, hashAdapterDir } from '../watchdog'
import { redactSecrets } from '../log'
import { writeRepairRequest } from '../repair-request'

const dirs: string[] = []

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cinelab-adapter-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))
  )
})

describe('AdapterWatchdog', () => {
  it('disables after three crashes in the window', () => {
    const watchdog = new AdapterWatchdog({ windowMs: 60_000, maxCrashes: 3 })
    expect(watchdog.recordCrash(1000, 'hash-a')).toEqual({
      count: 1,
      disabled: false
    })
    expect(watchdog.recordCrash(2000, 'hash-a').disabled).toBe(false)
    expect(watchdog.recordCrash(3000, 'hash-a')).toEqual({
      count: 3,
      disabled: true
    })
    expect(watchdog.allowLoad('hash-a')).toBe(false)
  })

  it('recovers only when the adapter hash changes', () => {
    const watchdog = new AdapterWatchdog({ windowMs: 60_000, maxCrashes: 2 })
    watchdog.recordCrash(1, 'old')
    watchdog.recordCrash(2, 'old')
    expect(watchdog.isDisabled()).toBe(true)
    expect(watchdog.allowLoad('old')).toBe(false)
    expect(watchdog.allowLoad('new')).toBe(true)
    expect(watchdog.isDisabled()).toBe(false)
  })

  it('ignores crashes outside the window', () => {
    const watchdog = new AdapterWatchdog({ windowMs: 1000, maxCrashes: 2 })
    watchdog.recordCrash(0, 'hash')
    expect(watchdog.recordCrash(2000, 'hash').disabled).toBe(false)
  })
})

describe('hashAdapterDir', () => {
  it('changes when any adapter file changes', async () => {
    const dir = await tempDir()
    await fs.writeFile(join(dir, 'manifest.json'), '{"id":"demo"}')
    const first = await hashAdapterDir(dir)
    await fs.writeFile(join(dir, 'adapter.ts'), 'export const x = 1')
    const second = await hashAdapterDir(dir)
    expect(second).not.toBe(first)
  })

  it('ignores node_modules and dotfiles', async () => {
    const dir = await tempDir()
    await fs.writeFile(join(dir, 'manifest.json'), '{}')
    const first = await hashAdapterDir(dir)
    await fs.mkdir(join(dir, 'node_modules'))
    await fs.writeFile(join(dir, 'node_modules', 'x.js'), 'x')
    await fs.writeFile(join(dir, '.tmp'), 'x')
    expect(await hashAdapterDir(dir)).toBe(first)
  })

  it('does not let repair-request.json re-enable a disabled adapter', async () => {
    const dir = await tempDir()
    await fs.writeFile(join(dir, 'manifest.json'), '{}')
    const first = await hashAdapterDir(dir)
    await fs.writeFile(join(dir, 'repair-request.json'), '{"error":"boom"}')
    expect(await hashAdapterDir(dir)).toBe(first)
  })
})

describe('local adapter logging/repair', () => {
  it('redacts keys and bearer tokens', () => {
    expect(redactSecrets('Authorization: Bearer sk-1234567890abcdef')).not.toContain(
      '1234567890'
    )
    expect(redactSecrets('api_key=secret-value-123')).not.toContain(
      'secret-value-123'
    )
  })

  it('writes a repair request with logs', async () => {
    const dir = await tempDir()
    const file = await writeRepairRequest({
      adapterId: 'demo',
      dir,
      error: 'boom',
      logs: ['line 1'],
      manifest: { id: 'demo' }
    })
    const parsed = JSON.parse(await fs.readFile(file, 'utf8')) as {
      adapterId: string
      error: string
      logs: string[]
      task: string
    }
    expect(parsed.adapterId).toBe('demo')
    expect(parsed.error).toBe('boom')
    expect(parsed.logs).toEqual(['line 1'])
    expect(parsed.task).toContain('修复本地适配器')
  })
})
