import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import { OPERATION_MODEL_PRESETS } from '@shared/operation-model-presets'
import { Button, Textarea } from '../../components/ui'
import i18n from '../../i18n'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'
import { usePreferencesStore } from '../../stores/preferences'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import { listImageModels, runImageOperation } from './inline-generation'
import { InlineModelField } from './InlineModelField'

const nt = i18n.getFixedT(null, 'node-operations') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

interface InlinePromptEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

const OP_LABEL_KEY: Record<string, string> = {
  panorama: 'op.panorama.label',
  'time-shift': 'op.timeShift.label',
  'grid-generate': 'op.gridGenerate.label'
}

const ITEM_LABEL_KEY: Record<string, Record<string, string>> = {
  'time-shift': {
    after: 'op.timeShift.menu.after',
    before: 'op.timeShift.menu.before'
  },
  'grid-generate': {
    multi: 'op.gridGenerate.menu.multiCamera',
    story: 'op.gridGenerate.menu.story'
  }
}

/** 只需要「模型 + 提示词」的生成操作，统一走节点原位面板而不是居中弹窗。 */
export function InlinePromptEditor({
  editor,
  current,
  rect
}: InlinePromptEditorProps) {
  const { t } = useTranslation('canvas-overlays')
  const providers = useSettingsStore((state) => state.providers)
  const showToast = useUIStore((state) => state.showToast)
  const close = useUIStore((state) => state.closeInlineEditor)
  const promptOverrides = usePreferencesStore(
    (state) => state.preferences.operationPrompts
  )
  const setOperationPrompt = usePreferencesStore(
    (state) => state.setOperationPrompt
  )
  const resetOperationPrompt = usePreferencesStore(
    (state) => state.resetOperationPrompt
  )

  const label = useMemo(() => {
    const baseKey = OP_LABEL_KEY[editor.operationId]
    const base = baseKey ? nt(baseKey) : t('common.generate')
    const itemKey = editor.itemId
      ? ITEM_LABEL_KEY[editor.operationId]?.[editor.itemId]
      : undefined
    const item = itemKey ? nt(itemKey) : undefined
    return item ? `${base} · ${item}` : base
  }, [editor.operationId, editor.itemId, t])
  const nodeLabel = editor.itemId
    ? nt(ITEM_LABEL_KEY[editor.operationId]?.[editor.itemId] ?? OP_LABEL_KEY[editor.operationId] ?? '')
    : label
  const operationKey = `${editor.operationId}:${editor.itemId ?? 'default'}`
  const initialPrompt = editor.prompt ?? ''
  const savedPrompt = promptOverrides[operationKey]
  const [prompt, setPrompt] = useState(savedPrompt ?? initialPrompt)
  const [savedNotice, setSavedNotice] = useState(false)
  const [modelKey, setModelKey] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const models = listImageModels(providers)
  const available = models.filter((item) => !item.disabled)
  const activeModel =
    models.find((item) => item.key === modelKey) ?? available[0] ?? models[0]
  const icon =
    editor.operationId === 'grid-generate'
      ? 'grid'
      : editor.operationId === 'panorama'
        ? 'expand'
        : 'history'

  useEffect(() => {
    setPrompt(savedPrompt ?? initialPrompt)
    setSavedNotice(false)
  }, [editor.nodeId, editor.operationId, editor.itemId, initialPrompt, savedPrompt])

  useEffect(() => {
    if (modelKey) return
    const first = available[0]?.key ?? models[0]?.key
    if (first) setModelKey(first)
  }, [available, modelKey, models])

  const submit = (): void => {
    if (running) return
    const text = prompt.trim()
    if (!text) {
      setError(t('promptPanel.promptRequired'))
      return
    }
    if (!activeModel || activeModel.disabled) {
      setError(activeModel?.reason ?? t('common.noImageModel'))
      return
    }
    setError(null)
    setRunning(true)
    try {
      const preset = OPERATION_MODEL_PRESETS[editor.operationId]
      const targetId = runImageOperation({
        nodeId: editor.nodeId,
        current,
        opId: editor.operationId,
        label: nodeLabel,
        prompt: text,
        modelKey: activeModel.key,
        model: activeModel.model,
        ...(preset ? { params: { ratio: preset.ratio } } : {})
      })
      if (!targetId) {
        setError(t('common.createNodeFailed'))
        return
      }
      showToast(t('promptPanel.submitted', { label }))
      close()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('promptPanel.submitFailed'))
    } finally {
      setRunning(false)
    }
  }

  const dirty = prompt.trim() !== (savedPrompt ?? initialPrompt).trim()

  return (
    <NodeEditOverlayShell
      open
      nodeId={editor.nodeId}
      rect={rect}
      mode="prompt"
      title={label}
      icon={icon}
      onClose={close}
      panelWidth={Math.min(520, Math.max(380, rect.width))}
      panelHeight={440}
      panelClassName="flex flex-col gap-2.5"
      overlay={<div className="absolute inset-0" />}
      panel={
        <>
          <div className="text-[12px] font-medium">{label}</div>
          <div className="text-[10.5px] text-fg-subtle">
            {t('promptPanel.newNodeHint')}
          </div>

          <InlineModelField
            models={models}
            value={activeModel?.key ?? ''}
            onChange={setModelKey}
            label={t('promptPanel.model', { label })}
            disabled={running}
          />

          <Textarea
            value={prompt}
            onChange={(event) => {
              setPrompt(event.target.value)
              setSavedNotice(false)
            }}
            placeholder={t('promptPanel.promptPlaceholder')}
            className="!h-[112px] !min-h-[112px] !resize-none !text-[12px]"
            disabled={running}
          />

          <div className="flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
            <span className="truncate">
              {savedPrompt
                ? savedNotice
                  ? t('promptPanel.saved')
                  : t('promptPanel.savedPrompt')
                : t('promptPanel.defaultPrompt')}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {savedPrompt ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!h-6 !rounded-md !px-1.5 !text-[11px] !font-normal"
                  disabled={running}
                  onClick={() => {
                    setPrompt(initialPrompt)
                    setSavedNotice(false)
                    void resetOperationPrompt(operationKey)
                  }}
                >
                  {t('promptPanel.reset')}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="none"
                className="!h-6 !rounded-md !px-2 !text-[11px] !font-normal"
                disabled={!dirty || running || !prompt.trim()}
                onClick={() => {
                  void setOperationPrompt(operationKey, prompt).then(() =>
                    setSavedNotice(true)
                  )
                }}
              >
                {t('promptPanel.save')}
              </Button>
            </div>
          </div>

          {!activeModel || activeModel.disabled ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {activeModel?.reason ?? t('common.noImageModel')}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex shrink-0 items-center justify-between gap-2 pt-2">
            <div className="text-[10.5px] text-fg-subtle">
              {t('promptPanel.hint')}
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
