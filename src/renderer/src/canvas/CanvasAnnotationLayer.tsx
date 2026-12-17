import { useLayoutEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useViewport } from '@xyflow/react'
import { Icon } from '../components/Icon'
import { Button, LAYER } from '../components/ui'
import { useCanvasStore } from '../stores/canvas'
import { useAnnotationStore } from '../stores/annotations'
import {
  annotationRegion,
  layoutAnnotationMarkers,
  nodesIntersectingRegion,
  regionToScreen,
  screenRectVisible,
  type ScreenRect
} from './annotation-model'
import { annotationColor } from './annotation-style'
import { useCanvasAnnotations } from './useAnnotations'

interface Entry {
  id: string
  index: number
  body: string
  author: string
  resolved: boolean
  color: string
  rect: ScreenRect
  anchorType: 'nodes' | 'area'
}

export function CanvasAnnotationLayer() {
  const { t } = useTranslation('annotation')
  const viewport = useViewport()
  const nodes = useCanvasStore((state) => state.nodes)
  const annotations = useCanvasAnnotations()
  const selectedId = useAnnotationStore((state) => state.selectedId)
  const highlightId = useAnnotationStore((state) => state.highlightId)
  const setSelected = useAnnotationStore((state) => state.setSelected)
  const openDetail = useAnnotationStore((state) => state.openDetail)
  const [hovered, setHovered] = useState<string | null>(null)
  const [toolbarRects, setToolbarRects] = useState<ScreenRect[]>([])

  useLayoutEffect(() => {
    const rects = Array.from(
      document.querySelectorAll<HTMLElement>('[data-node-chrome]')
    )
      .filter((element) => !element.closest('[data-annotation-layer]'))
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 1 && rect.height > 1)
      .map((rect) => ({
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height
      }))
    setToolbarRects((current) => {
      if (
        current.length === rects.length &&
        current.every(
          (rect, index) =>
            Math.abs(rect.left - rects[index].left) < 0.5 &&
            Math.abs(rect.top - rects[index].top) < 0.5 &&
            Math.abs(rect.width - rects[index].width) < 0.5 &&
            Math.abs(rect.height - rects[index].height) < 0.5
        )
      ) {
        return current
      }
      return rects
    })
  }, [annotations, nodes, viewport])

  const entries = useMemo<Entry[]>(() => {
    const viewportSize = {
      width: typeof window === 'undefined' ? 1280 : window.innerWidth,
      height: typeof window === 'undefined' ? 720 : window.innerHeight
    }
    return annotations
      .filter((annotation) => !annotation.parentId)
      .map((annotation, index) => {
        const region = annotationRegion(annotation, nodes)
        if (!region) return null
        const rawRect = regionToScreen(region, viewport)
        // 跟随节点（含区域批注已保存/现算命中节点）时外扩 8px，纯固定区域不外扩
        const followed =
          annotation.anchorType === 'nodes' ||
          Boolean(annotation.nodeIds?.length) ||
          (annotation.region
            ? nodesIntersectingRegion(annotation.region, nodes).length > 0
            : false)
        const pad = followed ? 8 : 0
        const rect = {
          left: rawRect.left - pad,
          top: rawRect.top - pad,
          width: rawRect.width + pad * 2,
          height: rawRect.height + pad * 2
        }
        if (!screenRectVisible(rect, viewportSize)) return null
        return {
          id: annotation.id,
          index: index + 1,
          body: annotation.body,
          author: annotation.authorName,
          resolved: annotation.resolved,
          color: annotationColor(annotation.authorId),
          rect,
          anchorType: annotation.anchorType
        }
      })
      .filter((entry): entry is Entry => Boolean(entry))
  }, [annotations, nodes, viewport])

  const markers = useMemo(
    () =>
      layoutAnnotationMarkers(
        entries.map((entry) => ({
          id: entry.id,
          rect: entry.rect,
          placement: entry.anchorType
        })),
        undefined,
        toolbarRects,
        typeof window === 'undefined' ? 1280 : window.innerWidth
      ),
    [entries, toolbarRects]
  )
  const markerMap = useMemo(
    () => new Map(markers.map((marker) => [marker.id, marker])),
    [markers]
  )

  if (entries.length === 0) return null

  return (
    <div
      data-annotation-layer
      data-testid="canvas-annotation-layer"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ zIndex: LAYER.annotationLayer }}
    >
      {entries.map((entry) => {
        const active =
          entry.id === selectedId ||
          entry.id === hovered ||
          entry.id === highlightId
        return (
          <div
            key={`region-${entry.id}`}
            data-testid="canvas-annotation-region"
            data-annotation-id={entry.id}
            className={`absolute rounded-md border border-dashed transition-[border-color,box-shadow] duration-150 ${
              entry.resolved ? 'opacity-60' : ''
            }`}
            style={{
              left: entry.rect.left,
              top: entry.rect.top,
              width: entry.rect.width,
              height: entry.rect.height,
              borderColor: active
                ? entry.color
                : `color-mix(in srgb, ${entry.color} 60%, transparent)`,
              borderWidth: 2,
              opacity: entry.resolved ? 0.55 : 1
            }}
          />
        )
      })}
      {entries.map((entry) => {
        const marker = markerMap.get(entry.id)
        if (!marker) return null
        const active =
          entry.id === selectedId ||
          entry.id === hovered ||
          entry.id === highlightId
        return (
          <Button
            key={`marker-${entry.id}`}
            type="button"
            variant="secondary"
            size="none"
            title={`${entry.author}${entry.resolved ? ' · ✓' : ''}\n${entry.body}`}
            aria-label={t('markerLabel', {
              index: entry.index,
              body: entry.body
            })}
            data-testid="canvas-annotation-marker"
            data-annotation-id={entry.id}
            className={`pointer-events-auto absolute flex h-6 min-w-6 items-center justify-center rounded-pill border px-1 text-[11px] font-semibold shadow-float transition-transform duration-150 ${
              active ? 'scale-110' : ''
            } ${entry.id === highlightId ? 'animate-pulse' : ''}`}
            style={{
              left: marker.left,
              top: marker.top,
              borderColor: entry.color,
              backgroundColor: entry.resolved
                ? 'var(--surface-raised)'
                : entry.color,
              color: entry.resolved ? 'var(--text-2)' : 'var(--accent-text)'
            }}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              setSelected(entry.id)
              openDetail(entry.id)
            }}
            onMouseEnter={() => setHovered(entry.id)}
            onMouseLeave={() => setHovered(null)}
          >
            {entry.resolved ? (
              <Icon name="check" size={12} />
            ) : (
              entry.index
            )}
          </Button>
        )
      })}
    </div>
  )
}
