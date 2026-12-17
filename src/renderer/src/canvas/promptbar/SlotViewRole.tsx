import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Model3dViewRole } from '@shared/generation'
import type { ModelDef } from '@shared/provider-schema'
import { Icon } from '../../components/Icon'
import { Button, MenuItem, Popover } from '../../components/ui'
import {
  MODEL3D_VIEW_LABEL_KEY,
  MODEL3D_VIEW_ROLES,
  allowedModel3dViewRoles
} from '../nodes/model3d-roles'

interface SlotViewRoleProps {
  role: Model3dViewRole
  model: ModelDef
  onSelect: (role: Model3dViewRole) => void
}

const TRIGGER =
  'absolute left-0.5 top-0.5 z-[2] inline-flex h-3 max-w-[calc(100%-16px)] items-center rounded-[2px] bg-[color-mix(in_srgb,var(--surface)_82%,transparent)] px-[3px] py-0 text-[8px] font-normal leading-3 text-fg transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60'
const ITEM = '!h-8 !rounded-md !px-2 !py-0 text-xs'
const ITEM_IDLE = '!text-fg-muted hover:!text-fg'
const ITEM_ACTIVE = '!text-fg'
const ITEM_DISABLED =
  'cursor-not-allowed !text-fg-muted opacity-55 hover:!bg-transparent hover:!text-fg-muted'

export function SlotViewRole({ role, model, onSelect }: SlotViewRoleProps) {
  const { t: translate } = useTranslation('canvas-model3d')
  const t = translate as unknown as (
    key: string,
    options?: Record<string, unknown>
  ) => string
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement>(null)
  const allowed = allowedModel3dViewRoles(model)
  const roleLabel = (value: Model3dViewRole): string =>
    t(MODEL3D_VIEW_LABEL_KEY[value])
  const title = t('model3d.viewRoleTitle', { view: roleLabel(role) })

  return (
    <>
      <Button
        ref={anchorRef}
        type="button"
        variant="ghost"
        size="none"
        unstyled
        className={TRIGGER}
        data-testid="promptbar-slot-view-role"
        title={title}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setOpen((value) => !value)
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <span className="truncate">{roleLabel(role)}</span>
      </Button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        width={148}
        gap={12}
        ariaLabel={title}
      >
        {MODEL3D_VIEW_ROLES.map((item) => {
          const disabled = !allowed.includes(item)
          const active = item === role
          return (
            <MenuItem
              key={item}
              active={active}
              disabled={disabled}
              className={`${ITEM} ${
                disabled
                  ? ITEM_DISABLED
                  : active
                    ? ITEM_ACTIVE
                    : ITEM_IDLE
              }`}
              title={
                disabled
                  ? t('model3d.unsupportedView', { view: roleLabel(item) })
                  : undefined
              }
              trailing={active ? <Icon name="check" size={11} /> : undefined}
              onSelect={() => {
                setOpen(false)
                if (!disabled && item !== role) onSelect(item)
              }}
            >
              <span className="text-xs">{roleLabel(item)}</span>
            </MenuItem>
          )
        })}
      </Popover>
    </>
  )
}
