import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildRepairPrompt, readRepairRequest } from '../repair-request'

let dir = ''
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
  dir = ''
})

describe('buildRepairPrompt', () => {
  it('includes adapter path, error and redacted logs', () => {
    const prompt = buildRepairPrompt({
      adapterId: 'echo',
      dir: 'C:/Users/me/adapters/echo',
      type: 'code',
      version: '1.2.0',
      error: '进程连续崩溃',
      logs: ['2026-12-06T00:00:00Z boom'],
      modelIds: ['echo-image'],
      repairFile: 'C:/Users/me/adapters/echo/repair-request.json'
    })

    expect(prompt).toContain('本地适配器「echo」需要修复')
    expect(prompt).toContain('C:/Users/me/adapters/echo')
    expect(prompt).toContain('错误：进程连续崩溃')
    expect(prompt).toContain('2026-12-06T00:00:00Z boom')
    expect(prompt).toContain('repair-request.json')
    expect(prompt).toContain('不要读取或写入 API Key')
    expect(prompt).toContain('hash 变化后会自动恢复')
  })

  it('keeps only the latest 50 log lines and handles empty logs', () => {    const logs = Array.from({ length: 60 }, (_, index) => `line-${index}`)
    const prompt = buildRepairPrompt({
      adapterId: 'echo',
      dir: '/adapters/echo',
      type: 'config',
      version: '0.1.0',
      logs,
      modelIds: [],
      repairFile: '/adapters/echo/repair-request.json'
    })

    expect(prompt).not.toContain('line-9\n')
    expect(prompt).toContain('line-59')
    expect(prompt).toContain('（无）')

    const empty = buildRepairPrompt({
      adapterId: 'echo',
      dir: '/adapters/echo',
      type: 'template',
      version: '0.1.0',
      logs: [],
      modelIds: ['m'],
      repairFile: '/adapters/echo/repair-request.json'
    })
    expect(empty).toContain('（暂无日志）')
    expect(empty).not.toContain('错误：')
  })
})

describe('readRepairRequest', () => {
  it('reads a valid repair request and returns null for missing/invalid files', async () => {
    dir = await mkdtemp(join(tmpdir(), 'cinelab-repair-'))
    const file = join(dir, 'repair-request.json')
    await writeFile(
      file,
      JSON.stringify({ adapterId: 'echo', error: 'boom', logs: ['line'] }),
      'utf8'
    )
    expect(await readRepairRequest(file)).toMatchObject({
      adapterId: 'echo',
      error: 'boom'
    })

    await writeFile(file, '{', 'utf8')
    expect(await readRepairRequest(file)).toBeNull()
    expect(await readRepairRequest(join(dir, 'missing.json'))).toBeNull()
  })
})
