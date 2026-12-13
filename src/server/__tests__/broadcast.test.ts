import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { WebSocket } from 'ws'
import { createServer } from '../http'
import { attachCollabServer } from '../ws'
import type { ServerConfig } from '../config'
import { defaultTeam } from '../acl'

let root = ''
let server: Server
let hub: ReturnType<typeof attachCollabServer>
let baseHttp = ''
let baseWs = ''
let projectId = ''
let adminId = ''
let memberId = ''
let adminToken = ''
let memberToken = ''
let ctx: ReturnType<typeof createServer>['ctx']

async function api(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  return fetch(`${baseHttp}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-CineLab-Api-Version': '1',
      'X-CineLab-Client-Version': '0.6.3',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {})
    }
  })
}

async function login(name: string, password: string): Promise<string> {
  const response = await api('/api/auth/login', '', {
    method: 'POST',
    body: JSON.stringify({ name, password })
  })
  expect(response.status).toBe(200)
  const data = (await response.json()) as { token: string }
  return data.token
}

const buffers = new WeakMap<WebSocket, Array<Record<string, unknown>>>()

function connect(token: string): Promise<WebSocket> {
  const ws = new WebSocket(
    `${baseWs}?token=${encodeURIComponent(token)}&projectId=${encodeURIComponent(projectId)}&apiVersion=1&clientVersion=0.6.3`
  )
  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString()) as Record<string, unknown>
      const buffer = buffers.get(ws) ?? []
      buffer.push(message)
      buffers.set(ws, buffer)
    } catch {
      // ignore malformed
    }
  })
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve(ws))
    ws.once('error', reject)
  })
}

function nextMessage(
  ws: WebSocket,
  predicate: (message: Record<string, unknown>) => boolean
): Promise<Record<string, unknown>> {
  const buffered = buffers.get(ws) ?? []
  const index = buffered.findIndex(predicate)
  if (index >= 0) {
    const [message] = buffered.splice(index, 1)
    return Promise.resolve(message)
  }
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      ws.off('message', onMessage)
      reject(new Error('ws message timeout'))
    }, 4000)
    const onMessage = (data: WebSocket.RawData): void => {
      try {
        const message = JSON.parse(data.toString()) as Record<string, unknown>
        if (!predicate(message)) return
        clearTimeout(timeout)
        ws.off('message', onMessage)
        resolve(message)
      } catch {
        // ignore malformed
      }
    }
    ws.on('message', onMessage)
  })
}

beforeAll(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'cinelab-broadcast-'))
  const config: ServerConfig = {
    host: '127.0.0.1',
    port: 0,
    dataDir: root,
    adminName: 'admin',
    adminPassword: 'test12345',
    version: '0.1.0'
  }
  const created = createServer(config)
  ctx = created.ctx
  server = created.server
  const admin = await ctx.users.ensureAdmin('admin', 'test12345')
  adminId = admin.id
  const member = await ctx.users.create({
    name: 'member',
    password: 'password123',
    role: 'member'
  })
  memberId = member.id
  const project = await ctx.projects.createProject('Broadcast', adminId)
  projectId = project.id
  const team = await ctx.projects.getTeam(project.id)
  await ctx.projects.setTeam(
    project.id,
    {
      ...(team ?? defaultTeam(adminId, 'team')),
      visibility: 'team',
      editPolicy: 'owner',
      concurrentEdit: false
    },
    adminId,
    true
  )
  adminToken = ctx.sessions.create(adminId)
  memberToken = ctx.sessions.create(memberId)
  hub = attachCollabServer(server, ctx)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseHttp = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  baseWs = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`
  adminToken = await login('admin', 'test12345')
  memberToken = await login('member', 'password123')
})

afterAll(async () => {
  for (const client of hub.clients) client.terminate()
  hub.close()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await fs.rm(root, { recursive: true, force: true })
})

describe('team project broadcasts', () => {
  it('broadcasts team updates and member removal', async () => {
    const ws = await connect(adminToken)
    await nextMessage(ws, (message) => message.type === 'welcome')
    const memberView = await api(
      `/api/projects/${projectId}/team`,
      memberToken
    )
    expect(memberView.status).toBe(200)
    const team = (await (
      await api(`/api/projects/${projectId}/team`, adminToken)
    ).json()) as Record<string, unknown>

    const updated = nextMessage(
      ws,
      (message) => message.type === 'team_updated'
    )
    const response = await api(`/api/projects/${projectId}/team`, adminToken, {
      method: 'PUT',
      body: JSON.stringify({
        ...team,
        members: [{ userId: memberId, role: 'editor' }]
      })
    })
    expect(response.status).toBe(200)
    const event = await updated
    expect((event.team as { members?: unknown[] }).members).toHaveLength(1)

    const removed = nextMessage(
      ws,
      (message) =>
        message.type === 'member_removed' && message.userId === memberId
    )
    const removeResponse = await api(
      `/api/projects/${projectId}/team`,
      adminToken,
      {
        method: 'PUT',
        body: JSON.stringify({
          ...team,
          members: []
        })
      }
    )
    expect(removeResponse.status).toBe(200)
    expect((await removed).type).toBe('member_removed')
    ws.close()
  })

  it('broadcasts lease acquire and release', async () => {
    ctx.leases.release(projectId, adminId)
    const ws = await connect(memberToken)
    await nextMessage(ws, (message) => message.type === 'welcome')

    const acquired = nextMessage(
      ws,
      (message) => message.type === 'lease_updated' && message.lease !== null
    )
    const acquireResponse = await api(
      `/api/projects/${projectId}/lease`,
      adminToken,
      { method: 'POST' }
    )
    expect(acquireResponse.status).toBe(200)
    const acquireEvent = await acquired
    expect((acquireEvent.lease as { userId: string }).userId).toBe(adminId)

    const released = nextMessage(
      ws,
      (message) => message.type === 'lease_updated' && message.lease === null
    )
    const releaseResponse = await api(
      `/api/projects/${projectId}/lease/release`,
      adminToken,
      { method: 'POST' }
    )
    expect(releaseResponse.status).toBe(200)
    expect((await released).lease).toBeNull()
    ws.close()
  })

  it('broadcasts project rename', async () => {
    const ws = await connect(adminToken)
    await nextMessage(ws, (message) => message.type === 'welcome')
    const renamed = nextMessage(
      ws,
      (message) =>
        message.type === 'project_renamed' &&
        message.projectId === projectId
    )
    const response = await api(
      `/api/projects/${projectId}/rename`,
      adminToken,
      {
        method: 'POST',
        body: JSON.stringify({ name: 'Broadcast renamed' })
      }
    )
    expect(response.status).toBe(200)
    expect((await renamed).name).toBe('Broadcast renamed')
    ws.close()
  })

  it('broadcasts annotation comment create, resolve and delete', async () => {
    const ws = await connect(adminToken)
    await nextMessage(ws, (message) => message.type === 'welcome')

    const created = nextMessage(
      ws,
      (message) => message.type === 'comment-created'
    )
    const createResponse = await api(
      `/api/projects/${projectId}/comments`,
      memberToken,
      {
        method: 'POST',
        body: JSON.stringify({
          body: 'Area note @admin',
          canvasId: 'canvas_1',
          anchorType: 'area',
          region: { x: 1, y: 2, width: 300, height: 200 },
          mentions: [adminId, 'user_missing']
        })
      }
    )
    expect(createResponse.status).toBe(200)
    const createdEvent = await created
    const comment = createdEvent.comment as {
      id: string
      canvasId?: string
      region?: { width: number }
      mentions: string[]
    }
    expect(comment.canvasId).toBe('canvas_1')
    expect(comment.region?.width).toBe(300)
    expect(comment.mentions).toContain(adminId)
    expect(comment.mentions).not.toContain('user_missing')

    const updated = nextMessage(
      ws,
      (message) => message.type === 'comment-updated'
    )
    const updateResponse = await api(
      `/api/projects/${projectId}/comments/${comment.id}`,
      memberToken,
      {
        method: 'PATCH',
        body: JSON.stringify({ body: 'Edited area note' })
      }
    )
    expect(updateResponse.status).toBe(200)
    const updatedEvent = await updated
    expect(
      (updatedEvent.comment as { body: string }).body
    ).toBe('Edited area note')

    const resolved = nextMessage(
      ws,
      (message) => message.type === 'comment-resolved'
    )
    const resolveResponse = await api(
      `/api/projects/${projectId}/comments/${comment.id}`,
      memberToken,
      { method: 'PATCH', body: JSON.stringify({ resolved: true }) }
    )
    expect(resolveResponse.status).toBe(200)
    const resolvedEvent = await resolved
    expect(
      (resolvedEvent.comment as { resolved: boolean }).resolved
    ).toBe(true)

    const deleted = nextMessage(
      ws,
      (message) => message.type === 'comment-deleted'
    )
    const deleteResponse = await api(
      `/api/projects/${projectId}/comments/${comment.id}`,
      memberToken,
      { method: 'DELETE' }
    )
    expect(deleteResponse.status).toBe(200)
    const deletedEvent = await deleted
    expect(deletedEvent.commentIds).toContain(comment.id)
    ws.close()
  })

  it('broadcasts project deletion', async () => {
    const ws = await connect(adminToken)
    await nextMessage(ws, (message) => message.type === 'welcome')
    const deleted = nextMessage(
      ws,
      (message) =>
        message.type === 'project_deleted' && message.projectId === projectId
    )
    const response = await api(`/api/projects/${projectId}/delete`, adminToken, {
      method: 'POST'
    })
    expect(response.status).toBe(200)
    expect((await deleted).type).toBe('project_deleted')
    ws.close()
  })
})
