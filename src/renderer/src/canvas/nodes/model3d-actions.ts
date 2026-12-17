import { NODE_META } from '@shared/canvas-schema'
import { dataUrlToArrayBuffer } from '../../lib/data-url'
import type { Model3dCaptureBg } from '@shared/model3d-capture'
import i18n from '../../i18n'
import { useCanvasStore } from '../../stores/canvas'
import { useUIStore } from '../../stores/ui'
import { getModel3dViewerHandle } from './model3d-viewer-registry'
import { addStageCameraFromPose } from './model3d-stage'

const mo = i18n.getFixedT(null, 'canvas-model3d') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

export interface Model3dActionResult {
  ok: boolean
  error?: string
  createdNodeIds?: string[]
}

function nodeOriginRight(nodeId: string): { x: number; y: number } {
  const node = useCanvasStore.getState().nodes.find((entry) => entry.id === nodeId)
  if (!node) return { x: 0, y: 0 }
  const width =
    node.type === 'cine'
      ? (node.measured?.width ?? NODE_META[node.data.kind].width)
      : NODE_META.model3d.width
  return { x: node.position.x + width + 80, y: node.position.y }
}

async function uploadCapture(dataUrl: string) {
  return window.api.scene.uploadImage({
    name: 'model3d-capture.png',
    mime: 'image/png',
    data: dataUrlToArrayBuffer(dataUrl)
  })
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 截图当前视角：新建 assetOnly 图片节点并自动连线 model3d → image。 */
export async function captureModel3dToImage(
  nodeId: string,
  bg?: Model3dCaptureBg
): Promise<Model3dActionResult> {
  const url = getModel3dViewerHandle(nodeId)?.capture(bg)
  if (!url) return { ok: false, error: mo('model3d.captureNotReady') }
  try {
    const asset = await uploadCapture(url)
    const store = useCanvasStore.getState()
    const prefix = mo('model3d.capturePrefix')
    const existing = store.nodes.filter(
      (entry) =>
        entry.type === 'cine' &&
        entry.data.kind === 'image' &&
        entry.data.title.startsWith(prefix)
    ).length
    const ids = store.addAssetNodes(
      'image',
      nodeOriginRight(nodeId),
      [asset],
      prefix,
      nodeId,
      undefined,
      true
    )
    const imageId = ids[0]
    if (!imageId) return { ok: false, error: mo('model3d.captureFailed', { message: 'no node' }) }
    useCanvasStore
      .getState()
      .patchNodeData(imageId, { title: prefix + ' ' + (existing + 1) })
    useUIStore.getState().showToast(mo('model3d.captureAdded'))
    return { ok: true, createdNodeIds: [imageId] }
  } catch (error) {
    const message = errorText(error)
    return { ok: false, error: mo('model3d.captureFailed', { message }) }
  }
}

/** 环拍 6 视角：逐张入库后生成 3×3 分组图片节点并连一条线到分组。 */
export async function orbitModel3dToGroup(
  nodeId: string
): Promise<Model3dActionResult> {
  const urls = getModel3dViewerHandle(nodeId)?.orbit()
  if (!urls || urls.length === 0) {
    return { ok: false, error: mo('model3d.captureNotReady') }
  }
  try {
    const assets = []
    for (const url of urls) {
      assets.push(await uploadCapture(url))
    }
    const store = useCanvasStore.getState()
    const orbitTitle = mo('model3d.orbitTitle')
    const ids = store.addAssetNodes(
      'image',
      nodeOriginRight(nodeId),
      assets,
      orbitTitle,
      nodeId,
      { columns: 3, groupTitle: orbitTitle, connectGroup: true },
      true
    )
    const labelKeys = [
      'model3d.viewFront',
      'model3d.viewFrontRight',
      'model3d.viewRight',
      'model3d.viewBack',
      'model3d.viewLeft',
      'model3d.viewFrontLeft'
    ]
    ids.forEach((id, index) => {
      const labelKey = labelKeys[index]
      useCanvasStore.getState().patchNodeData(id, {
        title: orbitTitle + ' · ' + (labelKey ? mo(labelKey) : String(index + 1))
      })
    })
    useUIStore.getState().showToast(mo('model3d.orbitAdded'))
    return { ok: true, createdNodeIds: ids }
  } catch (error) {
    return {
      ok: false,
      error: mo('model3d.captureFailed', { message: errorText(error) })
    }
  }
}

export async function addModel3dStageCamera(
  nodeId: string
): Promise<Model3dActionResult> {
  const pose = getModel3dViewerHandle(nodeId)?.stagePose()
  if (!pose) return { ok: false, error: mo('model3d.stageViewerNotReady') }
  try {
    const result = await addStageCameraFromPose(nodeId, pose)
    if (result.ok) {
      useUIStore.getState().showToast(
        result.objectSupported
          ? mo('model3d.stageCameraAdded', {
              name: result.name,
              stage: result.stageName
            })
          : mo('model3d.stageCameraAddedNoObject', {
              name: result.name,
              stage: result.stageName
            })
      )
      return { ok: true }
    }
    return { ok: false, error: result.error }
  } catch (error) {
    return {
      ok: false,
      error: mo('model3d.stageCameraFailed', { message: errorText(error) })
    }
  }
}
