import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AssetScope } from '@shared/asset-schema'
import { modelInputs } from '@shared/provider-schema'
import { assetUrl } from '../lib/asset-url'
import {
  isStageNode,
  nodeSize,
  useCanvasStore
} from '../stores/canvas'
import { selectedNodeOutput } from '../stores/canvas-model'
import { useSettingsStore } from '../stores/settings'
import { useUIStore } from '../stores/ui'
import { generateStageFromScene } from './stage-from-scene'
import { useStageStore } from './stageStore'

const PRIVACY_KEY = 'cinelab.scenePrivacyAcknowledged'
const GUIDE_KEY = 'cinelab.stage.guide.v1'

export interface StageCanvasBridge {
  importing: boolean
  generatingScene: boolean
  capturing: boolean
  handleImportReference: () => Promise<void>
  handleImportModel: () => Promise<void>
  handleCapture: () => Promise<void>
  handleGenerateFromScene: () => void
  runGenerateFromScene: (asset?: {
    path: string
    scope?: AssetScope
  }) => Promise<void>
  sceneModelKey: string
  setSceneModelKey: (key: string) => void
  sceneModelOptions: Array<{ value: string; label: string }>
  stageReferenceImage: () => ReturnType<typeof selectedNodeOutput>
  panoramaCandidates: () => Array<{ id: string; label: string; url: string }>
  handlePanoramaBackground: (url: string) => void
  privacyOpen: boolean
  setPrivacyOpen: (open: boolean) => void
  confirmPrivacy: () => void
  guideVisible: boolean
  dismissGuide: () => void
}

/**
 * 导演台与画布/主进程桥接的共用逻辑（桌面 StageWindow 与移动端共用）：
 * 导入参考图、导入模型、截图回画布、场景图→白模（含隐私确认）、全景背景、新手向导状态。
 */
export function useStageCanvasBridge(): StageCanvasBridge {
  const { t } = useTranslation('stage')
  const doc = useStageStore((state) => state.doc)
  const loading = useStageStore((state) => state.loading)
  const providers = useSettingsStore((state) => state.providers)
  const [importing, setImporting] = useState(false)
  const [generatingScene, setGeneratingScene] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [sceneModelKey, setSceneModelKey] = useState('')
  const [guideDismissed, setGuideDismissed] = useState(
    () => window.localStorage.getItem(GUIDE_KEY) === '1'
  )

  const sceneModelOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = []
    for (const provider of providers) {
      if (!provider.hasKey) continue
      for (const model of provider.models) {
        if (model.capability !== 'text.chat') continue
        if (!modelInputs(model).includes('image')) continue
        options.push({
          value: `${provider.id}/${model.id}`,
          label: `${provider.name} · ${model.name}`
        })
      }
    }
    return options
  }, [providers])

  const stageReferenceImage = useCallback((): ReturnType<
    typeof selectedNodeOutput
  > => {
    const nodeId = useStageStore.getState().nodeId
    if (!nodeId) return null
    const canvas = useCanvasStore.getState()
    for (const edge of canvas.edges) {
      if (edge.target !== nodeId) continue
      const source = canvas.nodes.find((item) => item.id === edge.source)
      const output = source ? selectedNodeOutput(source) : null
      if (output?.kind === 'image') return output
    }
    return null
  }, [])

  const panoramaCandidates = useCallback((): Array<{
    id: string
    label: string
    url: string
  }> => {
    const canvas = useCanvasStore.getState()
    const list: Array<{ id: string; label: string; url: string }> = []
    for (const node of canvas.nodes) {
      if (
        node.type !== 'cine' &&
        node.type !== 'film' &&
        node.type !== 'studio'
      ) {
        continue
      }
      const output = selectedNodeOutput(node)
      if (!output || output.kind !== 'image') continue
      if (node.data.kind !== 'image') continue
      list.push({
        id: node.id,
        label: node.data.title || t('window.panoramaImage'),
        url: assetUrl(output.path, output.scope)
      })
    }
    return list
  }, [t])

  const handlePanoramaBackground = useCallback((url: string): void => {
    const state = useStageStore.getState()
    if (!state.doc) return
    state.applyCommands([
      { type: 'setBackground', background: { kind: 'panorama', value: url } }
    ])
  }, [])

  const runGenerateFromScene = useCallback(
    async (asset?: { path: string; scope?: AssetScope }): Promise<void> => {
      const output = asset ?? stageReferenceImage()
      if (!output) return
      setGeneratingScene(true)
      try {
        const generated = await generateStageFromScene({
          imagePath: output.path,
          imageScope: output.scope,
          modelKey: sceneModelKey || undefined
        })
        if (generated.warnings?.length) {
          useStageStore.setState({ error: generated.warnings.join('；') })
        }
      } catch (error) {
        useStageStore.setState({
          error: error instanceof Error ? error.message : String(error)
        })
      } finally {
        setGeneratingScene(false)
      }
    },
    [sceneModelKey, stageReferenceImage]
  )

  const handleImportReference = useCallback(async (): Promise<void> => {
    const state = useStageStore.getState()
    if (!state.doc || importing || generatingScene) return
    if (!state.nodeId) return
    const canvas = useCanvasStore.getState()
    const stageNode = canvas.nodes.find((node) => node.id === state.nodeId)
    if (!stageNode || !isStageNode(stageNode)) {
      useStageStore.setState({ error: t('window.errorNoStageNode') })
      return
    }

    setImporting(true)
    try {
      const asset = await window.api.scene.pickImage()
      if (!asset) return

      const size = nodeSize(stageNode)
      const ids = canvas.addAssetNodes(
        'image',
        {
          x: stageNode.position.x - Math.max(320, size.width + 80),
          y: stageNode.position.y
        },
        [asset],
        '参考图',
        undefined,
        undefined,
        true
      )
      const imageId = ids[0]
      if (!imageId) throw new Error(t('window.errorReferenceNode'))

      useCanvasStore.getState().onConnect({
        source: imageId,
        target: stageNode.id
      })

      const latest = useCanvasStore.getState()
      const oldImageEdges = latest.edges.filter((edge) => {
        if (edge.target !== stageNode.id || edge.source === imageId) return false
        const source = latest.nodes.find((node) => node.id === edge.source)
        return source ? selectedNodeOutput(source)?.kind === 'image' : false
      })
      if (oldImageEdges.length > 0) {
        latest.removeEdges(oldImageEdges.map((edge) => edge.id))
      }

      useUIStore
        .getState()
        .showToast(t('window.importReferenceDone'))
    } catch (error) {
      useStageStore.setState({
        error: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setImporting(false)
    }
  }, [generatingScene, importing, t])

  const handleImportModel = useCallback(async (): Promise<void> => {
    const state = useStageStore.getState()
    if (!state.doc || importing || generatingScene) return
    setImporting(true)
    try {
      const asset = await window.api.scene.pickModel()
      if (!asset) return
      state.addObject('gltf', asset.path)
    } catch (error) {
      useStageStore.setState({
        error: error instanceof Error ? error.message : String(error)
      })
    } finally {
      setImporting(false)
    }
  }, [generatingScene, importing])

  const handleCapture = useCallback(async (): Promise<void> => {
    if (capturing) return
    const dataUrl = useStageStore.getState().capture()
    if (!dataUrl) {
      useStageStore.setState({ error: t('window.errorCaptureViewport') })
      return
    }

    const state = useStageStore.getState()
    if (!state.doc || !state.nodeId) return
    const canvas = useCanvasStore.getState()
    const stageNode = canvas.nodes.find((node) => node.id === state.nodeId)
    if (!stageNode || !isStageNode(stageNode)) return

    setCapturing(true)
    try {
      const asset = await window.api.stage.capture({
        stageId: state.doc.stageId,
        dataUrl
      })
      const size = nodeSize(stageNode)
      const ids = canvas.addAssetNodes(
        'image',
        {
          x: stageNode.position.x + size.width + 80,
          y: stageNode.position.y
        },
        [asset],
        '导演台截图',
        stageNode.id,
        undefined,
        true
      )
      useUIStore
        .getState()
        .showToast(
          ids.length > 0 ? t('window.captureAdded') : t('window.captureSaved')
        )
    } catch (captureError) {
      useStageStore.setState({
        error:
          captureError instanceof Error
            ? captureError.message
            : t('window.captureFailed')
      })
    } finally {
      setCapturing(false)
    }
  }, [capturing, t])

  const handleGenerateFromScene = useCallback((): void => {
    if (window.localStorage.getItem(PRIVACY_KEY) !== '1') {
      setPrivacyOpen(true)
      return
    }
    void runGenerateFromScene()
  }, [runGenerateFromScene])

  const confirmPrivacy = useCallback((): void => {
    window.localStorage.setItem(PRIVACY_KEY, '1')
    setPrivacyOpen(false)
    void runGenerateFromScene()
  }, [runGenerateFromScene])

  const dismissGuide = useCallback((): void => {
    setGuideDismissed(true)
    window.localStorage.setItem(GUIDE_KEY, '1')
  }, [])

  const guideVisible = Boolean(
    !loading &&
      doc &&
      !guideDismissed &&
      doc.objects.length === 0 &&
      doc.cameras.length === 0 &&
      doc.shots.length === 0
  )

  return {
    importing,
    generatingScene,
    capturing,
    handleImportReference,
    handleImportModel,
    handleCapture,
    handleGenerateFromScene,
    runGenerateFromScene,
    sceneModelKey,
    setSceneModelKey,
    sceneModelOptions,
    stageReferenceImage,
    panoramaCandidates,
    handlePanoramaBackground,
    privacyOpen,
    setPrivacyOpen,
    confirmPrivacy,
    guideVisible,
    dismissGuide
  }
}
