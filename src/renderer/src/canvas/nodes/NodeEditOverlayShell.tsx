import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'
import { useReactFlow, useViewport, type Viewport } from '@xyflow/react'
import { TITLE_HEIGHT } from '@shared/canvas-schema'
import { Icon, type IconName } from '../../components/Icon'
import { IconButton, cn } from '../../components/ui'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore } from '../../stores/ui'

export interface NodeEditOverlayRect {
  left: number
  top: number
  width: number
  height: number
}

interface NodeEditOverlayShellProps {
  open: boolean
  nodeId: string
  cardRef: RefObject<HTMLDivElement | null>
  mode: 'layer-split' | 'portrait' | 'emotion'
  title: string
  icon: IconName
  onClose: () => void
  toolbarActions?: ReactNode
  overlay?: ReactNode | ((rect: NodeEditOverlayRect) => ReactNode)
  panel: ReactNode | ((rect: NodeEditOverlayRect) => ReactNode)
  panelWidth?: number
  panelHeight?: number
  panelGap?: number
  panelClassName?: string
  overlayClassName?: string
}

export function NodeEditOverlayShell({
  open,
  nodeId,
  cardRef,
  mode,
  title,
  icon,
  onClose,
  toolbarActions,
  overlay,
  panel,
  panelWidth,
  panelHeight = 340,
  panelGap = 10,
  panelClassName,
  overlayClassName
}: NodeEditOverlayShellProps) {
  const settingsOpen = useSettingsStore((state) => state.panelOpen)
  const setActiveNodeEditor = useUIStore((state) => state.setActiveNodeEditor)
  const { x: viewX, y: viewY, zoom: viewZoom } = useViewport()
  const { getViewport, setViewport } = useReactFlow()
  const [rect, setRect] = useState<NodeEditOverlayRect | null>(null)
  const previousViewportRef = useRef<Viewport | null>(null)

  useEffect(() => {
    if (!open) return
    setActiveNodeEditor(mode)
    return () => {
      if (useUIStore.getState().activeNodeEditor === mode) {
        setActiveNodeEditor(null)
      }
    }
  }, [open, mode, setActiveNodeEditor])

  useLayoutEffect(() => {
    if (!open) return
    const sync = (): void => {
      const element = cardRef.current
      if (!element) return
      const bounds = element.getBoundingClientRect()
      setRect({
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
  }, [open, cardRef, viewX, viewY, viewZoom])

  useEffect(() => {
    if (!open) return
    const element = cardRef.current
    if (!element) return
    const bounds = element.getBoundingClientRect()
    const availableBottom = window.innerHeight - 16
    previousViewportRef.current = getViewport()
    if (bounds.bottom + panelGap + panelHeight > availableBottom) {
      const delta = Math.min(
        bounds.bottom + panelGap + panelHeight - availableBottom,
        Math.max(0, bounds.top - 44)
      )
      if (delta > 0) {
        const viewport = getViewport()
        void setViewport(
          { ...viewport, y: viewport.y - delta },
          { duration: 180 }
        )
      }
    }
    return () => {
      const previous = previousViewportRef.current
      previousViewportRef.current = null
      if (previous) void setViewport(previous, { duration: 160 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, nodeId, panelGap, panelHeight])

  useEffect(() => {
    if (!open || settingsOpen) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose, settingsOpen])

  if (!open || !rect || settingsOpen) return null

  const toolbarTop = Math.max(44, rect.top - TITLE_HEIGHT - 52)
  const panelTop = rect.top + rect.height + panelGap
  const width =
    panelWidth ?? Math.min(720, Math.max(380, Math.round(rect.width)))
  const maxHeight = Math.max(160, window.innerHeight - panelTop - 16)

  return createPortal(
    <>
      <div
        role="toolbar"
        data-node-chrome
        className="fixed z-[1091] flex h-9 -translate-x-1/2 items-center gap-0.5 rounded-card border border-border bg-surface-raised px-1 shadow-float"
        style={{ left: rect.left + rect.width / 2, top: toolbarTop }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <IconButton label={`退出${title}`} size="md" onClick={onClose}>
          <Icon name="close" size={16} />
        </IconButton>
        <span className="mx-1 h-4 w-px bg-divider" />
        <span className="flex items-center gap-1.5 px-1 text-[12px] font-medium">
          <Icon name={icon} size={13} />
          {title}
        </span>
        {toolbarActions ? (
          <>
            <span className="mx-1 h-4 w-px bg-divider" />
            {toolbarActions}
          </>
        ) : null}
      </div>

      <div
        data-node-chrome
        className={cn('fixed z-[1090]', overlayClassName)}
        style={{
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {typeof overlay === 'function' ? overlay(rect) : overlay}
      </div>

      <div
        data-node-chrome
        className={cn(
          'fixed z-[1091] -translate-x-1/2 overflow-y-auto rounded-panel border border-border bg-surface-raised p-4 shadow-float',
          panelClassName
        )}
        style={{
          left: rect.left + rect.width / 2,
          top: panelTop,
          width,
          maxHeight
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {typeof panel === 'function' ? panel(rect) : panel}
      </div>
    </>,
    document.body
  )
}
