import { sharedT } from './i18n'
import {
  DEFAULT_PREVIEW_OPTIONS,
  STAGE_ASPECTS,
  STAGE_EASINGS,
  STAGE_LIMITS,
  STAGE_OBJECT_TYPES,
  cloneStageDoc,
  type ActionTrack,
  type CameraKeyframe,
  type StageShotIntent,
  type DirectorStageDoc,
  type PreviewOptions,
  type StageBackground,
  type StageCamera,
  type StageLightingOverride,
  type StageObject,
  type StageProgram,
  type StagePath,
  type StageShot,
  type StageTransform,
  type StageVec3,
  validateStagePath
} from './stage-schema'

export type StageCommand =
  | { type: 'addObject'; object: StageObject }
  | { type: 'removeObject'; objectId: string }
  | {
      type: 'transformObject'
      objectId: string
      transform: Partial<StageTransform>
    }
  | { type: 'setPose'; objectId: string; pose: string }
  | { type: 'setColor'; objectId: string; color: string }
  | { type: 'setVisible'; objectId: string; visible: boolean }
  | { type: 'setName'; objectId: string; name: string }
  | { type: 'setParent'; objectId: string; parentId: string | null }
  | { type: 'addCamera'; camera: StageCamera }
  | {
      type: 'updateCamera'
      cameraId: string
      patch: Partial<Omit<StageCamera, 'id'>>
    }
  | { type: 'removeCamera'; cameraId: string }
  | { type: 'addShot'; shot: StageShot }
  | {
      type: 'updateShot'
      shotId: string
      patch: Partial<Omit<StageShot, 'id'>>
    }
  | { type: 'removeShot'; shotId: string }
  | { type: 'setCameraTrack'; shotId: string; track: CameraKeyframe[] }
  | {
      type: 'setShotIntent'
      shotId: string
      intent: StageShotIntent
      track: CameraKeyframe[]
      solvedAt: string
    }
  | { type: 'clearShotIntent'; shotId: string }
  | { type: 'setActionTrack'; shotId: string; track: ActionTrack }
  | { type: 'addPath'; shotId: string; path: StagePath }
  | {
      type: 'updatePath'
      shotId: string
      pathId: string
      patch: Partial<Omit<StagePath, 'id'>>
    }
  | { type: 'removePath'; shotId: string; pathId: string }
  | {
      type: 'setPathVisible'
      shotId: string
      pathId: string
      visible: boolean
    }
  | { type: 'setActiveCamera'; cameraId: string | null }
  | { type: 'setBackground'; background: StageBackground }
  | { type: 'setProgram'; program?: StageProgram }
  | { type: 'setLighting'; lighting?: StageLightingOverride }
  | {
      type: 'replaceCoverage'
      cameras: StageCamera[]
      shots: StageShot[]
      mode: 'append' | 'replace'
    }
  | { type: 'captureFrame'; cameraId: string; shotId?: string }
  | {
      type: 'renderPreview'
      shotId: string
      options?: PreviewOptions
    }

export type StageEffect =
  | { type: 'capture-frame'; cameraId: string; shotId?: string }
  | { type: 'render-preview'; shotId: string; options: PreviewOptions }

export interface StageChange {
  createdObjectIds: string[]
  updatedObjectIds: string[]
  deletedObjectIds: string[]
  createdCameraIds: string[]
  updatedCameraIds: string[]
  deletedCameraIds: string[]
  createdShotIds: string[]
  updatedShotIds: string[]
  deletedShotIds: string[]
  activeCameraChanged: boolean
  backgroundChanged: boolean
  programChanged: boolean
  lightingChanged: boolean
}

export interface StageCommandResult {
  ok: boolean
  doc: DirectorStageDoc
  change: StageChange
  effects: StageEffect[]
  error?: string
}

export interface StageApplyResult extends StageCommandResult {
  applied: number
}

export function emptyStageChange(): StageChange {
  return {
    createdObjectIds: [],
    updatedObjectIds: [],
    deletedObjectIds: [],
    createdCameraIds: [],
    updatedCameraIds: [],
    deletedCameraIds: [],
    createdShotIds: [],
    updatedShotIds: [],
    deletedShotIds: [],
    activeCameraChanged: false,
    backgroundChanged: false,
    programChanged: false,
    lightingChanged: false
  }
}

function pushUnique(list: string[], id: string): void {
  if (!list.includes(id)) list.push(id)
}

function mergeChange(target: StageChange, source: StageChange): void {
  for (const id of source.createdObjectIds) pushUnique(target.createdObjectIds, id)
  for (const id of source.updatedObjectIds) pushUnique(target.updatedObjectIds, id)
  for (const id of source.deletedObjectIds) pushUnique(target.deletedObjectIds, id)
  for (const id of source.createdCameraIds) pushUnique(target.createdCameraIds, id)
  for (const id of source.updatedCameraIds) pushUnique(target.updatedCameraIds, id)
  for (const id of source.deletedCameraIds) pushUnique(target.deletedCameraIds, id)
  for (const id of source.createdShotIds) pushUnique(target.createdShotIds, id)
  for (const id of source.updatedShotIds) pushUnique(target.updatedShotIds, id)
  for (const id of source.deletedShotIds) pushUnique(target.deletedShotIds, id)
  target.activeCameraChanged ||= source.activeCameraChanged
  target.backgroundChanged ||= source.backgroundChanged
  target.programChanged ||= source.programChanged
  target.lightingChanged ||= source.lightingChanged
}

function fail(
  doc: DirectorStageDoc,
  error: string
): StageCommandResult {
  return { ok: false, doc, change: emptyStageChange(), effects: [], error }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isName(
  value: unknown,
  max: number = STAGE_LIMITS.maxNameLength
): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= max
  )
}

function isVec3(value: unknown): value is StageVec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => isFiniteNumber(item))
  )
}

function validateTransform(
  transform: Partial<StageTransform>
): string | null {
  for (const key of ['position', 'rotation', 'scale'] as const) {
    const value = transform[key]
    if (value !== undefined && !isVec3(value)) {
      return sharedT('errors', 'validation.stage.mustBeVec3', { path: key })
    }
  }
  return null
}

function validateCamera(camera: StageCamera): string | null {
  if (!isName(camera.id) || !isName(camera.name)) return sharedT('errors', 'validation.stage.cameraIdOrNameInvalid')
  if (!isVec3(camera.position) || !isVec3(camera.target)) {
    return sharedT('errors', 'validation.stage.cameraPositionInvalid')
  }
  if (!isFiniteNumber(camera.fov) || camera.fov < 10 || camera.fov > 120) {
    return sharedT('errors', 'validation.stage.cameraFovInvalid')
  }
  if (camera.aspect !== undefined && !STAGE_ASPECTS.includes(camera.aspect)) {
    return sharedT('errors', 'validation.stage.cameraAspectInvalid')
  }
  return null
}

function validateCameraTrack(
  track: CameraKeyframe[],
  durationMs: number
): string | null {
  if (!Array.isArray(track)) return sharedT('errors', 'validation.stage.mustBeArray', {
      path: 'cameraTrack'
    })
  if (track.length > STAGE_LIMITS.maxCameraTrackKeys) {
    return sharedT('errors', 'validation.stage.cameraTrackTooManyKeys')
  }
  for (const [index, key] of track.entries()) {
    if (
      !isFiniteNumber(key.timeMs) ||
      key.timeMs < 0 ||
      key.timeMs > durationMs
    ) {
      return sharedT('errors', 'validation.stage.cameraKeyTimeExceedsShot', {
        index: index + 1
      })
    }
    if (!isVec3(key.position) || !isVec3(key.target)) {
      return sharedT('errors', 'validation.stage.cameraKeyPositionInvalid', {
        index: index + 1
      })
    }
    if (!isFiniteNumber(key.fov) || key.fov < 10 || key.fov > 120) {
      return sharedT('errors', 'validation.stage.cameraKeyFovInvalid', {
        index: index + 1
      })
    }
    if (key.easing !== undefined && !STAGE_EASINGS.includes(key.easing)) {
      return sharedT('errors', 'validation.stage.cameraKeyEasingInvalid', {
        index: index + 1
      })
    }
  }
  return null
}

function validateActionTrack(
  track: ActionTrack,
  objectIds: Set<string>,
  durationMs: number
): string | null {
  if (!objectIds.has(track.objectId)) return sharedT('errors', 'validation.stage.actionTrackObjectMissing')
  if (!Array.isArray(track.keys)) return sharedT('errors', 'validation.stage.actionTrackKeysMustBeArray')
  if (track.keys.length > STAGE_LIMITS.maxActionTrackKeys) {
    return sharedT('errors', 'validation.stage.actionTrackTooManyKeys')
  }
  for (const [index, key] of track.keys.entries()) {
    if (
      !isFiniteNumber(key.timeMs) ||
      key.timeMs < 0 ||
      key.timeMs > durationMs
    ) {
      return sharedT('errors', 'validation.stage.actionKeyTimeExceedsShot', {
        index: index + 1
      })
    }
    if (key.position !== undefined && !isVec3(key.position)) {
      return sharedT('errors', 'validation.stage.actionKeyPositionInvalid', {
        index: index + 1
      })
    }
    if (key.rotation !== undefined && !isVec3(key.rotation)) {
      return sharedT('errors', 'validation.stage.actionKeyRotationInvalid', {
        index: index + 1
      })
    }
    if (key.pose !== undefined && !isName(key.pose)) {
      return sharedT('errors', 'validation.stage.actionKeyPoseInvalid', {
        index: index + 1
      })
    }
    if (key.easing !== undefined && !STAGE_EASINGS.includes(key.easing)) {
      return sharedT('errors', 'validation.stage.actionKeyEasingInvalid', {
        index: index + 1
      })
    }
  }
  return null
}

function validateShot(
  shot: StageShot,
  cameraIds: Set<string>,
  objectIds: Set<string>
): string | null {
  if (!isName(shot.id)) return sharedT('errors', 'validation.stage.shotIdInvalid')
  if (shot.name !== undefined && !isName(shot.name)) return sharedT('errors', 'validation.stage.shotNameInvalid')
  if (shot.caption !== undefined && !isName(shot.caption, 500)) {
    return sharedT('errors', 'validation.stage.shotCaptionInvalid')
  }
  if (!cameraIds.has(shot.cameraId)) return sharedT('errors', 'validation.stage.shotCameraMissing')
  if (
    !isFiniteNumber(shot.durationMs) ||
    shot.durationMs < 1 ||
    shot.durationMs > STAGE_LIMITS.maxDurationMs
  ) {
    return sharedT('errors', 'validation.stage.shotDurationOutOfRange', {
      max: STAGE_LIMITS.maxDurationMs
    })
  }
  if (!STAGE_ASPECTS.includes(shot.aspect)) return sharedT('errors', 'validation.stage.shotAspectInvalid')

  if (shot.cameraTrack !== undefined) {
    const error = validateCameraTrack(shot.cameraTrack, shot.durationMs)
    if (error) return error
  }

  if (shot.actionTracks !== undefined) {
    for (const track of shot.actionTracks) {
      const error = validateActionTrack(track, objectIds, shot.durationMs)
      if (error) return error
    }
  }

  return null
}

function validateProgram(
  program: StageProgram,
  shots: StageShot[]
): string | null {
  if (program.version !== 1) return sharedT('errors', 'validation.stage.programVersionInvalid')
  if (!Array.isArray(program.entries)) return sharedT('errors', 'validation.stage.programEntriesMustBeArray')
  if (program.entries.length > STAGE_LIMITS.maxProgramEntries) {
    return sharedT('errors', 'validation.stage.programTooManyEntries', {
      max: STAGE_LIMITS.maxProgramEntries
    })
  }
  const shotIds = new Set(shots.map((shot) => shot.id))
  for (const [index, entry] of program.entries.entries()) {
    if (!shotIds.has(entry.shotId)) {
      return sharedT('errors', 'validation.stage.programShotMissing', {
        index: index + 1
      })
    }
    if (
      entry.startMs !== undefined &&
      (!isFiniteNumber(entry.startMs) || entry.startMs < 0)
    ) {
      return sharedT('errors', 'validation.stage.programStartInvalid', {
        index: index + 1
      })
    }
    if (
      entry.front !== undefined &&
      (!isFiniteNumber(entry.front) ||
        !Number.isInteger(entry.front) ||
        entry.front < 0 ||
        entry.front > 1_000_000)
    ) {
      return sharedT('errors', 'validation.stage.programFrontInvalid', {
        index: index + 1
      })
    }
  }
  return null
}

function sortByTime<T extends { timeMs: number }>(keys: T[]): T[] {
  return [...keys].sort((a, b) => a.timeMs - b.timeMs)
}

function clampPreviewOptions(options: PreviewOptions): PreviewOptions {
  const resolution =
    options.resolution === '1080p' ? '1080p' : '720p'
  const fps = options.fps === 30 ? 30 : 24
  return { resolution, fps, format: 'mp4' }
}

function findObject(
  doc: DirectorStageDoc,
  objectId: string
): StageObject | undefined {
  return doc.objects.find((object) => object.id === objectId)
}

function findCamera(
  doc: DirectorStageDoc,
  cameraId: string
): StageCamera | undefined {
  return doc.cameras.find((camera) => camera.id === cameraId)
}

function findShot(
  doc: DirectorStageDoc,
  shotId: string
): StageShot | undefined {
  return doc.shots.find((shot) => shot.id === shotId)
}

export function applyStageCommand(
  doc: DirectorStageDoc,
  command: StageCommand
): StageCommandResult {
  const change = emptyStageChange()
  const effects: StageEffect[] = []
  const next = cloneStageDoc(doc)

  switch (command.type) {
    case 'addObject': {
      const object = command.object
      if (!isName(object.id) || !isName(object.name)) {
        return fail(doc, sharedT('errors', 'validation.stage.objectIdOrNameInvalid'))
      }
      if (!STAGE_OBJECT_TYPES.includes(object.type)) {
        return fail(doc, sharedT('errors', 'validation.stage.objectTypeInvalid'))
      }
      if (findObject(doc, object.id)) {
        return fail(
          doc,
          sharedT('errors', 'validation.stage.objectExists', {
            id: object.id
          })
        )
      }
      if (next.objects.length >= STAGE_LIMITS.maxObjects) {
        return fail(doc, sharedT('errors', 'validation.stage.tooManyObjects'))
      }
      const transformError = validateTransform(object.transform)
      if (transformError) return fail(doc, transformError)
      if (
        object.parentId !== undefined &&
        (!findObject(doc, object.parentId) || object.parentId === object.id)
      ) {
        return fail(doc, sharedT('errors', 'validation.stage.parentMissing'))
      }
      if (object.count !== undefined) {
        if (
          !Number.isInteger(object.count) ||
          object.count < 1 ||
          object.count > 100
        ) {
          return fail(doc, sharedT('errors', 'validation.stage.crowdCountInvalid'))
        }
      }
      next.objects = [...next.objects, object]
      change.createdObjectIds.push(object.id)
      break
    }

    case 'removeObject': {
      const target = findObject(doc, command.objectId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.objectMissing'))
      const children = doc.objects.filter(
        (object) => object.parentId === target.id
      )
      next.objects = doc.objects
        .filter((object) => object.id !== target.id)
        .map((object) =>
          object.parentId === target.id
            ? { ...object, parentId: undefined }
            : object
        )
      next.shots = doc.shots.map((shot) => {
        const hasActionTrack = shot.actionTracks?.some(
          (track) => track.objectId === target.id
        )
        const hasPath = shot.paths?.some((path) => path.objectId === target.id)
        if (!hasActionTrack && !hasPath) return shot
        return {
          ...shot,
          ...(shot.actionTracks
            ? {
                actionTracks: shot.actionTracks.filter(
                  (track) => track.objectId !== target.id
                )
              }
            : {}),
          ...(shot.paths
            ? {
                paths: shot.paths.filter(
                  (path) => path.objectId !== target.id
                )
              }
            : {})
        }
      })
      change.deletedObjectIds.push(target.id)
      for (const child of children) pushUnique(change.updatedObjectIds, child.id)
      break
    }

    case 'transformObject': {
      const target = findObject(doc, command.objectId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.objectMissing'))
      const error = validateTransform(command.transform)
      if (error) return fail(doc, error)
      next.objects = doc.objects.map((object) =>
        object.id === target.id
          ? {
              ...object,
              transform: {
                position:
                  command.transform.position ?? object.transform.position,
                rotation:
                  command.transform.rotation ?? object.transform.rotation,
                scale: command.transform.scale ?? object.transform.scale
              }
            }
          : object
      )
      change.updatedObjectIds.push(target.id)
      break
    }

    case 'setPose': {
      const target = findObject(doc, command.objectId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.objectMissing'))
      if (!isName(command.pose)) return fail(doc, sharedT('errors', 'validation.stage.poseInvalid'))
      next.objects = doc.objects.map((object) =>
        object.id === target.id ? { ...object, pose: command.pose } : object
      )
      change.updatedObjectIds.push(target.id)
      break
    }

    case 'setColor': {
      const target = findObject(doc, command.objectId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.objectMissing'))
      if (!isName(command.color, 40)) return fail(doc, sharedT('errors', 'validation.stage.colorInvalid'))
      next.objects = doc.objects.map((object) =>
        object.id === target.id ? { ...object, color: command.color } : object
      )
      change.updatedObjectIds.push(target.id)
      break
    }

    case 'setVisible': {
      const target = findObject(doc, command.objectId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.objectMissing'))
      next.objects = doc.objects.map((object) =>
        object.id === target.id
          ? { ...object, visible: command.visible }
          : object
      )
      change.updatedObjectIds.push(target.id)
      break
    }

    case 'setName': {
      const target = findObject(doc, command.objectId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.objectMissing'))
      if (!isName(command.name, 60)) return fail(doc, sharedT('errors', 'validation.stage.nameInvalid'))
      next.objects = doc.objects.map((object) =>
        object.id === target.id ? { ...object, name: command.name } : object
      )
      change.updatedObjectIds.push(target.id)
      break
    }

    case 'setParent': {
      const target = findObject(doc, command.objectId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.objectMissing'))
      if (command.parentId === null) {
        next.objects = doc.objects.map((object) =>
          object.id === target.id ? { ...object, parentId: undefined } : object
        )
      } else {
        const parent = findObject(doc, command.parentId)
        if (!parent || parent.id === target.id) return fail(doc, sharedT('errors', 'validation.stage.parentMissing'))
        let cursor: string | null = parent.id
        while (cursor) {
          if (cursor === target.id) return fail(doc, sharedT('errors', 'validation.stage.cannotParentSelf'))
          const current = findObject(doc, cursor)
          cursor = current?.parentId ?? null
        }
        next.objects = doc.objects.map((object) =>
          object.id === target.id ? { ...object, parentId: parent.id } : object
        )
      }
      change.updatedObjectIds.push(target.id)
      break
    }

    case 'addCamera': {
      const camera = command.camera
      const error = validateCamera(camera)
      if (error) return fail(doc, error)
      if (findCamera(doc, camera.id)) {
        return fail(
          doc,
          sharedT('errors', 'validation.stage.cameraExists', {
            id: camera.id
          })
        )
      }
      if (next.cameras.length >= STAGE_LIMITS.maxCameras) {
        return fail(doc, sharedT('errors', 'validation.stage.tooManyCameras'))
      }
      next.cameras = [...next.cameras, camera]
      change.createdCameraIds.push(camera.id)
      if (!next.activeCameraId) {
        next.activeCameraId = camera.id
        change.activeCameraChanged = true
      }
      break
    }

    case 'updateCamera': {
      const target = findCamera(doc, command.cameraId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.cameraMissing'))
      const merged: StageCamera = {
        ...target,
        ...command.patch,
        id: target.id
      }
      const error = validateCamera(merged)
      if (error) return fail(doc, error)
      next.cameras = doc.cameras.map((camera) =>
        camera.id === target.id ? merged : camera
      )
      change.updatedCameraIds.push(target.id)
      break
    }

    case 'removeCamera': {
      if (!findCamera(doc, command.cameraId)) return fail(doc, sharedT('errors', 'validation.stage.cameraMissing'))
      if (doc.shots.some((shot) => shot.cameraId === command.cameraId)) {
        return fail(doc, sharedT('errors', 'validation.stage.cameraInUse'))
      }
      next.cameras = doc.cameras.filter(
        (camera) => camera.id !== command.cameraId
      )
      if (next.activeCameraId === command.cameraId) {
        next.activeCameraId = next.cameras[0]?.id
        change.activeCameraChanged = true
      }
      change.deletedCameraIds.push(command.cameraId)
      break
    }

    case 'addShot': {
      const shot: StageShot = {
        ...command.shot,
        cameraTrack: command.shot.cameraTrack
          ? sortByTime(command.shot.cameraTrack)
          : undefined,
        actionTracks: command.shot.actionTracks?.map((track) => ({
          ...track,
          keys: sortByTime(track.keys)
        }))
      }
      const cameraIds = new Set(doc.cameras.map((camera) => camera.id))
      const objectIds = new Set(doc.objects.map((object) => object.id))
      const error = validateShot(shot, cameraIds, objectIds)
      if (error) return fail(doc, error)
      if (findShot(doc, shot.id)) {
        return fail(
          doc,
          sharedT('errors', 'validation.stage.shotExists', {
            id: shot.id
          })
        )
      }
      if (next.shots.length >= STAGE_LIMITS.maxShots) {
        return fail(doc, sharedT('errors', 'validation.stage.tooManyShots'))
      }
      next.shots = [...next.shots, shot]
      change.createdShotIds.push(shot.id)
      break
    }

    case 'updateShot': {
      const target = findShot(doc, command.shotId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      const merged: StageShot = {
        ...target,
        ...command.patch,
        id: target.id
      }
      const cameraIds = new Set(doc.cameras.map((camera) => camera.id))
      const objectIds = new Set(doc.objects.map((object) => object.id))
      const error = validateShot(merged, cameraIds, objectIds)
      if (error) return fail(doc, error)
      next.shots = doc.shots.map((shot) =>
        shot.id === target.id
          ? {
              ...merged,
              cameraTrack: merged.cameraTrack
                ? sortByTime(merged.cameraTrack)
                : undefined,
              actionTracks: merged.actionTracks?.map((track) => ({
                ...track,
                keys: sortByTime(track.keys)
              }))
            }
          : shot
      )
      change.updatedShotIds.push(target.id)
      break
    }

    case 'removeShot': {
      if (!findShot(doc, command.shotId)) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      next.shots = doc.shots.filter((shot) => shot.id !== command.shotId)
      if (next.program) {
        const entries = next.program.entries.filter(
          (entry) => entry.shotId !== command.shotId
        )
        if (entries.length !== next.program.entries.length) {
          next.program = { ...next.program, entries }
          change.programChanged = true
        }
      }
      change.deletedShotIds.push(command.shotId)
      break
    }

    case 'setCameraTrack': {
      const target = findShot(doc, command.shotId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      const error = validateCameraTrack(command.track, target.durationMs)
      if (error) return fail(doc, error)
      next.shots = doc.shots.map((shot) =>
        shot.id === target.id
          ? { ...shot, cameraTrack: sortByTime(command.track) }
          : shot
      )
      change.updatedShotIds.push(target.id)
      break
    }

    case 'setShotIntent': {
      const target = findShot(doc, command.shotId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      if (command.intent.keys.length === 0) {
        return fail(doc, sharedT('errors', 'validation.stage.intentNeedsKeyframe'))
      }
      for (let index = 0; index < command.intent.keys.length; index += 1) {
        const key = command.intent.keys[index]
        if (
          !Number.isFinite(key.timeMs) ||
          key.timeMs < 0 ||
          key.timeMs > target.durationMs
        ) {
          return fail(doc, sharedT('errors', 'validation.stage.intentKeyTimeExceedsShot'))
        }
        if (index > 0 && key.timeMs <= command.intent.keys[index - 1].timeMs) {
          return fail(doc, sharedT('errors', 'validation.stage.intentKeyTimeMustIncrease'))
        }
      }
      const error = validateCameraTrack(command.track, target.durationMs)
      if (error) return fail(doc, error)
      next.shots = doc.shots.map((shot) =>
        shot.id === target.id
          ? {
              ...shot,
              intent: command.intent,
              cameraTrack: sortByTime(command.track),
              intentSolvedAt: command.solvedAt
            }
          : shot
      )
      change.updatedShotIds.push(target.id)
      break
    }

    case 'clearShotIntent': {
      const target = findShot(doc, command.shotId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      next.shots = doc.shots.map((shot) => {
        if (shot.id !== target.id) return shot
        const cleared = { ...shot }
        delete cleared.intent
        delete cleared.intentSolvedAt
        return cleared
      })
      change.updatedShotIds.push(target.id)
      break
    }

    case 'setActionTrack': {
      const target = findShot(doc, command.shotId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      const objectIds = new Set(doc.objects.map((object) => object.id))
      const error = validateActionTrack(
        command.track,
        objectIds,
        target.durationMs
      )
      if (error) return fail(doc, error)

      const actionTracks = [...(target.actionTracks ?? [])]
      const index = actionTracks.findIndex(
        (track) => track.objectId === command.track.objectId
      )
      const sorted = {
        ...command.track,
        keys: sortByTime(command.track.keys)
      }
      if (index >= 0) {
        actionTracks[index] = sorted
      } else {
        actionTracks.push(sorted)
      }
      next.shots = doc.shots.map((shot) =>
        shot.id === target.id ? { ...shot, actionTracks } : shot
      )
      change.updatedShotIds.push(target.id)
      break
    }

    case 'addPath': {
      const target = findShot(doc, command.shotId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      const objectIds = new Set(doc.objects.map((object) => object.id))
      const errors = validateStagePath(
        command.path,
        target.durationMs,
        objectIds
      )
      if (errors.length > 0) return fail(doc, errors[0])
      const paths = target.paths ?? []
      if (paths.some((path) => path.id === command.path.id)) {
        return fail(
          doc,
          sharedT('errors', 'validation.stage.pathExists', {
            id: command.path.id
          })
        )
      }
      if (paths.length >= STAGE_LIMITS.maxPathsPerShot) {
        return fail(doc, sharedT('errors', 'validation.stage.tooManyPaths'))
      }
      next.shots = doc.shots.map((shot) =>
        shot.id === target.id
          ? { ...shot, paths: [...paths, command.path] }
          : shot
      )
      change.updatedShotIds.push(target.id)
      break
    }

    case 'updatePath': {
      const target = findShot(doc, command.shotId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      const current = target.paths?.find((path) => path.id === command.pathId)
      if (!current) return fail(doc, sharedT('errors', 'validation.stage.pathMissing'))
      const merged: StagePath = { ...current, ...command.patch, id: current.id }
      const objectIds = new Set(doc.objects.map((object) => object.id))
      const errors = validateStagePath(merged, target.durationMs, objectIds)
      if (errors.length > 0) return fail(doc, errors[0])
      next.shots = doc.shots.map((shot) =>
        shot.id === target.id
          ? {
              ...shot,
              paths: (shot.paths ?? []).map((path) =>
                path.id === current.id ? merged : path
              )
            }
          : shot
      )
      change.updatedShotIds.push(target.id)
      break
    }

    case 'removePath': {
      const target = findShot(doc, command.shotId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      if (!target.paths?.some((path) => path.id === command.pathId)) {
        return fail(doc, sharedT('errors', 'validation.stage.pathMissing'))
      }
      next.shots = doc.shots.map((shot) =>
        shot.id === target.id
          ? {
              ...shot,
              paths: (shot.paths ?? []).filter(
                (path) => path.id !== command.pathId
              )
            }
          : shot
      )
      change.updatedShotIds.push(target.id)
      break
    }

    case 'setPathVisible': {
      const target = findShot(doc, command.shotId)
      if (!target) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      if (!target.paths?.some((path) => path.id === command.pathId)) {
        return fail(doc, sharedT('errors', 'validation.stage.pathMissing'))
      }
      next.shots = doc.shots.map((shot) =>
        shot.id === target.id
          ? {
              ...shot,
              paths: (shot.paths ?? []).map((path) =>
                path.id === command.pathId
                  ? { ...path, visible: command.visible }
                  : path
              )
            }
          : shot
      )
      change.updatedShotIds.push(target.id)
      break
    }

    case 'setActiveCamera': {
      if (
        command.cameraId !== null &&
        !findCamera(doc, command.cameraId)
      ) {
        return fail(doc, sharedT('errors', 'validation.stage.cameraMissing'))
      }
      next.activeCameraId = command.cameraId ?? undefined
      change.activeCameraChanged = true
      break
    }

    case 'setBackground': {
      if (!['color', 'panorama', 'model'].includes(command.background.kind)) {
        return fail(doc, sharedT('errors', 'validation.stage.backgroundKindInvalid'))
      }
      if (
        typeof command.background.value !== 'string' ||
        !command.background.value.trim() ||
        command.background.value.length > 2000
      ) {
        return fail(doc, sharedT('errors', 'validation.stage.backgroundValueInvalid'))
      }
      next.background = { ...command.background }
      change.backgroundChanged = true
      break
    }

    case 'replaceCoverage': {
      if (command.mode === 'replace') {
        const autoShotIds = new Set(
          doc.shots
            .filter((shot) => shot.source === 'auto')
            .map((shot) => shot.id)
        )
        const autoCameraIds = new Set(
          doc.cameras
            .filter((camera) => camera.source === 'auto')
            .map((camera) => camera.id)
        )
        next.shots = doc.shots.filter((shot) => !autoShotIds.has(shot.id))
        next.cameras = doc.cameras.filter(
          (camera) => !autoCameraIds.has(camera.id)
        )
        if (next.program) {
          next.program = {
            ...next.program,
            entries: next.program.entries.filter(
              (entry) => !autoShotIds.has(entry.shotId)
            )
          }
        }
        for (const shotId of autoShotIds) {
          change.deletedShotIds.push(shotId)
        }
        for (const cameraId of autoCameraIds) {
          change.deletedCameraIds.push(cameraId)
        }
      }

      const cameraIds = new Set(next.cameras.map((camera) => camera.id))
      const objectIds = new Set(next.objects.map((object) => object.id))

      for (const camera of command.cameras) {
        const error = validateCamera(camera)
        if (error) return fail(doc, error)
        if (cameraIds.has(camera.id)) {
          return fail(
          doc,
          sharedT('errors', 'validation.stage.cameraExists', {
            id: camera.id
          })
        )
        }
        next.cameras.push(camera)
        cameraIds.add(camera.id)
        change.createdCameraIds.push(camera.id)
      }

      for (const shot of command.shots) {
        const normalized: StageShot = {
          ...shot,
          cameraTrack: shot.cameraTrack
            ? sortByTime(shot.cameraTrack)
            : undefined,
          actionTracks: shot.actionTracks?.map((track) => ({
            ...track,
            keys: sortByTime(track.keys)
          }))
        }
        const error = validateShot(normalized, cameraIds, objectIds)
        if (error) return fail(doc, error)
        if (next.shots.some((item) => item.id === normalized.id)) {
          return fail(
            doc,
            sharedT('errors', 'validation.stage.shotExists', {
              id: normalized.id
            })
          )
        }
        if (next.shots.length >= STAGE_LIMITS.maxShots) {
          return fail(doc, sharedT('errors', 'validation.stage.tooManyShots'))
        }
        next.shots.push(normalized)
        change.createdShotIds.push(normalized.id)
      }

      if (next.program && command.shots.length > 0) {
        next.program = {
          ...next.program,
          entries: [
            ...next.program.entries,
            ...command.shots.map((shot) => ({ shotId: shot.id }))
          ]
        }
      }
      change.programChanged = true
      break
    }

    case 'setLighting': {
      next.lighting = command.lighting
        ? structuredClone(command.lighting)
        : undefined
      change.lightingChanged = true
      break
    }

    case 'setProgram': {
      if (command.program) {
        const error = validateProgram(command.program, doc.shots)
        if (error) return fail(doc, error)
      }
      next.program = command.program
        ? {
            ...command.program,
            entries: command.program.entries.map((entry) => ({ ...entry }))
          }
        : undefined
      change.programChanged = true
      break
    }

    case 'captureFrame': {
      if (!findCamera(doc, command.cameraId)) return fail(doc, sharedT('errors', 'validation.stage.cameraMissing'))
      if (command.shotId && !findShot(doc, command.shotId)) {
        return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      }
      effects.push({
        type: 'capture-frame',
        cameraId: command.cameraId,
        ...(command.shotId ? { shotId: command.shotId } : {})
      })
      break
    }

    case 'renderPreview': {
      if (!findShot(doc, command.shotId)) return fail(doc, sharedT('errors', 'validation.stage.shotMissing'))
      effects.push({
        type: 'render-preview',
        shotId: command.shotId,
        options: clampPreviewOptions(
          command.options ?? DEFAULT_PREVIEW_OPTIONS
        )
      })
      break
    }

    default: {
      const exhaustive: never = command
      return fail(
          doc,
          sharedT('errors', 'validation.stage.unknownCommand', {
            command: String(exhaustive)
          })
        )
    }
  }

  return { ok: true, doc: next, change, effects }
}

/**
 * 原子执行一批命令：任意一条失败时整批回滚。
 * 成功时统一更新 updatedAt，便于 UI 显示保存状态。
 */
export function applyStageCommands(
  doc: DirectorStageDoc,
  commands: StageCommand[],
  now = Date.now()
): StageApplyResult {
  let current = doc
  const change = emptyStageChange()
  const effects: StageEffect[] = []

  for (const [index, command] of commands.entries()) {
    const result = applyStageCommand(current, command)
    if (!result.ok) {
      return {
        ok: false,
        doc,
        change: emptyStageChange(),
        effects: [],
        applied: index,
        error: result.error ?? sharedT('errors', 'validation.stage.commandFailed')
      }
    }
    current = result.doc
    mergeChange(change, result.change)
    effects.push(...result.effects)
  }

  return {
    ok: true,
    doc:
      commands.length > 0
        ? { ...current, updatedAt: new Date(now).toISOString() }
        : current,
    change,
    effects,
    applied: commands.length
  }
}

export interface StageHistoryState {
  past: DirectorStageDoc[]
  future: DirectorStageDoc[]
}

export const STAGE_HISTORY_LIMIT = 50

export function createStageHistory(): StageHistoryState {
  return { past: [], future: [] }
}

/** 在应用命令前调用：把当前文档压入历史，并清空重做栈 */
export function pushStageHistory(
  history: StageHistoryState,
  doc: DirectorStageDoc,
  limit = STAGE_HISTORY_LIMIT
): StageHistoryState {
  const past = [...history.past, cloneStageDoc(doc)]
  return {
    past: past.slice(Math.max(0, past.length - limit)),
    future: []
  }
}

export function undoStageHistory(
  history: StageHistoryState,
  current: DirectorStageDoc
): { doc: DirectorStageDoc; history: StageHistoryState } | null {
  const previous = history.past[history.past.length - 1]
  if (!previous) return null
  return {
    doc: cloneStageDoc(previous),
    history: {
      past: history.past.slice(0, -1),
      future: [cloneStageDoc(current), ...history.future]
    }
  }
}

export function redoStageHistory(
  history: StageHistoryState,
  current: DirectorStageDoc
): { doc: DirectorStageDoc; history: StageHistoryState } | null {
  const next = history.future[0]
  if (!next) return null
  return {
    doc: cloneStageDoc(next),
    history: {
      past: [...history.past, cloneStageDoc(current)],
      future: history.future.slice(1)
    }
  }
}
