import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import {
  optionLabelText,
  paramLabelText,
  type ParamDef
} from '@shared/provider-schema'
import { Button, Input, Popover, Switch } from '../../components/ui'
import { paramLabel, ratioOf } from '../promptbar-model'
import { VoiceList } from './VoiceList'

interface ParamPanelProps {
  groups: Array<{ name: string; params: ParamDef[] }>
  values: Record<string, unknown>
  watermark: boolean
  showWatermark?: boolean
  isCustom: (param: ParamDef) => boolean
  allowsCustom: (param: ParamDef) => boolean
  onSelectPreset: (param: ParamDef, value: string) => void
  onEnableCustom: (param: ParamDef) => void
  onChangeValue: (key: string, value: unknown) => void
  onWatermarkChange: (next: boolean) => void
  onClose: () => void
  anchorRef: RefObject<HTMLElement | null>
}

const PANEL = '!p-4 !max-h-[62vh] animate-[menu-in_120ms_ease-out]'
const SECTION = '[&+&]:mt-[18px]'
const SECTION_TITLE = 'mb-2 text-xs text-fg-muted'
const GRID = 'grid gap-2'
const OPTION =
  'min-h-[38px] !rounded-card !px-2 !py-1.5 !font-normal text-xs bg-surface-hover'
const OPTION_IDLE = '!text-fg-muted hover:!text-fg'
const OPTION_ACTIVE =
  '!border-border-selected !bg-surface-raised !text-fg hover:!border-border-selected hover:!text-fg'
const OPTION_RATIO = 'flex-col !min-h-[62px] gap-[5px]'
const OPTION_CUSTOM = 'border-dashed'
const OPTION_CUSTOM_IDLE = '!text-fg-subtle hover:!text-fg'
const OPTION_CUSTOM_ACTIVE = '!border-solid !text-fg hover:!text-fg'
const CUSTOM_INPUT =
  '!col-span-full !h-[34px] !rounded-md !border-border-strong !bg-surface !px-[9px] !text-xs focus:!border-border-selected'
const RATIO_BOX = 'w-5 max-h-5 rounded-[3px] border-[1.5px] border-current'
const RANGE = 'flex items-center gap-3'
const RANGE_INPUT = '!h-auto flex-1 !border-0 !bg-transparent !p-0 accent-[var(--accent)]'
const RANGE_VALUE = 'min-w-[38px] text-right text-xs text-fg tabular-nums'
const INPUT_ROW = 'flex items-center gap-2.5 text-xs text-fg-muted'
const ROW_INPUT =
  'nodrag nopan !h-[30px] flex-1 !rounded-md !border-border-strong !bg-surface-hover !px-2 !text-xs focus:!border-border-selected'
const SWITCH_ROW =
  'mt-[18px] flex items-center justify-between border-t border-divider pt-3.5 text-xs text-fg-muted'

export function ParamPanel({
  groups,
  values,
  watermark,
  showWatermark = true,
  isCustom,
  allowsCustom,
  onSelectPreset,
  onEnableCustom,
  onChangeValue,
  onWatermarkChange,
  onClose,
  anchorRef
}: ParamPanelProps) {
  const { t } = useTranslation('canvas-menu')

  return (
    <Popover
      open
      onClose={onClose}
      anchorRef={anchorRef}
      width={420}
      gap={14}
      follow
      className={PANEL}
    >
      {groups.map((group) => (
        <div className={SECTION} key={group.name}>
          <div className={SECTION_TITLE}>{group.name}</div>

          {group.params.map((param) => {
            const control = (() => {
            if (param.role === 'voice') {
              return (
                <div key={param.key} className="mb-2">
                  <div className="mb-1.5 text-[11px] text-fg-muted">
                    {paramLabelText(param)}
                  </div>
                  <VoiceList
                    param={param}
                    value={values[param.key]}
                    options={param.options ?? []}
                    isCustom={isCustom(param)}
                    allowsCustom={allowsCustom(param)}
                    onSelectPreset={onSelectPreset}
                    onEnableCustom={onEnableCustom}
                    onChangeValue={onChangeValue}
                  />
                </div>
              )
            }

            if (param.type === 'select' && param.options) {
              const ratioGrid = param.options.every((option) =>
                ratioOf(option.label)
              )
              const custom = isCustom(param)
              const allowCustom = allowsCustom(param)

              return (
                <div
                  key={param.key}
                  className={`${GRID} ${ratioGrid || (!allowCustom && param.options.length === 4)
                    ? 'grid-cols-4'
                    : 'grid-cols-3'}`}
                >
                  {param.options.map((option) => {
                    const ratio = ratioOf(option.label)
                    const selected =
                      String(option.value) === String(values[param.key]) &&
                      !custom

                    return (
                      <Button
                        key={option.value}
                        type="button"
                        variant="secondary"
                        size="none"
                        className={`${OPTION} ${
                          ratio ? OPTION_RATIO : ''
                        } ${selected ? OPTION_ACTIVE : OPTION_IDLE}`}
                        onClick={() => onSelectPreset(param, option.value)}
                      >
                        {ratio ? (
                          <span
                            className={RATIO_BOX}
                            style={{ aspectRatio: ratio }}
                          />
                        ) : null}
                        {optionLabelText(option)}
                      </Button>
                    )
                  })}

                  {allowCustom ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="none"
                      className={`${OPTION} ${OPTION_CUSTOM} ${
                        custom ? OPTION_CUSTOM_ACTIVE : OPTION_CUSTOM_IDLE
                      }`}
                      onClick={() => onEnableCustom(param)}
                    >
                      {t('paramPanel.custom')}
                    </Button>
                  ) : null}

                  {custom ? (
                    <Input
                      className={CUSTOM_INPUT}
                      value={String(values[param.key] ?? '')}
                      placeholder={
                        param.key === 'ratio' ||
                        param.key === 'aspect_ratio'
                          ? t('paramPanel.customRatioPlaceholder')
                          : param.key === 'size'
                            ? t('paramPanel.customSizePlaceholder')
                            : t('paramPanel.customValuePlaceholder')
                      }
                      onChange={(event) =>
                        onChangeValue(param.key, event.target.value)
                      }
                    />
                  ) : null}
                </div>
              )
            }

            if (param.type === 'boolean') {
              return (
                <div key={param.key} className={`${GRID} grid-cols-2`}>
                  {[true, false].map((value) => (
                    <Button
                      key={String(value)}
                      type="button"
                      variant="secondary"
                      size="none"
                      className={`${OPTION} ${
                        Boolean(values[param.key]) === value
                          ? OPTION_ACTIVE
                          : OPTION_IDLE
                      }`}
                      onClick={() => onChangeValue(param.key, value)}
                    >
                      {value ? t('paramPanel.on') : t('paramPanel.off')}
                    </Button>
                  ))}
                </div>
              )
            }

            if (
              (param.key === 'duration' || param.key === 'seconds') &&
              param.type === 'number'
            ) {
              const value = Number(values[param.key] ?? param.defaultValue ?? 5)

              return (
                <div key={param.key} className={RANGE}>
                  <Input
                    type="range"
                    min={param.min ?? 1}
                    max={param.max ?? 30}
                    step={1}
                    value={value}
                    className={RANGE_INPUT}
                    onChange={(event) =>
                      onChangeValue(param.key, Number(event.target.value))
                    }
                  />
                  <span className={RANGE_VALUE}>
                    {paramLabel(param, value)}
                  </span>
                </div>
              )
            }

            return (
              <div key={param.key} className={INPUT_ROW}>
                <Input
                  className={ROW_INPUT}
                  type={param.type === 'number' ? 'number' : 'text'}
                  value={String(values[param.key] ?? '')}
                  onChange={(event) => {
                    const raw = event.target.value
                    const next = param.type === 'number' ? Number(raw) : raw
                    if (
                      param.type === 'number' &&
                      !Number.isFinite(next as number)
                    ) {
                      return
                    }
                    onChangeValue(param.key, next)
                  }}
                />
              </div>
            )
            })()
            const paramTitle = paramLabelText(param)
            if (
              param.role === 'voice' ||
              (group.params.length <= 1 && group.name.trim() === paramTitle.trim())
            ) {
              return control
            }
            return (
              <div key={param.key} className="[&+&]:mt-3">
                <div className="mb-1.5 text-[11px] text-fg-muted">
                  {paramLabelText(param)}
                </div>
                {control}
              </div>
            )
          })}
        </div>
      ))}

      {showWatermark ? (
        <div className={SWITCH_ROW}>
          <span>{t('paramPanel.watermark')}</span>
          <Switch
            label={t('paramPanel.watermark')}
            size="sm"
            checked={watermark}
            onChange={onWatermarkChange}
          />
        </div>
      ) : null}
    </Popover>
  )
}
