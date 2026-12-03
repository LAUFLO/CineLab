import type { DirectorStageDoc, StageShot } from '@shared/stage-schema'

export interface PrevisSliceRange {
  shotId: string
  startMs: number
  endMs: number
  hash: string
}

export interface PrevisCacheEntry {
  sceneId: string
  hash: string
  resolution: '720p' | '1080p'
  path: string
  createdAt: number
  slices: PrevisSliceRange[]
}

const cache = new Map<string, PrevisCacheEntry>()

function hashString(value: string): string {
  let hash = 5381
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) | 0
  }
  return `${(hash >>> 0).toString(16)}-${value.length}`
}

function shotSignature(shot: StageShot): unknown[] {
  return [
    shot.id,
    shot.cameraId,
    shot.durationMs,
    shot.aspect,
    shot.cameraTrack,
    shot.intent,
    shot.actionTracks,
    shot.caption
  ]
}

export function stageDocHash(doc: DirectorStageDoc): string {
  return hashString(
    JSON.stringify({
      objects: doc.objects.map((object) => [
        object.id,
        object.transform,
        object.pose,
        object.visible,
        object.color
      ]),
      cameras: doc.cameras.map((camera) => [
        camera.id,
        camera.position,
        camera.target,
        camera.fov,
        camera.aspect
      ]),
      shots: doc.shots.map(shotSignature),
      background: doc.background,
      lighting: doc.lighting
    })
  )
}

export function shotHash(doc: DirectorStageDoc, shotId: string): string {
  const shot = doc.shots.find((item) => item.id === shotId)
  return shot ? hashString(JSON.stringify(shotSignature(shot))) : ''
}

export function getPrevisCache(
  sceneId: string,
  resolution: '720p' | '1080p'
): PrevisCacheEntry | undefined {
  const entry = cache.get(sceneId)
  if (!entry || entry.resolution !== resolution) return undefined
  return entry
}

export function setPrevisCache(entry: PrevisCacheEntry): void {
  cache.set(entry.sceneId, entry)
}

export function invalidatePrevisCache(sceneId: string): void {
  cache.delete(sceneId)
}
