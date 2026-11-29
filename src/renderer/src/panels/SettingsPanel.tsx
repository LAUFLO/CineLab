import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CAPABILITY_LABEL,
  MEDIA_INPUT_LABEL,
  modelInputs,
  modelModeIds,
  modelOperations,
  type ModelDef,
  type ModelFeature,
  type ProviderConfig,
  type ProviderInput
} from '@shared/provider-schema'
import { MODEL_MODE_LABEL } from '@shared/model-modes'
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
import type { UpdateStatus } from '@shared/update'
import type { LocalAdapterStatus } from '@shared/local-adapter'
import { COMMUNITY } from '@shared/community'
import { BrandIcon, BrandWordmark } from '../components/Brand'
import { Icon, type IconName } from '../components/Icon'

import { useSettingsStore } from '../stores/settings'
import { useComponentsStore } from '../stores/components'
import { useLibraryStore } from '../stores/library'
import { useUIStore } from '../stores/ui'
import { useUpdateStore } from '../stores/update'
import { ComponentsSection } from './ComponentsSection'
import { GeneralSettingsSection } from './GeneralSettingsSection'
import { CloudStorageSettingsSection } from './CloudStorageSettingsSection'
import { LibraryMigrateDialog } from './LibraryMigrateDialog'
import type { LibraryMigrateTarget } from './LibraryMigrateDialog'
import { SkillsSection } from './SkillsSection'
import { McpSettingsSection } from './McpSettingsSection'
import { ShortcutsSettingsSection } from './ShortcutsSettingsSection'

import { ModelConfigDialog } from '../canvas/nodes/ModelConfigDialog'
import type { ModelConfigValue } from '../canvas/nodes/ModelConfigDialog'
import {
  MARKDOWN_CONTENT_CLASS,
  renderMarkdown
} from '../canvas/nodes/text-markdown'
import {
  Button,
  Dialog,
  IconButton,
  Input,
  Popover,
  Select,
  WindowDragStrip
} from '../components/ui'

type SectionId =
  | 'general'
  | 'appearance'
  | 'generation'
  | 'models'
  | 'skills'
  | 'mcp'
  | 'storage'
  | 'shortcuts'
  | 'about'
  /** 旧深链接别名，打开时映射到新分区 */
  | 'library'
  | 'components'
  | 'objectPresets'

interface SectionDef {
  id: SectionId
  label: string
  icon: IconName
}

const FEATURE_LABEL: Record<ModelFeature, string> = {
  sequential: '组图',
  layer: '图层',
  ocr: 'OCR',
  rgba: '透明',
  audio: '音频',
  'last-frame': '尾帧',
  'multi-shot': '多镜头',
  mask: '蒙版'
}

const SECTIONS: SectionDef[] = [
  { id: 'general', label: '通用', icon: 'settings' },
  { id: 'appearance', label: '外观与画布', icon: 'sun' },
  { id: 'generation', label: '创作与生成', icon: 'image' },
  { id: 'models', label: '模型与运行时', icon: 'robot' },
  { id: 'skills', label: '技能', icon: 'sparkles' },
  { id: 'mcp', label: 'MCP', icon: 'link' },
  { id: 'storage', label: '资产与存储', icon: 'library' },
  { id: 'shortcuts', label: '快捷键', icon: 'help' },
  { id: 'about', label: '关于与更新', icon: 'logo' }
]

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

function emptyDraft(preset?: ProviderPreset): ProviderInput {
  return {
    name: preset?.name ?? '',
    type: preset?.type ?? 'openai-compat',
    baseUrl: preset?.baseUrl ?? 'https://api.openai.com/v1',
    headers: {},
    apiKey: '',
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
    models: provider.models
  }
}

function inferCapability(remoteModel: string): ModelDef['capability'] {
  const value = remoteModel.toLowerCase()
  if (/(tts|audio|music|speech|voice)/.test(value)) return 'audio.tts'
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

function ModelsSection() {
  const providers = useSettingsStore((state) => state.providers)
  const load = useSettingsStore((state) => state.load)
  const save = useSettingsStore((state) => state.save)
  const remove = useSettingsStore((state) => state.remove)
  const test = useSettingsStore((state) => state.test)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const showToast = useUIStore((state) => state.showToast)

  const [draft, setDraft] = useState<ProviderInput | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null
  )
  const [config, setConfig] = useState<ModelsConfigStatus | null>(null)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const advancedRef = useRef<HTMLButtonElement>(null)
  const [remoteModels, setRemoteModels] = useState<string[]>([])
  const [fetching, setFetching] = useState(false)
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
      title: '删除模型',
      message: `确定从「${draft?.name || '当前供应商'}」移除「${model.name}」吗？保存后生效。`,
      confirmLabel: '删除',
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

  const addRemoteModel = (remoteModel: string): void => {
    const model: ModelDef = {
      id: remoteModelId(remoteModel),
      name: remoteModel,
      remoteModel,
      capability: inferCapability(remoteModel),
      params: []
    }
    addModel(model)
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
      setMessage({ ok: false, text: '请先填写 Base URL' })
      return
    }
    if (!draft.apiKey?.trim() && !draft.id) {
      setMessage({ ok: false, text: '请先填写 API Key' })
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
      setMessage({ ok: result.ok, text: result.message })
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    } finally {
      setFetching(false)
    }
  }

  const handleSave = async (): Promise<void> => {
    if (!draft) return
    if (!draft.name.trim() || !draft.baseUrl.trim()) {
      setMessage({ ok: false, text: '名称和 Base URL 不能为空' })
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
      setMessage({ ok: true, text: '已保存' })
      if (firstProvider) {
        showToast('模型配置完成，回到画布开始创作')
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
      title: '删除供应商',
      message: `确定删除「${provider.name}」吗？该供应商下的 ${provider.models.length} 个模型会一起移除，此操作不可撤销。`,
      confirmLabel: '删除',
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
      setMessage({ ok: true, text: `已打开 ${file}` })
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const handleReload = async (): Promise<void> => {
    try {
      await load()
      setConfig(await window.api.settings.modelsConfig())
      setMessage({ ok: true, text: '已重新加载模型配置' })
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const handleDownloadSkill = async (): Promise<void> => {
    try {
      const result = await window.api.settings.downloadModelSkill()
      if (result.canceled || !result.path) return
      setSkillPath(result.path)
      setSkillDialogOpen(true)
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const skillPrompt = skillPath
    ? `读取这份 SKILL.md：${skillPath}\n按里面的规则帮我在 CineLab 中配置模型。官方文档：https://github.com/LAUFLO/CineLab/blob/main/docs/models.md\n如果无法直接写文件，请输出完整的 models.json 内容，并告诉我改了哪些模型、来源和需要确认的项。`
    : ''

  const copySkillPrompt = async (): Promise<void> => {
    try {
      await window.api.settings.copyText(skillPrompt)
      showToast('提示词已复制')
    } catch (error) {
      setMessage({ ok: false, text: String(error) })
    }
  }

  const handleApplyPending = async (): Promise<void> => {
    try {
      const result = await window.api.settings.applyPendingModels()
      if (!result.applied) {
        setMessage({ ok: false, text: result.message ?? '应用失败' })
        return
      }
      setPendingOpen(false)
      setPending(await window.api.settings.pendingModels())
      await load()
      setConfig(await window.api.settings.modelsConfig())
      showToast('模型配置已应用')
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
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="sticky top-0 z-[8] -ml-2.5 mb-3.5 self-start rounded-md bg-surface px-2.5 py-1.5 text-xs text-fg-muted hover:text-fg"
          onClick={() => setDraft(null)}
        >
          ← 返回列表
        </Button>

        <div className="-mt-1 mb-3 flex gap-3 text-[11px] text-fg-subtle">
          <span className="text-link">1 连接</span>
          <span className={draft.models.length > 0 ? 'text-link' : ''}>
            2 选模型
          </span>
          <span>3 保存</span>
        </div>

        <label className="mb-3.5 flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">名称</span>
          <Input
            value={draft.name}
            onChange={(event) => updateField('name', event.target.value)}
            placeholder="例如：我的中转站"
            className="!h-[34px] !rounded-md border-border bg-surface-hover !px-2.5 !text-[13px] focus:border-border-strong"
          />
        </label>

        <label className="mb-3.5 flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">类型</span>
          <Select
            value={draft.type ?? 'openai-compat'}
            options={[
              { value: 'openai-compat', label: 'OpenAI 兼容' },
              { value: 'kling', label: '可灵' }
            ]}
            onChange={(next) => updateField('type', next)}
            disabled={Boolean(draft.id)}
          />
        </label>

        <label className="mb-3.5 flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">Base URL</span>
          <Input
            value={draft.baseUrl}
            onChange={(event) => updateField('baseUrl', event.target.value)}
            placeholder="https://api.example.com/v1"
            className="!h-[34px] !rounded-md border-border bg-surface-hover !px-2.5 !text-[13px] focus:border-border-strong"
          />
        </label>

        <label className="mb-3.5 flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">
            {draft.type === 'kling' ? 'Access Key / API Key' : 'API Key'}
            {draft.id ? '（留空则不修改）' : ''}
          </span>
          <Input
            type="password"
            value={draft.apiKey ?? ''}
            onChange={(event) => updateField('apiKey', event.target.value)}
            placeholder={
              draft.type === 'kling' ? 'Access Key 或 API Key' : 'sk-...'
            }
            className="!h-[34px] !rounded-md border-border bg-surface-hover !px-2.5 !text-[13px] focus:border-border-strong"
          />
          {activePreset?.keyHelpUrl ? (
            <div className="text-[11px] leading-[1.6] text-fg-subtle">
              Key 获取地址：{activePreset.keyHelpUrl}
            </div>
          ) : null}
        </label>

        {draft.type === 'kling' ? (
          <label className="mb-3.5 flex flex-col gap-1.5">
            <span className="text-xs text-fg-muted">
              Secret Key（填了则生成 JWT，留空使用 API Key）
              {draft.id ? '（留空则不修改）' : ''}
            </span>
            <Input
              type="password"
              value={draft.secretKey ?? ''}
              onChange={(event) => updateField('secretKey', event.target.value)}
              placeholder="可灵 Secret Key"
              className="!h-[34px] !rounded-md border-border bg-surface-hover !px-2.5 !text-[13px] focus:border-border-strong"
            />
          </label>
        ) : null}

        <div className="mb-3.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-fg-muted">自定义请求头</span>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={addHeaderRow}
            >
              + 添加
            </Button>
          </div>
          {headerRows.length === 0 ? (
            <div className="text-[11px] leading-[1.6] text-fg-subtle">
              可选。部分服务需要固定请求头；值支持 {'${ENV_NAME}'} 环境变量。
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {headerRows.map((row, index) => (
                <div className="flex items-center gap-1.5" key={index}>
                  <Input
                    value={row.key}
                    placeholder="Header 名称"
                    onChange={(event) =>
                      updateHeaderRow(index, { key: event.target.value })
                    }
                    className="!h-8 min-w-0 flex-1 !rounded-md border-border-strong bg-surface-hover !px-2 !text-xs focus:border-border-selected"
                  />
                  <Input
                    value={row.value}
                    placeholder="值，支持 ${ENV_NAME}"
                    onChange={(event) =>
                      updateHeaderRow(index, { value: event.target.value })
                    }
                    className="!h-8 min-w-0 flex-1 !rounded-md border-border-strong bg-surface-hover !px-2 !text-xs focus:border-border-selected"
                  />
                  <IconButton
                    label="删除请求头"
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
            <span className="text-xs text-fg-muted">模型</span>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => void handleFetchModels()}
              disabled={fetching || busy}
            >
              {fetching ? '获取中…' : '获取模型列表'}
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
                      .map((id) => MODEL_MODE_LABEL[id])
                      .join(' · ') || CAPABILITY_LABEL[model.capability]}{' '}
                    · 输入{' '}
                    {modelInputs(model)
                      .map((input) => MEDIA_INPUT_LABEL[input])
                      .join('/')}{' '}
                    · 接口 ID：{model.remoteModel}
                    {modelOperations(model).length > 0
                      ? ` · 操作 ${modelOperations(model)
                          .map(
                            (id) =>
                              VIDEO_OPERATIONS.find((op) => op.id === id)
                                ?.label ?? id
                          )
                          .join('/')}`
                      : ''}
                    {model.params.length > 0
                      ? ` · 参数 ${model.params
                          .slice(0, 3)
                          .map((param) => param.label)
                          .join(' · ')}${model.params.length > 3 ? ' 等' : ''}`
                      : ''}
                  </div>
                  <div className="mt-[5px] flex flex-wrap gap-1">
                    {model.features?.map((feature) => (
                      <span
                        className="rounded-full bg-surface px-1.5 py-px text-[10px] leading-4 text-fg-subtle"
                        key={feature}
                      >
                        {FEATURE_LABEL[feature]}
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
                          ? '未验证'
                          : findProtocolTemplate(model.protocol)?.status ===
                              'requires-adapter'
                            ? '需适配'
                            : '可用'}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <IconButton
                    label="模型配置"
                    size="sm"
                    onClick={() => setConfigModel(model)}
                  >
                    <Icon name="settings" size={13} />
                  </IconButton>
                  <IconButton
                    label="删除模型"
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
                还没有添加模型。填好 Key 后点「获取模型列表」，或手动输入模型 ID 添加。
              </div>
            ) : null}
          </div>

          <div className="flex gap-2">
            <Input
              value={manualModel}
              placeholder="没有想要的模型？手动输入模型 ID"
              onChange={(event) => setManualModel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addManualModel()
                }
              }}
              className="!h-[34px] min-w-0 flex-1 !rounded-md border-border bg-surface-hover !px-2.5 !text-[13px] focus:border-border-strong"
            />
            <Button
              type="button"
              variant="secondary"
              size="xs"
              className="!h-[34px] !px-4"
              onClick={addManualModel}
            >
              添加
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
                    size="none"
                    className={`h-[26px] rounded-full border border-border px-2.5 text-xs ${
                      added
                        ? 'cursor-default text-fg-muted opacity-45'
                        : 'text-fg-muted hover:border-border-strong hover:text-fg'
                    }`}
                    disabled={added}
                    title={added ? '已添加' : `添加 ${remote}`}
                    onClick={() => addRemoteModel(remote)}
                  >
                    {remote}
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
                ? 'bg-[rgba(34,197,94,0.08)] text-success'
                : 'bg-[rgba(239,68,68,0.08)] text-danger'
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
            测试连接
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => void handleSave()}
            disabled={busy}
          >
            保存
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
                item.id === configModel.id ? { ...item, ...value } : item
              )
            }
            setDraft(nextDraft)
            setConfigModel(null)
            setMessage(null)

            if (!nextDraft.name.trim() || !nextDraft.baseUrl.trim()) {
              setMessage({
                ok: false,
                text: '模型已应用到草稿；填写供应商名称和 Base URL 后再保存'
              })
              return
            }

            // 模型弹窗的“保存配置”直接落盘，避免用户误以为只改草稿。
            void (async () => {
              try {
                const saved = await save(nextDraft)
                setDraft(toDraft(saved))
                setConfig(await window.api.settings.modelsConfig())
                showToast('模型配置已写入 models.json')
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
      {config ? (
        <div className="mb-3 rounded-card border border-border bg-surface-raised p-3">
          <div className="flex items-start justify-between gap-2.5">
            <div>
              <div className="mb-[3px] text-[13px] text-fg">
                模型供应商配置
              </div>
              <div className="mt-[3px] text-[11px] text-fg-subtle">
                {config.providerCount} 个供应商 · {config.modelCount} 个模型
              </div>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleDownloadSkill()}
              >
                下载配置 Skill
              </Button>
              <>
                <Button
                  ref={advancedRef}
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setAdvancedOpen((open) => !open)}
                >
                  高级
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
                    {config.activeFile ?? '未找到配置文件'}
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleReload()}
                    >
                      重新加载
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleOpenModelsFile()}
                    >
                      打开文件
                    </Button>
                  </div>
                </Popover>
              </>
            </div>
          </div>
          {pending?.exists ? (
            <div className="mt-2.5 flex items-center justify-between gap-2.5 rounded-card border border-[color-mix(in_srgb,var(--link)_35%,var(--border))] bg-[color-mix(in_srgb,var(--link)_8%,transparent)] px-3 py-2.5">
              <div>
                <div className="text-xs text-fg">发现新的模型配置</div>
                <div className="mt-0.5 text-[11px] text-fg-subtle">
                  {pending.providers.length} 个供应商 ·{' '}
                  {pending.providers.reduce(
                    (sum, provider) => sum + provider.models.length,
                    0
                  )}{' '}
                  个模型
                </div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPendingOpen(true)}
                >
                  预览并应用
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleDiscardPending()}
                >
                  忽略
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
            <div className="mt-2 break-all rounded-card bg-[rgba(239,68,68,0.08)] px-2.5 py-2 text-[11px] leading-[1.6] text-danger">
              {config.errors.map((error, index) => (
                <div key={index}>{error}</div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div>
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
                {provider.models.length} 个模型 ·{' '}
                {provider.hasKey ? 'Key 已保存' : '未设置 Key'}
                {provider.hasSecret ? ' · Secret 已保存' : ''}
                {provider.type === 'kling' ? ' · 可灵' : ''}
              </div>
            </div>
            <div className="flex shrink-0 gap-0.5">
              <IconButton
                label="编辑供应商"
                size="sm"
                onClick={() => openDraft(toDraft(provider))}
              >
                <Icon name="settings" size={14} />
              </IconButton>
              <IconButton
                label="删除供应商"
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
              推荐：用外部 Agent 配置模型
            </div>
            <div className="mt-1 text-[11px] leading-[1.7] text-fg-subtle">
              下载「模型配置 Skill」，交给 WorkBuddy、ChatGPT、豆包、Claude
              等能读取本地文件或粘贴文档的工具，按 Skill 规则生成配置。
            </div>
            <ol className="mt-2 list-decimal pl-[18px] text-[11px] leading-[1.8] text-fg-subtle">
              <li>下载配置 Skill</li>
              <li>把 SKILL.md 发给外部 Agent</li>
              <li>按 Agent 的说明保存 models.json</li>
              <li>回到这里点「重新加载」或应用新配置</li>
            </ol>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void handleDownloadSkill()}
              >
                下载配置 Skill
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void copySkillPrompt()}
                disabled={!skillPath}
              >
                复制配置指令
              </Button>
            </div>
            <div className="mt-2 text-[10.5px] leading-[1.6] text-fg-subtle">
              也可以继续在下方手动添加供应商和模型。
            </div>
          </div>
        ) : null}

        <div className="mt-5 border-t border-border pt-4">
          <div className="mb-2 flex items-start justify-between gap-2">
            <div>
              <div className="text-[13px] text-fg">本地适配器</div>
              <div className="mt-0.5 text-[11px] leading-[1.6] text-fg-subtle">
                放到适配器目录后自动加载，完全信任本地代码。
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void window.api.localAdapters.openDir()}
            >
              打开目录
            </Button>
          </div>

          {localAdapters.length === 0 ? (
            <div className="rounded-card border border-dashed border-border px-3 py-4 text-center text-[11px] leading-[1.8] text-fg-subtle">
              还没有本地适配器。创建目录并放入 manifest.json、models.json、
              adapter.ts 后会自动加载。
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
                                : 'bg-[color-mix(in_srgb,var(--warning)_12%,transparent)] text-warning'
                          }`}
                        >
                          {adapter.status === 'ready'
                            ? '已加载'
                            : adapter.status === 'error'
                              ? '错误'
                              : '加载中'}
                        </span>
                        <span className="rounded-full bg-surface px-1.5 py-px text-[10px] leading-4 text-fg-subtle">
                          本地适配器
                        </span>
                      </div>
                      <div className="mt-1 break-all text-[11px] leading-[1.6] text-fg-subtle">
                        v{adapter.version} · {adapter.modelCount} 个模型 ·{' '}
                        {adapter.type === 'sidecar' ? 'Sidecar' : '本地代码'}
                      </div>
                      <div className="mt-0.5 break-all text-[10px] leading-[1.5] text-fg-subtle">
                        {adapter.dir}
                      </div>
                      {adapter.error ? (
                        <div className="mt-1 break-all text-[11px] leading-[1.6] text-danger">
                          {adapter.error}
                        </div>
                      ) : null}
                      {adapter.models.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {adapter.models.map((model) => (
                            <span
                              key={model.id}
                              className="rounded-full border border-border px-1.5 py-px text-[10px] leading-4 text-fg-muted"
                              title={`${model.id} · 本地适配器`}
                            >
                              {model.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      className="shrink-0"
                      onClick={() =>
                        void window.api.localAdapters.reload(adapter.id)
                      }
                    >
                      重载
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-[18px] flex flex-col gap-2">
          <div className="text-[11px] text-fg-subtle">热门供应商</div>
          <div className="flex flex-wrap gap-1.5">
            {PROVIDER_PRESETS.filter((preset) =>
              HOT_PROVIDER_IDS.has(preset.id)
            ).map((preset) => (
              <Button
                key={preset.id}
                type="button"
                variant="ghost"
                size="none"
                className="h-7 rounded-full border border-border bg-surface-hover px-2.5 text-xs text-fg-muted hover:border-link hover:text-fg"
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
            <summary className="cursor-pointer">更多供应商</summary>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PROVIDER_PRESETS.filter(
                (preset) => !HOT_PROVIDER_IDS.has(preset.id)
              ).map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  variant="ghost"
                  size="none"
                  className="h-7 rounded-full border border-border bg-surface-hover px-2.5 text-xs text-fg-muted hover:border-link hover:text-fg"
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
          + 添加供应商
        </Button>
      </div>

      <div className="mt-5">
        <ComponentsSection />
      </div>

      <div className="mt-5">
        <GeneralSettingsSection part="modelsRuntime" />
      </div>

      <Dialog
        open={pendingOpen}
        onClose={() => setPendingOpen(false)}
        title="预览新的模型配置"
        size="lg"
      >
        <div className="flex flex-col gap-2.5">
          {pending?.errors.length ? (
            <div className="break-all rounded-card bg-[rgba(239,68,68,0.08)] px-2.5 py-2 text-[11px] leading-[1.6] text-danger">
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
                      ? ` · ${model.modes.length} 个模式`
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
              忽略
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => void handleApplyPending()}
              disabled={Boolean(pending?.errors.length)}
            >
              应用配置
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={skillDialogOpen}
        onClose={() => setSkillDialogOpen(false)}
        title="配置 Skill 已下载"
        size="md"
      >
        <div className="break-all rounded-card bg-surface-hover px-2.5 py-2 text-[11px] text-fg-muted">
          {skillPath}
        </div>
        <ol className="my-3 list-decimal pl-[18px] text-xs leading-[1.9] text-fg-muted">
          <li>
            把文件交给任意 AI Agent（OpenCode / Claude Code / Cursor /
            ChatGPT）。
          </li>
          <li>附上下面的提示词，让 Agent 读文档并生成配置。</li>
          <li>回到 CineLab，模型配置会自动校验并应用。</li>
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
            复制提示词
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

function LibrarySection() {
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
      <div className="mb-3 text-[13px] font-semibold text-fg">全局资产库</div>
      <p className="mt-2 text-xs leading-[1.7] text-fg-subtle">
        所有项目共用这个文件夹。删除项目不会删除资产库，图片、视频和提示词模板都可以跨项目使用。
        更改位置时可以选择把现有内容一起迁移，迁移完成后旧目录会移入回收站。
      </p>

      <div className="mt-3.5 overflow-hidden rounded-card border border-border bg-surface-raised px-3 py-2.5">
        <code className="block overflow-hidden text-ellipsis whitespace-nowrap text-[11.5px] text-fg-muted">
          {root || '加载中…'}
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
          选择文件夹
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void revealRoot()}
        >
          打开目录
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setMigrateTarget({ kind: 'default' })}
          disabled={isDefault}
        >
          恢复默认
        </Button>
      </div>

      <LibraryMigrateDialog
        target={migrateTarget}
        onClose={() => setMigrateTarget(null)}
      />

      <p className="mt-2 text-xs leading-[1.7] text-fg-subtle">
        默认路径是「文档 / CineLab
        Assets」。可以直接在资源管理器里整理文件夹和文件，应用以磁盘内容为准。
      </p>
    </div>
  )
}

function AppearanceSection() {
  const [mode, setMode] = useState<'light' | 'dark' | 'system'>(() => {
    const saved = localStorage.getItem('cinelab.theme.v1')
    return saved === 'light' || saved === 'dark' || saved === 'system'
      ? saved
      : 'system'
  })

  const apply = (next: 'light' | 'dark' | 'system'): void => {
    setMode(next)
    localStorage.setItem('cinelab.theme.v1', next)

    const resolved =
      next === 'system'
        ? window.matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'dark'
        : next

    document.documentElement.dataset.theme = resolved
    void window.api.app.setTheme(next)
  }

  return (
    <div className="flex flex-col">
      <div className="mb-3 text-[13px] font-semibold text-fg">主题</div>
      <div className="flex flex-col gap-2">
        {[
          { id: 'dark', label: '深色', hint: '默认主题' },
          { id: 'light', label: '浅色', hint: '明亮环境使用' },
          { id: 'system', label: '跟随系统', hint: '随系统外观切换' }
        ].map((option) => (
          <Button
            key={option.id}
            type="button"
            variant="ghost"
            size="none"
            className={`flex-col !items-start gap-[3px] rounded-card border bg-surface-raised px-3.5 py-3 !text-left hover:border-border-strong ${
              mode === option.id ? 'border-border-selected' : 'border-border'
            }`}
            onClick={() => apply(option.id as 'light' | 'dark' | 'system')}
          >
            <span className="text-[13px] text-fg">{option.label}</span>
            <span className="text-[11px] text-fg-subtle">{option.hint}</span>
          </Button>
        ))}
      </div>
    </div>
  )
}

function updateLabel(status: UpdateStatus | null): string {
  if (!status) return '正在读取更新状态…'
  switch (status.state) {
    case 'checking':
      return '正在检查更新…'
    case 'not-available':
      return '已是最新版本'
    case 'available':
      return `发现新版本 ${status.latestVersion ?? ''}`
    case 'downloading':
      return `正在下载 ${status.percent ?? 0}%`
    case 'downloaded':
      return `新版本 ${status.latestVersion ?? ''} 已下载`
    case 'error':
      return status.error ?? '检查更新失败'
    case 'unsupported':
      return '当前构建不支持自动更新'
    default:
      return '尚未检查更新'
  }
}

function releaseNotesUrl(version?: string): string {
  return version
    ? `https://github.com/LAUFLO/CineLab/releases/tag/v${version}`
    : 'https://github.com/LAUFLO/CineLab/releases'
}

function UpdateNotes({
  notes,
  version,
  releaseDate
}: {
  notes?: string
  version?: string
  releaseDate?: string
}) {
  const html = useMemo(() => (notes ? renderMarkdown(notes) : ''), [notes])
  const date = releaseDate ? new Date(releaseDate) : null
  const dateLabel =
    date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString() : ''

  return (
    <div className="mt-2.5 rounded-md border border-divider bg-surface p-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[11px] font-medium text-fg">
          更新内容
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
            void window.api.app.openExternal(releaseNotesUrl(version))
          }}
        >
          完整日志
        </Button>
      </div>
      {notes?.trim() ? (
        <div
          className={`mt-1.5 max-h-[220px] overflow-y-auto text-fg-muted ${MARKDOWN_CONTENT_CLASS}`}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <div className="mt-1.5 text-[11px] leading-relaxed text-fg-subtle">
          本次更新未提供说明。
        </div>
      )}
      {dateLabel ? (
        <div className="mt-1.5 text-[10px] text-fg-subtle">
          发布 {dateLabel}
        </div>
      ) : null}
    </div>
  )
}

function ModelGapBadge({ model }: { model: ModelDef }) {
  const gaps = effectiveCapabilities(model).gaps
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLButtonElement>(null)

  if (gaps.length === 0) return null

  const onlyParams = gaps.every((gap) => gap.kind === 'param')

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
        {onlyParams
          ? `${gaps.length} 个参数不会生效`
          : `${gaps.length} 项能力未实现`}
      </Button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        width={380}
        ariaLabel="模型配置提示"
      >
        <div className="flex flex-col gap-2">
          <div className="text-xs font-medium text-fg">
            {onlyParams ? '以下参数不会生效' : '以下能力当前不可用'}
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
                {gap.kind === 'param'
                  ? '生成时不会传给接口。可在模型配置里删除该参数，或等待适配器支持。'
                  : '模型声明与适配器实现不一致，保存时可能被拦截。'}
              </div>
            </div>
          ))}
        </div>
      </Popover>
    </>
  )
}

function AboutSection() {
  const [version, setVersion] = useState('—')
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

  return (
    <div className="flex flex-col">
      <div className="flex flex-col items-center text-center">
        <BrandWordmark height={40} className="mb-4" />
        <p className="mb-5 mt-0 max-w-[380px] text-xs leading-[1.8] text-fg-subtle">
          本地 AI 创作无限画布。模型完全自定义，数据存在你自己的硬盘上。
        </p>
        <div className="inline-grid grid-cols-[auto_auto] items-center gap-x-3 gap-y-1.5 text-left text-xs text-fg-muted">
          <span className="text-fg-subtle">版本</span>
          <code className="font-[inherit] text-fg">{version}</code>
          <span className="text-fg-subtle">仓库</span>
          <code className="font-[inherit] text-fg">github.com/LAUFLO/CineLab</code>
          <span className="text-fg-subtle">协议</span>
          <code className="font-[inherit] text-fg">MIT</code>
          <span className="flex h-[34px] items-center text-fg-subtle">日志</span>
          <div className="flex h-[34px] items-center">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void window.api.app.openLogs()}
            >
              打开日志目录
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-6">
        <GeneralSettingsSection part="about" />
      </div>

      <div className="rounded-card border border-border bg-surface-raised p-3.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] text-fg">软件更新</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!canCheck || busy}
            onClick={() => void check()}
          >
            {status?.state === 'checking' ? '检查中…' : '检查更新'}
          </Button>
        </div>
        <div
          className={`mt-2 text-xs leading-relaxed ${
            status?.state === 'error' ? 'text-danger' : 'text-fg-muted'
          }`}
        >
          {updateLabel(status)}
        </div>
        {status?.state === 'error' && status.fallback ? (
          <div className="mt-2.5 flex flex-col items-start gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void openFallback()}
            >
              {status.fallback.kind === 'releases-page'
                ? '打开发布页'
                : '用浏览器下载'}
            </Button>
            <span className="text-[11px] leading-relaxed text-fg-subtle">
              {status.fallback.kind === 'installer'
                ? `${status.fallback.fileName ?? '安装包'} · ${
                    status.fallback.source === 'github'
                      ? 'GitHub 直连'
                      : `经 ${status.fallback.source}`
                  } · 下载后请核对 SHA256SUMS.txt`
                : '在浏览器里选择对应平台的安装包'}
            </span>
          </div>
        ) : null}
        {status?.state === 'downloading' ? (
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-hover">
            <div
              className="h-full bg-accent transition-[width] duration-[160ms]"
              style={{ width: `${status.percent ?? 0}%` }}
            />
          </div>
        ) : null}
        {status?.state === 'available' ? (
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="mt-2.5"
            onClick={() => void download()}
          >
            下载更新
          </Button>
        ) : null}
        {status?.state === 'downloaded' ? (
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="mt-2.5"
            onClick={() => void install()}
          >
            重启并安装
          </Button>
        ) : null}
        {status?.state === 'available' || status?.state === 'downloaded' ? (
          <UpdateNotes
            notes={status.releaseNotes}
            version={status.latestVersion}
            releaseDate={status.releaseDate}
          />
        ) : null}
      </div>

      <div className="mt-5 rounded-card border border-border bg-surface-raised p-3.5">
        <div className="text-[13px] text-fg">官方社群</div>
        <div className="mt-1 text-[11px] leading-[1.6] text-fg-subtle">
          配置模型、使用问题或创作交流，欢迎加入官方群。
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="flex flex-col gap-2 rounded-card border border-border bg-surface px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-fg">QQ 群</span>
              <span className="text-[10px] tabular-nums text-fg-subtle">
                {COMMUNITY.qqGroup.number}
              </span>
            </div>
            <div className="flex gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  void window.api.settings
                    .copyText(COMMUNITY.qqGroup.number)
                    .then(() => showToast('QQ 群号已复制'))
                }}
              >
                复制群号
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  void window.api.app.openExternal(COMMUNITY.qqGroup.url)
                }}
              >
                打开群链接
              </Button>
            </div>
          </div>
          <div className="flex flex-col gap-2 rounded-card border border-border bg-surface px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-fg">飞书交流群</span>
              <span className="text-[10px] text-fg-subtle">邀请链接</span>
            </div>
            <div className="flex gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  void window.api.app.openExternal(COMMUNITY.feishuGroup.url)
                }}
              >
                打开飞书群
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  void window.api.settings
                    .copyText(COMMUNITY.feishuGroup.url)
                    .then(() => showToast('飞书群链接已复制'))
                }}
              >
                复制链接
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function SettingsPanel() {
  const open = useSettingsStore((state) => state.panelOpen)
  const close = useSettingsStore((state) => state.closePanel)
  const [active, setActive] = useState<SectionId>('general')
  const panelSection = useSettingsStore((state) => state.panelSection)
  const updateCount = useComponentsStore((state) => state.updateCount)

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

  if (!open) return null

  return (
    <div
      data-shortcut-block
      className="fixed inset-0 z-[90] flex items-center justify-center bg-overlay backdrop-blur-[2px] [-webkit-app-region:no-drag]"
      onPointerDown={close}
    >
      <WindowDragStrip />
      <div
        className="flex h-[660px] max-h-[calc(100vh-80px)] w-[920px] max-w-[calc(100vw-48px)] flex-col overflow-hidden rounded-panel border border-border bg-surface-raised shadow-float [-webkit-app-region:no-drag]"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="flex h-14 shrink-0 items-center justify-between pl-5 pr-4 text-[15px] font-semibold">
          <span>设置</span>
          <IconButton label="关闭" size="sm" onClick={close}>
            <Icon name="close" size={14} />
          </IconButton>
        </header>

        <div className="flex min-h-0 flex-1">
          <nav className="flex w-[200px] shrink-0 flex-col gap-0.5 border-r border-divider bg-[color-mix(in_srgb,var(--surface-raised)_60%,transparent)] px-2 py-3">
            {SECTIONS.map((section) => (
              <Button
                key={section.id}
                type="button"
                variant="ghost"
                size="none"
                className={`h-9 !justify-start gap-[9px] rounded-card px-2.5 text-[13px] !font-normal ${
                  active === section.id
                    ? 'bg-surface-raised text-fg shadow-[inset_0_0_0_1px_var(--border)]'
                    : ''
                }`}
                onClick={() => setActive(section.id)}
              >
                {section.id === 'about' ? (
                  <BrandIcon size={15} />
                ) : (
                  <Icon name={section.icon} size={15} />
                )}
                <span>{section.label}</span>
                {section.id === 'models' && updateCount > 0 ? (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" />
                ) : null}
              </Button>
            ))}
          </nav>

          <div className="min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-6 py-5">
            {active === 'general' ? (
              <GeneralSettingsSection part="general" />
            ) : null}
            {active === 'appearance' ? (
              <>
                <AppearanceSection />
                <div className="mt-5">
                  <GeneralSettingsSection part="appearance" />
                </div>
              </>
            ) : null}
            {active === 'generation' ? (
              <GeneralSettingsSection part="generation" />
            ) : null}
            {active === 'models' ? <ModelsSection /> : null}
            {active === 'skills' ? <SkillsSection /> : null}
            {active === 'mcp' ? <McpSettingsSection /> : null}
            {active === 'storage' ? (
              <>
                <LibrarySection />
                <div className="mt-5">
                  <CloudStorageSettingsSection />
                </div>
                <div className="mt-5">
                  <GeneralSettingsSection part="storage" />
                </div>
              </>
            ) : null}
            {active === 'shortcuts' ? <ShortcutsSettingsSection /> : null}
            {active === 'about' ? <AboutSection /> : null}
          </div>
        </div>
      </div>
    </div>
  )
}
