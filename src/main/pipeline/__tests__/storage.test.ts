import { promises as fs } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { PipelinePlan } from '@shared/pipeline-schema'
import { loadPipelinePlan, savePipelinePlan } from '../storage'

const roots: string[] = []

async function tempRoot(): Promise<string> {
  const root = await fs.mkdtemp(join(tmpdir(), 'cinelab-pipeline-'))
  roots.push(root)
  return root
}

function plan(id: string): PipelinePlan {
  return {
    version: 1,
    id,
    stage: 'previs',
    title: '测试计划',
    summary: '',
    inputs: {},
    changes: [],
    warnings: [],
    confirm: 'light',
    status: 'draft',
    createdAt: '2026-12-03T00:00:00.000Z'
  }
}

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) =>
      fs.rm(root, { recursive: true, force: true }).catch(() => undefined)
    )
  )
})

describe('pipeline plan storage', () => {
  it('保存并读取计划', async () => {
    const root = await tempRoot()
    const value = plan('plan-abc12345')
    await savePipelinePlan(root, value)
    expect(await loadPipelinePlan(root, value.id)).toEqual(value)
  })

  it('不存在的计划返回 null', async () => {
    const root = await tempRoot()
    expect(await loadPipelinePlan(root, 'plan-missing1')).toBeNull()
  })

  it('拒绝非法计划 ID', async () => {
    const root = await tempRoot()
    await expect(savePipelinePlan(root, plan('../escape'))).rejects.toThrow()
  })
})
