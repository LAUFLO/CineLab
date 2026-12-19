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
  primary: 'bg-accent text-accent-text hover:bg-accent-hover',
  secondary:
    'border border-border text-fg-muted hover:border-border-strong hover:text-fg',
  ghost: 'text-fg-muted hover:bg-surface-hover hover:text-fg',
  danger: 'bg-danger text-fg-inverse'
}

const SIZES: Record<ButtonSize, string> = {
  // 全客户端控件统一高度 28px（与 sm 一致），尺寸差异只体现在内边距/字号
  // 移动 Web 端标准按钮统一 32px，显式 !h-* 的紧凑按钮保持原尺寸
  xs: 'h-7 [[data-mobile-web]_&]:h-8 gap-1.5 rounded-md px-[10px] text-xs',
  sm: 'h-7 [[data-mobile-web]_&]:h-8 gap-1.5 px-[10px] text-xs',
  md: 'h-7 [[data-mobile-web]_&]:h-8 gap-1.5 px-4 text-sm',
  lg: 'h-7 [[data-mobile-web]_&]:h-8 gap-2 px-4 text-sm',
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
                'inline-flex items-center justify-center rounded-md font-medium transition-[color,background-color,border-color,transform] duration-100 active:scale-[0.97]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                'disabled:pointer-events-none disabled:opacity-50',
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
