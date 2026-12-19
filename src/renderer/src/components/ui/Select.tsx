import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../Icon'
import { cn } from './cn'
import type { ControlSize } from './Input'
import { useLayerStackZ } from './layers'

const SELECT_SIZES: Record<ControlSize, string> = {
  // 全客户端控件统一高度 28px（与按钮一致），尺寸差异只体现在最小宽度/字号；
  // 移动 Web 端标准下拉框统一 32px；显式 !h-* 的紧凑下拉保持原尺寸
  xs: 'h-7 [[data-mobile-web]_&]:h-8 min-w-[88px] pl-2 pr-1.5 text-[11px]',
  sm: 'h-7 [[data-mobile-web]_&]:h-8 min-w-[96px] pl-2.5 pr-1.5 text-xs',
  md: 'h-7 [[data-mobile-web]_&]:h-8 min-w-[120px] pl-3 pr-1.5 text-[13px]',
  lg: 'h-7 [[data-mobile-web]_&]:h-8 min-w-[140px] pl-3.5 pr-2 text-sm'
}

export interface SelectOption<T extends string> {
  value: T
  label: string
  disabled?: boolean
  /** 置灰时显示的原因 */
  hint?: string
}

interface SelectProps<T extends string> {
  value: T
  size?: ControlSize
  options: SelectOption<T>[]
  onChange: (value: T) => void
  disabled?: boolean
  className?: string
  title?: string
  id?: string
  name?: string
  ariaLabel?: string
  /** trigger: 菜单与按钮同宽；auto: 至少 180px */
  menuWidth?: 'trigger' | 'auto'
}

interface MenuPosition {
  left: number
  top: number
  width: number
  placement: 'bottom' | 'top'
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  disabled,
  className,
  title,
  id,
  name,
  ariaLabel,
  menuWidth = 'auto',
  size = 'md'
}: SelectProps<T>) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<MenuPosition | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const zIndex = useLayerStackZ(open)

  const selected =
    options.find((option) => option.value === value) ?? options[0]

  const updatePosition = useCallback((): void => {
    const trigger = triggerRef.current
    const menu = menuRef.current
    if (!trigger) return

    const rect = trigger.getBoundingClientRect()
    const width =
      menuWidth === 'trigger'
        ? Math.max(rect.width, 96)
        : Math.min(
            Math.max(rect.width, 180),
            Math.max(180, window.innerWidth - 16)
          )
    const menuHeight = menu?.offsetHeight ?? 0
    const menuGap = 12
    const placement =
      rect.bottom + menuGap + menuHeight > window.innerHeight &&
      rect.top > menuHeight + menuGap
        ? 'top'
        : 'bottom'

    const next: MenuPosition = {
      left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      top:
        placement === 'bottom'
          ? rect.bottom + menuGap
          : Math.max(8, rect.top - menuHeight - menuGap),
      width,
      placement
    }

    setPosition((current) =>
      current &&
      current.left === next.left &&
      current.top === next.top &&
      current.width === next.width &&
      current.placement === next.placement
        ? current
        : next
    )
  }, [menuWidth])

  useLayoutEffect(() => {
    if (!open) return

    updatePosition()

    // PromptBar 会跟随节点移动并带入 180ms 入场动画，菜单需要持续跟住，
    // 否则打开后再移动会停在旧位置。
    let frame = 0
    const started = performance.now()
    const track = (): void => {
      updatePosition()
      if (performance.now() - started < 320) {
        frame = requestAnimationFrame(track)
      }
    }
    frame = requestAnimationFrame(track)

    return () => cancelAnimationFrame(frame)
  }, [open, options.length, updatePosition])

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setOpen(false)
    }

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setOpen(false)
      triggerRef.current?.focus()
    }

    const onReflow = (): void => updatePosition()

    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('resize', onReflow)
    window.addEventListener('scroll', onReflow, true)

    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('resize', onReflow)
      window.removeEventListener('scroll', onReflow, true)
    }
  }, [open, options.length, updatePosition])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={cn(
          'group inline-flex items-center justify-between gap-2 rounded-md border border-[var(--ctl-secondary-border)] bg-[var(--ctl-secondary-bg)] text-fg shadow-[var(--ctl-secondary-shadow)] transition-[background-color,border-color,box-shadow,color] duration-150',
          SELECT_SIZES[size],
          'hover:border-[var(--ctl-secondary-border-hover)] hover:bg-[var(--ctl-secondary-bg-hover)] hover:shadow-[var(--ctl-secondary-shadow-hover)]',
          'focus-visible:border-[var(--ctl-ring-border)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--ctl-ring-color)]',
          'disabled:pointer-events-none disabled:opacity-[0.42] disabled:shadow-none',
          open &&
            'border-[var(--ctl-ring-border)] ring-[3px] ring-[var(--ctl-ring-color)] hover:border-[var(--ctl-ring-border)]',
          className
        )}
        id={id}
        name={name}
        aria-label={ariaLabel}
        disabled={disabled}
        title={title ?? selected?.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="truncate">{selected?.label}</span>
        <span
          className={cn(
            'inline-flex size-[18px] shrink-0 items-center justify-center rounded-md text-[var(--ctl-icon)] transition-[transform,background-color,color] duration-150 group-hover:bg-[var(--ctl-ghost-hover)] group-hover:text-fg',
            open &&
              'rotate-180 group-hover:bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] group-hover:text-accent'
          )}
        >
          <Icon name="chevron-down" size={12} />
        </span>
      </button>

      {open
        ? createPortal(
            <div
              ref={menuRef}
              className={cn(
                'fixed max-h-[280px] overflow-y-auto rounded-card border border-border-strong bg-surface-raised p-[5px] shadow-menu',
                position?.placement === 'top' ? 'is-top' : ''
              )}
              role="listbox"
              data-select-menu=""
              style={
                position
                  ? {
                      zIndex,
                      left: position.left,
                      top: position.top,
                      width: position.width
                    }
                  : { zIndex, visibility: 'hidden' }
              }
            >
              {options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  className={cn(
                    'flex min-h-8 w-full items-center gap-2 rounded-md px-2.5 text-left text-[13px] leading-8 transition-colors',
                    option.value === value
                      ? 'bg-[var(--ctl-selected-bg)] font-medium text-fg shadow-[inset_0_0_0_1px_var(--ctl-selected-border)] hover:bg-[var(--ctl-selected-bg)]'
                      : 'text-fg-muted hover:bg-[var(--ctl-menu-item-hover)] hover:text-fg',
                    'disabled:pointer-events-none disabled:opacity-50'
                  )}
                  disabled={option.disabled}
                  title={option.hint ?? option.label}
                  onClick={() => {
                    onChange(option.value)
                    setOpen(false)
                  }}
                >
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  <Icon
                    name="check"
                    size={14}
                    className={cn(
                      'ml-auto shrink-0',
                      option.value === value ? 'text-accent' : 'invisible'
                    )}
                  />
                </button>
              ))}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
