import type { Model3dCaptureBg } from '@shared/model3d-capture'
import type { Model3dStageCameraPose } from './Model3dViewer'

export interface Model3dViewerHandle {
  capture: (bg?: Model3dCaptureBg) => string | null
  orbit: () => string[] | null
  stagePose: () => Model3dStageCameraPose | null
  resetView: () => void
}

const handles = new Map<string, Model3dViewerHandle>()

export function registerModel3dViewer(
  nodeId: string,
  handle: Model3dViewerHandle
): () => void {
  handles.set(nodeId, handle)
  return () => {
    if (handles.get(nodeId) === handle) handles.delete(nodeId)
  }
}

export function getModel3dViewerHandle(
  nodeId: string
): Model3dViewerHandle | undefined {
  return handles.get(nodeId)
}
