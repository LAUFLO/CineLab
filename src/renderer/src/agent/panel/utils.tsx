import type { ReactNode } from 'react'
import type { TFunction } from 'i18next'
import type { AgentModelInfo } from '@shared/agent'
import type { AgentMessage } from '../agentStore'
import i18n from '../../i18n'

/** 工具 id 保持不变，只把显示名映射到 `agent` 命名空间的 key。 */
const TOOL_LABEL_KEYS = {
  canvas_get: 'tool.canvasGet',
  canvas_update_title: 'tool.canvasUpdateTitle',
  canvas_update_text: 'tool.canvasUpdateText',
  canvas_move_node: 'tool.canvasMoveNode',
  canvas_add_node: 'tool.canvasAddNode',
  canvas_connect: 'tool.canvasConnect',
  canvas_remove_edge: 'tool.canvasRemoveEdge',
  canvas_delete_node: 'tool.canvasDeleteNode',
  canvas_group: 'tool.canvasGroup',
  canvas_ungroup: 'tool.canvasUngroup',
  canvas_node_operations: 'tool.canvasNodeOperations',
  canvas_node_operation: 'tool.canvasNodeOperation',
  capability_catalog: 'tool.capabilityCatalog',
  generation_catalog: 'tool.generationCatalog',
  generation_propose: 'tool.generationPropose',
  library_search: 'tool.librarySearch',
  stage_get: 'tool.stageGet',
  stage_capabilities: 'tool.stageCapabilities',
  stage_add_object: 'tool.stageAddObject',
  stage_transform_object: 'tool.stageTransformObject',
  stage_add_camera: 'tool.stageAddCamera',
  stage_transform_camera: 'tool.stageTransformCamera',
  stage_add_shot: 'tool.stageAddShot',
  stage_update_shot: 'tool.stageUpdateShot',
  stage_remove_shot: 'tool.stageRemoveShot',
  stage_set_camera_track: 'tool.stageSetCameraTrack',
  stage_set_background: 'tool.stageSetBackground',
  stage_update_object: 'tool.stageUpdateObject',
  stage_export_preview: 'tool.stageExportPreview',
  stage_set_active_camera: 'tool.stageSetActiveCamera',
  stage_remove_object: 'tool.stageRemoveObject',
  stage_set_program: 'tool.stageSetProgram',
  stage_add_path: 'tool.stageAddPath',
  stage_update_path: 'tool.stageUpdatePath',
  stage_remove_path: 'tool.stageRemovePath',
  stage_set_path_visible: 'tool.stageSetPathVisible',
  stage_set_lighting: 'tool.stageSetLighting',
  stage_add_light: 'tool.stageAddLight',
  stage_update_light: 'tool.stageUpdateLight',
  stage_remove_light: 'tool.stageRemoveLight',
  timeline_get: 'tool.timelineGet',
  timeline_select_clips: 'tool.timelineSelectClips',
  timeline_set_video: 'tool.timelineSetVideo',
  timeline_move_clips: 'tool.timelineMoveClips',
  timeline_trim_clip: 'tool.timelineTrimClip',
  timeline_split_clips: 'tool.timelineSplitClips',
  timeline_split_by_shots: 'tool.timelineSplitByShots',
  timeline_beat_markers: 'tool.timelineBeatMarkers',
  timeline_beat_split: 'tool.timelineBeatSplit',
  timeline_remove_clips: 'tool.timelineRemoveClips',
  timeline_update_clip: 'tool.timelineUpdateClip',
  timeline_set_track: 'tool.timelineSetTrack',
  timeline_add_marker: 'tool.timelineAddMarker',
  timeline_auto_subtitles: 'tool.timelineAutoSubtitles',
  timeline_remove_silence: 'tool.timelineRemoveSilence',
  timeline_set_transition: 'tool.timelineSetTransition',
  timeline_export: 'tool.timelineExport',
  film_study_get: 'tool.filmStudyGet',
  film_study_auto: 'tool.filmStudyAuto',
  film_study_update_segment: 'tool.filmStudyUpdateSegment',
  film_study_extract_subtitles: 'tool.filmStudyExtractSubtitles',
  film_study_export: 'tool.filmStudyExport',
  capability_search: 'tool.capabilitySearch',
  skill_list: 'tool.skillList',
  skill_read: 'tool.skillRead'
} as const

export function toolLabel(name: string, t: TFunction<'agent'>): string {
  const key = TOOL_LABEL_KEYS[name as keyof typeof TOOL_LABEL_KEYS]
  return key ? t(key) : name
}

export function relativeTime(iso: string, t: TFunction<'agent'>): string {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return ''
  const diff = Date.now() - time
  if (diff < 60_000) return t('session.justNow')
  if (diff < 3_600_000) {
    return t('session.minutesAgo', { count: Math.floor(diff / 60_000) })
  }
  if (diff < 86_400_000) {
    return t('session.hoursAgo', { count: Math.floor(diff / 3_600_000) })
  }
  return new Date(time).toLocaleDateString(i18n.language)
}

export function modelNameOf(
  model: AgentModelInfo | null,
  t: TFunction<'agent'>
): string {
  if (!model) return t('panel.selectModel')
  return model.name
}

export interface MentionItem {
  key: string
  name: string
  kind: 'image' | 'video' | 'audio'
  path: string
  scope: 'project' | 'global'
  nodeId?: string
}

export function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    const key = `${match.index}-${token.slice(0, 8)}`
    if (token.startsWith('**')) {
      parts.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else {
      parts.push(<code key={key}>{token.slice(1, -1)}</code>)
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) parts.push(text.slice(lastIndex))
  return parts
}

export type RenderItem =
  | { kind: 'message'; message: AgentMessage }
  | { kind: 'thoughts'; id: string; tools: AgentMessage[] }

export function buildRenderItems(messages: AgentMessage[]): RenderItem[] {
  const items: RenderItem[] = []
  let tools: AgentMessage[] = []

  const flush = (): void => {
    if (tools.length === 0) return
    items.push({
      kind: 'thoughts',
      id: `${tools[0].turnId ?? ''}:${tools[0].callId ?? tools[0].id}`,
      tools
    })
    tools = []
  }

  for (const message of messages) {
    if (message.role === 'tool') {
      tools.push(message)
      continue
    }
    flush()
    items.push({ kind: 'message', message })
  }
  flush()
  return items
}
