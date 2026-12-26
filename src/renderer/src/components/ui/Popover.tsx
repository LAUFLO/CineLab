import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'
import { isMobileWeb } from '../../lib/mobile-web'
import { cn } from './cn'
import { useLayerStackZ } from './layers'
import { useExitAnimation } from './use-exit-animation'

export interface PopoverProps {
  open: boolean
  onClose: () => void
  /** 触发按钮的 ref；Popover 根据它的位置定位。 */
  anchorRef: RefObject<HTMLElement | null>
  /** 向上展开时，浮窗底部不越过该元素顶部，用于避免遮挡输入框。 */
  avoidRef?: RefObject<HTMLElement | null>
  children: ReactNode
  width?: number
  /** start: 左对齐触发按钮；end: 右对齐。 */
  align?: 'start' | 'end' | 'center'
  /** 触发按钮随画布移动时持续跟随，用于分组工具栏等会平移的锚点。 */
  follow?: boolean
  /** auto: 按可用空间翻转；top/bottom: 强制方向。 */
  placement?: 'auto' | 'top' | 'bottom'
  /** 面板最大高度，默认 420。 */
  maxHeight?: number
  /** 期望高度；实际高度会按可用空间与 maxHeight 收缩，未指定时由内容决定。 */
  height?: number
  /** 与锚点的间距，默认 6。 */
  gap?: number
  /** 不套用默认内边距与滚动，由调用方控制。 */
  bare?: boolean
  /** 移动端呈现：默认锚定原样（顶栏下拉、工具栏菜单等）；内容浏览类可显式使用 framed（四周留白、圆角、背景模糊的浮窗）。 */
  mobilePresentation?: 'anchored' | 'framed'
  /** 可选 portal 容器：预览遮罩内菜单挂到遮罩自己的 stacking context，避免被 backdrop-filter 遮住；默认 document.body。 */
  portalTargetRef?: RefObject<HTMLElement | null>
  className?: string
  ariaLabel?: string
}

interface PopoverPosition {
  left: number
  top: number
  width: number
  height: number | null
  maxHeight: number
}

const GAP = 12
const MARGIN = 8

/**
 * 通用浮层：任意内容 + 自动定位/翻转 + 点击外部/Esc 关闭。
 * 统一样式，业务代码不再自己写 `absolute + shadow-menu`。
 */
export function Popover({
  open,
  onClose,
  anchorRef,
  avoidRef,
  children,
  width = 224,
  align = 'start',
  follow = false,
  placement: preferredPlacement = 'auto',
  maxHeight = 420,
  height,
  gap = GAP,
  bare = false,
  mobilePresentation = 'anchored',
  className,
  ariaLabel,
  portalTargetRef
}: PopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<PopoverPosition | null>(null)
  const { rendered, closing } = useExitAnimation(open, 120)
  const zIndex = useLayerStackZ(rendered)

  const updatePosition = useCallback((): void => {
    const anchor = anchorRef.current
    if (!anchor) return

    const rect = anchor.getBoundingClientRect()
    const rawPanelHeight = panelRef.current?.offsetHeight ?? 0
    const panelHeight = Math.min(rawPanelHeight || maxHeight, maxHeight)
    const nextWidth = Math.min(width, window.innerWidth - MARGIN * 2)
    const rawLeft =
      align === 'end'
        ? rect.right - nextWidth
        : align === 'center'
          ? rect.left + rect.width / 2 - nextWidth / 2
          : rect.left
    const placement =
      preferredPlacement !== 'auto'
        ? preferredPlacement
        : rect.bottom + gap + panelHeight > window.innerHeight &&
            rect.top > panelHeight + gap
          ? 'top'
          : 'bottom'
    const available =
      placement === 'top'
        ? Math.max(
            120,
            (avoidRef?.current?.getBoundingClientRect().top ?? rect.top) -
              gap -
              MARGIN
          )
        : Math.max(120, window.innerHeight - rect.bottom - gap - MARGIN)
    const limit = Math.max(120, Math.min(maxHeight, available))
    const nextHeight = height === undefined ? null : Math.min(height, limit)
    const effectiveHeight = nextHeight ?? Math.min(panelHeight, limit)
    const top =
      placement === 'bottom'
        ? rect.bottom + gap
        : Math.max(MARGIN, rect.top - effectiveHeight - gap)

    setPosition((current) => {
      const next = {
        left: Math.max(
          MARGIN,
          Math.min(rawLeft, window.innerWidth - nextWidth - MARGIN)
        ),
        top: Math.max(MARGIN, Math.min(top, window.innerHeight - MARGIN)),
        width: nextWidth,
        height: nextHeight,
        maxHeight: limit
      }
      return current &&
        Math.abs(current.left - next.left) < 0.5 &&
        Math.abs(current.top - next.top) < 0.5 &&
        current.width === next.width &&
        current.height === next.height &&
        current.maxHeight === next.maxHeight
        ? current
        : next
    })
  }, [
    align,
    anchorRef,
    avoidRef,
    width,
    preferredPlacement,
    height,
    maxHeight,
    gap
  ])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    const frame = requestAnimationFrame(updatePosition)
    return () => cancelAnimationFrame(frame)
  }, [open, updatePosition])

  useEffect(() => {
    if (!open || !follow) return
    let frame = 0
    const tick = (): void => {
      updatePosition()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [open, follow, updatePosition])

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node
      if (panelRef.current?.contains(target)) return
      if (anchorRef.current?.contains(target)) return
      // 弹窗可能由浮层内的按钮打开，点击弹窗不应连带关闭浮层。
      // 若 Popover 的锚点本身就在该 dialog 内（如移动端全屏工作区 role=dialog），
      // 点击同一 dialog 内的其他区域属于「点外」，应正常关闭。
      if (target instanceof Element) {
        const dialog = target.closest('[role="dialog"]')
        const anchor = anchorRef.current
        if (dialog && !(anchor && dialog.contains(anchor))) return
      }
      // Select 菜单 portal 到 body；点选项时不能把它当成外部点击。
      if (target instanceof Element && target.closest('[data-select-menu]')) {
        return
      }
      onClose()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    const onReflow = (): void => updatePosition()

    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onReflow)
    window.addEventListener('scroll', onReflow, true)

    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onReflow)
      window.removeEventListener('scroll', onReflow, true)
    }
  }, [open, onClose, updatePosition, anchorRef])

  if (!rendered) return null

  const mobile = isMobileWeb()
  const portalTarget = portalTargetRef?.current ?? document.body

  if (mobile && mobilePresentation === 'framed') {
    return createPortal(
      <div
        className="cm-mobile-framed-layer"
        style={{
          zIndex,
          ...(closing
            ? {
                animation: 'dialog-overlay-out 120ms ease-in forwards',
                pointerEvents: 'none' as const
              }
            : {})
        }}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-label={ariaLabel}
          onPointerDown={(event) => event.stopPropagation()}
          style={
            closing
              ? { animation: 'dialog-out 120ms ease-in forwards' }
              : undefined
          }
          className={cn(
            'cm-mobile-framed-panel',
            bare ? '' : 'overflow-y-auto p-[5px]',
            className
          )}
        >
          {children}
        </div>
      </div>,
      portalTarget
    )
  }

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={ariaLabel}
      onPointerDown={(event) => event.stopPropagation()}
      className={cn(
        'fixed rounded-card border border-border-strong bg-surface-raised shadow-menu',
        closing ? '' : 'animate-[menu-in_120ms_ease-out]',
        bare ? '' : 'overflow-y-auto p-1',
        mobile && 'cm-mobile-anchored-popover',
        className
      )}
      style={{
        zIndex,
        left: position?.left ?? MARGIN,
        top: position?.top ?? MARGIN,
        width: position?.width ?? width,
        height: position?.height ?? undefined,
        maxHeight:
          position?.maxHeight ??
          Math.min(maxHeight, window.innerHeight - MARGIN * 2),
        visibility: position ? 'visible' : 'hidden',
        ...(closing
          ? {
              animation: 'dialog-out 120ms ease-in forwards',
              pointerEvents: 'none' as const
            }
          : {})
      }}
    >
      {children}
    </div>,
    portalTarget
  )
}
