import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import type { AddressInfo } from 'node:net'
import ffmpegPath from 'ffmpeg-static'
import { createServer } from '../http'
import type { ServerConfig } from '../config'

let root = ''
let baseUrl = ''
let server: ReturnType<typeof createServer>['server']
let token = ''
const projectId = 'project_media'

beforeAll(async () => {
  if (!ffmpegPath) throw new Error('ffmpeg-static binary missing')
  root = await fs.mkdtemp(join(tmpdir(), 'cinelab-server-media-'))
  const project = join(root, 'projects', 'Media.cinelab')
  await fs.mkdir(join(project, 'canvases'), { recursive: true })
  await fs.mkdir(join(project, 'assets'), { recursive: true })
  await fs.writeFile(
    join(project, 'project.json'),
    JSON.stringify({
      schemaVersion: 1,
      id: projectId,
      name: 'Media',
      createdAt: '2026-12-09T00:00:00.000Z',
      updatedAt: '2026-12-09T00:00:00.000Z',
      canvases: [
        { id: 'canvas_1', name: 'Canvas 1', file: 'canvases/canvas_1.json' }
      ],
      activeCanvasId: 'canvas_1'
    }),
    'utf8'
  )
  await fs.writeFile(
    join(project, 'canvases', 'canvas_1.json'),
    JSON.stringify({
      schemaVersion: 1,
      id: 'canvas_1',
      name: 'Canvas 1',
      viewport: { x: 0, y: 0, zoom: 1 },
      nodes: [],
      edges: []
    }),
    'utf8'
  )
  const generated = spawnSync(
    ffmpegPath,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=160x120:rate=10',
      '-t',
      '1',
      '-pix_fmt',
      'yuv420p',
      join(project, 'assets', 'test.mp4')
    ],
    { windowsHide: true }
  )
  if (generated.status !== 0) {
    throw new Error(`ffmpeg fixture failed: ${generated.stderr?.toString()}`)
  }
  const long = spawnSync(
    ffmpegPath,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=320x240:rate=30',
      '-t',
      '10',
      '-pix_fmt',
      'yuv420p',
      join(project, 'assets', 'long.mp4')
    ],
    { windowsHide: true }
  )
  if (long.status !== 0) {
    throw new Error(`ffmpeg long fixture failed: ${long.stderr?.toString()}`)
  }
  await fs.mkdir(join(project, 'timelines'), { recursive: true })
  const now = '2026-12-09T00:00:00.000Z'
  await fs.writeFile(
    join(project, 'timelines', 'timeline_demo.json'),
    JSON.stringify({
      schemaVersion: 1,
      id: 'timeline_demo',
      name: 'Demo Timeline',
      video: { width: 160, height: 120, fps: 10, colorSpace: 'sdr' },
      tracks: [
        { id: 'v1', kind: 'video', name: 'Video', visible: true }
      ],
      clips: [
        {
          id: 'c1',
          trackId: 'v1',
          kind: 'video',
          startMs: 0,
          durationMs: 500,
          sourceStartMs: 0,
          media: {
            scope: 'project',
            path: 'assets/test.mp4',
            kind: 'video'
          }
        },
        {
          id: 'c2',
          trackId: 'v1',
          kind: 'video',
          startMs: 500,
          durationMs: 500,
          sourceStartMs: 0,
          media: {
            scope: 'project',
            path: 'assets/test.mp4',
            kind: 'video'
          }
        }
      ],
      markers: [],
      linkage: true,
      createdAt: now,
      updatedAt: now
    }),
    'utf8'
  )

  const config: ServerConfig = {
    host: '127.0.0.1',
    port: 0,
    dataDir: root,
    adminName: 'admin',
    adminPassword: 'test12345',
    version: '0.1.0'
  }
  const created = createServer(config)
  server = created.server
  await created.ctx.users.ensureAdmin('admin', 'test12345')
  await created.ctx.projects.scan()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'admin', password: 'test12345' })
  })
  token = ((await login.json()) as { token: string }).token
}, 30_000)

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await fs.rm(root, { recursive: true, force: true })
})

describe('remote media processing', () => {
  it('extracts a PNG frame at a timestamp', async () => {
    const response = await fetch(
      `${baseUrl}/api/projects/${projectId}/media/frame`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ path: 'assets/test.mp4', time: 0.5 })
      }
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    const bytes = Buffer.from(await response.arrayBuffer())
    expect(bytes.length).toBeGreaterThan(100)
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  }, 30_000)

  it('transcodes a video clip to mp4', async () => {
    const response = await fetch(
      `${baseUrl}/api/projects/${projectId}/media/transcode`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          path: 'assets/test.mp4',
          start: 0,
          duration: 0.5
        })
      }
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('video/mp4')
    const bytes = Buffer.from(await response.arrayBuffer())
    expect(bytes.length).toBeGreaterThan(500)
    expect(bytes.subarray(4, 8).toString()).toBe('ftyp')
  }, 30_000)

  it('rejects unknown media paths', async () => {
    const response = await fetch(
      `${baseUrl}/api/projects/${projectId}/media/frame`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ path: '../project.json', time: 0 })
      }
    )
    expect(response.status).toBe(404)
  })

  it('runs frame tasks with progress and downloadable result', async () => {
    const created = await fetch(
      `${baseUrl}/api/projects/${projectId}/media/tasks`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          kind: 'frame',
          path: 'assets/test.mp4',
          time: 0.25
        })
      }
    )
    expect(created.status).toBe(202)
    const task = (await created.json()) as { id: string }
    const done = await waitTask(task.id)
    expect(done.status).toBe('done')
    expect(done.progress).toBe(100)
    const file = await fetch(`${baseUrl}/api/media/tasks/${task.id}/file`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    expect(file.status).toBe(200)
    const bytes = Buffer.from(await file.arrayBuffer())
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  }, 30_000)

  it('renders a timeline document into mp4', async () => {
    const created = await fetch(
      `${baseUrl}/api/projects/${projectId}/media/tasks`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          kind: 'render',
          timelineId: 'timeline_demo'
        })
      }
    )
    expect(created.status).toBe(202)
    const task = (await created.json()) as { id: string; kind: string }
    expect(task.kind).toBe('render')
    const done = await waitTask(task.id)
    expect(done.status).toBe('done')
    expect(done.progress).toBe(100)
    const file = await fetch(`${baseUrl}/api/media/tasks/${task.id}/file`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    expect(file.status).toBe(200)
    expect(file.headers.get('content-type')).toBe('video/mp4')
    const bytes = Buffer.from(await file.arrayBuffer())
    expect(bytes.length).toBeGreaterThan(1000)
    expect(bytes.subarray(4, 8).toString()).toBe('ftyp')
  }, 30_000)

  it('applies team watermark and intro when rendering', async () => {
    const introFile = join(root, 'branding', 'intro.mp4')
    await fs.mkdir(join(root, 'branding'), { recursive: true })
    const intro = spawnSync(
      ffmpegPath as string,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=red:s=160x120:r=10',
        '-t',
        '0.5',
        '-pix_fmt',
        'yuv420p',
        introFile
      ],
      { windowsHide: true }
    )
    expect(intro.status).toBe(0)

    const settings = await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        storageQuotaBytes: 0,
        backupEnabled: false,
        backupIntervalHours: 24,
        backupRetention: 7,
        branding: {
          watermarkText: 'CineLab Team',
          watermarkPosition: 'top-left',
          watermarkOpacity: 0.6,
          introEnabled: true
        }
      })
    })
    expect(settings.status).toBe(200)

    const created = await fetch(
      `${baseUrl}/api/projects/${projectId}/media/tasks`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ kind: 'render', timelineId: 'timeline_demo' })
      }
    )
    expect(created.status).toBe(202)
    const task = (await created.json()) as { id: string }
    const done = await waitTask(task.id)
    expect(done.status).toBe('done')
    expect(done.progress).toBe(100)

    const file = await fetch(`${baseUrl}/api/media/tasks/${task.id}/file`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    expect(file.status).toBe(200)
    const bytes = Buffer.from(await file.arrayBuffer())
    const merged = join(root, 'branded.mp4')
    await fs.writeFile(merged, bytes)
    const probe = spawnSync(ffmpegPath as string, ['-hide_banner', '-i', merged], {
      encoding: 'utf8',
      windowsHide: true
    })
    const duration = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(
      probe.stderr ?? ''
    )
    expect(duration).not.toBeNull()
    const seconds =
      Number(duration?.[1] ?? 0) * 3600 +
      Number(duration?.[2] ?? 0) * 60 +
      Number(duration?.[3] ?? 0)
    expect(seconds).toBeGreaterThan(1.2)
  }, 30_000)

  it('cancels a running transcode task', async () => {
    const created = await fetch(
      `${baseUrl}/api/projects/${projectId}/media/tasks`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          kind: 'transcode',
          path: 'assets/long.mp4',
          duration: 10
        })
      }
    )
    expect(created.status).toBe(202)
    const task = (await created.json()) as { id: string }
    const cancelled = await fetch(
      `${baseUrl}/api/media/tasks/${task.id}/cancel`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      }
    )
    expect(cancelled.status).toBe(200)
    const final = await waitTask(task.id)
    expect(final.status).toBe('cancelled')
  }, 30_000)
})

async function waitTask(id: string): Promise<{
  status: string
  progress: number
}> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/media/tasks/${id}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    const task = (await response.json()) as {
      status: string
      progress: number
    }
    if (
      task.status === 'done' ||
      task.status === 'failed' ||
      task.status === 'cancelled'
    ) {
      return task
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error('media task timeout')
}
