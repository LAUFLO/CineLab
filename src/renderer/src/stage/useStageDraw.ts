import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { StageVec3 } from '@shared/stage-schema'
import { projectStagePathPoint } from './stage-path-bridge'
import { useStageStore, type StageDrawMode } from './stageStore'

export interface StageDrawOverlayProps {
  onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void
  onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => void
  onPointerUp: () => void
  onPointerCancel: () => void
  onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => void
}

export interface StageDrawController {
  drawMode: StageDrawMode
  setDrawMode: (mode: StageDrawMode) => void
  drawPoints: Array<{ x: number; y: number }>
  drawHint: string
  finishDraw: () => void
  cancelDraw: () => void
  overlayProps: StageDrawOverlayProps
}

/**
 * 导演台手绘路径逻辑（桌面 StageWindow 与移动端视口共用）：
 * 覆盖层 pointer 采点 → 投影到绘制平面 → addPath；Esc 取消/退出绘制模式。
 */
export function useStageDraw(): StageDrawController {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const selectedObjectId = useStageStore((state) => state.selectedObjectId)
  const selectedCameraId = useStageStore((state) => state.selectedCameraId)
  const drawMode = useStageStore((state) => state.drawMode)
  const setDrawMode = useStageStore((state) => state.setDrawMode)
  const addPath = useStageStore((state) => state.addPath)
  const [drawPoints, setDrawPoints] = useState<Array<{ x: number; y: number }>>(
    []
  )
  const drawingRef = useRef(false)
  const drawRectRef = useRef<DOMRect | null>(null)

  const drawPlaneY = useMemo(() => {
    const object = doc?.objects.find((item) => item.id === selectedObjectId)
    if (object) return object.transform.position[1]
    const cameraId =
      selectedCameraId ?? doc?.activeCameraId ?? doc?.cameras[0]?.id
    const camera = doc?.cameras.find((item) => item.id === cameraId)
    if (!camera) return 0
    const targetY = camera.target[1]
    return Math.abs(camera.position[1] - targetY) < 0.2 ? 0 : targetY
  }, [doc, selectedObjectId, selectedCameraId])

  useEffect(() => {
    if (drawMode === 'off') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      if (drawingRef.current) {
        drawingRef.current = false
        setDrawPoints([])
        return
      }
      setDrawMode('off')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawMode, setDrawMode])

  const drawHint =
    drawMode === 'camera'
      ? t('window.drawHintCamera')
      : drawMode === 'object'
        ? t('window.drawHintObject', {
            name:
              doc?.objects.find((item) => item.id === selectedObjectId)?.name ??
              t('window.objectFallback')
          })
        : drawMode === 'follow'
          ? t('window.drawHintFollow')
          : ''

  const cancelDraw = (): void => {
    drawingRef.current = false
    setDrawPoints([])
  }

  const finishDraw = (): void => {
    const rect = drawRectRef.current
    const points = drawPoints
    drawingRef.current = false
    drawRectRef.current = null
    setDrawPoints([])
    if (drawMode === 'off' || !rect || points.length < 2) return
    const projected = points
      .map((point) =>
        projectStagePathPoint(
          rect.left + point.x,
          rect.top + point.y,
          drawPlaneY
        )
      )
      .filter((point): point is StageVec3 => Boolean(point))
    if (projected.length < 2) return
    const cameraId =
      selectedCameraId ?? doc?.activeCameraId ?? doc?.cameras[0]?.id
    const camera = doc?.cameras.find((item) => item.id === cameraId)
    addPath({
      kind: drawMode,
      ...(selectedObjectId ? { objectId: selectedObjectId } : {}),
      ...(drawMode === 'camera' && camera
        ? { height: camera.position[1] - drawPlaneY }
        : {}),
      points: projected
    })
  }

  const overlayProps: StageDrawOverlayProps = {
    onPointerDown: (event) => {
      if (event.button !== 0) return
      const rect = event.currentTarget.getBoundingClientRect()
      drawRectRef.current = rect
      drawingRef.current = true
      setDrawPoints([
        {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top
        }
      ])
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove: (event) => {
      if (!drawingRef.current) return
      const rect = event.currentTarget.getBoundingClientRect()
      const next = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top
      }
      setDrawPoints((current) => {
        const previous = current[current.length - 1]
        if (previous && Math.hypot(next.x - previous.x, next.y - previous.y) < 4) {
          return current
        }
        return [...current, next]
      })
    },
    onPointerUp: () => finishDraw(),
    onPointerCancel: cancelDraw,
    onContextMenu: (event) => {
      event.preventDefault()
      cancelDraw()
    }
  }

  return {
    drawMode,
    setDrawMode,
    drawPoints,
    drawHint,
    finishDraw,
    cancelDraw,
    overlayProps
  }
}
