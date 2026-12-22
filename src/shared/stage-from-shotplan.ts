import type { ShotPlan, ShotPlanRow } from './shotplan-types'
import type {
  ActionTrack,
  DirectorStageDoc,
  StageAspect,
  StageCamera,
  StageCameraDistance,
  StageCameraHeight,
  StageObject,
  StageShot,
  StageShotFraming,
  StageVec3
} from './stage-schema'
import { STAGE_ASPECTS, STAGE_LIMITS } from './stage-schema'
import { solveStageShotIntent } from './stage-shot-intent'
import {
  builtinObjectPresets,
  presetDisplayName,
  stageObjectFromPreset,
  type SceneObjectPreset
} from './scene-object-presets'
import type { StagePoseName } from './stage-motions'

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

const ACTION_KEYWORDS: Array<{ pose: StagePoseName; words: string[] }> = [
  { pose: 'sitDown', words: ['坐下', '落座'] },
  { pose: 'standUp', words: ['起身', '站起', '起立'] },
  { pose: 'run', words: ['奔跑', '跑步', '飞奔', '冲出', '冲向', '跑向', '跑了', '狂奔'] },
  { pose: 'walk', words: ['行走', '走来', '走过', '走着', '走去', '漫步', '踱步', '步行'] },
  { pose: 'sit', words: ['坐下', '坐', '倚坐'] },
  { pose: 'kneel', words: ['跪'] },
  { pose: 'crouch', words: ['蹲'] },
  { pose: 'fallen', words: ['倒地', '摔倒', '倒下', '跌倒'] },
  { pose: 'armsCrossed', words: ['抱臂', '抱胸', '环抱'] },
  { pose: 'wave', words: ['挥手', '招手', '挥别'] },
  { pose: 'point', words: ['指向', '指着', '指了'] },
  { pose: 'bow', words: ['鞠躬', '弯腰', '欠身'] },
  { pose: 'nod', words: ['点头'] },
  { pose: 'reach', words: ['伸手', '递给', '递过', '抓住', '接过'] },
  { pose: 'confront', words: ['对峙', '逼近', '质问', '争吵'] },
  { pose: 'lookBack', words: ['回头', '转身', '回望'] }
]

const BASIC_PRESET_NAMES = new Set(['human', 'crowd', 'box', 'sphere', 'plane'])

function mapAspect(aspect: ShotPlan['aspect']): StageAspect {
  if (aspect === '2.39:1') return '21:9'
  return STAGE_ASPECTS.includes(aspect as StageAspect)
    ? (aspect as StageAspect)
    : '16:9'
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

/** 从场景文本匹配白模道具预设（双字以上别名或英文名，避免单字误命中） */
function matchProps(text: string): SceneObjectPreset[] {
  const presets = builtinObjectPresets()
  const matched: Array<{ preset: SceneObjectPreset; weight: number }> = []
  const lower = text.toLowerCase()
  for (const preset of presets) {
    if (BASIC_PRESET_NAMES.has(preset.name)) continue
    let weight = 0
    if (preset.name.length >= 3 && lower.includes(preset.name.toLowerCase())) {
      weight = Math.max(weight, preset.name.length)
    }
    for (const alias of preset.aliases) {
      if (alias.length >= 2 && text.includes(alias)) {
        weight = Math.max(weight, alias.length)
      }
    }
    if (weight > 0) matched.push({ preset, weight })
  }
  matched.sort((a, b) => b.weight - a.weight)
  return matched.slice(0, 8).map((item) => item.preset)
}

function matchActionPose(text: string): StagePoseName | null {
  for (const item of ACTION_KEYWORDS) {
    if (item.words.some((word) => text.includes(word))) return item.pose
  }
  return null
}

interface SceneSubject {
  object: StageObject
  characterKey: string | null
}

/**
 * 把九列分镜表编译成可预演的 DirectorStageDoc。
 *
 * 每场：按角色生成主体人物（无角色时保留单主体占位）、按地点/内容匹配白模道具，
 * 每个镜头一个机位 + 语义镜头 intent（相机轨迹由 solveStageShotIntent 求解），
 * 并按镜头动作关键词生成对象动作轨（pose 关键帧）。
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
  const sceneSubjects = new Map<string, SceneSubject[]>()
  const objects: StageObject[] = []
  const cameras: StageCamera[] = []
  const shots: StageShot[] = []
  const aspect = mapAspect(input.plan.aspect)

  sceneIds.forEach((sceneId, sceneIndex) => {
    const rows = allRows.filter((row) => row.sceneId === sceneId)
    const characters: string[] = []
    for (const row of rows) {
      for (const raw of row.characterIds) {
        const name = raw.trim()
        if (name && !characters.includes(name) && characters.length < 8) {
          characters.push(name)
        }
      }
    }

    const subjects: SceneSubject[] = []
    if (characters.length === 0) {
      const subject: StageObject = {
        id: `subject_${sceneIndex + 1}`,
        type: 'human',
        name: sceneId ? `主体 ${sceneIndex + 1}` : '主体',
        transform: {
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1]
        },
        color: '#7dd3fc',
        pose: 'stand'
      }
      objects.push(subject)
      subjects.push({ object: subject, characterKey: null })
    } else {
      characters.forEach((name, index) => {
        const offset = (index - (characters.length - 1) / 2) * 1.2
        const subject: StageObject = {
          id: `subject_${sceneIndex + 1}_${index + 1}`,
          type: 'human',
          name,
          transform: {
            position: [Number(offset.toFixed(2)), 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1]
          },
          color: '#7dd3fc',
          pose: 'stand'
        }
        objects.push(subject)
        subjects.push({ object: subject, characterKey: name })
      })
    }
    sceneSubjects.set(sceneId, subjects)

    const sceneText = rows
      .map((row) => `${row.location} ${row.content} ${row.note} ${row.prompt ?? ''}`)
      .join(' ')
    const props = matchProps(sceneText)
    props.forEach((preset, index) => {
      const angle = (index / Math.max(1, props.length)) * Math.PI * 2 + 0.6
      const radius = 2.2 + (index % 2) * 0.6
      const position: StageVec3 = [
        Number((Math.cos(angle) * radius).toFixed(2)),
        0,
        Number((Math.sin(angle) * radius).toFixed(2))
      ]
      const prop = stageObjectFromPreset(preset, {
        id: `prop_${sceneIndex + 1}_${index + 1}`,
        name: presetDisplayName(preset),
        position,
        rotation: [0, Number((-angle + Math.PI / 2).toFixed(3)), 0]
      })
      objects.push(prop)
    })
  })

  for (const row of allRows) {
    const subjects = sceneSubjects.get(row.sceneId)
    if (!subjects || subjects.length === 0) continue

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

    const framing: StageShotFraming =
      subjects.length < 2 ? 'single' : framingOf(row)
    const subjectIds =
      framing === 'single'
        ? [subjects[0]!.object.id]
        : framing === 'two_shot'
          ? subjects.slice(0, 2).map((subject) => subject.object.id)
          : subjects
              .slice(0, Math.min(8, Math.max(2, subjects.length)))
              .map((subject) => subject.object.id)
    const intent = {
      version: 1 as const,
      keys: [
        {
          timeMs: 0,
          subjectIds,
          framing,
          relation: 'front' as const,
          distance: DISTANCE_BY_FRAMING[row.framing] ?? 'medium',
          height: HEIGHT_BY_ANGLE[row.angle] ?? 'eye',
          aim: 'body' as const
        }
      ]
    }

    const durationMs = clampDuration(row.durationMs)
    const actionPose = matchActionPose(`${row.content} ${row.note}`)
    const actionTracks: ActionTrack[] | undefined = actionPose
      ? subjects.map((subject) => ({
          objectId: subject.object.id,
          keys: [{ timeMs: 0, pose: actionPose }]
        }))
      : undefined

    shots.push({
      id: `shot_${row.shotNo}`,
      name: `镜 ${row.shotNo}`,
      cameraId,
      durationMs,
      aspect,
      intent,
      ...(actionTracks ? { actionTracks } : {}),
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
