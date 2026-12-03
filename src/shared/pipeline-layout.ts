import type { ShotPlan } from './shotplan-types'

export interface PipelinePoint {
  x: number
  y: number
}

export interface PipelineSize {
  width: number
  height: number
}

export interface PipelineRect extends PipelinePoint, PipelineSize {}

export interface PipelineShotSlot extends PipelineRect {
  unitId: string
  shotIds: string[]
}

export interface PipelineLayoutUnit {
  id: string
  sceneId: string
  shotIds: string[]
}

export interface PipelineSceneLayout {
  sceneId: string
  title: string
  group: PipelineRect
  stage: PipelinePoint
  shots: PipelineShotSlot[]
}

export interface PipelineLayout {
  assets: PipelinePoint
  script: PipelinePoint
  shotplan: PipelinePoint
  scenes: PipelineSceneLayout[]
  film: PipelinePoint
}

export interface PipelineLayoutOptions {
  columnGap?: number
  rowGap?: number
  shotWidth?: number
  /** 单个生成单元占用的总高度：关键帧 160 + 间距 40 + 视频 220 */
  shotHeight?: number
  shotsPerRow?: number
  stageWidth?: number
  stageOffsetX?: number
  sceneGap?: number
  /** 场组列最左侧 x：剧本 + 分镜之后 */
  sceneStartX?: number
  /** 场组列起点 y */
  sceneStartY?: number
  /** 剧本与分镜之间的水平间距 */
  textGap?: number
}

const DEFAULTS: Required<PipelineLayoutOptions> = {
  columnGap: 24,
  rowGap: 24,
  shotWidth: 260,
  shotHeight: 420,
  shotsPerRow: 3,
  stageWidth: 420,
  /** 左侧留白 24 + 导演台宽 420 + 与镜单元的间距 48 */
  stageOffsetX: 492,
  sceneGap: 48,
  sceneStartX: 936,
  sceneStartY: 0,
  textGap: 120
}

/**
 * 场级流水线布局：剧本、分镜、场组从左到右横向排列，
 * 场组之间纵向堆叠；组内左侧导演台、右侧镜单元按 3 列换行，
 * 剪辑室在最右侧。
 *
 * 纯函数，只算位置；节点和 group 的实际创建由 renderer bridge 执行。
 */
export function buildPipelineLayout(
  plan: ShotPlan,
  options: PipelineLayoutOptions = {},
  units: PipelineLayoutUnit[] = []
): PipelineLayout {
  const config = { ...DEFAULTS, ...options }
  const rowsByScene = new Map<string, string[]>()
  for (const scene of plan.scenes) {
    rowsByScene.set(scene.id, [...scene.shotIds])
  }
  for (const row of plan.rows) {
    if (!row.sceneId) continue
    const list = rowsByScene.get(row.sceneId)
    if (list && !list.includes(row.id)) list.push(row.id)
  }

  const scenes: PipelineSceneLayout[] = []
  let y = config.sceneStartY

  for (const scene of plan.scenes) {
    const shotIds = rowsByScene.get(scene.id) ?? []
    const sceneUnits = units.filter((unit) => unit.sceneId === scene.id)
    const slotCount = sceneUnits.length > 0 ? sceneUnits.length : shotIds.length
    const perRow = Math.max(1, config.shotsPerRow)
    const rows = Math.max(1, Math.ceil(slotCount / perRow))
    const columns = Math.min(perRow, Math.max(1, slotCount))
    const shotsWidth =
      columns * config.shotWidth + Math.max(0, columns - 1) * config.columnGap
    const groupWidth = config.stageOffsetX + shotsWidth + 48
    const stageHeight = 280 + 28 + 44 + 48
    const shotsHeight =
      44 + rows * config.shotHeight + Math.max(0, rows - 1) * config.rowGap + 48
    const groupHeight = Math.max(stageHeight, shotsHeight)

    const slotUnits =
      sceneUnits.length > 0
        ? sceneUnits.map((unit) => ({
            unitId: unit.id,
            shotIds: unit.shotIds
          }))
        : shotIds.map((shotId) => ({
            unitId: `unit-${shotId}`,
            shotIds: [shotId]
          }))

    const slots: PipelineShotSlot[] = slotUnits.map((unit, index) => {
      const column = index % perRow
      const row = Math.floor(index / perRow)
      return {
        unitId: unit.unitId,
        shotIds: unit.shotIds,
        x:
          config.stageOffsetX +
          column * (config.shotWidth + config.columnGap),
        y:
          44 +
          row * (config.shotHeight + config.rowGap),
        width: config.shotWidth,
        height: config.shotHeight
      }
    })

    scenes.push({
      sceneId: scene.id,
      title: scene.heading,
      group: {
        x: config.sceneStartX,
        y,
        width: groupWidth,
        height: groupHeight
      },
      stage: { x: 24, y: 44 },
      shots: slots
    })

    y += groupHeight + config.sceneGap
  }

  const maxGroupWidth = scenes.reduce(
    (max, scene) => Math.max(max, scene.group.width),
    0
  )
  const filmX = config.sceneStartX + maxGroupWidth + 96
  const filmY =
    scenes.length > 0
      ? (scenes[0].group.y + scenes[scenes.length - 1].group.y) / 2
      : config.sceneStartY

  return {
    assets: { x: 0, y: 376 + 52 },
    script: { x: 0, y: 0 },
    shotplan: { x: 348 + config.textGap, y: 0 },
    scenes,
    film: { x: filmX, y: filmY }
  }
}
