import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import {
  OUTPAINT_RATIOS,
  outpaintRatioOf,
  planOutpaint,
  type OutpaintRatio
} from '@shared/outpaint'
import { Icon } from '../../components/Icon'
import { Button, IconButton, Textarea } from '../../components/ui'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import {
  defaultParams,
  listImageModels,
  runImageOperation
} from './inline-generation'
import { InlineModelField } from './InlineModelField'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'

interface InlineOutpaintEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

function ratioValue(ratio: string): number | null {
  const [width, height] = ratio.split(':').map(Number)
  if (!width || !height) return null
  return width / height
}

/** 按目标比例计算扩展后的显示框（可能超出节点）。 */
function expandedFrame(
  width: number,
  height: number,
  ratio: string
): { width: number; height: number } {
  const target = ratioValue(ratio)
  if (!target) return { width, height }
  const source = width / height
  if (target >= source) return { width: height * target, height }
  return { width, height: width / target }
}

export function InlineOutpaintEditor({
  editor,
  current,
  rect
}: InlineOutpaintEditorProps) {
  const { t } = useTranslation('canvas-overlays')
  const providers = useSettingsStore((state) => state.providers)
  const showToast = useUIStore((state) => state.showToast)
  const close = useUIStore((state) => state.closeInlineEditor)
  const models = listImageModels(providers)
  const availableModels = models.filter((item) => !item.disabled)
  const [modelKey, setModelKey] = useState('')
  const [ratio, setRatio] = useState<string>(
    editor.ratio && OUTPAINT_RATIOS.includes(editor.ratio as OutpaintRatio)
      ? editor.ratio
      : '16:9'
  )
  const [prompt, setPrompt] = useState('')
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

  const frame = useMemo(
    () => expandedFrame(rect.width, rect.height, ratio),
    [rect.width, rect.height, ratio]
  )

  const submit = (): void => {
    if (running) return
    if (!activeModel || activeModel.disabled) {
      setError(t('common.noImageModel'))
      return
    }
    const targetRatio = outpaintRatioOf(ratio)
    if (!targetRatio) {
      setError(t('outpaint.unsupportedRatio'))
      return
    }
    const plan = planOutpaint(
      activeModel.model,
      prompt.trim() || editor.prompt || '',
      targetRatio,
      { ...defaultParams(activeModel.model), watermark: false }
    )
    if (!plan.supported) {
      setError(plan.reason ?? t('outpaint.unsupportedModelRatio'))
      return
    }
    setError(null)
    setRunning(true)
    try {
      const targetId = runImageOperation({
        nodeId: editor.nodeId,
        current,
        opId: 'outpaint',
        label: t('outpaint.title'),
        prompt: plan.prompt,
        modelKey: activeModel.key,
        model: activeModel.model,
        params: { ...plan.params, watermark: false }
      })
      if (!targetId) {
        setError(t('common.createNodeFailed'))
        return
      }
      showToast(
        plan.exact === false
          ? t('outpaint.submittedApprox', { ratio: plan.effective })
          : t('outpaint.submitted')
      )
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
      mode="outpaint"
      title={t('outpaint.title')}
      icon="expand"
      onClose={close}
      panelWidth={Math.min(560, Math.max(360, rect.width))}
      panelHeight={320}
      panelClassName="flex flex-col gap-2.5"
      overlay={<div className="absolute inset-0" />}
      toolbarActions={
        <IconButton
          label={t('outpaint.resetRatio')}
          size="md"
          onClick={() => setRatio('16:9')}
        >
          <Icon name="undo" size={14} />
        </IconButton>
      }
      panel={
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="text-[12px] font-medium">{t('outpaint.title')}</div>
            <div className="text-[11px] text-fg-subtle">
              {Math.round(rect.width)} × {Math.round(rect.height)} →{' '}
              {Math.round(frame.width)} × {Math.round(frame.height)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {OUTPAINT_RATIOS.map((entry) => (
              <Button
                key={entry}
                type="button"
                variant={entry === ratio ? 'secondary' : 'ghost'}
                size="none"
                className="!h-7 !rounded-md !px-2 !text-[11px] !font-normal"
                disabled={running}
                onClick={() => setRatio(entry)}
              >
                {entry}
              </Button>
            ))}
          </div>

          <InlineModelField
            models={models}
            value={activeModel?.key ?? ''}
            onChange={setModelKey}
            label={t('outpaint.model')}
            disabled={running}
          />

          <Textarea
            value={prompt}
            placeholder={
              editor.prompt
                ? t('common.promptOptional')
                : t('outpaint.promptPlaceholder')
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
              {t('outpaint.expandHint')}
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
                {running ? t('common.submitting') : t('outpaint.generate')}
              </Button>
            </div>
          </div>
        </>
      }
    />
  )
}
