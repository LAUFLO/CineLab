import type { ReferenceScope } from './asset-schema'

/** 动作姿势分类，官方与用户共用。 */
export const POSE_CATEGORIES = [
  '站姿',
  '坐姿',
  '跪姿',
  '蹲姿',
  '卧姿',
  '手部',
  '动作'
] as const

export type PoseCategory = (typeof POSE_CATEGORIES)[number]

/** 视角顺序固定：正面 → 斜侧 → 侧面 → 俯视 → 仰视。 */
export const POSE_ANGLES = ['正面', '斜侧', '侧面', '俯视', '仰视'] as const

export type PoseAngle = (typeof POSE_ANGLES)[number]

export const POSE_ANGLE_KEYS: Record<PoseAngle, string> = {
  正面: 'front',
  斜侧: 'diag',
  侧面: 'side',
  俯视: 'above',
  仰视: 'below'
}

export const POSE_SERIES = ['std', 'upper', 'sexy', 'custom'] as const

export type PoseSeries = (typeof POSE_SERIES)[number]

export type PoseSource = 'official' | 'user'

export type PoseCategorySource = 'official' | 'user'

export interface PoseCategoryEntry {
  name: string
  source: PoseCategorySource
}

export interface PoseView {
  /** 稳定 id：官方 std_P001_front；用户 姿势/<目录>/front */
  id: string
  angle: PoseAngle
  /** 官方相对 poses 根；用户相对库根 */
  image: string
  cover: string
}

export interface PoseGroup {
  /** 官方 std_P001；用户 姿势/<目录> */
  id: string
  name: string
  nameEn: string
  series: PoseSeries
  category: string
  cover: string
  views: PoseView[]
  source: PoseSource
  version: number
}

/**
 * 节点里的姿势引用快照。
 * path 指向 official / global / project 资源；项目默认不复制图片。
 */
export interface PoseRef {
  /** 视角 id */
  poseId: string
  groupId: string
  /** 当前语言插入的文本，不含 @ */
  mention: string
  /** 另一种语言的文本，生成时一并移除 */
  mentionEn?: string
  name: string
  nameEn?: string
  angle: PoseAngle
  path: string
  scope: ReferenceScope
  cover: string
  source: PoseSource
  series?: string
  category?: string
}

export interface PoseViewInput {
  angle: PoseAngle
  /** 新增或替换视角时的本地图片绝对路径 */
  imageSourcePath?: string
  /** 编辑时保留已有视角的相对路径 */
  existingPath?: string
}

export interface PoseSaveInput {
  /** 传入时为编辑，缺省为新建 */
  id?: string
  name: string
  nameEn?: string
  /** 官方分类或用户自定义分类名称 */
  category: string
  views: PoseViewInput[]
  /** 手动指定封面视角；缺省正面优先 */
  coverAngle?: PoseAngle
}

const ILLEGAL_NAME = /[\\/:*?"<>|]/

/** 名称比较键：全角转半角、去首尾空白、忽略大小写和空白。 */
export function poseNameKey(name: string): string {
  return name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '')
}

export function validatePoseName(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return '姿势名称不能为空'
  if (trimmed.length > 30) return '姿势名称不能超过 30 个字符'
  if (ILLEGAL_NAME.test(trimmed)) return '姿势名称不能包含 \\ / : * ? " < > |'
  return null
}

export function validatePoseNameEn(name: string): string | null {
  const trimmed = name.trim()
  if (trimmed.length > 80) return '英文名称不能超过 80 个字符'
  if (ILLEGAL_NAME.test(trimmed)) return '英文名称不能包含 \\ / : * ? " < > |'
  return null
}

export function validatePoseCategoryName(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return '分类名称不能为空'
  if (trimmed === '全部') return '「全部」是内置筛选名称，不能作为分类名'
  if (trimmed.length > 30) return '分类名称不能超过 30 个字符'
  if (ILLEGAL_NAME.test(trimmed)) return '分类名称不能包含 \\ / : * ? " < > |'
  return null
}

/** 目录名只保留安全字符，显示名仍然使用用户输入。 */
export function poseFolderName(name: string): string {
  return name
    .normalize('NFKC')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 40)
}

/** 插入提示词的引用文本，例如「后仰坐・单膝立起・正面」。 */
export function poseMention(name: string, angle: string): string {
  return `${name.trim()}・${angle}`
}

/** 用户视角的稳定 id，例如 姿势/我的坐姿/front。 */
export function poseViewId(groupId: string, angle: PoseAngle): string {
  return `${groupId}/${POSE_ANGLE_KEYS[angle]}`
}

export function isPoseCategory(value: string): value is PoseCategory {
  return (POSE_CATEGORIES as readonly string[]).includes(value)
}

export function isPoseAngle(value: string): value is PoseAngle {
  return (POSE_ANGLES as readonly string[]).includes(value)
}
