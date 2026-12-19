import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { createPortal } from 'react-dom'
import { Icon } from '../../components/Icon'
import { TOOLBAR_MAX_PRIMARY, useToolbarStore } from '../../stores/toolbar'
import { useUIStore } from '../../stores/ui'
import { defaultPrimaryForKind, operationsForKind } from './node-operations'
import { Button } from '../../components/ui'
import { isMobileWeb } from '../../lib/mobile-web'
import i18n from '../../i18n'

const nt = i18n.getFixedT(null, 'node-operations') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

const KIND_LABEL: Record<
  string,
  'toolbar.kindImage' | 'toolbar.kindVideo' | 'toolbar.kindAudio' | 'toolbar.kindText'
> = {
  image: 'toolbar.kindImage',
  video: 'toolbar.kindVideo',
  audio: 'toolbar.kindAudio',
  text: 'toolbar.kindText'
}

export function ToolbarSettings() {
  const { t } = useTranslation('canvas-overlays')
  const mobile = isMobileWeb()
  const kind = useToolbarStore((state) => state.settingsKind)
  const closeSettings = useToolbarStore((state) => state.closeSettings)
  const pinned = useToolbarStore((state) => state.pinned)
  const togglePin = useToolbarStore((state) => state.togglePin)
  const resetPinned = useToolbarStore((state) => state.resetPinned)
  const showToast = useUIStore((state) => state.showToast)

  useEffect(() => {
    if (!kind) return

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') closeSettings()
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [kind, closeSettings])

  if (!kind) return null

  const ops = operationsForKind(kind)
  const defaultIds = defaultPrimaryForKind(kind)
  const pinnedIds = pinned?.[kind] ?? defaultIds
  const kindLabel = KIND_LABEL[kind] ? t(KIND_LABEL[kind]) : kind

  const handleToggle = (opId: string): void => {
    const isPinned = pinnedIds.includes(opId)
    if (!isPinned && pinnedIds.length >= TOOLBAR_MAX_PRIMARY) {
      showToast(t('toolbar.maxToast', { count: TOOLBAR_MAX_PRIMARY }), 'error')
      return
    }
    togglePin(kind, opId, defaultIds)
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[240] flex items-center justify-center bg-overlay px-6 py-12 backdrop-blur-[6px] max-[720px]:px-3 max-[720px]:py-6"
      style={mobile ? { zIndex: 900 } : undefined}
      onPointerDown={closeSettings}
    >
      <div
        className="flex max-h-[72vh] w-[440px] max-w-[calc(100vw-24px)] flex-col rounded-panel border border-border bg-surface-raised p-[18px] text-fg shadow-float max-[720px]:max-h-[calc(var(--app-height,100dvh)-32px)]"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[15px] font-semibold">{t('toolbar.title')}</div>
            <div className="mt-1 text-xs text-fg-subtle">
              {t('toolbar.subtitle', {
                kind: kindLabel,
                count: pinnedIds.length,
                max: TOOLBAR_MAX_PRIMARY
              })}
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="h-7 w-7 !rounded-md p-0"
            title={t('common.close')}
            onClick={closeSettings}
          >
            <Icon name="close" size={14} />
          </Button>
        </div>

        <div className="mt-3.5 mb-2.5 text-xs leading-relaxed text-fg-muted">
          {t('toolbar.hint')}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {ops.map((op) => {
            const isPinned = pinnedIds.includes(op.id)

            return (
              <div
                className="flex h-11 items-center gap-2.5 rounded-card px-1.5 hover:bg-surface-hover"
                key={op.id}
              >
                <Icon name={op.icon} size={15} className="text-fg-muted" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[13px] text-fg">
                    {op.labelKey ? nt(op.labelKey) : op.label}
                  </span>
                  <span className="text-[11px] text-fg-subtle">
                    {op.implemented
                      ? t('toolbar.connected')
                      : t('toolbar.pending')}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className={`relative h-3 w-[22px] shrink-0 !rounded-pill p-0 ${
                    isPinned
                      ? '!bg-switch-on hover:!bg-switch-on'
                      : '!bg-border-strong hover:!bg-border-strong'
                  }`}
                  aria-pressed={isPinned}
                  onClick={() => handleToggle(op.id)}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-2 w-2 rounded-pill bg-surface transition-transform ${
                      isPinned ? 'translate-x-2.5' : ''
                    }`}
                  />
                </Button>
              </div>
            )
          })}
        </div>

        <div className="mt-3.5 flex justify-end gap-2 pt-3.5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => resetPinned(kind)}
          >
            {t('toolbar.reset')}
          </Button>
          <Button type="button" variant="primary" onClick={closeSettings}>
            {t('toolbar.done')}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  )
}
