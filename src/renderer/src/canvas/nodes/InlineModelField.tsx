import { useTranslation } from 'react-i18next'
import { Button, Select } from '../../components/ui'
import { mobileWebText } from '../../lib/mobile-web'
import { useSettingsStore } from '../../stores/settings'
import type { ImageModelOption } from './inline-generation'

interface InlineModelFieldProps {
  models: ImageModelOption[]
  value: string
  onChange: (value: string) => void
  label: string
  disabled?: boolean
}

/**
 * 内联编辑器统一的模型选择。
 * 没有任何可用模型时显示配置引导，而不是一个空的灰色下拉框。
 */
export function InlineModelField({
  models,
  value,
  onChange,
  label,
  disabled
}: InlineModelFieldProps) {
  const { t } = useTranslation('canvas-overlays')
  const openSettings = useSettingsStore((state) => state.openPanel)
  const usable = models.some((item) => !item.disabled)

  if (!usable) {
    return (
      <div className="flex items-center justify-between gap-2 text-[11px] leading-[1.5] text-fg-subtle">
        <span>
          {models.length === 0
            ? t('inlineModel.noModels')
            : t('inlineModel.noUsable')}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="shrink-0 cm-desktop-only"
          onClick={() => openSettings('models')}
        >
          {t('inlineModel.configure')}
        </Button>
        <span className="shrink-0 text-[11px] text-fg-subtle cm-mobile-only">
          {mobileWebText('settingsDesktopOnly')}
        </span>
      </div>
    )
  }

  return (
    <Select
      size="sm"
      value={value}
      options={models.map((item) => ({
        value: item.key,
        label: `${item.providerName} · ${item.model.name}`,
        disabled: item.disabled,
        hint: item.reason
      }))}
      onChange={onChange}
      className="w-[220px] max-w-full"
      menuWidth="trigger"
      ariaLabel={label}
      disabled={disabled}
    />
  )
}
