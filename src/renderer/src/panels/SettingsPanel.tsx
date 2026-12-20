import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent
} from 'react'
import type { UpdateStatus } from '@shared/update'
import { COMMUNITY } from '@shared/community'
import { BrandIcon, BrandWordmark } from '../components/Brand'
import { Icon, type IconName } from '../components/Icon'

import { UI_SCALES, type Preferences } from '@shared/preferences'
import { useTheme } from '../theme/useTheme'
import { useSettingsStore } from '../stores/settings'
import { usePreferencesStore } from '../stores/preferences'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useComponentsStore } from '../stores/components'
import { useLibraryStore } from '../stores/library'
import { useUIStore } from '../stores/ui'
import { useUpdateStore } from '../stores/update'
import { GeneralSettingsSection } from './GeneralSettingsSection'
import { CloudStorageSettingsSection } from './CloudStorageSettingsSection'
import { LibraryMigrateDialog } from './LibraryMigrateDialog'
import type { LibraryMigrateTarget } from './LibraryMigrateDialog'
import { SkillsSection } from './SkillsSection'
import { McpSettingsSection } from './McpSettingsSection'
import { TeamSettingsSection } from './TeamSettingsSection'
import { MobilePairingSection } from './MobilePairingSection'
import { ShortcutsSettingsSection } from './ShortcutsSettingsSection'
import { ModelsSettingsSection } from './ModelsSettingsSection'
import { SettingsTabs } from './SettingsTabs'
import { SettingGroup, SectionHeading, SectionShell } from './SectionShell'

import {
  MARKDOWN_CONTENT_CLASS,
  renderMarkdown
} from '../canvas/nodes/text-markdown'
import {
  Button,
  IconButton,
  Input,
  LAYER,
  Select,
  SettingRow,
  Switch,
  WindowDragStrip,
  useExitAnimation
} from '../components/ui'

type SectionId =
  | 'general'
  | 'appearance'
  | 'generation'
  | 'models'
  | 'skills'
  | 'mcp'
  | 'team'
  | 'mobilePairing'
  | 'storage'
  | 'shortcuts'
  | 'about'
  /** 旧深链接别名，打开时映射到新分区 */
  | 'library'
  | 'components'
  | 'objectPresets'

type NavGroupId = 'workspace' | 'extensions' | 'system'

interface SectionDef {
  id: SectionId
  labelKey: string
  icon: IconName
  group: NavGroupId
}



const SECTIONS = [
  { id: 'general', labelKey: 'sections.general', icon: 'settings', group: 'workspace' },
  { id: 'appearance', labelKey: 'sections.appearance', icon: 'sun', group: 'workspace' },
  { id: 'generation', labelKey: 'sections.generation', icon: 'image', group: 'workspace' },
  { id: 'models', labelKey: 'sections.models', icon: 'robot', group: 'extensions' },
  { id: 'skills', labelKey: 'sections.skills', icon: 'sparkles', group: 'extensions' },
  { id: 'mcp', labelKey: 'sections.mcp', icon: 'plug', group: 'extensions' },
  { id: 'team', labelKey: 'sections.team', icon: 'server', group: 'system' },
  { id: 'mobilePairing', labelKey: 'sections.mobilePairing', icon: 'smartphone', group: 'system' },
  { id: 'storage', labelKey: 'sections.storage', icon: 'library', group: 'system' },
  { id: 'shortcuts', labelKey: 'sections.shortcuts', icon: 'help', group: 'system' },
  { id: 'about', labelKey: 'sections.about', icon: 'logo', group: 'system' }
] as const satisfies SectionDef[]

const NAV_GROUPS = [
  { id: 'workspace', labelKey: 'shell.navGroupWorkspace' },
  { id: 'extensions', labelKey: 'shell.navGroupExtensions' },
  { id: 'system', labelKey: 'shell.navGroupSystem' }
] as const satisfies { id: NavGroupId; labelKey: string }[]

const SETTINGS_SEARCH_INDEX = [
  { section: 'general', titleKey: 'interface.language.title' },
  { section: 'general', titleKey: 'startup.openRecentProject.title' },
  { section: 'general', titleKey: 'startup.allowMultipleInstances.title' },
  { section: 'general', titleKey: 'startup.autoSaveDelay.title' },
  { section: 'general', titleKey: 'startup.confirmBeforeClose.title' },
  { section: 'general', titleKey: 'startup.closeDefaultAction.title' },
  { section: 'general', titleKey: 'startup.defaultDir.title' },
  { section: 'general', titleKey: 'canvas.snapToGrid.title' },
  { section: 'general', titleKey: 'canvas.minimapVisible.title' },
  { section: 'general', titleKey: 'canvas.scrollMode.title' },
  { section: 'general', titleKey: 'canvas.gridStyle.title' },
  { section: 'general', titleKey: 'network.proxyMode.title' },
  { section: 'general', titleKey: 'network.timeout.title' },
  { section: 'appearance', titleKey: 'interface.scale.title' },
  { section: 'generation', titleKey: 'generation.concurrency.title' },
  { section: 'generation', titleKey: 'generation.autoLink.title' },
  { section: 'generation', titleKey: 'generation.autoRetry.title' },
  { section: 'generation', titleKey: 'generation.watermark.title' },
  { section: 'generation', titleKey: 'generation.historyLimit.title' },
  { section: 'generation', titleKey: 'notification.onComplete.title' },
  { section: 'models', titleKey: 'models.providerConfig' },
  { section: 'models', titleKey: 'models.addProvider' },
  { section: 'models', titleKey: 'models.localAdapters' },
  { section: 'mcp', titleKey: 'mcp.enable' },
  { section: 'mcp', titleKey: 'mcp.readonlyMode' },
  { section: 'mcp', titleKey: 'mcp.tools' },
  { section: 'team', titleKey: 'team.addTitle' },
  { section: 'storage', titleKey: 'storage.thumbCache.title' },
  { section: 'storage', titleKey: 'storage.dataDir.title' },
  { section: 'storage', titleKey: 'storage.history.title' },
  { section: 'storage', titleKey: 'assets.globalLibrary' },
  { section: 'about', titleKey: 'update.section' },
  { section: 'shortcuts', titleKey: 'shortcuts.title' }
] as const

const SECTION_ALIASES: Record<string, SectionId> = {
  library: 'storage',
  components: 'models',
  objectPresets: 'generation'
}

function resolveSectionId(value: string): SectionId {
  if (SECTION_ALIASES[value]) return SECTION_ALIASES[value]
  return SECTIONS.some((section) => section.id === value)
    ? (value as SectionId)
    : 'general'
}

function LibrarySection() {
  const { t } = useTranslation('settings')
  const root = useLibraryStore((state) => state.root)
  const isDefault = useLibraryStore((state) => state.isDefault)
  const revealRoot = useLibraryStore((state) => state.revealRoot)
  const refresh = useLibraryStore((state) => state.refresh)
  const [migrateTarget, setMigrateTarget] =
    useState<LibraryMigrateTarget>(null)

  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <div className="flex flex-col">
      <div className="mb-3 text-[13px] font-semibold text-fg">{t('assets.globalLibrary')}</div>
      <p className="mt-2 text-xs leading-[1.7] text-fg-subtle">
        {t('assets.hint')}
        {t('assets.hint2')}
      </p>

      <div className="mt-3.5 overflow-hidden rounded-card border border-border bg-surface-raised px-3 py-2.5">
        <code className="block overflow-hidden text-ellipsis whitespace-nowrap text-[11.5px] text-fg-muted">
          {root || t('assets.loading')}
        </code>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            void window.api.library.pickRoot().then((path) => {
              if (path) setMigrateTarget({ kind: 'path', path })
            })
          }}
        >
          {t('assets.chooseFolder')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void revealRoot()}
        >
          {t('assets.openFolder')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setMigrateTarget({ kind: 'default' })}
          disabled={isDefault}
        >
          {t('assets.reset')}
        </Button>
      </div>

      <LibraryMigrateDialog
        target={migrateTarget}
        onClose={() => setMigrateTarget(null)}
      />

      <p className="mt-2 text-xs leading-[1.7] text-fg-subtle">
        {t('assets.defaultHint')}
      </p>
    </div>
  )
}

const THEME_OPTIONS = [
  { id: 'dark', labelKey: 'theme.dark', hintKey: 'theme.darkHint' },
  { id: 'light', labelKey: 'theme.light', hintKey: 'theme.lightHint' },
  { id: 'system', labelKey: 'theme.system', hintKey: 'theme.systemHint' }
] as const

function ThemeOptionPreview({ kind }: { kind: (typeof THEME_OPTIONS)[number]['id'] }) {
  const dark = {
    panel: 'var(--theme-preview-dark-panel)',
    border: 'var(--theme-preview-dark-line-soft)',
    line: 'var(--theme-preview-dark-line)',
    soft: 'var(--theme-preview-dark-line-soft)'
  }
  const light = {
    panel: 'var(--theme-preview-light-panel)',
    border: 'var(--theme-preview-light-line-soft)',
    line: 'var(--theme-preview-light-line)',
    soft: 'var(--theme-preview-light-line-soft)'
  }
  const left = kind === 'light' ? light : dark
  const right = kind === 'dark' ? dark : light
  const background =
    kind === 'system'
      ? 'linear-gradient(135deg, var(--theme-preview-dark-bg) 0 50%, var(--theme-preview-light-bg) 50% 100%)'
      : kind === 'dark'
        ? 'var(--theme-preview-dark-bg)'
        : 'var(--theme-preview-light-bg)'

  return (
    <span
      aria-hidden="true"
      className="relative block h-[62px] w-full overflow-hidden rounded-md border border-border"
      style={{ background }}
    >
      <span
        className="absolute left-2.5 top-[15px] flex h-[28px] w-[42%] flex-col justify-center gap-1 rounded-md border px-1.5"
        style={{ backgroundColor: left.panel, borderColor: left.border }}
      >
        <span
          className="h-1.5 w-[72%] rounded-full"
          style={{ backgroundColor: left.line }}
        />
        <span
          className="h-1 w-[46%] rounded-full"
          style={{ backgroundColor: left.soft }}
        />
      </span>
      <span
        className="absolute bottom-[11px] right-2.5 flex h-[24px] w-[36%] flex-col justify-center gap-1 rounded-md border px-1.5"
        style={{ backgroundColor: right.panel, borderColor: right.border }}
      >
        <span
          className="h-1.5 w-[58%] rounded-full"
          style={{ backgroundColor: right.line }}
        />
        <span
          className="h-1 w-[78%] rounded-full"
          style={{ backgroundColor: right.soft }}
        />
      </span>
      <span className="absolute left-[42%] top-[31px] h-[2px] w-[16%] rounded-full bg-accent/70" />
      <span className="absolute left-[54%] top-[28px] size-[6px] rounded-full bg-accent" />
    </span>
  )
}

function AppearanceSection() {
  const { t } = useTranslation('settings')
  const { t: pt } = useTranslation('panels')
  const preferences = usePreferencesStore((state) => state.preferences)
  const scale = preferences.ui.scale
  const updateUi = usePreferencesStore((state) => state.updateUi)
  const updateCanvas = usePreferencesStore((state) => state.updateCanvas)
  const { mode, setMode } = useTheme()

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

  const handleThemeKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    current: (typeof THEME_OPTIONS)[number]['id']
  ): void => {
    const index = THEME_OPTIONS.findIndex((option) => option.id === current)
    let nextIndex = index
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % THEME_OPTIONS.length
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + THEME_OPTIONS.length) % THEME_OPTIONS.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = THEME_OPTIONS.length - 1
    } else {
      return
    }
    event.preventDefault()
    const next = THEME_OPTIONS[nextIndex]
    setMode(next.id)
    const radios =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
        '[role="radio"]'
      )
    radios?.[nextIndex]?.focus()
  }

  return (
    <div className="flex flex-col">
      <div className="mb-3 text-[13px] font-semibold text-fg">{t('theme.section')}</div>
      <div
        role="radiogroup"
        aria-label={t('theme.section')}
        className="grid grid-cols-3 gap-3 max-[600px]:grid-cols-1"
      >
        {THEME_OPTIONS.map((option) => {
          const selected = mode === option.id
          return (
            <Button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              variant="ghost"
              size="none"
              className={`relative flex-col !items-stretch !justify-start gap-0 !rounded-card border p-2.5 !text-left ${
                selected
                  ? '!border-border-selected !bg-[var(--ctl-selected-bg)] hover:!border-border-selected hover:!bg-[var(--ctl-selected-bg)]'
                  : '!border-border !bg-surface-raised hover:!border-border-strong hover:!bg-surface-hover'
              }`}
              onClick={() => setMode(option.id)}
              onKeyDown={(event) => handleThemeKeyDown(event, option.id)}
            >
              <ThemeOptionPreview kind={option.id} />
              <span className="mt-2.5 flex items-start justify-between gap-2 px-0.5 pb-0.5">
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium text-fg">
                    {t(option.labelKey)}
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-[1.5] text-fg-subtle">
                    {t(option.hintKey)}
                  </span>
                </span>
                <span
                  className={`mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full border ${
                    selected
                      ? 'border-accent bg-accent text-accent-text'
                      : 'border-border-strong bg-transparent text-transparent'
                  }`}
                >
                  <Icon name="check" size={11} />
                </span>
              </span>
            </Button>
          )
        })}
      </div>

      <section className="mb-[22px] mt-6">
        <SectionHeading title={t('canvas.section')} />
        <div className="flex flex-col gap-4">
          <SettingGroup title={t('canvas.groupDisplay')}>
            <SettingRow title={t('canvas.snapToGrid.title')} hint={t('canvas.snapToGrid.hint')}>
              <Switch
                checked={preferences.canvas.snapToGrid}
                onChange={(next) => void updateCanvas({ snapToGrid: next })}
              />
            </SettingRow>

            <SettingRow title={t('canvas.edgesVisible.title')} hint={t('canvas.edgesVisible.hint')}>
              <Switch
                checked={preferences.canvas.edgesVisible}
                onChange={(next) => void updateCanvas({ edgesVisible: next })}
              />
            </SettingRow>

            <SettingRow title={t('canvas.minimapVisible.title')} hint={t('canvas.minimapVisible.hint')}>
              <Switch
                checked={preferences.canvas.minimapVisible}
                onChange={(next) => void updateCanvas({ minimapVisible: next })}
              />
            </SettingRow>

            <SettingRow title={t('canvas.gridStyle.title')} hint={t('canvas.gridStyle.hint')}>
              <Select
                value={preferences.canvas.gridStyle}
                options={gridStyleOptions}
                onChange={(next) => void updateCanvas({ gridStyle: next })}
              />
            </SettingRow>
          </SettingGroup>

          <SettingGroup title={t('canvas.groupInteraction')}>
            <SettingRow title={t('canvas.scrollMode.title')} hint={t('canvas.scrollMode.hint')}>
              <Select
                value={preferences.canvas.scrollMode}
                options={scrollModeOptions}
                onChange={(next) => void updateCanvas({ scrollMode: next })}
              />
            </SettingRow>

            <SettingRow title={t('canvas.doubleClickZoom.title')} hint={t('canvas.doubleClickZoom.hint')}>
              <Switch
                checked={preferences.canvas.zoomOnDoubleClick}
                onChange={(next) => void updateCanvas({ zoomOnDoubleClick: next })}
              />
            </SettingRow>

            <SettingRow
              title={t('canvas.muteVideoPlayback.title')}
              hint={t('canvas.muteVideoPlayback.hint')}
            >
              <Switch
                checked={preferences.canvas.muteVideoPlayback}
                onChange={(next) =>
                  void updateCanvas({ muteVideoPlayback: next })
                }
              />
            </SettingRow>

            <SettingRow title={t('canvas.reduceMotion.title')} hint={t('canvas.reduceMotion.hint')}>
              <Switch
                checked={preferences.canvas.reduceMotion}
                onChange={(next) => void updateCanvas({ reduceMotion: next })}
              />
            </SettingRow>
          </SettingGroup>
        </div>
      </section>

      <SectionShell title={t('interface.section')} className="mt-6">
        <SettingRow
          title={t('interface.scale.title')}
          hint={t('interface.scale.hint')}
        >
          <Select
            value={String(scale)}
            options={UI_SCALES.map((value) => ({
              value: String(value),
              label: `${value}%`
            }))}
            onChange={(next) => void updateUi({ scale: Number(next) })}
          />
        </SettingRow>
      </SectionShell>
    </div>
  )
}

function updateLabel(status: UpdateStatus | null, t: TFunction<'settings'>): string {
  if (!status) return t('updateStatus.reading')
  switch (status.state) {
    case 'checking':
      return t('updateStatus.checking')
    case 'not-available':
      return t('updateStatus.latest')
    case 'available':
      return t('updateStatus.newVersion', { version: status.latestVersion ?? '' })
    case 'downloading':
      return t('updateStatus.downloading', { percent: status.percent ?? 0 })
    case 'downloaded':
      return t('updateStatus.downloaded', { version: status.latestVersion ?? '' })
    case 'error':
      return status.error ?? t('updateStatus.failed')
    case 'unsupported':
      return t('updateStatus.notSupported')
    default:
      return t('updateStatus.unknown')
  }
}

const ABOUT_REPO_URL = 'https://github.com/LAUFLO/CineLab'
const ABOUT_LICENSE_URL = `${ABOUT_REPO_URL}/blob/main/LICENSE`
/** 客户端不内嵌完整时间线；更新记录统一指向 GitHub Releases。 */
const ABOUT_CHANGELOG_URL: string = `${ABOUT_REPO_URL}/releases`

function UpdateNotes({
  notes,
  version,
  releaseDate
}: {
  notes?: string
  version?: string
  releaseDate?: string
}) {
  const { t } = useTranslation('settings')
  const html = useMemo(() => (notes ? renderMarkdown(notes) : ''), [notes])
  const date = releaseDate ? new Date(releaseDate) : null
  const dateLabel =
    date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString() : ''

  return (
    <div className="rounded-md border border-border bg-surface-raised p-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-medium text-fg">
          {t('updateNotes.changelog')}
          {version ? (
            <span className="ml-1 font-normal text-fg-subtle">
              v{version}
            </span>
          ) : null}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            void window.api.app.openExternal(ABOUT_CHANGELOG_URL)
          }}
        >
          {t('updateNotes.fullLog')}
        </Button>
      </div>
      {notes?.trim() ? (
        <div
          className={`mt-1.5 max-h-[220px] overflow-y-auto text-fg-muted ${MARKDOWN_CONTENT_CLASS}`}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <div className="mt-1.5 text-[11px] leading-relaxed text-fg-subtle">
          {t('updateNotes.empty')}
        </div>
      )}
      {dateLabel ? (
        <div className="mt-1.5 text-[10px] text-fg-subtle">
          {t('updateNotes.released', { date: dateLabel })}
        </div>
      ) : null}
    </div>
  )
}

function AboutSection() {
  const { t } = useTranslation('settings')
  const [version, setVersion] = useState('—')
  const preferences = usePreferencesStore((state) => state.preferences)
  const updateUpdates = usePreferencesStore((state) => state.updateUpdates)
  const status = useUpdateStore((state) => state.status)
  const check = useUpdateStore((state) => state.check)
  const download = useUpdateStore((state) => state.download)
  const install = useUpdateStore((state) => state.install)
  const openFallback = useUpdateStore((state) => state.openFallback)
  const showToast = useUIStore((state) => state.showToast)

  useEffect(() => {
    void window.api.app.getInfo().then((info) => setVersion(info.version))
  }, [])

  const busy = status?.state === 'checking' || status?.state === 'downloading'
  const canCheck = status?.canCheck ?? false
  const versionLabel = version === '—' ? version : `v${version}`
  const releaseVersion = status?.latestVersion
    ? `v${status.latestVersion}`
    : t('about.softwareUpdate')

  const copyVersion = (): void => {
    void window.api.settings
      .copyText(version)
      .then(() => showToast(t('about.versionCopied')))
      .catch(() => undefined)
  }

  return (
    <div className="flex flex-col">
      <SectionShell title={t('about.section')}>
        <div className="flex flex-col gap-3 rounded-md bg-surface-raised p-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <BrandIcon
              size={42}
              className="shrink-0 rounded-card [box-shadow:var(--ctl-card-shadow)]"
            />
            <BrandWordmark height={24} />
            <span className="inline-flex items-center gap-0.5 rounded-full bg-surface-hover py-0.5 pl-2 pr-0.5 text-[11px] tabular-nums text-fg-muted">
              {versionLabel}
              <IconButton
                label={t('about.copyVersion')}
                size="xs"
                variant="ghost"
                disabled={version === '—'}
                onClick={copyVersion}
              >
                <Icon name="copy" size={11} />
              </IconButton>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-w-[88px]"
              onClick={() => void window.api.app.openExternal(ABOUT_REPO_URL)}
            >
              <Icon name="github" size={14} />
              {t('about.openRepo')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-w-[88px]"
              onClick={() =>
                void window.api.app.openExternal(ABOUT_LICENSE_URL)
              }
            >
              MIT {t('about.license')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-w-[88px]"
              onClick={() => void window.api.app.openLogs()}
            >
              <Icon name="folder" size={14} />
              {t('about.openLogs')}
            </Button>
          </div>
        </div>
      </SectionShell>

      <SectionShell title={t('update.section')}>
        <SettingRow
          title={t('about.softwareUpdate')}
          hint={
            <span className={status?.state === 'error' ? 'text-danger' : undefined}>
              {updateLabel(status, t)}
            </span>
          }
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!canCheck || busy}
            onClick={() => void check()}
          >
            {status?.state === 'checking' ? t('about.checking') : t('about.checkUpdate')}
          </Button>
        </SettingRow>

        <SettingRow
          title={t('update.checkOnStartup.title')}
          hint={t('update.checkOnStartup.hint')}
        >
          <Switch
            checked={preferences.updates.checkOnStartup}
            onChange={(next) => void updateUpdates({ checkOnStartup: next })}
          />
        </SettingRow>

        <SettingRow
          title={t('update.changelogTitle')}
          hint={t('update.changelogHint')}
        >
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void window.api.app.openExternal(ABOUT_CHANGELOG_URL)}
          >
            {t('update.openChangelog')}
          </Button>
        </SettingRow>

        {status?.state === 'error' && status.fallback ? (
          <div className="flex flex-col items-start gap-2 rounded-md bg-surface-raised px-3 py-2.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void openFallback()}
            >
              {status.fallback.kind === 'releases-page'
                ? t('about.openRelease')
                : t('about.useBrowser')}
            </Button>
            <span className="text-[11px] leading-relaxed text-fg-subtle">
              {status.fallback.kind === 'installer'
                ? `${status.fallback.fileName ?? t('about.installer')} · ${
                    status.fallback.source === 'github'
                      ? t('about.githubDirect')
                      : t('about.releaseSource', { source: status.fallback.source })
                  } ${t('about.updateDownloadHint')}`
                : t('about.updateFallback')}
            </span>
          </div>
        ) : null}
        {status?.state === 'downloading' ? (
          <div className="rounded-md bg-surface-raised px-3 py-2.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-hover">
              <div
                className="h-full bg-accent transition-[width] duration-[160ms]"
                style={{ width: `${status.percent ?? 0}%` }}
              />
            </div>
          </div>
        ) : null}
        {status?.state === 'available' ? (
          <div className="flex items-center justify-between gap-3 rounded-md bg-surface-raised px-3 py-2.5">
            <span className="min-w-0 truncate text-xs text-fg-muted">
              {releaseVersion}
            </span>
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="shrink-0"
              onClick={() => void download()}
            >
              {t('about.downloadUpdate')}
            </Button>
          </div>
        ) : null}
        {status?.state === 'downloaded' ? (
          <div className="flex items-center justify-between gap-3 rounded-md bg-surface-raised px-3 py-2.5">
            <span className="min-w-0 truncate text-xs text-fg-muted">
              {releaseVersion}
            </span>
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="shrink-0"
              onClick={() => void install()}
            >
              {t('about.restartInstall')}
            </Button>
          </div>
        ) : null}
        {status?.state === 'available' || status?.state === 'downloaded' ? (
          <UpdateNotes
            notes={status.releaseNotes}
            version={status.latestVersion}
            releaseDate={status.releaseDate}
          />
        ) : null}
      </SectionShell>

      <section className="mb-[22px]">
        <SectionHeading title={t('about.communityTitle')} />
        <p className="mb-2.5 px-0.5 text-[11px] leading-[1.6] text-fg-subtle">
          {t('about.communityHint')}
        </p>
        <SettingGroup>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="flex flex-col gap-2 rounded-md bg-surface-raised px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-fg">{t('about.qq')}</span>
                <span className="text-[10px] tabular-nums text-fg-subtle">
                  {COMMUNITY.qqGroup.number}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void window.api.settings
                      .copyText(COMMUNITY.qqGroup.number)
                      .then(() => showToast(t('about.qqCopied')))
                  }}
                >
                  {t('about.copyGroup')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void window.api.app.openExternal(COMMUNITY.qqGroup.url)
                  }}
                >
                  {t('about.openGroup')}
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-2 rounded-md bg-surface-raised px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-fg">{t('about.feishu')}</span>
                <span className="text-[11px] text-fg-subtle">
                  {t('about.feishuInvite')}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void window.api.app.openExternal(COMMUNITY.feishuGroup.url)
                  }}
                >
                  {t('about.openFeishu')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void window.api.settings
                      .copyText(COMMUNITY.feishuGroup.url)
                      .then(() => showToast(t('about.feishuCopied')))
                  }}
                >
                  {t('about.copyLink')}
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-2 rounded-md bg-surface-raised px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-fg">{t('about.discord')}</span>
                <span className="text-[11px] text-fg-subtle">
                  {t('about.discordInvite')}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void window.api.app.openExternal(COMMUNITY.discordGroup.url)
                  }}
                >
                  {t('about.openDiscord')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    void window.api.settings
                      .copyText(COMMUNITY.discordGroup.url)
                      .then(() => showToast(t('about.discordCopied')))
                  }}
                >
                  {t('about.copyLink')}
                </Button>
              </div>
            </div>
          </div>
        </SettingGroup>
      </section>
    </div>
  )
}

function StorageSettingsTabs() {
  const { t } = useTranslation('settings')
  const [tab, setTab] = useState<'local' | 'cloud' | 'library'>('local')

  return (
    <>
      <SettingsTabs
        tabs={[
          { id: 'local', label: t('tabs.localData') },
          { id: 'cloud', label: t('tabs.cloudStorage') },
          { id: 'library', label: t('tabs.migrate') }
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'local' ? <GeneralSettingsSection part="storage" /> : null}
      {tab === 'cloud' ? <CloudStorageSettingsSection /> : null}
      {tab === 'library' ? <LibrarySection /> : null}
    </>
  )
}

export function SettingsPanel() {
  const { t } = useTranslation('settings')
  const { t: pt } = useTranslation('panels')
  const open = useSettingsStore((state) => state.panelOpen)
  const { rendered: settingsRendered, closing: settingsClosing } =
    useExitAnimation(open, 140)
  const close = useSettingsStore((state) => state.closePanel)
  const [active, setActive] = useState<SectionId>('general')
  const panelSection = useSettingsStore((state) => state.panelSection)
  const updateCount = useComponentsStore((state) => state.updateCount)
  const contentRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [pendingTitle, setPendingTitle] = useState<string | null>(null)

  const searchResults = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return []
    const sectionHits = SECTIONS.filter((section) =>
      t(section.labelKey).toLowerCase().includes(keyword)
    ).map((section) => ({
      section: section.id as SectionId,
      title: t(section.labelKey),
      sectionLabel: t(section.labelKey),
      isSection: true
    }))
    const itemHits = SETTINGS_SEARCH_INDEX.filter((item) =>
      t(item.titleKey).toLowerCase().includes(keyword)
    ).map((item) => {
      const owner = SECTIONS.find((section) => section.id === item.section)
      return {
        section: item.section as SectionId,
        title: t(item.titleKey),
        sectionLabel: owner ? t(owner.labelKey) : '',
        isSection: false
      }
    })
    return [...sectionHits, ...itemHits].slice(0, 8)
  }, [query, t])

  const gotoSetting = (section: SectionId, title: string | null): void => {
    setActive(section)
    setQuery('')
    if (title) setPendingTitle(title)
  }

  useEffect(() => {
    if (!pendingTitle || !open) return
    const timer = setTimeout(() => {
      const root = contentRef.current
      if (root) {
        const leaf = [...root.querySelectorAll('*')].find(
          (element) =>
            element.children.length === 0 &&
            (element.textContent ?? '').trim() === pendingTitle
        )
        const row = (leaf?.parentElement?.parentElement ??
          leaf) as HTMLElement | undefined
        if (row) {
          row.scrollIntoView({ block: 'center', behavior: 'smooth' })
          const previous = row.style.boxShadow
          row.style.transition = 'box-shadow .2s'
          row.style.boxShadow = 'inset 0 0 0 1px var(--accent)'
          setTimeout(() => {
            row.style.boxShadow = previous
          }, 1600)
        }
      }
      setPendingTitle(null)
    }, 350)
    return () => clearTimeout(timer)
  }, [pendingTitle, active, open])

  useEffect(() => {
    if (panelSection) setActive(resolveSectionId(panelSection))
  }, [panelSection])

  useEffect(() => {
    if (!open) return

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, close])

  if (!settingsRendered) return null

  return (
    <div
      data-shortcut-block
      className="fixed inset-0 flex animate-[dialog-overlay-in_150ms_ease-out] items-center justify-center bg-overlay backdrop-blur-[2px] [-webkit-app-region:no-drag]"
      style={{
        zIndex: LAYER.settingsWindow,
        ...(settingsClosing
          ? {
              animation: 'dialog-overlay-out 130ms ease-in forwards',
              pointerEvents: 'none' as const
            }
          : {})
      }}
      onPointerDown={close}
    >
      <WindowDragStrip />
      <div
        className="flex h-[min(760px,calc(100vh-64px))] w-[min(1160px,calc(100vw-48px))] flex-col overflow-hidden rounded-panel border border-border bg-surface-raised shadow-float animate-[dialog-in_180ms_ease-out] [-webkit-app-region:no-drag] max-[720px]:h-[calc(100dvh-24px)] max-[720px]:w-[calc(100vw-24px)]"
        style={
          settingsClosing
            ? { animation: 'dialog-out 140ms ease-in forwards' }
            : undefined
        }
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="flex h-14 shrink-0 items-center justify-between pl-5 pr-4 text-[15px] font-semibold max-[720px]:h-12 max-[720px]:pl-4">
          <span>{pt('settings.title')}</span>
          <IconButton label={pt('settings.close')} size="sm" onClick={close}>
            <Icon name="close" size={14} />
          </IconButton>
        </header>

        <div className="flex min-h-0 flex-1 max-[720px]:flex-col">
          <nav className="flex w-[228px] shrink-0 flex-col overflow-y-auto border-r border-divider bg-[color-mix(in_srgb,var(--surface-raised)_60%,transparent)] px-2 py-3 max-[720px]:w-full max-[720px]:flex-row max-[720px]:items-center max-[720px]:gap-1 max-[720px]:overflow-x-auto max-[720px]:overflow-y-hidden max-[720px]:border-r-0 max-[720px]:px-2 max-[720px]:py-2 max-[720px]:[scrollbar-width:none] max-[720px]:[&::-webkit-scrollbar]:hidden">
            <div className="px-1 pb-2 max-[720px]:hidden">
              <Input
                value={query}
                placeholder={t('shell.searchPlaceholder')}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && searchResults[0]) {
                    gotoSetting(
                      searchResults[0].section,
                      searchResults[0].isSection
                        ? null
                        : searchResults[0].title
                    )
                  }
                }}
              />
              {query.trim() ? (
                <div className="mt-2 flex max-h-44 flex-col gap-0.5 overflow-y-auto">
                  {searchResults.length === 0 ? (
                    <div className="px-2 py-1.5 text-[11px] text-fg-subtle">
                      {t('shell.searchEmpty')}
                    </div>
                  ) : (
                    searchResults.map((result, index) => (
                      <Button
                        key={`${result.section}-${result.title}-${index}`}
                        type="button"
                        variant="ghost"
                        size="none"
                        className="h-auto !justify-start rounded-card px-2 py-1.5 text-left hover:bg-surface-hover"
                        onClick={() =>
                          gotoSetting(
                            result.section,
                            result.isSection ? null : result.title
                          )
                        }
                      >
                        <span className="block min-w-0">
                          <span className="block truncate text-xs text-fg">
                            {result.title}
                          </span>
                          <span className="block truncate text-[10px] text-fg-subtle">
                            {result.sectionLabel}
                          </span>
                        </span>
                      </Button>
                    ))
                  )}
                </div>
              ) : null}
            </div>
            {NAV_GROUPS.map((group) => (
              <div
                key={group.id}
                className="mb-1 flex flex-col gap-0.5 max-[720px]:mb-0 max-[720px]:shrink-0 max-[720px]:flex-row max-[720px]:items-center max-[720px]:gap-1"
              >
                <div className="px-2.5 pb-1 pt-2 text-[11px] text-fg-subtle max-[720px]:hidden">
                  {t(group.labelKey)}
                </div>
                {SECTIONS.filter((section) => section.group === group.id).map(
                  (section) => (
                    <Button
                      key={section.id}
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={`w-full !justify-start gap-[9px] rounded-card px-2.5 text-[13px] !font-normal max-[720px]:w-auto max-[720px]:shrink-0 ${
                        active === section.id
                          ? 'bg-accent !text-accent-text hover:!bg-accent-hover hover:!text-accent-text'
                          : ''
                      }`}
                      onClick={() => setActive(section.id)}
                    >
                      {section.id === 'about' ? (
                        <BrandIcon size={15} />
                      ) : (
                        <Icon name={section.icon} size={15} />
                      )}
                      <span>{t(section.labelKey)}</span>
                      {section.id === 'models' && updateCount > 0 ? (
                        <span
                          className={`ml-auto rounded-full px-1.5 text-[10px] leading-4 ${
                            active === section.id
                              ? 'bg-[color-mix(in_srgb,var(--accent-text)_22%,transparent)] text-accent-text'
                              : 'bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-accent'
                          }`}
                        >
                          {updateCount}
                        </span>
                      ) : null}
                    </Button>
                  )
                )}
              </div>
            ))}
          </nav>

          <div
            ref={contentRef}
            data-settings-scroll
            className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-6 pb-5 [scrollbar-gutter:stable] max-[720px]:px-3 max-[720px]:pb-4"
          >
            <div
              key={active}
              className="mx-auto w-full max-w-[760px] animate-[panel-in_180ms_ease-out] pt-5 max-[720px]:pt-3"
            >
            {active === 'general' ? (
              <GeneralSettingsSection part="general" />
            ) : null}
            {active === 'appearance' ? <AppearanceSection /> : null}
            {active === 'generation' ? (
              <GeneralSettingsSection part="generation" />
            ) : null}
            {active === 'models' ? <ModelsSettingsSection /> : null}
            {active === 'skills' ? <SkillsSection /> : null}
            {active === 'mcp' ? <McpSettingsSection /> : null}
            {active === 'team' ? <TeamSettingsSection /> : null}
            {active === 'mobilePairing' ? <MobilePairingSection /> : null}
            {active === 'storage' ? <StorageSettingsTabs /> : null}
            {active === 'shortcuts' ? <ShortcutsSettingsSection /> : null}
            {active === 'about' ? <AboutSection /> : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
