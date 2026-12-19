import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

const mc = i18n.getFixedT(null, 'canvas-model-config') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string
const ct = i18n.getFixedT(null, 'content') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string
import type { TFunction } from 'i18next'
import {
  MEDIA_INPUTS,
  findModelPreset,
  capabilityText,
  inferModelInputs,
  mediaInputText,
  modelInputs,
  modelModeConfigs,
  modelOperations,
  optionLabelText,
  paramDescriptionText,
  paramGroupText,
  paramLabelText,
  type MediaInput,
  type ModelDef,
  type ModelFeature,
  type ParamDef,
  type ParamOption
} from '@shared/provider-schema'
import {
  MODEL_MODE_DEFINITIONS,
  getModelModeDefinition,
  modelModeLabel,
  slotLabelText,
  type ModelModeConfig,
  type ModelModeId
} from '@shared/model-modes'
import {
  VIDEO_OPERATIONS,
  type VideoOperationId
} from '@shared/operation-schema'
import { paramTemplatesFor, type ParamTemplate } from '@shared/param-presets'
import {
  migrateParamKeys,
  resolveParamWireField
} from '@shared/param-wire-paths'
import { isForbiddenParamPath, parseParamPath } from '@shared/param-path'
import {
  hasLegacyKeyframeVariables,
  LEGACY_KEYFRAME_VARIABLE_WARNING,
  type HttpTemplate
} from '@shared/http-template'
import { diffPresetUpgrade } from './preset-diff'
import {
  fromExtraBodyRows,
  toExtraBodyRows,
  type ExtraBodyRow
} from './model-advanced-form'
import {
  deriveProfileOverride
} from './model-profile-form'
import { ModelAdvancedOverrides } from '../ModelAdvancedOverrides'
import { Icon } from '../../components/Icon'
import type { ModelConfigValue } from './model-config-save'
export type { ModelConfigValue } from './model-config-save'
import {
  Button,
  DIALOG_PANEL,
  Dialog,
  Input,
  Select,
  cn
} from '../../components/ui'

interface ModelConfigDialogProps {
  model: ModelDef | null
  onCancel: () => void
  onSave: (value: ModelConfigValue) => void
}

type ParamRow = ParamDef

function typeLabel(type: ParamDef['type'], t: TFunction<'canvas-model-config'>): string {
  return t(
    type === 'select'
      ? 'modelConfig.typeSelect'
      : type === 'number'
        ? 'modelConfig.typeNumber'
        : type === 'text'
          ? 'modelConfig.typeText'
          : 'modelConfig.typeBoolean'
  )
}

function typeHint(type: ParamDef['type'], t: TFunction<'canvas-model-config'>): string {
  return t(
    type === 'select'
      ? 'modelConfig.typeHintSelect'
      : type === 'number'
        ? 'modelConfig.typeHintNumber'
        : type === 'text'
          ? 'modelConfig.typeHintText'
          : 'modelConfig.typeHintBoolean'
  )
}

function cloneDef(def: ParamDef): ParamRow {
  const row = structuredClone(def)
  // 预设里的文案带 content key；打开对话框时按当前语言落到文本，
  // 用户改过的内容作为模型配置保存，不再跟随界面语言。
  row.label = paramLabelText(def)
  if (def.group) row.group = paramGroupText(def)
  if (def.description) row.description = paramDescriptionText(def)
  if (def.options) {
    row.options = def.options.map((option) => ({
      value: option.value,
      label: optionLabelText(option)
    }))
  }
  delete row.labelKey
  delete row.groupKey
  delete row.descriptionKey
  return row
}

/** 从常用参数添加时，与名称相同的分组直接省略，由参数面板回退到名称。 */
function templateRow(def: ParamDef): ParamRow {
  const row = cloneDef(def)
  if (row.group?.trim() === row.label.trim()) delete row.group
  return row
}

function optionSummary(def: ParamDef): string {
  if (def.type === 'select') {
    return mc('modelConfig.optionCount', { count: def.options?.length ?? 0 })
  }
  if (def.type === 'number') {
    return mc('modelConfig.defaultLabel', { value: def.defaultValue ?? '—' })
  }
  if (def.type === 'boolean') {
    return def.defaultValue
      ? mc('modelConfig.defaultBooleanOn')
      : mc('modelConfig.defaultBooleanOff')
  }
  return mc('modelConfig.defaultLabel', {
    value: def.defaultValue || mc('modelConfig.defaultEmpty')
  })
}

function chipSummary(def: ParamDef): string {
  if (def.type === 'select') {
    return mc('modelConfig.fieldsCount', { count: def.options?.length ?? 0 })
  }
  if (def.type === 'boolean') {
    return def.defaultValue
      ? mc('modelConfig.defaultOnShort')
      : mc('modelConfig.defaultOffShort')
  }
  return mc('modelConfig.defaultLabel', { value: def.defaultValue ?? '—' })
}

/** 时长统一用滑条：旧的固定秒数下拉自动转成数值范围 */
function normalizeParam(def: ParamDef): ParamRow {
  const row = cloneDef(def)
  // 几何参数在没有显式配置时默认允许自定义；配置页的复选框要反映这个实际行为，
  // 否则会出现「未勾选但 Prompt Bar 仍可自定义」。
  if (
    row.allowCustom === undefined &&
    ['ratio', 'aspect_ratio', 'size', 'resolution'].includes(row.key)
  ) {
    row.allowCustom = true
  }
  // 旧配置里的默认标签，统一为更明确的「最大输出 token」
  if (row.key === 'max_tokens' && row.label === '最大 token') {
    row.label = '最大输出 token'
  }
  const isDuration = row.key === 'duration' || row.legacyKey === 'duration'
  if (!isDuration || row.type !== 'select') return row

  const values = (row.options ?? [])
    .map((option) => Number(option.value))
    .filter((value) => Number.isFinite(value))
  if (values.length < 2) return row

  const min = Math.min(...values)
  const max = Math.max(...values)
  const current = Number(row.defaultValue)

  return {
    ...row,
    type: 'number',
    options: undefined,
    defaultValue: Number.isFinite(current)
      ? Math.min(max, Math.max(min, current))
      : min,
    min,
    max
  }
}

/** 视频操作必须依赖视频输入，旧配置或预设不一致时自动补齐 */
function withVideoInput(
  inputs: MediaInput[],
  operations: VideoOperationId[]
): MediaInput[] {
  if (operations.length === 0 || inputs.includes('video')) return inputs
  return [...inputs, 'video']
}

export function ModelConfigDialog({
  model,
  onCancel,
  onSave
}: ModelConfigDialogProps) {
  const { t } = useTranslation('canvas-model-config')
  const [rows, setRows] = useState<ParamRow[]>([])
  const [inputs, setInputs] = useState<MediaInput[]>([])
  const [operations, setOperations] = useState<VideoOperationId[]>([])
  const [modes, setModes] = useState<ModelModeConfig[]>([])
  const [features, setFeatures] = useState<ModelFeature[]>([])
  const [operationNotice, setOperationNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [templatesOpen, setTemplatesOpen] = useState(true)
  const [openRow, setOpenRow] = useState<number | null>(null)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [extraBodyText, setExtraBodyText] = useState('')
  const [extraBodyMode, setExtraBodyMode] = useState<'rows' | 'json'>('rows')
  const [extraBodyRows, setExtraBodyRows] = useState<ExtraBodyRow[]>([])
  const [omitBodyTags, setOmitBodyTags] = useState<string[]>([])
  const [omitBodyInput, setOmitBodyInput] = useState('')
  const [templateText, setTemplateText] = useState('')
  const [capabilitiesOpen, setCapabilitiesOpen] = useState(true)
  const [detachPreset, setDetachPreset] = useState(false)
  const [presetDiffOpen, setPresetDiffOpen] = useState(false)

  useEffect(() => {
    if (!model) {
      setRows([])
      setInputs([])
      setOperations([])
      setModes([])
      setFeatures([])
      setExtraBodyText('')
      setExtraBodyMode('rows')
      setExtraBodyRows([])
      setOmitBodyTags([])
      setOmitBodyInput('')
      setTemplateText('')
      return
    }
    setError(null)
    setOperationNotice(null)
    setRows(migrateParamKeys(model, model.params).map(normalizeParam))
    const initialOperations = modelOperations(model)
    setInputs(withVideoInput(modelInputs(model), initialOperations))
    setOperations(initialOperations)
    setModes(modelModeConfigs(model))
    setFeatures(model.features ?? [])
    setTemplatesOpen(true)
    setOpenRow(null)
    setAdvancedOpen(false)
    setExtraBodyText(
      model.extraBody ? JSON.stringify(model.extraBody, null, 2) : ''
    )
    setExtraBodyMode('rows')
    setExtraBodyRows(toExtraBodyRows(model.extraBody))
    setOmitBodyTags(model.omitBody ? [...model.omitBody] : [])
    setOmitBodyInput('')
    setTemplateText(
      model.template ? JSON.stringify(model.template, null, 2) : ''
    )
    setCapabilitiesOpen(!model.preset)
    setDetachPreset(false)
    setPresetDiffOpen(false)
  }, [model])

  // 常用参数模板只带语义 key，按当前模型的 wire 规则映射成最终字段名；
  // 由模型自动计算的 control 参数不提供添加。
  const templates = useMemo(() => {
    if (!model) return [] as ParamTemplate[]
    return paramTemplatesFor(model.capability)
      .map((template) => {
        const field = resolveParamWireField(model, template.def.key)
        return {
          ...template,
          def: {
            ...template.def,
            key: field.key,
            ...(field.transport ? { transport: field.transport } : {})
          }
        }
      })
      .filter((template) => template.def.transport !== 'control')
  }, [model?.capability, model?.remoteModel, model?.protocol])
  const existingKeys = useMemo(
    () => new Set(rows.map((row) => row.key.trim()).filter(Boolean)),
    [rows]
  )
  const addedCount = templates.filter((template) =>
    existingKeys.has(template.def.key)
  ).length

  if (!model) return null

  const modeSectionVisible =
    model.capability.startsWith('image') || model.capability.startsWith('video')
  const modeOutput = model.capability.startsWith('video')
    ? 'video'
    : model.capability.startsWith('image')
      ? 'image'
      : null
  const availableModes = MODEL_MODE_DEFINITIONS.filter(
    (definition) =>
      definition.output === modeOutput &&
      !modes.some((mode) => mode.id === definition.id)
  )
  const preset = findModelPreset(model.preset)
  const showRequestSettings =
    model.adapter === 'http-template' || Boolean(model.template)
  const currentModel: ModelDef = {
    ...model,
    params: rows,
    inputs,
    operations,
    modes,
    features
  }

  const restorePreset = (): void => {
    if (!preset) return
    setError(null)
    setOperationNotice(t('modelConfig.resetPresetNotice'))
    setRows(preset.params.map(normalizeParam))
    const presetOperations = modelOperations(preset)
    setInputs(withVideoInput(modelInputs(preset), presetOperations))
    setOperations(presetOperations)
    setModes(modelModeConfigs(preset))
    setFeatures(preset.features ?? [])
    setTemplatesOpen(true)
    setOpenRow(null)
    setExtraBodyText(
      preset.extraBody ? JSON.stringify(preset.extraBody, null, 2) : ''
    )
    setExtraBodyMode('rows')
    setExtraBodyRows(toExtraBodyRows(preset.extraBody))
    setOmitBodyTags(preset.omitBody ? [...preset.omitBody] : [])
    setOmitBodyInput('')
    setTemplateText(
      preset.template ? JSON.stringify(preset.template, null, 2) : ''
    )
    setDetachPreset(false)
  }

  const presetDiff = preset
    ? diffPresetUpgrade(currentModel, preset, undefined)
    : null

  const switchExtraBodyMode = (next: 'rows' | 'json'): void => {
    if (next === extraBodyMode) return
    setError(null)

    if (next === 'json') {
      try {
        const value = fromExtraBodyRows(extraBodyRows)
        setExtraBodyText(value ? JSON.stringify(value, null, 2) : '')
        setExtraBodyMode('json')
      } catch (advancedError) {
        setError(
          t('modelConfig.requestExtNotJson', {
            message:
              advancedError instanceof Error
                ? advancedError.message
                : String(advancedError)
          })
        )
      }
      return
    }

    try {
      const parsed = extraBodyText.trim() ? JSON.parse(extraBodyText) : {}
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(t('modelConfig.jsonMustBeObject'))
      }
      setExtraBodyRows(toExtraBodyRows(parsed as Record<string, unknown>))
      setExtraBodyMode('rows')
    } catch (advancedError) {
      setError(
        t('modelConfig.jsonInvalid', {
          message:
            advancedError instanceof Error
              ? advancedError.message
              : String(advancedError)
        })
      )
    }
  }

  const addExtraBodyRow = (): void => {
    setError(null)
    setExtraBodyRows((current) => [
      ...current,
      { key: '', value: '', type: 'text' }
    ])
  }

  const updateExtraBodyRow = (
    index: number,
    patch: Partial<ExtraBodyRow>
  ): void => {
    setError(null)
    setExtraBodyRows((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row
      )
    )
  }

  const removeExtraBodyRow = (index: number): void => {
    setError(null)
    setExtraBodyRows((current) =>
      current.filter((_, rowIndex) => rowIndex !== index)
    )
  }

  const addOmitTag = (): void => {
    const value = omitBodyInput.trim()
    if (!value) return
    setOmitBodyTags((current) =>
      current.includes(value) ? current : [...current, value]
    )
    setOmitBodyInput('')
  }

  const removeOmitTag = (tag: string): void => {
    setOmitBodyTags((current) => current.filter((item) => item !== tag))
  }

  const formatTemplate = (): void => {
    try {
      const parsed = JSON.parse(templateText) as unknown
      setTemplateText(JSON.stringify(parsed, null, 2))
      setError(null)
    } catch (advancedError) {
      setError(
        t('modelConfig.jsonInvalid', {
          message:
            advancedError instanceof Error
              ? advancedError.message
              : String(advancedError)
        })
      )
    }
  }

  const toggleInput = (input: MediaInput): void => {
    if (input === 'text') return
    setOperationNotice(null)
    if (input === 'video' && inputs.includes('video')) {
      if (operations.length > 0) {
        setOperations([])
        setOperationNotice(t('modelConfig.videoInputClosed'))
      }
      setInputs((current) => current.filter((item) => item !== input))
      return
    }
    setInputs((current) =>
      current.includes(input)
        ? current.filter((item) => item !== input)
        : [...current, input]
    )
  }

  const toggleMode = (modeId: ModelModeId): void => {
    setError(null)
    const exists = modes.some((mode) => mode.id === modeId)

    if (exists && modes.length === 1) {
      setError(t('modelConfig.atLeastOneMode'))
      return
    }

    const next = exists
      ? modes.filter((mode) => mode.id !== modeId)
      : [...modes, { id: modeId }]
    setModes(next)

    if (exists && modeId === 'i2i') {
      setFeatures((current) => current.filter((item) => item !== 'mask'))
    }

    const nextInputs = inferModelInputs({
      capability: model.capability,
      remoteModel: model.remoteModel,
      adapter: model.adapter,
      template: model.template,
      modes: next
    })
    setInputs(withVideoInput(nextInputs, operations))
  }

  const toggleMask = (): void => {
    setError(null)
    setFeatures((current) =>
      current.includes('mask')
        ? current.filter((item) => item !== 'mask')
        : [...current, 'mask']
    )
  }

  const updateRow = (index: number, patch: Partial<ParamRow>): void => {
    setError(null)
    setRows((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row
      )
    )
  }

  const addTemplate = (template: ParamTemplate): void => {
    if (existingKeys.has(template.def.key)) return
    setError(null)
    setOpenRow(rows.length)
    setRows((current) => [...current, templateRow(template.def)])
  }

  const addAllTemplates = (): void => {
    const missing = templates.filter(
      (template) => !existingKeys.has(template.def.key)
    )
    if (missing.length === 0) return
    setError(null)
    setOpenRow(rows.length)
    setRows((current) => [
      ...current,
      ...missing.map((template) => templateRow(template.def))
    ])
  }

  const addCustom = (): void => {
    const index = rows.length + 1
    setError(null)
    setOpenRow(rows.length)
    setRows((current) => [
      ...current,
      {
        key: `param_${index}`,
        label: t('modelConfig.customParam'),
        type: 'text',
        defaultValue: '',
        origin: 'user'
      }
    ])
  }

  const removeRow = (index: number): void => {
    setError(null)
    setOpenRow(null)
    setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))
  }

  const changeType = (index: number, type: ParamDef['type']): void => {
    const row = rows[index]
    if (!row) return

    if (type === 'select') {
      const options =
        row.options && row.options.length > 0
          ? row.options
          : [{ value: 'value', label: t('modelConfig.option', { index: 1 }) }]
      updateRow(index, {
        type,
        options,
        defaultValue: options[0]?.value,
        allowCustom:
          row.allowCustom ?? ['size', 'ratio', 'resolution'].includes(row.key)
      })
      return
    }

    updateRow(index, {
      type,
      options: undefined,
      defaultValue:
        type === 'number'
          ? Number(row.defaultValue ?? 1) || 1
          : type === 'boolean'
            ? Boolean(row.defaultValue)
            : String(row.defaultValue ?? '')
    })
  }

  const convertDurationToRange = (index: number): void => {
    const row = rows[index]
    if (!row) return

    const values = (row.options ?? [])
      .map((option) => Number(option.value))
      .filter((value) => Number.isFinite(value))

    if (values.length < 2) {
      setError(t('modelConfig.durationSliderHint'))
      return
    }

    const min = Math.min(...values)
    const max = Math.max(...values)
    const current = Number(row.defaultValue)
    const defaultValue = Number.isFinite(current)
      ? Math.min(max, Math.max(min, current))
      : min

    updateRow(index, {
      type: 'number',
      options: undefined,
      defaultValue,
      min,
      max,
      allowCustom: false,
      group: row.group?.trim() || t('modelConfig.durationGroup')
    })
  }

  const updateOption = (
    rowIndex: number,
    optionIndex: number,
    patch: Partial<ParamOption>
  ): void => {
    setError(null)
    setRows((current) =>
      current.map((row, index) => {
        if (index !== rowIndex) return row
        const options = (row.options ?? []).map((option, currentIndex) =>
          currentIndex === optionIndex ? { ...option, ...patch } : option
        )
        return { ...row, options }
      })
    )
  }

  const addOption = (rowIndex: number): void => {
    setError(null)
    setRows((current) =>
      current.map((row, index) => {
        if (index !== rowIndex) return row
        const options = [
          ...(row.options ?? []),
          {
            value: `value_${(row.options?.length ?? 0) + 1}`,
            label: t('modelConfig.option', {
                  index: (row.options?.length ?? 0) + 2
                })
          }
        ]
        return { ...row, options }
      })
    )
  }

  const removeOption = (rowIndex: number, optionIndex: number): void => {
    setError(null)
    setRows((current) =>
      current.map((row, index) => {
        if (index !== rowIndex) return row
        const options = (row.options ?? []).filter(
          (_, currentIndex) => currentIndex !== optionIndex
        )
        const defaultValue = options.some(
          (option) => String(option.value) === String(row.defaultValue)
        )
          ? row.defaultValue
          : options[0]?.value
        return { ...row, options, defaultValue }
      })
    )
  }

  const submit = (): void => {
    const problems: string[] = []
    const seen = new Set<string>()

    const params: ParamDef[] = []

    rows.forEach((row, index) => {
      const key = row.key.trim()
      const wirePath = (row.wirePath ?? '').trim() || key
      const label = row.label.trim()
      const position = t('modelConfig.paramPosition', { index: index + 1 })

      if (!label) problems.push(t('modelConfig.paramMissingName', { position }))
      if (!wirePath) problems.push(t('modelConfig.paramMissingKey', { position }))
      if (
        wirePath &&
        (!parseParamPath(wirePath) || isForbiddenParamPath(wirePath))
      ) {
        problems.push(t('modelConfig.paramInvalidKey', { key: wirePath }))
      }
      if (wirePath && seen.has(wirePath)) {
        problems.push(t('modelConfig.paramDuplicateKey', { key: wirePath }))
      }
      if (wirePath) seen.add(wirePath)

      let options: ParamOption[] | undefined
      let defaultValue = row.defaultValue

      if (row.type === 'select') {
        options = (row.options ?? [])
          .map((option) => ({
            value: option.value.trim(),
            label: option.label.trim()
          }))
          .filter((option) => option.value || option.label)

        if (options.length === 0) {
          problems.push(t('modelConfig.paramNeedOption', { position }))
        } else if (options.some((option) => !option.value)) {
          problems.push(t('modelConfig.optionMissingValue', { position }))
        } else if (options.some((option) => !option.label)) {
          problems.push(t('modelConfig.optionMissingLabel', { position }))
        }

        const matched = options.find(
          (option) => String(option.value) === String(defaultValue)
        )
        defaultValue = matched?.value ?? options[0]?.value
      } else if (row.type === 'number') {
        const number = Number(defaultValue)
        if (!Number.isFinite(number)) {
          problems.push(t('modelConfig.paramDefaultNotNumber', { position }))
        } else {
          defaultValue = number
        }
        if (
          row.min !== undefined &&
          row.max !== undefined &&
          Number(row.min) > Number(row.max)
        ) {
          problems.push(t('modelConfig.paramMinGreaterThanMax', { position }))
        }
      } else if (row.type === 'boolean') {
        defaultValue = Boolean(defaultValue)
      } else {
        defaultValue = String(defaultValue ?? '')
      }

      const {
        group: rawGroup,
        wirePath: _rawWirePath,
        ...rowBase
      } = row
      const group = rawGroup?.trim()
      params.push({
        ...rowBase,
        key,
        ...(wirePath !== key ? { wirePath } : {}),
        label,
        type: row.type,
        ...(group && group !== label ? { group } : {}),
        ...(options && options.length > 0 ? { options } : {}),
        ...(defaultValue !== undefined ? { defaultValue } : {}),
        ...(row.min !== undefined ? { min: Number(row.min) } : {}),
        ...(row.max !== undefined ? { max: Number(row.max) } : {}),
        ...(row.allowCustom !== undefined
          ? { allowCustom: row.allowCustom }
          : {})
      })
    })

    let extraBody: Record<string, unknown> | undefined
    if (extraBodyMode === 'rows') {
      const seenExtraKeys = new Set<string>()
      for (const row of extraBodyRows) {
        const key = row.key.trim()
        if (!key) continue
        if (seenExtraKeys.has(key)) {
          problems.push(t('modelConfig.requestExtDuplicate', { key }))
        }
        seenExtraKeys.add(key)
      }
      try {
        extraBody = fromExtraBodyRows(extraBodyRows)
      } catch (advancedError) {
        problems.push(
          t('modelConfig.requestExtNotJson', {
            message:
              advancedError instanceof Error
                ? advancedError.message
                : String(advancedError)
          })
        )
      }
    } else if (extraBodyText.trim()) {
      try {
        const parsed = JSON.parse(extraBodyText) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error(t('modelConfig.jsonMustBeObject'))
        }
        extraBody = parsed as Record<string, unknown>
      } catch (advancedError) {
        problems.push(
          t('modelConfig.requestExtInvalid', {
            message:
              advancedError instanceof Error
                ? advancedError.message
                : String(advancedError)
          })
        )
      }
    }

    const omitBody = omitBodyTags.length > 0 ? omitBodyTags : undefined

    let template: HttpTemplate | undefined
    if (templateText.trim()) {
      try {
        const parsed = JSON.parse(templateText) as unknown
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error(t('modelConfig.jsonMustBeObject'))
        }
        const record = parsed as Record<string, unknown>
        if (
          !record.submit ||
          typeof record.submit !== 'object' ||
          !record.poll ||
          typeof record.poll !== 'object'
        ) {
          throw new Error(t('modelConfig.mustIncludeSubmitPoll'))
        }
        template = parsed as HttpTemplate
      } catch (advancedError) {
        problems.push(
          t('modelConfig.protocolInvalid', {
            message:
              advancedError instanceof Error
                ? advancedError.message
                : String(advancedError)
          })
        )
      }
    }

    if (problems.length > 0) {
      setError(problems[0])
      return
    }

    const nextFeatures = features.filter(
      (feature) =>
        feature !== 'mask' || modes.some((mode) => mode.id === 'i2i')
    )
    const profileOverrides =
      preset && !detachPreset
        ? deriveProfileOverride(
            preset,
            { ...currentModel, params, features: nextFeatures },
            model.profileOverrides
          )
        : undefined
    onSave({
      params,
      inputs,
      operations,
      modes,
      features: nextFeatures,
      extraBody,
      omitBody,
      template,
      profileOverrides,
      ...(detachPreset ? { detachPreset: true } : {})
    })
  }

  return (
    <Dialog mobilePresentation="framed"
      open
      onClose={onCancel}
      bare
      ariaLabel={t('modelConfig.modelConfig')}
      overlayClassName="fixed inset-0 z-[950] flex items-center justify-center bg-overlay backdrop-blur-[2px] [-webkit-app-region:no-drag]"
      panelClassName={`flex max-h-[82vh] w-[720px] max-w-[calc(100vw_-_48px)] flex-col gap-3 overflow-hidden max-[720px]:max-h-[calc(100dvh-24px)] max-[720px]:max-w-[calc(100vw-24px)] ${DIALOG_PANEL}`}
    >
      <header className="flex shrink-0 items-start justify-between gap-3">
        <div>
          <div className="text-[15px] font-semibold">{t('modelConfig.modelConfig')}</div>
          <div className="mt-1 text-xs text-fg-subtle">
            {model.name} ·{' '}
            {modes.length > 0
              ? modes.map((mode) => modelModeLabel(mode.id)).join(' · ')
              : capabilityText(model.capability)}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {modes.map((mode) => (
              <span
                key={mode.id}
                className="rounded-full bg-surface px-1.5 py-px text-[10px] leading-4 text-fg-muted"
              >
                {modelModeLabel(mode.id)}
              </span>
            ))}
            {operations.map((operation) => (
              <span
                key={operation}
                className="rounded-full bg-surface px-1.5 py-px text-[10px] leading-4 text-fg-muted"
              >
                {VIDEO_OPERATIONS.find((item) => item.id === operation)
                  ?.label ?? operation}
              </span>
            ))}
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="none"
          className="h-7 w-7 !rounded-md"
          title={t('modelConfig.close')}
          onClick={onCancel}
        >
          <Icon name="close" size={14} />
        </Button>
      </header>

      <div className="-mr-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
      {preset && presetDiff ? (
        <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-fg">
                {t('modelConfig.presetDiffTitle')}
              </div>
              <div
                className={`mt-0.5 text-[11px] leading-[1.6] ${
                  presetDiff.hasChanges ? 'text-warning' : 'text-fg-subtle'
                }`}
              >
                {presetDiff.hasChanges
                  ? t('modelConfig.presetDiffChanged')
                  : t('modelConfig.presetDiffSame')}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
              {presetDiff.hasChanges ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => setPresetDiffOpen((current) => !current)}
                >
                  {presetDiffOpen
                    ? t('modelConfig.presetDiffHide')
                    : t('modelConfig.presetDiffShow')}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={restorePreset}
              >
                {t('modelConfig.resetPreset')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => setDetachPreset((current) => !current)}
              >
                {detachPreset
                  ? t('modelConfig.detachCancel')
                  : t('modelConfig.detachPreset')}
              </Button>
            </div>
          </div>

          {presetDiffOpen && presetDiff.hasChanges ? (
            <>
              <div className="text-[10px] leading-[1.5] text-fg-subtle">
                {t('modelConfig.presetDiffHint')}
              </div>
              <div className="flex flex-col gap-0.5 text-[11px] leading-[1.6]">
                {presetDiff.params.added.length > 0 ? (
                  <div className="text-success">
                    + {t('modelConfig.presetDiffParams')}：
                    {presetDiff.params.added.join(', ')}
                  </div>
                ) : null}
                {presetDiff.params.removed.length > 0 ? (
                  <div className="text-danger">
                    − {t('modelConfig.presetDiffParams')}：
                    {presetDiff.params.removed.join(', ')}
                  </div>
                ) : null}
                {presetDiff.params.changed.length > 0 ? (
                  <div className="text-warning">
                    ~ {t('modelConfig.presetDiffParams')}：
                    {presetDiff.params.changed.join(', ')}
                  </div>
                ) : null}
                {presetDiff.inputs.added.length > 0 ? (
                  <div className="text-success">
                    + {t('modelConfig.presetDiffInputs')}：
                    {presetDiff.inputs.added.join(', ')}
                  </div>
                ) : null}
                {presetDiff.inputs.removed.length > 0 ? (
                  <div className="text-danger">
                    − {t('modelConfig.presetDiffInputs')}：
                    {presetDiff.inputs.removed.join(', ')}
                  </div>
                ) : null}
                {presetDiff.modes.added.length > 0 ? (
                  <div className="text-success">
                    + {t('modelConfig.presetDiffModes')}：
                    {presetDiff.modes.added.join(', ')}
                  </div>
                ) : null}
                {presetDiff.modes.removed.length > 0 ? (
                  <div className="text-danger">
                    − {t('modelConfig.presetDiffModes')}：
                    {presetDiff.modes.removed.join(', ')}
                  </div>
                ) : null}
                {presetDiff.features.added.length > 0 ? (
                  <div className="text-success">
                    + {t('modelConfig.presetDiffFeatures')}：
                    {presetDiff.features.added.join(', ')}
                  </div>
                ) : null}
                {presetDiff.features.removed.length > 0 ? (
                  <div className="text-danger">
                    − {t('modelConfig.presetDiffFeatures')}：
                    {presetDiff.features.removed.join(', ')}
                  </div>
                ) : null}
                {presetDiff.operations.added.length > 0 ? (
                  <div className="text-success">
                    + {t('modelConfig.presetDiffOperations')}：
                    {presetDiff.operations.added.join(', ')}
                  </div>
                ) : null}
                {presetDiff.operations.removed.length > 0 ? (
                  <div className="text-danger">
                    − {t('modelConfig.presetDiffOperations')}：
                    {presetDiff.operations.removed.join(', ')}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {preset ? (
        <div className="flex items-center justify-between gap-2 rounded-card border border-border bg-surface p-3">
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-fg">
              {t('modelConfig.advancedCapabilities')}
            </div>
            <div className="mt-0.5 text-[11px] leading-[1.6] text-fg-subtle">
              {t('modelConfig.advancedCapabilitiesHint')}
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            className="shrink-0"
            onClick={() => setCapabilitiesOpen((current) => !current)}
          >
            {capabilitiesOpen
              ? t('modelConfig.profileEditorClose')
              : t('modelConfig.advancedCapabilitiesOpen')}
          </Button>
        </div>
      ) : null}

      {!preset || capabilitiesOpen ? (
        <>
      <div className="text-xs leading-[1.7] text-fg-subtle">
        {t('modelConfig.inputHint')}
      </div>

      <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
        <div className="text-[13px] font-medium text-fg">{t('modelConfig.inputCapabilities')}</div>
        <div className="grid grid-cols-4 gap-2 max-[720px]:grid-cols-2">
          {MEDIA_INPUTS.map((input) => {
            const checked = inputs.includes(input)
            const locked = input === 'text'
            const requiredByOperation =
              input === 'video' && operations.length > 0

            return (
              <Button
                key={input}
                type="button"
                variant="ghost"
                size="none"
                className={cn(
                  '!h-11 w-full !justify-start gap-2 rounded-card border border-border bg-surface-hover px-3 !text-[13px] !font-normal text-fg-muted hover:!bg-surface-hover disabled:!pointer-events-auto disabled:!opacity-100',
                  checked &&
                    'border-link !bg-[color-mix(in_srgb,var(--link)_10%,transparent)] !text-fg hover:!bg-[color-mix(in_srgb,var(--link)_10%,transparent)]',
                  locked && 'cursor-default'
                )}
                onClick={() => toggleInput(input)}
                disabled={locked}
                title={
                  requiredByOperation
                    ? t('modelConfig.videoOperationDisabled')
                    : undefined
                }
              >
                <span
                  className={cn(
                    'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-md border text-[11px] text-fg-inverse',
                    checked ? 'border-link bg-link' : 'border-border'
                  )}
                >
                  {checked ? '✓' : ''}
                </span>
                <span className="flex-1">{mediaInputText(input)}</span>
                {locked ? (
                  <span className="text-[10px] text-fg-subtle">{t('modelConfig.requiredBadge')}</span>
                ) : null}
                {requiredByOperation ? (
                  <span className="text-[10px] text-fg-subtle">{t('modelConfig.operationHint')}</span>
                ) : null}
              </Button>
            )
          })}
        </div>
      </div>

      {modeSectionVisible ? (
        <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
          <div className="text-[13px] font-medium text-fg">{t('modelConfig.capabilityModes')}</div>
          <div className="text-xs leading-[1.7] text-fg-subtle">
            {t('modelConfig.capabilityModesHint')}
          </div>
          {modes.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {modes.map((mode) => {
                const definition = getModelModeDefinition(mode.id)
                const slots = definition?.slots ?? []
                return (
                  <div
                    role="button"
                    tabIndex={0}
                    className="block w-full cursor-pointer rounded-card border border-link bg-[color-mix(in_srgb,var(--link)_10%,transparent)] px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    key={mode.id}
                    title={t('modelConfig.modeRemove')}
                    onClick={() => toggleMode(mode.id)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return
                      event.preventDefault()
                      toggleMode(mode.id)
                    }}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-fg">
                        {modelModeLabel(mode.id)}
                      </span>
                      <span className="text-[10px] text-fg-subtle">
                        {definition?.output === 'video'
                      ? t('modelConfig.modeVideo')
                      : t('modelConfig.modeImage')} ·
                        {t('modelConfig.modeRemoveShort')}
                      </span>
                    </span>
                    <span className="mt-1.5 flex flex-wrap gap-1">
                      {slots.map((slot) => {
                        if (mode.id !== 'i2i' || slot.id !== 'mask') {
                          return (
                            <span
                              className="rounded-full bg-surface px-1.5 py-px text-[10px] leading-4 text-fg-muted"
                              key={slot.id}
                            >
                              {slotLabelText(slot)}
                              {slot.required ? t('modelConfig.required') : t('modelConfig.optional')}
                            </span>
                          )
                        }
                        const checked = features.includes('mask')
                        return (
                          <Button
                            key={slot.id}
                            type="button"
                            unstyled
                            role="checkbox"
                            aria-checked={checked}
                            title={
                              checked
                    ? t('modelConfig.maskRemove')
                    : t('modelConfig.maskDeclare')
                            }
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px] leading-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
                              checked
                                ? 'border-link bg-[color-mix(in_srgb,var(--link)_16%,transparent)] text-fg'
                                : 'border-border bg-surface text-fg-muted hover:border-link hover:text-fg'
                            )}
                            onClick={(event) => {
                              event.stopPropagation()
                              toggleMask()
                            }}
                            onKeyDown={(event) => event.stopPropagation()}
                          >
                            <span
                              aria-hidden
                              className={cn(
                                'grid size-3 place-items-center rounded-[3px] border text-[8px] leading-none',
                                checked
                                  ? 'border-link bg-link text-surface-raised'
                                  : 'border-border'
                              )}
                            >
                              {checked ? '✓' : ''}
                            </span>
                            {t('modelConfig.mask')}
                          </Button>
                        )
                      })}
                    </span>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="text-[11px] leading-[1.7] text-warning">
              {t('modelConfig.allModesDisabled')}
            </div>
          )}
          {availableModes.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-fg-subtle">{t('modelConfig.addMode')}</span>
              {availableModes.map((definition) => (
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="h-6 rounded-full border border-dashed border-border px-2 text-[11px] text-fg-muted hover:border-link hover:!bg-transparent hover:text-fg"
                  key={definition.id}
                  onClick={() => toggleMode(definition.id)}
                >
                  + {modelModeLabel(definition.id)}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="text-[13px] font-medium text-fg">{t('modelConfig.params')}</div>
      <div className="text-xs leading-[1.7] text-fg-subtle">
        {t('modelConfig.paramsHint')}
      </div>

      {templates.length > 0 ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="!justify-start gap-1.5 p-0 !text-fg-subtle hover:!bg-transparent"
              onClick={() => setTemplatesOpen((value) => !value)}
            >
              <Icon
                name={templatesOpen ? 'chevron-down' : 'chevron-right'}
                size={12}
              />
              <span className="text-[13px] font-medium text-fg">{t('modelConfig.commonParams')}</span>
              <span className="rounded-full bg-surface-hover px-1.5 text-[10px] leading-4 text-fg-subtle">
                {addedCount}/{templates.length}
              </span>
            </Button>
            <div className="flex items-center gap-2.5">
              <span className="text-[11px] text-fg-subtle">{t('modelConfig.commonParamsHint')}</span>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={addedCount === templates.length}
                onClick={addAllTemplates}
              >
                {t('modelConfig.allParams')}
              </Button>
            </div>
          </div>

          {templatesOpen ? (
            <div className="flex flex-wrap gap-1.5">
              {templates.map((template) => {
                const added = existingKeys.has(template.def.key)
                return (
                  <Button
                    key={template.id}
                    type="button"
                    variant="secondary"
                    size="none"
                    className={cn(
                      '!h-7 !justify-start gap-1.5 rounded-md border-border bg-surface-hover px-2.5 !text-[11.5px] !font-normal !text-fg duration-[120ms]',
                      added
                        ? 'cursor-default opacity-45 disabled:!opacity-45'
                        : 'hover:!border-border-selected hover:bg-surface-raised'
                    )}
                    disabled={added}
                    title={`${
                      template.descriptionKey
                        ? ct(template.descriptionKey)
                        : template.description
                    }\n${optionSummary(template.def)}`}
                    onClick={() => addTemplate(template)}
                  >
                    <span>{paramLabelText(template.def)}</span>
                    <span className="text-[10px] text-fg-subtle">
                      {chipSummary(template.def)}
                    </span>
                    <span className="text-[11px] text-fg-subtle">
                      {added ? '✓' : '+'}
                    </span>
                  </Button>
                )
              })}
            </div>
          ) : null}
        </>
      ) : null}

      <div className="flex min-h-0 flex-none flex-col gap-2.5 overflow-visible pr-1">
        {rows.length === 0 ? (
          <div className="p-6 text-center text-xs leading-[1.8] text-fg-subtle">
            <div>{t('modelConfig.noParams')}</div>
            <div>{t('modelConfig.noParamsHint')}</div>
          </div>
        ) : (
          rows.map((row, index) => {
            const expanded = openRow === index
            return (
              <div
                className={cn(
                  'flex flex-col gap-2 rounded-card border border-border p-[11px]',
                  expanded ? 'bg-surface' : 'bg-surface-hover'
                )}
                key={`${row.key}-${index}`}
              >
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className="min-w-0 flex-1 !justify-start gap-2 p-0 text-left !text-fg hover:!bg-transparent [&>svg]:shrink-0 [&>svg]:text-fg-subtle"
                    onClick={() => setOpenRow(expanded ? null : index)}
                  >
                    <Icon
                      name={expanded ? 'chevron-down' : 'chevron-right'}
                      size={12}
                    />
                    <span className="max-w-[170px] truncate text-xs text-fg">
                      {row.label || t('modelConfig.unnamedParam')}
                    </span>
                    <span className="shrink-0 rounded-full bg-surface-hover px-1.5 py-px text-[10px] leading-4 text-fg-subtle">
                      {typeLabel(row.type, t)}
                    </span>
                    <span className="ml-auto min-w-0 truncate text-[11px] text-fg-subtle">
                      {optionSummary(row)}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className="h-7 w-7"
                    title={t('modelConfig.deleteParam')}
                    onClick={() => removeRow(index)}
                  >
                    <Icon name="close" size={12} />
                  </Button>
                </div>

                {expanded ? (
                  <div className="flex flex-col gap-2 border-t border-divider pt-2">
                    <div className="flex items-center gap-2">
                      <Input
                        className="!h-8 min-w-0 flex-1 !rounded-md border-border-strong bg-surface !px-[9px] !text-[13px] font-medium focus:!border-border-selected"
                        value={row.label}
                        placeholder={t('modelConfig.paramNamePlaceholder')}
                        onChange={(event) =>
                          updateRow(index, { label: event.target.value })
                        }
                      />
                      <Select
                        className="!h-8 !min-w-[104px] !px-2.5 !text-[13px]"
                        value={row.type}
                        options={[
                          { value: 'select', label: typeLabel('select', t) },
                          { value: 'number', label: typeLabel('number', t) },
                          { value: 'text', label: typeLabel('text', t) },
                          { value: 'boolean', label: typeLabel('boolean', t) }
                        ]}
                        onChange={(next) =>
                          changeType(index, next as ParamDef['type'])
                        }
                      />
                    </div>
                    <div className="text-[11px] text-fg-subtle">
                      {typeHint(row.type, t)}
                    </div>

                    <label className="mt-0.5 flex flex-col gap-1 text-[10.5px] text-fg-subtle">
                      <span>{t('modelConfig.fieldName')}</span>
                      <Input
                        className="!h-[30px] !rounded-md border-border-strong bg-surface !px-2 !text-xs focus:!border-border-selected"
                        value={row.wirePath ?? row.key}
                        placeholder={t('modelConfig.fieldExample')}
                        onChange={(event) =>
                          updateRow(index, {
                            wirePath: event.target.value,
                            origin: 'user',
                            transport:
                              row.transport === 'control'
                                ? 'body'
                                : row.transport
                          })
                        }
                      />
                      <span>{t('modelConfig.fieldHint')}</span>
                      {row.transport && row.transport !== 'body' ? (
                        <span className="text-[10px] text-fg-muted">
                          {t(`modelConfig.transport_${row.transport}`)}
                        </span>
                      ) : null}
                    </label>

                    {(row.key === 'duration' ||
                      row.legacyKey === 'duration') &&
                    row.type === 'select' ? (
                      <div className="flex items-center justify-between gap-2.5 rounded-md border border-dashed border-border bg-surface px-[9px] py-2 text-[10.5px] leading-[1.55] text-fg-subtle">
                        <span>
                          {t('modelConfig.durationSliderHint')}
                        </span>
                        <Button
                          type="button"
                          variant="secondary"
                          size="none"
                          className="!h-[26px] flex-none !rounded-md bg-surface-hover px-[9px] !text-[10.5px] text-fg-muted hover:!border-border-selected hover:text-fg"
                          onClick={() => convertDurationToRange(index)}
                        >
                          {t('modelConfig.durationSlider')}
                        </Button>
                      </div>
                    ) : null}

                    {row.type === 'select' ? (
                      <div className="flex flex-col gap-1.5 rounded-card border border-border bg-surface p-2">
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-fg-subtle">
                          <span>{t('modelConfig.options')}</span>
                          <Button
                            type="button"
                            variant="secondary"
                            size="none"
                            className="!h-6 !rounded-md bg-surface-hover px-2 !text-[10.5px] text-fg-muted hover:!border-border-selected hover:text-fg"
                            onClick={() => addOption(index)}
                          >
                            {t('modelConfig.addOption')}
                          </Button>
                        </div>

                        {(row.options ?? []).map((option, optionIndex) => (
                          <div
                            className="grid grid-cols-[1fr_1fr_24px] items-center gap-1.5"
                            key={`${index}-${optionIndex}`}
                          >
                            <Input
                              className="!h-7 !rounded-md border-border-strong bg-surface-hover !px-2 !text-[11px] focus:!border-border-selected"
                              value={option.label}
                              placeholder={t('modelConfig.optionPlaceholder')}
                              onChange={(event) =>
                                updateOption(index, optionIndex, {
                                  label: event.target.value
                                })
                              }
                            />
                            <Input
                              className="!h-7 !rounded-md border-border-strong bg-surface-hover !px-2 !text-[11px] focus:!border-border-selected"
                              value={option.value}
                              placeholder={t('modelConfig.optionValuePlaceholder')}
                              onChange={(event) =>
                                updateOption(index, optionIndex, {
                                  value: event.target.value
                                })
                              }
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="none"
                              className="h-7 w-7 disabled:!opacity-100"
                              title={t('modelConfig.deleteOption')}
                              disabled={(row.options?.length ?? 0) <= 1}
                              onClick={() => removeOption(index, optionIndex)}
                            >
                              <Icon name="close" size={11} />
                            </Button>
                          </div>
                        ))}

                        <div className="flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
                          <span>{t('modelConfig.defaultOption')}</span>
                          <Select
                            className="!h-7 !min-w-[92px] !px-2 !text-[11px]"
                            value={String(row.defaultValue ?? '')}
                            options={(row.options ?? []).map((option) => ({
                              value: option.value,
                              label: option.label
                            }))}
                            onChange={(next) =>
                              updateRow(index, { defaultValue: next })
                            }
                          />
                        </div>

                        <label className="flex cursor-pointer items-center gap-[7px] text-[10.5px] text-fg-subtle">
                          <Input
                            type="checkbox"
                            className="!h-auto !w-auto !rounded-none !border-0 !bg-transparent !p-0 accent-fg"
                            checked={row.allowCustom === true}
                            onChange={(event) =>
                              updateRow(index, {
                                allowCustom: event.target.checked
                              })
                            }
                          />
                          <span>{t('modelConfig.allowCustomValue')}</span>
                        </label>
                      </div>
                    ) : null}

                    {row.type === 'number' ? (
                      <div className="grid grid-cols-3 gap-2">
                        <label className="flex flex-col gap-1 text-[10.5px] text-fg-subtle">
                          <span>{t('modelConfig.defaultValue')}</span>
                          <Input
                            type="number"
                            className="!h-[30px] !rounded-md border-border-strong bg-surface !px-2 !text-xs focus:!border-border-selected"
                            value={String(row.defaultValue ?? '')}
                            placeholder={t('modelConfig.defaultValue')}
                            onChange={(event) =>
                              updateRow(index, {
                                defaultValue: event.target.value
                              })
                            }
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[10.5px] text-fg-subtle">
                          <span>{t('modelConfig.minValue')}</span>
                          <Input
                            type="number"
                            className="!h-[30px] !rounded-md border-border-strong bg-surface !px-2 !text-xs focus:!border-border-selected"
                            value={row.min ?? ''}
                            placeholder={t('modelConfig.minValue')}
                            onChange={(event) =>
                              updateRow(index, {
                                min:
                                  event.target.value === ''
                                    ? undefined
                                    : Number(event.target.value)
                              })
                            }
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[10.5px] text-fg-subtle">
                          <span>{t('modelConfig.maxValue')}</span>
                          <Input
                            type="number"
                            className="!h-[30px] !rounded-md border-border-strong bg-surface !px-2 !text-xs focus:!border-border-selected"
                            value={row.max ?? ''}
                            placeholder={t('modelConfig.maxValue')}
                            onChange={(event) =>
                              updateRow(index, {
                                max:
                                  event.target.value === ''
                                    ? undefined
                                    : Number(event.target.value)
                              })
                            }
                          />
                        </label>
                      </div>
                    ) : null}

                    {row.type === 'text' ? (
                      <div className="flex items-center gap-2 text-[11px] text-fg-subtle">
                        <span>{t('modelConfig.defaultValue')}</span>
                        <Input
                          className="!h-[30px] flex-1 !rounded-md border-border-strong bg-surface !px-2 !text-xs"
                          value={String(row.defaultValue ?? '')}
                          placeholder={t('modelConfig.defaultText')}
                          onChange={(event) =>
                            updateRow(index, {
                              defaultValue: event.target.value
                            })
                          }
                        />
                      </div>
                    ) : null}

                    {row.type === 'boolean' ? (
                      <div className="flex items-center gap-2 text-[11px] text-fg-subtle">
                        <span>{t('modelConfig.defaultValue')}</span>
                        <Select
                          className="!h-[30px] !min-w-[120px] !px-2 !text-xs"
                          value={row.defaultValue === true ? 'true' : 'false'}
                          options={[
                            { value: 'false', label: t('modelConfig.booleanOff') },
                            { value: 'true', label: t('modelConfig.booleanOn') }
                          ]}
                          onChange={(next) =>
                            updateRow(index, {
                              defaultValue: next === 'true'
                            })
                          }
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )
          })
        )}
      </div>

        </>
      ) : null}

      {error ? (
        <div className="mb-3 break-all rounded-md bg-[color-mix(in_srgb,var(--danger)_8%,transparent)] px-2.5 py-2 text-xs leading-[1.6] text-danger">
          {error}
        </div>
      ) : null}

      {detachPreset && preset ? (
        <div className="mb-3 rounded-card border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] px-2.5 py-2 text-[11px] leading-[1.55] text-warning">
          {t('modelConfig.detachedHint')}
        </div>
      ) : null}
      </div>

      <footer className="flex shrink-0 items-center gap-2 border-t border-divider pt-3">
        {!preset || capabilitiesOpen ? (
          <Button type="button" variant="secondary" onClick={addCustom}>
            {t('modelConfig.customParam')}
          </Button>
        ) : null}
        {showRequestSettings ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setAdvancedOpen(true)}
          >
            {t('modelConfig.requestSettings')}
          </Button>
        ) : null}
        {preset ? (
          <Button type="button" variant="secondary" onClick={restorePreset}>
            {t('modelConfig.resetPreset')}
          </Button>
        ) : null}
        {preset ? (
          <Button
            type="button"
            variant={detachPreset ? 'primary' : 'secondary'}
            title={t('modelConfig.detachPresetHint')}
            onClick={() => setDetachPreset((current) => !current)}
          >
            {detachPreset
              ? t('modelConfig.detachCancel')
              : t('modelConfig.detachPreset')}
          </Button>
        ) : null}
        <div className="flex-1" />
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t('modelConfig.cancel')}
        </Button>
        <Button type="button" variant="primary" onClick={submit}>
          {t('modelConfig.saveWrite')}
        </Button>
      </footer>

      <Dialog
        open={advancedOpen}
        onClose={() => setAdvancedOpen(false)}
        title={t('modelConfig.requestSettings')}
        description={t('modelConfig.advancedHint')}
        className="max-w-[720px]"
        footer={
          <Button
            type="button"
            variant="primary"
            onClick={() => setAdvancedOpen(false)}
          >
            {t('modelConfig.close')}
          </Button>
        }
      >
        <div className="flex max-h-[60vh] flex-col gap-4 overflow-y-auto pr-1">
          <ModelAdvancedOverrides
            extraBodyMode={extraBodyMode}
            onExtraBodyModeChange={switchExtraBodyMode}
            extraBodyRows={extraBodyRows}
            onUpdateExtraBodyRow={updateExtraBodyRow}
            onAddExtraBodyRow={addExtraBodyRow}
            onRemoveExtraBodyRow={removeExtraBodyRow}
            extraBodyText={extraBodyText}
            onExtraBodyTextChange={(value) => {
              setError(null)
              setExtraBodyText(value)
            }}
            omitBodyTags={omitBodyTags}
            omitBodyInput={omitBodyInput}
            onOmitBodyInputChange={setOmitBodyInput}
            onAddOmitTag={addOmitTag}
            onRemoveOmitTag={removeOmitTag}
            templateText={templateText}
            onTemplateTextChange={(value) => {
              setError(null)
              setTemplateText(value)
            }}
            onFormatTemplate={formatTemplate}
            showTemplate={model.adapter === 'http-template'}
          />

          {hasLegacyKeyframeVariables(templateText) ||
          hasLegacyKeyframeVariables(extraBodyText) ? (
            <div className="rounded-card border border-[color-mix(in_srgb,var(--warning)_40%,transparent)] bg-[color-mix(in_srgb,var(--warning)_8%,transparent)] px-2.5 py-2 text-[11px] leading-[1.55] text-warning">
              {LEGACY_KEYFRAME_VARIABLE_WARNING}
            </div>
          ) : null}
        </div>
      </Dialog>
    </Dialog>
  )
}
