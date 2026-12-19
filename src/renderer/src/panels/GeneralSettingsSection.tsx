import { useEffect, useMemo, useState } from 'react'
import type { ModelDef } from '@shared/provider-schema'
import type { ThumbCacheInfo } from '@shared/library-schema'
import {
  AUTO_RETRY_COUNTS,
  AUTO_SAVE_DELAYS,
  CACHE_CLEAN_DAYS,
  GENERATION_CONCURRENCY,
  HISTORY_LIMITS,
  REQUEST_TIMEOUTS,
  type CapabilityGroup,
  type CloseAction,
  type Preferences
} from '@shared/preferences'
import { useTranslation } from 'react-i18next'
import { LANGUAGES, type LanguagePreference } from '@shared/i18n'
import { Input, Select, SettingRow, Switch, Button } from '../components/ui'
import { SectionHeading, SettingGroup, SectionShell } from './SectionShell'
import { useGenerationHistoryStore } from '../stores/generation-history'
import { usePreferencesStore } from '../stores/preferences'
import { useSettingsStore } from '../stores/settings'
import { useUIStore } from '../stores/ui'

const MODEL_GROUPS = [
  { key: 'image', labelKey: 'settings.modelGroupImage' },
  { key: 'video', labelKey: 'settings.modelGroupVideo' },
  { key: 'text', labelKey: 'settings.modelGroupText' },
  { key: 'audio', labelKey: 'settings.modelGroupAudio' },
  { key: 'model3d', labelKey: 'settings.modelGroupModel3d' }
] as const satisfies Array<{ key: CapabilityGroup; labelKey: string }>

function groupForCapability(
  capability: ModelDef['capability']
): CapabilityGroup | null {
  if (capability === 'image.t2i' || capability === 'image.i2i') return 'image'
  if (capability === 'video.t2v') return 'video'
  if (capability === 'text.chat') return 'text'
  if (capability === 'model3d.generate') return 'model3d'
  if (
    capability === 'audio.tts' ||
    capability === 'audio.music' ||
    capability === 'audio.scene'
  )
    return 'audio'
  return null
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export type GeneralSettingsPart =
  | 'all'
  | 'general'
  | 'generation'
  | 'storage'
  | 'about'

export function GeneralSettingsSection({
  part = 'all'
}: {
  part?: GeneralSettingsPart
}) {
  const show = (target: Exclude<GeneralSettingsPart, 'all'>): boolean =>
    part === 'all' || part === target
  const { t } = useTranslation('settings')
  const { t: pt } = useTranslation('panels')
  const preferences = usePreferencesStore((state) => state.preferences)
  const updateStartup = usePreferencesStore((state) => state.updateStartup)
  const updateProject = usePreferencesStore((state) => state.updateProject)
  const updateCanvas = usePreferencesStore((state) => state.updateCanvas)
  const updateGeneration = usePreferencesStore(
    (state) => state.updateGeneration
  )
  const updateUpdates = usePreferencesStore((state) => state.updateUpdates)
  const updateStorage = usePreferencesStore((state) => state.updateStorage)
  const updateUi = usePreferencesStore((state) => state.updateUi)
  const updateNetwork = usePreferencesStore((state) => state.updateNetwork)
  const setDefaultModel = usePreferencesStore((state) => state.setDefaultModel)
  const refreshPreferences = usePreferencesStore((state) => state.refresh)
  const reset = usePreferencesStore((state) => state.reset)
  const providers = useSettingsStore((state) => state.providers)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)
  const historyCount = useGenerationHistoryStore(
    (state) => state.entries.length
  )

  const [thumbInfo, setThumbInfo] = useState<ThumbCacheInfo | null>(null)
  const [cacheBusy, setCacheBusy] = useState(false)
  const [ioBusy, setIoBusy] = useState(false)
  const [proxyDraft, setProxyDraft] = useState(preferences.network.proxyUrl)

  useEffect(() => {
    void window.api.library.thumbCacheInfo().then(setThumbInfo)
  }, [])

  useEffect(() => {
    setProxyDraft(preferences.network.proxyUrl)
  }, [preferences.network.proxyUrl])

  const modelOptions = useMemo(() => {
    const groups: Record<
      CapabilityGroup,
      Array<{ value: string; label: string }>
    > = {
      image: [],
      video: [],
      text: [],
      audio: [],
      model3d: []
    }

    for (const provider of providers) {
      for (const model of provider.models) {
        const group = groupForCapability(model.capability)
        if (!group) continue
        groups[group].push({
          value: `${provider.id}/${model.id}`,
          label: `${provider.name} / ${model.name}`
        })
      }
    }

    for (const group of MODEL_GROUPS) {
      groups[group.key].unshift({
        value: '',
        label: pt('settings.autoModel')
      })
    }

    return groups
  }, [providers, pt])

  const closeActionOptions: Array<{
    value: Preferences['project']['closeDefaultAction']
    label: string
  }> = [
    { value: 'background', label: pt('settings.closeActionBackground') },
    { value: 'quit', label: pt('settings.closeActionQuit') }
  ]

  const autoSaveOptions = AUTO_SAVE_DELAYS.map((value) => ({
    value: String(value),
    label:
      value < 1000
        ? pt('settings.autoSaveMs', { value })
        : pt('settings.autoSaveSeconds', { value: value / 1000 })
  }))

  const concurrencyOptions = GENERATION_CONCURRENCY.map((value) => ({
    value: String(value),
    label: pt('settings.concurrencyCount', { count: value })
  }))

  const historyOptions = HISTORY_LIMITS.map((value) => ({
    value: String(value),
    label:
      value === 0
        ? pt('settings.historyNone')
        : pt('settings.historyCount', { count: value })
  }))

  const retryOptions = AUTO_RETRY_COUNTS.map((value) => ({
    value: String(value),
    label:
      value === 0
        ? pt('settings.retryNone')
        : pt('settings.retryCount', { count: value })
  }))

  const languageOptions: { value: string; label: string }[] = [
    { value: 'system', label: String(t('interface.language.system')) },
    ...LANGUAGES.map((item) => ({ value: item.code, label: item.label }))
  ]
  const cacheOptions = CACHE_CLEAN_DAYS.map((value) => ({
    value: String(value),
    label:
      value === 0
        ? pt('settings.cacheNone')
        : pt('settings.cacheDays', { count: value })
  }))

  const timeoutOptions = REQUEST_TIMEOUTS.map((value) => ({
    value: String(value),
    label:
      value < 60000
        ? pt('settings.timeoutSeconds', { count: value / 1000 })
        : pt('settings.timeoutMinutes', { count: value / 60000 })
  }))

  const scrollModeOptions: Array<{
    value: Preferences['canvas']['scrollMode']
    label: string
  }> = [
    { value: 'pan', label: pt('settings.scrollModePan') },
    { value: 'zoom', label: pt('settings.scrollModeZoom') }
  ]

  const gridStyleOptions: Array<{
    value: Preferences['canvas']['gridStyle']
    label: string
  }> = [
    { value: 'dots', label: pt('settings.gridStyleDots') },
    { value: 'lines', label: pt('settings.gridStyleLines') },
    { value: 'none', label: pt('settings.gridStyleNone') }
  ]

  const proxyModeOptions: Array<{
    value: Preferences['network']['proxyMode']
    label: string
  }> = [
    { value: 'direct', label: pt('settings.proxyModeDirect') },
    { value: 'system', label: pt('settings.proxyModeSystem') },
    { value: 'manual', label: pt('settings.proxyModeManual') }
  ]

  const clearThumbCache = async (): Promise<void> => {
    setCacheBusy(true)
    try {
      const removed = await window.api.library.clearThumbCache()
      setThumbInfo({ bytes: 0, files: 0 })
      showToast(
        pt('settings.toastThumbCacheCleared', {
          size: formatBytes(removed.bytes)
        })
      )
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setCacheBusy(false)
    }
  }

  const chooseProjectDir = async (): Promise<void> => {
    const dir = await window.api.settings.chooseProjectDir()
    if (dir) void updateProject({ defaultDir: dir })
  }

  const exportPreferences = async (): Promise<void> => {
    setIoBusy(true)
    try {
      const result = await window.api.settings.exportPreferences()
      if (result.path) showToast(pt('settings.toastPreferencesExported'))
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setIoBusy(false)
    }
  }

  const importPreferences = async (): Promise<void> => {
    setIoBusy(true)
    try {
      const imported = await window.api.settings.importPreferences()
      if (imported) {
        await refreshPreferences()
        showToast(pt('settings.toastPreferencesImported'))
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setIoBusy(false)
    }
  }

  const projectDir =
    preferences.project.defaultDir || pt('settings.defaultDirFallback')

  return (
    <div className="flex flex-col">
      {show('general') ? (
        <>
      <SectionShell title={t('interface.language.sectionTitle')}>
        <SettingRow
          title={t('interface.language.title')}
          hint={t('interface.language.hint')}
        >
          <Select
            value={preferences.ui.language}
            options={languageOptions}
            onChange={(next) =>
              void updateUi({ language: next as LanguagePreference })
            }
          />
        </SettingRow>
      </SectionShell>

      <SectionShell title={t('startup.section')}>
        <SettingRow
          title={t('startup.openRecentProject.title')}
          hint={t('startup.openRecentProject.hint')}
        >
          <Switch
            checked={preferences.startup.openRecentProject}
            onChange={(next) => void updateStartup({ openRecentProject: next })}
          />
        </SettingRow>

        <SettingRow
          title={t('startup.allowMultipleInstances.title')}
          hint={t('startup.allowMultipleInstances.hint')}
        >
          <Switch
            checked={preferences.project.allowMultipleInstances}
            onChange={(next) =>
              void updateProject({ allowMultipleInstances: next })
            }
          />
        </SettingRow>

        <SettingRow title={t('startup.autoSaveDelay.title')} hint={t('startup.autoSaveDelay.hint')}>
          <Select
            value={String(preferences.project.autoSaveDelay)}
            options={autoSaveOptions}
            onChange={(next) =>
              void updateProject({ autoSaveDelay: Number(next) })
            }
          />
        </SettingRow>

        <SettingRow
          title={t('startup.confirmBeforeClose.title')}
          hint={t('startup.confirmBeforeClose.hint')}
        >
          <Switch
            checked={preferences.project.confirmBeforeClose}
            onChange={(next) =>
              void updateProject({ confirmBeforeClose: next })
            }
          />
        </SettingRow>

        <SettingRow title={t('startup.closeDefaultAction.title')} hint={t('startup.closeDefaultAction.hint')}>
          <Select
            value={preferences.project.closeDefaultAction}
            options={closeActionOptions}
            onChange={(next) =>
              void updateProject({ closeDefaultAction: next as CloseAction })
            }
          />
        </SettingRow>

        <SettingRow
          title={t('startup.resetClose.title')}
          hint={t('startup.resetClose.hint')}
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              void updateProject({ closeRememberBackground: false })
            }
          >
            {pt('settings.actionReset')}
          </Button>
        </SettingRow>

        <SettingRow title={t('startup.defaultDir.title')} hint={t('startup.defaultDir.hint')}>
          <div className="flex max-w-[330px] items-center gap-1.5">
            <code
              className="max-w-[150px] overflow-hidden text-ellipsis whitespace-nowrap text-[11px] text-fg-muted"
              title={projectDir}
            >
              {projectDir}
            </code>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void chooseProjectDir()}
            >
              {pt('settings.actionChoose')}
            </Button>
            {preferences.project.defaultDir ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void updateProject({ defaultDir: '' })}
              >
                {pt('settings.actionRestoreDefault')}
              </Button>
            ) : null}
          </div>
        </SettingRow>
      </SectionShell>
        </>
      ) : null}

      {show('generation') ? (
        <>
      <section className="mb-[22px]">
        <SectionHeading title={t('generation.section')} />
        <div className="flex flex-col gap-4">
          <SettingGroup title={t('generation.groupModels')}>
            {MODEL_GROUPS.map((group) => (
              <SettingRow
                key={group.key}
                title={pt('settings.defaultModelTitle', {
                  group: pt(group.labelKey)
                })}
                hint={t('generation.defaultModel.hint')}
              >
                <Select
                  value={preferences.generation.defaultModels[group.key] ?? ''}
                  options={modelOptions[group.key]}
                  onChange={(next) => void setDefaultModel(group.key, next || null)}
                />
              </SettingRow>
            ))}
          </SettingGroup>

          <SettingGroup title={t('generation.groupStrategy')}>
            <SettingRow title={t('generation.concurrency.title')} hint={t('generation.concurrency.hint')}>
              <Select
                value={String(preferences.generation.concurrency)}
                options={concurrencyOptions}
                onChange={(next) =>
                  void updateGeneration({ concurrency: Number(next) })
                }
              />
            </SettingRow>

            <SettingRow
              title={t('generation.autoLink.title')}
              hint={t('generation.autoLink.hint')}
            >
              <Switch
                checked={preferences.generation.autoLink}
                onChange={(next) => void updateGeneration({ autoLink: next })}
              />
            </SettingRow>

            <SettingRow title={t('generation.autoRetry.title')} hint={t('generation.autoRetry.hint')}>
              <Select
                value={String(preferences.generation.autoRetry)}
                options={retryOptions}
                onChange={(next) =>
                  void updateGeneration({ autoRetry: Number(next) })
                }
              />
            </SettingRow>

            <SettingRow title={t('generation.watermark.title')} hint={t('generation.watermark.hint')}>
              <Switch
                checked={preferences.generation.watermark}
                onChange={(next) => void updateGeneration({ watermark: next })}
              />
            </SettingRow>
          </SettingGroup>

          <SettingGroup title={t('generation.groupHistory')}>
            <SettingRow
              title={t('generation.historyLimit.title')}
              hint={t('generation.historyLimit.hint')}
            >
              <Select
                value={String(preferences.generation.historyLimit)}
                options={historyOptions}
                onChange={(next) =>
                  void updateGeneration({ historyLimit: Number(next) })
                }
              />
            </SettingRow>
          </SettingGroup>
        </div>
      </section>
        </>
      ) : null}

      {show('generation') ? (
        <>
      <SectionShell title={t('notification.section')}>
        <SettingRow
          title={t('notification.onComplete.title')}
          hint={t('notification.onComplete.hint')}
        >
          <Switch
            checked={preferences.generation.notifyOnComplete}
            onChange={(next) =>
              void updateGeneration({ notifyOnComplete: next })
            }
          />
        </SettingRow>
      </SectionShell>
        </>
      ) : null}

      {show('about') ? (
        <>
      <SectionShell title={t('update.section')}>
        <SettingRow title={t('update.checkOnStartup.title')} hint={t('update.checkOnStartup.hint')}>
          <Switch
            checked={preferences.updates.checkOnStartup}
            onChange={(next) => void updateUpdates({ checkOnStartup: next })}
          />
        </SettingRow>
      </SectionShell>
        </>
      ) : null}

      {show('storage') ? (
        <>
      <SectionShell title={t('storage.section')}>
        <SettingRow
          title={t('storage.thumbCache.title')}
          hint={
            thumbInfo
              ? pt('settings.thumbCacheHint', {
                  size: formatBytes(thumbInfo.bytes),
                  count: thumbInfo.files
                })
              : pt('settings.thumbCacheLoading')
          }
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={cacheBusy || !thumbInfo || thumbInfo.files === 0}
            onClick={() => void clearThumbCache()}
          >
            {cacheBusy
              ? pt('settings.actionClearing')
              : pt('settings.actionClearCache')}
          </Button>
        </SettingRow>

        <SettingRow
          title={t('storage.autoClean.title')}
          hint={t('storage.autoClean.hint')}
        >
          <Select
            value={String(preferences.storage.autoCleanCacheDays)}
            options={cacheOptions}
            onChange={(next) =>
              void updateStorage({ autoCleanCacheDays: Number(next) })
            }
          />
        </SettingRow>

        <SettingRow
          title={t('storage.dataDir.title')}
          hint={t('storage.dataDir.hint')}
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void window.api.settings.openDataDir()}
          >
            {pt('settings.actionOpenDir')}
          </Button>
        </SettingRow>
      </SectionShell>
        </>
      ) : null}

      {show('general') ? (
        <>
      <SectionShell title={t('network.section')}>
        <SettingRow
          title={t('network.proxyMode.title')}
          hint={t('network.proxyMode.hint')}
        >
          <Select
            value={preferences.network.proxyMode}
            options={proxyModeOptions}
            onChange={(next) => void updateNetwork({ proxyMode: next })}
          />
        </SettingRow>

        {preferences.network.proxyMode === 'manual' ? (
          <SettingRow
            title={t('network.proxyUrl.title')}
            hint={t('network.proxyUrl.hint')}
          >
            <Input
              className="w-60 !rounded-md border-border-strong !px-2 !text-xs"
              value={proxyDraft}
              placeholder="http://127.0.0.1:7890"
              onChange={(event) => setProxyDraft(event.target.value)}
              onBlur={() => void updateNetwork({ proxyUrl: proxyDraft.trim() })}
            />
          </SettingRow>
        ) : null}

        <SettingRow title={t('network.timeout.title')} hint={t('network.timeout.hint')}>
          <Select
            value={String(preferences.network.requestTimeout)}
            options={timeoutOptions}
            onChange={(next) =>
              void updateNetwork({ requestTimeout: Number(next) })
            }
          />
        </SettingRow>
      </SectionShell>
        </>
      ) : null}

      {show('storage') ? (
        <>
      <SectionShell title={t('advanced.section')}>
        <SettingRow
          title={t('advanced.backup.title')}
          hint={t('advanced.backup.hint')}
        >
          <div className="mt-0 flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={ioBusy}
              onClick={() => void exportPreferences()}
            >
              {pt('settings.actionExport')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={ioBusy}
              onClick={() => void importPreferences()}
            >
              {pt('settings.actionImport')}
            </Button>
          </div>
        </SettingRow>
      </SectionShell>

      <SectionShell title={t('advanced.dangerSection')} danger>
        <SettingRow
          title={t('storage.history.title')}
          hint={pt('settings.historyHint', { count: historyCount })}
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={historyCount === 0}
            onClick={() => {
              useGenerationHistoryStore.getState().clear()
              showToast(pt('settings.toastHistoryCleared'))
            }}
          >
            {pt('settings.actionClearHistory')}
          </Button>
        </SettingRow>

        <SettingRow
          title={t('advanced.reset.title')}
          hint={t('advanced.reset.hint')}
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              requestConfirm({
                title: pt('settings.confirmResetTitle'),
                message: pt('settings.confirmResetMessage'),
                confirmLabel: pt('settings.confirmResetConfirm'),
                danger: true,
                onConfirm: async () => {
                  await reset()
                }
              })
            }
          >
            {pt('settings.actionReset')}
          </Button>
        </SettingRow>
      </SectionShell>
        </>
      ) : null}
    </div>
  )
}
