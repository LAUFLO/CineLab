import type { ParamDef } from '@shared/provider-schema'
import { Button, Select } from '../../components/ui'
import type { ImageModelOption } from '../nodes/inline-generation'
import {
  PORTRAIT_TEXTURE_GROUPS,
  type PortraitTextureSettingKey,
  type PortraitTextureSettings
} from './portrait-texture'

interface PortraitPanelProps {
  settings: PortraitTextureSettings
  onChange: (settings: PortraitTextureSettings) => void
  models: ImageModelOption[]
  modelKey: string
  onModelChange: (key: string) => void
  modelParams: ParamDef[]
  params: Record<string, unknown>
  onParamChange: (key: string, value: unknown) => void
  onGenerate: () => void
  generating: boolean
  error: string | null
}

const SELECT_PARAM_KEYS = new Set([
  'ratio',
  'aspect_ratio',
  'size',
  'quality',
  'resolution',
  'count',
  'n'
])

export function PortraitPanel({
  settings,
  onChange,
  models,
  modelKey,
  onModelChange,
  modelParams,
  params,
  onParamChange,
  onGenerate,
  generating,
  error
}: PortraitPanelProps) {
  const visibleParams = modelParams.filter(
    (param) =>
      param.type === 'select' &&
      param.options?.length &&
      SELECT_PARAM_KEYS.has(param.key)
  )
  const activeModel = models.find((item) => item.key === modelKey)
  const canGenerate = Boolean(activeModel && !activeModel.disabled && !generating)

  const updateSetting = (
    key: PortraitTextureSettingKey,
    value: string
  ): void => {
    onChange({ ...settings, [key]: value } as PortraitTextureSettings)
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="text-[13px] font-semibold text-fg">人像质感</div>
        <div className="mt-1 text-[10.5px] leading-[1.6] text-fg-subtle">
          降低 AI 感，让皮肤、光影和边缘更自然。参数会拼入提示词，保持人物身份和构图不变。
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        {PORTRAIT_TEXTURE_GROUPS.map((group) => (
          <div
            key={group.key}
            className="grid grid-cols-[64px_minmax(0,1fr)] items-center gap-2"
          >
            <span className="text-[11px] text-fg-subtle">{group.label}</span>
            <div
              className="grid min-w-0 grid-cols-3 gap-1.5"
              role="radiogroup"
              aria-label={group.label}
            >
              {group.options.map((option) => {
                const selected = settings[group.key] === option.value
                return (
                  <Button
                    key={option.value}
                    type="button"
                    variant="secondary"
                    size="none"
                    role="radio"
                    aria-checked={selected}
                    className={`h-[30px] min-w-0 !rounded-md !px-1 !text-[11px] ${
                      selected
                        ? '!border-border-selected !bg-surface-raised !text-fg'
                        : '!border-transparent !bg-surface-hover !text-fg-muted hover:!text-fg'
                    }`}
                    onClick={() => updateSetting(group.key, option.value)}
                    disabled={generating}
                  >
                    <span className="block truncate">{option.label}</span>
                  </Button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-divider pt-3">
        <Select
          size="sm"
          value={modelKey}
          options={models.map((item) => ({
            value: item.key,
            label: `${item.providerName} · ${item.model.name}`,
            disabled: item.disabled,
            hint: item.reason
          }))}
          onChange={onModelChange}
          className="min-w-[180px] flex-1"
          ariaLabel="人像质感模型"
          disabled={generating}
        />

        {visibleParams.map((param) => (
          <Select
            key={param.key}
            size="sm"
            value={String(params[param.key] ?? param.defaultValue ?? '')}
            options={(param.options ?? []).map((option) => ({
              value: String(option.value),
              label: option.label
            }))}
            onChange={(value) => onParamChange(param.key, value)}
            className="w-[96px] shrink-0"
            ariaLabel={param.label}
            disabled={generating}
          />
        ))}

        <Button
          type="button"
          variant="primary"
          size="sm"
          className="ml-auto shrink-0"
          onClick={onGenerate}
          disabled={!canGenerate}
        >
          {generating ? '提交中…' : '生成'}
        </Button>
      </div>

      {error ? (
        <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
          {error}
        </div>
      ) : null}
    </div>
  )
}
