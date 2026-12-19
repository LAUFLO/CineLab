import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useViewport } from '@xyflow/react'
import { useCanvasStore } from '../stores/canvas'
import { useAnnotationStore } from '../stores/annotations'
import { useProjectStore } from '../stores/project'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'
import { Button, LAYER, Popover, Textarea } from '../components/ui'
import {
  insertMentionAt,
  mentionIdsInText,
  mentionQueryAt,
  type MentionMember
} from '../lib/mentions'
import { projectMentionMembers } from '../lib/team-mentions'
import { unionNodeRegion } from './annotation-model'
import { MentionPicker, measureCaretPosition } from './MentionPicker'

export function AnnotationComposer() {
  const { t } = useTranslation('annotation')
  const composer = useAnnotationStore((state) => state.composer)
  const closeComposer = useAnnotationStore((state) => state.closeComposer)
  const saveComposer = useAnnotationStore((state) => state.saveComposer)
  const error = useAnnotationStore((state) => state.error)
  const nodes = useCanvasStore((state) => state.nodes)
  const viewport = useViewport()
  const remote = useProjectStore((state) => state.remote)
  const teamAcl = useTeamStore((state) => state.teamAcl)
  const users = useTeamStore((state) => state.users)
  const showToast = useUIStore((state) => state.showToast)

  const anchorRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const caretAnchorRef = useRef<HTMLDivElement>(null)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const [caretPos, setCaretPos] = useState({ x: 8, y: 28 })
  const [text, setText] = useState('')
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [mentionActive, setMentionActive] = useState(0)
  const [mentionDismissed, setMentionDismissed] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!composer) return
    setText('')
    setMentionQuery(null)
    setMentionActive(0)
    setMentionDismissed(null)
    setBusy(false)
    requestAnimationFrame(() => inputRef.current?.focus())
  }, [composer])

  const mentionMembers = useMemo<MentionMember[]>(() => {
    if (!remote) return []
    return projectMentionMembers(teamAcl, users)
  }, [remote, teamAcl, users])

  const mentionCandidates =
    !remote || mentionQuery === null
      ? []
      : mentionMembers
          .filter((member) =>
            member.name.toLowerCase().includes(mentionQuery.toLowerCase())
          )
          .slice(0, 8)

  const region = useMemo(() => {
    if (!composer) return null
    if (composer.anchorType === 'nodes' && composer.nodeIds) {
      return unionNodeRegion(composer.nodeIds, nodes)
    }
    return composer.region ?? null
  }, [composer, nodes])

  if (!composer || !region) return null

  const anchor = {
    left: region.x * viewport.zoom + viewport.x + (region.width * viewport.zoom) / 2,
    top: region.y * viewport.zoom + viewport.y + region.height * viewport.zoom
  }
  const preferTop =
    anchor.top >
    (typeof window === 'undefined' ? 640 : window.innerHeight) * 0.58
  const anchorPoint = preferTop
    ? { ...anchor, top: region.y * viewport.zoom + viewport.y }
    : anchor

  const mentionOpen = Boolean(
    remote &&
      mentionQuery !== null &&
      mentionDismissed !== mentionQuery &&
      mentionCandidates.length > 0
  )

  const updateMentionState = (value: string, cursor: number): void => {
    const query = mentionQueryAt(value, cursor)
    setMentionQuery(query)
    setMentionActive(0)
    if (query !== mentionDismissed) setMentionDismissed(null)
    const ta = inputRef.current
    const mirror = mirrorRef.current
    if (ta && mirror) {
      setCaretPos(measureCaretPosition(ta, mirror, value, cursor))
    }
  }

  const pickMention = (member: MentionMember): void => {
    if (mentionQuery === null) return
    const cursor = inputRef.current?.selectionStart ?? text.length
    const next = insertMentionAt(text, cursor, member.name)
    setText(next.text)
    setMentionQuery(null)
    setMentionDismissed(null)
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.setSelectionRange(next.cursor, next.cursor)
    })
  }

  const submit = async (): Promise<void> => {
    if (!text.trim() || busy) return
    setBusy(true)
    const mentions = remote ? mentionIdsInText(text, mentionMembers) : []
    const ok = await saveComposer(text, mentions)
    setBusy(false)
    if (!ok) {
      showToast(useAnnotationStore.getState().error ?? error ?? t('send'), 'error')
    }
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
        onClose={closeComposer}
        anchorRef={anchorRef}
        width={460}
        maxHeight={620}
        align="center"
        placement={preferTop ? 'top' : 'auto'}
        follow
        ariaLabel={t('title')}
      >
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-fg-subtle">
            <span className="text-fg">{t('title')}</span>
            <span>
              {composer.anchorType === 'nodes'
                ? t('nodes')
                : t('area')}
              {composer.nodeIds?.length
                ? ` · ${composer.nodeIds.length}`
                : ''}
            </span>
          </div>
          <div className="relative">
            <Textarea
              ref={inputRef}
              size="sm"
              rows={3}
              value={text}
              placeholder={t('placeholder')}
              onChange={(event) => {
                setText(event.target.value)
                updateMentionState(
                  event.target.value,
                  event.target.selectionStart ?? event.target.value.length
                )
              }}
              onSelect={(event) =>
                updateMentionState(
                  event.currentTarget.value,
                  event.currentTarget.selectionStart ?? 0
                )
              }
              onKeyDown={(event) => {
                if (mentionOpen) {
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault()
                    setMentionActive((index) =>
                      event.key === 'ArrowDown'
                        ? Math.min(index + 1, mentionCandidates.length - 1)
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
                      mentionCandidates[
                        Math.min(mentionActive, mentionCandidates.length - 1)
                      ]
                    if (candidate) {
                      event.preventDefault()
                      pickMention(candidate)
                      return
                    }
                  }
                  if (event.key === 'Escape') {
                    setMentionDismissed(mentionQuery)
                    return
                  }
                }
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  void submit()
                }
              }}
            />
            <div
              ref={caretAnchorRef}
              className="pointer-events-none absolute h-px w-px"
              style={{ left: caretPos.x, top: caretPos.y }}
            />
            <div
              ref={mirrorRef}
              aria-hidden
              className="pointer-events-none invisible absolute left-0 top-0 whitespace-pre-wrap break-words [word-break:break-word]"
            />
            <MentionPicker
              open={mentionOpen}
              anchorRef={caretAnchorRef}
              candidates={mentionCandidates}
              users={users}
              activeIndex={mentionActive}
              onHover={setMentionActive}
              onPick={pickMention}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={closeComposer}>
              {t('cancel')}
            </Button>
            <Button
              size="sm"
              disabled={!text.trim() || busy}
              onClick={() => void submit()}
            >
              {t('send')}
            </Button>
          </div>
        </div>
      </Popover>
    </>
  )
}
