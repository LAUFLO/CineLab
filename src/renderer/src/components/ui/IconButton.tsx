import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from './cn'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  variant?: 'ghost' | 'secondary' | 'primary'
  /** circle: 悬浮、媒体、发送、关闭等单一动作；默认 square 为 8px 圆角方形 */
  shape?: 'square' | 'circle'
  size?: 'xs' | 'sm' | 'md' | 'lg'
  /** Preserve an existing custom class without applying primitive styles. */
  unstyled?: boolean
}

const VARIANTS = {
  ghost:
    'border border-transparent text-fg-muted hover:bg-[var(--ctl-ghost-hover)] hover:text-fg active:bg-[var(--ctl-ghost-active)]',
  secondary:
    'border border-[var(--ctl-secondary-border)] bg-[var(--ctl-secondary-bg)] text-fg shadow-[var(--ctl-secondary-shadow)] hover:border-[var(--ctl-secondary-border-hover)] hover:bg-[var(--ctl-secondary-bg-hover)] hover:shadow-[var(--ctl-secondary-shadow-hover)] active:bg-[var(--ctl-press-bg)] active:shadow-[var(--ctl-press-shadow)]',
  primary:
    'border border-[var(--ctl-primary-border)] bg-[var(--ctl-primary-bg)] text-accent-text shadow-[var(--ctl-primary-shadow)] hover:bg-[var(--ctl-primary-bg-hover)] hover:shadow-[var(--ctl-primary-shadow-hover)] active:brightness-95'
} as const

const SIZES = {
  xs: 'h-5 w-5',
  // 移动 Web 端标准图标按钮 32px 方形，与输入框/按钮高度一致
  sm: 'h-7 w-7 [[data-mobile-web]_&]:h-8 [[data-mobile-web]_&]:w-8',
  md: 'h-7 w-7 [[data-mobile-web]_&]:h-8 [[data-mobile-web]_&]:w-8',
  // 悬浮圆形主入口（如 CineBot 桌面触发按钮）
  lg: 'h-11 w-11'
} as const

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      className,
      label,
      title,
      variant = 'ghost',
      shape = 'square',
      size = 'sm',
      unstyled,
      type = 'button',
      ...props
    },
    ref
  ) {
    return (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        title={title ?? label}
        className={
          unstyled
            ? className
            : cn(
                'inline-flex shrink-0 items-center justify-center transition-[color,background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.96]',
                shape === 'circle' ? 'rounded-full' : 'rounded-md',
                'focus-visible:border-[var(--ctl-ring-border)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--ctl-ring-color)]',
                'disabled:pointer-events-none disabled:opacity-[0.42] disabled:shadow-none disabled:active:scale-100',
                VARIANTS[variant],
                SIZES[size],
                className
              )
        }
        {...props}
      />
    )
  }
)
