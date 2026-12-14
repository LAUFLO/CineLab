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

  return (
    <div className="sticky top-0 z-20 -mt-5 mb-4 flex gap-1.5 overflow-x-auto bg-surface-raised pb-2 pt-5">
      {tabs.map((tab) => (
        <Button
          key={tab.id}
          type="button"
          variant="ghost"
          size="none"
          className={`h-9 shrink-0 !justify-start rounded-card px-3 text-[13px] !font-normal ${
            tab.id === value
              ? 'bg-accent !text-accent-text hover:!bg-accent-hover hover:!text-accent-text'
              : 'text-fg-muted hover:text-fg'
          }`}
          onClick={() => handleChange(tab.id)}
        >
          {tab.label}
        </Button>
      ))}
    </div>
  )
}
