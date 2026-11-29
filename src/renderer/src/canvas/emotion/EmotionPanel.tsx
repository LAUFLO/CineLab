import type { ParamDef } from '@shared/provider-schema'
import { Button, Select } from '../../components/ui'
import type { ImageModelOption } from '../nodes/inline-generation'
import type { CanvasFaceBox } from './face-detection'
import { EmotionHeadPreview } from './EmotionHeadPreview'
import { EmotionPad } from './EmotionPad'
import type { CanvasEmotionPreset } from './emotion-presets'

export type EmotionCharacter = {
  id: string
  name: string
  faceBox: CanvasFaceBox
}

interface EmotionPanelProps {
  characters: EmotionCharacter[]
  activeCharacterId: string
  onSelectCharacter: (id: string) => void
  onManualSelect: () => void
  preset: CanvasEmotionPreset
  onPresetChange: (preset: CanvasEmotionPreset) => void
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

export function EmotionPanel({
  characters,
  activeCharacterId,
  onSelectCharacter,
  onManualSelect,
  preset,
  onPresetChange,
  models,
  modelKey,
  onModelChange,
  modelParams,
  params,
  onParamChange,
  onGenerate,
  generating,
  error
}: EmotionPanelProps) {
  const activeModel = models.find((item) => item.key === modelKey)
  const maskSupported = Boolean(activeModel?.model.features?.includes('mask'))
  const singleImage = activeModel?.model.maxImages === 1
  const canGenerate = Boolean(
    activeModel &&
      !activeModel.disabled &&
      !generating &&
      characters.length > 0 &&
      !singleImage
  )
  const visibleParams = modelParams.filter(
    (param) =>
      param.type === 'select' &&
      param.options?.length &&
      SELECT_PARAM_KEYS.has(param.key)
  )
  const modelHint = !activeModel
    ? '未选择模型'
    : activeModel.disabled
      ? activeModel.reason ?? '当前模型不可用'
      : singleImage
        ? '当前模型只支持单图参考，请换支持蒙版或多图参考的模型。'
        : maskSupported
          ? '当前模型支持蒙版，只改目标人脸。'
          : '当前模型不支持蒙版，可能影响其他人脸。'

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
        {characters.map((character) => (
          <Button
            key={character.id}
            type="button"
            variant="secondary"
            size="none"
            className={`!flex !h-8 shrink-0 items-center gap-1.5 !rounded-md !px-1.5 !pr-2 !text-[11px] ${
              character.id === activeCharacterId
                ? '!border-border-strong !bg-surface-hover !text-fg'
                : '!border-border !bg-surface !text-fg-muted'
            }`}
            onClick={() => onSelectCharacter(character.id)}
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-[3px] bg-surface-hover text-[10px] text-fg-subtle">
              {character.name.slice(0, 1)}
            </span>
            <span className="max-w-[80px] truncate">{character.name}</span>
          </Button>
        ))}
        <Button
          type="button"
          variant="secondary"
          size="none"
          className="!flex !h-8 shrink-0 items-center gap-1.5 !rounded-md !border-border !bg-surface !px-2 !text-[11px] !text-fg-muted"
          onClick={onManualSelect}
        >
          + 手动框选
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <EmotionHeadPreview preset={preset} />
        <div className="size-[260px] shrink-0">
          <EmotionPad
            preset={preset}
            onChange={onPresetChange}
            disabled={generating}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10.5px] text-fg-subtle">情绪定位</span>
        <span className="text-[12px] font-medium text-fg">{preset.label}</span>
        <span className="min-w-0 flex-1 truncate text-right text-[10px] text-fg-subtle">
          {modelHint}
        </span>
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
          ariaLabel="表情调整模型"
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
            className="w-[92px] shrink-0"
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
