import { afterEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { ProjectIndex } from '../projects'

const created: string[] = []

interface Fixture {
  root: string
  projects: string
}

async function fixture(): Promise<Fixture> {
  const root = await fs.mkdtemp(join(tmpdir(), 'cinelab-server-projects-'))
  created.push(root)
  const projects = join(root, 'projects')
  const projectPath = join(projects, 'Demo.cinelab')
  await fs.mkdir(join(projectPath, 'canvases'), { recursive: true })
  await fs.writeFile(
    join(projectPath, 'project.json'),
    JSON.stringify(
      {
        schemaVersion: 1,
        id: 'project_demo',
        name: 'Demo',
        createdAt: '2026-12-09T00:00:00.000Z',
        updatedAt: '2026-12-09T00:00:00.000Z',
        canvases: [
          {
            id: 'canvas_1',
            name: 'Canvas 1',
            file: 'canvases/canvas_1.json'
          }
        ],
        activeCanvasId: 'canvas_1'
      },
      null,
      2
    ),
    'utf8'
  )
  await fs.writeFile(
    join(projectPath, 'canvases', 'canvas_1.json'),
    JSON.stringify(
      {
        schemaVersion: 1,
        id: 'canvas_1',
        name: 'Canvas 1',
        viewport: { x: 0, y: 0, zoom: 1 },
        nodes: [],
        edges: []
      },
      null,
      2
    ),
    'utf8'
  )
  await fs.mkdir(join(projectPath, 'assets', 'img'), { recursive: true })
  await fs.writeFile(join(projectPath, 'assets', 'img', 'a.txt'), 'hello', 'utf8')
  return { root, projects }
}

afterEach(async () => {
  await Promise.all(
    created.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))
  )
})

describe('server project index', () => {
  it('scans projects, returns snapshots and hashes', async () => {
    const { projects } = await fixture()
    const index = new ProjectIndex(projects)
    const list = await index.scan()
    expect(list).toHaveLength(1)
    expect(list[0].name).toBe('Demo')

    const snapshot = await index.snapshot('project_demo')
    expect(snapshot?.canvas.id).toBe('canvas_1')
    expect(snapshot?.canvasHash).toMatch(/^[a-f0-9]{40}$/)
    expect(snapshot?.project.role).toBe('viewer')
  })

  it('rejects asset paths outside the project root', async () => {
    const { projects } = await fixture()
    const index = new ProjectIndex(projects)
    await index.scan()

    expect(
      await index.resolveAsset('project_demo', 'assets/img/a.txt')
    ).toMatch(/a\.txt$/)
    expect(
      await index.resolveAsset('project_demo', '../../project.json')
    ).toBeNull()
  })

  it('skips broken project folders', async () => {
    const { projects } = await fixture()
    await fs.mkdir(join(projects, 'Broken.cinelab'))
    const index = new ProjectIndex(projects)
    const list = await index.scan()
    expect(list.map((item) => item.id)).toEqual(['project_demo'])
  })

  it('serializes canvas writes per project', async () => {
    const { projects } = await fixture()
    const index = new ProjectIndex(projects)
    await index.scan('user_a')
    const snapshot = await index.snapshot('project_demo')
    expect(snapshot).not.toBeNull()
    const base = snapshot!.canvasHash!
    const first = { ...snapshot!.canvas, name: 'First' }
    const second = { ...snapshot!.canvas, name: 'Second' }

    const results = await Promise.allSettled([
      index.saveCanvas('project_demo', first, base, 'user_a', false),
      index.saveCanvas('project_demo', second, base, 'user_a', false)
    ])
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1)
    const rejected = results.find((item) => item.status === 'rejected')
    expect(rejected?.status).toBe('rejected')
    expect((rejected as PromiseRejectedResult).reason).toMatchObject({
      code: 'conflict'
    })
  })

  it('imports project bundles with assets', async () => {
    const { projects } = await fixture()
    const source = join(projects, 'Demo.cinelab')
    const meta = JSON.parse(
      await fs.readFile(join(source, 'project.json'), 'utf8')
    )
    const canvas = JSON.parse(
      await fs.readFile(join(source, 'canvases', 'canvas_1.json'), 'utf8')
    )
    const index = new ProjectIndex(projects)
    await index.scan()
    const project = await index.importProject(
      {
        meta,
        canvases: [{ file: 'canvases/canvas_1.json', data: canvas }],
        assets: [
          {
            path: 'img/imported.txt',
            data: Buffer.from('imported asset').toString('base64')
          }
        ]
      },
      'user_owner'
    )
    await expect(
      fs.readFile(join(project.path, 'assets', 'img', 'imported.txt'), 'utf8')
    ).resolves.toBe('imported asset')

    await expect(
      new ProjectIndex(projects).importProject(
        {
          meta,
          canvases: [{ file: 'canvases/canvas_1.json', data: canvas }],
          assets: [
            {
              path: '../escape.txt',
              data: Buffer.from('escape').toString('base64')
            }
          ]
        },
        'user_owner'
      )
    ).rejects.toThrow()
  })
})
