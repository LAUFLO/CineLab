import { useEffect, useMemo, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { ProjectComment } from '@shared/team-schema'
import { Button, IconButton, Popover } from '../components/ui'
import { Icon } from '../components/Icon'
import { useAnnotationStore } from '../stores/annotations'
import { useTeamStore } from '../stores/team'
import { useCanvasStore, type CanvasNode } from '../stores/canvas'
import { useProjectStore } from '../stores/project'
import { useTimelineStore } from '../stores/timeline'
import { useStudioStore } from '../stores/studio'
import { useUIStore } from '../stores/ui'
import { locateAnnotation } from '../canvas/annotate-locate'
import {
  annotationThreads,
  commentToAnnotation
} from '../canvas/annotation-model'
import { annotationColor } from '../canvas/annotation-style'
import { ProjectMembersPanel } from './ProjectMembersPanel'
import { focusViewportForNode, formatTimecode } from './collab-locate'

type Tab = 'comments' | 'project'
type CommentFilter = 'all' | 'canvas' | 'unresolved' | 'mentions'

const TABS: Tab[] = ['comments', 'project']
const COMMENT_FILTERS: CommentFilter[] = [
  'all',
  'canvas',
  'unresolved',
  'mentions'
]

function nodeLabel(node: CanvasNode): string {
  const title = (node.data as { title?: unknown }).title
  return typeof title === 'string' && title.trim() ? title : node.type
}

function memberName(
  users: Array<{ id: string; name: string }>,
  id: string
): string {
  return users.find((user) => user.id === id)?.name ?? id
}

function threadLatestActivity(thread: {
  root: ProjectComment
  replies: ProjectComment[]
}): string {
  let latest = thread.root.createdAt
  for (const reply of thread.replies) {
    if (reply.createdAt > latest) latest = reply.createdAt
  }
  return latest
}

function threadMentionsUser(
  thread: { root: ProjectComment; replies: ProjectComment[] },
  userId: string | undefined
): boolean {
  if (!userId) return false
  return (
    thread.root.mentions.includes(userId) ||
    thread.replies.some((reply) => reply.mentions.includes(userId))
  )
}

/**
 * 协作浮窗（锚定 TopBar 协作按钮）：批注是索引收件箱，点条目去画布处理；
 * 项目页是项目主页（信息/成员/快照/危险操作）。不在此写批注或回复。
 */
export function ProjectCollabDialog({
  open,
  onClose,
  serverId,
  projectId,
  initialTab = 'comments',
  anchorRef
}: {
  open: boolean
  onClose: () => void
  serverId: string
  projectId: string
  initialTab?: Tab
  anchorRef: RefObject<HTMLElement | null>
}) {
  const { t } = useTranslation()
  const users = useTeamStore((state) => state.users)
  const comments = useTeamStore((state) => state.comments)
  const notifications = useTeamStore((state) => state.notifications)
  const presenceUsers = useTeamStore((state) => state.presenceUsers)
  const realtimeConnected = useTeamStore((state) => state.realtimeConnected)
  const pendingOps = useTeamStore((state) => state.pendingOps)
  const error = useTeamStore((state) => state.error)
  const loadUsers = useTeamStore((state) => state.loadUsers)
  const loadComments = useTeamStore((state) => state.loadComments)
  const teamUser = useTeamStore((state) => state.user)
  const role = useTeamStore((state) => state.access?.role)
  const deleteProject = useTeamStore((state) => state.deleteProject)
  const loadNotifications = useTeamStore((state) => state.loadNotifications)
  const markNotificationsRead = useTeamStore(
    (state) => state.markNotificationsRead
  )
  const projectName = useProjectStore((state) => state.name)
  const canvasId = useProjectStore((state) => state.canvasId)
  const canvasName = useProjectStore((state) => state.canvasName)
  const canvases = useProjectStore((state) => state.canvases)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  const [tab, setTab] = useState<Tab>('comments')
  const [commentFilter, setCommentFilter] =
    useState<CommentFilter>('unresolved')

  useEffect(() => {
    if (open) setTab(initialTab)
  }, [open, initialTab])

  useEffect(() => {
    if (!open) return
    void loadUsers()
    void loadComments(projectId)
    void loadNotifications()
    void markNotificationsRead()
  }, [
    open,
    projectId,
    loadUsers,
    loadComments,
    loadNotifications,
    markNotificationsRead
  ])

  const scopedComments = useMemo(
    () => comments.filter((comment) => comment.projectId === projectId),
    [comments, projectId]
  )
  const threads = useMemo(
    () =>
      [...annotationThreads(scopedComments)].sort((a, b) =>
        threadLatestActivity(b).localeCompare(threadLatestActivity(a))
      ),
    [scopedComments]
  )
  const replyCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const thread of threads) map.set(thread.root.id, thread.replies.length)
    return map
  }, [threads])
  const roots = useMemo(
    () => threads.map((thread) => thread.root),
    [threads]
  )
  const counts = useMemo(() => {
    const me = teamUser?.id
    return {
      all: roots.length,
      canvas: roots.filter(
        (comment) => !comment.canvasId || comment.canvasId === canvasId
      ).length,
      unresolved: roots.filter((comment) => !comment.resolved).length,
      mentions: threads.filter((thread) => threadMentionsUser(thread, me))
        .length
    }
  }, [roots, threads, canvasId, teamUser])
  const filteredRoots = useMemo(() => {
    if (commentFilter === 'unresolved') {
      return roots.filter((comment) => !comment.resolved)
    }
    if (commentFilter === 'mentions') {
      const ids = new Set(
        threads
          .filter((thread) => threadMentionsUser(thread, teamUser?.id))
          .map((thread) => thread.root.id)
      )
      return roots.filter((comment) => ids.has(comment.id))
    }
    if (commentFilter === 'canvas') {
      return roots.filter(
        (comment) => !comment.canvasId || comment.canvasId === canvasId
      )
    }
    return roots
  }, [roots, threads, commentFilter, canvasId, teamUser])

  const unread = notifications.filter((item) => !item.read).length

  const locateTimecode = (seconds: number): void => {
    useTimelineStore.getState().setPlayhead(seconds * 1000)
    useStudioStore.getState().openStudio()
    onClose()
  }

  const openComment = async (comment: ProjectComment): Promise<void> => {
    const annotation = commentToAnnotation(comment)
    if (annotation) {
      onClose()
      const located = await locateAnnotation(annotation)
      if (located) {
        useAnnotationStore
          .getState()
          .openDetail(annotation.id, { keepSelection: true })
      }
      return
    }
    if (typeof comment.timecode === 'number') {
      locateTimecode(comment.timecode)
      return
    }
    if (comment.nodeId) {
      if (comment.canvasId && comment.canvasId !== canvasId) {
        await useProjectStore.getState().switchCanvas(comment.canvasId)
      }
      const canvas = useCanvasStore.getState()
      const node = canvas.nodes.find((item) => item.id === comment.nodeId)
      if (node) {
        canvas.setViewport(
          focusViewportForNode(node, {
            width: window.innerWidth,
            height: window.innerHeight
          })
        )
        useCanvasStore.setState({
          nodes: canvas.nodes.map((item) => ({
            ...item,
            selected: item.id === comment.nodeId
          }))
        })
        onClose()
        return
      }
    }
    useUIStore.getState().showToast(t('collab.nodeMissing'), 'error')
  }

  const commentAnchorLabel = (comment: ProjectComment): string => {
    if (typeof comment.timecode === 'number') {
      return formatTimecode(comment.timecode)
    }
    const name =
      comment.canvasId && comment.canvasId !== canvasId
        ? (canvases.find((canvas) => canvas.id === comment.canvasId)?.name ??
          canvasName)
        : canvasName
    const node = comment.nodeId
      ? useCanvasStore
          .getState()
          .nodes.find((item) => item.id === comment.nodeId)
      : undefined
    return `${name} · ${node ? nodeLabel(node) : t('collab.annotationNodes')}`
  }

  const filterLabel = (item: CommentFilter): string => {
    switch (item) {
      case 'canvas':
        return t('collab.filterCanvas')
      case 'unresolved':
        return t('collab.filterUnresolved')
      case 'mentions':
        return t('collab.filterMentions')
      default:
        return t('collab.filterAll')
    }
  }

  const emptyText = (): string => {
    switch (commentFilter) {
      case 'unresolved':
        return t('collab.noUnresolved')
      case 'mentions':
        return t('collab.noMentions')
      case 'canvas':
        return t('collab.noCanvasComments')
      default:
        return t('collab.commentsEmpty')
    }
  }

  const panelHeight = Math.min(640, window.innerHeight - 96)

  return (
    <Popover
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      align="end"
      placement="bottom"
      width={440}
      height={panelHeight}
      maxHeight={640}
      className="!flex !flex-col overflow-hidden !p-0"
      ariaLabel={t('collab.title')}
    >
      <div className="flex shrink-0 items-center gap-2 px-4 pt-3">
        <span className="text-[15px] font-medium text-fg">
          {t('collab.title')}
        </span>
        <span className="ml-auto text-[10.5px] text-fg-subtle">
          {realtimeConnected
            ? t('collab.online', { count: presenceUsers.length })
            : t('collab.offline')}
          {pendingOps > 0
            ? ` · ${t('collab.pendingOps', { count: pendingOps })}`
            : ''}
        </span>
        <IconButton
          label={t('collab.cancel')}
          size="sm"
          className="hover:!bg-danger hover:!text-fg-inverse"
          onClick={onClose}
        >
          <Icon name="close" size={15} />
        </IconButton>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-4 pt-2.5">
        {TABS.map((item) => (
          <Button
            key={item}
            size="sm"
            variant={tab === item ? 'primary' : 'secondary'}
            onClick={() => setTab(item)}
          >
            {t(`collab.tab.${item}`)}
            {item === 'comments' && unread > 0 ? ` (${unread})` : ''}
          </Button>
        ))}
      </div>

      {error ? (
        <div className="mx-4 mt-2 shrink-0 rounded-card border border-danger/40 px-3 py-2 text-[11px] text-danger">
          {error}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {tab === 'comments' ? (
          <div className="mt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {COMMENT_FILTERS.map((item) => (
                <Button
                  key={item}
                  size="xs"
                  variant={commentFilter === item ? 'primary' : 'secondary'}
                  onClick={() => setCommentFilter(item)}
                >
                  {filterLabel(item)} {counts[item]}
                </Button>
              ))}
            </div>
            <div className="mt-2.5 space-y-1.5">
              {filteredRoots.length === 0 ? (
                <div className="py-8 text-center text-xs text-fg-subtle">
                  {emptyText()}
                </div>
              ) : (
                filteredRoots.map((comment) => {
                  const thread = threads.find(
                    (entry) => entry.root.id === comment.id
                  )
                  const mentionsMe = thread
                    ? threadMentionsUser(thread, teamUser?.id)
                    : false
                  const replies = replyCounts.get(comment.id) ?? 0
                  const latestReply = thread?.replies.length
                    ? thread.replies.reduce((latest, reply) =>
                        reply.createdAt > latest.createdAt ? reply : latest
                      )
                    : null
                  return (
                    <Button
                      key={comment.id}
                      type="button"
                      variant="ghost"
                      size="none"
                      className="!block w-full !justify-start rounded-md px-2.5 py-2 text-left !font-normal hover:bg-surface-hover"
                      onClick={() => void openComment(comment)}
                    >
                      <span className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-fg-subtle">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: annotationColor(comment.authorId)
                          }}
                        />
                        <span className="text-fg">
                          {memberName(users, comment.authorId)}
                        </span>
                        <span>
                          {new Date(comment.createdAt).toLocaleString()}
                        </span>
                        <span className="rounded-pill border border-border px-1.5 py-px">
                          {commentAnchorLabel(comment)}
                        </span>
                        {mentionsMe ? (
                          <span className="rounded-pill bg-surface-hover px-1.5 py-px text-fg">
                            {t('collab.filterMentions')}
                          </span>
                        ) : null}
                        {comment.resolved ? (
                          <span className="ml-auto text-success">
                            {t('collab.resolved')}
                          </span>
                        ) : (
                          <span
                            className="ml-auto h-1.5 w-1.5 rounded-full bg-warning"
                            title={t('collab.filterUnresolved')}
                          />
                        )}
                      </span>
                      <span className="mt-1 line-clamp-2 block whitespace-pre-wrap text-left text-xs text-fg">
                        {comment.body}
                      </span>
                      {latestReply ? (
                        <span className="mt-1 block truncate text-left text-[10.5px] text-fg-subtle">
                          ↳ {memberName(users, latestReply.authorId)}:{' '}
                          {latestReply.body}
                        </span>
                      ) : null}
                      {replies > 0 ? (
                        <span className="mt-1 block text-[10px] text-fg-subtle">
                          {t('collab.replyCount', { count: replies })}
                        </span>
                      ) : null}
                    </Button>
                  )
                })
              )}
            </div>
          </div>
        ) : null}

        {tab === 'project' ? (
          <div className="mt-3 space-y-4">
            <div className="space-y-1 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-fg-subtle">
                  {t('collab.projectName')}
                </span>
                <span className="flex-1 truncate text-fg">{projectName}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-fg-subtle">
                  {t('collab.projectId')}
                </span>
                <code className="truncate">{projectId}</code>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-fg-subtle">
                  {t('collab.currentCanvas')}
                </span>
                <span className="text-fg">
                  {canvasName} · {canvases.length}
                </span>
              </div>
            </div>

            <ProjectMembersPanel
              projectId={projectId}
              serverId={serverId}
              canManage={role === 'owner' || teamUser?.role === 'admin'}
            />

          </div>
        ) : null}
      </div>

      {tab === 'project' ? (
        <div className="flex shrink-0 items-center justify-between border-t border-divider px-4 py-3">
          <span className="text-xs text-fg-subtle">
            {t('collab.dangerZone')}
          </span>
          <Button
            size="sm"
            variant="danger"
            onClick={() =>
              requestConfirm({
                title: t('collab.deleteProjectTitle'),
                message: t('collab.deleteProjectMessage', {
                  name: projectName
                }),
                confirmLabel: t('collab.deleteProject'),
                danger: true,
                onConfirm: async () => {
                  await deleteProject(projectId)
                  onClose()
                  useUIStore.getState().openProjectCenter()
                }
              })
            }
          >
            {t('collab.deleteProject')}
          </Button>
        </div>
      ) : null}
    </Popover>
  )
}
