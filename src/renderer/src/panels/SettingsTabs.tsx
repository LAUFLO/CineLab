import type { KeyboardEvent } from 'react'
import { Button } from '../components/ui'

export interface SettingsTabItem<T extends string> {
  id: T
  label: string
}

export function SettingsTabs<T extends string>({
  tabs,
  value,
  onChange
}: {
  tabs: SettingsTabItem<T>[]
  value: T
  onChange: (id: T) => void
}) {
  const handleChange = (id: T): void => {
    onChange(id)
    document
      .querySelector('[data-settings-scroll]')
      ?.scrollTo({ top: 0, behavior: 'auto' })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const currentIndex = tabs.findIndex((tab) => tab.id === value)
    if (currentIndex < 0) return
    let nextIndex = currentIndex
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % tabs.length
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1
    } else {
      return
    }
    event.preventDefault()
    const next = tabs[nextIndex]
    const buttons =
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    buttons[nextIndex]?.focus()
    handleChange(next.id)
  }

  return (
    <div className="sticky top-0 z-20 -mt-5 mb-4 bg-surface-raised pb-2 pt-5">
      <div
        role="tablist"
        aria-orientation="horizontal"
        onKeyDown={handleKeyDown}
        className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-card bg-[var(--surface-inset)] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab) => {
          const selected = tab.id === value
          return (
            <Button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              variant={selected ? 'secondary' : 'ghost'}
              size="sm"
              className={`shrink-0 rounded-md px-3 text-[13px] ${
                selected
                  ? '!font-medium !text-fg'
                  : '!font-normal !text-fg-muted hover:!text-fg'
              }`}
              onClick={() => handleChange(tab.id)}
            >
              {tab.label}
            </Button>
          )
        })}
      </div>
    </div>
  )
}
