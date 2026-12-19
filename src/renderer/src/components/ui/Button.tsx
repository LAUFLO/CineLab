import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from './cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'none'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Preserve an existing custom class without applying primitive styles. */
  unstyled?: boolean
}

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'border border-[var(--ctl-primary-border)] bg-[var(--ctl-primary-bg)] text-accent-text shadow-[var(--ctl-primary-shadow)] hover:bg-[var(--ctl-primary-bg-hover)] hover:shadow-[var(--ctl-primary-shadow-hover)] active:brightness-95',
  secondary:
    'border border-[var(--ctl-secondary-border)] bg-[var(--ctl-secondary-bg)] text-fg shadow-[var(--ctl-secondary-shadow)] hover:border-[var(--ctl-secondary-border-hover)] hover:bg-[var(--ctl-secondary-bg-hover)] hover:shadow-[var(--ctl-secondary-shadow-hover)] active:bg-[var(--ctl-press-bg)] active:shadow-[var(--ctl-press-shadow)]',
  ghost:
    'border border-transparent text-fg-muted hover:bg-[var(--ctl-ghost-hover)] hover:text-fg active:bg-[var(--ctl-ghost-active)]',
  danger:
    'border border-[var(--ctl-danger-border)] bg-[var(--ctl-danger-bg)] text-accent-text shadow-[var(--ctl-danger-shadow)] hover:bg-[var(--ctl-danger-bg-hover)] active:brightness-95'
}

const SIZES: Record<ButtonSize, string> = {
  // 全客户端控件统一高度 28px（桌面）；移动 Web 端标准按钮统一 32px，
  // 显式 !h-* 的紧凑按钮保持原尺寸。尺寸差异体现在内边距与字号。
  xs: 'h-7 [[data-mobile-web]_&]:h-8 gap-1 rounded-md px-2 text-[11px]',
  sm: 'h-7 [[data-mobile-web]_&]:h-8 gap-1.5 rounded-md px-2.5 text-xs',
  md: 'h-7 [[data-mobile-web]_&]:h-8 gap-1.5 rounded-md px-3 text-[13px]',
  lg: 'h-7 [[data-mobile-web]_&]:h-8 gap-2 rounded-md px-4 text-sm',
  // 图标+文字必须有间距：无尺寸模式也保留默认间隔，自定义类可再覆盖
  none: 'gap-1.5'
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      className,
      variant = 'secondary',
      size = 'md',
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
        className={
          unstyled
            ? className
            : cn(
                'inline-flex items-center justify-center rounded-md font-medium transition-[background-color,border-color,box-shadow,color,transform,filter] duration-150 active:scale-[0.985] active:translate-y-[0.5px]',
                'focus-visible:border-[var(--ctl-ring-border)] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[var(--ctl-ring-color)]',
                'disabled:pointer-events-none disabled:opacity-[0.42] disabled:shadow-none disabled:active:scale-100 disabled:active:translate-y-0',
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
