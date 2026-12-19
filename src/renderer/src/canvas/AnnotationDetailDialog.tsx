import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useViewport } from '@xyflow/react'
import type { CanvasAnnotation } from '@shared/annotation-schema'
import { Button, IconButton, LAYER, Popover, Textarea } from '../components/ui'
import { useAnnotationStore } from '../stores/annotations'
import { useCanvasStore } from '../stores/canvas'
import { useProjectStore } from '../stores/project'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'
import { annotationRegion, annotationThreads } from './annotation-model'
import { annotationColor } from './annotation-style'
import { useAllAnnotations, useAnnotation } from './useAnnotations'
import {
  insertMentionAt,
  mentionIdsInText,
  mentionQueryAt,
  type MentionMember
} from '../lib/mentions'
import { projectMentionMembers } from '../lib/team-mentions'
import { MentionPicker, measureCaretPosition } from './MentionPicker'

function ThreadItem({
  item,
  last,
  active,
  replyTarget,
  located,
  replyTo,
  replyMissing,
  canDelete,
  memberNames,
  onReply,
  onLocate,
  onDelete
}: {
  item: CanvasAnnotation
  last: boolean
  active: boolean
  replyTarget: boolean
  located: boolean
  replyTo?: CanvasAnnotation
  replyMissing?: boolean
  canDelete: boolean
  memberNames: Map<string, string>
  onReply: (item: CanvasAnnotation) => void
  onLocate: (id: string) => void
  onDelete: (item: CanvasAnnotation) => void
}) {
  const { t } = useTranslation('annotation')
  const color = annotationColor(item.authorId)
  return (
    <div
      className={`group/thread -mx-2 flex gap-2.5 rounded-md px-2 py-0.5 transition-colors duration-150 ${
        active || replyTarget || located ? 'bg-surface-hover' : ''
      }`}
      data-comment-id={item.id}
    >
      <div className="flex w-6 shrink-0 flex-col items-center">
        <span
          className="flex size-6 items-center justify-center rounded-full text-[10px] font-semibold text-fg-inverse"
          style={{ backgroundColor: color }}
        >
          {item.authorName.slice(0, 1).toUpperCase()}
        </span>
        {last ? null : <span className="mt-1 w-px flex-1 bg-divider" />}
      </div>
      <div className="min-w-0 flex-1 pb-3">
        <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-fg-subtle">
          <span className="text-fg">{item.authorName}</span>
          <span>·</span>
          <span>{new Date(item.createdAt).toLocaleString()}</span>
          {item.resolved ? (
            <span className="text-success">{t('resolve')}</span>
          ) : null}
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            {canDelete ? (
              <Button
                size="xs"
                variant="ghost"
                className="cm-mobile-always-visible pointer-events-none !h-5 !px-1 !text-[10px] text-fg-subtle opacity-0 transition-opacity hover:!text-danger focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover/thread:pointer-events-auto group-hover/thread:opacity-100"
                onClick={() => onDelete(item)}
              >
                {t('delete')}
              </Button>
            ) : null}
            <Button
              size="xs"
              variant="ghost"
              className="!h-5 !px-1 !text-[10px] text-fg-subtle hover:text-fg"
              onClick={() => onReply(item)}
            >
              {t('reply')}
            </Button>
          </div>
        </div>
        {replyTo ? (
          <Button
            unstyled
            className="mt-0.5 flex w-full max-w-full items-center justify-start gap-1 rounded-md text-left text-[10.5px] text-fg-subtle transition-colors hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            title={replyTo.body}
            onClick={() => onLocate(replyTo.id)}
          >
            <span className="shrink-0">
              {t('replyTo', { name: replyTo.authorName })}
            </span>
            <span className="shrink-0">·</span>
            <span className="truncate">{replyTo.body}</span>
          </Button>
        ) : replyMissing ? (
          <div className="mt-0.5 text-[10.5px] text-fg-subtle">
            {t('replyMissing')}
          </div>
        ) : null}
        <div className="mt-1 whitespace-pre-wrap text-xs text-fg">
          {item.body}
        </div>
        {item.mentions && item.mentions.length > 0 ? (
          <div className="mt-1 text-[10.5px] text-fg-subtle">
            {item.mentions
              .map((id) => memberNames.get(id) ?? id)
              .join(' · ')}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export function AnnotationDetailDialog() {
  const { t } = useTranslation('annotation')
  const detailId = useAnnotationStore((state) => state.detailId)
  const closeDetail = useAnnotationStore((state) => state.closeDetail)
  const openDetail = useAnnotationStore((state) => state.openDetail)
  const resolveAnnotation = useAnnotationStore(
    (state) => state.resolveAnnotation
  )
  const deleteAnnotation = useAnnotationStore((state) => state.deleteAnnotation)
  const addReply = useAnnotationStore((state) => state.addReply)
  const error = useAnnotationStore((state) => state.error)
  const annotation = useAnnotation(detailId)
  const all = useAllAnnotations()
  const nodes = useCanvasStore((state) => state.nodes)
  const viewport = useViewport()
  const canvases = useProjectStore((state) => state.canvases)
  const canvasId = useProjectStore((state) => state.canvasId)
  const canvasName = useProjectStore((state) => state.canvasName)
  const remote = useProjectStore((state) => state.remote)
  const teamUser = useTeamStore((state) => state.user)
  const access = useTeamStore((state) => state.access)
  const teamAcl = useTeamStore((state) => state.teamAcl)
  const users = useTeamStore((state) => state.users)
  const showToast = useUIStore((state) => state.showToast)

  const [reply, setReply] = useState('')
  const [replyMentionQuery, setReplyMentionQuery] = useState<string | null>(
    null
  )
  const [replyMentionActive, setReplyMentionActive] = useState(0)
  const [replyMentionDismissed, setReplyMentionDismissed] = useState<
    string | null
  >(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<
    { kind: 'root' } | { kind: 'reply'; id: string } | null
  >(null)
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null)
  const [locatedId, setLocatedId] = useState<string | null>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const replyInputRef = useRef<HTMLTextAreaElement>(null)
  const replyCaretAnchorRef = useRef<HTMLDivElement>(null)
  const replyMirrorRef = useRef<HTMLDivElement>(null)
  const [replyCaretPos, setReplyCaretPos] = useState({ x: 8, y: 28 })
  const locateTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    setReply('')
    setReplyTargetId(null)
    setLocatedId(null)
    setConfirmDelete(null)
  }, [detailId])

  useEffect(
    () => () => {
      if (locateTimer.current) clearTimeout(locateTimer.current)
    },
    []
  )

  const thread = useMemo(() => {
    if (!annotation) return null
    return (
      annotationThreads(all).find(
        (entry) =>
          entry.root.id === annotation.id ||
          entry.replies.some((item) => item.id === annotation.id)
      ) ?? null
    )
  }, [all, annotation])
  const root = thread?.root ?? annotation
  const replies = useMemo(
    () =>
      thread
        ? [...thread.replies].sort((a, b) =>
            a.createdAt.localeCompare(b.createdAt)
          )
        : [],
    [thread]
  )
  const replyTarget = replyTargetId
    ? all.find((item) => item.id === replyTargetId) ?? null
    : null

  useEffect(() => {
    if (!threadRef.current) return
    threadRef.current.scrollTop = threadRef.current.scrollHeight
  }, [replies.length, detailId])

  useEffect(() => {
    if (!replyTarget) return
    const frame = requestAnimationFrame(() => replyInputRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [replyTarget])

  const startReply = (item: CanvasAnnotation): void => {
    setReplyTargetId(item.id)
    setReply('')
    setReplyMentionQuery(null)
    setReplyMentionActive(0)
    setReplyMentionDismissed(null)
  }

  const updateReplyMentionState = (value: string, cursor: number): void => {
    const query = mentionQueryAt(value, cursor)
    setReplyMentionQuery(query)
    setReplyMentionActive(0)
    if (query !== replyMentionDismissed) setReplyMentionDismissed(null)
    const ta = replyInputRef.current
    const mirror = replyMirrorRef.current
    if (ta && mirror) {
      setReplyCaretPos(measureCaretPosition(ta, mirror, value, cursor))
    }
  }

  const pickReplyMention = (member: MentionMember): void => {
    if (replyMentionQuery === null) return
    const cursor = replyInputRef.current?.selectionStart ?? reply.length
    const next = insertMentionAt(reply, cursor, member.name)
    setReply(next.text)
    setReplyMentionQuery(null)
    setReplyMentionDismissed(null)
    requestAnimationFrame(() => {
      replyInputRef.current?.focus()
      replyInputRef.current?.setSelectionRange(next.cursor, next.cursor)
    })
  }

  const locateComment = (id: string): void => {
    const container = threadRef.current
    const target = container?.querySelector<HTMLElement>(
      `[data-comment-id="${id}"]`
    )
    if (!target) return
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    setLocatedId(id)
    if (locateTimer.current) clearTimeout(locateTimer.current)
    locateTimer.current = setTimeout(() => {
      setLocatedId(null)
      locateTimer.current = null
    }, 1400)
  }
  const allowedMembers = useMemo(() => {
    if (!remote) return []
    return projectMentionMembers(teamAcl, users)
  }, [remote, teamAcl, users])
  const replyMentionCandidates = useMemo(() => {
    if (!remote || replyMentionQuery === null) return []
    return allowedMembers.filter((member) =>
      member.name.toLowerCase().includes(replyMentionQuery.toLowerCase())
    )
  }, [remote, replyMentionQuery, allowedMembers])
  const replyMentionOpen = Boolean(
    remote &&
      replyMentionQuery !== null &&
      replyMentionDismissed !== replyMentionQuery &&
      replyMentionCandidates.length > 0
  )
  const region = useMemo(
    () => (annotation ? annotationRegion(annotation, nodes) : null),
    [annotation, nodes]
  )

  if (!annotation || !root) return null

  const anchor = region
    ? {
        left:
          region.x * viewport.zoom +
          viewport.x +
          (region.width * viewport.zoom) / 2,
        top: region.y * viewport.zoom + viewport.y + region.height * viewport.zoom
      }
    : {
        left: (typeof window === 'undefined' ? 640 : window.innerWidth) / 2,
        top: (typeof window === 'undefined' ? 360 : window.innerHeight) / 2
      }
  const preferTop =
    anchor.top >
    (typeof window === 'undefined' ? 640 : window.innerHeight) * 0.58
  const anchorPoint = preferTop && region
    ? { ...anchor, top: region.y * viewport.zoom + viewport.y }
    : anchor

  const role = access?.role
  const canResolve =
    !remote ||
    root.authorId === teamUser?.id ||
    role === 'owner' ||
    role === 'manager' ||
    role === 'editor' ||
    teamUser?.role === 'admin'
  const canDeleteItem = (item: CanvasAnnotation): boolean =>
    !remote ||
    item.authorId === teamUser?.id ||
    teamUser?.role === 'admin'
  const canDeleteRoot = canDeleteItem(root)
  const memberNames = new Map(users.map((user) => [user.id, user.name]))

  const canvasLabel =
    canvases.find((canvas) => canvas.id === annotation.canvasId)?.name ??
    (annotation.canvasId === canvasId ? canvasName : annotation.canvasId)
  const anchorLabel =
    annotation.anchorType === 'area' ? t('area') : t('nodes')

  const sendReply = async (): Promise<void> => {
    if (!reply.trim() || busy || !replyTarget) return
    setBusy(true)
    const mentions = remote ? mentionIdsInText(reply, allowedMembers) : []
    const ok = await addReply(replyTarget, reply, mentions)
    setBusy(false)
    if (ok) {
      setReply('')
      setReplyTargetId(null)
    } else showToast(error ?? t('send'), 'error')
  }

  const close = (): void => {
    setReply('')
    setReplyTargetId(null)
    closeDetail()
  }

  const removeConfirmedItem = async (): Promise<void> => {
    if (!confirmDelete || busy) return
    const targetId =
      confirmDelete.kind === 'root' ? root.id : confirmDelete.id
    setBusy(true)
    await deleteAnnotation(targetId)
    setBusy(false)

    const remoteNow = useProjectStore.getState().remote
    const exists = (id: string): boolean =>
      remoteNow
        ? useTeamStore.getState().comments.some((item) => item.id === id)
        : useAnnotationStore.getState().items.some((item) => item.id === id)
    if (exists(targetId)) return

    setConfirmDelete(null)
    setReplyTargetId(null)
    if (!exists(root.id)) {
      closeDetail()
      return
    }
    if (!exists(annotation.id)) openDetail(root.id)
  }

  return (
    <>
      <div
        ref={anchorRef}
        className="pointer-events-none absolute h-px w-px"
        style={{
          zIndex: LAYER.annotationMarker,
          left: anchorPoint.left,
          top: anchorPoint.top
        }}
      />

      <Popover
        open
        onClose={close}
        anchorRef={anchorRef}
        width={460}
        maxHeight={500}
        align="center"
        placement={preferTop ? 'top' : 'auto'}
        follow
        ariaLabel={t('title')}
        bare
        className="!flex !flex-col !overflow-hidden"
      >
        <div className="flex flex-col">
          <div className="flex shrink-0 items-start gap-2 px-3.5 pt-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-fg">{t('title')}</div>
              <div className="mt-0.5 truncate text-[10.5px] text-fg-subtle">
                {canvasLabel} · {anchorLabel}
              </div>
            </div>
            <IconButton label={t('close')} size="xs" onClick={close}>
              ×
            </IconButton>
          </div>

          <div
            ref={threadRef}
            className="max-h-[195px] overflow-x-hidden overflow-y-auto px-3.5 pt-2 [scrollbar-gutter:stable]"
          >
            <ThreadItem
              item={root}
              last={replies.length === 0}
              active={annotation.id === root.id}
              replyTarget={replyTargetId === root.id}
              located={locatedId === root.id}
              replyMissing={Boolean(root.parentId) && !all.some((entry) => entry.id === root.parentId)}
              canDelete={false}
              memberNames={memberNames}
              onReply={startReply}
              onLocate={locateComment}
              onDelete={() => undefined}
            />
            {replies.map((item, index) => {
              const parent = item.parentId
                ? all.find((entry) => entry.id === item.parentId) ?? null
                : null
              return (
                <ThreadItem
                  key={item.id}
                  item={item}
                  last={index === replies.length - 1}
                  active={item.id === annotation.id}
                  replyTarget={replyTargetId === item.id}
                  located={locatedId === item.id}
                  replyTo={parent ?? undefined}
                  replyMissing={Boolean(item.parentId) && !parent}
                  canDelete={canDeleteItem(item)}
                  memberNames={memberNames}
                  onReply={startReply}
                  onLocate={locateComment}
                  onDelete={(target) =>
                    setConfirmDelete({ kind: 'reply', id: target.id })
                  }
                />
              )
            })}
          </div>

          <div className="shrink-0 px-3.5 pt-2">
            {replyTarget ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-[11px] text-fg-subtle">
                  <span className="min-w-0 flex-1 truncate">
                    {t('replyTo', { name: replyTarget.authorName })}
                  </span>
                  <IconButton
                    label={t('cancel')}
                    size="xs"
                    onClick={() => setReplyTargetId(null)}
                  >
                    ×
                  </IconButton>
                </div>
                <div className="relative">
                  <Textarea
                    ref={replyInputRef}
                    size="sm"
                    rows={3}
                    className="!pb-10 !pr-16"
                    value={reply}
                    placeholder={t('replyPlaceholder')}
                    onChange={(event) => {
                      setReply(event.target.value)
                      updateReplyMentionState(
                        event.target.value,
                        event.target.selectionStart ??
                          event.target.value.length
                      )
                    }}
                    onSelect={(event) =>
                      updateReplyMentionState(
                        event.currentTarget.value,
                        event.currentTarget.selectionStart ?? 0
                      )
                    }
                    onKeyDown={(event) => {
                      if (replyMentionOpen) {
                        if (
                          event.key === 'ArrowDown' ||
                          event.key === 'ArrowUp'
                        ) {
                          event.preventDefault()
                          setReplyMentionActive((index) =>
                            event.key === 'ArrowDown'
                              ? Math.min(
                                  index + 1,
                                  replyMentionCandidates.length - 1
                                )
                              : Math.max(index - 1, 0)
                          )
                          return
                        }
                        if (
                          event.key === 'Enter' &&
                          !event.metaKey &&
                          !event.ctrlKey
                        ) {
                          const candidate =
                            replyMentionCandidates[
                              Math.min(
                                replyMentionActive,
                                replyMentionCandidates.length - 1
                              )
                            ]
                          if (candidate) {
                            event.preventDefault()
                            pickReplyMention(candidate)
                            return
                          }
                        }
                        if (event.key === 'Escape') {
                          setReplyMentionDismissed(replyMentionQuery)
                          return
                        }
                      }
                      if (
                        event.key === 'Enter' &&
                        (event.metaKey || event.ctrlKey)
                      ) {
                        event.preventDefault()
                        void sendReply()
                      }
                    }}
                  />
                  <div
                    ref={replyCaretAnchorRef}
                    className="pointer-events-none absolute h-px w-px"
                    style={{
                      left: replyCaretPos.x,
                      top: replyCaretPos.y
                    }}
                  />
                  <div
                    ref={replyMirrorRef}
                    aria-hidden
                    className="pointer-events-none invisible absolute left-0 top-0 whitespace-pre-wrap break-words [word-break:break-word]"
                  />
                  <MentionPicker
                    open={replyMentionOpen}
                    anchorRef={replyCaretAnchorRef}
                    candidates={replyMentionCandidates}
                    users={users}
                    activeIndex={replyMentionActive}
                    onHover={setReplyMentionActive}
                    onPick={pickReplyMention}
                  />
                  <Button
                    size="xs"
                    className="absolute bottom-2 right-2"
                    disabled={!reply.trim() || busy}
                    onClick={() => void sendReply()}
                  >
                    {t('reply')}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2 px-3.5 py-3 pr-[24px]">
            {confirmDelete ? (
              <>
                <span className="min-w-0 flex-1 text-[11px] leading-snug text-fg-subtle">
                  {confirmDelete.kind === 'root'
                    ? t('deleteConfirmRoot')
                    : t('deleteConfirmReply')}
                </span>
                <Button
                  size="xs"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setConfirmDelete(null)}
                >
                  {t('cancel')}
                </Button>
                <Button
                  size="xs"
                  variant="danger"
                  disabled={busy}
                  onClick={() => void removeConfirmedItem()}
                >
                  {t('delete')}
                </Button>
              </>
            ) : (
              <>
                {canResolve && root ? (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() =>
                      void resolveAnnotation(root.id, !root.resolved)
                    }
                  >
                    {root.resolved ? t('reopen') : t('resolve')}
                  </Button>
                ) : null}
                {canDeleteRoot ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    className="ml-auto !text-danger"
                    onClick={() => setConfirmDelete({ kind: 'root' })}
                  >
                    {t('delete')}
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </div>
      </Popover>
    </>
  )
}
