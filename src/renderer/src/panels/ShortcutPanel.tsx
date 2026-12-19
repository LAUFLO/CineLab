import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import {
  SHORTCUT_ACTIONS,
  SHORTCUT_SCOPE_KEYS,
  effectiveShortcutBinding,
  formatShortcut,
  type ShortcutScope
} from '@shared/shortcuts'
import { Icon } from '../components/Icon'
import { usePreferencesStore } from '../stores/preferences'
import { useUIStore } from '../stores/ui'
import { IconButton, WindowDragStrip, useLayerStackZ } from '../components/ui'
import { shortcutPlatform } from '../shortcuts/useShortcut'

const SCOPES: ShortcutScope[] = ['global', 'canvas', 'timeline', 'stage']

export function ShortcutPanel() {
  const { t } = useTranslation('panels')
  const open = useUIStore((state) => state.shortcutsOpen)
  const layerZ = useLayerStackZ(open)
  const close = useUIStore((state) => state.closeShortcuts)
  const bindings = usePreferencesStore(
    (state) => state.preferences.shortcuts.bindings
  )
  const isMac = shortcutPlatform() === 'mac'
  const groups: { title: string; items: [string, string][] }[] = [
    ...SCOPES.map((scope) => ({
      title: t(SHORTCUT_SCOPE_KEYS[scope]),
      items: SHORTCUT_ACTIONS.filter((action) => action.scope === scope).map(
        (action): [string, string] => [
          formatShortcut(
            effectiveShortcutBinding(action.id, bindings),
            isMac ? 'mac' : 'win'
          ),
          t(action.labelKey)
        ]
      )
    })),
    {
      title: t('shortcut.mouse'),
      items: [
        [t('shortcut.doubleClickCanvas'), t('shortcut.addNode')],
        [t('shortcut.rightClickCanvas'), t('shortcut.canvasMenu')],
        [t('shortcut.wheel'), t('shortcut.panCanvas')],
        [
          isMac ? t('shortcut.modWheelMac') : t('shortcut.modWheelWin'),
          t('shortcut.zoomCanvas')
        ]
      ] as [string, string][]
    },
    {
      title: t('shortcut.fixed'),
      items: [['Esc', t('shortcut.closeOverlay')]] as [string, string][]
    }
  ].filter((group) => group.items.length > 0)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, close])

  if (!open) return null

  return (
    <div
      data-shortcut-block
      className="fixed inset-0 flex items-center justify-center bg-overlay backdrop-blur-[2px] [-webkit-app-region:no-drag]"
      style={{ zIndex: layerZ }}
      onPointerDown={close}
    >
      <WindowDragStrip />
      <div
        className="flex max-h-[calc(100vh-96px)] w-[520px] max-w-[calc(100vw-48px)] flex-col overflow-hidden rounded-panel border border-border bg-surface-raised shadow-float"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="flex h-[54px] shrink-0 items-center justify-between border-b border-divider pl-5 pr-3.5 text-[15px] font-semibold">
          <span>{t('shortcut.title')}</span>
          <IconButton
            label={t('shortcut.close')}
            size="sm"
            className="!h-[30px] !w-[30px]"
            onClick={close}
          >
            <Icon name="close" size={14} />
          </IconButton>
        </header>

        <div className="grid gap-[18px] overflow-y-auto px-5 pb-5 pt-4">
          {groups.map((group) => (
            <section key={group.title}>
              <h4 className="mb-2 text-xs font-semibold text-fg-subtle">
                {group.title}
              </h4>
              {group.items.map(([keys, label]) => (
                <div
                  key={keys}
                  className="flex h-[30px] items-center justify-between gap-4 text-[13px] text-fg-muted"
                >
                  <span>{label}</span>
                  <kbd className="min-w-7 whitespace-nowrap rounded-md border border-border bg-surface-hover px-[7px] py-0.5 text-center font-sans text-[11px] text-fg-muted">
                    {keys}
                  </kbd>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
