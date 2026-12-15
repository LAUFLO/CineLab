import { handle } from './handle'
import { BrowserWindow } from 'electron'
import type {
  AgentAttachment,
  AgentChatRequest,
  AgentConfirmInput,
  AgentEvent,
  AgentGenerationModels,
  AgentProposal,
  AgentProposalDraft,
  AgentReference,
  AgentToolCallRequest,
  AgentToolResultInput
} from '@shared/agent'
import { AppError } from '@shared/errors'
import { listAgentModels, listTextModels, resolveTextModel } from '../agent/model'
import {
  activeProposal,
  cancelProposal,
  createProposal,
  deleteSessionProposals,
  setProposalChangeListener,
  submitProposal
} from '../agent/proposals'
import {
  cancelTurn,
  getActiveTurnInfo,
  resolveConfirmation,
  resolveToolResult,
  startTurn
} from '../agent/pi/runtime'
import {
  compactPiSession,
  createPiSession,
  deletePiSession,
  listPiSessions,
  loadPiSession,
  renamePiSession
} from '../agent/pi/session'
import { requireProjectRoot } from '../agent/session'
import { forwardToRemotes } from '../mobile/event-tap'

/** 远端（浏览器/手机）发起的回合使用固定窗口 id，事件只回给远端会话 */
const REMOTE_WINDOW_ID = -1001

function isRemoteEvent(event: { sender: Electron.WebContents }): boolean {
  return Boolean((event as unknown as { __cinelabRemote?: boolean }).__cinelabRemote)
}


function broadcastProposal(proposal: AgentProposal): void {
  const event: AgentEvent = { type: 'proposal', proposal }
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    win.webContents.send('agent:event', event)
  }
}

function assertChatRequest(input: unknown): AgentChatRequest {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new AppError('agent.requestInvalid')
  }
  const request = input as Partial<AgentChatRequest>
  if (typeof request.message !== 'string' || !request.message.trim()) {
    throw new AppError('agent.messageEmpty')
  }
  if (request.message.length > 8000) {
    throw new AppError('agent.messageTooLong', { max: 8000 })
  }
  if (typeof request.canvasId !== 'string') {
    throw new AppError('agent.canvasIdMissing')
  }
  if (!Array.isArray(request.selectedNodeIds)) {
    throw new AppError('agent.selectedNodesMissing')
  }
  const selectedNodeIds = request.selectedNodeIds.filter(
    (id): id is string => typeof id === 'string'
  )
  if (selectedNodeIds.length > 50) {
    throw new AppError('agent.selectedNodesTooMany')
  }

  const selectedClipIds = Array.isArray(request.selectedClipIds)
    ? request.selectedClipIds.filter(
        (id): id is string => typeof id === 'string'
      )
    : []
  if (selectedClipIds.length > 200) {
    throw new AppError('agent.selectedClipsTooMany')
  }

  const attachments: AgentAttachment[] = []
  if (request.attachments !== undefined) {
    if (!Array.isArray(request.attachments) || request.attachments.length > 8) {
      throw new AppError('agent.attachmentsTooMany', { max: 8 })
    }
    for (const item of request.attachments) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new AppError('agent.attachmentInvalid')
      }
      const attachment = item as Partial<AgentAttachment>
      if (
        typeof attachment.nodeId !== 'string' ||
        !attachment.nodeId.trim() ||
        attachment.nodeId.length > 120
      ) {
        throw new AppError('agent.attachmentNodeIdInvalid')
      }
      if (
        typeof attachment.name !== 'string' ||
        !attachment.name.trim() ||
        attachment.name.length > 200
      ) {
        throw new AppError('agent.attachmentNameInvalid')
      }
      const path = attachment.path
      if (
        typeof path !== 'string' ||
        !path.trim() ||
        path.length > 2000 ||
        path.includes('..') ||
        path.startsWith('/') ||
        path.startsWith('\\') ||
        /^[a-zA-Z]:/.test(path)
      ) {
        throw new AppError('agent.attachmentPathNotRelative')
      }
      if (attachment.scope !== 'project' && attachment.scope !== 'global') {
        throw new AppError('agent.attachmentScopeInvalid')
      }
      if (
        attachment.kind !== 'image' &&
        attachment.kind !== 'video' &&
        attachment.kind !== 'audio'
      ) {
        throw new AppError('agent.attachmentKindInvalid')
      }
      attachments.push({
        nodeId: attachment.nodeId.trim(),
        name: attachment.name.trim(),
        path,
        scope: attachment.scope,
        kind: attachment.kind
      })
    }
  }

  const generationModels: AgentGenerationModels = {}
  if (request.generationModels !== undefined) {
    if (
      typeof request.generationModels !== 'object' ||
      request.generationModels === null ||
      Array.isArray(request.generationModels)
    ) {
      throw new AppError('agent.generationModelsInvalid')
    }
    for (const output of ['image', 'video', 'audio'] as const) {
      const value = request.generationModels[output]
      if (value === undefined) continue
      if (
        typeof value !== 'string' ||
        !value.includes('/') ||
        value.length > 300
      ) {
        throw new AppError('agent.outputModelKeyInvalid', { output })
      }
      generationModels[output] = value
    }
  }

  const references: AgentReference[] = []
  if (request.references !== undefined) {
    if (!Array.isArray(request.references) || request.references.length > 8) {
      throw new AppError('agent.referencesTooMany', { max: 8 })
    }
    for (const item of request.references) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new AppError('agent.referenceAssetInvalid')
      }
      const reference = item as Partial<AgentReference>
      if (
        reference.nodeId !== undefined &&
        (typeof reference.nodeId !== 'string' ||
          !reference.nodeId.trim() ||
          reference.nodeId.length > 120)
      ) {
        throw new AppError('agent.referenceAssetNodeIdInvalid')
      }
      if (
        typeof reference.name !== 'string' ||
        !reference.name.trim() ||
        reference.name.length > 200
      ) {
        throw new AppError('agent.referenceAssetNameInvalid')
      }
      const path = reference.path
      if (
        typeof path !== 'string' ||
        !path.trim() ||
        path.length > 2000 ||
        path.includes('..') ||
        path.startsWith('/') ||
        path.startsWith('\\') ||
        /^[a-zA-Z]:/.test(path)
      ) {
        throw new AppError('agent.referenceAssetPathNotRelative')
      }
      if (reference.scope !== 'project' && reference.scope !== 'global') {
        throw new AppError('agent.referenceAssetScopeInvalid')
      }
      if (
        reference.kind !== 'image' &&
        reference.kind !== 'video' &&
        reference.kind !== 'audio'
      ) {
        throw new AppError('agent.referenceAssetKindInvalid')
      }
      references.push({
        ...(reference.nodeId ? { nodeId: reference.nodeId.trim() } : {}),
        name: reference.name.trim(),
        path,
        scope: reference.scope,
        kind: reference.kind
      })
    }
  }
  if (
    request.timelineId !== undefined &&
    (typeof request.timelineId !== 'string' ||
      request.timelineId.length > 120)
  ) {
    throw new AppError('agent.timelineIdInvalid')
  }
  if (
    request.studioNodeId !== undefined &&
    (typeof request.studioNodeId !== 'string' ||
      request.studioNodeId.length > 120)
  ) {
    throw new AppError('agent.studioNodeIdInvalid')
  }
  if (
    request.stageNodeId !== undefined &&
    (typeof request.stageNodeId !== 'string' ||
      request.stageNodeId.length > 120)
  ) {
    throw new AppError('agent.stageNodeIdInvalid')
  }

  const permissionMode =
    request.permissionMode === 'read-only' ? 'read-only' : 'current'
  const profileId = request.profileId === 'clip' ||
    request.profileId === 'film' ||
    request.profileId === 'stage'
    ? request.profileId
    : 'canvas'
  return {
    profileId,
    permissionMode,
    message: request.message.trim(),
    canvasId: request.canvasId,
    selectedNodeIds,
    ...(typeof request.timelineId === 'string'
      ? { timelineId: request.timelineId }
      : {}),
    ...(typeof request.studioNodeId === 'string'
      ? { studioNodeId: request.studioNodeId }
      : {}),
    ...(typeof request.stageNodeId === 'string'
      ? { stageNodeId: request.stageNodeId }
      : {}),
    ...(selectedClipIds.length > 0 ? { selectedClipIds } : {}),
    ...(typeof request.playheadMs === 'number' &&
    Number.isFinite(request.playheadMs)
      ? { playheadMs: Math.max(0, request.playheadMs) }
      : {}),
    ...(typeof request.sessionId === 'string'
      ? { sessionId: request.sessionId }
      : {}),
    ...(typeof request.modelKey === 'string' &&
    request.modelKey.includes('/') &&
    request.modelKey.length <= 300
      ? { modelKey: request.modelKey }
      : {}),
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(references.length > 0 ? { references } : {}),
    ...(Object.keys(generationModels).length > 0
      ? { generationModels }
      : {})
  }
}

export function registerAgentIpc(): void {
  setProposalChangeListener(broadcastProposal)

  handle('agent:chat', async (event, input: unknown) => {
    const request = assertChatRequest(input)
    const remote = isRemoteEvent(event)
    const win = remote ? null : BrowserWindow.fromWebContents(event.sender)

    const sendEvent = (payload: AgentEvent): void => {
      if (remote) {
        forwardToRemotes('agent:event', [payload])
        return
      }
      if (!win || win.isDestroyed()) return
      win.webContents.send('agent:event', payload)
    }

    const sendToolCall = (call: AgentToolCallRequest): void => {
      if (remote) {
        forwardToRemotes('agent:tool-call', [call])
        return
      }
      if (!win || win.isDestroyed()) return
      win.webContents.send('agent:tool-call', call)
    }

    return startTurn(
      request,
      { sendEvent, sendToolCall },
      remote ? REMOTE_WINDOW_ID : event.sender.id
    )
  })

  handle('agent:cancel', (event, turnId: unknown) => {
    if (typeof turnId !== 'string') return
    cancelTurn(turnId, isRemoteEvent(event) ? REMOTE_WINDOW_ID : event.sender.id)
  })

  handle('agent:tool-result', (event, input: unknown) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return
    const result = input as AgentToolResultInput
    if (
      typeof result.turnId !== 'string' ||
      typeof result.callId !== 'string' ||
      typeof result.ok !== 'boolean'
    ) {
      return
    }
    resolveToolResult(result, isRemoteEvent(event) ? REMOTE_WINDOW_ID : event.sender.id)
  })

  handle('agent:confirm', (event, input: unknown) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return
    const value = input as Partial<AgentConfirmInput>
    if (
      typeof value.turnId !== 'string' ||
      typeof value.callId !== 'string' ||
      typeof value.approved !== 'boolean'
    ) {
      return
    }
    resolveConfirmation(
      {
        turnId: value.turnId,
        callId: value.callId,
        approved: value.approved
      },
      isRemoteEvent(event) ? REMOTE_WINDOW_ID : event.sender.id
    )
  })

  handle('agent:session-load', async (_event, sessionId: unknown) => {
    if (typeof sessionId !== 'string' || !sessionId.trim()) {
      throw new AppError('agent.sessionIdMissing')
    }
    const root = requireProjectRoot()
    return loadPiSession(root, sessionId.trim())
  })

  handle('agent:session-list', async () => {
    return listPiSessions(requireProjectRoot())
  })

  handle('agent:session-create', async (_event, title: unknown) => {
    return createPiSession(
      requireProjectRoot(),
      typeof title === 'string' ? title : '新对话'
    )
  })

  handle(
    'agent:session-rename',
    async (_event, sessionId: unknown, title: unknown) => {
      if (typeof sessionId !== 'string' || typeof title !== 'string') {
        throw new AppError('agent.sessionParamsInvalid')
      }
      return renamePiSession(requireProjectRoot(), sessionId, title)
    }
  )

  handle(
    'agent:session-delete',
    async (_event, sessionId: unknown) => {
      if (typeof sessionId !== 'string' || !sessionId.trim()) {
        throw new AppError('agent.sessionIdMissing')
      }
      const root = requireProjectRoot()
      await deletePiSession(root, sessionId.trim())
      await deleteSessionProposals(root, sessionId.trim())
    }
  )

  handle(
    'agent:session-compact',
    async (_event, sessionId: unknown, modelKey: unknown) => {
      if (typeof sessionId !== 'string' || !sessionId.trim()) {
        throw new AppError('agent.sessionIdMissing')
      }
      return compactPiSession(
        requireProjectRoot(),
        sessionId.trim(),
        typeof modelKey === 'string' ? modelKey : undefined
      )
    }
  )

  handle('agent:text-models', async () => listTextModels())
  handle('agent:models', async () => listAgentModels())

  handle('agent:model-info', async (_event, modelKey: unknown) => {
    const runtime = await resolveTextModel(
      typeof modelKey === 'string' ? modelKey : undefined
    )
    return runtime?.info ?? null
  })

  handle('agent:proposal-create', async (_event, input: unknown) => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new AppError('agent.proposalInvalid')
    }
    const draft = input as AgentProposalDraft
    if (typeof draft.turnId !== 'string') {
      throw new AppError('agent.turnIdMissing')
    }
    const info = getActiveTurnInfo(draft.turnId)
    if (!info) {
      throw new AppError('agent.turnEnded')
    }
    if (
      !draft.request ||
      typeof draft.request !== 'object' ||
      typeof draft.request.nodeId !== 'string' ||
      !info.scope.selectedNodeIds.includes(draft.request.nodeId)
    ) {
      throw new AppError('agent.targetNodeOutsideScope')
    }
    const root = requireProjectRoot()
    return createProposal(root, info.sessionId, draft)
  })

  handle(
    'agent:proposal-active',
    async (_event, sessionId: unknown) => {
      const root = requireProjectRoot()
      return activeProposal(
        root,
        typeof sessionId === 'string' && sessionId.trim()
          ? sessionId.trim()
          : 'main'
      )
    }
  )

  handle(
    'agent:proposal-submit',
    async (_event, proposalId: unknown, targetNodeId?: unknown) => {
      if (typeof proposalId !== 'string' || !proposalId.trim()) {
        throw new AppError('agent.proposalIdInvalid')
      }
      const root = requireProjectRoot()
      return submitProposal(
        root,
        proposalId,
        typeof targetNodeId === 'string' ? targetNodeId : undefined
      )
    }
  )

  handle('agent:proposal-cancel', async (_event, proposalId: unknown) => {
    if (typeof proposalId !== 'string' || !proposalId.trim()) {
      throw new AppError('agent.proposalIdInvalid')
    }
    const root = requireProjectRoot()
    return cancelProposal(root, proposalId)
  })
}
