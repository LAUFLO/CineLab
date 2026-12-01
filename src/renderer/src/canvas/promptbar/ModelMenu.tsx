import {
  mediaInputText,
  missingInputsFor,
  modelModeCompatibility,
  type MediaInput,
  type ModeContext
} from '@shared/provider-schema'
import type { RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { MenuItem, Popover } from '../../components/ui'
import i18n from '../../i18n'
import type { ModelOption } from '../promptbar-model'

const te = i18n.getFixedT(null, 'errors') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

interface ModelMenuProps {
  open: boolean
  models: ModelOption[]
  activeKey?: string
  requiredInputs: MediaInput[]
  modeContext: ModeContext
  onClose: () => void
  anchorRef: RefObject<HTMLElement | null>
  onSelect: (
    item: ModelOption,
    missing: MediaInput[],
    unavailable: boolean,
    reason?: string
  ) => void
}

const inputLabel = (inputs: MediaInput[]): string =>
  inputs.map((input) => mediaInputText(input)).join('·')

const MENU = '!max-h-[280px]'
const ITEM = '!h-8 !rounded-md !px-2 !py-0 text-xs'
const ITEM_IDLE = '!text-fg-muted hover:!text-fg'
const ITEM_ACTIVE = '!text-fg'
const ITEM_DISABLED =
  'cursor-not-allowed !text-fg-muted opacity-55 hover:!bg-transparent hover:!text-fg-muted'

export function ModelMenu({
  open,
  models,
  activeKey,
  requiredInputs,
  modeContext,
  onSelect,
  onClose,
  anchorRef
}: ModelMenuProps) {
  const { t } = useTranslation('canvas-menu')

  return (
    <Popover
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      width={240}
      className={MENU}
    >
      {models.map((item) => {
        const missing = missingInputsFor(item.model, requiredInputs)
        const compatibility = modelModeCompatibility(item.model, modeContext)
        const unavailable = missing.length > 0 || !compatibility.ok
        const reason =
          missing.length > 0
            ? t('modelMenu.missingInputs', { inputs: inputLabel(missing) })
            : compatibility.reason
              ? te(compatibility.reason)
              : undefined
        const active = item.key === activeKey

        return (
          <MenuItem
            key={item.key}
            active={active}
            className={`${ITEM} ${
              unavailable ? ITEM_DISABLED : active ? ITEM_ACTIVE : ITEM_IDLE
            }`}
            title={reason}
            onSelect={() => onSelect(item, missing, unavailable, reason)}
            trailing={
              <span className="flex flex-col items-end gap-px">
                {unavailable ? (
                  <span className="whitespace-nowrap text-[10px] text-danger">
                    {reason ?? t('modelMenu.unsupportedInput')}
                  </span>
                ) : null}
                <span className="text-[11px] text-fg-subtle">
                  {item.providerName}
                </span>
              </span>
            }
          >
            <span className="text-xs">{item.model.name}</span>
          </MenuItem>
        )
      })}
    </Popover>
  )
}
