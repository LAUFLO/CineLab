import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type {
  NotificationKind,
  ProjectComment,
  TeamNotification
} from '@shared/team-schema'
import {
  ANNOTATION_MAX_BODY,
  normalizeAnnotationAnchorType,
  normalizeAnnotationRegion,
  normalizeMentions,
  normalizeNodeIds
} from '@shared/annotation-schema'

interface ProjectCollab {
  comments: ProjectComment[]
}

interface NotificationsFile {
  version: 1
  items: TeamNotification[]
}

export class CollabError extends Error {
  constructor(readonly code: 'not_found' | 'invalid_input') {
    super(code)
  }
}

function projectKey(id: string): string | null {
  return /^[A-Za-z0-9_-]{1,120}$/.test(id) ? id : null
}

const MAX_BODY = 4000

export class CollabStore {
  private readonly dataDir: string
  private readonly projects = new Map<string, ProjectCollab>()
  private notifications: TeamNotification[] | null = null

  constructor(dataDir: string) {
    this.dataDir = dataDir
  }

  private projectFile(id: string): string | null {
    const key = projectKey(id)
    return key ? join(this.dataDir, 'collab', `${key}.json`) : null
  }

  private async loadProject(id: string): Promise<ProjectCollab> {
    const cached = this.projects.get(id)
    if (cached) return cached
    const file = this.projectFile(id)
    if (!file) throw new CollabError('invalid_input')
    let data: ProjectCollab = { comments: [] }
    try {
      const raw = JSON.parse(await fs.readFile(file, 'utf8')) as Partial<ProjectCollab>
      data = {
        comments: Array.isArray(raw.comments) ? raw.comments : []
      }
    } catch {
      // 首次访问或文件损坏时从空数据开始。
    }
    this.projects.set(id, data)
    return data
  }

  private async persistProject(id: string): Promise<void> {
    const data = await this.loadProject(id)
    const file = this.projectFile(id)
    if (!file) throw new CollabError('invalid_input')
    await fs.mkdir(join(this.dataDir, 'collab'), { recursive: true })
    const temp = `${file}.tmp`
    await fs.writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
    await fs.rename(temp, file)
  }

  async comments(projectId: string): Promise<ProjectComment[]> {
    const data = await this.loadProject(projectId)
    return data.comments
      .slice()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async addComment(
    projectId: string,
    authorId: string,
    input: {
      body: string
      mentions?: string[]
      canvasId?: string
      nodeId?: string
      timecode?: number
      anchorType?: 'nodes' | 'area'
      nodeIds?: string[]
      region?: { x: number; y: number; width: number; height: number }
      parentId?: string
    }
  ): Promise<ProjectComment> {
    const body = input.body.trim().slice(0, ANNOTATION_MAX_BODY)
    if (!body) throw new CollabError('invalid_input')
    const data = await this.loadProject(projectId)
    const parentId = input.parentId?.slice(0, 120)
    if (
      parentId &&
      !data.comments.some((comment) => comment.id === parentId)
    ) {
      throw new CollabError('invalid_input')
    }
    const nodeIds = normalizeNodeIds(input.nodeIds)
    const anchorType = normalizeAnnotationAnchorType(input.anchorType)
    const region = normalizeAnnotationRegion(input.region)
    const comment: ProjectComment = {
      id: `comment_${randomUUID()}`,
      projectId,
      canvasId: input.canvasId?.slice(0, 120),
      nodeId: input.nodeId?.slice(0, 120),
      timecode:
        typeof input.timecode === 'number' && Number.isFinite(input.timecode)
          ? Math.max(0, input.timecode)
          : undefined,
      ...(anchorType ? { anchorType } : {}),
      ...(nodeIds ? { nodeIds } : {}),
      ...(region ? { region } : {}),
      ...(parentId ? { parentId } : {}),
      version: 1,
      authorId,
      body,
      mentions: Array.isArray(input.mentions)
        ? [
            ...new Set(
              input.mentions.filter(
                (id): id is string => typeof id === 'string' && id.length > 0
              )
            )
          ]
        : [],
      resolved: false,
      createdAt: new Date().toISOString()
    }
    data.comments.push(comment)
    await this.persistProject(projectId)
    return comment
  }

  async getComment(
    projectId: string,
    commentId: string
  ): Promise<ProjectComment | null> {
    const data = await this.loadProject(projectId)
    return data.comments.find((comment) => comment.id === commentId) ?? null
  }

  async updateComment(
    projectId: string,
    commentId: string,
    input: { body?: string; mentions?: string[] }
  ): Promise<ProjectComment> {
    const data = await this.loadProject(projectId)
    const comment = data.comments.find((item) => item.id === commentId)
    if (!comment) throw new CollabError('not_found')
    if (typeof input.body === 'string') {
      const body = input.body.trim().slice(0, ANNOTATION_MAX_BODY)
      if (!body) throw new CollabError('invalid_input')
      comment.body = body
      comment.version += 1
      comment.updatedAt = new Date().toISOString()
    }
    if (Array.isArray(input.mentions)) {
      comment.mentions = normalizeMentions(input.mentions) ?? []
    }
    await this.persistProject(projectId)
    return comment
  }

  async resolveComment(
    projectId: string,
    commentId: string,
    resolved: boolean
  ): Promise<ProjectComment> {
    const data = await this.loadProject(projectId)
    const comment = data.comments.find((item) => item.id === commentId)
    if (!comment) throw new CollabError('not_found')
    comment.resolved = resolved
    await this.persistProject(projectId)
    return comment
  }

  async deleteComment(
    projectId: string,
    commentId: string
  ): Promise<string[]> {
    const data = await this.loadProject(projectId)
    if (!data.comments.some((item) => item.id === commentId)) {
      throw new CollabError('not_found')
    }
    const removed = new Set<string>([commentId])
    let changed = true
    while (changed) {
      changed = false
      for (const comment of data.comments) {
        if (comment.parentId && removed.has(comment.parentId)) {
          if (!removed.has(comment.id)) {
            removed.add(comment.id)
            changed = true
          }
        }
      }
    }
    data.comments = data.comments.filter((item) => !removed.has(item.id))
    await this.persistProject(projectId)
    return [...removed]
  }

  private async loadNotifications(): Promise<TeamNotification[]> {
    if (this.notifications) return this.notifications
    try {
      const raw = JSON.parse(
        await fs.readFile(join(this.dataDir, 'notifications.json'), 'utf8')
      ) as NotificationsFile
      this.notifications = Array.isArray(raw.items) ? raw.items : []
    } catch {
      this.notifications = []
    }
    return this.notifications
  }

  private async persistNotifications(): Promise<void> {
    const items = await this.loadNotifications()
    const file = join(this.dataDir, 'notifications.json')
    await fs.mkdir(this.dataDir, { recursive: true })
    const temp = `${file}.tmp`
    await fs.writeFile(
      temp,
      `${JSON.stringify({ version: 1, items } satisfies NotificationsFile, null, 2)}\n`,
      'utf8'
    )
    await fs.rename(temp, file)
  }

  async notify(
    userId: string,
    input: {
      kind: NotificationKind
      title?: string
      body?: string
      titleKey?: string
      titleParams?: Record<string, string>
      bodyKey?: string
      bodyParams?: Record<string, string>
      projectId?: string
      commentId?: string
      canvasId?: string
      actorId?: string
    }
  ): Promise<TeamNotification> {
    const items = await this.loadNotifications()
    const notification: TeamNotification = {
      id: `notification_${randomUUID()}`,
      userId,
      projectId: input.projectId,
      kind: input.kind,
      title: (input.title ?? '').slice(0, 200),
      body: (input.body ?? '').slice(0, 1000),
      ...(input.titleKey ? { titleKey: input.titleKey } : {}),
      ...(input.titleParams ? { titleParams: input.titleParams } : {}),
      ...(input.bodyKey ? { bodyKey: input.bodyKey } : {}),
      ...(input.bodyParams ? { bodyParams: input.bodyParams } : {}),
      read: false,
      createdAt: new Date().toISOString(),
      ...(input.commentId ? { commentId: input.commentId } : {}),
      ...(input.canvasId ? { canvasId: input.canvasId } : {}),
      ...(input.actorId ? { actorId: input.actorId } : {})
    }
    items.push(notification)
    await this.persistNotifications()
    return notification
  }

  async notificationsFor(userId: string): Promise<TeamNotification[]> {
    const items = await this.loadNotifications()
    return items
      .filter((item) => item.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async markRead(userId: string, ids?: string[]): Promise<void> {
    const items = await this.loadNotifications()
    const selected = ids?.length ? new Set(ids) : null
    for (const item of items) {
      if (item.userId !== userId) continue
      if (!selected || selected.has(item.id)) item.read = true
    }
    await this.persistNotifications()
  }
}
