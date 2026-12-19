import {
  forwardRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode
} from 'react'
import { Icon, type IconName } from '../Icon'
import { cn } from './cn'

/** 组合字段：输入框与按钮共用同一外壳（高度随标准控件 28px 桌面 / 32px 移动） */
export const INPUT_GROUP_CLASS =
  'flex h-7 [[data-mobile-web]_&]:h-8 items-center rounded-md border border-[var(--ctl-input-border)] bg-[var(--ctl-input-bg)] shadow-[inset_0_1px_1px_rgba(24,24,27,0.02)] transition-[background-color,border-color,box-shadow] duration-150 hover:border-[var(--ctl-input-border-hover)] focus-within:border-[var(--ctl-ring-border)] focus-within:bg-surface focus-within:shadow-[0_0_0_3px_var(--ctl-input-ring)]'

export function InputGroup({
  className,
  children
}: {
  className?: string
  children: ReactNode
}): ReactNode {
  return <div className={cn(INPUT_GROUP_CLASS, className)}>{children}</div>
}

export interface InputGroupInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** 左侧前置图标（紧贴输入框左侧） */
  icon?: IconName
}

export const InputGroupInput = forwardRef<HTMLInputElement, InputGroupInputProps>(
  function InputGroupInput({ className, icon, ...props }, ref) {
    return (
      <>
        {icon ? (
          <Icon
            name={icon}
            size={14}
            className="ml-2.5 shrink-0 text-fg-subtle"
          />
        ) : null}
        <input
          ref={ref}
          className={cn(
            'h-full min-w-0 flex-1 border-0 bg-transparent px-2 text-[13px] text-fg outline-none placeholder:text-fg-subtle',
            icon ? 'pl-1.5' : 'pl-2.5',
            className
          )}
          {...props}
        />
      </>
    )
  }
)

export function InputGroupSeparator(): ReactNode {
  return <span className="h-4 w-px shrink-0 bg-[var(--divider)]" aria-hidden />
}

export interface InputGroupButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: IconName
  accent?: boolean
}

export function InputGroupButton({
  className,
  children,
  icon,
  accent = false,
  type = 'button',
  ...props
}: InputGroupButtonProps): ReactNode {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex h-full shrink-0 items-center gap-1.5 border-0 bg-transparent px-3 text-xs font-medium transition-colors duration-150 hover:bg-[var(--ctl-ghost-hover)] disabled:pointer-events-none disabled:opacity-45',
        accent ? 'text-accent' : 'text-fg',
        className
      )}
      {...props}
    >
      {icon ? (
        <Icon
          name={icon}
          size={13}
          className={accent ? 'text-accent' : 'text-[var(--ctl-icon)]'}
        />
      ) : null}
      {children}
    </button>
  )
}
