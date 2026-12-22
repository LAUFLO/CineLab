import { useEffect, useMemo, useRef, useState } from 'react'
import {
  capabilityText,
  mediaInputText,
  modelInputs,
  modelModeIds,
  modelOperations,
  findModelPresetByRemoteModel,
  type ModelDef,
  type ModelFeature,
  type ProviderConfig,
  type ProviderInput
} from '@shared/provider-schema'
import { authNeedsSecret, type ProviderAuth } from '@shared/auth-strategy'
import {
  DISCOVERY_FORMATS,
  type DiscoveredModel,
  type ProviderDiscovery
} from '@shared/discovery'
import type { RuntimePolicy } from '@shared/runtime-policy'
import { modelModeLabel } from '@shared/model-modes'
import { effectiveCapabilities } from '@shared/capabilities'
import { findProtocolTemplate } from '@shared/protocol-templates'
import type {
  ModelsConfigStatus,
  ModelsFileProvider
} from '@shared/models-file'
import { VIDEO_OPERATIONS } from '@shared/operation-schema'
import {
  HOT_PROVIDER_IDS,
  PROVIDER_PRESETS,
  type ProviderPreset
} from '@shared/provider-presets'
import type { LocalAdapterStatus } from '@shared/local-adapter'
import { Icon } from '../components/Icon'
import { useTranslation } from 'react-i18next'
import { useSettingsStore } from '../stores/settings'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'
import { useAgentStore } from '../agent/agentStore'
import { ComponentsSection } from './ComponentsSection'
import { SettingsTabs } from './SettingsTabs'
import { ModelConfigDialog } from '../canvas/nodes/ModelConfigDialog'
import type { ModelConfigValue } from '../canvas/nodes/ModelConfigDialog'
import { applyModelConfigValue } from '../canvas/nodes/model-config-save'
import { resolveDraftModel } from './model-draft'
import {
  Button,
  Dialog,
  IconButton,
  Input,
  Popover,
  Select
} from '../components/ui'

const FEATURE_LABEL = {
  sequential: 'settings.featureSequential',
  layer: 'settings.featureLayer',
  ocr: 'settings.featureOcr',
  rgba: 'settings.featureRgba',
  audio: 'settings.featureAudio',
  'last-frame': 'settings.featureLastFrame',
  'multi-shot': 'settings.featureMultiShot',
  mask: 'settings.featureMask'
} as const satisfies Record<ModelFeature, string>

function emptyDraft(preset?: ProviderPreset): ProviderInput {
  return {
    name: preset?.name ?? '',
    type: preset?.type ?? 'openai-compat',
    baseUrl: preset?.baseUrl ?? 'https://api.openai.com/v1',
    headers: {},
    apiKey: '',
    ...(preset?.auth ? { auth: preset.auth } : {}),
    ...(preset?.discovery ? { discovery: preset.discovery } : {}),
    ...(preset?.probe ? { probe: preset.probe } : {}),
    ...(preset?.runtime ? { runtime: preset.runtime } : {}),
    models: []
  }
}

function toDraft(provider: ProviderConfig): ProviderInput {
  return {
    id: provider.id,
    type: provider.type,
    name: provider.name,
    baseUrl: provider.baseUrl,
    headers: provider.headers ?? {},
    apiKey: '',
    ...(provider.auth ? { auth: provider.auth } : {}),
    ...(provider.discovery ? { discovery: provider.discovery } : {}),
    ...(provider.probe ? { probe: provider.probe } : {}),
    ...(provider.runtime ? { runtime: provider.runtime } : {}),
    models: provider.models
  }
}

function inferCapability(remoteModel: string): ModelDef['capability'] {
  const value = remoteModel.toLowerCase()
  if (/(music|song|bgm)/.test(value)) return 'audio.music'
  if (/(tts|audio|speech|voice)/.test(value)) return 'audio.tts'
  if (
    /(video|veo|kling|seedance|sora|hailuo|vidu|cogvideo|wan2|runway)/.test(
      value
    )
  ) {
    return 'video.t2v'
  }
  if (
    /(image|dall-e|dalle|flux|stable-diffusion|midjourney|imagen|seedream|gpt-image|moss)/.test(
      value
    )
  ) {
    return 'image.t2i'
  }
  return 'text.chat'
}

function remoteModelId(remoteModel: string): string {
  const slug = remoteModel
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `remote_${slug || 'model'}`
}

interface PendingModelsState {
  file: string
  exists: boolean
  providers: ModelsFileProvider[]
  errors: string[]
  warnings: string[]
}

export function ModelsSettingsSection() {
  const { t } = useTranslation('settings')
  const { t: pt } = useTranslation('panels')
  const providers = useSettingsStore((state) => state.providers)
  const load = useSettingsStore((state) => state.load)
  const save = useSettingsStore((state) => state.save)
  const remove = useSettingsStore((state) => state.remove)
  const test = useSettingsStore((state) => state.test)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)
  const activeServerId = useTeamStore((state) => state.activeServerId)

  const [draft, setDraft] = useState<ProviderInput | null>(null)
  const [modelsTab, setModelsTab] = useState<
    'providers' | 'components' | 'adapters'
  >('providers')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null
  )
  const [config, setConfig] = useState<ModelsConfigStatus | null>(null)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const advancedRef = useRef<HTMLButtonElement>(null)
  const [remoteModels, setRemoteModels] = useState<string[]>([])
  const [remoteDetails, setRemoteDetails] = useState<DiscoveredModel[]>([])
  const [fetching, setFetching] = useState(false)
  const [runtimeOpen, setRuntimeOpen] = useState(false)
  const [manualModel, setManualModel] = useState('')
  const [headerRows, setHeaderRows] = useState<
    Array<{ key: string; value: string }>
  >([])
  const [configModel, setConfigModel] = useState<ModelDef | null>(null)
  const [skillDialogOpen, setSkillDialogOpen] = useState(false)
  const [skillPath, setSkillPath] = useState('')
  const [pending, setPending] = useState<PendingModelsState | null>(null)
  const [pendingOpen, setPendingOpen] = useState(false)
  const [localAdapters, setLocalAdapters] = useState<LocalAdapterStatus[]>([])

  useEffect(() => {
    let alive = true

    void window.api.localAdapters.list().then((items) => {
      if (alive) setLocalAdapters(items)
    })

    const off = window.api.localAdapters.onChanged((items) => {
      if (!alive) return
      setLocalAdapters(items)
      void load()
    })

    return () => {
      alive = false
      off()
    }
  }, [load])

  useEffect(() => {
    void load()
    void window.api.settings.modelsConfig().then(setConfig)
  }, [load])

  useEffect(() => {
    return window.api.settings.onModelsChanged(() => {
      void load()
      void window.api.settings.modelsConfig().then(setConfig)
      void window.api.settings.pendingModels().then(setPending)
    })
  }, [load])

  useEffect(() => {
    void window.api.settings.pendingModels().then(setPending)
    return window.api.settings.onModelsPending(() => {
      void window.api.settings.pendingModels().then(setPending)
    })
  }, [])

  useEffect(() => {
    setRemoteModels([])
    setRemoteDetails([])
  }, [draft?.id])

  const updateField = <K extends keyof ProviderInput>(
    key: K,
    value: ProviderInput[K]
  ): void => {
    setDraft((current) => (current ? { ...current, [key]: value } : current))
  }

  const openDraft = (next: ProviderInput | null): void => {
    setDraft(next)
    setRemoteModels([])
    setRemoteDetails([])
    setRuntimeOpen(false)
    setManualModel('')
    setHeaderRows(
      next
        ? Object.entries(next.headers ?? {}).map(([key, value]) => ({
            key,
            value
          }))
        : []
    )
  }

  const rowsToHeaders = (
    rows: Array<{ key: string; value: string }>
  ): Record<string, string> =>
    Object.fromEntries(
      rows
        .map((row) => [row.key.trim(), row.value] as const)
        .filter(([key]) => key.length > 0)
    )

  const updateHeaderRow = (
    index: number,
    patch: Partial<{ key: string; value: string }>
  ): void => {
    const next = headerRows.map((row, rowIndex) =>
      rowIndex === index ? { ...row, ...patch } : row
    )
    setHeaderRows(next)
    updateField('headers', rowsToHeaders(next))
  }

  const addHeaderRow = (): void => {
    setHeaderRows((current) => [...current, { key: '', value: '' }])
  }

  const removeHeaderRow = (index: number): void => {
    const next = headerRows.filter((_, rowIndex) => rowIndex !== index)
    setHeaderRows(next)
    updateField('headers', rowsToHeaders(next))
  }

  const addModel = (model: ModelDef): void => {
    setDraft((current) => {
      if (!current) return current
      if (current.models.some((item) => item.id === model.id)) return current
      return { ...current, models: [...current.models, model] }
    })
  }

  const removeModel = (id: string): void => {
    const model = draft?.models.find((item) => item.id === id)
    if (!model) return

    requestConfirm({
      title: t('models.deleteModelTitle'),
      message: t('models.deleteModelMessage', { provider: draft?.name || t('models.currentProvider'), model: model.name }),
      confirmLabel: t('models.delete'),
      danger: true,
      onConfirm: () => {
        setDraft((current) =>
          current
            ? {
                ...current,
                models: current.models.filter((item) => item.id !== id)
              }
            : current
        )
      }
    })
  }

  const capabilityFromDetail = (
    detail: DiscoveredModel | undefined
  ): ModelDef['capability'] | undefined => {
    if (!detail) return undefined
    const output = detail.outputModalities ?? []
    if (output.includes('video')) return 'video.t2v'
    if (output.includes('audio')) return 'audio.tts'
    if (output.includes('image')) return 'image.t2i'
    if (output.includes('text')) return 'text.chat'
    return undefined
  }

  const addRemoteModel = (remoteModel: string): void => {
    const preset = findModelPresetByRemoteModel(remoteModel)
    const detail = remoteDetails.find((item) => item.id === remoteModel)
    const model: ModelDef = preset
      ? {
          id: remoteModelId(remoteModel),
          preset: preset.id,
          name: preset.name,
          remoteModel,
          capability: preset.capability,
          params: []
        }
      : {
          id: remoteModelId(remoteModel),
          name: detail?.name ?? remoteModel,
          remoteModel,
          capability:
            capabilityFromDetail(detail) ?? inferCapability(remoteModel),
          params: []
        }
    addModel(draft ? resolveDraftModel(draft, model) : model)
  }

  const addManualModel = (): void => {
    const value = manualModel.trim()
    if (!value) return
    addRemoteModel(value)
    setManualModel('')
  }

  const handleFetchModels = async (): Promise<void> => {
    if (!draft) return
    if (!draft.baseUrl.trim()) {
      setMessage({ ok: false, text: t('models.baseUrlRequired') })
      return
    }
    if (!draft.apiKey?.trim() && !draft.id) {
      setMessage({ ok: false, text: t('models.apiKeyRequired') })
      return
    }

    setFetching(true)
    setMessage(null)
    try {
      const result = await window.api.settings.fetchModels({
        id: draft.id,
        type: draft.type,
        baseUrl: draft.baseUrl,
        headers: draft.headers,
        apiKey: draft.apiKey,
        secretKey: draft.secretKey
      })
      setRemoteModels(result.models)
      setRemoteDetails(result.details ?? [])
      setMessage({ ok: result.ok, text: result.message })
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    } finally {
      setFetching(false)
    }
  }

  const setAuth = (type: string): void => {
    if (type === 'default') {
      updateField('auth', undefined)
      return
    }
    const auth: ProviderAuth =
      type === 'header'
        ? { type: 'header', header: 'x-api-key', prefix: '' }
        : type === 'query'
          ? { type: 'query', param: 'key', prefix: '' }
          : type === 'hmac-sha256'
            ? {
                type: 'hmac-sha256',
                header: 'X-Signature',
                timestampHeader: 'X-Timestamp',
                payload: '{{method}}\n{{path}}\n{{timestamp}}\n{{body}}',
                encoding: 'hex',
                secretField: 'secretKey'
              }
            : type === 'jwt-hs256'
              ? { type: 'jwt-hs256', ttlSeconds: 1800, secretField: 'secretKey' }
              : type === 'token-exchange'
                ? { type: 'token-exchange', tokenUrl: '', body: {} }
                : type === 'oauth2-client-credentials'
                  ? { type: 'oauth2-client-credentials', tokenUrl: '' }
                  : type === 'oauth2-refresh-token'
                    ? { type: 'oauth2-refresh-token', tokenUrl: '' }
                    : type === 'google-service-account'
                      ? { type: 'google-service-account', scope: '' }
                      : { type: 'bearer' }
    updateField('auth', auth)
  }

  const patchAuth = (patch: Record<string, unknown>): void => {
    if (!draft?.auth) return
    updateField('auth', { ...draft.auth, ...patch } as ProviderAuth)
  }

  const setDiscoveryFormat = (format: string): void => {
    if (format === 'default') {
      updateField('discovery', undefined)
      return
    }
    updateField('discovery', {
      ...(draft?.discovery ?? {}),
      format: format as ProviderDiscovery['format']
    })
  }

  const patchDiscovery = (patch: Partial<ProviderDiscovery>): void => {
    if (!draft?.discovery) return
    updateField('discovery', { ...draft.discovery, ...patch })
  }

  const patchRuntime = (patch: Partial<RuntimePolicy>): void => {
    const next: RuntimePolicy = { ...(draft?.runtime ?? {}), ...patch }
    for (const key of Object.keys(next) as Array<keyof RuntimePolicy>) {
      if (next[key] === undefined) delete next[key]
    }
    updateField('runtime', Object.keys(next).length > 0 ? next : undefined)
  }

  const parseOptionalInt = (value: string): number | undefined => {
    if (!value.trim()) return undefined
    const num = Number(value)
    return Number.isFinite(num) ? Math.floor(num) : undefined
  }

  const handleSave = async (): Promise<void> => {
    if (!draft) return
    if (!draft.name.trim() || !draft.baseUrl.trim()) {
      setMessage({ ok: false, text: t('models.nameRequired') })
      return
    }

    const firstProvider =
      providers.filter(
        (provider) =>
          !provider.id.startsWith('local:') &&
          !provider.id.startsWith('sidecar:')
      ).length === 0
    setBusy(true)
    setMessage(null)
    try {
      await save(draft)
      setConfig(await window.api.settings.modelsConfig())
      openDraft(null)
      setMessage({ ok: true, text: t('models.saved') })
      if (firstProvider) {
        showToast(t('models.firstProviderToast'))
      }
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    } finally {
      setBusy(false)
    }
  }

  const handleTest = async (): Promise<void> => {
    if (!draft) return
    setBusy(true)
    setMessage(null)
    try {
      const result = await test({
        id: draft.id,
        type: draft.type,
        baseUrl: draft.baseUrl,
        headers: draft.headers,
        apiKey: draft.apiKey,
        secretKey: draft.secretKey
      })
      setMessage({ ok: result.ok, text: result.message })
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = (id: string): void => {
    const provider = providers.find((item) => item.id === id)
    if (!provider) return

    requestConfirm({
      title: t('models.deleteProviderTitle'),
      message: t('models.deleteProviderMessage', { name: provider.name, count: provider.models.length }),
      confirmLabel: t('models.delete'),
      danger: true,
      onConfirm: async () => {
        setBusy(true)
        try {
          await remove(id)
          setConfig(await window.api.settings.modelsConfig())
        } finally {
          setBusy(false)
        }
      }
    })
  }

  const handleOpenModelsFile = async (): Promise<void> => {
    try {
      const file = await window.api.settings.openModelsFile()
      setConfig(await window.api.settings.modelsConfig())
      setMessage({ ok: true, text: t('models.fileOpened', { file }) })
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const handleReload = async (): Promise<void> => {
    try {
      await load()
      setConfig(await window.api.settings.modelsConfig())
      setMessage({ ok: true, text: t('models.reloaded') })
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const handleShareModelPreset = async (): Promise<void> => {
    if (!activeServerId) return
    try {
      const asset = await window.api.team.shareLibraryConfig(
        activeServerId,
        'model',
        'current'
      )
      showToast(t('models.sharedPreset', { name: asset.name }))
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const handleDownloadSkill = async (): Promise<void> => {    try {
      const result = await window.api.settings.downloadModelSkill()
      if (result.canceled || !result.path) return
      setSkillPath(result.path)
      setSkillDialogOpen(true)
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const skillPrompt = skillPath
    ? pt('settings.skillPrompt', { path: skillPath })
    : ''

  const copySkillPrompt = async (): Promise<void> => {
    try {
      await window.api.settings.copyText(skillPrompt)
      showToast(t('models.promptCopied'))
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const repairWithAgent = async (id: string): Promise<void> => {
    try {
      const result = await window.api.localAdapters.repairPrompt(id)
      useAgentStore.getState().setPendingDraft(result.prompt)
      useAgentStore.getState().open()
      useSettingsStore.getState().closePanel()
      showToast(t('models.repairPromptReady'))
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const handleApplyPending = async (): Promise<void> => {
    try {
      const result = await window.api.settings.applyPendingModels()
      if (!result.applied) {
        setMessage({ ok: false, text: result.message ?? t('models.applyFailed') })
        return
      }
      setPendingOpen(false)
      setPending(await window.api.settings.pendingModels())
      await load()
      setConfig(await window.api.settings.modelsConfig())
      showToast(t('models.appliedToast'))
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const handleDiscardPending = async (): Promise<void> => {
    try {
      await window.api.settings.discardPendingModels()
      setPendingOpen(false)
      setPending(await window.api.settings.pendingModels())
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const activePreset = draft
    ? PROVIDER_PRESETS.find(
        (preset) =>
          preset.baseUrl.replace(/\/+$/, '') ===
          draft.baseUrl.trim().replace(/\/+$/, '')
      )
    : undefined
  if (draft) {
    return (
      <div className="flex flex-col">
        <div className="sticky top-0 z-[8] -ml-2.5 mb-3.5 flex items-center gap-3 self-start">
          <IconButton
            label={t('models.backToList')}
            shape="circle"
            variant="secondary"
            size="sm"
            onClick={() => setDraft(null)}
          >
            <Icon name="chevron-left" size={16} />
          </IconButton>
          <div className="flex gap-3 text-[11px] text-fg-subtle">
            <span className="text-link">{t('models.stepConnect')}</span>
            <span className={draft.models.length > 0 ? 'text-link' : ''}>
              {t('models.stepModels')}
            </span>
            <span>{t('models.stepSave')}</span>
          </div>
        </div>

        <label className="mb-3.5 flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">{t('models.name')}</span>
          <Input
            value={draft.name}
            onChange={(event) => updateField('name', event.target.value)}
            placeholder={t('models.namePlaceholder')}
            className="!rounded-md border-border bg-surface-hover !px-2.5 !text-[13px] focus:border-border-strong"
          />
        </label>

        <label className="mb-3.5 flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">Base URL</span>
          <Input
            value={draft.baseUrl}
            onChange={(event) => updateField('baseUrl', event.target.value)}
            placeholder="https://api.example.com/v1"
            className="!rounded-md border-border bg-surface-hover !px-2.5 !text-[13px] focus:border-border-strong"
          />
        </label>

        <label className="mb-3.5 flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">
            {draft.type === 'kling' ? 'Access Key / API Key' : 'API Key'}
            {draft.id ? t('models.leaveEmpty') : ''}
          </span>
          <Input
            type="password"
            value={draft.apiKey ?? ''}
            onChange={(event) => updateField('apiKey', event.target.value)}
            placeholder={
              draft.type === 'kling' ? t('models.apiKeyPlaceholderKling') : 'sk-...'
            }
            className="!rounded-md border-border bg-surface-hover !px-2.5 !text-[13px] focus:border-border-strong"
          />
          {activePreset?.keyHelpUrl ? (
            <div className="text-[11px] leading-[1.6] text-fg-subtle">
              {t('models.keyHelp', { url: activePreset.keyHelpUrl })}
            </div>
          ) : null}
        </label>

        <label className="mb-3.5 flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">{pt('modelEditor.authLabel')}</span>
          <Select
            value={draft.auth?.type ?? 'default'}
            options={[
              { value: 'default', label: pt('modelEditor.authDefault') },
              { value: 'bearer', label: pt('modelEditor.authBearer') },
              { value: 'header', label: pt('modelEditor.authHeader') },
              { value: 'query', label: pt('modelEditor.authQuery') },
              { value: 'hmac-sha256', label: pt('modelEditor.authHmac') },
              { value: 'jwt-hs256', label: pt('modelEditor.authJwt') },
              { value: 'token-exchange', label: pt('modelEditor.authTokenExchange') },
              { value: 'oauth2-client-credentials', label: pt('modelEditor.authOAuth2Client') },
              { value: 'oauth2-refresh-token', label: pt('modelEditor.authOAuth2Refresh') },
              { value: 'google-service-account', label: pt('modelEditor.authGoogleServiceAccount') }
            ]}
            onChange={(next) => setAuth(next)}
          />
        </label>

        {draft.auth?.type === 'header' ? (
          <div className="mb-3.5 flex gap-2">
            <Input
              value={draft.auth.header}
              placeholder={pt('modelEditor.authHeaderName')}
              onChange={(event) => patchAuth({ header: event.target.value })}
            />
            <Input
              value={draft.auth.prefix ?? ''}
              placeholder={pt('modelEditor.authPrefix')}
              onChange={(event) => patchAuth({ prefix: event.target.value })}
            />
          </div>
        ) : null}
        {draft.auth?.type === 'query' ? (
          <div className="mb-3.5 flex gap-2">
            <Input
              value={draft.auth.param}
              placeholder={pt('modelEditor.authParamName')}
              onChange={(event) => patchAuth({ param: event.target.value })}
            />
            <Input
              value={draft.auth.prefix ?? ''}
              placeholder={pt('modelEditor.authPrefix')}
              onChange={(event) => patchAuth({ prefix: event.target.value })}
            />
          </div>
        ) : null}
        {draft.auth?.type === 'hmac-sha256' ? (
          <div className="mb-3.5 flex flex-col gap-2">
            <Input
              value={draft.auth.header ?? ''}
              placeholder={pt('modelEditor.authHeaderName')}
              onChange={(event) => patchAuth({ header: event.target.value })}
            />
            <Input
              value={draft.auth.timestampHeader ?? ''}
              placeholder={pt('modelEditor.authTimestampHeader')}
              onChange={(event) => patchAuth({ timestampHeader: event.target.value })}
            />
            <Input
              value={draft.auth.payload}
              placeholder={pt('modelEditor.authPayload')}
              onChange={(event) => patchAuth({ payload: event.target.value })}
            />
          </div>
        ) : null}
        {draft.auth?.type === 'jwt-hs256' ? (
          <div className="mb-3.5">
            <Input
              value={String(draft.auth.ttlSeconds ?? 1800)}
              placeholder="TTL (s)"
              onChange={(event) =>
                patchAuth({ ttlSeconds: parseOptionalInt(event.target.value) })
              }
            />
          </div>
        ) : null}
        {draft.auth?.type === 'token-exchange' ? (
          <div className="mb-3.5 flex flex-col gap-2">
            <Input
              value={draft.auth.tokenUrl}
              placeholder={pt('modelEditor.authTokenUrl')}
              onChange={(event) => patchAuth({ tokenUrl: event.target.value })}
            />
            <Input
              value={JSON.stringify(draft.auth.body)}
              placeholder={pt('modelEditor.authBodyJson')}
              onChange={(event) => {
                try {
                  const parsed = JSON.parse(event.target.value) as unknown
                  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                    patchAuth({ body: parsed as Record<string, unknown> })
                  }
                } catch {
                  // 保留上一条合法 JSON
                }
              }}
            />
          </div>
        ) : null}
        {draft.auth?.type === 'oauth2-client-credentials' ? (
          <div className="mb-3.5 flex flex-col gap-2">
            <Input
              value={draft.auth.tokenUrl}
              placeholder={pt('modelEditor.authTokenUrl')}
              onChange={(event) => patchAuth({ tokenUrl: event.target.value })}
            />
            <Input
              value={draft.auth.scope ?? ''}
              placeholder={pt('modelEditor.authScope')}
              onChange={(event) => patchAuth({ scope: event.target.value })}
            />
          </div>
        ) : null}
        {draft.auth?.type === 'oauth2-refresh-token' ? (
          <div className="mb-3.5 flex flex-col gap-2">
            <Input
              value={draft.auth.tokenUrl}
              placeholder={pt('modelEditor.authTokenUrl')}
              onChange={(event) => patchAuth({ tokenUrl: event.target.value })}
            />
            <Input
              value={draft.auth.scope ?? ''}
              placeholder={pt('modelEditor.authScope')}
              onChange={(event) => patchAuth({ scope: event.target.value })}
            />
          </div>
        ) : null}
        {draft.auth?.type === 'google-service-account' ? (
          <div className="mb-3.5 flex flex-col gap-2">
            <Input
              value={draft.auth.scope}
              placeholder={pt('modelEditor.authScope')}
              onChange={(event) => patchAuth({ scope: event.target.value })}
            />
            <Input
              value={draft.auth.tokenUrl ?? ''}
              placeholder={pt('modelEditor.authTokenUrl')}
              onChange={(event) => patchAuth({ tokenUrl: event.target.value })}
            />
          </div>
        ) : null}

        {draft.type === 'kling' ||
        draft.id === 'doubao-music' ||
        authNeedsSecret(draft.auth) ? (
          <label className="mb-3.5 flex flex-col gap-1.5">
            <span className="text-xs text-fg-muted">
              {t('models.secretKeyLabel')}
              {draft.id ? t('models.leaveEmpty') : ''}
            </span>
            <Input
              type="password"
              value={draft.secretKey ?? ''}
              onChange={(event) => updateField('secretKey', event.target.value)}
              placeholder={
                draft.type === 'kling'
                  ? t('models.klingSecretPlaceholder')
                  : 'SK...'
              }
            />
          </label>
        ) : null}

        <label className="mb-3.5 flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">{pt('modelEditor.discoveryLabel')}</span>
          <Select
            value={draft.discovery?.format ?? 'default'}
            options={[
              { value: 'default', label: pt('modelEditor.discoveryDefault') },
              ...DISCOVERY_FORMATS.map((format) => ({
                value: format,
                label:
                  format === 'openai'
                    ? pt('modelEditor.discoveryOpenAI')
                    : format === 'openrouter'
                      ? pt('modelEditor.discoveryOpenRouter')
                      : format === 'litellm'
                        ? pt('modelEditor.discoveryLiteLLM')
                        : pt('modelEditor.discoveryCustom')
              }))
            ]}
            onChange={(next) => setDiscoveryFormat(next)}
          />
        </label>
        {draft.discovery ? (
          <div className="mb-3.5 flex flex-col gap-2">
            <Input
              value={draft.discovery.path ?? ''}
              placeholder={pt('modelEditor.discoveryPath')}
              onChange={(event) => patchDiscovery({ path: event.target.value })}
            />
            {draft.discovery.format === 'custom' ? (
              <>
                <Input
                  value={draft.discovery.resultPath ?? ''}
                  placeholder={pt('modelEditor.discoveryResultPath')}
                  onChange={(event) =>
                    patchDiscovery({ resultPath: event.target.value })
                  }
                />
                <Input
                  value={draft.discovery.idPath ?? ''}
                  placeholder={pt('modelEditor.discoveryIdPath')}
                  onChange={(event) =>
                    patchDiscovery({ idPath: event.target.value })
                  }
                />
              </>
            ) : null}
          </div>
        ) : null}

        <div className="mb-3.5 flex flex-col gap-2">
          <Button
            type="button"
            variant="secondary"
            size="xs"
            className="self-start"
            onClick={() => setRuntimeOpen((open) => !open)}
          >
            {runtimeOpen ? pt('modelEditor.runtimeCollapse') : pt('modelEditor.runtimeExpand')}
          </Button>
          {runtimeOpen ? (
            <div className="flex flex-col gap-2">
              <Input
                type="number"
                value={String(draft.runtime?.timeoutMs ?? '')}
                placeholder={pt('modelEditor.runtimeTimeout')}
                onChange={(event) =>
                  patchRuntime({ timeoutMs: parseOptionalInt(event.target.value) })
                }
              />
              <Input
                type="number"
                value={String(draft.runtime?.headerTimeoutMs ?? '')}
                placeholder={pt('modelEditor.runtimeHeaderTimeout')}
                onChange={(event) =>
                  patchRuntime({
                    headerTimeoutMs: parseOptionalInt(event.target.value)
                  })
                }
              />
              <Input
                type="number"
                value={String(draft.runtime?.pollIntervalMs ?? '')}
                placeholder={pt('modelEditor.runtimePollInterval')}
                onChange={(event) =>
                  patchRuntime({
                    pollIntervalMs: parseOptionalInt(event.target.value)
                  })
                }
              />
              <Input
                type="number"
                value={String(draft.runtime?.pollMaxAttempts ?? '')}
                placeholder={pt('modelEditor.runtimePollMaxAttempts')}
                onChange={(event) =>
                  patchRuntime({
                    pollMaxAttempts: parseOptionalInt(event.target.value)
                  })
                }
              />
              <Input
                value={(draft.runtime?.retryDelaysMs ?? []).join(',')}
                placeholder={pt('modelEditor.runtimeRetryDelays')}
                onChange={(event) => {
                  const raw = event.target.value.trim()
                  if (!raw) {
                    patchRuntime({ retryDelaysMs: undefined })
                    return
                  }
                  const values = raw
                    .split(',')
                    .map((item) => parseOptionalInt(item))
                  if (values.every((item) => item !== undefined)) {
                    patchRuntime({
                      retryDelaysMs: values as number[]
                    })
                  }
                }}
              />
              <Input
                type="number"
                value={String(draft.runtime?.maxRetries ?? '')}
                placeholder={pt('modelEditor.runtimeMaxRetries')}
                onChange={(event) =>
                  patchRuntime({
                    maxRetries: parseOptionalInt(event.target.value)
                  })
                }
              />
            </div>
          ) : null}
        </div>

        <div className="mb-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-fg-muted">{t('models.customHeaders')}</span>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={addHeaderRow}
            >
              {t('models.addHeader')}
            </Button>
          </div>
          {headerRows.length === 0 ? (
            <div className="text-[11px] leading-[1.6] text-fg-subtle">
              {t('models.headerHint')}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {headerRows.map((row, index) => (
                <div className="flex items-center gap-1.5" key={index}>
                  <Input
                    value={row.key}
                    placeholder={t('models.headerName')}
                    onChange={(event) =>
                      updateHeaderRow(index, { key: event.target.value })
                    }
                    className="!h-8 min-w-0 flex-1 !rounded-md border-border-strong bg-surface-hover !px-2 !text-xs focus:border-border-selected"
                  />
                  <Input
                    value={row.value}
                    placeholder={t('models.headerValue')}
                    onChange={(event) =>
                      updateHeaderRow(index, { value: event.target.value })
                    }
                    className="!h-8 min-w-0 flex-1 !rounded-md border-border-strong bg-surface-hover !px-2 !text-xs focus:border-border-selected"
                  />
                  <IconButton
                    label={t('models.deleteHeader')}
                    size="sm"
                    onClick={() => removeHeaderRow(index)}
                  >
                    <Icon name="close" size={12} />
                  </IconButton>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mb-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-fg-muted">{t('models.modelsLabel')}</span>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => void handleFetchModels()}
              disabled={fetching || busy}
            >
              {fetching ? t('models.fetching') : t('models.fetchModels')}
            </Button>
          </div>
          <div className="flex flex-col gap-1.5">
            {draft.models.map((model) => (
              <div
                key={model.id}
                className="flex items-center justify-between gap-2 rounded-card border border-border px-2.5 py-2"
              >
                <div>
                  <div className="text-[13px] text-fg">{model.name}</div>
                  <div className="mt-0.5 text-[11px] text-fg-subtle">
                    {modelModeIds(model)
                      .slice(0, 3)
                      .map((id) => modelModeLabel(id))
                      .join(' · ') || capabilityText(model.capability)}{' '}
                    {t('models.input')}{' '}
                    {modelInputs(model)
                      .map((input) => mediaInputText(input))
                      .join('/')}{' '}
                    {t('models.interfaceId')}{model.remoteModel}
                    {modelOperations(model).length > 0
                      ? ` · ${t('models.operationLabel')} ${modelOperations(model)
                          .map(
                            (id) =>
                              VIDEO_OPERATIONS.find((op) => op.id === id)
                                ?.label ?? id
                          )
                          .join('/')}`
                      : ''}
                    {model.params.length > 0
                      ? ` · ${t('models.paramLabel')} ${model.params
                          .slice(0, 3)
                          .map((param) => param.label)
                          .join(' · ')}${model.params.length > 3 ? ` ${t('models.more')}` : ''}`
                      : ''}
                  </div>
                  <div className="mt-[5px] flex flex-wrap gap-1">
                    {model.features?.map((feature) => (
                      <span
                        className="rounded-full bg-surface px-1.5 py-px text-[10px] leading-4 text-fg-subtle"
                        key={feature}
                      >
                        {pt(FEATURE_LABEL[feature])}
                      </span>
                    ))}
                    <ModelGapBadge model={model} />
                    {findProtocolTemplate(model.protocol)?.status ? (
                      <span
                        className={`rounded-full px-1.5 py-px text-[10px] leading-4 ${
                          findProtocolTemplate(model.protocol)?.status ===
                          'requires-adapter'
                            ? 'border border-[color-mix(in_srgb,var(--danger)_40%,var(--border))] text-danger'
                            : findProtocolTemplate(model.protocol)?.status ===
                                'draft'
                              ? 'border border-border text-fg-muted'
                              : 'bg-surface text-fg-subtle'
                        }`}
                      >
                        {findProtocolTemplate(model.protocol)?.status === 'draft'
                          ? t('models.unverified')
                          : findProtocolTemplate(model.protocol)?.status ===
                              'requires-adapter'
                            ? t('models.needsAdapter')
                            : t('models.available')}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <IconButton
                    label={t('models.modelConfig')}
                    size="sm"
                    onClick={() => setConfigModel(model)}
                  >
                    <Icon name="settings" size={13} />
                  </IconButton>
                  <IconButton
                    label={t('models.deleteModel')}
                    size="sm"
                    onClick={() => removeModel(model.id)}
                  >
                    <Icon name="close" size={12} />
                  </IconButton>
                </div>
              </div>
            ))}
            {draft.models.length === 0 ? (
              <div className="p-2 text-xs text-fg-subtle">
                {t('models.emptyModels')}
              </div>
            ) : null}
          </div>

          <div className="flex gap-2">
            <Input
              value={manualModel}
              placeholder={t('models.manualPlaceholder')}
              onChange={(event) => setManualModel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addManualModel()
                }
              }}
              className="min-w-0 flex-1 !rounded-md border-border bg-surface-hover !px-2.5 !text-[13px] focus:border-border-strong"
            />
            <Button
              type="button"
              variant="secondary"
              size="xs"
              className="!px-4"
              onClick={addManualModel}
            >
              {t('models.add')}
            </Button>
          </div>

          {remoteModels.length > 0 ? (
            <div className="mt-0.5 flex max-h-[150px] flex-wrap gap-1.5 overflow-y-auto">
              {remoteModels.map((remote) => {
                const added = draft.models.some(
                  (model) => model.remoteModel === remote
                )
                return (
                  <Button
                    key={remote}
                    type="button"
                    variant="ghost"
                    size="xs"
                    className={`rounded-full border border-border px-2.5 text-xs ${
                      added
                        ? 'cursor-default text-fg-muted opacity-45'
                        : 'text-fg-muted hover:border-border-strong hover:text-fg'
                    }`}
                    disabled={added}
                    title={added ? t('models.added') : t('models.addModel', { model: remote })}
                    onClick={() => addRemoteModel(remote)}
                  >
                    {remote}
                    {remoteDetails.find((item) => item.id === remote)?.context
                      ? ` · ${Math.round(
                          (remoteDetails.find((item) => item.id === remote)?.context ?? 0) / 1000
                        )}k`
                      : ''}
                  </Button>
                )
              })}
            </div>
          ) : null}
        </div>

        {message ? (
          <div
            className={`mb-3 break-all rounded-md px-2.5 py-2 text-xs leading-[1.6] ${
              message.ok
                ? 'bg-success/10 text-success'
                : 'bg-danger/10 text-danger'
            }`}
          >
            {message.text}
          </div>
        ) : null}

        <div className="mt-2 flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => void handleTest()}
            disabled={busy}
          >
            {t('models.testConnection')}
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => void handleSave()}
            disabled={busy}
          >
            {t('models.save')}
          </Button>
        </div>

        <ModelConfigDialog
          model={configModel}
          onCancel={() => setConfigModel(null)}
          onSave={(value: ModelConfigValue) => {
            if (!configModel || !draft) return
            const nextDraft: ProviderInput = {
              ...draft,
              models: draft.models.map((item) =>
                item.id === configModel.id
                  ? applyModelConfigValue(item, value)
                  : item
              )
            }
            setDraft(nextDraft)
            setConfigModel(null)
            setMessage(null)

            if (!nextDraft.name.trim() || !nextDraft.baseUrl.trim()) {
              setMessage({
                ok: false,
                text: t('models.draftApplied')
              })
              return
            }

            // 模型弹窗的“保存配置”直接落盘，避免用户误以为只改草稿。
            void (async () => {
              try {
                const saved = await save(nextDraft)
                setDraft(toDraft(saved))
                setConfig(await window.api.settings.modelsConfig())
                showToast(t('models.written'))
              } catch (error) {
                setMessage({ ok: false, text: String(error) })
              }
            })()
          }}
        />
      </div>
    )
  }

  const editableProviders = providers.filter(
    (provider) =>
      !provider.id.startsWith('local:') &&
      !provider.id.startsWith('sidecar:')
  )

  return (
    <div className="flex flex-col">
      <SettingsTabs
        tabs={[
          { id: 'providers', label: t('tabs.providers') },
          { id: 'components', label: t('tabs.components') },
          { id: 'adapters', label: t('tabs.adapters') }
        ]}
        value={modelsTab}
        onChange={setModelsTab}
      />
      {modelsTab === 'providers' ? (
        <>
      {config ? (
        <div className="mb-3 rounded-card border border-border bg-surface-raised p-3">
          <div className="flex items-start justify-between gap-2.5">
            <div>
              <div className="mb-[3px] text-[13px] text-fg">
                {t('models.providerConfig')}
              </div>
              <div className="mt-[3px] text-[11px] text-fg-subtle">
                {t('models.providersCount', { count: config.providerCount })} ·{' '}
                {t('models.modelsCount', { count: config.modelCount })}
              </div>
            </div>
            <div className="flex shrink-0 gap-1.5">
              {activeServerId ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleShareModelPreset()}
                >
                  {t('models.sharePreset')}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleDownloadSkill()}
              >
                {t('models.downloadSkill')}
              </Button>
              <>
                <Button
                  ref={advancedRef}
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setAdvancedOpen((open) => !open)}
                >
                  {t('models.advanced')}
                </Button>
                <Popover
                  open={advancedOpen}
                  onClose={() => setAdvancedOpen(false)}
                  anchorRef={advancedRef}
                  align="end"
                  width={320}
                  className="!p-2.5"
                >
                  <div
                    className="break-all text-[11px] leading-[1.5] text-fg-subtle"
                    title={config.activeFile ?? ''}
                  >
                    {config.activeFile ?? t('models.configNotFound')}
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleReload()}
                    >
                      {t('models.reload')}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleOpenModelsFile()}
                    >
                      {t('models.openFile')}
                    </Button>
                  </div>
                </Popover>
              </>
            </div>
          </div>
          {pending?.exists ? (
            <div className="mt-2.5 flex items-center justify-between gap-2.5 rounded-card border border-[color-mix(in_srgb,var(--link)_35%,var(--border))] bg-[color-mix(in_srgb,var(--link)_8%,transparent)] px-3 py-2.5">
              <div>
                <div className="text-xs text-fg">{t('models.newConfig')}</div>
                <div className="mt-0.5 text-[11px] text-fg-subtle">
                  {t('models.providersCount', { count: pending.providers.length })} ·{' '}
                  {t('models.modelsCount', {
                    count: pending.providers.reduce(
                      (sum, provider) => sum + provider.models.length,
                      0
                    )
                  })}
                </div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPendingOpen(true)}
                >
                  {t('models.previewApply')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDiscardPending()}
                >
                  {t('models.ignore')}
                </Button>
              </div>
            </div>
          ) : null}
          {config.warnings.length > 0 ? (
            <div className="mt-2 break-all rounded-card border border-border bg-surface px-2.5 py-2 text-[11px] leading-[1.6] text-fg-muted">
              {config.warnings.map((warning, index) => (
                <div key={index}>{warning}</div>
              ))}
            </div>
          ) : null}
          {config.errors.length > 0 ? (
            <div className="mt-2 break-all rounded-card bg-danger/10 px-2.5 py-2 text-[11px] leading-[1.6] text-danger">
              {config.errors.map((error, index) => (
                <div key={index}>{error}</div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
        </>
      ) : null}

      <div>
        {modelsTab === 'providers' ? (
          <>
        {editableProviders.map((provider) => (
          <div
            key={provider.id}
            className="mb-2.5 flex items-start justify-between gap-2 rounded-card border border-border bg-surface-raised p-3"
          >
            <div>
              <div className="mb-1 text-[13px] text-fg">{provider.name}</div>
              <div className="break-all text-[11px] leading-[1.6] text-fg-subtle">
                {provider.baseUrl}
              </div>
              <div className="break-all text-[11px] leading-[1.6] text-fg-subtle">
                {t('models.modelsCount', { count: provider.models.length })} ·{' '}
                {t(provider.hasKey ? 'models.keySaved' : 'models.keyMissing')}
                {provider.hasSecret ? ` · ${t('models.secretSaved')}` : ''}
                {provider.type === 'kling' ? ` · ${t('models.kling')}` : ''}
              </div>
            </div>
            <div className="flex shrink-0 gap-0.5">
              <IconButton
                label={t('models.editProvider')}
                size="sm"
                onClick={() => openDraft(toDraft(provider))}
              >
                <Icon name="settings" size={14} />
              </IconButton>
              <IconButton
                label={t('models.deleteProvider')}
                size="sm"
                onClick={() => handleDelete(provider.id)}
                disabled={busy}
              >
                <Icon name="close" size={14} />
              </IconButton>
            </div>
          </div>
        ))}

        {editableProviders.length === 0 ? (
          <div className="rounded-card border border-border bg-surface-raised p-3.5">
            <div className="text-[13px] text-fg">
              {t('models.agentRecommended')}
            </div>
            <div className="mt-1 text-[11px] leading-[1.7] text-fg-subtle">
              {t('models.agentHint')}
            </div>
            <ol className="mt-2 list-decimal pl-[18px] text-[11px] leading-[1.8] text-fg-subtle">
              <li>{t('models.downloadSkill')}</li>
              <li>{t('models.skillStepSend')}</li>
              <li>{t('models.skillStepSave')}</li>
              <li>{t('models.skillStepReload')}</li>
            </ol>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void handleDownloadSkill()}
              >
                {t('models.downloadSkill')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void copySkillPrompt()}
                disabled={!skillPath}
              >
                {t('models.copyPrompt')}
              </Button>
            </div>
            <div className="mt-2 text-[10.5px] leading-[1.6] text-fg-subtle">
              {t('models.manualHint')}
            </div>
          </div>
        ) : null}
          </>
        ) : null}

        {modelsTab === 'adapters' ? (
          <>
        <div>
          <div className="mb-2 flex items-start justify-between gap-2">
            <div>
              <div className="text-[13px] text-fg">{t('models.localAdapters')}</div>
              <div className="mt-0.5 text-[11px] leading-[1.6] text-fg-subtle">
                {t('models.adapterHint')}
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void window.api.localAdapters.openDir()}
            >
              {t('models.openDir')}
            </Button>
          </div>

          {localAdapters.length === 0 ? (
            <div className="rounded-card border border-dashed border-border px-3 py-4 text-center text-[11px] leading-[1.8] text-fg-subtle">
              {t('models.adapterEmpty')}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {localAdapters.map((adapter) => (
                <div
                  key={adapter.id}
                  className="rounded-card border border-border bg-surface-raised p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13px] text-fg">{adapter.id}</span>
                        <span
                          className={`rounded-full px-1.5 py-px text-[10px] leading-4 ${
                            adapter.status === 'ready'
                              ? 'bg-[color-mix(in_srgb,var(--success)_12%,transparent)] text-success'
                              : adapter.status === 'error'
                                ? 'bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] text-danger'
                                : adapter.status === 'disabled'
                                  ? 'bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] text-danger'
                                  : 'bg-[color-mix(in_srgb,var(--warning)_12%,transparent)] text-warning'
                          }`}
                        >
                          {adapter.status === 'ready'
                            ? t('models.adapterLoaded')
                            : adapter.status === 'error'
                              ? t('models.adapterError')
                              : adapter.status === 'disabled'
                                ? t('models.adapterDisabled')
                                : t('models.adapterLoading')}
                        </span>
                        <span className="rounded-full bg-surface px-1.5 py-px text-[10px] leading-4 text-fg-subtle">
                          {t('models.localAdapters')}
                        </span>
                      </div>
                      <div className="mt-1 break-all text-[11px] leading-[1.6] text-fg-subtle">
                        v{adapter.version} · {t('models.modelsCount', { count: adapter.modelCount })} ·{' '}
                        {adapter.type === 'sidecar' ? t('models.sidecar') : t('models.localCode')}
                      </div>
                      <div className="mt-0.5 break-all text-[10px] leading-[1.5] text-fg-subtle">
                        {adapter.dir}
                      </div>
                      {adapter.error ? (
                        <div className="mt-1 break-all text-[11px] leading-[1.6] text-danger">
                          {adapter.error}
                        </div>
                      ) : null}
                      {adapter.capture && !adapter.capture.ready ? (
                        <div className="mt-1 break-all text-[10px] leading-[1.5] text-warning">
                          {t('models.adapterCaptureWarning', {
                            clients: adapter.capture.directClients.join(', ')
                          })}
                        </div>
                      ) : null}
                      {adapter.models.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {adapter.models.map((model) => (
                            <span
                              key={model.id}
                              className="rounded-full border border-border px-1.5 py-px text-[10px] leading-4 text-fg-muted"
                              title={`${model.id} · ${t('models.localAdapters')}`}
                            >
                              {model.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={() =>
                          void window.api.localAdapters.reload(adapter.id)
                        }
                      >
                        {t('models.reloadAdapter')}
                      </Button>
                      {adapter.status === 'error' ||
                      adapter.status === 'disabled' ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="xs"
                          title={t('models.repairHint')}
                          onClick={() => void repairWithAgent(adapter.id)}
                        >
                          {t('models.repairWithAgent')}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
          </>
        ) : null}

        {modelsTab === 'providers' ? (
          <>
        <div className="mt-[18px] flex flex-col gap-2">
          <div className="text-[11px] text-fg-subtle">{t('models.popularProviders')}</div>
          <div className="flex flex-wrap gap-1.5">
            {PROVIDER_PRESETS.filter((preset) =>
              HOT_PROVIDER_IDS.has(preset.id)
            ).map((preset) => (
              <Button
                key={preset.id}
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-full border border-border bg-surface-hover px-2.5 text-xs text-fg-muted hover:border-link hover:text-fg"
                title={preset.description}
                onClick={() => {
                  setMessage(null)
                  openDraft(emptyDraft(preset))
                }}
              >
                {preset.name}
              </Button>
            ))}
          </div>
          <details className="mt-0.5 text-[11px] text-fg-subtle">
            <summary className="cursor-pointer">{t('models.moreProviders')}</summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PROVIDER_PRESETS.filter(
                (preset) => !HOT_PROVIDER_IDS.has(preset.id)
              ).map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-full border border-border bg-surface-hover px-2.5 text-xs text-fg-muted hover:border-link hover:text-fg"
                  title={preset.description}
                  onClick={() => {
                    setMessage(null)
                    openDraft(emptyDraft(preset))
                  }}
                >
                  {preset.name}
                </Button>
              ))}
            </div>
          </details>
        </div>

        <Button
          type="button"
          variant="primary"
          className="mt-2 w-full"
          onClick={() => {
            setMessage(null)
            openDraft(emptyDraft())
          }}
        >
          {t('models.addProvider')}
        </Button>
          </>
        ) : null}
      </div>

      {modelsTab === 'components' ? <ComponentsSection /> : null}

      <Dialog
        open={pendingOpen}
        onClose={() => setPendingOpen(false)}
        title={t('models.previewConfig')}
        size="lg"
      >
        <div className="flex flex-col gap-2.5">
          {pending?.errors.length ? (
            <div className="break-all rounded-card bg-danger/10 px-2.5 py-2 text-[11px] leading-[1.6] text-danger">
              {pending.errors.map((error, index) => (
                <div key={index}>{error}</div>
              ))}
            </div>
          ) : null}
          {pending?.providers.map((provider) => (
            <div
              className="rounded-card border border-border bg-surface-hover p-2.5"
              key={provider.id}
            >
              <div className="text-[13px] text-fg">{provider.name}</div>
              <div className="mt-0.5 text-[11px] text-fg-subtle">
                {provider.baseUrl}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {provider.models.map((model) => (
                  <span
                    className="rounded-full bg-surface px-2 py-0.5 text-[11px] text-fg-muted"
                    key={model.id}
                  >
                    {model.name ?? model.id}
                    {model.modes?.length
                      ? ` · ${t('models.modesCount', { count: model.modes.length })}`
                      : ''}
                  </span>
                ))}
              </div>
            </div>
          ))}
          <div className="mt-1 flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handleDiscardPending()}
            >
              {t('models.ignore')}
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => void handleApplyPending()}
              disabled={Boolean(pending?.errors.length)}
            >
              {t('models.applyConfig')}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={skillDialogOpen}
        onClose={() => setSkillDialogOpen(false)}
        title={t('models.skillDownloaded')}
        size="md"
      >
        <div className="break-all rounded-card bg-surface-hover px-2.5 py-2 text-[11px] text-fg-muted">
          {skillPath}
        </div>
        <ol className="my-3 list-decimal pl-[18px] text-xs leading-[1.9] text-fg-muted">
          <li>
            {t('models.skillHint')}
          </li>
          <li>{t('models.skillStepPrompt')}</li>
          <li>{t('models.skillStepBack')}</li>
        </ol>
        <pre className="m-0 max-h-[180px] overflow-auto whitespace-pre-wrap break-words rounded-card bg-surface-hover px-3 py-2.5 font-[inherit] text-[11px] leading-[1.7] text-fg-muted">
          {skillPrompt}
        </pre>
        <div className="mt-3 flex justify-end">
          <Button
            type="button"
            variant="secondary"
            onClick={() => void copySkillPrompt()}
          >
            {t('models.copyPromptButton')}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}


function ModelGapBadge({ model }: { model: ModelDef }) {
  const { t } = useTranslation('settings')
  const gaps = effectiveCapabilities(model).gaps
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement>(null)

  if (gaps.length === 0) return null

  return (
    <>
      <Button
        ref={anchorRef}
        type="button"
        variant="ghost"
        size="none"
        className="rounded-full border border-[color-mix(in_srgb,var(--danger)_40%,var(--border))] px-1.5 py-px !text-[10px] !font-normal leading-4 text-danger hover:!bg-[color-mix(in_srgb,var(--danger)_8%,transparent)]"
        onClick={() => setOpen((value) => !value)}
      >
        {t('modelGap.capabilitiesMissing', { count: gaps.length })}
      </Button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        width={380}
        ariaLabel={t('modelGap.tooltip')}
      >
        <div className="flex flex-col gap-2">
          <div className="text-xs font-medium text-fg">
            {t('modelGap.capabilityUnavailable')}
          </div>
          {gaps.map((gap) => (
            <div
              key={`${gap.kind}-${gap.value}`}
              className="rounded-md bg-surface-hover px-2.5 py-2"
            >
              <div className="text-[11px] leading-[1.6] text-fg-muted">
                {gap.message}
              </div>
              <div className="mt-1 text-[10.5px] leading-[1.5] text-fg-subtle">
                {t('modelGap.hint')}
              </div>
            </div>
          ))}
        </div>
      </Popover>
    </>
  )
}

