import { useEffect, useMemo, useState, type RefObject } from 'react'
import type { OutputRef } from '@shared/canvas-schema'
import type { ModelDef } from '@shared/provider-schema'
import { Button } from '../../components/ui'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore } from '../../stores/ui'
import {
  defaultParams,
  listImageModels,
  runImageOperation
} from '../nodes/inline-generation'
import { NodeEditOverlayShell } from '../nodes/NodeEditOverlayShell'
import { PortraitPanel } from './PortraitPanel'
import {
  DEFAULT_PORTRAIT_TEXTURE_SETTINGS,
  buildPortraitTexturePrompt,
  normalizePortraitTextureSettings
} from './portrait-texture'

interface PortraitOverlayProps {
  open: boolean
  nodeId: string
  current: OutputRef
  src: string
  cardRef: RefObject<HTMLDivElement | null>
  initialSettings?: unknown
  onClose: () => void
}

export function PortraitOverlay({
  open,
  nodeId,
  current,
  src,
  cardRef,
  initialSettings,
  onClose
}: PortraitOverlayProps) {
  const providers = useSettingsStore((state) => state.providers)
  const showToast = useUIStore((state) => state.showToast)
  const models = useMemo(() => listImageModels(providers), [providers])
  const availableModels = useMemo(
    () => models.filter((item) => !item.disabled),
    [models]
  )
  const [settings, setSettings] = useState(() =>
    normalizePortraitTextureSettings(initialSettings)
  )
  const [modelKey, setModelKey] = useState('')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeModel =
    models.find((item) => item.key === modelKey) ??
    availableModels[0] ??
    models[0]

  useEffect(() => {
    if (!open) return
    setSettings(normalizePortraitTextureSettings(initialSettings))
  }, [open, initialSettings])

  useEffect(() => {
    if (modelKey) return
    const first = availableModels[0]?.key ?? models[0]?.key
    if (first) setModelKey(first)
  }, [availableModels, modelKey, models])

  const params = useMemo(
    () =>
      activeModel
        ? paramsForReference(activeModel.model, current)
        : ({} as Record<string, unknown>),
    [activeModel, current]
  )

  const submit = (): void => {
    if (generating) return
    if (!activeModel || activeModel.disabled) {
      setError('没有可用的图片模型')
      return
    }
    setError(null)
    setGenerating(true)
    try {
      const targetId = runImageOperation({
        nodeId,
        current,
        opId: 'portrait',
        label: '人像质感调节',
        prompt: buildPortraitTexturePrompt('', settings),
        modelKey: activeModel.key,
        model: activeModel.model,
        params,
        metadata: { portraitTexture: settings }
      })
      if (!targetId) {
        setError('无法创建结果节点')
        return
      }
      showToast('已提交「人像质感调节」生成')
      onClose()
    } finally {
      setGenerating(false)
    }
  }

  return (
    <NodeEditOverlayShell
      open={open}
      nodeId={nodeId}
      cardRef={cardRef}
      mode="portrait"
      title="人像质感"
      icon="sparkles"
      onClose={onClose}
      panelHeight={320}
      toolbarActions={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="!h-7 !px-2 !text-[10.5px]"
          onClick={() =>
            setSettings({ ...DEFAULT_PORTRAIT_TEXTURE_SETTINGS })
          }
          disabled={generating}
        >
          恢复默认
        </Button>
      }
      overlay={<img src={src} alt="" draggable={false} className="h-full w-full object-cover" />}
      panel={
        <PortraitPanel
          settings={settings}
          onChange={setSettings}
          models={models}
          modelKey={activeModel?.key ?? ''}
          onModelChange={setModelKey}
          onGenerate={submit}
          generating={generating}
          error={error}
        />
      }
    />
  )
}

function paramsForReference(
  model: ModelDef,
  current: OutputRef
): Record<string, unknown> {
  const params = defaultParams(model)
  const width = Math.max(1, Math.round(current.width ?? 0))
  const height = Math.max(1, Math.round(current.height ?? 0))
  if (width <= 1 || height <= 1) return params

  const sourceRatio = width / height
  for (const param of model.params) {
    if (param.key === 'ratio' || param.key === 'aspect_ratio') {
      const best = (param.options ?? [])
        .flatMap((option) => {
          const [w, h] = option.label.split(':').map(Number)
          return w && h ? [{ option, ratio: w / h }] : []
        })
        .sort(
          (a, b) =>
            Math.abs(a.ratio - sourceRatio) -
            Math.abs(b.ratio - sourceRatio)
        )[0]
      if (best) params[param.key] = best.option.value
    } else if (param.key === 'size') {
      const size = `${width}x${height}`
      const match = (param.options ?? []).find(
        (option) => String(option.value).toLowerCase() === size
      )
      if (match) params[param.key] = match.value
      else if (param.allowCustom) params[param.key] = size
    } else if (param.key === 'count' || param.key === 'n') {
      params[param.key] = 1
    }
  }
  return params
}
