import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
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
  preset: CanvasEmotionPreset
  onPresetChange: (preset: CanvasEmotionPreset) => void
  models: ImageModelOption[]
  modelKey: string
  onModelChange: (key: string) => void
  onGenerate: () => void
  generating: boolean
  error: string | null
}

export function EmotionPanel({
  characters,
  activeCharacterId,
  onSelectCharacter,
  preset,
  onPresetChange,
  models,
  modelKey,
  onModelChange,
  onGenerate,
  generating,
  error
}: EmotionPanelProps) {
  const activeModel = models.find((item) => item.key === modelKey)
  const { t } = useTranslation('canvas-overlays')
  const maskSupported = Boolean(activeModel?.model.features?.includes('mask'))
  const singleImage = activeModel?.model.maxImages === 1
  const canGenerate = Boolean(
    activeModel &&
      !activeModel.disabled &&
      !generating &&
      characters.length > 0 &&
      !singleImage
  )
  const modelHint = !activeModel
    ? t('emotion.noModelSelected')
    : activeModel.disabled
      ? activeModel.reason ?? t('emotion.modelUnavailable')
      : singleImage
        ? t('emotion.singleImageHint')
        : maskSupported
          ? t('emotion.maskHint')
          : t('emotion.noMaskHint')
  const activeCharacter =
    characters.find((character) => character.id === activeCharacterId) ??
    characters[0]

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
        {activeCharacter ? (
          <Button
            key={activeCharacter.id}
            type="button"
            variant="secondary"
            size="none"
            className="!flex !h-8 shrink-0 items-center gap-1.5 !rounded-md !border-border-strong !bg-surface-hover !px-1.5 !pr-2 !text-[11px] !text-fg"
            onClick={() => onSelectCharacter(activeCharacter.id)}
          >
            <span className="grid size-6 shrink-0 place-items-center rounded-[3px] bg-surface-hover text-fg-subtle">
              <Icon name="face" size={14} />
            </span>
            <span className="max-w-[80px] truncate">{activeCharacter.name}</span>
          </Button>
        ) : (
          <span className="flex h-8 items-center text-[10px] text-fg-subtle">
            {t('emotion.pickFaceHint')}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <EmotionHeadPreview preset={preset} />
        <div className="size-[210px] shrink-0">
          <EmotionPad
            preset={preset}
            onChange={onPresetChange}
            disabled={generating}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-fg-subtle">
          {t('emotion.presetLabel')}
        </span>
        <span className="rounded-md bg-surface-hover px-2 py-0.5 text-[11px] font-medium text-fg">
          {preset.label}
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-[10px] text-fg-subtle">
          {modelHint}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-1">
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
          className="w-[220px]"
          ariaLabel={t('emotion.modelAria')}
          disabled={generating}
        />

        <Button
          type="button"
          variant="primary"
          size="sm"
          className="ml-auto shrink-0"
          onClick={onGenerate}
          disabled={!canGenerate}
        >
          {generating ? t('common.submitting') : t('common.generate')}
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
