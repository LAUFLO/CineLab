import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode
} from 'react'
import { createPortal } from 'react-dom'
import { isMobileWeb } from '../../lib/mobile-web'
import { cn } from './cn'
import { useLayerStackZ } from './layers'
import { useExitAnimation } from './use-exit-animation'

export interface MenuProps {
  open: boolean
  onClose: () => void
  x: number
  y: number
  width?: number
  children: ReactNode
  className?: string
  onContextMenu?: (event: MouseEvent<HTMLDivElement>) => void
  /** cursor: x/y 为左上角；auto: 优先向下，空间不足向上翻；above: y 为菜单底边 */
  placement?: 'cursor' | 'auto' | 'above'
  /** 菜单内容最大高度；不传时按锚点可用空间计算 */
  maxHeight?: number
  /** portal 渲染的二级子菜单选择器；命中时视作菜单内部，不触发关闭 */
  keepOpenSelector?: string
}

export function Menu({
  open,
  onClose,
  x,
  y,
  width = 200,
  children,
  className,
  onContextMenu,
  placement = 'cursor',
  maxHeight,
  keepOpenSelector
}: MenuProps) {
  const mobile = isMobileWeb()
  const menuRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<{
    top: number
    maxHeight?: number
    scroll: boolean
  } | null>(null)
  const { rendered, closing } = useExitAnimation(open, 120)
  const zIndex = useLayerStackZ(rendered)

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (menuRef.current?.contains(target as Node)) return
      if (
        keepOpenSelector &&
        target instanceof Element &&
        target.closest(keepOpenSelector)
      ) {
        return
      }
      onClose()
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return

      const items = Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>(
          '[role="menuitem"]:not([disabled])'
        ) ?? []
      )
      if (items.length === 0) return

      event.preventDefault()
      const current = items.indexOf(document.activeElement as HTMLElement)
      const delta = event.key === 'ArrowDown' ? 1 : -1
      const next = (current + delta + items.length) % items.length
      items[next].focus()
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    menuRef.current
      ?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')
      ?.focus()

    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open, onClose, keepOpenSelector])

  useLayoutEffect(() => {
    if (!rendered) {
      setLayout(null)
      return
    }
    const element = menuRef.current
    if (!element) return

    const measure = (): void => {
      const padding = 8
      // scrollHeight 在无溢出时可能漏掉底部 padding；offsetHeight 又会被 maxHeight 限制
      const bottomPadding =
        Number.parseFloat(getComputedStyle(element).paddingBottom) || 0
      const naturalHeight = element.scrollHeight + bottomPadding

      if (!mobile && placement === 'cursor' && maxHeight === undefined) {
        const top = Math.max(padding, Math.min(y, window.innerHeight - padding))
        setLayout((current) =>
          current?.top === top &&
          current.maxHeight === undefined &&
          !current.scroll
            ? current
            : { top, scroll: false }
        )
        return
      }

      const effectivePlacement =
        mobile && placement === 'cursor' ? 'auto' : placement
      const spaceBelow = Math.max(120, window.innerHeight - y - padding)
      const spaceAbove = Math.max(120, y - padding)
      const flip =
        effectivePlacement === 'above' ||
        (effectivePlacement === 'auto' &&
          naturalHeight > spaceBelow &&
          spaceAbove > spaceBelow)
      const available = flip ? spaceAbove : spaceBelow
      const limit = Math.min(maxHeight ?? available, available)
      // 内容不足时不要设置 maxHeight，避免底部 padding 被裁切
      const scroll = naturalHeight > limit + 1
      const height = scroll ? limit : undefined
      const renderedHeight = height ?? naturalHeight
      const top = flip
        ? Math.max(padding, y - renderedHeight)
        : Math.min(y, window.innerHeight - renderedHeight - padding)

      setLayout((current) =>
        current?.top === top &&
        current.maxHeight === height &&
        current.scroll === scroll
          ? current
          : { top, maxHeight: height, scroll }
      )
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [mobile, open, rendered, y, placement, maxHeight])

  if (!rendered) return null

  if (mobile) {
    return createPortal(
      <div
        ref={menuRef}
        role="menu"
        onPointerDown={(event) => event.stopPropagation()}
        onContextMenu={onContextMenu}
        className={cn(
          'fixed rounded-card border border-border-strong bg-surface-raised p-[5px] shadow-menu',
          'cm-mobile-anchored-menu',
          className
        )}
        style={{
          zIndex,
          left: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
          top: layout?.top ?? Math.max(8, Math.min(y, window.innerHeight - 8)),
          width,
          maxHeight: layout?.maxHeight,
          overflowY: layout?.scroll ? 'auto' : undefined,
          visibility: layout ? 'visible' : 'hidden',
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
      document.body
    )
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={onContextMenu}
      className={cn(
        'fixed rounded-card border border-border-strong bg-surface-raised p-[5px] shadow-menu',
        className
      )}
      style={{
        zIndex,
        left: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
        top: layout?.top ?? Math.max(8, Math.min(y, window.innerHeight - 8)),
        width,
        maxHeight: layout?.maxHeight,
        overflowY: layout?.scroll ? 'auto' : undefined,
        visibility: layout ? 'visible' : 'hidden'
      }}
    >
      {children}
    </div>,
    document.body
  )
}

export interface MenuItemProps {
  children: ReactNode
  icon?: ReactNode
  trailing?: ReactNode
  danger?: boolean
  disabled?: boolean
  active?: boolean
  title?: string
  className?: string
  onSelect: (event: MouseEvent<HTMLButtonElement>) => void
  onMouseDown?: (event: MouseEvent<HTMLButtonElement>) => void
  onMouseEnter?: (event: MouseEvent<HTMLButtonElement>) => void
  onMouseLeave?: (event: MouseEvent<HTMLButtonElement>) => void
}

export function MenuItem({
  children,
  icon,
  trailing,
  danger,
  disabled,
  active,
  title,
  className,
  onSelect,
  onMouseDown,
  onMouseEnter,
  onMouseLeave
}: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={title}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(event)
      }}
      onMouseDown={onMouseDown}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors',
        'hover:bg-[var(--ctl-menu-item-hover)] focus-visible:bg-[var(--ctl-menu-item-hover)] focus-visible:outline-none',
        active ? 'is-active bg-[var(--ctl-selected-bg)] text-fg' : '',
        danger ? 'text-danger' : 'text-fg',
        'disabled:pointer-events-none disabled:opacity-40',
        className
      )}
    >
      {icon ? <span className="shrink-0 text-fg-subtle">{icon}</span> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing ? (
        <span className="ml-auto flex shrink-0 items-center gap-2 text-xs text-fg-subtle">
          {trailing}
        </span>
      ) : null}
    </button>
  )
}

export function MenuSeparator() {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      className="my-0.5 h-1.5 shrink-0"
    />
  )
}
