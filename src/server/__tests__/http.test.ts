import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { createServer } from '../http'
import type { ServerConfig } from '../config'

let root = ''
let server: Server
let baseUrl = ''
let inviteCode = ''
let adminToken = ''
let viewerToken = ''
let viewerId = ''

beforeAll(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'cinelab-server-http-'))
  const projectPath = join(root, 'projects', 'Demo.cinelab')
  await fs.mkdir(join(projectPath, 'canvases'), { recursive: true })
  await fs.mkdir(join(projectPath, 'assets', 'img'), { recursive: true })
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
          { id: 'canvas_1', name: 'Canvas 1', file: 'canvases/canvas_1.json' }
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
  await fs.writeFile(
    join(projectPath, 'assets', 'img', 'a.txt'),
    'hello world',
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
  inviteCode = await created.ctx.invites.load()
  await created.ctx.projects.scan()

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${address.port}`
})

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await fs.rm(root, { recursive: true, force: true })
})

async function json(
  path: string,
  init: RequestInit = {}
): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${path}`, init)
  return { status: response.status, body: await response.json() }
}

describe('server http api', () => {
  it('serves health and the admin page', async () => {
    const health = await json('/healthz')
    expect(health.status).toBe(200)
    expect(health.body).toMatchObject({ ok: true, version: '0.1.0', projects: 1 })
    expect(health.body.apiVersion).toBe(1)
    expect(health.body.minClientApiVersion).toBe(1)
    expect(health.body.minClientVersion).toBe('0.6.0')

    const page = await fetch(`${baseUrl}/admin`)
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('CineLab Server')
  })

  it('echoes request ids and blocks writes from old clients', async () => {
    const login = await json('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ name: 'admin', password: 'test12345' })
    })
    const token = String(login.body.token ?? '')
    const health = await fetch(`${baseUrl}/healthz`, {
      headers: { 'x-request-id': 'trace-123' }
    })
    expect(health.status).toBe(200)
    expect(health.headers.get('x-request-id')).toBe('trace-123')

    const read = await json('/api/projects', {
      headers: {
        Authorization: `Bearer ${token}`,
        'x-cinelab-api-version': '0'
      }
    })
    expect(read.status).toBe(200)

    const write = await json('/api/projects', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'x-cinelab-api-version': '0'
      },
      body: JSON.stringify({ name: 'Old client' })
    })
    expect(write.status).toBe(426)
    expect(write.body.error).toBe('client_outdated')
  })

  it('requires auth and lists projects for signed-in users', async () => {
    const denied = await json('/api/projects')
    expect(denied.status).toBe(401)

    const login = await json('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'admin', password: 'test12345' })
    })
    expect(login.status).toBe(200)
    adminToken = login.body.token

    const projects = await json('/api/projects', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(projects.status).toBe(200)
    expect(projects.body).toHaveLength(1)
    expect(projects.body[0]).toMatchObject({
      id: 'project_demo',
      role: 'owner'
    })
  })

  it('returns a read-only snapshot and ranges assets', async () => {
    const snapshot = await json('/api/projects/project_demo', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(snapshot.status).toBe(200)
    expect(snapshot.body.canvas.id).toBe('canvas_1')
    expect(snapshot.body.canvasHash).toMatch(/^[a-f0-9]{40}$/)

    const asset = await fetch(
      `${baseUrl}/api/projects/project_demo/assets/img/a.txt`,
      {
        headers: {
          Authorization: `Bearer ${adminToken}`,
          Range: 'bytes=0-4'
        }
      }
    )
    expect(asset.status).toBe(206)
    expect(asset.headers.get('content-range')).toBe('bytes 0-4/11')
    expect(await asset.text()).toBe('hello')
  })

  it('registers with the invite code and blocks non-admin overview', async () => {
    const register = await json('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'viewer1',
        password: 'password123',
        inviteCode
      })
    })
    expect(register.status).toBe(200)
    expect(register.body.user.role).toBe('member')
    viewerToken = register.body.token
    viewerId = register.body.user.id

    const overview = await json('/api/admin/overview', {
      headers: { Authorization: `Bearer ${register.body.token}` }
    })
    expect(overview.status).toBe(403)

    const adminOverview = await json('/api/admin/overview', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(adminOverview.status).toBe(200)
    expect(adminOverview.body.projects).toBe(1)
    expect(adminOverview.body.inviteCode).toBe(inviteCode)
  })

  it('serializes generation locks per node', async () => {
    const lock = await json(
      '/api/projects/project_demo/generation-locks',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ nodeId: 'node_1', originId: 'origin-a' })
      }
    )
    expect(lock.status).toBe(200)
    expect(lock.body.acquired).toBe(true)

    const conflict = await json(
      '/api/projects/project_demo/generation-locks',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ nodeId: 'node_1', originId: 'origin-b' })
      }
    )
    expect(conflict.status).toBe(409)
    expect(conflict.body.error).toBe('generation_conflict')
    expect(conflict.body.owner.originId).toBe('origin-a')

    const release = await json(
      '/api/projects/project_demo/generation-locks/node_1',
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ originId: 'origin-a' })
      }
    )
    expect(release.status).toBe(200)

    const next = await json(
      '/api/projects/project_demo/generation-locks',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ nodeId: 'node_1', originId: 'origin-b' })
      }
    )
    expect(next.status).toBe(200)
  })

  it('saves canvas with optimistic concurrency and ACL', async () => {
    const snapshot = await json('/api/projects/project_demo', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    const canvas = {
      ...snapshot.body.canvas,
      name: 'Canvas 2'
    }

    const viewerSave = await json('/api/projects/project_demo/canvas', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        canvas,
        baseHash: snapshot.body.canvasHash
      })
    })
    expect(viewerSave.status).toBe(403)

    const saved = await json('/api/projects/project_demo/canvas', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        canvas,
        baseHash: snapshot.body.canvasHash
      })
    })
    expect(saved.status).toBe(200)
    expect(saved.body.hash).toMatch(/^[a-f0-9]{40}$/)
    expect(saved.body.hash).not.toBe(snapshot.body.canvasHash)

    const stale = await json('/api/projects/project_demo/canvas', {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        canvas: { ...canvas, name: 'Canvas 3' },
        baseHash: snapshot.body.canvasHash
      })
    })
    expect(stale.status).toBe(409)
  })

  it('creates and soft-deletes projects', async () => {
    const created = await json('/api/projects', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'New Project' })
    })
    expect(created.status).toBe(200)
    expect(created.body.role).toBe('owner')

    const before = await json('/api/projects', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(before.body).toHaveLength(2)

    const deleted = await json(`/api/projects/${created.body.id}/delete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(deleted.status).toBe(200)

    const after = await json('/api/projects', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(after.body).toHaveLength(1)
  })

  it('creates team-visible projects by default and honors private visibility', async () => {
    const teamCreated = await json('/api/projects', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Team Visible' })
    })
    expect(teamCreated.status).toBe(200)

    const visibleToMember = await json('/api/projects', {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(
      visibleToMember.body.some(
        (project: { id: string }) => project.id === teamCreated.body.id
      )
    ).toBe(true)

    const privateCreated = await json('/api/projects', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Private Project', visibility: 'private' })
    })
    expect(privateCreated.status).toBe(200)

    const afterPrivate = await json('/api/projects', {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(
      afterPrivate.body.some(
        (project: { id: string }) => project.id === privateCreated.body.id
      )
    ).toBe(false)

    const invalid = await json('/api/projects', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Invalid Visibility', visibility: 'public' })
    })
    expect(invalid.status).toBe(400)

    for (const project of [teamCreated, privateCreated]) {
      const deleted = await json(`/api/projects/${project.body.id}/delete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` }
      })
      expect(deleted.status).toBe(200)
    }
  })

  it('stores project covers with view/write ACL', async () => {
    const created = await json('/api/projects', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Cover Project' })
    })
    expect(created.status).toBe(200)
    const projectId = created.body.id as string
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII='

    const candidates = await json(
      `/api/projects/${projectId}/cover-candidates`,
      { headers: { Authorization: `Bearer ${viewerToken}` } }
    )
    expect(candidates.status).toBe(200)
    expect(candidates.body.candidates).toEqual([])

    const upload = await json(`/api/projects/${projectId}/cover`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ data: png })
    })
    expect(upload.status).toBe(200)
    expect(typeof upload.body.cover).toBe('string')

    const coverResponse = await fetch(
      `${baseUrl}/api/projects/${projectId}/cover`,
      { headers: { Authorization: `Bearer ${viewerToken}` } }
    )
    expect(coverResponse.status).toBe(200)
    expect(coverResponse.headers.get('content-type')).toContain('image/png')
    const bytes = Buffer.from(await coverResponse.arrayBuffer())
    expect(bytes.subarray(0, 4).toString('hex')).toBe('89504e47')

    const projects = await json('/api/projects', {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(
      projects.body.find((project: { id: string }) => project.id === projectId)
        ?.cover
    ).toBe(upload.body.cover)

    const forbidden = await json(`/api/projects/${projectId}/cover`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ data: png })
    })
    expect(forbidden.status).toBe(403)

    const removed = await json(`/api/projects/${projectId}/cover`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(removed.status).toBe(200)

    const missing = await fetch(`${baseUrl}/api/projects/${projectId}/cover`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(missing.status).toBe(404)

    const deleted = await json(`/api/projects/${projectId}/delete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(deleted.status).toBe(200)
  })

  it('enforces an edit lease when concurrent editing is off', async () => {    const created = await json('/api/projects', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Lease Project' })
    })
    const projectId = created.body.id

    const team = await json(`/api/projects/${projectId}/team`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    const updated = await json(`/api/projects/${projectId}/team`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        ...team.body,
        visibility: 'team',
        members: [{ userId: viewerId, role: 'editor' }]
      })
    })
    expect(updated.status).toBe(200)

    const adminLease = await json(`/api/projects/${projectId}/lease`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(adminLease.status).toBe(200)
    expect(adminLease.body.lease.userId).toBeTruthy()

    const viewerLease = await json(`/api/projects/${projectId}/lease`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(viewerLease.status).toBe(423)

    const canvas = {
      schemaVersion: 1,
      id: 'canvas_1',
      name: 'Canvas 1',
      viewport: { x: 1, y: 2, zoom: 1 },
      nodes: [],
      edges: []
    }
    const viewerSave = await json(`/api/projects/${projectId}/canvas`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ canvas })
    })
    expect(viewerSave.status).toBe(423)

    const adminSave = await json(`/api/projects/${projectId}/canvas`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ canvas })
    })
    expect(adminSave.status).toBe(200)

    const release = await json(`/api/projects/${projectId}/lease/release`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(release.status).toBe(200)

    const afterRelease = await json(`/api/projects/${projectId}/lease`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(afterRelease.status).toBe(200)
  })

  it('imports a project bundle with canvases and timelines', async () => {
    const bundle = {
      meta: {
        schemaVersion: 1,
        id: 'old_project',
        name: 'Imported',
        createdAt: '2026-12-09T00:00:00.000Z',
        updatedAt: '2026-12-09T00:00:00.000Z',
        canvases: [
          {
            id: 'canvas_imported',
            name: 'Imported Canvas',
            file: 'canvases/canvas_imported.json'
          }
        ],
        activeCanvasId: 'canvas_imported'
      },
      canvases: [
        {
          file: 'canvases/canvas_imported.json',
          data: {
            schemaVersion: 1,
            id: 'canvas_imported',
            name: 'Imported Canvas',
            viewport: { x: 0, y: 0, zoom: 1 },
            nodes: [],
            edges: []
          }
        }
      ],
      timelines: [
        {
          id: 'timeline_1',
          data: { id: 'timeline_1', name: 'Timeline', tracks: [] }
        }
      ]
    }

    const imported = await json('/api/projects/import', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(bundle)
    })
    expect(imported.status).toBe(200)
    expect(imported.body.name).toBe('Imported')
    expect(imported.body.role).toBe('owner')

    const snapshot = await json(`/api/projects/${imported.body.id}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(snapshot.status).toBe(200)
    expect(snapshot.body.canvas.name).toBe('Imported Canvas')

    const files = await fs.readdir(
      join(root, 'projects', 'Imported.cinelab', 'timelines')
    )
    expect(files).toContain('timeline_1.json')
  })

  it('reads and writes project docs', async () => {    const projects = await json('/api/projects', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    const imported = projects.body.find(
      (project: { name: string }) => project.name === 'Imported'
    )
    expect(imported).toBeTruthy()

    const read = await json(
      `/api/projects/${imported.id}/docs/timelines/timeline_1`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    )
    expect(read.status).toBe(200)
    expect(read.body.doc.name).toBe('Timeline')

    const write = await json(
      `/api/projects/${imported.id}/docs/timelines/timeline_1`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          doc: { ...read.body.doc, name: 'Timeline 2' }
        })
      }
    )
    expect(write.status).toBe(200)

    const reread = await json(
      `/api/projects/${imported.id}/docs/timelines/timeline_1`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    )
    expect(reread.body.doc.name).toBe('Timeline 2')
  })

  it('uploads, lists, ranges, deletes and restores library assets', async () => {
    const base64 = Buffer.from('library-bytes').toString('base64')
    const upload = await json('/api/library/assets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'lib.txt',
        kind: 'text',
        data: base64,
        tags: ['smoke']
      })
    })
    expect(upload.status).toBe(200)
    expect(upload.body.hash).toMatch(/^[a-f0-9]{64}$/)

    const list = await json('/api/library/assets', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(list.status).toBe(200)
    expect(list.body.some((asset: { id: string }) => asset.id === upload.body.id)).toBe(true)

    const file = await fetch(
      `${baseUrl}/api/library/assets/${upload.body.id}/file`,
      {
        headers: {
          Authorization: `Bearer ${adminToken}`,
          Range: 'bytes=0-3'
        }
      }
    )
    expect(file.status).toBe(206)
    expect(await file.text()).toBe('libr')

    const removed = await json(`/api/library/assets/${upload.body.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(removed.status).toBe(200)

    const afterDelete = await json('/api/library/assets', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(
      afterDelete.body.some((asset: { id: string }) => asset.id === upload.body.id)
    ).toBe(false)

    const restored = await json(
      `/api/library/assets/${upload.body.id}/restore`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` }
      }
    )
    expect(restored.status).toBe(200)
  })

  it('blocks deleting a team asset referenced by a canvas node', async () => {
    const base64 = Buffer.from('referenced-asset').toString('base64')
    const upload = await json('/api/library/assets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: 'ref.txt',
        kind: 'text',
        data: base64
      })
    })
    expect(upload.status).toBe(200)

    const canvasFile = join(
      root,
      'projects',
      'Imported.cinelab',
      'canvases',
      'canvas_imported.json'
    )
    const canvas = JSON.parse(await fs.readFile(canvasFile, 'utf8')) as {
      nodes?: unknown[]
    }
    const original = JSON.stringify(canvas, null, 2)
    canvas.nodes = [
      {
        id: 'node_ref',
        type: 'cine',
        position: { x: 0, y: 0 },
        data: {
          kind: 'image',
          title: 'Ref',
          status: 'done',
          outputs: [
            {
              id: 'out_ref',
              path: 'ref.txt',
              scope: 'global',
              kind: 'text',
              createdAt: new Date().toISOString(),
              model: '资产库',
              teamAssetId: upload.body.id
            }
          ]
        },
        style: { width: 400, height: 225 }
      }
    ]
    await fs.writeFile(canvasFile, JSON.stringify(canvas, null, 2), 'utf8')

    const blocked = await json(`/api/library/assets/${upload.body.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(blocked.status).toBe(409)
    expect(blocked.body.error).toBe('asset_in_use')

    await fs.writeFile(canvasFile, original, 'utf8')
    const removed = await json(`/api/library/assets/${upload.body.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(removed.status).toBe(200)
  })

  it('supports comments, reviews, tasks and notifications with permissions', async () => {
    const projects = await json('/api/projects', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    const imported = projects.body.find(
      (project: { name: string }) => project.name === 'Imported'
    )
    expect(imported).toBeTruthy()
    const projectId = imported.id

    const comment = await json(`/api/projects/${projectId}/comments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        body: 'Please fix @admin',
        mentions: [projects.body.length ? '' : ''],
        nodeId: 'node_1'
      })
    })
    expect(comment.status).toBe(200)
    expect(comment.body.authorId).toBe(viewerId)

    const comments = await json(`/api/projects/${projectId}/comments`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(comments.status).toBe(200)
    expect(comments.body).toHaveLength(1)

    const reply = await json(`/api/projects/${projectId}/comments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        body: 'Fixed in the latest canvas',
        parentId: comment.body.id
      })
    })
    expect(reply.status).toBe(200)
    expect(reply.body.parentId).toBe(comment.body.id)

    const replyNotifications = await json('/api/notifications', {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(
      replyNotifications.body.some(
        (item: { commentId?: string; titleKey?: string }) =>
          item.commentId === reply.body.id &&
          item.titleKey === 'notification.replyTitle'
      )
    ).toBe(true)

    const resolved = await json(
      `/api/projects/${projectId}/comments/${comment.body.id}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ resolved: true })
      }
    )
    expect(resolved.status).toBe(200)
    expect(resolved.body.resolved).toBe(true)

    const notifications = await json('/api/notifications', {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(notifications.status).toBe(200)
    expect(notifications.body.length).toBeGreaterThan(0)

    const read = await json('/api/notifications/read', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({})
    })
    expect(read.status).toBe(200)

    const afterRead = await json('/api/notifications', {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(afterRead.body.every((item: { read: boolean }) => item.read)).toBe(
      true
    )
  })

  it('shares a project as a template and instantiates it', async () => {
    const shared = await json('/api/projects/project_demo/template', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(shared.status).toBe(201)
    expect(shared.body.category).toBe('project')
    expect(shared.body.kind).toBe('text')

    const templateFile = await fetch(
      `${baseUrl}/api/library/assets/${shared.body.id}/file`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    )
    expect(templateFile.status).toBe(200)
    const payload = (await templateFile.json()) as {
      version: number
      category: string
      bundle: { canvases: unknown[]; assets?: unknown[] }
    }
    expect(payload.version).toBe(1)
    expect(payload.category).toBe('project')
    expect(payload.bundle.canvases).toHaveLength(1)
    expect(payload.bundle.assets).toBeUndefined()

    const created = await json(
      `/api/library/assets/${shared.body.id}/instantiate-project`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'From template' })
      }
    )
    expect(created.status).toBe(200)
    expect(created.body.name).toBe('From template')
    expect(created.body.id).not.toBe('project_demo')

    const snapshot = await json(`/api/projects/${created.body.id}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(snapshot.status).toBe(200)
    expect(snapshot.body.meta.canvases).toHaveLength(1)
  })

  it('exports a project as a downloadable zip', async () => {
    const response = await fetch(`${baseUrl}/api/projects/project_demo/export`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/zip')
    expect(response.headers.get('content-disposition')).toContain('.zip')
    const bytes = Buffer.from(await response.arrayBuffer())
    expect(bytes.subarray(0, 2).toString()).toBe('PK')
    const text = bytes.toString('utf8')
    expect(text).toContain('project.json')
    expect(text).toContain('canvas_1.json')
    expect(text).toContain('assets/img/a.txt')
    expect(text).toContain('hello world')
  })

  it('uploads a project asset over PUT and reads it back with ranges', async () => {
    const content = 'hello upload channel'
    const upload = await json('/api/projects/project_demo/assets/upload/hello.txt', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: content
    })
    expect(upload.status).toBe(200)
    expect(upload.body.ok).toBe(true)

    const asset = await fetch(
      `${baseUrl}/api/projects/project_demo/assets/upload/hello.txt`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    )
    expect(asset.status).toBe(200)
    expect(await asset.text()).toBe(content)

    const ranged = await fetch(
      `${baseUrl}/api/projects/project_demo/assets/upload/hello.txt`,
      {
        headers: {
          Authorization: `Bearer ${adminToken}`,
          Range: 'bytes=0-4'
        }
      }
    )
    expect(ranged.status).toBe(206)
    expect(ranged.headers.get('content-range')).toBe(
      `bytes 0-4/${Buffer.byteLength(content)}`
    )
    expect(await ranged.text()).toBe('hello')
  })

  it('treats a repeated asset PUT of the same content as idempotent', async () => {
    const again = await json('/api/projects/project_demo/assets/upload/hello.txt', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: 'hello upload channel'
    })
    expect(again.status).toBe(200)
    expect(again.body.ok).toBe(true)

    const asset = await fetch(
      `${baseUrl}/api/projects/project_demo/assets/upload/hello.txt`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    )
    expect(await asset.text()).toBe('hello upload channel')
  })

  it('rejects viewer asset uploads, traversal and unauthenticated or non-member asset reads', async () => {
    const viewerPut = await json('/api/projects/project_demo/assets/upload/viewer.txt', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${viewerToken}` },
      body: 'should not be stored'
    })
    expect(viewerPut.status).toBe(403)

    const traversal = await json(
      '/api/projects/project_demo/assets/%2e%2e%2fproject.json',
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: 'escape'
      }
    )
    expect(traversal.status).toBe(400)

    const unauthenticated = await fetch(
      `${baseUrl}/api/projects/project_demo/assets/upload/hello.txt`
    )
    expect(unauthenticated.status).toBe(401)

    const created = await json('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Private Asset Project', visibility: 'private' })
    })
    expect(created.status).toBe(200)

    const nonMember = await fetch(
      `${baseUrl}/api/projects/${created.body.id}/assets/upload/hello.txt`,
      { headers: { Authorization: `Bearer ${viewerToken}` } }
    )
    expect(nonMember.status).toBe(404)

    const removed = await json(`/api/projects/${created.body.id}/delete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(removed.status).toBe(200)
  })

  it('lists uploaded assets in the manifest', async () => {
    const manifest = await json(
      '/api/projects/project_demo/assets-manifest',
      { headers: { Authorization: `Bearer ${adminToken}` } }
    )
    expect(manifest.status).toBe(200)
    expect(manifest.body.assets).toContain('assets/upload/hello.txt')
    expect(manifest.body.assets).toContain('assets/img/a.txt')
  })

  it('deletes a project doc so later reads return null', async () => {
    const projects = await json('/api/projects', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    const imported = projects.body.find(
      (project: { name: string }) => project.name === 'Imported'
    )
    expect(imported).toBeTruthy()

    const deleted = await json(
      `/api/projects/${imported.id}/docs/timelines/timeline_1`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      }
    )
    expect(deleted.status).toBe(200)
    expect(deleted.body.ok).toBe(true)

    const reread = await json(
      `/api/projects/${imported.id}/docs/timelines/timeline_1`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    )
    expect(reread.status).toBe(200)
    expect(reread.body.doc).toBeNull()

    const again = await json(
      `/api/projects/${imported.id}/docs/timelines/timeline_1`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      }
    )
    expect(again.status).toBe(404)
  })

  it('notifies the owner when a viewer requests edit access (once per window)', async () => {
    const created = await json('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Access Request Project' })
    })
    expect(created.status).toBe(200)
    const projectId = created.body.id

    const team = await json(`/api/projects/${projectId}/team`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    const updated = await json(`/api/projects/${projectId}/team`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ ...team.body, visibility: 'team', members: [] })
    })
    expect(updated.status).toBe(200)

    const unauthenticated = await json(
      `/api/projects/${projectId}/request-access`,
      { method: 'POST', body: JSON.stringify({}) }
    )
    expect(unauthenticated.status).toBe(401)

    const first = await json(`/api/projects/${projectId}/request-access`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({})
    })
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({ ok: true, requested: true })

    const ownerNotifications = async (): Promise<any[]> => {
      const list = await json('/api/notifications', {
        headers: { Authorization: `Bearer ${adminToken}` }
      })
      expect(list.status).toBe(200)
      return (list.body as any[]).filter(
        (item) => item.kind === 'system' && item.projectId === projectId
      )
    }
    const sent = await ownerNotifications()
    expect(sent).toHaveLength(1)
    expect(sent[0].titleKey).toBe('notification.accessRequestedTitle')
    expect(sent[0].bodyParams).toMatchObject({ user: 'viewer1' })

    const repeated = await json(
      `/api/projects/${projectId}/request-access`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${viewerToken}` },
        body: JSON.stringify({})
      }
    )
    expect(repeated.status).toBe(200)
    expect(repeated.body).toMatchObject({ requested: false, pending: true })
    expect(await ownerNotifications()).toHaveLength(1)

    const ownerSelf = await json(
      `/api/projects/${projectId}/request-access`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({})
      }
    )
    expect(ownerSelf.status).toBe(200)
    expect(ownerSelf.body).toMatchObject({ requested: false, editable: true })
  })

  it('resolves access requests: deny cools down, approve grants editor role', async () => {
    const created = await json('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Access Resolve Project' })
    })
    expect(created.status).toBe(200)
    const projectId = created.body.id
    const team = await json(`/api/projects/${projectId}/team`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    await json(`/api/projects/${projectId}/team`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ ...team.body, visibility: 'team', members: [] })
    })

    // viewer1（viewer）申请；自己看列表只有自己的 pending
    const asked = await json(`/api/projects/${projectId}/request-access`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({})
    })
    expect(asked.body).toMatchObject({ requested: true })
    const mine = await json(`/api/projects/${projectId}/access-requests`, {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(mine.status).toBe(200)
    expect(mine.body).toHaveLength(1)
    expect(mine.body[0].status).toBe('pending')

    // 非 Owner 不能处理
    const forbidden = await json(
      `/api/projects/${projectId}/access-requests/resolve`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${viewerToken}` },
        body: JSON.stringify({ userId: viewerId, decision: 'deny' })
      }
    )
    expect(forbidden.status).toBe(403)

    // Owner 拒绝 → 冷却：再次申请返回 denied，申请人收到拒绝通知
    const denied = await json(
      `/api/projects/${projectId}/access-requests/resolve`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ userId: viewerId, decision: 'deny' })
      }
    )
    expect(denied.status).toBe(200)
    expect(denied.body).toMatchObject({ status: 'denied' })
    const again = await json(`/api/projects/${projectId}/request-access`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({})
    })
    expect(again.body).toMatchObject({ requested: false, denied: true })
    const viewerNotes = await json('/api/notifications', {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(
      (viewerNotes.body as any[]).some(
        (item) => item.kind === 'system' && item.projectId === projectId
      )
    ).toBe(true)

    // 新用户申请 → Owner 批准 → 角色变 editor 且收到开通通知
    const registered = await json('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'editor2',
        password: 'password123',
        inviteCode
      })
    })
    expect(registered.status).toBe(200)
    const editor2Token = registered.body.token as string
    const editor2Id = registered.body.user.id as string
    await json(`/api/projects/${projectId}/request-access`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editor2Token}` },
      body: JSON.stringify({})
    })
    const approved = await json(
      `/api/projects/${projectId}/access-requests/resolve`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ userId: editor2Id, decision: 'approve' })
      }
    )
    expect(approved.status).toBe(200)
    expect(approved.body).toMatchObject({ status: 'approved' })

    const snapshot = await json(`/api/projects/${projectId}`, {
      headers: { Authorization: `Bearer ${editor2Token}` }
    })
    expect(snapshot.body.project.role).toBe('editor')
    const editorNotes = await json('/api/notifications', {
      headers: { Authorization: `Bearer ${editor2Token}` }
    })
    expect(
      (editorNotes.body as any[]).some(
        (item) => item.kind === 'system' && item.projectId === projectId
      )
    ).toBe(true)
  })

  it('restores soft-deleted projects from trash and lets admins force-release leases', async () => {
    const created = await json('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Trash Demo' })
    })
    expect(created.status).toBe(200)
    const projectId = created.body.id

    const removed = await json(`/api/projects/${projectId}/delete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(removed.status).toBe(200)

    const trash = await json('/api/admin/trash', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(trash.status).toBe(200)
    const entry = (trash.body.items as any[]).find(
      (item) => item.projectId === projectId
    )
    expect(entry).toBeTruthy()
    expect(entry.name).toBe('Trash Demo')

    const restored = await json('/api/admin/trash/restore', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ entry: entry.entry })
    })
    expect(restored.status).toBe(200)
    const snapshot = await json(`/api/projects/${projectId}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(snapshot.status).toBe(200)

    // 强制释放：viewer(editor) 持租约时，viewer 自己无法释放别人的、admin 可以
    const team = await json(`/api/projects/${projectId}/team`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    await json(`/api/projects/${projectId}/team`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        ...team.body,
        visibility: 'team',
        members: [{ userId: viewerId, role: 'editor' }]
      })
    })
    const acquired = await json(`/api/projects/${projectId}/lease`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(acquired.status).toBe(200)
    const forced = await json(`/api/projects/${projectId}/lease/release`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({})
    })
    expect(forced.status).toBe(200)
    const after = await json(`/api/projects/${projectId}/lease`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(after.body.lease).toBeNull()
  })

  it('permanently purges trashed projects for admins only', async () => {
    const created = await json('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Purge Demo' })
    })
    expect(created.status).toBe(200)
    const projectId = created.body.id
    const removed = await json(`/api/projects/${projectId}/delete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(removed.status).toBe(200)

    const trash = await json('/api/admin/trash', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    const entry = (trash.body.items as any[]).find(
      (item) => item.projectId === projectId
    )
    expect(entry).toBeTruthy()

    const viewerPurge = await json('/api/admin/trash/purge', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${viewerToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ entry: entry.entry })
    })
    expect(viewerPurge.status).toBe(403)

    const purged = await json('/api/admin/trash/purge', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ entry: entry.entry })
    })
    expect(purged.status).toBe(200)
    expect(purged.body.id).toBe(projectId)

    const trashAfter = await json('/api/admin/trash', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(
      (trashAfter.body.items as any[]).some(
        (item) => item.projectId === projectId
      )
    ).toBe(false)

    const again = await json('/api/admin/trash/purge', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ entry: entry.entry })
    })
    expect(again.status).toBe(404)
  })

  it('creates, renames and deletes canvases on the server (owner/admin included)', async () => {
    const created = await json('/api/projects', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ name: 'Canvas Admin Project' })
    })
    expect(created.status).toBe(200)
    const projectId = created.body.id

    // 非编辑者（viewer1）新建画布被拒（团队可见但无编辑权 → 403）
    const viewerCreate = await json(`/api/projects/${projectId}/canvases`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerToken}` },
      body: JSON.stringify({ name: 'Nope' })
    })
    expect(viewerCreate.status).toBe(403)

    const lease = await json(`/api/projects/${projectId}/lease`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(lease.status).toBe(200)

    const made = await json(`/api/projects/${projectId}/canvases`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: '第二张画布' })
    })
    expect(made.status).toBe(200)
    expect(made.body.canvas.name).toBe('第二张画布')
    expect(made.body.meta.canvases).toHaveLength(2)
    // 新建不改变项目级激活画布（协作下每人停留在自己的画布）
    expect(made.body.meta.activeCanvasId).toBe(made.body.meta.canvases[0].id)
    expect(made.body.meta.activeCanvasId).not.toBe(made.body.canvas.id)
    const secondId = made.body.canvas.id as string

    const renamed = await json(`/api/projects/${projectId}/canvases/rename`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ canvasId: secondId, name: '改名画布' })
    })
    expect(renamed.status).toBe(200)
    expect(
      renamed.body.canvases.find((item: { id: string }) => item.id === secondId)?.name
    ).toBe('改名画布')

    const deleted = await json(`/api/projects/${projectId}/canvases/delete`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ canvasId: secondId })
    })
    expect(deleted.status).toBe(200)
    expect(deleted.body.meta.canvases).toHaveLength(1)

    const lastCanvasId = deleted.body.canvas.id as string
    const rejected = await json(`/api/projects/${projectId}/canvases/delete`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ canvasId: lastCanvasId })
    })
    expect(rejected.status).not.toBe(200)
  })

  it('enforces manager member permissions and transfers ownership', async () => {
    const register = async (name: string) => {
      const response = await json('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          password: 'password123',
          inviteCode
        })
      })
      expect(response.status).toBe(200)
      return {
        token: response.body.token as string,
        id: response.body.user.id as string
      }
    }

    const created = await json('/api/projects', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'Ownership Test', visibility: 'team' })
    })
    expect(created.status).toBe(200)
    const projectId = created.body.id as string

    const manager = await register('manager1')
    const editor = await register('editor1')
    const viewer = await register('viewer2')

    const fetched = await json(`/api/projects/${projectId}/team`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    const baseTeam = fetched.body
    const saved = await json(`/api/projects/${projectId}/team`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-CineLab-Client-Features': 'project-manager'
      },
      body: JSON.stringify({
        ...baseTeam,
        members: [
          { userId: manager.id, role: 'manager' },
          { userId: editor.id, role: 'editor' },
          { userId: viewer.id, role: 'viewer' }
        ]
      })
    })
    expect(saved.status).toBe(200)

    const oldClientDropsManager = await json(
      `/api/projects/${projectId}/team`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ...saved.body,
          members: saved.body.members.filter(
            (member: { userId: string }) => member.userId !== manager.id
          )
        })
      }
    )
    expect(oldClientDropsManager.status).toBe(426)

    const managerDelete = await json(`/api/projects/${projectId}/delete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${manager.token}` }
    })
    expect(managerDelete.status).toBe(403)

    const managerEdit = await json(`/api/projects/${projectId}/team`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${manager.token}`,
        'Content-Type': 'application/json',
        'X-CineLab-Client-Features': 'project-manager'
      },
      body: JSON.stringify({
        ...saved.body,
        members: [
          { userId: manager.id, role: 'manager' },
          { userId: editor.id, role: 'viewer' },
          { userId: viewer.id, role: 'viewer' }
        ]
      })
    })
    expect(managerEdit.status).toBe(200)

    const managerGrant = await json(`/api/projects/${projectId}/team`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${manager.token}`,
        'Content-Type': 'application/json',
        'X-CineLab-Client-Features': 'project-manager'
      },
      body: JSON.stringify({
        ...managerEdit.body,
        members: [
          { userId: manager.id, role: 'manager' },
          { userId: editor.id, role: 'viewer' },
          { userId: viewer.id, role: 'manager' }
        ]
      })
    })
    expect(managerGrant.status).toBe(403)

    const managerOwnerChange = await json(
      `/api/projects/${projectId}/team`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${manager.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ ...managerEdit.body, ownerId: manager.id })
      }
    )
    expect(managerOwnerChange.status).toBe(400)

    const managerTransfer = await json(
      `/api/projects/${projectId}/transfer`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${manager.token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ targetUserId: editor.id })
      }
    )
    expect(managerTransfer.status).toBe(403)

    const transferred = await json(
      `/api/projects/${projectId}/transfer`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          targetUserId: manager.id,
          previousOwnerRole: 'editor'
        })
      }
    )
    expect(transferred.status).toBe(200)
    expect(transferred.body.ownerId).toBe(manager.id)
    expect(
      transferred.body.members.find(
        (member: { userId: string }) => member.userId === manager.id
      )
    ).toBeUndefined()
    expect(
      transferred.body.members.find(
        (member: { userId: string }) => member.userId === baseTeam.ownerId
      )?.role
    ).toBe('editor')

    const fetchedAfter = await json(`/api/projects/${projectId}/team`, {
      headers: { Authorization: `Bearer ${manager.token}` }
    })
    expect(fetchedAfter.status).toBe(200)
    expect(fetchedAfter.body.ownerId).toBe(manager.id)
  })

  it('assigns server admin roles with self and last-admin guards', async () => {
    const users = await json('/api/admin/users', {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    expect(users.status).toBe(200)
    const adminRow = users.body.users.find(
      (user: { role: string }) => user.role === 'admin'
    )
    expect(adminRow).toBeTruthy()

    const selfDemote = await json('/api/admin/users/role', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ userId: adminRow.id, role: 'member' })
    })
    expect(selfDemote.status).toBe(400)

    const promote = await json('/api/admin/users/role', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ userId: viewerId, role: 'admin' })
    })
    expect(promote.status).toBe(200)

    const promotedOverview = await json('/api/admin/overview', {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(promotedOverview.status).toBe(200)

    const demote = await json('/api/admin/users/role', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ userId: viewerId, role: 'member' })
    })
    expect(demote.status).toBe(200)

    const demotedOverview = await json('/api/admin/overview', {
      headers: { Authorization: `Bearer ${viewerToken}` }
    })
    expect(demotedOverview.status).toBe(403)
  })
})
