import type { MouseEvent, ReactNode } from 'react'
import { cn } from './cn'

export interface FieldProps {
  label: ReactNode
  htmlFor?: string
  hint?: ReactNode
  error?: ReactNode
  children: ReactNode
  className?: string
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className
}: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-fg-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="text-xs text-fg-subtle">{hint}</p>
      ) : null}
    </div>
  )
}

export interface SettingRowProps {
  title: ReactNode
  hint?: ReactNode
  children: ReactNode
  className?: string
}

export function SettingRow({
  title,
  hint,
  children,
  className
}: SettingRowProps) {
  const handleRowClick = (event: MouseEvent<HTMLDivElement>): void => {
    if (
      (event.target as HTMLElement).closest(
        'button, input, select, textarea, a'
      )
    ) {
      return
    }
    event.currentTarget
      .querySelector<HTMLElement>('[role="switch"]')
      ?.click()
  }

  return (
    <div
      onClick={handleRowClick}
      className={cn(
        'flex min-h-[52px] items-center justify-between gap-5 rounded-md border border-transparent bg-surface-raised px-3 py-2.5 transition-[background-color,border-color] duration-150 hover:border-border hover:bg-surface-hover',
        className
      )}
    >
      <div className="min-w-0">
        <div className="text-[12.5px] text-fg">{title}</div>
        {hint ? (
          <div className="mt-[3px] text-[11px] leading-[1.5] text-fg-subtle">
            {hint}
          </div>
        ) : null}
      </div>
      <div className="shrink-0 flex items-center gap-2 [&_button[aria-haspopup=listbox]]:w-[210px] [&_button[aria-haspopup=listbox]]:text-xs">
        {children}
      </div>
    </div>
  )
}
