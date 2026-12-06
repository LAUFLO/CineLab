import { useTranslation } from 'react-i18next'
import { optionLabelText, type ParamDef } from '@shared/provider-schema'
import { Button, Input } from '../../components/ui'

export function VoiceList({
  param,
  value,
  options,
  isCustom,
  allowsCustom,
  onSelectPreset,
  onEnableCustom,
  onChangeValue
}: {
  param: ParamDef
  value: unknown
  options: NonNullable<ParamDef['options']>
  isCustom: boolean
  allowsCustom: boolean
  onSelectPreset: (param: ParamDef, value: string) => void
  onEnableCustom: (param: ParamDef) => void
  onChangeValue: (key: string, value: unknown) => void
}) {
  const { t } = useTranslation('canvas-menu')
  const textOnly = param.type === 'text' || options.length === 0
  const custom = isCustom || textOnly

  return (
    <div className="flex flex-col gap-1.5">
      {options.length > 0 ? (
        <div className="flex flex-col gap-1">
          {options.map((option) => {
            const selected =
              !isCustom && String(option.value) === String(value ?? '')
            return (
              <Button
                key={option.value}
                type="button"
                variant="ghost"
                size="none"
                className={`flex w-full items-center justify-between gap-3 !rounded-md border px-2.5 py-1.5 text-left !font-normal ${
                  selected
                    ? 'border-border-selected bg-surface-raised text-fg'
                    : 'border-border bg-surface-hover text-fg-muted hover:!bg-surface-hover hover:!text-fg'
                }`}
                onClick={() => onSelectPreset(param, String(option.value))}
              >
                <span className="text-xs">{optionLabelText(option)}</span>
                <span className="max-w-[180px] truncate font-mono text-[10px] text-fg-subtle">
                  {option.value}
                </span>
              </Button>
            )
          })}
        </div>
      ) : null}

      {allowsCustom && !textOnly && !custom ? (
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="w-full !rounded-md border border-dashed border-border px-2.5 py-1.5 text-left text-[11px] !font-normal text-fg-subtle hover:!text-fg"
          onClick={() => onEnableCustom(param)}
        >
          {t('voiceList.custom')}
        </Button>
      ) : null}

      {custom ? (
        <Input
          className="!h-[30px] !rounded-md !border-border-strong !bg-surface !px-2 !text-[11px] font-mono focus:!border-border-selected"
          value={String(value ?? '')}
          placeholder={t('voiceList.customPlaceholder')}
          onChange={(event) => onChangeValue(param.key, event.target.value)}
        />
      ) : null}
    </div>
  )
}
