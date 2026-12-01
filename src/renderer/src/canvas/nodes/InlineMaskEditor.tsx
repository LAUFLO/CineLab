import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

const mo = i18n.getFixedT(null, 'canvas-overlays') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string
import type { OutputRef } from '@shared/canvas-schema'
import { Icon } from '../../components/Icon'
import { Button, IconButton, Input, NativeSelect, Textarea } from '../../components/ui'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import { listImageModels, runImageOperation } from './inline-generation'
import { InlineModelField } from './InlineModelField'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'
import { useBoxEditor } from './useBoxEditor'
import { BoxHandles } from './BoxHandles'
import { assetUrl } from '../../lib/asset-url'
import { eraseComposite } from './erase-composite'
import {
  buildErasePrompt,
  compileImageEditPrompt,
  type SelectionDescriptor,
  type EditReference
} from '@shared/image-edit-prompt'
import { getMaskBounds } from './erase-composite'
import { useCanvasStore } from '../../stores/canvas'

interface InlineMaskEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

type MaskTool = 'brush' | 'eraser' | 'rect'

const MAX_HISTORY = 24
const BRUSH_COLOR = '#ff3b5c'

function titleOf(operationId: string): string {
  if (operationId === 'inpaint') return mo('maskEditor.inpaint')
  if (operationId === 'erase') return mo('maskEditor.erase')
  if (operationId === 'element-edit') return mo('maskEditor.elementEdit')
  return mo('maskEditor.maskEdit')
}

function hintOf(operationId: string): string {
  if (operationId === 'erase') return mo('maskEditor.eraseHint')
  if (operationId === 'element-edit') {
    return mo('maskEditor.elementHint')
  }
  return mo('maskEditor.repaintHint')
}

export function InlineMaskEditor({
  editor,
  current,
  rect
}: InlineMaskEditorProps) {
  const { t } = useTranslation('canvas-overlays')
  const providers = useSettingsStore((state) => state.providers)
  const showToast = useUIStore((state) => state.showToast)
  const close = useUIStore((state) => state.closeInlineEditor)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const historyRef = useRef<ImageData[]>([])
  const drawingRef = useRef(false)
  const lastPointRef = useRef<{ x: number; y: number } | null>(null)
  const rectStartRef = useRef<{ x: number; y: number } | null>(null)
  const snapshotRef = useRef<ImageData | null>(null)

  const [tool, setTool] = useState<MaskTool>('brush')
  const [brushSize, setBrushSize] = useState(28)
  const [hasMask, setHasMask] = useState(false)
  const [historySize, setHistorySize] = useState(0)
  const [prompt, setPrompt] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isElementEdit = editor.operationId === 'element-edit'
  // 矩形选区统一使用图层分离那套：白框 + 8 手柄 + 编号
  const { box: rectBox, setBox: setRectBox, startDrag: startRectDrag } =
    useBoxEditor(
      rect.width,
      rect.height,
      { x: 0, y: 0, width: 0, height: 0 },
      editor.nodeId
    )
  const rectStartRef2 = useRef<{ x: number; y: number } | null>(null)
  const [editAction, setEditAction] = useState<'modify' | 'move'>('modify')
  const [subjectName, setSubjectName] = useState('')
  const [editItems, setEditItems] = useState<SelectionDescriptor[]>([])
  const [referenceNodeIds, setReferenceNodeIds] = useState<string[]>([])
  const canvasNodes = useCanvasStore((state) => state.nodes)
  const imageNodes = canvasNodes.filter(
    (node) =>
      node.type === 'cine' &&
      node.data.kind === 'image' &&
      node.id !== editor.nodeId
  )

  const models = listImageModels(providers)
  const availableModels = models.filter((item) => !item.disabled)
  const [modelKey, setModelKey] = useState('')
  const activeModel =
    models.find((item) => item.key === modelKey) ??
    availableModels[0] ??
    models[0]

  const imageWidth = Math.max(1, Math.round(current.width ?? 1))
  const imageHeight = Math.max(1, Math.round(current.height ?? 1))
  const label = titleOf(editor.operationId)

  useEffect(() => {
    if (modelKey) return
    const first = availableModels[0]?.key ?? models[0]?.key
    if (first) setModelKey(first)
  }, [availableModels, modelKey, models])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = imageWidth
    canvas.height = imageHeight
    canvas.getContext('2d')?.clearRect(0, 0, imageWidth, imageHeight)
    historyRef.current = []
    setHistorySize(0)
    setHasMask(false)
    setTool('brush')
    setBrushSize(28)
  }, [imageWidth, imageHeight])

  const pushHistory = (): void => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    historyRef.current.push(
      context.getImageData(0, 0, canvas.width, canvas.height)
    )
    if (historyRef.current.length > MAX_HISTORY) historyRef.current.shift()
    setHistorySize(historyRef.current.length)
  }

  const undo = (): void => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const snapshot = historyRef.current.pop()
    if (!snapshot) return
    context.putImageData(snapshot, 0, 0)
    setHistorySize(historyRef.current.length)
    setHasMask(historyRef.current.length > 0)
  }

  const clear = (): void => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    pushHistory()
    context.clearRect(0, 0, canvas.width, canvas.height)
    setHasMask(false)
  }

  const pointFromEvent = (
    event: ReactPointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }
    const bounds = canvas.getBoundingClientRect()
    return {
      x: ((event.clientX - bounds.left) / Math.max(1, bounds.width)) * canvas.width,
      y:
        ((event.clientY - bounds.top) / Math.max(1, bounds.height)) *
        canvas.height
    }
  }

  const beginStroke = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (running) return
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    pushHistory()
    if (tool === 'rect') return // 矩形由 DOM 框处理

    const point = pointFromEvent(event)
    drawingRef.current = true
    lastPointRef.current = point


    context.globalCompositeOperation =
      tool === 'eraser' ? 'destination-out' : 'source-over'
    context.globalAlpha = 0.55
    context.strokeStyle = BRUSH_COLOR
    context.fillStyle = BRUSH_COLOR
    context.lineWidth = brushSize
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.beginPath()
    context.arc(point.x, point.y, brushSize / 2, 0, Math.PI * 2)
    context.fill()
    setHasMask(true)
  }

  const moveStroke = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (!drawingRef.current) return
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    const point = pointFromEvent(event)
    if (tool === 'rect') return // 矩形由 DOM 框处理

    const last = lastPointRef.current
    if (!last) return
    context.globalCompositeOperation =
      tool === 'eraser' ? 'destination-out' : 'source-over'
    context.globalAlpha = 0.55
    context.strokeStyle = BRUSH_COLOR
    context.lineWidth = brushSize
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.beginPath()
    context.moveTo(last.x, last.y)
    context.lineTo(point.x, point.y)
    context.stroke()
    lastPointRef.current = point
  }

  const endStroke = (): void => {
    if (!drawingRef.current) return
    drawingRef.current = false
    lastPointRef.current = null
    rectStartRef.current = null
    snapshotRef.current = null
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (context) {
      context.globalCompositeOperation = 'source-over'
      context.globalAlpha = 1
    }
  }

  const buildMask = (): string | null => {
    const output = document.createElement('canvas')
    const outContext = output.getContext('2d')
    if (!outContext) return null

    // 矩形模式：由 DOM 框（图层分离同款）生成白底挖空蒙版
    if (tool === 'rect') {
      if (!rectBox || rectBox.width <= 0 || rectBox.height <= 0) return null
      output.width = imageWidth
      output.height = imageHeight
      outContext.fillStyle = '#ffffff'
      outContext.fillRect(0, 0, imageWidth, imageHeight)
      const scaleX = imageWidth / Math.max(1, rect.width)
      const scaleY = imageHeight / Math.max(1, rect.height)
      outContext.globalCompositeOperation = 'destination-out'
      outContext.fillRect(
        rectBox.x * scaleX,
        rectBox.y * scaleY,
        rectBox.width * scaleX,
        rectBox.height * scaleY
      )
      return output.toDataURL('image/png')
    }

    const canvas = canvasRef.current
    if (!canvas || !hasMask) return null
    output.width = canvas.width
    output.height = canvas.height
    outContext.fillStyle = '#ffffff'
    outContext.fillRect(0, 0, output.width, output.height)
    outContext.globalCompositeOperation = 'destination-out'
    outContext.drawImage(canvas, 0, 0)
    return output.toDataURL('image/png')
  }

  const currentSelection = (): SelectionDescriptor | null => {
    const canvas = canvasRef.current
    if (!canvas || !hasMask) return null
    return {
      kind: tool === 'rect' ? 'box' : 'brush',
      bbox: tool === 'rect' && rectBox.width > 0
        ? [rectBox.x / Math.max(1, rect.width), rectBox.y / Math.max(1, rect.height), (rectBox.x + rectBox.width) / Math.max(1, rect.width), (rectBox.y + rectBox.height) / Math.max(1, rect.height)]
        : getMaskBounds(canvas),
      action: editAction,
      subjectName: subjectName.trim() || undefined,
      instruction: prompt.trim() || undefined,
      brushWidthPercent: tool === 'brush' ? (brushSize / Math.max(1, imageWidth)) * 100 : undefined
    }
  }

  const addEditItem = (): void => {
    const item = currentSelection()
    if (!item) {
      setError('请先涂抹或框选要编辑的区域')
      return
    }
    setEditItems((prev) => [...prev, item])
    clear()
    setPrompt('')
    setSubjectName('')
    setError(null)
  }

  const submit = async (): Promise<void> => {
    if (running) return
    const mask = buildMask()
    if (!mask) {
      setError(t('maskEditor.paintFirst'))
      return
    }
    if (!activeModel || activeModel.disabled) {
      setError(t('maskEditor.noImageModel'))
      return
    }
    setError(null)
    setRunning(true)
    try {
      const isErase = editor.operationId === 'erase'
      let inputImageDataUrl: string | undefined
      let finalPrompt: string
      if (isErase) {
        const composite = await eraseComposite(
          assetUrl(current.path, current.scope),
          mask,
          imageWidth,
          imageHeight
        )
        if (!composite) {
          setError('擦除合成失败')
          return
        }
        inputImageDataUrl = composite
        finalPrompt = buildErasePrompt()
      } else if (isElementEdit) {
        const items = [...editItems]
        const current = currentSelection()
        if (current) items.push(current)
        if (!items.length) {
          setError('请先选择编辑区域')
          return
        }
        const references: EditReference[] = referenceNodeIds.map((_, index) => ({ index: index + 2 }))
        finalPrompt = compileImageEditPrompt({ edits: items, references })
      } else {
        finalPrompt = prompt.trim() || editor.prompt || ''
      }
      const targetId = runImageOperation({
        nodeId: editor.nodeId,
        current,
        opId: editor.operationId,
        label,
        prompt: finalPrompt,
        modelKey: activeModel.key,
        model: activeModel.model,
        // LibTV 默认跟随原图分辨率与比例
        params: {
          size: imageWidth >= 2048 || imageHeight >= 2048 ? '2K' : '1K',
          ratio: (() => {
            const r = imageWidth / Math.max(1, imageHeight)
            const options: Array<[number, string]> = [
              [1, '1:1'], [16 / 9, '16:9'], [9 / 16, '9:16'],
              [4 / 3, '4:3'], [3 / 4, '3:4'], [21 / 9, '21:9']
            ]
            return options.reduce((best, option) =>
              Math.abs(Math.log(r / option[0])) < Math.abs(Math.log(r / best[0])) ? option : best
            )[1]
          })(),
        },
        ...(isErase ? {} : { mask }),
        ...(inputImageDataUrl ? { inputImageDataUrl } : {}),
        ...(isElementEdit && referenceNodeIds.length
          ? {
              extraRefs: referenceNodeIds
                .map((id) => {
                  const node = imageNodes.find((n) => n.id === id)
                  const data = node?.data as
                    | { outputs?: Array<{ path: string; scope?: 'project' | 'global' }> }
                    | undefined
                  const out = data?.outputs?.[0]
                  return out
                    ? { path: out.path, role: 'reference' as const, ...(out.scope ? { scope: out.scope } : {}) }
                    : null
                })
                .filter((ref): ref is NonNullable<typeof ref> => Boolean(ref))
            }
          : {})
      })
      if (!targetId) {
        setError(t('maskEditor.createNodeFailed'))
        return
      }
      showToast(t('maskEditor.submitted', { label }))
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : '提交失败')
    } finally {
      setRunning(false)
    }
  }

  return (
    <NodeEditOverlayShell
      open
      nodeId={editor.nodeId}
      rect={rect}
      mode="mask"
      title={label}
      icon="droplet"
      onClose={close}
      panelWidth={Math.min(560, Math.max(360, rect.width))}
      panelHeight={360}
      panelClassName="flex flex-col gap-2.5"
      overlay={
        <div
          className={`absolute inset-0 ${tool === 'rect' ? 'cursor-crosshair' : ''}`}
          onPointerDown={(event) => {
            if (tool !== 'rect' || running || event.button !== 0) return
            const bounds = event.currentTarget.getBoundingClientRect()
            const point = {
              x: event.clientX - bounds.left,
              y: event.clientY - bounds.top
            }
            rectStartRef2.current = point
            setRectBox({ x: point.x, y: point.y, width: 0, height: 0 })
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            const start = rectStartRef2.current
            if (!start) return
            const bounds = event.currentTarget.getBoundingClientRect()
            const x = event.clientX - bounds.left
            const y = event.clientY - bounds.top
            setRectBox({
              x: Math.min(start.x, x),
              y: Math.min(start.y, y),
              width: Math.abs(x - start.x),
              height: Math.abs(y - start.y),
            })
          }}
          onPointerUp={() => {
            if (!rectStartRef2.current) return
            rectStartRef2.current = null
            setHasMask(rectBox.width > 0 && rectBox.height > 0)
          }}
        >
          <canvas
            ref={canvasRef}
            className={`absolute inset-0 h-full w-full touch-none ${tool === 'rect' ? 'pointer-events-none' : 'cursor-crosshair'}`}
            onPointerDown={beginStroke}
            onPointerMove={moveStroke}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
            onPointerLeave={endStroke}
          />
          {tool === 'rect' && rectBox.width > 0 && rectBox.height > 0 ? (
            <div
              className="absolute cursor-move"
              style={{
                left: rectBox.x,
                top: rectBox.y,
                width: rectBox.width,
                height: rectBox.height,
                borderStyle: 'solid',
                borderColor: 'var(--selection-line)',
                borderWidth: 1,
                boxShadow: '0 0 0 1px var(--overlay)',
              }}
              onPointerDown={startRectDrag('move')}
            >
              <span className="pointer-events-none absolute -left-px -top-5 flex h-[18px] min-w-[18px] items-center justify-center rounded-pill bg-surface-raised px-1 text-[10px] font-medium text-fg shadow-float">
                1
              </span>
              <BoxHandles startDrag={startRectDrag} />
            </div>
          ) : null}
        </div>
      }
      toolbarActions={
        <>
          <IconButton
            label={t('maskEditor.undo')}
            size="md"
            disabled={historySize === 0}
            onClick={undo}
          >
            <Icon name="undo" size={14} />
          </IconButton>
          <IconButton
            label={t('maskEditor.clear')}
            size="md"
            disabled={!hasMask}
            onClick={clear}
          >
            <Icon name="trash" size={14} />
          </IconButton>
        </>
      }
      panel={
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: 'brush' as const, text: t('maskEditor.brush') },
                { value: 'rect' as const, text: t('maskEditor.rect') },
                { value: 'eraser' as const, text: t('maskEditor.eraser') }
              ]
            ).map(({ value, text }) => (
              <Button
                key={value}
                type="button"
                variant={tool === value ? 'secondary' : 'ghost'}
                size="none"
                className="!h-7 !rounded-md !px-2 !text-[11px] !font-normal"
                disabled={running}
                onClick={() => setTool(value)}
              >
                {text}
              </Button>
            ))}
            <label className="ml-1 inline-flex items-center gap-1.5 text-[11px] text-fg-subtle">
              {t('maskEditor.brushSize')}
              <Input
                type="range"
                min={4}
                max={96}
                value={brushSize}
                onChange={(event) => setBrushSize(Number(event.target.value))}
                className="!h-6 !w-[100px] !border-0 !bg-transparent !px-0"
              />
              <span className="min-w-[22px] text-right">{brushSize}</span>
            </label>
          </div>

          {isElementEdit ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {([['modify', '修改'], ['move', '移动']] as const).map(([value, text]) => (
                  <Button
                    key={value}
                    type="button"
                    variant={editAction === value ? 'secondary' : 'ghost'}
                    size="none"
                    className="!h-7 !rounded-md !px-2 !text-[11px] !font-normal"
                    disabled={running}
                    onClick={() => setEditAction(value)}
                  >
                    {text}
                  </Button>
                ))}
                <Input
                  value={subjectName}
                  placeholder="元素名（可选）"
                  onChange={(event) => setSubjectName(event.target.value)}
                  className="!h-7 !w-[120px] !text-[11px]"
                  disabled={running}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!h-7 !rounded-md !px-2 !text-[11px] !font-normal"
                  onClick={addEditItem}
                  disabled={!hasMask || running}
                >
                  添加编辑项
                </Button>
                <span className="text-[11px] text-fg-subtle">已添加 {editItems.length} 项</span>
                {editItems.length > 0 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className="!h-7 !px-1 !text-[11px] !font-normal"
                    onClick={() => setEditItems([])}
                  >
                    清空列表
                  </Button>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <NativeSelect
                  value=""
                  onChange={(event) => {
                    const id = event.target.value
                    if (id) setReferenceNodeIds((prev) => [...prev, id])
                  }}
                  disabled={running}
                  className="!h-7 !text-[11px]"
                >
                  <option value="">添加画布图片为参考图…</option>
                  {imageNodes.map((node) => (
                    <option key={node.id} value={node.id}>{node.data.title}</option>
                  ))}
                </NativeSelect>
                {referenceNodeIds.length > 0 ? (
                  <span className="text-[11px] text-fg-subtle">
                    参考图 {referenceNodeIds.length} 张
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className="!h-7 !px-1 !text-[11px]"
                      onClick={() => setReferenceNodeIds([])}
                    >
                      清除
                    </Button>
                  </span>
                ) : null}
              </div>
            </>
          ) : null}

          <InlineModelField
            models={models}
            value={activeModel?.key ?? ''}
            onChange={setModelKey}
            label={`${label} ${t('maskEditor.model')}`}
            disabled={running}
          />

          {!activeModel || activeModel.disabled ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {activeModel?.reason ?? t('maskEditor.noImageModel')}
            </div>
          ) : null}

          {editor.operationId !== 'erase' ? (
            <Textarea
              value={prompt}
              placeholder={
                editor.prompt
                  ? t('maskEditor.promptOptional')
                  : t('maskEditor.elementPrompt')
              }
              onChange={(event) => setPrompt(event.target.value)}
              className="!h-[44px] !min-h-[44px] !resize-none !text-[12px]"
              disabled={running}
            />
          ) : null}

          <div className="text-[10.5px] text-fg-subtle">
            {hintOf(editor.operationId)}
          </div>

          {error ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex shrink-0 items-center justify-between gap-2 pt-2">
            <div className="text-[10.5px] text-fg-subtle">
              {t('maskEditor.redHint')}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={close}
                disabled={running}
              >
                {t('maskEditor.cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={submit}
                disabled={
                  !hasMask || running || !activeModel || activeModel.disabled
                }
              >
                {running ? t('maskEditor.submitting') : t('maskEditor.generate')}
              </Button>
            </div>
          </div>
        </>
      }
    />
  )
}
