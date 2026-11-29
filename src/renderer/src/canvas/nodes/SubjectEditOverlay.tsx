import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'
import { useViewport } from '@xyflow/react'
import { TITLE_HEIGHT, type OutputRef } from '@shared/canvas-schema'
import { modelSupportsOperation } from '@shared/provider-schema'
import { Icon } from '../../components/Icon'
import { Button, Dialog, IconButton, Input, Select } from '../../components/ui'
import { assetUrl } from '../../lib/asset-url'
import { useCanvasStore } from '../../stores/canvas'
import { useLibraryStore } from '../../stores/library'
import { BoxHandles } from './BoxHandles'
import type { DragMode } from './useBoxEditor'
import {
  runSubjectEdit,
  type SubjectEditMark,
  type SubjectEditMode,
  type SubjectModelOption
} from './subject-edit-run'
import { VideoPlayer, type VideoPlayerHandle } from './VideoPlayer'

interface SubjectEditOverlayProps {
  nodeId: string
  current: OutputRef
  src: string
  mode: SubjectEditMode
  cardRef: RefObject<HTMLDivElement | null>
  onClose: () => void
}

interface ScreenRect {
  left: number
  top: number
  width: number
  height: number
}

interface ReplaceOption {
  path: string
  scope: 'project' | 'global'
  name: string
  thumb: string
}

const MODE_TITLE: Record<SubjectEditMode, string> = {
  remove: '元素消除',
  modify: '元素修改',
  replace: '元素替换'
}

const MODE_ACTION: Record<SubjectEditMode, string> = {
  remove: '消除',
  modify: '修改',
  replace: '替换'
}

const MIN_BOX = 8

interface DrawState {
  type: 'draw'
  startX: number
  startY: number
}

interface MoveState {
  type: 'move'
  id: string
  startX: number
  startY: number
  rect: SubjectEditMark['rect']
}

interface ResizeState {
  type: 'resize'
  id: string
  mode: DragMode
  startX: number
  startY: number
  rect: SubjectEditMark['rect']
}

type Interaction = DrawState | MoveState | ResizeState

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function SubjectBoxLayer({
  path,
  scope,
  videoWidth,
  videoHeight,
  playerRef,
  marks,
  activeId,
  currentTime,
  onActiveChange,
  onAdd,
  onUpdate
}: {
  path: string
  scope?: 'project' | 'global'
  videoWidth: number
  videoHeight: number
  playerRef: RefObject<VideoPlayerHandle | null>
  marks: SubjectEditMark[]
  activeId: string | null
  currentTime: number
  onActiveChange: (id: string | null) => void
  onAdd: (mark: SubjectEditMark) => void
  onUpdate: (id: string, rect: SubjectEditMark['rect']) => void
}): ReactNode {
  const containerRef = useRef<HTMLDivElement>(null)
  const interactionRef = useRef<Interaction | null>(null)
  const [draft, setDraft] = useState<{
    x: number
    y: number
    width: number
    height: number
  } | null>(null)
  const [capturing, setCapturing] = useState(false)

  const toVideo = (
    clientX: number,
    clientY: number
  ): { x: number; y: number } => {
    const bounds = containerRef.current?.getBoundingClientRect()
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
      return { x: 0, y: 0 }
    }
    return {
      x: clamp(
        ((clientX - bounds.left) / bounds.width) * videoWidth,
        0,
        videoWidth
      ),
      y: clamp(
        ((clientY - bounds.top) / bounds.height) * videoHeight,
        0,
        videoHeight
      )
    }
  }

  const normalize = (
    startX: number,
    startY: number,
    endX: number,
    endY: number
  ): SubjectEditMark['rect'] => ({
    x: Math.min(startX, endX),
    y: Math.min(startY, endY),
    width: Math.abs(endX - startX),
    height: Math.abs(endY - startY)
  })

  useEffect(() => {
    const onMove = (event: PointerEvent): void => {
      const drag = interactionRef.current
      if (!drag) return

      if (drag.type === 'draw') {
        const start = toVideo(drag.startX, drag.startY)
        const end = toVideo(event.clientX, event.clientY)
        setDraft(normalize(start.x, start.y, end.x, end.y))
        return
      }

      const bounds = containerRef.current?.getBoundingClientRect()
      if (!bounds || bounds.width <= 0 || bounds.height <= 0) return
      const dx = ((event.clientX - drag.startX) / bounds.width) * videoWidth
      const dy = ((event.clientY - drag.startY) / bounds.height) * videoHeight

      const next = { ...drag.rect }
      if (drag.type === 'move') {
        next.x = clamp(drag.rect.x + dx, 0, videoWidth - drag.rect.width)
        next.y = clamp(drag.rect.y + dy, 0, videoHeight - drag.rect.height)
      } else {
        if (drag.mode.includes('w')) {
          const x = clamp(
            drag.rect.x + dx,
            0,
            drag.rect.x + drag.rect.width - MIN_BOX
          )
          next.width = drag.rect.width + (drag.rect.x - x)
          next.x = x
        }
        if (drag.mode.includes('e')) {
          next.width = clamp(
            drag.rect.width + dx,
            MIN_BOX,
            videoWidth - drag.rect.x
          )
        }
        if (drag.mode.includes('n')) {
          const y = clamp(
            drag.rect.y + dy,
            0,
            drag.rect.y + drag.rect.height - MIN_BOX
          )
          next.height = drag.rect.height + (drag.rect.y - y)
          next.y = y
        }
        if (drag.mode.includes('s')) {
          next.height = clamp(
            drag.rect.height + dy,
            MIN_BOX,
            videoHeight - drag.rect.y
          )
        }
      }

      onActiveChange(drag.id)
      onUpdate(drag.id, next)
    }

    const onUp = (event: PointerEvent): void => {
      const drag = interactionRef.current
      interactionRef.current = null
      if (!drag || drag.type !== 'draw') return

      const bounds = containerRef.current?.getBoundingClientRect()
      if (!bounds || bounds.width <= 0 || bounds.height <= 0) return
      const start = toVideo(drag.startX, drag.startY)
      const end = toVideo(event.clientX, event.clientY)
      const rect = normalize(start.x, start.y, end.x, end.y)
      const screenWidth = (rect.width / videoWidth) * bounds.width
      const screenHeight = (rect.height / videoHeight) * bounds.height
      if (screenWidth < MIN_BOX || screenHeight < MIN_BOX) {
        setDraft(null)
        return
      }

      playerRef.current?.pause()
      setCapturing(true)
      void window.api.media
        .subjectCrop({
          path,
          ...(scope ? { scope } : {}),
          time: playerRef.current?.getTime() ?? currentTime,
          rect
        })
        .catch(() => null)
        .then((cropped) => {
          if (!cropped) return
          onAdd({
            id: `mark-${Date.now()}-${Math.round(rect.x)}-${Math.round(rect.y)}`,
            rect,
            frameTime: cropped.time,
            subjectImageDataUrl: cropped.dataUrl
          })
        })
        .finally(() => {
          setDraft(null)
          setCapturing(false)
        })
    }

    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
    }
  }, [
    currentTime,
    onActiveChange,
    onAdd,
    onUpdate,
    path,
    playerRef,
    scope,
    videoHeight,
    videoWidth
  ])

  const startDraw = (event: ReactPointerEvent): void => {
    if (event.button !== 0) return
    if (event.target !== event.currentTarget) return
    event.preventDefault()
    playerRef.current?.pause()
    const point = toVideo(event.clientX, event.clientY)
    interactionRef.current = {
      type: 'draw',
      startX: event.clientX,
      startY: event.clientY
    }
    setDraft({ x: point.x, y: point.y, width: 0, height: 0 })
  }

  const startMove = (mark: SubjectEditMark, event: ReactPointerEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    onActiveChange(mark.id)
    interactionRef.current = {
      type: 'move',
      id: mark.id,
      startX: event.clientX,
      startY: event.clientY,
      rect: mark.rect
    }
  }

  const startResize =
    (mark: SubjectEditMark, mode: DragMode) =>
    (event: ReactPointerEvent): void => {
      event.preventDefault()
      event.stopPropagation()
      onActiveChange(mark.id)
      interactionRef.current = {
        type: 'resize',
        id: mark.id,
        mode,
        startX: event.clientX,
        startY: event.clientY,
        rect: mark.rect
      }
    }

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 touch-none select-none"
      onPointerDown={startDraw}
    >
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <path
          d={[
            'M0 0H100V100H0Z',
            ...marks.map((mark) => {
              const x = (mark.rect.x / videoWidth) * 100
              const y = (mark.rect.y / videoHeight) * 100
              const width = (mark.rect.width / videoWidth) * 100
              const height = (mark.rect.height / videoHeight) * 100
              return `M${x} ${y}H${x + width}V${y + height}H${x}Z`
            })
          ].join(' ')}
          fill="var(--selection-mask)"
          fillRule="evenodd"
        />
      </svg>

      {marks.map((mark, index) => {
        const selected = mark.id === activeId
        return (
          <div
            key={mark.id}
            className={`absolute border ${
              selected ? 'cursor-move' : 'cursor-pointer'
            }`}
            style={{
              left: `${(mark.rect.x / videoWidth) * 100}%`,
              top: `${(mark.rect.y / videoHeight) * 100}%`,
              width: `${(mark.rect.width / videoWidth) * 100}%`,
              height: `${(mark.rect.height / videoHeight) * 100}%`,
              borderColor: 'var(--selection-line)',
              borderWidth: 1,
              boxShadow: '0 0 0 1px var(--overlay)'
            }}
            onPointerDown={(event) => startMove(mark, event)}
          >
            <span className="pointer-events-none absolute -left-px -top-5 flex h-[18px] min-w-[18px] items-center justify-center rounded-pill bg-surface-raised px-1 text-[10px] font-medium text-fg shadow-float">
              {index + 1}
            </span>
            {selected ? (
              <BoxHandles startDrag={(mode) => startResize(mark, mode)} />
            ) : null}
          </div>
        )
      })}

      {draft && draft.width > 0 && draft.height > 0 ? (
        <div
          className="pointer-events-none absolute border"
          style={{
            left: `${(draft.x / videoWidth) * 100}%`,
            top: `${(draft.y / videoHeight) * 100}%`,
            width: `${(draft.width / videoWidth) * 100}%`,
            height: `${(draft.height / videoHeight) * 100}%`,
            borderColor: 'var(--selection-line)',
            borderWidth: 1
          }}
        />
      ) : null}

      {capturing ? (
        <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-pill bg-black/55 px-3 py-1.5 text-xs text-white backdrop-blur-[4px]">
          截取中…
        </span>
      ) : null}
    </div>
  )
}

export function SubjectEditOverlay({
  nodeId,
  current,
  src,
  mode,
  cardRef,
  onClose
}: SubjectEditOverlayProps): ReactNode {
  const playerRef = useRef<VideoPlayerHandle>(null)
  const { x: viewX, y: viewY, zoom } = useViewport()
  const [cardRect, setCardRect] = useState<ScreenRect | null>(null)
  const [models, setModels] = useState<SubjectModelOption[]>([])
  const [modelKey, setModelKey] = useState('')
  const [storageReady, setStorageReady] = useState(false)
  const [marks, setMarks] = useState<SubjectEditMark[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [pickerMarkId, setPickerMarkId] = useState<string | null>(null)
  const [pickerTab, setPickerTab] = useState<'canvas' | 'library'>('canvas')
  const [picking, setPicking] = useState(false)

  const nodes = useCanvasStore((state) => state.nodes)
  const allAssets = useLibraryStore((state) => state.allAssets)
  const refreshLibrary = useLibraryStore((state) => state.refresh)

  useEffect(() => {
    void refreshLibrary()
  }, [refreshLibrary])

  const videoWidth = Math.max(1, Math.round(current.width ?? 1))
  const videoHeight = Math.max(1, Math.round(current.height ?? 1))

  useLayoutEffect(() => {
    const sync = (): void => {
      const bounds = cardRef.current?.getBoundingClientRect()
      if (!bounds) return
      setCardRect({
        left: bounds.left,
        top: bounds.top,
        width: bounds.width,
        height: bounds.height
      })
    }
    sync()
    const element = cardRef.current
    const observer = element ? new ResizeObserver(sync) : null
    if (element) observer?.observe(element)
    window.addEventListener('resize', sync)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [cardRef, viewX, viewY, zoom])

  useEffect(() => {
    void window.api.settings
      .listProviders()
      .then((providers) => {
        const options: SubjectModelOption[] = []
        for (const provider of providers) {
          for (const model of provider.models) {
            if (!modelSupportsOperation(model, 'subject-remove')) continue
            const resolutionParam = model.params?.find(
              (param) => param.key === 'resolution' && param.type === 'select'
            )
            options.push({
              key: `${provider.id}/${model.id}`,
              name: `${provider.name} · ${model.name}`,
              ...(resolutionParam?.options?.length
                ? { resolutions: resolutionParam.options }
                : {})
            })
          }
        }
        setModels(options)
        setModelKey((currentKey) => currentKey || options[0]?.key || '')
      })
      .catch(() => undefined)
    void window.api.storage
      .getCloud()
      .then((status) => setStorageReady(status.configured && status.enabled))
      .catch(() => setStorageReady(false))
  }, [])

  const activeModel = models.find((model) => model.key === modelKey)
  const resolutionOptions = activeModel?.resolutions ?? []
  const autoResolution = (() => {
    if (resolutionOptions.length === 0) return undefined
    const preferred = videoHeight >= 1080 ? '1080p' : '720p'
    const match = resolutionOptions.find(
      (option) => option.value.toLowerCase() === preferred
    )
    return (match ?? resolutionOptions[0]).value
  })()

  const replaceOptions = useMemo(() => {
    const fromCanvas: ReplaceOption[] = []
    for (const node of nodes) {
      if (node.type !== 'cine') continue
      const output =
        (node.data.outputs ?? []).find(
          (entry) => entry.id === node.data.selectedOutputId
        ) ?? node.data.outputs?.[0]
      if (!output || output.kind !== 'image') continue
      fromCanvas.push({
        path: output.path,
        scope: output.scope ?? 'project',
        name: node.data.title,
        thumb: output.path
      })
    }

    const fromLibrary: ReplaceOption[] = allAssets
      .filter((asset) => asset.kind === 'image')
      .map((asset) => ({
        path: asset.path,
        scope: 'global' as const,
        name: asset.name,
        thumb: asset.thumbnail ?? asset.path
      }))

    const unique = (items: ReplaceOption[]): ReplaceOption[] => {
      const seen = new Set<string>()
      return items.filter((item) => {
        const key = `${item.scope}:${item.path}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
    }

    return { canvas: unique(fromCanvas), library: unique(fromLibrary) }
  }, [nodes, allAssets])

  const currentReplaceOptions =
    pickerTab === 'canvas' ? replaceOptions.canvas : replaceOptions.library

  const updateMark = (id: string, patch: Partial<SubjectEditMark>): void => {
    setMarks((currentMarks) =>
      currentMarks.map((mark) =>
        mark.id === id ? { ...mark, ...patch } : mark
      )
    )
  }

  const removeMark = (id: string): void => {
    setMarks((currentMarks) => currentMarks.filter((mark) => mark.id !== id))
    if (activeId === id) setActiveId(null)
  }

  const pickLocalReplaceImage = async (markId: string): Promise<void> => {
    const picked = await window.api.library.pickImageDataUrl().catch(() => null)
    if (!picked) return
    updateMark(markId, { replaceImageDataUrl: picked.dataUrl })
    setPickerMarkId(null)
  }

  const chooseReplaceImage = async (
    markId: string,
    option: ReplaceOption
  ): Promise<void> => {
    setPicking(true)
    try {
      const { dataUrl } = await window.api.media.readImageDataUrl(
        option.path,
        option.scope
      )
      updateMark(markId, { replaceImageDataUrl: dataUrl })
      setPickerMarkId(null)
    } catch (reason) {
      setError(String(reason))
    } finally {
      setPicking(false)
    }
  }

  const confirm = (): void => {
    setError(null)
    if (!modelKey) {
      setError('当前没有可用的视频编辑模型')
      return
    }
    if (!storageReady) {
      setError('请先配置云端存储')
      return
    }
    if (marks.length === 0) {
      setError('请先在视频画面上框选主体')
      return
    }
    if (mode === 'modify' && marks.some((mark) => !mark.description?.trim())) {
      setError('请为每个主体填写修改描述')
      return
    }
    if (mode === 'replace' && marks.some((mark) => !mark.replaceImageDataUrl)) {
      setError('请为每个主体上传替换参考图')
      return
    }
    setSubmitting(true)
    const ok = runSubjectEdit({
      nodeId,
      source: {
        path: current.path,
        ...(current.scope ? { scope: current.scope } : {})
      },
      mode,
      modelKey,
      marks,
      ...(autoResolution ? { resolution: autoResolution } : {})
    })
    setSubmitting(false)
    if (ok) onClose()
  }

  const toolbarTop = cardRect
    ? Math.max(44, cardRect.top - TITLE_HEIGHT - 52)
    : 44
  const panelTop = cardRect ? cardRect.top + cardRect.height + 10 : 0
  const panelWidth = cardRect
    ? Math.min(720, Math.max(520, cardRect.width))
    : 520

  return (
    <>
      <VideoPlayer
        ref={playerRef}
        src={src}
        path={current.path}
        fps={current.fps}
        showPlayButton={false}
        onTimeChange={setCurrentTime}
        overlay={
          <SubjectBoxLayer
            path={current.path}
            scope={current.scope}
            videoWidth={videoWidth}
            videoHeight={videoHeight}
            playerRef={playerRef}
            marks={marks}
            activeId={activeId}
            currentTime={currentTime}
            onActiveChange={setActiveId}
            onAdd={(mark) => {
              setMarks((currentMarks) => [...currentMarks, mark])
              setActiveId(mark.id)
            }}
            onUpdate={(id, rect) => {
              setMarks((currentMarks) =>
                currentMarks.map((mark) =>
                  mark.id === id ? { ...mark, rect } : mark
                )
              )
            }}
          />
        }
      />

      {cardRect
        ? createPortal(
            <>
              <div
                role="toolbar"
                data-node-chrome
                className="fixed z-[1091] flex h-9 -translate-x-1/2 items-center gap-0.5 rounded-card border border-border bg-surface-raised px-1 shadow-float"
                style={{
                  left: cardRect.left + cardRect.width / 2,
                  top: toolbarTop
                }}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <IconButton label="退出主体编辑" size="md" onClick={onClose}>
                  <Icon name="close" size={16} />
                </IconButton>
                <span className="mx-1 h-4 w-px bg-divider" />
                <span className="flex items-center gap-1.5 px-1 text-[12px] font-medium">
                  <Icon name="target" size={13} />
                  {MODE_TITLE[mode]}
                </span>
                <span className="mx-1 h-4 w-px bg-divider" />
                <IconButton
                  label="删除最后一个框"
                  size="md"
                  disabled={marks.length === 0}
                  onClick={() => {
                    const last = marks.at(-1)
                    if (last) removeMark(last.id)
                  }}
                >
                  <Icon name="undo" size={14} />
                </IconButton>
              </div>

              <div
                data-node-chrome
                className="fixed z-[1091] flex max-h-[60vh] -translate-x-1/2 flex-col gap-2.5 overflow-y-auto rounded-panel border border-border bg-surface-raised p-4 shadow-float"
                style={{
                  left: cardRect.left + cardRect.width / 2,
                  top: panelTop,
                  width: panelWidth
                }}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <div className="flex items-center gap-2">
                  <span className="shrink-0 text-xs text-fg-muted">模型</span>
                  {models.length > 0 ? (
                    <Select
                      value={modelKey}
                      options={models.map((model) => ({
                        value: model.key,
                        label: model.name
                      }))}
                      onChange={setModelKey}
                      size="sm"
                      menuWidth="trigger"
                      className="min-w-0 flex-1"
                      ariaLabel="视频编辑模型"
                    />
                  ) : (
                    <span className="text-xs text-danger">
                      当前没有可用的视频编辑模型
                    </span>
                  )}
                </div>

                {marks.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {marks.map((mark, index) => (
                      <div
                        key={mark.id}
                        className="relative w-[184px] shrink-0 rounded-card border border-border bg-surface p-2 pr-7"
                      >
                        <IconButton
                          label="删除标记"
                          size="xs"
                          className="absolute right-1 top-1"
                          onClick={() => removeMark(mark.id)}
                        >
                          <Icon name="close" size={10} />
                        </IconButton>
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className="flex w-full items-center gap-2 pr-1 text-left"
                          onClick={() => setActiveId(mark.id)}
                        >
                          <img
                            src={mark.subjectImageDataUrl}
                            alt=""
                            className="h-10 w-14 shrink-0 rounded-md object-cover"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs text-fg">
                              元素 {index + 1}
                            </div>
                            <div className="text-[9px] text-fg-subtle">
                              帧 {mark.frameTime.toFixed(2)}s
                            </div>
                          </div>
                        </Button>
                        {mode === 'modify' ? (
                          <Input
                            className="mt-2"
                            size="sm"
                            value={mark.description ?? ''}
                            placeholder="修改描述"
                            onChange={(event) =>
                              updateMark(mark.id, {
                                description: event.target.value
                              })
                            }
                          />
                        ) : null}
                        {mode === 'replace' ? (
                          <div className="mt-2 flex items-center gap-2">
                            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-dashed border-border bg-surface-hover">
                              {mark.replaceImageDataUrl ? (
                                <img
                                  src={mark.replaceImageDataUrl}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <span className="flex h-full items-center justify-center text-fg-subtle">
                                  <Icon name="image" size={14} />
                                </span>
                              )}
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="min-w-0 flex-1"
                              onClick={() => setPickerMarkId(mark.id)}
                            >
                              {mark.replaceImageDataUrl
                                ? '更换替换图'
                                : '选择替换图'}
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-card border border-dashed border-border px-3 py-4 text-center text-xs text-fg-subtle">
                    在视频画面上拖拽框选要编辑的元素，框选完成会自动截取参考帧
                  </div>
                )}

                <div className="rounded-card border border-border bg-surface-hover px-3 py-2 text-[11px] leading-relaxed text-fg-muted">
                  元素标记取自框选时的参考帧，仅用于确定元素外观；
                  {MODE_ACTION[mode]}
                  会作用于整段视频。
                  {autoResolution
                    ? `输出分辨率按源视频自动匹配为 ${autoResolution.toUpperCase()}，不会额外升档。`
                    : ''}
                </div>

                {!storageReady ? (
                  <div className="text-[11px] leading-relaxed text-danger">
                    未配置云端存储。请先在「设置 → 资产与存储 →
                    云端存储」完成配置。
                  </div>
                ) : null}

                {error ? (
                  <div className="text-xs text-danger">{error}</div>
                ) : null}

                <div className="flex justify-end gap-2 border-t border-divider pt-3">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={submitting}
                    onClick={onClose}
                  >
                    取消
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={
                      submitting || models.length === 0 || !storageReady
                    }
                    onClick={confirm}
                  >
                    {submitting
                      ? '提交中…'
                      : mode === 'remove'
                        ? '开始消除'
                        : mode === 'modify'
                          ? '开始修改'
                          : '开始替换'}
                  </Button>
                </div>
              </div>
            </>,
            document.body
          )
        : null}

      <Dialog
        open={Boolean(pickerMarkId)}
        onClose={() => setPickerMarkId(null)}
        title="选择替换图"
        size="lg"
        overlayClassName="!z-[1200]"
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={pickerTab === 'canvas' ? 'primary' : 'secondary'}
              onClick={() => setPickerTab('canvas')}
            >
              画布
            </Button>
            <Button
              type="button"
              size="sm"
              variant={pickerTab === 'library' ? 'primary' : 'secondary'}
              onClick={() => setPickerTab('library')}
            >
              资产库
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="ml-auto"
              onClick={() => {
                if (pickerMarkId) void pickLocalReplaceImage(pickerMarkId)
              }}
            >
              本地上传
            </Button>
          </div>

          <div className="grid max-h-[340px] grid-cols-6 gap-2 overflow-y-auto">
            {currentReplaceOptions.map((item) => (
              <Button
                key={`${item.scope}:${item.path}`}
                type="button"
                variant="ghost"
                size="none"
                className="aspect-square overflow-hidden !rounded-md !border !border-transparent !p-0 hover:!border-border-strong"
                title={item.name}
                disabled={picking}
                onClick={() => {
                  if (pickerMarkId) void chooseReplaceImage(pickerMarkId, item)
                }}
              >
                <img
                  src={assetUrl(item.thumb, item.scope)}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </Button>
            ))}
          </div>

          {currentReplaceOptions.length === 0 ? (
            <div className="py-8 text-center text-xs text-fg-subtle">
              {pickerTab === 'canvas' ? '画布上没有图片' : '资产库没有图片'}
            </div>
          ) : null}
        </div>
      </Dialog>
    </>
  )
}
