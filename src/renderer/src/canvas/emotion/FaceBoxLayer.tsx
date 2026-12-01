import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../components/ui'
import type { CanvasFaceBox } from './face-detection'

interface FaceBoxLayerProps {
  src: string
  imageWidth: number
  imageHeight: number
  faces: CanvasFaceBox[]
  faceNames: Record<string, string>
  activeId: string | null
  manualMode: boolean
  onSelect: (face: CanvasFaceBox, index: number) => void
  onManualBox: (box: CanvasFaceBox) => void
  onImageSize: (size: { width: number; height: number }) => void
}

export function FaceBoxLayer({
  src,
  imageWidth,
  imageHeight,
  faces,
  faceNames,
  activeId,
  manualMode,
  onSelect,
  onManualBox,
  onImageSize
}: FaceBoxLayerProps) {
  const { t } = useTranslation('canvas-overlays')
  const [draft, setDraft] = useState<CanvasFaceBox | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const imageRef = useRef<HTMLImageElement>(null)

  const point = (
    event: ReactPointerEvent<HTMLDivElement>
  ): { x: number; y: number } => {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(
        0,
        Math.min(
          imageWidth || 1,
          ((event.clientX - rect.left) / Math.max(1, rect.width)) * imageWidth
        )
      ),
      y: Math.max(
        0,
        Math.min(
          imageHeight || 1,
          ((event.clientY - rect.top) / Math.max(1, rect.height)) * imageHeight
        )
      )
    }
  }

  const begin = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!manualMode || event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const start = point(event)
    startRef.current = start
    setDraft({
      id: 'manual-draft',
      x: start.x,
      y: start.y,
      width: 0,
      height: 0,
      source: 'manual'
    })
  }

  const move = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const start = startRef.current
    if (!start) return
    const current = point(event)
    setDraft({
      id: 'manual-draft',
      x: Math.min(start.x, current.x),
      y: Math.min(start.y, current.y),
      width: Math.abs(current.x - start.x),
      height: Math.abs(current.y - start.y),
      source: 'manual'
    })
  }

  const end = (event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!startRef.current) return
    const current = point(event)
    const box = draft
    startRef.current = null
    setDraft(null)
    event.currentTarget.releasePointerCapture(event.pointerId)
    if (!box || box.width < 8 || box.height < 8) return
    onManualBox({
      ...box,
      id: `manual-${Date.now()}`,
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
      source: 'manual'
    })
  }

  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-media-bg ${
        manualMode ? 'cursor-crosshair' : ''
      }`}
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={() => {
        startRef.current = null
        setDraft(null)
      }}
    >
      <img
        ref={imageRef}
        src={src}
        alt=""
        draggable={false}
        className="h-full w-full object-contain"
        onLoad={(event) => {
          const image = event.currentTarget
          if (image.naturalWidth && image.naturalHeight) {
            onImageSize({
              width: image.naturalWidth,
              height: image.naturalHeight
            })
          }
        }}
      />

      {faces.map((face, index) => {
        const active = face.id === activeId
        const labelInside =
          face.y < Math.max(24, (imageHeight || 1) * 0.06)
        return (
          <Button
            key={face.id}
            type="button"
            variant="ghost"
            size="none"
            className={`absolute !rounded-md !border !bg-transparent ${
              manualMode ? 'pointer-events-none' : ''
            } ${
              active
                ? '!border-accent'
                : '!border-[var(--selection-line)] opacity-70 hover:opacity-100'
            }`}
            style={{
              left: `${(face.x / Math.max(1, imageWidth)) * 100}%`,
              top: `${(face.y / Math.max(1, imageHeight)) * 100}%`,
              width: `${(face.width / Math.max(1, imageWidth)) * 100}%`,
              height: `${(face.height / Math.max(1, imageHeight)) * 100}%`,
              boxShadow: active
                ? '0 0 0 1px var(--accent)'
                : '0 0 0 1px var(--overlay)'
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => onSelect(face, index)}
            aria-label={
              faceNames[face.id] ??
              t('emotion.characterName', { index: index + 1 })
            }
          >
            <span
              className={`pointer-events-none absolute left-0 inline-flex h-[17px] items-center rounded-pill bg-media-control-bg px-1.5 text-[10px] font-medium leading-none text-media-text shadow-float ${
                labelInside ? 'top-0.5' : '-top-[21px]'
              }`}
            >
              {faceNames[face.id] ??
                t('emotion.characterName', { index: index + 1 })}
            </span>
          </Button>
        )
      })}

      {draft ? (
        <div
          className="pointer-events-none absolute rounded-md border border-accent bg-accent/15"
          style={{
            left: `${(draft.x / Math.max(1, imageWidth)) * 100}%`,
            top: `${(draft.y / Math.max(1, imageHeight)) * 100}%`,
            width: `${(draft.width / Math.max(1, imageWidth)) * 100}%`,
            height: `${(draft.height / Math.max(1, imageHeight)) * 100}%`
          }}
        />
      ) : null}
    </div>
  )
}
