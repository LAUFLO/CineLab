import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import { Button } from '../../components/ui'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import { assetUrl } from '../../lib/asset-url'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'
import { useBoxEditor } from './useBoxEditor'
import { BoxHandles } from './BoxHandles'
import { startVideoMatting } from './node-operation-runner'

interface InlineMattingEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

export function InlineMattingEditor({
  editor,
  current,
  rect
}: InlineMattingEditorProps) {
  const { t } = useTranslation('canvas-overlays')
  const close = useUIStore((state) => state.closeInlineEditor)
  const showToast = useUIStore((state) => state.showToast)
  const [mode, setMode] = useState<'auto' | 'box'>('auto')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const { box, setBox, startDrag } = useBoxEditor(
    rect.width,
    rect.height,
    {
      x: rect.width * 0.2,
      y: rect.height * 0.2,
      width: rect.width * 0.6,
      height: rect.height * 0.6
    },
    editor.nodeId
  )

  const submit = async (): Promise<void> => {
    if (running) return
    let target:
      | { x: number; y: number; width: number; height: number }
      | undefined

    if (mode === 'box') {
      if (box.width < 4 || box.height < 4) {
        setError(t('mattingEditor.boxRequired'))
        return
      }
      const sourceWidth = Math.max(1, current.width ?? rect.width)
      const sourceHeight = Math.max(1, current.height ?? rect.height)
      target = {
        x: Math.round((box.x / Math.max(1, rect.width)) * sourceWidth),
        y: Math.round((box.y / Math.max(1, rect.height)) * sourceHeight),
        width: Math.round((box.width / Math.max(1, rect.width)) * sourceWidth),
        height: Math.round(
          (box.height / Math.max(1, rect.height)) * sourceHeight
        )
      }
    }

    setError(null)
    setRunning(true)
    try {
      const result = await startVideoMatting(editor.nodeId, target)
      if (!result.ok) {
        setError(result.error ?? t('mattingEditor.failed'))
        return
      }
      showToast(t('mattingEditor.submitted'))
      close()
    } finally {
      setRunning(false)
    }
  }

  return (
    <NodeEditOverlayShell
      open
      nodeId={editor.nodeId}
      rect={rect}
      mode="matting"
      title={t('mattingEditor.title')}
      icon="video"
      onClose={close}
      panelWidth={Math.min(460, Math.max(340, rect.width))}
      panelHeight={190}
      panelClassName="flex flex-col gap-2.5"
      overlay={
        <div className="transparent-checker relative h-full w-full overflow-hidden">
          <video
            src={assetUrl(current.path, current.scope)}
            muted
            playsInline
            preload="auto"
            className="pointer-events-none h-full w-full object-contain"
          />
          {mode === 'box' ? (
            <div
              className="absolute inset-0 cursor-crosshair"
              onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
                if (running || event.button !== 0) return
                const bounds = event.currentTarget.getBoundingClientRect()
                const point = {
                  x: event.clientX - bounds.left,
                  y: event.clientY - bounds.top
                }
                startRef.current = point
                setBox({ x: point.x, y: point.y, width: 0, height: 0 })
                event.currentTarget.setPointerCapture(event.pointerId)
              }}
              onPointerMove={(event: ReactPointerEvent<HTMLDivElement>) => {
                const start = startRef.current
                if (!start) return
                const bounds = event.currentTarget.getBoundingClientRect()
                const x = event.clientX - bounds.left
                const y = event.clientY - bounds.top
                setBox({
                  x: Math.min(start.x, x),
                  y: Math.min(start.y, y),
                  width: Math.abs(x - start.x),
                  height: Math.abs(y - start.y)
                })
              }}
              onPointerUp={() => {
                startRef.current = null
              }}
            >
              {box.width > 0 && box.height > 0 ? (
                <div
                  className="absolute cursor-move"
                  style={{
                    left: box.x,
                    top: box.y,
                    width: box.width,
                    height: box.height,
                    borderStyle: 'solid',
                    borderColor: 'var(--selection-line)',
                    borderWidth: 1,
                    boxShadow: '0 0 0 1px var(--overlay)'
                  }}
                  onPointerDown={startDrag('move')}
                >
                  <BoxHandles startDrag={startDrag} />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      }
      panel={
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: 'auto' as const, text: t('mattingEditor.auto') },
                { value: 'box' as const, text: t('mattingEditor.box') }
              ]
            ).map((item) => (
              <Button
                key={item.value}
                type="button"
                variant={mode === item.value ? 'secondary' : 'ghost'}
                size="none"
                className="!h-7 !rounded-md !px-2 !text-[11px] !font-normal"
                disabled={running}
                onClick={() => {
                  setMode(item.value)
                  setError(null)
                }}
              >
                {item.text}
              </Button>
            ))}
          </div>

          <div className="text-[10.5px] leading-[1.5] text-fg-subtle">
            {mode === 'auto'
              ? t('mattingEditor.hintAuto')
              : t('mattingEditor.hintBox')}
          </div>

          {error ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex shrink-0 items-center justify-end gap-1.5 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={close}
              disabled={running}
            >
              {t('mattingEditor.cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => void submit()}
              disabled={running || (mode === 'box' && box.width < 4)}
            >
              {running ? t('mattingEditor.starting') : t('mattingEditor.start')}
            </Button>
          </div>
        </>
      }
    />
  )
}
