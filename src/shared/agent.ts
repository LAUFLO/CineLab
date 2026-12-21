import type { GenerateRequest } from './generation'
import type { Capability } from './provider-schema'
import type { TimelineDiff } from './timeline-diff'

export type AgentProfileId = 'canvas' | 'clip' | 'film' | 'stage'

export type AgentPermissionMode = 'read-only' | 'current' | 'full-access'

export interface AgentScope {
  projectPath: string
  canvasId: string
  selectedNodeIds: string[]
  /** 用户在模型选择器里选定的生图/生视频/音频模型 */
  generationModels?: AgentGenerationModels
  /** CineBot 剪辑作用域：当前打开的时间线 */
  timelineId?: string
  studioNodeId?: string
  selectedClipIds?: string[]
  playheadMs?: number
  /** CineBot 导演台作用域：当前打开的导演台画布节点 */
  stageNodeId?: string
  /** MCP 外部调用：不要求节点在画布选中范围内 */
  allowAnyNode?: boolean
}

export interface AgentAttachment {
  /** 已上传到画布的素材节点 */
  nodeId: string
  name: string
  path: string
  scope: 'project' | 'global'
  kind: 'image' | 'video' | 'audio'
}

export interface AgentReference {
  /** 画布素材节点；资产库素材可省略 */
  nodeId?: string
  name: string
  path: string
  scope: 'project' | 'global'
  kind: 'image' | 'video' | 'audio'
}

export interface AgentChatRequest {
  profileId: AgentProfileId
  permissionMode: AgentPermissionMode
  message: string
  canvasId: string
  selectedNodeIds: string[]
  timelineId?: string
  studioNodeId?: string
  selectedClipIds?: string[]
  playheadMs?: number
  stageNodeId?: string
  /** 渲染侧生成的精简场景快照，避免每轮注入完整 StageDoc */
  stageSnapshot?: string
  sessionId?: string
  /** 用户选择的文本模型；省略时自动选择第一个可用模型 */
  modelKey?: string
  /** 用户选择的生图/生视频/音频模型 */
  generationModels?: AgentGenerationModels
  /** 用户本轮附带的本地素材，已经创建为画布节点 */
  attachments?: AgentAttachment[]
  /** 用户用 @ 引用的画布或资产库素材 */
  references?: AgentReference[]
}

export interface AgentModelInfo {
  providerId: string
  modelId: string
  name: string
  providerName?: string
  output: 'text' | 'image' | 'video' | 'audio'
  /** 原始能力标识，例如 audio.tts / audio.music / image.edit */
  capability?: string
}

export interface AgentGenerationModels {
  image?: string
  video?: string
  audio?: string
}

export interface AgentSessionInfo {
  sessionId: string
  title: string
  updatedAt: string
  messageCount: number
  preview?: string
}

export interface AgentUsage {
  input: number
  output: number
  total: number
}

export type AgentProposalStatus =
  | 'pending'
  | 'submitting'
  | 'submitted'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired'

export interface AgentProposal {
  id: string
  sessionId: string
  turnId: string
  status: AgentProposalStatus
  /** 提交时直接交给 generationQueue 的完整请求 */
  request: GenerateRequest
  /** 结果写回当前节点版本栈，还是新建节点并连线 */
  outputTarget?: 'version' | 'new-node'
  nodeTitle: string
  modelName: string
  capability: Capability
  /** 本次请求会生成的媒体数量 */
  count: number
  createdAt: string
  expiresAt: string
  submittedAt?: string
  runId?: string
  error?: string
}

/** 渲染进程登记提案时提交的草稿；模型名与能力由主进程补全 */
export interface AgentProposalDraft {
  turnId: string
  request: GenerateRequest
  nodeTitle: string
  /** 期望数量；只有模型声明了数量参数时才生效 */
  count?: number
}

export interface AgentToolCall {
  callId: string
  name: string
  args: Record<string, unknown>
}

export interface AgentToolResult {
  callId: string
  ok: boolean
  result?: unknown
  error?: string
}

export interface AgentTurnChange {
  createdNodeIds: string[]
  updatedNodeIds: string[]
  deletedNodeIds: string[]
  createdEdgeIds: string[]
  deletedEdgeIds: string[]
  previousTitles: Record<string, string>
  previousPositions: Record<string, { x: number; y: number }>
  /** 本轮是否修改了剪辑室时间线 */
  timelineUpdated?: boolean
  /** 本轮时间线前后差异（由渲染端 endCommandTurn 计算） */
  timelineDiff?: TimelineDiff
  /** 本轮是否修改了导演台场景 */
  stageUpdated?: boolean
  /** 本轮是否修改了拉片数据 */
  filmUpdated?: boolean
}

export type AgentTurnStatus = 'running' | 'completed' | 'cancelled' | 'error'

export interface AgentTurn {
  id: string
  sessionId: string
  status: AgentTurnStatus
  userText: string
  assistantText: string
  toolCalls: AgentToolCall[]
  /** 本轮登记的生成提案 */
  proposalIds: string[]
  change: AgentTurnChange
  usage?: AgentUsage
  error?: string
  startedAt: string
  endedAt?: string
}

export type AgentEvent =
  | { type: 'turn_start'; turn: AgentTurn }
  | { type: 'text'; turnId: string; text: string }
  | { type: 'text_delta'; turnId: string; text: string }
  | { type: 'thinking_delta'; turnId: string; text: string }
  | { type: 'compaction'; turnId?: string; active: boolean }
  | { type: 'retry'; turnId?: string; message?: string }
  | { type: 'queue'; turnId?: string; steering: string[]; followUp: string[] }
  | { type: 'tool_start'; turnId: string; call: AgentToolCall }
  | { type: 'tool_end'; turnId: string; result: AgentToolResult }
  | {
      type: 'confirm_request'
      turnId: string
      call: AgentToolCall
      reason: string
    }
  | { type: 'turn_end'; turn: AgentTurn }
  | { type: 'proposal'; proposal: AgentProposal }
  | { type: 'error'; turnId?: string; message: string }

export interface AgentSessionMessage {
  id: string
  role: 'user' | 'assistant' | 'tool'
  content: string
  turnId?: string
  callId?: string
  toolName?: string
  toolStatus?: 'running' | 'ok' | 'error'
}

export interface AgentSessionSnapshot {
  sessionId: string
  title?: string
  summary?: {
    content: string
    coveredMessages: number
  }
  messages: AgentSessionMessage[]
  turns: AgentTurn[]
}

export interface AgentToolCallRequest extends AgentToolCall {
  turnId: string
  permissionMode: AgentPermissionMode
  scope: AgentScope
}

export interface AgentToolResultInput extends AgentToolResult {
  turnId: string
  change?: AgentTurnChange
}

export interface AgentConfirmInput {
  turnId: string
  callId: string
  approved: boolean
}

export interface AgentSessionEntryBase {
  id: string
  timestamp: string
}

export type AgentSessionEntry =
  | (AgentSessionEntryBase & {
      type: 'session'
      version: 1
      sessionId: string
    })
  | (AgentSessionEntryBase & {
      type: 'message'
      message: AgentSessionMessage
    })
  | (AgentSessionEntryBase & {
      type: 'turn'
      turn: AgentTurn
    })
  | (AgentSessionEntryBase & {
      type: 'meta'
      title: string
    })
  | (AgentSessionEntryBase & {
      type: 'summary'
      content: string
      /** 摘要覆盖的前 N 条 user/assistant 消息 */
      coveredMessages: number
    })
