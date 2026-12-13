import { create } from 'zustand'
import type { CineNodeData } from '@shared/canvas-schema'
import type { GeneratedAsset } from '@shared/generation'
import { validateStudyModel } from '@shared/study-model'
import { studyCompleteness } from '@shared/film-study-v2'
import type {
  FilmStudy,
  FilmStudyAudioMode,
  FilmStudyAutoResult,
  FilmStudyExtractRequest,
  FilmStudyOutputOptions,
  FilmStudyProgress
} from '@shared/film-study'
import {
  absolutePosition,
  nodeSize,
  useCanvasStore,
  type CanvasNode
} from './canvas'
import { useUIStore } from './ui'
import { useSettingsStore } from './settings'
import {
  buildShotMarkdown,
  buildStudyTableMarkdown,
  buildStyleMarkdown,
  studyClock
} from '../canvas/nodes/study-sheet'
import i18n from '../i18n'

const fst = i18n.getFixedT(null, 'film-study') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

interface StudyRunConfig {
  interval?: number
  modelKey?: string
  outputs?: FilmStudyOutputOptions
}

interface FilmStudyState {
  study: FilmStudy | null
  subscribe: () => () => void
  start: (input: FilmStudyExtractRequest) => Promise<void>
  runAuto: (nodeId: string, config?: StudyRunConfig) => Promise<void>
  cancel: (nodeId: string) => Promise<void>
  retry: (nodeId: string) => Promise<void>
  rerunShot: (nodeId: string) => Promise<void>
  addStudyGroup: (
    nodeId: string,
    kind: 'scene' | 'style' | 'audio'
  ) => Promise<void>
  addStudyAudio: (nodeId: string, mode: FilmStudyAudioMode) => Promise<void>
  
  replaceStudy: (study: FilmStudy) => void
  rememberFilmTurn: (turnId: string, study: FilmStudy) => void
  undoFilmTurn: (turnId: string) => Promise<boolean>
  saveNow: () => Promise<void>
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
const MAX_FILM_TURN_SNAPSHOTS = 10
const filmTurnSnapshots = new Map<string, FilmStudy>()

function patchNode(nodeId: string, patch: Partial<CineNodeData>): void {
  useCanvasStore.getState().patchNodeData(nodeId, patch)
}

function applyProgress(progress: FilmStudyProgress): void {
  if (progress.status === 'running') {
    patchNode(progress.nodeId, {
      status: 'running',
      progress: progress.percent,
      error: undefined
    })
    return
  }

  if (progress.status === 'done') {
    const existingNode = useCanvasStore
      .getState()
      .nodes.find((node) => node.id === progress.nodeId)
    const existing = (existingNode?.data as CineNodeData | undefined)
      ?.studySummary
    const keepSummary =
      Boolean(existing) &&
      Boolean(progress.studyId) &&
      existing?.studyId === progress.studyId

    patchNode(progress.nodeId, {
      status: 'done',
      progress: 100,
      error: undefined,
      studyId: progress.studyId,
      ...(keepSummary
        ? {}
        : {
            studySummary: progress.studyId
              ? {
                  studyId: progress.studyId,
                  frameCount: progress.frameCount ?? progress.current ?? 0,
                  segmentCount: 0,
                  interval: progress.interval ?? 1,
                  duration: progress.duration ?? 0,
                  fps: progress.fps ?? 0
                }
              : undefined
          })
    })
    return
  }

  if (progress.status === 'error') {
    patchNode(progress.nodeId, {
      status: 'error',
      progress: 0,
      error: progress.error ?? fst('parse.failed')
    })
    return
  }

  patchNode(progress.nodeId, { status: 'idle', progress: 0 })
}

function studyNode(nodeId: string): CineNodeData | null {
  const node = useCanvasStore
    .getState()
    .nodes.find((entry) => entry.id === nodeId)
  if (!node || node.data.kind !== 'study') return null
  return node.data as CineNodeData
}

/** 任意 cine 节点的 data：镜头文本、首尾帧、拉片节点都用它。 */
function cineNode(nodeId: string): CineNodeData | null {
  const node = useCanvasStore
    .getState()
    .nodes.find((entry) => entry.id === nodeId)
  if (!node || node.type !== 'cine') return null
  return node.data as CineNodeData
}

function studyOrigin(nodeId: string): { x: number; y: number } {
  const state = useCanvasStore.getState()
  const node = state.nodes.find((entry) => entry.id === nodeId)
  if (!node) return { x: 200, y: 200 }
  const absolute = absolutePosition(node, state.nodes)
  const size = nodeSize(node)
  return { x: absolute.x + size.width + 80, y: absolute.y }
}

function escapeInsightCell(value?: string): string {
  return (value ?? '—')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>')
    .trim()
}

export function buildStructureMarkdown(study: FilmStudy): string {
  const lines: string[] = ['## ' + fst('label.storyLane'), '']
  const storyLines = study.storyLines ?? []
  if (storyLines.length === 0) {
    lines.push(fst('label.noStoryLines'), '')
  } else {
    lines.push(fst('label.storyLineTable'), '| --- | --- | --- |')
    for (const line of storyLines) {
      const segments = study.segments.filter(
        (segment) =>
          segment.primaryLine === line.id ||
          segment.primaryLine === line.title ||
          (segment.sharedLines ?? []).includes(line.id) ||
          (segment.sharedLines ?? []).includes(line.title)
      )
      if (segments.length === 0) {
        lines.push(
          '| ' +
            escapeInsightCell(line.title) +
            ' | — | ' +
            fst('label.noSegments') +
            ' |'
        )
        continue
      }
      for (const segment of segments) {
        lines.push(
          '| ' + escapeInsightCell(line.title) + ' | ' + studyClock(segment.startTime) + ' | ' + escapeInsightCell(segment.title) + ' |'
        )
      }
    }
    lines.push('')
  }

  lines.push('## ' + fst('label.structureTree'), '')
  const roles = new Map<string, typeof study.segments>()
  for (const segment of study.segments) {
    const role = segment.structureRole || fst('label.uncategorized')
    roles.set(role, [...(roles.get(role) ?? []), segment])
  }
  if (roles.size === 0) {
    lines.push(fst('label.noStructureData'))
  } else {
    for (const [role, segments] of roles) {
      lines.push('### ' + role, '')
      for (const segment of segments) {
        lines.push('- ' + studyClock(segment.startTime) + ' ' + escapeInsightCell(segment.title))
      }
      lines.push('')
    }
  }
  return lines.join('\n')
}

export function buildEmotionMarkdown(study: FilmStudy): string {
  const lines: string[] = ['## ' + fst('label.emotionCurve'), '']
  const points = [...(study.audienceCurvePoints ?? [])].sort((a, b) => a.time - b.time)
  if (points.length === 0) {
    return lines.concat(fst('label.noEmotionData')).join('\n')
  }
  lines.push(fst('label.emotionTable'), '| --- | --- | --- | --- |')
  for (const point of points) {
    const level =
      point.intensity >= 70
        ? fst('label.levelHigh')
        : point.intensity >= 40
          ? fst('label.levelMedium')
          : fst('label.levelLow')
    lines.push(
      '| ' + studyClock(point.time) + ' | ' + escapeInsightCell(point.title) + ' | ' + escapeInsightCell(point.emotionType) + ' | ' + point.intensity + ' / ' + level + ' |'
    )
  }
  return lines.join('\n')
}

export function buildMacroMarkdown(study: FilmStudy): string {
  const macro = study.macroAnalysis
  const lines: string[] = ['## ' + fst('label.macroAnalysis'), '']
  if (!macro) {
    return lines.concat(fst('label.noMacroData')).join('\n')
  }
  const fields: Array<[string, string | undefined]> = [
    [fst('field.overallStructure'), macro.overallStructure],
    [fst('field.narrativeStrategy'), macro.narrativeStrategy],
    [fst('field.rhythmPattern'), macro.rhythmPattern],
    [fst('field.informationStrategy'), macro.informationStrategy],
    [fst('field.coreCreativeIntent'), macro.coreCreativeIntent]
  ]
  for (const [label, value] of fields) {
    if (value) lines.push('### ' + label, '', value, '')
  }
  if (macro.writingLessons?.length) {
    lines.push(
      '### ' + fst('label.writingLessons'),
      '',
      ...macro.writingLessons.map((item) => '- ' + item),
      ''
    )
  }
  return lines.join('\n')
}

/** 生成剧情结构 / 情绪曲线 / 宏观分析三个文本节点，并打成「剧情洞察」组。 */
export function createInsightNodes(
  nodeId: string,
  study: FilmStudy,
  origin?: { x: number; y: number }
): string[] {
  const canvas = useCanvasStore.getState()
  const source = canvas.nodes.find((node) => node.id === nodeId)
  const size = source ? nodeSize(source) : { width: 400, height: 250 }
  const sourcePosition = source
    ? absolutePosition(source, canvas.nodes)
    : { x: 0, y: 0 }
  const start = origin ?? {
    x: sourcePosition.x,
    y: sourcePosition.y + size.height + 40
  }

  const defs: Array<[string, string, 'structure' | 'emotion' | 'macro']> = [
    ['剧情结构', buildStructureMarkdown(study), 'structure'],
    ['情绪曲线', buildEmotionMarkdown(study), 'emotion'],
    ['宏观分析', buildMacroMarkdown(study), 'macro']
  ]

  const ids: string[] = []
  for (const [label, text, kind] of defs) {
    const id = canvas.addNode('text', { x: start.x, y: start.y })
    canvas.patchNodeData(id, {
      title: (study.sourceName || '拉片') + ' · ' + label,
      text,
      status: 'done',
      assetOnly: true,
      studyRef: { studyId: study.id, kind }
    })
    canvas.resizeNode(id, 420, 480)
    canvas.onConnect({ source: nodeId, target: id })
    ids.push(id)
  }
  canvas.createGroupFromNodes(ids, {
    title: '剧情洞察',
    color: 'violet',
    columns: 1
  })
  return ids
}

function createStudyOutputs(
  nodeId: string,
  data: CineNodeData,
  study: FilmStudy,
  outputs: FilmStudyOutputOptions,
  result: FilmStudyAutoResult
): string[] {
  const canvas = useCanvasStore.getState()
  const origin = studyOrigin(nodeId)
  const sourceName = data.sourceName ?? study.sourceName ?? '参考视频'
  const created: string[] = []
  const studyEntry = canvas.nodes.find((entry) => entry.id === nodeId)
  const studyHeight = studyEntry ? nodeSize(studyEntry).height : 336
  const studyPosition = studyEntry
    ? absolutePosition(studyEntry, canvas.nodes)
    : { x: origin.x, y: origin.y }
  // 左列：拉片节点下方，分镜表 → 剧情洞察；右列：镜头组，与分镜表同一行。
  const leftX = studyPosition.x
  const topY = studyPosition.y + studyHeight + 40

  if (outputs.sheet !== false) {
    const sheetId = canvas.addNode('text', { x: leftX, y: topY })
    canvas.patchNodeData(sheetId, {
      title: `${sourceName} · 分镜表`,
      text: buildStudyTableMarkdown(study),
      status: 'done',
      assetOnly: true,
      studyRef: { studyId: study.id, kind: 'sheet' }
    })
    canvas.resizeNode(sheetId, 520, 520)
    canvas.onConnect({ source: nodeId, target: sheetId })
    created.push(sheetId)
  }

  if (outputs.insight !== false) {
    created.push(...createInsightNodes(nodeId, study, { x: leftX, y: topY }))
  }

  if (outputs.style !== false && study.style) {
    const styleId = canvas.addNode('text', {
      x: leftX,
      y: topY
    })
    canvas.patchNodeData(styleId, {
      title: `${sourceName} · 风格档案`,
      text: buildStyleMarkdown(study.style),
      status: 'done',
      assetOnly: true,
      studyRef: { studyId: study.id, kind: 'style' }
    })
    canvas.resizeNode(styleId, 360, 520)
    canvas.onConnect({ source: nodeId, target: styleId })
    created.push(styleId)
  }

  if (outputs.scene !== false && (study.scenes?.length ?? 0) > 0) {
    const items = (study.scenes ?? []).filter((item) => item.basePath)
    if (items.length > 0) {
      const assets: GeneratedAsset[] = items.map((item) => ({
        id: `${study.id}-scene-${item.id}`,
        path: item.basePath as string,
        kind: 'image',
        createdAt: study.updatedAt,
        model: '逐帧拉片',
        width: 480,
        height: 270
      }))
      const ids = canvas.addAssetNodes(
        'image',
        { x: leftX, y: topY },
        assets,
        '场景',
        nodeId,
        {
          groupTitle: '场景',
          groupColor: 'green',
          columns: 4,
          cellWidth: 220,
          scope: 'project',
          connectGroup: true,
          onGroupCreated: (groupId) => created.push(groupId)
        },
        true
      )
      ids.forEach((id, index) => {
        canvas.patchNodeData(id, {
          title: `${items[index].id} · ${items[index].name}`,
          studyRef: {
            studyId: study.id,
            kind: 'scene',
            key: items[index].id
          }
        })
      })
      created.push(...ids)
    }
  }

  if (outputs.storyboard !== false && (study.shots?.length ?? 0) > 0) {
    const ids = canvas.addShotNodes(study, { x: leftX, y: topY }, nodeId)
    created.push(...ids)
  } else if (outputs.storyboard !== false && study.frames.length > 0) {
    const assets: GeneratedAsset[] = study.frames.map((frame) => ({
      id: `${study.id}-${frame.index}`,
      path: frame.file,
      kind: 'image',
      createdAt: study.updatedAt,
      model: '逐帧拉片',
      width: 640,
      height: 360
    }))
    const ids = canvas.addAssetNodes(
      'image',
      { x: leftX, y: topY },
      assets,
      '镜',
      nodeId,
      {
        groupTitle: `${sourceName} · 分镜`,
        groupColor: 'blue',
        columns: 4,
        cellWidth: 240,
        scope: 'project',
        connectGroup: true,
        onGroupCreated: (groupId) => created.push(groupId)
      },
      true
    )
    ids.forEach((id, index) => {
      const segment = study.segments[index]
      canvas.patchNodeData(id, {
        title: segment?.title ?? `镜 ${String(index + 1).padStart(2, '0')}`,
        studyRef: { studyId: study.id, kind: 'shot', index: index + 1 }
      })
    })
    created.push(...ids)
  }

  if (outputs.music && result.music) {
    const asset: GeneratedAsset = {
      id: `${study.id}-bgm`,
      path: result.music.path,
      kind: 'audio',
      createdAt: study.updatedAt,
      model: '逐帧拉片',
      duration: result.music.duration,
      hasAudio: true
    }
    const ids = canvas.addAssetNodes(
      'audio',
      { x: leftX, y: topY },
      [asset],
      'BGM',
      nodeId,
      undefined,
      true
    )
    ids.forEach((id) =>
      canvas.patchNodeData(id, {
        title: `${sourceName} · 原音轨`,
        studyRef: { studyId: study.id, kind: 'audio', key: 'original' }
      })
    )
    created.push(...ids)
  }

  layoutStudyOutputs(nodeId, study.id)
  return created
}

const OUTPUT_GAP = 40
const OUTPUT_COLUMN_GAP = 80
const OUTPUT_LEFT_WIDTH = 520

/**
 * 统一整理拉片输出：左列分镜表 / 剧情洞察 / 风格，右列镜头组 / 场景 / 音频。
 * 只移动顶层节点和分组，组内子节点的相对位置保持不变。
 */
export function layoutStudyOutputs(
  studyNodeId: string,
  studyId: string
): void {
  const canvas = useCanvasStore.getState()
  const studyNode = canvas.nodes.find((node) => node.id === studyNodeId)
  if (!studyNode) return

  const scoped = canvas.nodes.filter(
    (node) =>
      node.type === 'cine' && node.data.studyRef?.studyId === studyId
  )
  if (scoped.length === 0) return

  const groupIds = new Set<string>()
  for (const node of scoped) {
    if (node.parentId) groupIds.add(node.parentId)
  }
  const children = new Map<string, CanvasNode[]>()
  for (const node of canvas.nodes) {
    if (!node.parentId) continue
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const topLevel: CanvasNode[] = []
  for (const id of groupIds) {
    const group = canvas.nodes.find((node) => node.id === id)
    if (group) topLevel.push(group)
  }
  for (const node of scoped) {
    if (!node.parentId) topLevel.push(node)
  }

  const kindOf = (node: CanvasNode): string => {
    if (node.type === 'group') {
      const kinds = new Set(
        (children.get(node.id) ?? [])
          .filter(
            (child): child is Extract<CanvasNode, { type: 'cine' }> =>
              child.type === 'cine'
          )
          .map((child) => child.data.studyRef?.kind)
      )
      if (
        kinds.has('structure') ||
        kinds.has('emotion') ||
        kinds.has('macro')
      ) {
        return 'insight'
      }
      if (kinds.has('scene')) return 'scene'
      if (kinds.has('shot') || kinds.has('shot-text')) return 'shots'
      if (kinds.has('audio')) return 'audio'
      return 'other'
    }
    if (node.type === 'cine') {
      const kind = node.data.studyRef?.kind
      if (kind === 'sheet') return 'sheet'
      if (kind === 'style') return 'style'
      if (kind === 'scene') return 'scene'
      if (kind === 'audio') return 'audio'
    }
    return 'other'
  }

  const leftKinds = ['sheet', 'insight', 'style']
  const leftOrder = [...leftKinds, 'other']
  const rightOrder = ['shots', 'scene', 'audio', 'other']
  const byKind =
    (order: string[]) =>
    (a: CanvasNode, b: CanvasNode): number => {
      const diff = order.indexOf(kindOf(a)) - order.indexOf(kindOf(b))
      if (diff !== 0) return diff
      return a.position.y - b.position.y || a.position.x - b.position.x
    }

  const left = topLevel
    .filter((node) => leftKinds.includes(kindOf(node)))
    .sort(byKind(leftOrder))
  const right = topLevel
    .filter((node) => !leftKinds.includes(kindOf(node)))
    .sort(byKind(rightOrder))

  const studySize = nodeSize(studyNode)
  const studyPosition = absolutePosition(studyNode, canvas.nodes)
  const top = studyPosition.y + studySize.height + OUTPUT_GAP
  const rightX = studyPosition.x + OUTPUT_LEFT_WIDTH + OUTPUT_COLUMN_GAP
  const positions = new Map<string, { x: number; y: number }>()
  let leftY = top
  for (const node of left) {
    positions.set(node.id, { x: studyPosition.x, y: leftY })
    leftY += nodeSize(node).height + OUTPUT_GAP
  }
  let rightY = top
  for (const node of right) {
    positions.set(node.id, { x: rightX, y: rightY })
    rightY += nodeSize(node).height + OUTPUT_GAP
  }
  if (positions.size === 0) return

  useCanvasStore.setState({
    nodes: canvas.nodes.map((node) => {
      const position = positions.get(node.id)
      return position ? { ...node, position } : node
    })
  })
}

/**
 * 编辑镜头/分镜后刷新画布上的分镜表文本节点，避免弹窗读新数据、
 * 文本节点仍是旧快照。兼容旧节点：优先 studyRef，其次 studyOutputNodeIds。
 */
export function refreshStudySheetNode(study: FilmStudy): void {
  const canvas = useCanvasStore.getState()
  const outputIds = new Set<string>()
  for (const node of canvas.nodes) {
    if (
      node.type !== 'cine' ||
      node.data.kind !== 'study' ||
      node.data.studyId !== study.id
    ) {
      continue
    }
    for (const id of node.data.studyOutputNodeIds ?? []) outputIds.add(id)
  }

  for (const node of canvas.nodes) {
    if (node.type !== 'cine' || node.data.kind !== 'text') continue
    const byRef =
      node.data.studyRef?.studyId === study.id &&
      node.data.studyRef.kind === 'sheet'
    const byOutput =
      outputIds.has(node.id) && node.data.title.endsWith('· 分镜表')
    if (!byRef && !byOutput) continue
    canvas.patchNodeData(node.id, {
      text: buildStudyTableMarkdown(study),
      studyRef: { studyId: study.id, kind: 'sheet' }
    })
  }

  for (const node of canvas.nodes) {
    if (node.type !== 'cine' || node.data.kind !== 'text') continue
    const ref = node.data.studyRef
    if (!ref || ref.studyId !== study.id) continue
    if (ref.kind === 'structure') {
      canvas.patchNodeData(node.id, { text: buildStructureMarkdown(study) })
    } else if (ref.kind === 'emotion') {
      canvas.patchNodeData(node.id, { text: buildEmotionMarkdown(study) })
    } else if (ref.kind === 'macro') {
      canvas.patchNodeData(node.id, { text: buildMacroMarkdown(study) })
    }
  }
}

function removeStudyOutputs(nodeId: string): void {
  const node = useCanvasStore
    .getState()
    .nodes.find((entry) => entry.id === nodeId)
  const ids = (node?.data as CineNodeData | undefined)?.studyOutputNodeIds
  if (!ids || ids.length === 0) return

  const canvas = useCanvasStore.getState()
  // 记录顺序为分组 → 子节点，删除时倒序先删子节点再删分组
  for (const id of [...ids].reverse()) {
    canvas.removeNode(id)
  }
}

export const useFilmStudyStore = create<FilmStudyState>((set, get) => ({
  study: null,

  subscribe: () => window.api.filmStudy.onProgress(applyProgress),

  start: async (input) => {
    try {
      const result = await window.api.filmStudy.extract(input)
      if (result.cancelled) {
        patchNode(input.nodeId, { status: 'idle', progress: 0 })
        return
      }
      if (result.summary) {
        const summary = result.summary
        patchNode(input.nodeId, {
          status: 'done',
          progress: 100,
          error: undefined,
          studyId: summary.studyId,
          studySummary: summary
        })
      }
    } catch (error) {
      patchNode(input.nodeId, {
        status: 'error',
        progress: 0,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  },

  runAuto: async (nodeId, config) => {
    const data = studyNode(nodeId)
    if (!data) return
    if (!data.sourcePath) {
      patchNode(nodeId, {
        status: 'error',
        error: fst('parse.noSourceVideo')
      })
      return
    }

    const interval = config?.interval ?? data.studyInterval ?? 0
    const modelKey = config ? config.modelKey : data.studyModelKey
    const outputs = config?.outputs ??
      data.studyOutputs ?? { storyboard: true, sheet: true }

    const modelCheck = validateStudyModel(
      useSettingsStore.getState().providers,
      modelKey
    )
    if (!modelCheck.ok) {
      const message = fst(
        modelCheck.reason === 'required'
          ? 'parse.modelRequired'
          : 'parse.modelUnavailable'
      )
      patchNode(nodeId, { status: 'error', progress: 0, error: message })
      useUIStore.getState().showToast(message, 'error')
      return
    }

    patchNode(nodeId, {
      status: 'queued',
      progress: 0,
      error: undefined,
      studyInterval: interval,
      studyModelKey: modelKey || undefined,
      studyOutputs: outputs,
      studyAnalyzed: undefined,
      studyAnalysisError: undefined
    })

    try {
      const result = await window.api.filmStudy.auto({
        nodeId,
        path: data.sourcePath,
        scope: data.sourceScope,
        sourceName: data.sourceName,
        sourceNodeId: data.sourceNodeId,
        interval,
        modelKey: modelCheck.modelKey,
        outputs
      })

      if (result.cancelled) {
        patchNode(nodeId, { status: 'idle', progress: 0 })
        return
      }
      if (!result.study) throw new Error(fst('parse.noResult'))

      const study = result.study
      patchNode(nodeId, {
        status: 'done',
        progress: 100,
        error: undefined,
        studyId: study.id,
        studySummary: {
          studyId: study.id,
          frameCount: study.frames.length,
          segmentCount: study.segments.length,
          interval: study.frameInterval,
          duration: study.duration,
          fps: study.fps,
          ...(study.shots?.length ? { shotCount: study.shots.length } : {}),
          ...(study.shots?.length
            ? { completeness: studyCompleteness(study.shots) }
            : {}),
          ...(study.scenes?.length ? { sceneCount: study.scenes.length } : {}),
          ...(study.frames.length > 0
            ? {
                coverPaths: study.frames
                  .slice(0, 3)
                  .map((frame) => frame.file)
              }
            : {})
        },
        studyAnalyzed: result.analyzed,
        studyAnalysisError: result.analysisError
      })

      removeStudyOutputs(nodeId)
      const outputIds = createStudyOutputs(
        nodeId,
        data,
        study,
        outputs,
        result
      )
      patchNode(nodeId, { studyOutputNodeIds: outputIds })

      const toast = useUIStore.getState().showToast
      if (result.analysisError) {
        toast(
          fst('parse.analysisFailed', { message: result.analysisError }),
          'error'
        )
      } else if (result.analyzed) {
        toast(fst('parse.shotsAnalyzed', { count: study.segments.length }))
      } else {
        toast(fst('parse.shotsCreated', { count: study.segments.length }))
      }

      if (outputs.vocal) await get().addStudyAudio(nodeId, 'vocal')
      if (outputs.background) {
        await get().addStudyAudio(nodeId, 'background')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      patchNode(nodeId, { status: 'error', progress: 0, error: message })
      useUIStore.getState().showToast(message, 'error')
    }
  },

  cancel: async (nodeId) => {
    await window.api.filmStudy.cancel(nodeId)
    patchNode(nodeId, { status: 'idle', progress: 0 })
  },

  retry: async (nodeId) => {
    const data = studyNode(nodeId)
    if (!data) return
    await get().runAuto(nodeId, {
      interval: data.studyInterval ?? 0,
      modelKey: data.studyModelKey,
      outputs: data.studyOutputs
    })
  },

  rerunShot: async (nodeId) => {
    const data = cineNode(nodeId)
    if (!data) return
    const ref = data.studyRef
    if (!ref || ref.kind !== 'shot-text' || !ref.index) return

    const modelCheck = validateStudyModel(
      useSettingsStore.getState().providers,
      data.studyModelKey
    )
    if (!modelCheck.ok) {
      useUIStore.getState().showToast(
        fst(
          modelCheck.reason === 'required'
            ? 'parse.modelRequired'
            : 'parse.modelUnavailable'
        ),
        'error'
      )
      return
    }

    const study = await window.api.filmStudy.rerunShot(
      ref.studyId,
      ref.index,
      modelCheck.modelKey
    )
    const shot = study.shots?.find((item) => item.index === ref.index)
    if (!shot) return
    const scene = study.scenes?.find(
      (item) =>
        shot.index >= item.shots[0] && shot.index <= item.shots[1]
    )

    const canvas = useCanvasStore.getState()
    for (const node of canvas.nodes) {
      if (node.type !== 'cine') continue
      const nodeRef = node.data.studyRef
      if (
        !nodeRef ||
        nodeRef.studyId !== ref.studyId ||
        nodeRef.index !== ref.index
      ) {
        continue
      }

      if (nodeRef.kind === 'shot') {
        const outputs = node.data.outputs
        if (!outputs?.length) continue
        const isFirst = String(node.data.title ?? '').endsWith('首')
        canvas.patchNodeData(node.id, {
          outputs: [
            { ...outputs[0], path: isFirst ? shot.firstFrame : shot.lastFrame }
          ]
        })
      } else if (nodeRef.kind === 'shot-text') {
        canvas.patchNodeData(node.id, {
          text: buildShotMarkdown(shot, scene)
        })
      }
    }
  },

  addStudyGroup: async (nodeId, kind) => {
    const data = studyNode(nodeId)
    if (!data?.studyId) return
    const study = await window.api.filmStudy.load(data.studyId)
    const canvas = useCanvasStore.getState()

    if (kind === 'scene') {
      const items = (study.scenes ?? []).filter((item) => item.basePath)
      if (items.length === 0) {
        useUIStore.getState().showToast(fst('parse.noScenes'))
        return
      }
      const assets: GeneratedAsset[] = items.map((item) => ({
        id: `${study.id}-scene-${item.id}`,
        path: item.basePath as string,
        kind: 'image',
        createdAt: study.updatedAt,
        model: '逐帧拉片',
        width: 480,
        height: 270
      }))
      const ids = canvas.addAssetNodes(
        'image',
        { x: 0, y: 0 },
        assets,
        '场景',
        nodeId,
        {
          groupTitle: '场景',
          groupColor: 'green',
          columns: 4,
          cellWidth: 220,
          scope: 'project',
          connectGroup: true
        },
        true
      )
      ids.forEach((id, index) => {
        const item = items[index]
        canvas.patchNodeData(id, {
          title: `${item.id} · ${item.name}`,
          studyRef: { studyId: study.id, kind: 'scene', key: item.id }
        })
      })
      layoutStudyOutputs(nodeId, study.id)
      return
    }

    if (kind === 'style') {
      if (!study.style) {
        useUIStore.getState().showToast(fst('parse.noStyle'))
        return
      }
      const id = canvas.addNode('text', { x: 0, y: 0 })
      canvas.patchNodeData(id, {
        title: '风格档案',
        text: buildStyleMarkdown(study.style),
        status: 'done',
        assetOnly: true,
        studyRef: { studyId: study.id, kind: 'style' }
      })
      canvas.resizeNode(id, 360, 520)
      canvas.onConnect({ source: nodeId, target: id })
      layoutStudyOutputs(nodeId, study.id)
      return
    }

    const assets: GeneratedAsset[] = []
    if (study.audio?.bgmPath) {
      assets.push({
        id: `${study.id}-bgm`,
        path: study.audio.bgmPath,
        kind: 'audio',
        createdAt: study.updatedAt,
        model: '逐帧拉片',
        hasAudio: true
      })
    }
    if (assets.length === 0) {
      useUIStore.getState().showToast(fst('parse.noAudio'))
      return
    }
    const ids = canvas.addAssetNodes(
      'audio',
      { x: 0, y: 0 },
      assets,
      '音频',
      nodeId,
      {
        groupTitle: '音频',
        groupColor: 'amber',
        columns: 3,
        cellWidth: 260,
        scope: 'project',
        connectGroup: true
      },
      true
    )
    ids.forEach((id, index) => {
      canvas.patchNodeData(id, {
        title:
          index === 0 && study.audio?.bgmPath
            ? 'BGM'
            : `声音样本 ${index + 1}`,
        studyRef: { studyId: study.id, kind: 'audio' }
      })
    })
    layoutStudyOutputs(nodeId, study.id)
  },

  addStudyAudio: async (nodeId, mode) => {
    const data = studyNode(nodeId)
    if (!data?.studyId) return
    const studyId = data.studyId
    const toast = useUIStore.getState().showToast

    try {
      if (mode !== 'original') {
        let installed = false
        try {
          const status = await window.api.components.status()
          installed =
            status.find((item) => item.kind === 'stem-model')?.state ===
            'installed'
        } catch {
          installed = false
        }
        if (!installed) {
          toast(fst('parse.stemComponentRequired'), 'error')
          useSettingsStore.getState().openPanel('components')
          return
        }
      }

      const asset = await window.api.filmStudy.extractAudio(studyId, mode)
      const canvas = useCanvasStore.getState()
      const title =
        mode === 'original' ? '原音轨' : mode === 'vocal' ? '人声' : '背景音'
      const ids = canvas.addAssetNodes(
        'audio',
        { x: 0, y: 0 },
        [
          {
            id: `${studyId}-audio-${mode}-${Date.now()}`,
            path: asset.path,
            kind: 'audio',
            createdAt: new Date().toISOString(),
            model: '逐帧拉片',
            duration: asset.duration,
            hasAudio: true
          }
        ],
        title,
        nodeId,
        { scope: 'project' },
        true
      )
      ids.forEach((id) =>
        canvas.patchNodeData(id, {
          studyRef: { studyId, kind: 'audio', key: mode }
        })
      )
      layoutStudyOutputs(nodeId, studyId)
      toast(fst('parse.audioCreated', { title }))
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error')
    }
  },

  replaceStudy: (study) => set({ study }),

  rememberFilmTurn: (turnId, study) => {
    if (!turnId) return
    filmTurnSnapshots.set(turnId, structuredClone(study))
    while (filmTurnSnapshots.size > MAX_FILM_TURN_SNAPSHOTS) {
      const oldest = filmTurnSnapshots.keys().next().value
      if (!oldest) break
      filmTurnSnapshots.delete(oldest)
    }
  },

  undoFilmTurn: async (turnId) => {
    const snapshot = filmTurnSnapshots.get(turnId)
    if (!snapshot) return false
    filmTurnSnapshots.delete(turnId)

    try {
      const saved = await window.api.filmStudy.save(snapshot)
      if (get().study?.id === saved.id) set({ study: saved })
      return true
    } catch {
      return false
    }
  },

  saveNow: async () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    const current = get().study
    if (!current) return

    try {
      const saved = await window.api.filmStudy.save(current)
      if (get().study?.id === saved.id) set({ study: saved })
    } catch {
      // 本地编辑保留，下一次保存重试
    }
  }
}))
