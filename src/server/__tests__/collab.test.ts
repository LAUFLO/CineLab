import { afterEach, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { CollabStore, CollabError } from '../collab'

const created: string[] = []

async function tempDir(): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'cinelab-collab-'))
  created.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(
    created.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true }))
  )
})

describe('project collaboration store', () => {
  it('adds and resolves comments with mentions', async () => {
    const store = new CollabStore(await tempDir())
    const comment = await store.addComment('project_1', 'user_a', {
      body: 'Looks good @user_b',
      mentions: ['user_b'],
      nodeId: 'node_1',
      timecode: 3.5
    })
    expect(comment.resolved).toBe(false)
    expect(comment.mentions).toEqual(['user_b'])
    expect(comment.nodeId).toBe('node_1')
    expect(comment.timecode).toBe(3.5)

    const list = await store.comments('project_1')
    expect(list).toHaveLength(1)

    const resolved = await store.resolveComment(
      'project_1',
      comment.id,
      true
    )
    expect(resolved.resolved).toBe(true)
  })

  it('stores annotation anchors and deletes reply threads', async () => {
    const store = new CollabStore(await tempDir())
    const root = await store.addComment('project_1', 'user_a', {
      body: 'Area annotation',
      canvasId: 'canvas_1',
      anchorType: 'area',
      region: { x: 10, y: 20, width: 300, height: 200 },
      mentions: ['user_b']
    })
    expect(root.anchorType).toBe('area')
    expect(root.region).toEqual({ x: 10, y: 20, width: 300, height: 200 })
    expect(root.canvasId).toBe('canvas_1')

    const nodeComment = await store.addComment('project_1', 'user_a', {
      body: 'Node annotation',
      canvasId: 'canvas_1',
      anchorType: 'nodes',
      nodeIds: ['node_1', 'node_2'],
      nodeId: 'node_1'
    })
    expect(nodeComment.nodeIds).toEqual(['node_1', 'node_2'])

    const reply = await store.addComment('project_1', 'user_b', {
      body: 'Reply',
      canvasId: 'canvas_1',
      parentId: root.id
    })
    expect(reply.parentId).toBe(root.id)
    await expect(
      store.addComment('project_1', 'user_b', {
        body: 'Orphan reply',
        parentId: 'comment_missing'
      })
    ).rejects.toThrow(CollabError)

    const removed = await store.deleteComment('project_1', root.id)
    expect(removed.sort()).toEqual([root.id, reply.id].sort())
    expect(await store.comments('project_1')).toHaveLength(1)
  })

  it('records notifications with comment and canvas targets', async () => {
    const store = new CollabStore(await tempDir())
    const notification = await store.notify('user_a', {
      kind: 'mention',
      title: 'Mentioned',
      body: 'Look here',
      projectId: 'project_1',
      commentId: 'comment_1',
      canvasId: 'canvas_1'
    })
    expect(notification.commentId).toBe('comment_1')
    expect(notification.canvasId).toBe('canvas_1')
  })

  it('updates comment body, mentions and version', async () => {
    const store = new CollabStore(await tempDir())
    const comment = await store.addComment('project_1', 'user_a', {
      body: 'Draft note',
      mentions: ['user_b']
    })
    const updated = await store.updateComment('project_1', comment.id, {
      body: 'Edited note',
      mentions: ['user_c']
    })
    expect(updated.body).toBe('Edited note')
    expect(updated.mentions).toEqual(['user_c'])
    expect(updated.version).toBe(2)
    expect(updated.updatedAt).toBeTruthy()
    await expect(
      store.updateComment('project_1', comment.id, { body: '   ' })
    ).rejects.toThrow(CollabError)
  })

  it('drops legacy reviews/tasks fields when loading old collab files', async () => {
    const dir = await tempDir()
    const collabDir = join(dir, 'collab')
    await fs.mkdir(collabDir, { recursive: true })
    await fs.writeFile(
      join(collabDir, 'project_1.json'),
      JSON.stringify({
        comments: [
          {
            id: 'comment_old',
            projectId: 'project_1',
            version: 1,
            authorId: 'user_a',
            body: 'legacy note',
            mentions: [],
            resolved: false,
            createdAt: '2026-01-01T00:00:00.000Z'
          }
        ],
        reviews: [{ id: 'review_1', projectId: 'project_1', status: 'approved', note: 'ok', authorId: 'user_a', createdAt: '2026-01-01T00:00:00.000Z' }],
        tasks: [{ id: 'task_1', projectId: 'project_1', title: 'old task', status: 'todo', createdBy: 'user_a', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }]
      }),
      'utf8'
    )
    const store = new CollabStore(dir)
    const comments = await store.comments('project_1')
    expect(comments).toHaveLength(1)
    expect(comments[0].body).toBe('legacy note')

    await store.addComment('project_1', 'user_a', { body: 'new note' })
    const persisted = JSON.parse(
      await fs.readFile(join(collabDir, 'project_1.json'), 'utf8')
    ) as Record<string, unknown>
    expect(persisted.comments).toHaveLength(2)
    expect('reviews' in persisted).toBe(false)
    expect('tasks' in persisted).toBe(false)
  })

  it('stores notifications per user and marks them read', async () => {
    const store = new CollabStore(await tempDir())
    await store.notify('user_a', {
      kind: 'comment',
      title: 'New comment',
      body: 'Someone commented',
      projectId: 'project_1'
    })
    await store.notify('user_b', {
      kind: 'system',
      title: 'System notice',
      body: 'Something happened',
      projectId: 'project_1'
    })

    const a = await store.notificationsFor('user_a')
    expect(a).toHaveLength(1)
    expect(a[0].read).toBe(false)

    await store.markRead('user_a')
    expect((await store.notificationsFor('user_a'))[0].read).toBe(true)
    expect((await store.notificationsFor('user_b'))[0].read).toBe(false)
  })

  it('rejects invalid project ids and empty comments', async () => {
    const store = new CollabStore(await tempDir())
    await expect(store.comments('../bad')).rejects.toThrow(CollabError)
    await expect(
      store.addComment('project_1', 'user_a', { body: '   ' })
    ).rejects.toThrow(CollabError)
  })
})
