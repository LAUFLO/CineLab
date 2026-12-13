import type { ReactNode } from 'react'
import { cn } from '../components/ui'

export function SectionShell({
  title,
  danger = false,
  className,
  children
}: {
  title: string
  danger?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className}>
      <div
        className={cn(
          'mb-3 text-[13px] font-semibold',
          danger ? 'text-danger' : 'text-fg'
        )}
      >
        {title}
      </div>
      <div
        className={cn(
          'mb-[22px] flex flex-col overflow-hidden rounded-card border bg-surface-raised',
          danger ? 'border-danger/40' : 'border-border'
        )}
      >
        {children}
      </div>
    </div>
  )
}
