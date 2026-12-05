import type { ReactNode } from 'react'
import type { NodeKind } from '@shared/canvas-schema'
import type { PromptTemplate } from '@shared/library-schema'
import {
  findPresetTokens,
  type PresetToken
} from '@shared/prompt-preset'
import {
  optionLabelText,
  paramGroupText,
  paramLabelText,
  type ModelDef,
  type ParamDef
} from '@shared/provider-schema'
import type { ReferenceInput } from '@shared/generation'
import type { PoseRef } from '@shared/pose-schema'
import { Icon } from '../components/Icon'
import { Button } from '../components/ui'
import i18n from '../i18n'

const cm = i18n.getFixedT(null, 'canvas-menu') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

export const WIDTH = 760

const PLACEHOLDER_KEYS: Record<NodeKind, string> = {
  text: 'promptModel.placeholderText',
  image: 'promptModel.placeholderImage',
  video: 'promptModel.placeholderVideo',
  audio: 'promptModel.placeholderAudio',
  study: 'promptModel.placeholderStudy'
}

export function placeholderFor(kind: NodeKind): string {
  return cm(PLACEHOLDER_KEYS[kind])
}

export interface ModelOption {
  key: string
  providerName: string
  model: ModelDef
}

export function defaultParams(model: ModelDef): Record<string, unknown> {
  const values: Record<string, unknown> = {}
  for (const param of model.params) {
    if (param.defaultValue !== undefined) values[param.key] = param.defaultValue
  }
  return values
}

const DURATION_PARAM_KEYS = new Set(['duration', 'seconds'])
const RESOLUTION_PARAM_KEYS = new Set(['resolution', 'size'])

function isUnitlessNumber(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    /^-?\d+(\.\d+)?$/.test(value.trim())
  )
}

export function paramGroupName(param: ParamDef): string {
  if (param.key === 'ratio' || param.key === 'aspect_ratio') {
    return cm('promptModel.groupRatio')
  }
  if (param.key === 'size') {
    return paramGroupText(param).trim() || cm('promptModel.groupSize')
  }
  if (param.key === 'resolution') {
    return paramGroupText(param).trim() || cm('promptModel.groupResolution')
  }
  return (
    paramGroupText(param).trim() ||
    paramLabelText(param).trim() ||
    cm('promptModel.groupOther')
  )
}

export function paramLabel(param: ParamDef, value: unknown): string {
  if (param.type === 'boolean') {
    return value
      ? cm('promptModel.booleanOn')
      : cm('promptModel.booleanOff')
  }
  if (param.type === 'select') {
    const option = param.options?.find((item) => item.value === value)
    const label = option ? optionLabelText(option) : String(value ?? '')
    return RESOLUTION_PARAM_KEYS.has(param.key) &&
      isUnitlessNumber(label.trim())
      ? `${label}P`
      : label
  }
  if (DURATION_PARAM_KEYS.has(param.key) && isUnitlessNumber(value)) {
    return `${value}s`
  }
  if (RESOLUTION_PARAM_KEYS.has(param.key) && isUnitlessNumber(value)) {
    return `${value}P`
  }
  return String(value ?? '')
}

export function ratioOf(label: string): string | null {
  const match = /^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/.exec(label.trim())
  return match ? `${match[1]} / ${match[2]}` : null
}

export type MentionGroupName = '已引用' | '画布' | '资产库' | '角色' | '姿势'

export type RefKind = 'image' | 'video' | 'audio'
export type MentionKind = RefKind | 'text'

export interface PickedRef extends ReferenceInput {
  kind: RefKind
  /** 动作姿势引用携带的快照，用于槽位标签和生成前移除 @ 标记 */
  pose?: PoseRef
}

export interface MentionItem {
  key: string
  name: string
  group: MentionGroupName
  path?: string
  scope?: ReferenceInput['scope']
  refs?: ReferenceInput[]
  thumb?: string
  kind?: MentionKind
  nodeId?: string
  pose?: PoseRef
}

export const VIDEO_PATH = /\.(mp4|webm|mov|mkv)$/i

export const MAX_TEXT_CONTEXT = 4000

export interface TextContext {
  title: string
  text: string
  nodeId?: string
}

export interface Span {
  start: number
  end: number
}

export interface TitleSpan extends Span {
  name: string
}

/**
 * 在文本中按标题长度从长到短做不重叠匹配。
 * 避免 `@视频节点 5 · 当前帧 · 提示词` 同时命中更短的 `视频节点 5 · 当前帧`。
 */
export function matchTitleSpans(
  text: string,
  names: string[],
  options: { prefix?: string; occupied?: Span[] } = {}
): TitleSpan[] {
  const prefix = options.prefix ?? ''
  const occupied: Span[] = [...(options.occupied ?? [])]
  const result: TitleSpan[] = []
  const seen = new Set<string>()
  const sorted = [...new Set(names.filter(Boolean))].sort(
    (a, b) => b.length - a.length
  )

  for (const name of sorted) {
    const needle = `${prefix}${name}`
    let from = 0
    while (from <= text.length - needle.length) {
      const start = text.indexOf(needle, from)
      if (start < 0) break
      const end = start + needle.length
      const overlaps = occupied.some(
        (span) => start < span.end && end > span.start
      )
      if (!overlaps) {
        occupied.push({ start, end })
        if (!seen.has(name)) {
          seen.add(name)
          result.push({ name, start, end })
        }
        break
      }
      from = start + 1
    }
  }

  return result
}

export function buildPromptWithContext(
  prompt: string,
  contexts: TextContext[]
): string {
  if (contexts.length === 0) return prompt
  const blocks = contexts.map(
    (item) =>
      `【参考文本：${item.title}】\n${item.text.slice(0, MAX_TEXT_CONTEXT)}`
  )
  return [...blocks, prompt].filter(Boolean).join('\n\n---\n\n')
}

export function isVideoPath(path: string): boolean {
  return VIDEO_PATH.test(path)
}

export const MENTION_GROUPS: MentionGroupName[] = ['已引用', '画布', '资产库', '角色', '姿势']

/**
 * @ 菜单去重：同一媒体文件（scope:path）只保留第一条。
 * 画布节点在素材之前生成，因此同文件优先保留画布节点；角色是逻辑实体，不参与。
 */
export function dedupeMentionItems(items: MentionItem[]): MentionItem[] {
  const seenKeys = new Set<string>()
  const seenRefs = new Set<string>()
  const result: MentionItem[] = []

  for (const item of items) {
    if (seenKeys.has(item.key)) continue
    if (item.group !== '角色' && item.path) {
      const refKey = `${item.scope ?? 'project'}:${item.path}`
      if (seenRefs.has(refKey)) continue
      seenRefs.add(refKey)
    }
    seenKeys.add(item.key)
    result.push(item)
  }

  return result
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function renderMentionText(
  text: string,
  names: string[],
  poseNames: string[] = []
): ReactNode[] {
  if (names.length === 0 && poseNames.length === 0) return [text]

  const allNames = [...new Set([...names, ...poseNames])]
  const pattern = new RegExp(`(@(?:${allNames.map(escapeRegExp).join('|')}))`, 'g')
  return text.split(pattern).map((part, index) => {
    const mentioned =
      part.startsWith('@') && allNames.some((name) => part === `@${name}`)
    const isPose =
      mentioned && poseNames.some((name) => part === `@${name}`)

    if (mentioned && isPose) {
      return (
        <span
          key={index}
          className="relative inline-block rounded-full text-fg [text-indent:0]"
        >
          <span className="invisible">{part}</span>
          <span className="pointer-events-none absolute left-0 right-0 top-1/2 flex h-[22px] -translate-y-1/2 items-center overflow-hidden rounded-full border border-pose/50 bg-pose/10 px-1.5 text-[11px] leading-none text-fg">
            <span className="min-w-0 flex-1 truncate">{part}</span>
          </span>
        </span>
      )
    }

    return mentioned ? (
      <span
        key={index}
        className="rounded-md bg-[color-mix(in_srgb,var(--link)_16%,transparent)] text-link"
      >
        {part}
      </span>
    ) : (
      part
    )
  })
}

/** 统一渲染 @ 引用与预设提示词胶囊；预设保留 # 前缀以维持字符宽度对齐。 */
export function renderPromptText(
  text: string,
  names: string[],
  templates: PromptTemplate[],
  onRemovePreset?: (token: PresetToken) => void,
  poseNames: string[] = []
): ReactNode[] {
  const tokens = findPresetTokens(text, templates)
  if (tokens.length === 0) return renderMentionText(text, names, poseNames)

  const nodes: ReactNode[] = []
  let last = 0

  tokens.forEach((token, index) => {
    if (token.start > last) {
      nodes.push(
        <span key={`text-${index}`}>
          {renderMentionText(text.slice(last, token.start), names, poseNames)}
        </span>
      )
    }

    nodes.push(
      <span
        key={`preset-${index}`}
        className="relative inline-block rounded-full text-fg [text-indent:0]"
      >
        <span className="invisible">#{token.name}</span>
        <span className="pointer-events-none absolute left-0 right-0 top-1/2 flex h-[22px] -translate-y-1/2 items-center overflow-hidden rounded-full border border-preset/50 bg-preset/10 pl-[6px] pr-1 text-[11px] leading-none text-fg">
          <span className="min-w-0 flex-1 truncate">{token.name}</span>
        </span>
        {onRemovePreset ? (
          <Button
            type="button"
            unstyled
            aria-label={cm('promptModel.removePreset', { name: token.name })}
            className="pointer-events-auto absolute -right-1 -top-1 z-[1] flex h-3 w-3 items-center justify-center rounded-full border border-border bg-surface text-fg-muted hover:border-danger hover:text-danger"
            onPointerDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
              onRemovePreset(token)
            }}
          >
            <Icon name="close" size={7} />
          </Button>
        ) : null}
      </span>
    )
    last = token.end
  })

  if (last < text.length) {
    nodes.push(
      <span key="text-tail">
        {renderMentionText(text.slice(last), names, poseNames)}
      </span>
    )
  }

  return nodes
}
