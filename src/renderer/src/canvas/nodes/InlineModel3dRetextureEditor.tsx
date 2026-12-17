import { useMemo, useState } from 'react'
import type { OutputRef } from '@shared/canvas-schema'
import i18n from '../../i18n'
import { useCanvasStore } from '../../stores/canvas'
import { useGenerationStore } from '../../stores/generation'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import { Button, Textarea } from '../../components/ui'
import { InlineModelField } from './InlineModelField'
import type { ImageModelOption } from './inline-generation'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'

const mo = i18n.getFixedT(null, 'canvas-model3d') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

const PRIORITY = ['tripo-h3-5', 'tripo-h3-1', 'meshy-7-5', 'meshy-6-lite']

interface InlineModel3dRetextureEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

/** 3D 模型重贴图：保留几何、仅重绘贴图（Tripo /models/texture、Meshy /openapi/v2/retexture）。 */
export function InlineModel3dRetextureEditor({
  editor,
  current,
  rect
}: InlineModel3dRetextureEditorProps) {
  const providers = useSettingsStore((state) => state.providers)
  const running = useGenerationStore((state) => state.running[editor.nodeId])
  const runGeneration = useGenerationStore((state) => state.run)
  const showToast = useUIStore((state) => state.showToast)
  const close = useUIStore((state) => state.closeInlineEditor)
  const busy = Boolean(running)
  const [selectedKey, setSelectedKey] = useState('')
  const [prompt, setPrompt] = useState('')
  const [error, setError] = useState<string | null>(null)

  const models = useMemo<ImageModelOption[]>(
    () =>
      providers
        .flatMap((provider) =>
          provider.models
            .filter(
              (model) =>
                model.capability === 'model3d.generate' &&
                model.retexture === true
            )
            .map((model) => {
              const reason = provider.hasKey ? undefined : mo('modelOption.noApiKey')
              return {
                key: provider.id + '/' + model.id,
                providerName: provider.name,
                model,
                disabled: Boolean(reason),
                ...(reason ? { reason } : {})
              }
            })
        )
        .sort((a, b) => {
          if (a.disabled !== b.disabled) return a.disabled ? 1 : -1
          const pa = PRIORITY.indexOf(a.model.id)
          const pb = PRIORITY.indexOf(b.model.id)
          return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb)
        }),
    [providers]
  )
  const active =
    models.find((item) => item.key === selectedKey && !item.disabled) ??
    models.find((item) => !item.disabled) ??
    models[0]

  const submit = (): void => {
    if (!active || active.disabled) {
      setError(mo('model3d.retextureNoModel'))
      return
    }
    if (active.model.adapter === 'meshy-3d' && !prompt.trim()) {
      setError(mo('model3d.retextureNeedPrompt'))
      return
    }
    setError(null)
    useCanvasStore.getState().patchNodeData(editor.nodeId, {
      modelKey: active.key
    })
    void runGeneration({
      nodeId: editor.nodeId,
      modelKey: active.key,
      prompt: prompt.trim(),
      params: {},
      retexture: { path: current.path }
    })
    showToast(mo('model3d.retextureSubmitted'))
    close()
  }

  return (
    <NodeEditOverlayShell
      open
      nodeId={editor.nodeId}
      rect={rect}
      mode="retexture"
      title={mo('model3d.retexture')}
      icon="sparkles"
      onClose={close}
      panelWidth={Math.min(520, Math.max(380, rect.width))}
      panelHeight={300}
      panelClassName="flex flex-col gap-2.5"
      overlayClassName="pointer-events-none"
      overlay={<div className="pointer-events-none absolute inset-0" />}
      panel={
        <>
          <div className="text-[12px] font-medium">{mo('model3d.retexture')}</div>
          <div className="text-[11px] text-fg-subtle">
            {mo('model3d.retextureHint')}
          </div>
          <InlineModelField
            models={models}
            value={active?.key ?? ''}
            onChange={setSelectedKey}
            label={mo('model3d.retexture')}
            disabled={busy}
          />
          <Textarea
            value={prompt}
            placeholder={mo('model3d.retexturePromptPlaceholder')}
            disabled={busy}
            onChange={(event) => setPrompt(event.target.value)}
            className="!h-[76px] !min-h-[76px] !resize-none !text-[12px]"
          />
          {error ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {error}
            </div>
          ) : null}
          <div className="flex shrink-0 items-center justify-end gap-1.5 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={close}
            >
              {mo('model3d.cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={busy || !active || active.disabled}
              onClick={submit}
            >
              {busy ? mo('model3d.generating') : mo('model3d.retextureApply')}
            </Button>
          </div>
        </>
      }
    />
  )
}
