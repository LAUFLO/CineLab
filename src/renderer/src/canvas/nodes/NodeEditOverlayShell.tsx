import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { useReactFlow, useViewport, type Viewport } from '@xyflow/react'
import { TITLE_HEIGHT } from '@shared/canvas-schema'
import { Icon, type IconName } from '../../components/Icon'
import { IconButton, cn, useLayerStackZ } from '../../components/ui'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore } from '../../stores/ui'
import { motionDuration } from '../node-motion'

export interface NodeEditOverlayRect {
  left: number
  top: number
  width: number
  height: number
}

export type NodeEditorMode =
  | 'layer-split'
  | 'portrait'
  | 'emotion'
  | 'color-grade'
  | 'outpaint'
  | 'grid-split'
  | 'mask'
  | 'motion'
  | 'timeline'
  | 'sphere'
  | 'box'
  | 'prompt'
  | 'subject'
  | 'matting'
  | 'retexture'

interface NodeEditOverlayShellProps {
  open: boolean
  nodeId: string
  cardRef?: RefObject<HTMLDivElement | null>
  /** 已有编辑器可直接传屏幕矩形，跳过内部同步。 */
  rect?: NodeEditOverlayRect
  mode: NodeEditorMode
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
  rect,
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
  const { t } = useTranslation('canvas-overlays')
  const settingsOpen = useSettingsStore((state) => state.panelOpen)
  const layerZ = useLayerStackZ(open && !settingsOpen)
  const setActiveNodeEditor = useUIStore((state) => state.setActiveNodeEditor)
  const { x: viewX, y: viewY, zoom: viewZoom } = useViewport()
  const { getViewport, setViewport } = useReactFlow()
  const [syncedRect, setSyncedRect] = useState<NodeEditOverlayRect | null>(
    null
  )
  const previousViewportRef = useRef<Viewport | null>(null)
  const viewportAdjustedRef = useRef(false)
  const resolvedRect = rect ?? syncedRect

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
    if (!open || rect) return
    const sync = (): void => {
      const element = cardRef?.current
      if (!element) return
      const bounds = element.getBoundingClientRect()
      setSyncedRect({
        left: bounds.left,
        top: bounds.top,
        width: bounds.width,
        height: bounds.height
      })
    }
    sync()
    const element = cardRef?.current
    const observer = element ? new ResizeObserver(sync) : null
    if (element) observer?.observe(element)
    window.addEventListener('resize', sync)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [open, cardRef, rect, viewX, viewY, viewZoom])

  useEffect(() => {
    if (!open) {
      viewportAdjustedRef.current = false
      return
    }
    if (viewportAdjustedRef.current) return
    const bounds =
      resolvedRect ?? cardRef?.current?.getBoundingClientRect() ?? null
    if (!bounds) return
    viewportAdjustedRef.current = true
    const bottom =
      'bottom' in bounds ? bounds.bottom : bounds.top + bounds.height
    const availableBottom =
      (window.visualViewport?.height ?? window.innerHeight) - 16
    previousViewportRef.current = getViewport()
    if (bottom + panelGap + panelHeight > availableBottom) {
      const delta = Math.min(
        bottom + panelGap + panelHeight - availableBottom,
        Math.max(0, bounds.top - 44)
      )
      if (delta > 0) {
        const viewport = getViewport()
        void setViewport(
          { ...viewport, y: viewport.y - delta },
          { duration: motionDuration(180) }
        )
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, panelGap, panelHeight, resolvedRect?.top, resolvedRect?.height])

  useEffect(() => {
    if (!open) return
    return () => {
      const previous = previousViewportRef.current
      previousViewportRef.current = null
      viewportAdjustedRef.current = false
      if (previous) void setViewport(previous, { duration: motionDuration(160) })
    }
  }, [open, setViewport])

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

  if (!open || !resolvedRect || settingsOpen) return null

  const toolbarTop = Math.max(44, resolvedRect.top - TITLE_HEIGHT - 52)
  const panelTop = resolvedRect.top + resolvedRect.height + panelGap
  const viewportWidth = window.innerWidth
  const viewportHeight = window.visualViewport?.height ?? window.innerHeight
  const width = Math.max(
    200,
    Math.min(
      viewportWidth - 16,
      panelWidth ?? Math.min(720, Math.max(380, Math.round(resolvedRect.width)))
    )
  )
  const panelCenter = Math.min(
    Math.max(resolvedRect.left + resolvedRect.width / 2, width / 2 + 8),
    viewportWidth - width / 2 - 8
  )
  const maxHeight = Math.max(160, viewportHeight - panelTop - 16)

  return createPortal(
    <>
      <div
        role="toolbar"
        data-node-chrome
        className="fixed flex h-9 max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto whitespace-nowrap rounded-card border border-border bg-surface-raised px-1 shadow-float [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{
          zIndex: layerZ + 1,
          left: resolvedRect.left + resolvedRect.width / 2,
          top: toolbarTop
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <IconButton
          label={t('editShell.exit', { title })}
          size="md"
          onClick={onClose}
        >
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
        className={cn(
          'fixed overflow-hidden rounded-card',
          overlayClassName
        )}
        style={{
          zIndex: layerZ,
          left: resolvedRect.left,
          top: resolvedRect.top,
          width: resolvedRect.width,
          height: resolvedRect.height
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {typeof overlay === 'function'
          ? overlay(resolvedRect)
          : overlay}
      </div>

      <div
        data-node-chrome
        className={cn(
          'fixed -translate-x-1/2 overflow-y-auto rounded-panel border border-border bg-surface-raised p-4 shadow-float',
          panelClassName
        )}
        style={{
          zIndex: layerZ + 1,
          left: panelCenter,
          top: panelTop,
          width,
          maxHeight
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        {typeof panel === 'function' ? panel(resolvedRect) : panel}
      </div>
    </>,
    document.body
  )
}
