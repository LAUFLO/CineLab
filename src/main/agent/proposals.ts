import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type {
  AgentProposal,
  AgentProposalDraft,
  AgentProposalStatus
} from '@shared/agent'
import {
  isProposalExpired,
  normalizeGenerationParams,
  proposalCount,
  proposalExpiresAt
} from '@shared/agent-proposal'
import { AppError } from '@shared/errors'
import { nodeOperationOutputTarget } from '@shared/node-operation-specs'
import { modelInputs, type Capability } from '@shared/provider-schema'
import { startGeneration } from '../engine/start-generation'
import { getLibraryRoot } from '../library/config'
import { officialPosesRoot } from '../library/poses'
import { resolveInside } from '../media/paths'
import { landTeamAsset, parseTeamRef } from '../team/asset-landing'
import { resolveProvider } from '../settings/store'

const PROPOSAL_ID_PATTERN = /^[a-zA-Z0-9_-]{8,80}$/
const MAX_PROMPT_LENGTH = 8000

type ProposalChangeListener = (proposal: AgentProposal) => void
type ReferenceKind = 'referenceImage' | 'referenceVideo'

const listeners = new Set<ProposalChangeListener>()
const runIndex = new Map<string, { root: string; proposalId: string }>()

export function setProposalChangeListener(
  listener: ProposalChangeListener
): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function emitChange(proposal: AgentProposal): void {
  for (const listener of listeners) {
    try {
      listener(proposal)
    } catch {
      // 监听器失败不影响提案状态
    }
  }
}

export function proposalDirectory(root: string): string {
  return join(root, '.cinelab', 'agent', 'proposals')
}

function proposalFile(root: string, id: string): string {
  if (!PROPOSAL_ID_PATTERN.test(id)) {
    throw new AppError('agent.proposalIdInvalid')
  }
  return join(proposalDirectory(root), `${id}.json`)
}

async function writeProposal(root: string, proposal: AgentProposal): Promise<void> {
  const directory = proposalDirectory(root)
  await fs.mkdir(directory, { recursive: true })
  const file = proposalFile(root, proposal.id)
  const temporary = `${file}.tmp`
  await fs.writeFile(temporary, `${JSON.stringify(proposal, null, 2)}\n`, 'utf8')
  await fs.rename(temporary, file)
}

async function readProposal(
  root: string,
  id: string
): Promise<AgentProposal | null> {
  try {
    const raw = await fs.readFile(proposalFile(root, id), 'utf8')
    return JSON.parse(raw) as AgentProposal
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    return null
  }
}

async function listProposals(root: string): Promise<AgentProposal[]> {
  let entries: string[]
  try {
    entries = await fs.readdir(proposalDirectory(root))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    return []
  }

  const proposals: AgentProposal[] = []
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue
    const id = entry.slice(0, -'.json'.length)
    if (!PROPOSAL_ID_PATTERN.test(id)) continue
    const proposal = await readProposal(root, id)
    if (proposal) proposals.push(proposal)
  }
  return proposals.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

async function patchProposal(
  root: string,
  proposal: AgentProposal,
  patch: Partial<AgentProposal>
): Promise<AgentProposal> {
  const next = { ...proposal, ...patch }
  await writeProposal(root, next)
  emitChange(next)
  return next
}

function assertRelativePath(value: unknown, kind: ReferenceKind): void {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(`agent.${kind}PathEmpty`)
  }
  if (
    value.includes('..') ||
    value.startsWith('/') ||
    value.startsWith('\\') ||
    /^[a-zA-Z]:/.test(value)
  ) {
    throw new AppError(`agent.${kind}PathNotRelative`)
  }
}

function assertDraft(draft: AgentProposalDraft): void {
  if (!draft || typeof draft !== 'object') {
    throw new AppError('agent.proposalInvalid')
  }
  if (typeof draft.turnId !== 'string' || !draft.turnId.trim()) {
    throw new AppError('agent.turnIdMissing')
  }
  if (typeof draft.nodeTitle !== 'string' || draft.nodeTitle.length > 200) {
    throw new AppError('agent.nodeTitleInvalid')
  }

  const request = draft.request
  if (!request || typeof request !== 'object') {
    throw new AppError('agent.requestMissing')
  }
  if (typeof request.nodeId !== 'string' || !request.nodeId.trim()) {
    throw new AppError('agent.targetNodeMissing')
  }
  if (typeof request.modelKey !== 'string' || !request.modelKey.includes('/')) {
    throw new AppError('agent.modelKeyInvalid')
  }
  if (
    typeof request.prompt !== 'string' ||
    !request.prompt.trim() ||
    request.prompt.length > MAX_PROMPT_LENGTH
  ) {
    throw new AppError('agent.promptTooLong', { max: MAX_PROMPT_LENGTH })
  }
  if (
    request.params !== undefined &&
    (typeof request.params !== 'object' ||
      request.params === null ||
      Array.isArray(request.params))
  ) {
    throw new AppError('agent.paramsInvalid')
  }
  if (request.mask !== undefined) {
    if (
      typeof request.mask !== 'string' ||
      !request.mask.startsWith('data:image/png;base64,') ||
      request.mask.length > 12_000_000
    ) {
      throw new AppError('agent.maskInvalid')
    }
  }
  if (
    request.op !== undefined &&
    (typeof request.op !== 'string' ||
      !request.op.trim() ||
      request.op.length > 100)
  ) {
    throw new AppError('agent.operationKeyInvalid')
  }
  if (request.videoOptions !== undefined) {
    throw new AppError('agent.videoEditUnsupported')
  }
  if (request.refs !== undefined && !Array.isArray(request.refs)) {
    throw new AppError('agent.referenceAssetsInvalid')
  }
  for (const ref of request.refs ?? []) {
    assertRelativePath(ref.path, 'referenceImage')
    if (!['firstFrame', 'lastFrame', 'reference'].includes(ref.role)) {
      throw new AppError('agent.referenceRoleInvalid')
    }
    if (ref.scope !== undefined && !['project', 'global'].includes(ref.scope)) {
      throw new AppError('agent.referenceScopeInvalid')
    }
  }
  if (request.video) {
    assertRelativePath(request.video.path, 'referenceVideo')
    if (request.video.scope !== undefined && !['project', 'global'].includes(request.video.scope)) {
      throw new AppError('agent.referenceVideoScopeInvalid')
    }
  }
}

async function assertReferenceExists(
  root: string,
  ref: { path: string; scope?: 'project' | 'global' | 'official' | 'team' },
  kind: ReferenceKind
): Promise<void> {
  // 团队引用：下载落地到本地缓存后查存在性（无服务器信息按缺失处理）
  if (ref.scope === 'team' || ref.path.startsWith('team:')) {
    const parsed = parseTeamRef(ref.path)
    if (!parsed?.serverId) {
      throw new AppError(`agent.${kind}Missing`, { path: ref.path })
    }
    try {
      const landed = await landTeamAsset(parsed.serverId, parsed.assetId)
      await fs.access(await resolveInside(await getLibraryRoot(), landed))
    } catch {
      throw new AppError(`agent.${kind}Missing`, { path: ref.path })
    }
    return
  }
  const base =
    ref.scope === 'official'
      ? officialPosesRoot()
      : ref.scope === 'global'
        ? await getLibraryRoot()
        : root
  let absolute: string
  try {
    absolute = resolveInside(base, ref.path)
  } catch {
    throw new AppError(`agent.${kind}PathInvalid`, { path: ref.path })
  }
  try {
    await fs.access(absolute)
  } catch {
    throw new AppError(`agent.${kind}Missing`, { path: ref.path })
  }
}

async function resolveModel(
  request: AgentProposalDraft['request'],
  requestedCount?: number
): Promise<{
  modelName: string
  capability: Capability
  params: Record<string, unknown>
  count: number
}> {
  const slash = request.modelKey.indexOf('/')
  const providerId = request.modelKey.slice(0, slash)
  const modelId = request.modelKey.slice(slash + 1)

  const provider = await resolveProvider(providerId)
  if (!provider) throw new AppError('agent.providerNotFound')
  if (!provider.apiKey) throw new AppError('agent.providerApiKeyMissing')

  const model = provider.models.find((item) => item.id === modelId)
  if (!model) throw new AppError('agent.modelNotFound')

  const hasCountParam = model.params.some((param) => param.key === 'n')
  if (requestedCount !== undefined && !hasCountParam && requestedCount !== 1) {
    throw new AppError('agent.countUnsupported')
  }

  const inputParams =
    requestedCount !== undefined && hasCountParam
      ? { ...(request.params ?? {}), n: requestedCount }
      : request.params
  const normalized = normalizeGenerationParams(model.params, inputParams)
  if (normalized.issues.length > 0) {
    throw new Error(normalized.issues[0])
  }

  const inputs = modelInputs(model)
  if ((request.refs?.length ?? 0) > 0 && !inputs.includes('image')) {
    throw new AppError('agent.referenceImageUnsupported')
  }
  if (request.video && !inputs.includes('video')) {
    throw new AppError('agent.referenceVideoUnsupported')
  }
  if (request.mask && !model.capability.startsWith('image.')) {
    throw new AppError('agent.maskRequiresImageModel')
  }

  const count = proposalCount(model.capability, normalized.params)

  return {
    modelName: model.name,
    capability: model.capability,
    params: normalized.params,
    count
  }
}

export async function createProposal(
  root: string,
  sessionId: string,
  draft: AgentProposalDraft
): Promise<AgentProposal> {
  assertDraft(draft)
  const requestedCount =
    typeof draft.count === 'number' && Number.isFinite(draft.count)
      ? Math.round(draft.count)
      : undefined
  if (requestedCount !== undefined && (requestedCount < 1 || requestedCount > 8)) {
    throw new AppError('agent.countOutOfRange')
  }
  for (const ref of draft.request.refs ?? []) {
    await assertReferenceExists(root, ref, 'referenceImage')
  }
  if (draft.request.video) {
    await assertReferenceExists(root, draft.request.video, 'referenceVideo')
  }
  const model = await resolveModel(draft.request, requestedCount)

  const proposal: AgentProposal = {
    id: `proposal-${randomUUID()}`,
    sessionId,
    turnId: draft.turnId,
    status: 'pending',
    request: {
      ...draft.request,
      nodeId: draft.request.nodeId.trim(),
      prompt: draft.request.prompt.trim(),
      params: model.params
    },
    outputTarget: nodeOperationOutputTarget(draft.request.op),
    nodeTitle: draft.nodeTitle,
    modelName: model.modelName,
    capability: model.capability,
    count: model.count,
    createdAt: new Date().toISOString(),
    expiresAt: proposalExpiresAt()
  }

  await writeProposal(root, proposal)
  emitChange(proposal)
  return proposal
}

async function expireIfNeeded(
  root: string,
  proposal: AgentProposal
): Promise<AgentProposal> {
  if (
    (proposal.status === 'pending' || proposal.status === 'submitting') &&
    isProposalExpired(proposal)
  ) {
    return patchProposal(root, proposal, {
      status: 'expired',
      error: '提案已超过有效期，请让 CineBot 重新生成'
    })
  }
  return proposal
}

export async function activeProposal(
  root: string,
  sessionId: string
): Promise<AgentProposal | null> {
  const proposals = await listProposals(root)
  let latest: AgentProposal | null = null

  for (const proposal of proposals) {
    if (proposal.sessionId !== sessionId) continue
    if (proposal.status === 'submitting') {
      await patchProposal(root, proposal, {
        status: 'failed',
        error: '上次提交被中断，请确认任务状态后再操作'
      })
      continue
    }
    const checked = await expireIfNeeded(root, proposal)
    if (checked.status === 'pending') {
      if (!latest || checked.createdAt > latest.createdAt) latest = checked
    }
  }

  return latest
}

export async function submitProposal(
  root: string,
  proposalId: string,
  targetNodeId?: string
): Promise<AgentProposal> {
  const proposal = await readProposal(root, proposalId)
  if (!proposal) throw new AppError('agent.proposalNotFound')

  const checked = await expireIfNeeded(root, proposal)
  if (checked.status === 'expired') {
    throw new AppError('agent.proposalExpired')
  }
  if (checked.status === 'submitting') {
    throw new AppError('agent.proposalSubmitting')
  }
  if (checked.status === 'submitted' || checked.status === 'completed') {
    if (checked.runId) {
      runIndex.set(checked.runId, { root, proposalId })
    }
    return checked
  }
  if (checked.status === 'failed' && checked.runId) {
    throw new AppError('agent.proposalAlreadySubmitted')
  }
  if (checked.status === 'cancelled') {
    throw new AppError('agent.proposalCancelled')
  }

  const outputTarget =
    checked.outputTarget ?? nodeOperationOutputTarget(checked.request.op)
  const requestedTarget =
    typeof targetNodeId === 'string' ? targetNodeId.trim() : ''
  if (requestedTarget && !/^[a-zA-Z0-9_-]{1,120}$/.test(requestedTarget)) {
    throw new AppError('agent.targetNodeIdInvalid')
  }
  if (outputTarget === 'new-node' && !requestedTarget) {
    throw new AppError('agent.targetNodeRequired')
  }
  const request =
    outputTarget === 'new-node' && requestedTarget
      ? { ...checked.request, nodeId: requestedTarget }
      : checked.request

  const submitting = await patchProposal(root, checked, {
    status: 'submitting',
    error: undefined,
    outputTarget,
    request
  })

  try {
    const { runId } = await startGeneration(root, submitting.request)
    runIndex.set(runId, { root, proposalId })
    const submitted = await patchProposal(root, submitting, {
      status: 'submitted',
      runId,
      submittedAt: new Date().toISOString()
    })
    return submitted
  } catch (error) {
    const message =
      error instanceof Error ? error.message : '提交生成失败'
    await patchProposal(root, submitting, {
      status: 'failed',
      error: message
    })
    throw error
  }
}

export async function cancelProposal(
  root: string,
  proposalId: string
): Promise<AgentProposal> {
  const proposal = await readProposal(root, proposalId)
  if (!proposal) throw new AppError('agent.proposalNotFound')
  if (proposal.status !== 'pending') {
    throw new AppError('agent.proposalNotCancellable')
  }
  return patchProposal(root, proposal, {
    status: 'cancelled',
    error: undefined
  })
}

export async function deleteSessionProposals(
  root: string,
  sessionId: string
): Promise<void> {
  const proposals = await listProposals(root)
  for (const proposal of proposals) {
    if (proposal.sessionId !== sessionId) continue
    await fs.rm(proposalFile(root, proposal.id), { force: true })
  }
}

export async function updateProposalFromRun(
  runId: string,
  status: Extract<
    AgentProposalStatus,
    'submitted' | 'completed' | 'failed' | 'cancelled'
  >,
  error?: string
): Promise<void> {
  const entry = runIndex.get(runId)
  if (!entry) return

  try {
    const proposal = await readProposal(entry.root, entry.proposalId)
    if (!proposal || proposal.runId !== runId) return
    if (proposal.status === status) return
    if (proposal.status === 'submitted' && status === 'submitted') return

    await patchProposal(entry.root, proposal, {
      status,
      ...(status === 'failed'
        ? { error: error ?? proposal.error ?? '生成失败' }
        : {})
    })
  } catch {
    // 提案状态更新失败不影响生成任务
  }
}
