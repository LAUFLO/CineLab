import type { ReactNode } from 'react'
import { cn } from '../components/ui'

export function SectionHeading({
  title,
  danger = false
}: {
  title: string
  danger?: boolean
}) {
  return (
    <div
      className={cn(
        'mb-3 text-[13px] font-semibold',
        danger ? 'text-danger' : 'text-fg'
      )}
    >
      {title}
    </div>
  )
}

export function SettingGroup({
  title,
  danger = false,
  className,
  children
}: {
  title?: string
  danger?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <div className={className}>
      {title ? (
        <div
          className={cn(
            'mb-1.5 px-0.5 text-[11px] font-semibold',
            danger ? 'text-danger' : 'text-fg-muted'
          )}
        >
          {title}
        </div>
      ) : null}
      <div
        className={cn(
          'flex flex-col gap-1 rounded-card border bg-[var(--surface-inset)] p-1.5',
          danger ? 'border-danger/35' : 'border-border'
        )}
      >
        {children}
      </div>
    </div>
  )
}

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
    <section className={cn('mb-[22px]', className)}>
      <SectionHeading title={title} danger={danger} />
      <SettingGroup danger={danger}>{children}</SettingGroup>
    </section>
  )
}
