import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { Button, DIALOG_PANEL, Dialog, IconButton, Input } from '../../components/ui'
import { useBoxEditor } from './useBoxEditor'
import { BoxHandles } from './BoxHandles'

interface MaskEditorDialogProps {
  open: boolean
  title: string
  subtitle?: string
  src: string
  imageWidth: number
  imageHeight: number
  busy?: boolean
  onClose: () => void
  onConfirm: (maskDataUrl: string) => void
}

type MaskTool = 'brush' | 'eraser' | 'rect'

const MAX_HISTORY = 24
const BRUSH_COLOR = '#ff3b5c'

export function MaskEditorDialog({
  open,
  title,
  subtitle,
  src,
  imageWidth,
  imageHeight,
  busy = false,
  onClose,
  onConfirm
}: MaskEditorDialogProps) {
  const { t } = useTranslation('canvas-overlays')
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
  // 矩形框选统一使用图层分离那套 UI
  const { box: rectBox, setBox: setRectBox, startDrag: startRectDrag } =
    useBoxEditor(imageWidth, imageHeight, { x: 0, y: 0, width: 0, height: 0 }, open)
  const rectStartRef2 = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (!open) return

    const canvas = canvasRef.current
    if (!canvas) return

    canvas.width = Math.max(1, Math.round(imageWidth))
    canvas.height = Math.max(1, Math.round(imageHeight))
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
    historyRef.current = []
    setHistorySize(0)
    setHasMask(false)
    setTool('brush')
    setBrushSize(28)
  }, [open, imageWidth, imageHeight])

  if (!open) return null

  const pushHistory = (): void => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return

    historyRef.current.push(
      context.getImageData(0, 0, canvas.width, canvas.height)
    )
    if (historyRef.current.length > MAX_HISTORY) {
      historyRef.current.shift()
    }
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
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height
    }
  }

  const beginStroke = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (busy) return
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

    if (tool === 'rect') return // 矩形由 DOM 框处理}

    const last = lastPointRef.current
    if (!last) return
    context.globalCompositeOperation =
      tool === 'eraser' ? 'destination-out' : 'source-over'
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
    if (context) context.globalCompositeOperation = 'source-over'

    if (canvas) {
      const data = context?.getImageData(0, 0, canvas.width, canvas.height).data
      if (data) {
        let ink = false
        for (let index = 3; index < data.length; index += 4) {
          if (data[index] > 0) {
            ink = true
            break
          }
        }
        setHasMask(ink)
      }
    }
  }

  const confirm = (): void => {
    const canvas = canvasRef.current
    if (!canvas) return

    const output = document.createElement('canvas')
    output.width = canvas.width
    output.height = canvas.height
    const context = output.getContext('2d')
    if (!context) return

    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, output.width, output.height)
    context.globalCompositeOperation = 'destination-out'

    if (tool === 'rect') {
      if (rectBox.width <= 0 || rectBox.height <= 0) return
      const host = canvas.getBoundingClientRect()
      context.fillRect(
        (rectBox.x / Math.max(1, host.width)) * canvas.width,
        (rectBox.y / Math.max(1, host.height)) * canvas.height,
        (rectBox.width / Math.max(1, host.width)) * canvas.width,
        (rectBox.height / Math.max(1, host.height)) * canvas.height
      )
    } else {
      if (!hasMask) return
      context.drawImage(canvas, 0, 0)
    }

    onConfirm(output.toDataURL('image/png'))
  }

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={busy ? () => {} : onClose}
      bare
      ariaLabel={title}
      overlayClassName="fixed inset-0 z-[250] flex items-center justify-center bg-overlay px-6 py-10"
      panelClassName={`flex w-[min(760px,calc(100vw-48px))] max-h-[calc(100vh-80px)] flex-col gap-3 ${DIALOG_PANEL}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[15px] font-semibold">{title}</div>
          <div className="mt-1 text-xs text-fg-subtle">
            {subtitle ?? t('maskDialog.defaultHint')}
          </div>
        </div>
        <IconButton
          label={t('common.close')}
          size="sm"
          className="disabled:!opacity-100"
          disabled={busy}
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </IconButton>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-[30px] !rounded-md bg-surface-hover px-3 text-xs disabled:!opacity-45 data-[active]:border-border-selected data-[active]:bg-surface-raised data-[active]:text-fg"
          data-active={tool === 'brush' ? '' : undefined}
          onClick={() => setTool('brush')}
        >
          {t('maskDialog.brush')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-[30px] !rounded-md bg-surface-hover px-3 text-xs disabled:!opacity-45 data-[active]:border-border-selected data-[active]:bg-surface-raised data-[active]:text-fg"
          data-active={tool === 'rect' ? '' : undefined}
          onClick={() => setTool('rect')}
        >
          {t('maskDialog.rect')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-[30px] !rounded-md bg-surface-hover px-3 text-xs disabled:!opacity-45 data-[active]:border-border-selected data-[active]:bg-surface-raised data-[active]:text-fg"
          data-active={tool === 'eraser' ? '' : undefined}
          onClick={() => setTool('eraser')}
        >
          {t('maskDialog.eraser')}
        </Button>
        <label className="ml-1.5 inline-flex items-center gap-1.5 text-xs text-fg-subtle">
          {t('maskDialog.brushSize')}
          <Input
            type="range"
            min={4}
            max={96}
            value={brushSize}
            onChange={(event) => setBrushSize(Number(event.target.value))}
            className="!h-6 !w-[110px] !border-0 !bg-transparent !px-0"
          />
          <span className="min-w-[22px] text-right">{brushSize}</span>
        </label>
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-[30px] !rounded-md bg-surface-hover px-3 text-xs disabled:!opacity-45"
          disabled={historySize === 0}
          onClick={undo}
        >
          {t('maskDialog.undo')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="h-[30px] !rounded-md bg-surface-hover px-3 text-xs disabled:!opacity-45"
          disabled={!hasMask}
          onClick={clear}
        >
          {t('maskDialog.clear')}
        </Button>
      </div>

      <div
        className="relative w-full max-h-[56vh] overflow-hidden rounded-card border border-border bg-canvas"
        style={{ aspectRatio: `${imageWidth} / ${imageHeight}` }}
      >
        <img
          src={src}
          alt=""
          className="block h-full w-full max-h-[56vh] object-contain select-none"
          draggable={false}
        />
        <div
          className={`absolute inset-0 ${tool === 'rect' ? 'cursor-crosshair' : ''}`}
          onPointerDown={(event) => {
            if (tool !== 'rect' || busy || event.button !== 0) return
            const bounds = event.currentTarget.getBoundingClientRect()
            const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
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
      </div>

      <div className="text-[11px] leading-[1.6] text-fg-subtle">
        {t('maskDialog.redHint')}
      </div>

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onClose}
        >
          {t('common.cancel')}
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!hasMask || busy}
          onClick={confirm}
        >
          {t('maskDialog.next')}
        </Button>
      </div>
    </Dialog>
  )
}
