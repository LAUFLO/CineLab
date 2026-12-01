import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import { Button } from '../../components/ui'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import { executeNodeOperation } from './node-operation-runner'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'

interface InlineGridEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

const GRID_OPTIONS = ['2x2', '3x3', '4x4', '5x5'] as const

export function InlineGridEditor({
  editor,
  current,
  rect
}: InlineGridEditorProps) {
  const { t } = useTranslation('canvas-overlays')
  const showToast = useUIStore((state) => state.showToast)
  const close = useUIStore((state) => state.closeInlineEditor)
  const [size, setSize] = useState<string>(
    GRID_OPTIONS.includes(editor.itemId as (typeof GRID_OPTIONS)[number])
      ? (editor.itemId as string)
      : '3x3'
  )
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [rows, cols] = useMemo(() => {
    const [rowCount, colCount] = size.split('x').map(Number)
    return [rowCount || 3, colCount || 3]
  }, [size])

  const cellWidth = Math.round((current.width ?? 0) / cols)
  const cellHeight = Math.round((current.height ?? 0) / rows)

  const submit = async (): Promise<void> => {
    if (running) return
    setError(null)
    setRunning(true)
    try {
      const result = await executeNodeOperation(
        {
          nodeId: editor.nodeId,
          operationId: 'grid-split',
          itemId: size
        },
        {
          effect: () => setError(t('common.needParams')),
          toast: (message, tone) => {
            if (tone === 'error') setError(message)
          },
          setRunning
        }
      )
      if (!result.ok) {
        setError(result.error ?? t('grid.failed'))
        return
      }
      showToast(t('grid.submitted', { rows, cols }))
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
      mode="grid-split"
      title={t('grid.title')}
      icon="grid"
      onClose={close}
      panelWidth={Math.min(480, Math.max(360, rect.width))}
      panelHeight={220}
      panelClassName="flex flex-col gap-2.5"
      overlay={
        <div className="pointer-events-none absolute inset-0">
          {Array.from({ length: cols - 1 }, (_, index) => (
            <div
              key={`col-${index}`}
              className="absolute inset-y-0 w-px"
              style={{
                left: `${((index + 1) / cols) * 100}%`,
                background: 'var(--selection-line)',
                boxShadow: '0 0 0 0.5px var(--overlay)'
              }}
            />
          ))}
          {Array.from({ length: rows - 1 }, (_, index) => (
            <div
              key={`row-${index}`}
              className="absolute inset-x-0 h-px"
              style={{
                top: `${((index + 1) / rows) * 100}%`,
                background: 'var(--selection-line)',
                boxShadow: '0 0 0 0.5px var(--overlay)'
              }}
            />
          ))}
        </div>
      }
      panel={
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="text-[12px] font-medium">{t('grid.title')}</div>
            <div className="text-[11px] text-fg-subtle">
              {t('grid.cellSize', { width: cellWidth, height: cellHeight })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {GRID_OPTIONS.map((entry) => (
              <Button
                key={entry}
                type="button"
                variant={entry === size ? 'secondary' : 'ghost'}
                size="none"
                className="!h-7 !rounded-md !px-2 !text-[11px] !font-normal"
                disabled={running}
                onClick={() => setSize(entry)}
              >
                {entry.replace('x', ' × ')}
              </Button>
            ))}
          </div>

          {error ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <div className="text-[10.5px] text-fg-subtle">
              {t('grid.localOnly')}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={close}
                disabled={running}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void submit()}
                disabled={running}
              >
                {running ? t('grid.splitting') : t('grid.split')}
              </Button>
            </div>
          </div>
        </>
      }
    />
  )
}
