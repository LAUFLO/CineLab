import type { ShotPlan, ShotPlanRow } from './shotplan-types'
import type {
  DirectorStageDoc,
  StageAspect,
  StageCamera,
  StageCameraDistance,
  StageCameraHeight,
  StageObject,
  StageShot,
  StageShotFraming
} from './stage-schema'
import { STAGE_LIMITS } from './stage-schema'
import { solveStageShotIntent } from './stage-shot-intent'

export interface BuildStageFromShotPlanInput {
  plan: ShotPlan
  /** 只编译某个场景；缺省编译全片 */
  sceneId?: string
  stageId: string
  stageName?: string
}

export interface BuildStageFromShotPlanResult {
  doc: DirectorStageDoc
  warnings: string[]
}

const DISTANCE_BY_FRAMING: Record<string, StageCameraDistance> = {
  大全景: 'far',
  远景: 'far',
  全景: 'far',
  中远景: 'medium',
  中景: 'medium',
  中近景: 'medium',
  近景: 'close',
  特写: 'close',
  大特写: 'close',
  微距: 'close'
}

const HEIGHT_BY_ANGLE: Record<string, StageCameraHeight> = {
  平视: 'eye',
  平拍: 'eye',
  俯拍: 'high',
  微俯拍: 'high',
  仰拍: 'low',
  极高俯拍: 'crane',
  低机位: 'floor'
}

function mapAspect(aspect: ShotPlan['aspect']): StageAspect {
  return aspect === '9:16' || aspect === '1:1' ? aspect : '16:9'
}

function framingOf(row: ShotPlanRow): StageShotFraming {
  if (row.characterIds.length >= 3) return 'group'
  if (row.characterIds.length === 2) return 'two_shot'
  return 'single'
}

function clampDuration(durationMs: number): number {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return 3000
  }
  return Math.min(Math.round(durationMs), STAGE_LIMITS.maxDurationMs)
}

/**
 * 把九列分镜表编译成可预演的 DirectorStageDoc。
 *
 * P1 策略：每个场景一个主体占位，每个镜头一个机位 + 语义镜头 intent，
 * 由 solveStageShotIntent 生成相机轨迹。动作轨和真实布景在 P2/P3 补。
 */
export function buildStageFromShotPlan(
  input: BuildStageFromShotPlanInput,
  now: string = new Date().toISOString()
): BuildStageFromShotPlanResult {
  const warnings: string[] = []
  const allRows = input.sceneId
    ? input.plan.rows.filter((row) => row.sceneId === input.sceneId)
    : input.plan.rows

  if (allRows.length === 0) {
    warnings.push('没有可编译的镜头')
  }

  const sceneIds = [...new Set(allRows.map((row) => row.sceneId))]
  const subjects = new Map<string, StageObject>()
  const objects: StageObject[] = []

  sceneIds.forEach((sceneId, index) => {
    const subject: StageObject = {
      id: `subject_${index + 1}`,
      type: 'human',
      name: sceneId ? `主体 ${index + 1}` : '主体',
      transform: {
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1]
      },
      color: '#7dd3fc'
    }
    objects.push(subject)
    subjects.set(sceneId, subject)
  })

  const cameras: StageCamera[] = []
  const shots: StageShot[] = []
  const aspect = mapAspect(input.plan.aspect)

  for (const row of allRows) {
    const subject = subjects.get(row.sceneId)
    if (!subject) continue

    const cameraId = `camera_${row.shotNo}`
    cameras.push({
      id: cameraId,
      name: `镜 ${row.shotNo}`,
      position: [0, 1.6, 5],
      target: [0, 1.2, 0],
      fov: 35,
      aspect,
      source: 'auto'
    })

    const intent = {
      version: 1 as const,
      keys: [
        {
          timeMs: 0,
          subjectIds: [subject.id],
          framing: framingOf(row),
          relation: 'front' as const,
          distance: DISTANCE_BY_FRAMING[row.framing] ?? 'medium',
          height: HEIGHT_BY_ANGLE[row.angle] ?? 'eye',
          aim: 'body' as const
        }
      ]
    }

    shots.push({
      id: `shot_${row.shotNo}`,
      name: `镜 ${row.shotNo}`,
      cameraId,
      durationMs: clampDuration(row.durationMs),
      aspect,
      intent,
      caption: row.sound || row.content,
      source: 'auto'
    })
  }

  const doc: DirectorStageDoc = {
    version: 1,
    stageId: input.stageId,
    name: input.stageName ?? input.plan.title,
    background: { kind: 'color', value: '#101418' },
    objects,
    cameras,
    shots,
    activeCameraId: cameras[0]?.id,
    updatedAt: now
  }

  for (const shot of doc.shots) {
    const solved = solveStageShotIntent(doc, shot)
    if (solved.track.length > 0) {
      shot.cameraTrack = solved.track
      shot.intentSolvedAt = now
    }
    warnings.push(...solved.notes)
  }

  return { doc, warnings }
}
