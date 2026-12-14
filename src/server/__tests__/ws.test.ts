import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { WebSocket, type WebSocketServer } from 'ws'
import { createServer } from '../http'
import { attachCollabServer } from '../ws'
import type { ServerConfig } from '../config'
import { defaultTeam } from '../acl'

let root = ''
let server: Server
let hub: WebSocketServer
let baseWs = ''
let baseHttp = ''
let projectId = ''
let adminToken = ''
let memberToken = ''
let memberId = ''
let adminId = ''
let ctx: ReturnType<typeof createServer>['ctx']

beforeAll(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'cinelab-ws-'))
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
  const admin = await created.ctx.users.ensureAdmin('admin', 'test12345')
  adminId = admin.id
  const member = await created.ctx.users.create({
    name: 'member',
    password: 'password123',
    role: 'member'
  })
  memberId = member.id
  const project = await created.ctx.projects.createProject('WS', admin.id)
  projectId = project.id
  const team = await created.ctx.projects.getTeam(project.id)
  await created.ctx.projects.setTeam(
    project.id,
    {
      ...(team ?? defaultTeam(admin.id, 'team')),
      visibility: 'team',
      editPolicy: 'owner',
      concurrentEdit: false
    },
    admin.id,
    true
  )
  created.ctx.leases.acquire(project.id, admin.id)
  adminToken = created.ctx.sessions.create(admin.id)
  memberToken = created.ctx.sessions.create(member.id)

  hub = attachCollabServer(server, created.ctx)
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', resolve)
  )
  baseWs = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/ws`
  baseHttp = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterAll(async () => {
  hub.close()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await fs.rm(root, { recursive: true, force: true })
})

function connect(token: string, apiVersion = '1'): Promise<WebSocket> {
  const ws = new WebSocket(
    `${baseWs}?token=${encodeURIComponent(token)}&projectId=${encodeURIComponent(projectId)}&apiVersion=${apiVersion}&clientVersion=0.6.3`
  )
  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString()) as Record<string, unknown>
      const buffer = buffers.get(ws) ?? []
      buffer.push(message)
      buffers.set(ws, buffer)
    } catch {
      // ignore
    }
  })
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve(ws))
    ws.once('error', reject)
  })
}

const buffers = new WeakMap<WebSocket, Array<Record<string, unknown>>>()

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

function send(ws: WebSocket, value: unknown): void {
  ws.send(JSON.stringify(value))
}

describe('collaboration websocket', () => {
  it('broadcasts presence and forwards ops with ACL/lease checks', async () => {
    const admin = await connect(adminToken)
    expect((await nextMessage(admin, (m) => m.type === 'welcome')).type).toBe(
      'welcome'
    )

    const presencePromise = nextMessage(
      admin,
      (m) =>
        m.type === 'presence' &&
        Array.isArray(m.users) &&
        m.users.length === 2
    )
    const member = await connect(memberToken)
    await nextMessage(member, (m) => m.type === 'welcome')
    const presence = await presencePromise
    expect(presence.users).toHaveLength(2)

    const updatedPromise = nextMessage(
      admin,
      (m) =>
        m.type === 'presence' &&
        Array.isArray(m.users) &&
        (m.users as Array<{ nodeId?: string }>).some(
          (user) => user.nodeId === 'node_1'
        )
    )
    send(member, {
      type: 'presence',
      nodeId: 'node_1',
      viewport: { x: 10, y: 20, zoom: 1.5 },
      cursor: { x: 100, y: 200 },
      editingNodeId: 'node_1'
    })
    const updated = await updatedPromise
    expect(updated.type).toBe('presence')
    const presenceUser = (
      updated.users as Array<{
        nodeId?: string
        viewport?: { x: number; y: number; zoom: number }
        cursor?: { x: number; y: number }
      }>
    ).find((user) => user.nodeId === 'node_1')
    expect(presenceUser?.viewport).toEqual({ x: 10, y: 20, zoom: 1.5 })
    expect(presenceUser?.cursor).toEqual({ x: 100, y: 200 })
    expect(
      (presenceUser as { editingNodeId?: string } | undefined)?.editingNodeId
    ).toBe('node_1')

    const opPromise = nextMessage(member, (m) => m.type === 'op')
    send(admin, { type: 'op', op: { kind: 'canvas', nodeId: 'node_1' } })
    const op = await opPromise
    expect(op.actorId).toBeTruthy()

    const deniedPromise = nextMessage(
      member,
      (m) => m.type === 'error' && m.code === 'forbidden'
    )
    send(member, { type: 'op', op: { kind: 'canvas', nodeId: 'node_1' } })
    const denied = await deniedPromise
    expect(denied.code).toBe('forbidden')

    admin.close()
    member.close()
  })

  it('does not emit conflict notifications for concurrent same-node edits', async () => {
    const team = await ctx.projects.getTeam(projectId)
    await ctx.projects.setTeam(
      projectId,
      {
        ...(team ?? defaultTeam(adminId, 'team')),
        visibility: 'team',
        editPolicy: 'members',
        concurrentEdit: true,
        members: [
          ...(team?.members ?? []).filter(
            (member) => member.userId !== memberId
          ),
          { userId: memberId, role: 'editor' }
        ]
      },
      adminId,
      true
    )

    const admin = await connect(adminToken)
    await nextMessage(admin, (m) => m.type === 'welcome')
    const member = await connect(memberToken)
    await nextMessage(member, (m) => m.type === 'welcome')

    const patch = {
      type: 'op',
      op: {
        kind: 'canvas-ops',
        ops: [
          {
            kind: 'node-patch',
            id: 'node_conflict',
            data: { title: 'A' },
            before: { data: { title: 'Base' } }
          }
        ]
      }
    }
    send(admin, patch)
    await nextMessage(member, (m) => m.type === 'op')

    const forwarded = nextMessage(admin, (m) => m.type === 'op')
    send(member, {
      type: 'op',
      op: {
        kind: 'canvas-ops',
        ops: [
          {
            kind: 'node-patch',
            id: 'node_conflict',
            data: { title: 'B' },
            before: { data: { title: 'A' } }
          }
        ]
      }
    })
    await forwarded
    await new Promise((resolve) => setTimeout(resolve, 400))
    const memberMessages = buffers.get(member) ?? []
    expect(memberMessages.some((m) => m.type === 'conflict')).toBe(false)

    admin.close()
    member.close()
  })

  it('pushes mention and task notifications to the target user', async () => {
    const member = await connect(memberToken)
    await nextMessage(member, (m) => m.type === 'welcome')

    const mentionPromise = nextMessage(
      member,
      (m) =>
        m.type === 'notification' &&
        (m.notification as { kind?: string }).kind === 'mention'
    )
    const commentResponse = await fetch(
      `${baseHttp}/api/projects/${projectId}/comments`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          body: 'hello @member',
          mentions: [memberId]
        })
      }
    )
    expect(commentResponse.ok).toBe(true)
    const mention = await mentionPromise
    expect((mention.notification as { userId: string }).userId).toBe(memberId)

    member.close()
  })

  it('forwards a 1000-node op batch under 600ms', async () => {
    const admin = await connect(adminToken)
    await nextMessage(admin, (m) => m.type === 'welcome')
    const member = await connect(memberToken)
    await nextMessage(member, (m) => m.type === 'welcome')

    const ops = Array.from({ length: 1000 }, (_, index) => ({
      kind: 'node-add',
      node: {
        id: `latency_${index}`,
        type: 'cine',
        position: { x: index * 10, y: 0 },
        data: { title: `Node ${index}`, kind: 'text' },
        style: { width: 220, height: 160 }
      }
    }))
    const start = performance.now()
    send(admin, { type: 'op', op: { kind: 'canvas-ops', ops } })
    const forwarded = await nextMessage(member, (m) => m.type === 'op')
    const elapsed = performance.now() - start
    const forwardedOps = (forwarded.op as { ops: unknown[] }).ops
    expect(forwardedOps).toHaveLength(1000)
    expect(elapsed).toBeLessThan(600)
    console.log(`[latency] ws forward 1000-node batch: ${elapsed.toFixed(2)}ms`)

    admin.close()
    member.close()
  })

  it('keeps old clients connected but rejects their ops', async () => {
    const old = await connect(memberToken, '0')
    await nextMessage(old, (m) => m.type === 'welcome')
    send(old, { type: 'op', op: { kind: 'canvas', nodeId: 'node_1' } })
    const error = await nextMessage(old, (m) => m.type === 'error')
    expect(error.code).toBe('client_outdated')
    old.close()
  })

  it('supports 50 concurrent online connections', async () => {    const started = Date.now()
    const clients = await Promise.all(
      Array.from({ length: 50 }, () => connect(memberToken))
    )
    try {
      const last = clients[clients.length - 1]
      const presence = await nextMessage(
        last,
        (m) =>
          m.type === 'presence' &&
          Array.isArray(m.users) &&
          m.users.length === 50
      )
      expect(presence.users).toHaveLength(50)
      console.log(
        `[latency] 50 online connections ready: ${Date.now() - started}ms`
      )
    } finally {
      await Promise.all(
        clients.map(
          (ws) =>
            new Promise<void>((resolve) => {
              if (ws.readyState === WebSocket.CLOSED) {
                resolve()
                return
              }
              ws.once('close', () => resolve())
              ws.close()
            })
        )
      )
    }
  }, 15_000)

  it('applies canvas ops to stored canvas so snapshots include them without a save', async () => {
    const admin = await connect(adminToken)
    await nextMessage(admin, (m) => m.type === 'welcome')
    const member = await connect(memberToken)
    await nextMessage(member, (m) => m.type === 'welcome')

    const before = await ctx.projects.snapshot(projectId)
    const canvasId = before?.canvas.id as string
    const forwarded = nextMessage(member, (m) => m.type === 'op')
    send(admin, {
      type: 'op',
      op: {
        kind: 'canvas-ops',
        canvasId,
        ops: [
          {
            kind: 'node-add',
            node: {
              id: 'server_applied_node',
              type: 'cine',
              position: { x: 1, y: 2 },
              data: { title: 'Applied', kind: 'text' },
              style: { width: 220, height: 160 }
            }
          }
        ]
      }
    })
    await forwarded

    const after = await ctx.projects.snapshot(projectId, canvasId)
    expect(
      after?.canvas.nodes.some((node) => node.id === 'server_applied_node')
    ).toBe(true)
    const removed = await ctx.projects.snapshot(projectId, canvasId)
    expect(removed?.canvasHash).toBe(after?.canvasHash)

    admin.close()
    member.close()
  })
})
