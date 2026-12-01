import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import { Button, Input, Textarea } from '../../components/ui'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import { listImageModels, runImageOperation } from './inline-generation'
import { InlineModelField } from './InlineModelField'

interface InlinePanelEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

interface SliderRowProps {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  disabled?: boolean
}

function SliderRow({
  label,
  value,
  min,
  max,
  onChange,
  disabled
}: SliderRowProps) {
  return (
    <label className="flex items-center gap-2 text-[11px] text-fg-subtle">
      <span className="w-9 shrink-0">{label}</span>
      <Input
        type="range"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="!h-6 min-w-0 flex-1 !border-0 !bg-transparent !px-0"
      />
      <span className="w-8 text-right tabular-nums">{value}</span>
    </label>
  )
}

export function InlinePanelEditor({
  editor,
  current,
  rect
}: InlinePanelEditorProps) {
  const { t } = useTranslation('canvas-overlays')
  const label = t('panel.title')
  const providers = useSettingsStore((state) => state.providers)
  const showToast = useUIStore((state) => state.showToast)
  const close = useUIStore((state) => state.closeInlineEditor)
  const models = listImageModels(providers)
  const availableModels = models.filter((item) => !item.disabled)
  const [exposure, setExposure] = useState(0)
  const [contrast, setContrast] = useState(0)
  const [temperature, setTemperature] = useState(0)
  const [saturation, setSaturation] = useState(0)
  const [prompt, setPrompt] = useState('')
  const [modelKey, setModelKey] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeModel =
    models.find((item) => item.key === modelKey) ??
    availableModels[0] ??
    models[0]

  useEffect(() => {
    const first = availableModels[0]?.key ?? models[0]?.key
    if (!modelKey && first) setModelKey(first)
  }, [availableModels, modelKey, models])

  const finalPrompt = useMemo(() => {
    const base = prompt.trim() || editor.prompt || ''
    const detail = `曝光 ${exposure}，对比 ${contrast}，色温 ${temperature}，饱和度 ${saturation}`
    return base ? `${base}；${detail}` : `${detail}。保持画面内容不变。`
  }, [contrast, editor.prompt, exposure, prompt, saturation, temperature])

  const submit = (): void => {
    if (running) return
    if (!activeModel || activeModel.disabled) {
      setError(t('common.noImageModel'))
      return
    }
    setError(null)
    setRunning(true)
    try {
      const targetId = runImageOperation({
        nodeId: editor.nodeId,
        current,
        opId: editor.operationId,
        label,
        prompt: finalPrompt,
        modelKey: activeModel.key,
        model: activeModel.model
      })
      if (!targetId) {
        setError(t('common.createNodeFailed'))
        return
      }
      showToast(t('panel.submitted', { label }))
      close()
    } finally {
      setRunning(false)
    }
  }

  return (
    <NodeEditOverlayShell
      open
      nodeId={editor.nodeId}
      rect={rect}
      mode="color-grade"
      title={label}
      icon="sun"
      onClose={close}
      panelWidth={Math.min(480, Math.max(360, rect.width))}
      panelHeight={300}
      panelClassName="flex flex-col gap-2.5"
      overlay={<div className="absolute inset-0" />}
      panel={
        <>
          <div className="text-[12px] font-medium">{label}</div>

          <div className="flex flex-col gap-1.5">
            <SliderRow
              label={t('panel.exposure')}
              value={exposure}
              min={-100}
              max={100}
              onChange={setExposure}
              disabled={running}
            />
            <SliderRow
              label={t('panel.contrast')}
              value={contrast}
              min={-100}
              max={100}
              onChange={setContrast}
              disabled={running}
            />
            <SliderRow
              label={t('panel.temperature')}
              value={temperature}
              min={-100}
              max={100}
              onChange={setTemperature}
              disabled={running}
            />
            <SliderRow
              label={t('panel.saturation')}
              value={saturation}
              min={-100}
              max={100}
              onChange={setSaturation}
              disabled={running}
            />
          </div>

          <InlineModelField
            models={models}
            value={activeModel?.key ?? ''}
            onChange={setModelKey}
            label={t('panel.model', { label })}
            disabled={running}
          />

          <Textarea
            value={prompt}
            placeholder={
              editor.prompt
                ? t('common.promptOptional')
                : t('panel.promptPlaceholder')
            }
            onChange={(event) => setPrompt(event.target.value)}
            className="!h-[44px] !min-h-[44px] !resize-none !text-[12px]"
            disabled={running}
          />

          {error ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex shrink-0 items-center justify-between gap-2 pt-2">
            <div className="text-[10.5px] text-fg-subtle">
              {t('panel.hint')}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={close}
                disabled={running}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={submit}
                disabled={running || !activeModel || activeModel.disabled}
              >
                {running ? t('common.submitting') : t('common.generate')}
              </Button>
            </div>
          </div>
        </>
      }
    />
  )
}
