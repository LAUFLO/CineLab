import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type { ComponentKind, ComponentStatus } from '@shared/components'
import { useSettingsStore } from '../stores/settings'
import { useComponentsStore } from '../stores/components'
import { useUIStore } from '../stores/ui'
import { Button } from '../components/ui'

const KIND_ORDER: ComponentKind[] = [
  'depth-runtime',
  'depth-model',
  'vision-models',
  'stem-model',
  'whisper-runtime',
  'whisper-model'
]

const COMPONENT_META = {
  'depth-runtime': {
    nameKey: 'components.meta.depthRuntime.name',
    descriptionKey: 'components.meta.depthRuntime.description',
    uninstallHintKey: 'components.meta.depthRuntime.uninstallHint'
  },
  'depth-model': {
    nameKey: 'components.meta.depthModel.name',
    descriptionKey: 'components.meta.depthModel.description',
    uninstallHintKey: 'components.meta.depthModel.uninstallHint'
  },
  'whisper-runtime': {
    nameKey: 'components.meta.whisperRuntime.name',
    descriptionKey: 'components.meta.whisperRuntime.description',
    uninstallHintKey: 'components.meta.whisperRuntime.uninstallHint'
  },
  'whisper-model': {
    nameKey: 'components.meta.whisperModel.name',
    descriptionKey: 'components.meta.whisperModel.description',
    uninstallHintKey: 'components.meta.whisperModel.uninstallHint'
  },
  'vision-models': {
    nameKey: 'components.meta.visionModels.name',
    descriptionKey: 'components.meta.visionModels.description',
    uninstallHintKey: 'components.meta.visionModels.uninstallHint'
  },
  'stem-model': {
    nameKey: 'components.meta.stemModel.name',
    descriptionKey: 'components.meta.stemModel.description',
    uninstallHintKey: 'components.meta.stemModel.uninstallHint'
  }
} as const satisfies Record<
  ComponentKind,
  { nameKey: string; descriptionKey: string; uninstallHintKey: string }
>

function formatBytes(value?: number): string {
  if (!value || value <= 0) return '—'
  if (value >= 1024 * 1024 * 1024) {
    return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`
  }
  if (value >= 1024 * 1024) {
    return `${Math.round(value / 1024 / 1024)} MB`
  }
  return `${Math.round(value / 1024)} KB`
}

function stateLabel(item: ComponentStatus, t: TFunction<'panels'>): string {
  switch (item.state) {
    case 'installed':
      return t('components.installed') + `${item.version ? ` · v${item.version}` : ''}${
        item.installedSize ? ` · ${formatBytes(item.installedSize)}` : ''
      }`
    case 'downloading':
      return t('components.downloading', { percent: item.percent ?? 0 }) + `${
        item.totalBytes ? ` · ${formatBytes(item.totalBytes)}` : ''
      }`
    case 'installing':
      return t('components.installing')
    case 'verifying':
      return t('components.verifying')
    case 'paused':
      return t('components.paused')
    case 'error':
      return t('components.failed')
    default:
      return t('components.notInstalled')
  }
}

export function ComponentsSection() {
  const { t } = useTranslation('panels')
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const focusStem = useSettingsStore(
    (state) => state.panelSection === 'components'
  )
  const [items, setItems] = useState<ComponentStatus[]>([])
  const [pending, setPending] = useState<ComponentKind | null>(null)
  const updates = useComponentsStore((state) => state.updates)
  const checking = useComponentsStore((state) => state.checking)
  const check = useComponentsStore((state) => state.check)

  const refresh = async (): Promise<void> => {
    try {
      const status = await window.api.components.status()
      setItems(
        KIND_ORDER.map(
          (kind) =>
            status.find((item) => item.kind === kind) ?? {
              kind,
              label: t(COMPONENT_META[kind].nameKey),
              state: 'not-installed'
            }
        )
      )
    } catch {
      setItems(
        KIND_ORDER.map((kind) => ({
          kind,
          label: t(COMPONENT_META[kind].nameKey),
          state: 'not-installed'
        }))
      )
    }
  }

  useEffect(() => {
    void refresh()
    void check()

    const unsubscribe = window.api.components.onEvent((event) => {
      setItems((current) =>
        current.map((item) =>
          item.kind === event.kind
            ? {
                ...item,
                state: event.state,
                percent: event.percent,
                error: event.error
              }
            : item
        )
      )

      if (event.state === 'installed') {
        void refresh()
        void check(true)
      } else if (event.state === 'error' || event.state === 'paused') {
        void refresh()
      }
    })

    return unsubscribe
  }, [check])

  const install = async (kind: ComponentKind): Promise<void> => {
    setPending(kind)
    try {
      await window.api.components.install(kind)
    } finally {
      setPending(null)
    }
  }

  const pause = async (kind: ComponentKind): Promise<void> => {
    await window.api.components.pause(kind)
  }

  const uninstall = (item: ComponentStatus): void => {
    requestConfirm({
      title: t('components.uninstallTitle', {
        name: t(COMPONENT_META[item.kind].nameKey)
      }),
      message: t(COMPONENT_META[item.kind].uninstallHintKey),
      confirmLabel: t('components.uninstall'),
      danger: true,
      onConfirm: async () => {
        try {
          await window.api.components.remove(item.kind)
          await refresh()
        } catch (error) {
          useUIStore
            .getState()
            .showToast(
              error instanceof Error ? error.message : String(error),
              'error'
            )
        }
      }
    })
  }

  const update = (
    item: ComponentStatus,
    info: NonNullable<(typeof updates)[ComponentKind]>
  ): void => {
    const current = item.version ? `v${item.version}` : t('components.currentVersion')
    const latest = `v${info.latestVersion ?? '?'}`
    requestConfirm({
      title: t('components.updateTitle', {
        name: t(COMPONENT_META[item.kind].nameKey),
        latest
      }),
      message: t('components.updateMessage', {
        current,
        latest,
        size: info.latestSize ? ` · ${formatBytes(info.latestSize)}` : ''
      }),
      confirmLabel: t('components.update'),
      onConfirm: async () => {
        try {
          await install(item.kind)
          await refresh()
          await check(true)
        } catch (error) {
          useUIStore
            .getState()
            .showToast(
              error instanceof Error ? error.message : String(error),
              'error'
            )
        }
      }
    })
  }

  return (
    <div className="flex flex-col">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[13px] font-semibold text-fg">{t('components.section')}</div>
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="!h-6 !rounded-md !px-2 !text-[11px]"
          disabled={checking}
          onClick={() => void check(true)}
        >
          {checking ? t('components.checking') : t('components.checkUpdates')}
        </Button>
      </div>
      <p className="mb-3 mt-2 text-xs leading-[1.7] text-fg-subtle">
        {t('components.description')}
      </p>

      {focusStem ? (
        <div className="mb-2.5 rounded-card border border-border-strong bg-surface-hover px-3 py-2 text-xs leading-[1.6] text-fg">
          {t('components.stemHint')}
          {t('components.stemHint2')}
        </div>
      ) : null}

      {items.map((item) => {
        const meta = COMPONENT_META[item.kind]
        const updateInfo = updates[item.kind]
        const hasUpdate = updateInfo?.updateAvailable === true
        const highlighted =
          focusStem &&
          (item.kind === 'depth-runtime' || item.kind === 'stem-model')
        return (
          <div
            key={item.kind}
            className={`mt-2.5 flex items-center justify-between gap-4 rounded-card border px-4 py-3.5 ${
              highlighted
                ? 'border-border-strong bg-surface-hover'
                : 'border-border'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-fg">
                {t(meta.nameKey)}
                {hasUpdate ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                ) : null}
              </div>
              <p className="mb-0 mt-1.5 text-xs leading-[1.5] text-fg-subtle">
                {t(meta.descriptionKey)}
              </p>
              <div className="mt-1 text-xs text-fg-subtle">
                {stateLabel(item, t)}
                {hasUpdate
                  ? ` · ${t('components.hasUpdate', { version: updateInfo.latestVersion })}`
                  : ''}
              </div>
              {item.state === 'downloading' ? (
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full bg-pick-bar transition-[width] duration-200"
                    style={{ width: `${item.percent ?? 0}%` }}
                  />
                </div>
              ) : null}
              {item.error ? (
                <div className="mt-1.5 text-xs text-danger">{item.error}</div>
              ) : null}
            </div>

            <div className="flex gap-2">
              {item.state === 'not-installed' || item.state === 'error' ? (
                <Button
                  type="button"
                  variant="primary"
                  disabled={pending === item.kind}
                  onClick={() => void install(item.kind)}
                >
                  {item.state === 'error' ? t('components.retry') : t('components.download')}
                </Button>
              ) : null}

              {item.state === 'paused' ? (
                <Button
                  type="button"
                  variant="primary"
                  disabled={pending === item.kind}
                  onClick={() => void install(item.kind)}
                >
                  {t('components.continue')}
                </Button>
              ) : null}

              {item.state === 'downloading' ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void pause(item.kind)}
                >
                  {t('components.pause')}
                </Button>
              ) : null}

              {item.state === 'installed' ? (
                <>
                  {hasUpdate && updateInfo ? (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={pending === item.kind}
                      onClick={() => update(item, updateInfo)}
                    >
                      {t('components.update')}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => uninstall(item)}
                  >
                    {t('components.uninstall')}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}
