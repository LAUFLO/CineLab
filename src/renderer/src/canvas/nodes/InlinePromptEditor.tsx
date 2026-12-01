import { useEffect, useState } from 'react'
import type { OutputRef } from '@shared/canvas-schema'
import { OPERATION_MODEL_PRESETS } from '@shared/operation-model-presets'
import { Button, Textarea } from '../../components/ui'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'
import { usePreferencesStore } from '../../stores/preferences'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import { listImageModels, runImageOperation } from './inline-generation'
import { InlineModelField } from './InlineModelField'

interface InlinePromptEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

const OPERATION_LABEL: Record<string, string> = {
  panorama: '720 度全景图',
  'time-shift': '画面推演',
  'grid-generate': '九宫格'
}

const ITEM_LABEL: Record<string, string> = {
  after: '3 秒后',
  before: '5 秒前',
  multi: '多机位九宫格',
  story: '剧情推演四宫格'
}

function labelOf(editor: InlineEditorState): string {
  const base = OPERATION_LABEL[editor.operationId] ?? '生成'
  const item = editor.itemId ? ITEM_LABEL[editor.itemId] : undefined
  return item ? `${base} · ${item}` : base
}

/** 只需要「模型 + 提示词」的生成操作，统一走节点原位面板而不是居中弹窗。 */
export function InlinePromptEditor({
  editor,
  current,
  rect
}: InlinePromptEditorProps) {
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

  const label = labelOf(editor)
  const nodeLabel = editor.itemId
    ? (ITEM_LABEL[editor.itemId] ?? label)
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
      setError('请填写提示词')
      return
    }
    if (!activeModel || activeModel.disabled) {
      setError(activeModel?.reason ?? '没有可用的图片模型')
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
        setError('无法创建结果节点')
        return
      }
      showToast(`已提交「${label}」生成`)
      close()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '提交失败')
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
            结果会创建一个新节点，并自动连到当前节点
          </div>

          <InlineModelField
            models={models}
            value={activeModel?.key ?? ''}
            onChange={setModelKey}
            label={`${label}模型`}
            disabled={running}
          />

          <Textarea
            value={prompt}
            onChange={(event) => {
              setPrompt(event.target.value)
              setSavedNotice(false)
            }}
            placeholder="可微调提示词"
            className="!h-[112px] !min-h-[112px] !resize-none !text-[12px]"
            disabled={running}
          />

          <div className="flex items-center justify-between gap-2 text-[11px] text-fg-subtle">
            <span className="truncate">
              {savedPrompt
                ? savedNotice
                  ? '已保存'
                  : '已保存自定义提示词'
                : '当前使用默认提示词'}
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
                  恢复默认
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
                保存
              </Button>
            </div>
          </div>

          {!activeModel || activeModel.disabled ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {activeModel?.reason ??
                '没有可用的图片模型，请在设置中配置模型供应商'}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex shrink-0 items-center justify-between gap-2 pt-2">
            <div className="text-[10.5px] text-fg-subtle">
              建议选择支持图生图的模型；提示词可以按需微调
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={close}
                disabled={running}
              >
                取消
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={submit}
                disabled={running || !activeModel || activeModel.disabled}
              >
                {running ? '提交中…' : '生成'}
              </Button>
            </div>
          </div>
        </>
      }
    />
  )
}
