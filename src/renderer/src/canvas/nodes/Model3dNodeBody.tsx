import { useEffect, useRef } from 'react'
import i18n from '../../i18n'
import { useCanvasStore } from '../../stores/canvas'
import { useGenerationStore } from '../../stores/generation'
import type { CineNodeData, OutputRef } from '@shared/canvas-schema'
import { dataUrlToArrayBuffer } from '../../lib/data-url'
import { Icon } from '../../components/Icon'
import { normalizeModel3dCaptureBg } from '@shared/model3d-capture'
import { Model3dViewer, type Model3dViewerApi } from './Model3dViewer'
import { registerModel3dViewer } from './model3d-viewer-registry'

const mo = i18n.getFixedT(null, 'canvas-model3d') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

function extOf(path: string): string {
  return path.split('.').pop()?.toLowerCase() ?? ''
}

interface Model3dNodeBodyProps {
  nodeId: string
  data: CineNodeData
  current?: OutputRef | null
}

export function Model3dNodeBody({ nodeId, data, current }: Model3dNodeBodyProps) {
  const patchNodeData = useCanvasStore((state) => state.patchNodeData)
  const running = useGenerationStore((state) => state.running[nodeId])
  const busy =
    Boolean(running) || data.status === 'running' || data.status === 'queued'
  const viewerApiRef = useRef<Model3dViewerApi | null>(null)

  useEffect(
    () =>
      registerModel3dViewer(nodeId, {
        capture: (bg) => viewerApiRef.current?.capture(bg) ?? null,
        orbit: () => viewerApiRef.current?.orbit() ?? null,
        stagePose: () => viewerApiRef.current?.stagePose() ?? null,
        resetView: () => viewerApiRef.current?.resetView()
      }),
    [nodeId]
  )

  const saveThumbnail = async (dataUrl: string): Promise<void> => {
    if (!current || current.kind !== 'model') return
    const outputId = current.id
    const modelPath = current.path
    try {
      const thumbPath = await window.api.scene.saveModelThumb({
        path: modelPath,
        data: dataUrlToArrayBuffer(dataUrl)
      })
      if (!thumbPath) return
      const store = useCanvasStore.getState()
      const node = store.nodes.find((entry) => entry.id === nodeId)
      if (!node || node.type !== 'cine') return
      const outputs = (node.data.outputs ?? []).map((output) =>
        output.id === outputId ? { ...output, thumbPath } : output
      )
      store.patchNodeData(nodeId, { outputs })
    } catch {
      // 缩略图失败不影响模型查看与生成
    }
  }

  const captureBg = normalizeModel3dCaptureBg(data.model3dCaptureBg)

  return (
    <div className="relative flex h-full w-full flex-col">
      <div className="relative min-h-0 flex-1">
        {current ? (
          <Model3dViewer
            path={current.path}
            scope={current.scope}
            ext={extOf(current.path)}
            title={current.path.split('/').pop() ?? current.path}
            loadingText={mo('model3d.loading')}
            failedText={mo('model3d.loadFailed')}
            unsupportedText={mo('model3d.unsupportedFormat')}
            captureBg={captureBg}
            needsThumbnail={Boolean(
              current.kind === 'model' && !current.thumbPath
            )}
            initialView={
              data.model3dView &&
              data.model3dView.path === current.path &&
              data.model3dView
                ? data.model3dView
                : null
            }
            onViewChange={(view) => patchNodeData(nodeId, { model3dView: view })}
            onThumbnail={(dataUrl) => void saveThumbnail(dataUrl)}
            apiRef={viewerApiRef}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-surface px-4 text-center text-fg-subtle">
            <Icon name="model3d" size={34} />
            <div className="text-[11px] leading-[1.5]">{mo('model3d.emptyHint')}</div>
          </div>
        )}
      </div>
      {busy ? (
        <div className="absolute bottom-0 left-0 right-0 !h-1 bg-surface-hover">
          <div
            className="h-full bg-accent transition-[width] duration-200"
            style={{ width: String(Math.max(4, Math.min(100, data.progress ?? 8))) + '%' }}
          />
        </div>
      ) : null}
    </div>
  )
}
