import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { createTimeline, type TimelineDoc } from '@shared/timeline-schema'
import { useProjectStore } from '../stores/project'
import { useStudioStore } from '../stores/studio'
import { useTimelineStore } from '../stores/timeline'
import { useUIStore } from '../stores/ui'
import { isStudioNode, nodeOutputs, useCanvasStore } from '../stores/canvas'
import { shortcutMatches } from '../shortcuts/useShortcut'
import { clearLegacyTimeline, loadTimeline } from './persist'
import { createStudioAtViewportCenter, syncStudioAfterSave } from './nodes'
import {
  analyzeClipReferences,
  referencesFromDoc,
  upstreamSignature
} from './references'
import { InspectorPane } from './InspectorPane'
import { MaterialPool } from './MaterialPool'
import { PreviewPane } from './PreviewPane'
import { StudioTopBar, type SaveState } from './StudioTopBar'
import { TimelinePane } from './TimelinePane'
import { LAYER, WindowDragStrip } from '../components/ui'
import { isMobileWeb } from '../lib/mobile-web'
import { MobileStudioLayout } from './mobile/MobileStudioLayout'
import { ScriptFilmDialog } from './ScriptFilmDialog'

export function StudioWindow() {
  const { t } = useTranslation('studio')
  const open = useStudioStore((state) => state.open)
  const nodeId = useStudioStore((state) => state.nodeId)
  const close = useStudioStore((state) => state.closeStudio)
  const openStudio = useStudioStore((state) => state.openStudio)
  const timelineRatio = useStudioStore((state) => state.timelineRatio)
  const setTimelineRatio = useStudioStore((state) => state.setTimelineRatio)
  const scriptFilmOpen = useStudioStore((state) => state.scriptFilmOpen)
  const setScriptFilmOpen = useStudioStore((state) => state.setScriptFilmOpen)
  const projectPath = useProjectStore((state) => state.path)
  const doc = useTimelineStore((state) => state.doc)
  const canvasNodes = useCanvasStore((state) => state.nodes)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const skipNextSaveRef = useRef<string | null>(null)
  const dirtyRef = useRef(false)
  const saveSeqRef = useRef(0)
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve())
  const latestDocRef = useRef<TimelineDoc | null>(null)
  const analysisSignatureRef = useRef('')
  const previousRef = useRef<{
    timelineId: string | null
    nodeId: string | null
    doc: TimelineDoc | null
  }>({ timelineId: null, nodeId: null, doc: null })

  const studioNode = useCanvasStore((state) =>
    nodeId ? state.nodes.find((node) => node.id === nodeId) : undefined
  )
  const timelineId =
    studioNode && isStudioNode(studioNode)
      ? studioNode.data.timelineId
      : null

  const queueSave = useCallback(
    (targetTimelineId: string, targetNodeId: string, targetDoc: TimelineDoc): void => {
      const version = saveSeqRef.current + 1
      saveSeqRef.current = version
      setSaveState('saving')
      const task = saveQueueRef.current
        .then(async () => {
          await window.api.timeline.save(targetTimelineId, targetDoc)
          if (saveSeqRef.current === version) {
            dirtyRef.current = false
            if (latestDocRef.current === targetDoc) {
              syncStudioAfterSave(targetNodeId, targetDoc)
            }
            setSaveState('saved')
          }
        })
        .catch((error: unknown) => {
          if (saveSeqRef.current === version) setSaveState('error')
          useUIStore
            .getState()
            .showToast(
              error instanceof Error ? error.message : String(error),
              'error'
            )
        })
      saveQueueRef.current = task.catch(() => undefined)
    },
    []
  )

  useEffect(() => {
    latestDocRef.current = doc
  }, [doc])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (shortcutMatches(event, 'app.studio.open')) {
        event.preventDefault()
        const selected = useCanvasStore
          .getState()
          .nodes.find((node) => node.selected && isStudioNode(node))
        openStudio(selected?.id)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [openStudio])

  // 没有绑定节点或绑定节点已删除时：优先打开选中的/已有剪辑室，否则新建
  useEffect(() => {
    if (!open) return
    const state = useCanvasStore.getState()
    if (
      nodeId &&
      state.nodes.some((node) => node.id === nodeId && isStudioNode(node))
    ) {
      return
    }
    const selected = state.nodes.find(
      (node) => node.selected && isStudioNode(node)
    )
    if (selected) {
      openStudio(selected.id)
      return
    }
    const existing = state.nodes.find(isStudioNode)
    if (existing) {
      openStudio(existing.id)
      return
    }
    openStudio(createStudioAtViewportCenter())
  }, [open, nodeId, openStudio])

  // 按 timelineId 从项目文件加载；首次打开旧数据时迁移 localStorage
  useEffect(() => {
    if (!open || !timelineId) return
    let cancelled = false

    const run = async (): Promise<void> => {
      try {
        const stored = await window.api.timeline.load(timelineId)
        if (cancelled) return

        let next = stored
        if (!next) {
          const legacy = projectPath ? loadTimeline(projectPath) : null
          const current = useCanvasStore
            .getState()
            .nodes.find((node) => node.id === nodeId)
          const name =
            current && isStudioNode(current)
              ? current.data.title
              : t('titles.untitled')
          next =
            legacy ??
            createTimeline({
              id: timelineId,
              name
            })
          await window.api.timeline.save(timelineId, next)
          if (legacy) clearLegacyTimeline(projectPath)
          if (cancelled) return
        }

        useTimelineStore.getState().load(next)
        analysisSignatureRef.current = ''
        skipNextSaveRef.current = timelineId
        dirtyRef.current = false
        setSaveState('saved')
        if (nodeId) syncStudioAfterSave(nodeId, next, { markStale: false })
      } catch (error) {
        if (!cancelled) {
          setSaveState('error')
          useUIStore
            .getState()
            .showToast(
              error instanceof Error ? error.message : String(error),
              'error'
            )
        }
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [open, timelineId, projectPath, nodeId])

  // 切换剪辑室时，先把上一个时间线的未保存修改落盘
  useEffect(() => {
    const previous = previousRef.current
    if (
      previous.timelineId &&
      previous.nodeId &&
      previous.timelineId !== timelineId &&
      previous.doc &&
      dirtyRef.current
    ) {
      dirtyRef.current = false
      queueSave(previous.timelineId, previous.nodeId, previous.doc)
    }
    previousRef.current = { timelineId, nodeId, doc }
  }, [timelineId, nodeId, doc, queueSave])

  // 保存时间线文件，并同步剪辑室摘要与成片状态
  useEffect(() => {
    if (!open || !doc || !timelineId || !nodeId) return
    if (skipNextSaveRef.current === timelineId) {
      skipNextSaveRef.current = null
      return
    }

    dirtyRef.current = true
    setSaveState('dirty')
    const timer = window.setTimeout(() => {
      queueSave(timelineId, nodeId, doc)
    }, 400)

    return () => window.clearTimeout(timer)
  }, [doc, timelineId, open, nodeId, queueSave])

  // 分析片段引用：文件缺失 / 上游新版本，并据此更新成片状态
  useEffect(() => {
    if (!open || !doc || !nodeId) return
    let cancelled = false

    const timer = window.setTimeout(() => {
      const nodeMap = new Map(canvasNodes.map((node) => [node.id, node]))
      const mediaKeys = [
        ...new Set(
          doc.clips
            .filter((clip) => clip.media)
            .map((clip) => `${clip.media!.scope}:${clip.media!.path}`)
        )
      ].sort()
      const refKeys = [
        ...new Set(
          doc.clips
            .filter((clip) => clip.media?.nodeId && clip.media.outputId)
            .map((clip) => `${clip.media!.nodeId}:${clip.media!.outputId}`)
        )
      ].sort()
      const latestKeys = refKeys.map((key) => {
        const [nodeIdPart] = key.split(':')
        const node = nodeMap.get(nodeIdPart)
        const latest =
          node && (node.type === 'cine' || node.type === 'film')
            ? nodeOutputs(node)[0]
            : undefined
        return `${key}:${latest?.id ?? 'missing'}:${latest?.path ?? ''}`
      })
      const signature = `${mediaKeys.join('|')}#${refKeys.join('|')}#${latestKeys.join('|')}`
      if (analysisSignatureRef.current === signature) return

      void analyzeClipReferences(doc, canvasNodes, nodeMap)
        .then((issues) => {
          if (cancelled) return
          analysisSignatureRef.current = signature
          useTimelineStore.getState().setReferenceIssues(issues)

          const state = useCanvasStore.getState()
          const studio = state.nodes.find((node) => node.id === nodeId)
          if (!studio || !isStudioNode(studio)) return
          if (studio.data.filmStatus !== 'ready') return

          const upstreamSig = upstreamSignature(
            referencesFromDoc(doc),
            state.nodes
          )
          const hasUpdates = Object.values(issues).some(
            (issue) => issue.updateAvailable
          )
          const shouldStale = studio.data.upstreamAck
            ? studio.data.upstreamAck !== upstreamSig
            : hasUpdates

          if (shouldStale) state.setStudioFilmStatus(studio.id, 'stale')
        })
        .catch(() => undefined)
    }, 300)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [open, doc, nodeId, canvasNodes])

  // 关闭时补一次保存，避免 400ms 防抖内的修改丢失
  useEffect(() => {
    if (open) return
    if (!dirtyRef.current) return
    const current = useTimelineStore.getState().doc
    if (!current || !timelineId || !nodeId) return
    dirtyRef.current = false
    queueSave(timelineId, nodeId, current)
  }, [open, timelineId, nodeId, queueSave])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, close])

  const retrySave = useCallback(() => {
    const current = useTimelineStore.getState().doc
    if (!current || !timelineId || !nodeId) return
    dirtyRef.current = true
    queueSave(timelineId, nodeId, current)
  }, [timelineId, nodeId, queueSave])

  if (!open) return null

  if (isMobileWeb()) {
    return createPortal(
      <div
        data-window="studio"
        className="fixed inset-x-0 flex flex-col overflow-hidden bg-canvas [-webkit-app-region:no-drag]"
        style={{
          top: 'var(--app-top, 0px)',
          height: 'var(--app-height, 100dvh)',
          zIndex: LAYER.workbenchWindow
        }}
        role="dialog"
        aria-label={t('window.ariaLabel')}
        data-scope="studio"
      >
        <MobileStudioLayout saveState={saveState} onRetrySave={retrySave} />
        {scriptFilmOpen ? (
          <ScriptFilmDialog open onClose={() => setScriptFilmOpen(false)} />
        ) : null}
      </div>,
      document.body
    )
  }

  return createPortal(
    <div
      className="fixed inset-0 flex animate-[workspace-in_220ms_ease-out] bg-overlay p-[48px_20px_20px] backdrop-blur-[4px] [-webkit-app-region:no-drag]"
      style={{ zIndex: LAYER.workbenchWindow }}
      role="dialog"
      aria-label={t('window.ariaLabel')}
      data-scope="studio"
    >
      <WindowDragStrip />
      <div
        data-window="studio"
        className="grid min-h-0 min-w-0 flex-1 gap-1.5 overflow-hidden rounded-panel border border-border bg-canvas p-1.5 text-fg shadow-float [grid-template-areas:'top_top_top'_'left_preview_right'_'divider_divider_divider'_'timeline_timeline_timeline'] [grid-template-columns:var(--studio-left,360px)_minmax(0,1fr)_var(--studio-right,300px)] max-[1400px]:[--studio-left:300px] max-[1400px]:[--studio-right:260px] max-[1100px]:[--studio-left:260px] max-[1100px]:[--studio-right:240px]"
        style={{
          gridTemplateRows: '48px minmax(0, 1fr) 6px ' + Math.round(timelineRatio * 100) + '%'
        }}
      >
        <StudioTopBar saveState={saveState} onRetrySave={retrySave} />
        <MaterialPool />
        <PreviewPane />
        <InspectorPane />
        <div
          data-window="studio-divider"
          className="cursor-row-resize rounded-md bg-border/40 hover:bg-border"
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
            const container = event.currentTarget.parentElement
            if (!container) return
            const rect = container.getBoundingClientRect()
            const ratio = 1 - (event.clientY - rect.top) / rect.height
            setTimelineRatio(ratio)
          }}
          onDoubleClick={() => setTimelineRatio(0.4)}
        />
        <TimelinePane />
      </div>
      {scriptFilmOpen ? (
        <ScriptFilmDialog open onClose={() => setScriptFilmOpen(false)} />
      ) : null}
    </div>,
    document.body
  )
}
