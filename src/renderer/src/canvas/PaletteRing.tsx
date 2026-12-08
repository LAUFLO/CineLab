import { useRef } from 'react'
import { dragPaletteAnchor, hexToHsv } from '@shared/palette-color'
import type { PaletteRule } from '@shared/palette-schema'
import { Button } from '../components/ui'

interface PaletteRingProps {
  colors: string[]
  rule: PaletteRule
  onChange: (colors: string[]) => void
}

const SIZE = 200
const CENTER = SIZE / 2
const RADIUS = 88

function pointOf(color: string): { x: number; y: number } {
  const hsv = hexToHsv(color)
  if (!hsv) return { x: CENTER, y: CENTER }
  const angle = (hsv.h * Math.PI) / 180
  const radius = RADIUS * Math.max(0, Math.min(1, hsv.s))
  return {
    x: CENTER + radius * Math.sin(angle),
    y: CENTER - radius * Math.cos(angle)
  }
}

export function PaletteRing({ colors, rule, onChange }: PaletteRingProps) {
  const dragIndex = useRef<number | null>(null)
  const activeIndex = useRef(0)

  const pick = (clientX: number, clientY: number, element: HTMLDivElement): void => {
    const rect = element.getBoundingClientRect()
    const x = clientX - rect.left - CENTER
    const y = clientY - rect.top - CENTER
    const hue = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360
    const saturation = Math.min(1, Math.hypot(x, y) / RADIUS)
    const next = dragPaletteAnchor(
      colors,
      dragIndex.current ?? activeIndex.current,
      { h: hue, s: saturation, v: 1 },
      rule
    )
    onChange(next)
  }

  return (
    <div
      className="relative size-[200px] shrink-0 cursor-crosshair rounded-full"
      style={{
        background:
          'conic-gradient(from 0deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)'
      }}
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).dataset.anchor) return
        activeIndex.current = 0
        dragIndex.current = 0
        pick(event.clientX, event.clientY, event.currentTarget)
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (dragIndex.current === null) return
        pick(event.clientX, event.clientY, event.currentTarget)
      }}
      onPointerUp={() => {
        dragIndex.current = null
      }}
      onPointerCancel={() => {
        dragIndex.current = null
      }}
    >
      <div className="pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle,#fff_0%,rgba(255,255,255,0)_72%)]" />
      {colors.map((color, index) => {
        const point = pointOf(color)
        return (
          <Button
            unstyled
            key={`${color}-${index}`}
            type="button"
            data-anchor="true"
            aria-label={`anchor-${index + 1}`}
            className={`absolute size-4 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white shadow ${
              index === 0 ? 'size-5' : ''
            }`}
            style={{
              left: point.x,
              top: point.y,
              backgroundColor: color
            }}
            onPointerDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
              dragIndex.current = index
              activeIndex.current = index
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={(event) => {
              if (dragIndex.current === null) return
              const container = event.currentTarget
                .parentElement as HTMLDivElement | null
              if (container) pick(event.clientX, event.clientY, container)
            }}
            onPointerUp={(event) => {
              event.stopPropagation()
              dragIndex.current = null
            }}
          />
        )
      })}
    </div>
  )
}
