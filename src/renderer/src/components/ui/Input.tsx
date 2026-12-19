import {
  forwardRef,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes
} from 'react'
import { cn } from './cn'

export type ControlSize = 'xs' | 'sm' | 'md' | 'lg'

const FIELD_CLASS =
  'w-full rounded-md border border-[var(--ctl-input-border)] bg-[var(--ctl-input-bg)] text-fg placeholder:text-fg-subtle outline-none transition-[background-color,border-color,box-shadow] duration-150 hover:border-[var(--ctl-input-border-hover)] hover:bg-[var(--ctl-input-bg-hover)] focus:border-[var(--ctl-ring-border)] focus:bg-surface focus:shadow-[0_0_0_3px_var(--ctl-input-ring)] aria-invalid:border-danger/60 disabled:opacity-50'

const INPUT_SIZES: Record<ControlSize, string> = {
  // 全客户端控件统一高度 28px（桌面）/ 32px（移动），尺寸差异只体现在内边距/字号
  xs: 'h-7 [[data-mobile-web]_&]:h-8 px-2 text-xs',
  sm: 'h-7 [[data-mobile-web]_&]:h-8 px-2 text-xs',
  md: 'h-7 [[data-mobile-web]_&]:h-8 px-3 text-[13px]',
  lg: 'h-7 [[data-mobile-web]_&]:h-8 px-3.5 text-sm'
}

const TEXTAREA_CLASS =
  'w-full resize-none rounded-[10px] border border-[var(--ctl-input-border)] bg-[var(--ctl-input-bg)] px-3 py-2 text-[13px] leading-[1.6] text-fg placeholder:text-fg-subtle outline-none transition-[background-color,border-color,box-shadow] duration-150 hover:border-[var(--ctl-input-border-hover)] hover:bg-[var(--ctl-input-bg-hover)] focus:border-[var(--ctl-ring-border)] focus:bg-surface focus:shadow-[0_0_0_3px_var(--ctl-input-ring)] disabled:opacity-50'

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  unstyled?: boolean
  size?: ControlSize
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, unstyled, size = 'md', ...props },
  ref
) {
  return (
    <input
      ref={ref}
      className={
        unstyled
          ? className
          : cn(FIELD_CLASS, INPUT_SIZES[size], className)
      }
      {...props}
    />
  )
})

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  unstyled?: boolean
  size?: ControlSize
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea({ className, unstyled, size = 'md', ...props }, ref) {
    return (
      <textarea
        ref={ref}
        className={
          unstyled
            ? className
            : cn(
                'min-h-[74px] overflow-y-auto',
                TEXTAREA_CLASS,
                size === 'sm' || size === 'xs' ? 'px-2 py-1.5 text-xs' : '',
                size === 'lg' ? 'px-3.5 py-2.5 text-sm' : '',
                className
              )
        }
        {...props}
      />
    )
  }
)
