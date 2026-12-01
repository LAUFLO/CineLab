import { useEffect, useMemo, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import { Button } from '../../components/ui'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore } from '../../stores/ui'
import {
  listImageModels,
  runImageOperation
} from '../nodes/inline-generation'
import { NodeEditOverlayShell } from '../nodes/NodeEditOverlayShell'
import { paramsForReference } from '../nodes/reference-params'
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
  const { t } = useTranslation('canvas-overlays')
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
      setError(t('common.noImageModel'))
      return
    }
    setError(null)
    setGenerating(true)
    try {
      const targetId = runImageOperation({
        nodeId,
        current,
        opId: 'portrait',
        label: t('portrait.runLabel'),
        prompt: buildPortraitTexturePrompt('', settings),
        modelKey: activeModel.key,
        model: activeModel.model,
        params,
        metadata: { portraitTexture: settings }
      })
      if (!targetId) {
        setError(t('common.createNodeFailed'))
        return
      }
      showToast(t('portrait.submitted', { label: t('portrait.runLabel') }))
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
      title={t('portrait.title')}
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
          {t('portrait.reset')}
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


