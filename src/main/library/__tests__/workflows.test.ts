import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WORKFLOW_FOLDER } from '@shared/workflow-schema'

vi.mock('../config', () => ({
  getLibraryRoot: vi.fn()
}))

import { getLibraryRoot } from '../config'
import { extractZipSafely } from '../../components/zip-extract'
import {
  deleteWorkflow,
  exportWorkflowZip,
  listWorkflows,
  renameWorkflow,
  saveWorkflow
} from '../workflows'

let root = ''

function pkg(name: string) {
  const now = new Date().toISOString()
  return {
    version: 1 as const,
    id: `wf-${name}`,
    name,
    createdAt: now,
    updatedAt: now,
    canvas: { nodes: [], edges: [] },
    stages: {},
    meta: {
      nodeCount: 0,
      edgeCount: 0,
      generationCount: 0,
      uploadSlotCount: 0,
      missingGlobalAssets: 0,
      sizeBytes: 0
    }
  }
}

describe('workflow library', () => {
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'cinelab-wf-'))
    vi.mocked(getLibraryRoot).mockResolvedValue(root)
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('saves and lists workflows', async () => {
    const summary = await saveWorkflow(pkg('测试'), '<svg />')
    expect(summary.slug).toBe('测试')

    const items = await listWorkflows()
    expect(items).toHaveLength(1)
    expect(items[0]?.name).toBe('测试')
    expect(items[0]?.thumbnail).toBe(`${WORKFLOW_FOLDER}/测试/thumbnail.svg`)
  })

  it('adds a suffix for duplicate names', async () => {
    await saveWorkflow(pkg('测试'), '<svg />')
    const second = await saveWorkflow(pkg('测试'), '<svg />')
    expect(second.slug).toBe('测试 (2)')
    expect(await listWorkflows()).toHaveLength(2)
  })

  it('renames and deletes workflows', async () => {
    const summary = await saveWorkflow(pkg('测试'), '<svg />')
    const renamed = await renameWorkflow(summary.slug, '新名字')
    expect(renamed.slug).toBe('新名字')
    expect(renamed.name).toBe('新名字')

    await deleteWorkflow(renamed.slug)
    expect(await listWorkflows()).toHaveLength(0)
  })

  it('exports a zip whose workflow.json round-trips', async () => {
    const summary = await saveWorkflow(
      pkg('导出测试'),
      '<svg xmlns="http://www.w3.org/2000/svg"/>'
    )
    const target = join(root, 'exported.zip')
    await exportWorkflowZip(summary.slug, target)

    const extractDir = join(root, 'extracted')
    await mkdir(extractDir, { recursive: true })
    await extractZipSafely(target, extractDir, {
      maxFiles: 100,
      maxTotalBytes: 10 * 1024 * 1024
    })

    const raw = JSON.parse(
      await readFile(join(extractDir, summary.slug, 'workflow.json'), 'utf8')
    ) as { name: string }
    expect(raw.name).toBe('导出测试')
    const thumb = await readFile(
      join(extractDir, summary.slug, 'thumbnail.svg'),
      'utf8'
    )
    expect(thumb).toContain('<svg')
  })
})
