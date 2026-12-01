import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/ui'
import {
  canvasEmotionPresets,
  type CanvasEmotionPreset
} from './emotion-presets'

interface EmotionPadProps {
  preset: CanvasEmotionPreset
  onChange: (preset: CanvasEmotionPreset) => void
  disabled?: boolean
}

export function EmotionPad({ preset, onChange, disabled }: EmotionPadProps) {
  const { t } = useTranslation('canvas-overlays')
  const [dragging, setDragging] = useState(false)
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const padRef = useRef<HTMLDivElement>(null)
  const selectedColumn = 2 - preset.intimacy
  const selectedRow = 2 - preset.arousal

  const update = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (disabled) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.max(
      0,
      Math.min(4, ((event.clientX - rect.left) / Math.max(1, rect.width)) * 5 - 0.5)
    )
    const y = Math.max(
      0,
      Math.min(4, ((event.clientY - rect.top) / Math.max(1, rect.height)) * 5 - 0.5)
    )
    setPointer({ x, y })
    const next = canvasEmotionPresets[Math.round(y) * 5 + Math.round(x)]
    if (next && next.id !== preset.id) onChange(next)
  }

  return (
    <div
      className="relative h-full w-full rounded-card border border-border bg-surface px-7 pb-6 pt-6"
      aria-label={t('emotion.padAria')}
    >
      <span className="pointer-events-none absolute inset-x-0 top-1.5 text-center text-[10px] text-fg-subtle">
        {t('emotion.padIntense')}
      </span>
      <span className="pointer-events-none absolute inset-x-0 bottom-1.5 text-center text-[10px] text-fg-subtle">
        {t('emotion.padCalm')}
      </span>
      <span className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 text-[10px] text-fg-subtle [writing-mode:vertical-rl]">
        {t('emotion.padClose')}
      </span>
      <span className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-[10px] text-fg-subtle [writing-mode:vertical-rl]">
        {t('emotion.padDistant')}
      </span>

      <div
        ref={padRef}
        role="slider"
        aria-label={t('emotion.padStrength')}
        aria-valuetext={preset.label}
        aria-valuemin={0}
        aria-valuemax={24}
        tabIndex={disabled ? -1 : 0}
        className="relative grid size-full grid-cols-5 grid-rows-5 touch-none outline-none"
        style={{ cursor: disabled ? 'default' : 'crosshair' }}
        onPointerDown={(event) => {
          if (disabled) return
          event.preventDefault()
          event.currentTarget.setPointerCapture(event.pointerId)
          setDragging(true)
          update(event)
        }}
        onPointerMove={(event) => {
          if (dragging) update(event)
        }}
        onPointerUp={(event) => {
          setDragging(false)
          setPointer(null)
          event.currentTarget.releasePointerCapture(event.pointerId)
        }}
        onPointerCancel={() => {
          setDragging(false)
          setPointer(null)
        }}
        onKeyDown={(event) => {
          if (disabled) return
          const column = Math.max(
            0,
            Math.min(
              4,
              selectedColumn +
                (event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0)
            )
          )
          const row = Math.max(
            0,
            Math.min(
              4,
              selectedRow +
                (event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0)
            )
          )
          if (column !== selectedColumn || row !== selectedRow) {
            event.preventDefault()
            const next = canvasEmotionPresets[row * 5 + column]
            if (next) onChange(next)
          }
        }}
      >
        {canvasEmotionPresets.map((item) => {
          const active = item.id === preset.id
          const onPath =
            !dragging &&
            (item.intimacy === preset.intimacy || item.arousal === preset.arousal)
          return (
            <Button
              key={item.id}
              type="button"
              variant="ghost"
              size="none"
              aria-label={item.label}
              title={item.label}
              className="relative m-auto grid size-7 place-items-center !rounded-full !p-0"
              onClick={() => {
                if (!disabled) onChange(item)
              }}
              disabled={disabled}
            >
              <span
                className={`block rounded-full ${
                  active
                    ? 'size-3 border-2 border-accent bg-transparent'
                    : 'size-2 bg-current'
                }`}
                style={{
                  color: active || onPath ? 'var(--accent)' : 'var(--text-3)',
                  opacity: active ? 1 : onPath ? 0.88 : 0.42,
                  boxShadow: active
                    ? '0 0 0 5px color-mix(in srgb, var(--accent) 16%, transparent)'
                    : undefined
                }}
              />
            </Button>
          )
        })}

        {dragging && pointer ? (
          <span
            className="pointer-events-none absolute size-8 -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent"
            style={{
              left: `${10 + pointer.x * 20}%`,
              top: `${10 + pointer.y * 20}%`
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
