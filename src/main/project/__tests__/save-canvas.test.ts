import { afterEach, describe, expect, it, vi } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { CanvasData, ProjectMeta } from '@shared/project-schema'

vi.mock('electron', () => ({
  app: { getPath: () => 'C:/tmp' },
  nativeImage: { createFromBuffer: () => ({}) }
}))

vi.mock('../settings/preferences', () => ({
  getPreferences: async () => ({ project: { defaultDir: '' } })
}))

import { saveCanvas, saveCanvasCopy, readCanvasSnapshot } from '../manager'

const created: string[] = []

function canvas(name: string): CanvasData {
  return {
    schemaVersion: 1,
    id: 'canvas_1',
    name,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [],
    edges: []
  }
}

async function createProject(): Promise<{ path: string; canvas: CanvasData }> {
  const base = await fs.mkdtemp(join(tmpdir(), 'cinelab-conflict-'))
  created.push(base)
  const path = join(base, 'Demo.cinelab')
  const meta: ProjectMeta = {
    schemaVersion: 1,
    id: 'project_1',
    name: 'Demo',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    canvases: [{ id: 'canvas_1', name: 'Canvas 1', file: 'canvases/canvas_1.json' }],
    activeCanvasId: 'canvas_1'
  }
  const initial = canvas('initial')
  await fs.mkdir(join(path, 'canvases'), { recursive: true })
  await fs.writeFile(
    join(path, 'project.json'),
    JSON.stringify(meta, null, 2),
    'utf8'
  )
  await fs.writeFile(
    join(path, 'canvases', 'canvas_1.json'),
    JSON.stringify(initial, null, 2),
    'utf8'
  )
  return { path, canvas: initial }
}

afterEach(async () => {
  await Promise.all(
    created.splice(0).map((path) => fs.rm(path, { recursive: true, force: true }))
  )
})

describe('saveCanvas optimistic concurrency', () => {
  it('returns the written hash and accepts the same base hash', async () => {
    const { path, canvas: initial } = await createProject()

    const first = await saveCanvas(path, canvas('v1'))
    expect(first.hash).toMatch(/^[a-f0-9]{40}$/)

    const second = await saveCanvas(path, canvas('v2'), first.hash)
    expect(second.hash).not.toBe(first.hash)

    const disk = await fs.readFile(
      join(path, 'canvases', 'canvas_1.json'),
      'utf8'
    )
    expect(JSON.parse(disk).name).toBe('v2')
    expect(initial.name).toBe('initial')
  })

  it('rejects a stale base hash without overwriting the disk', async () => {
    const { path } = await createProject()

    const first = await saveCanvas(path, canvas('v1'))
    await saveCanvas(path, canvas('v2'), first.hash)

    await expect(
      saveCanvas(path, canvas('v3'), first.hash)
    ).rejects.toMatchObject({ code: 'project.canvasConflict' })

    const disk = await fs.readFile(
      join(path, 'canvases', 'canvas_1.json'),
      'utf8'
    )
    expect(JSON.parse(disk).name).toBe('v2')
  })

  it('treats a missing canvas file as a conflict when a base hash is given', async () => {
    const { path } = await createProject()
    await fs.rm(join(path, 'canvases', 'canvas_1.json'))

    await expect(
      saveCanvas(path, canvas('v1'), 'deadbeef')
    ).rejects.toMatchObject({ code: 'project.canvasConflict' })
  })

  it('keeps legacy writes without a base hash working', async () => {
    const { path } = await createProject()

    await saveCanvas(path, canvas('v1'))
    await saveCanvas(path, canvas('v2'))

    const disk = await fs.readFile(
      join(path, 'canvases', 'canvas_1.json'),
      'utf8'
    )
    expect(JSON.parse(disk).name).toBe('v2')
  })

  it('saves a conflict copy as a new active canvas', async () => {
    const { path } = await createProject()

    const copy = await saveCanvasCopy(path, canvas('local work'))
    expect(copy.canvas.id).not.toBe('canvas_1')
    expect(copy.canvas.name).not.toBe('initial')
    expect(copy.meta.canvases).toHaveLength(2)
    expect(copy.meta.activeCanvasId).toBe(copy.canvas.id)
    expect(copy.canvasHash).toMatch(/^[a-f0-9]{40}$/)

    const read = await readCanvasSnapshot(path, copy.canvas.id)
    expect(read.canvas.name).toBe(copy.canvas.name)
    expect(read.hash).toBe(copy.canvasHash)

    const original = await readCanvasSnapshot(path, 'canvas_1')
    expect(original.canvas.name).toBe('initial')
  })
})
