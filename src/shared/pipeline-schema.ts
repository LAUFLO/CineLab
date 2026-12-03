import type { ResolvedPipelineSkill } from './pipeline-skills'
import type { SkillPipelineRole } from './skills'
import type { StoryDoc } from './story-types'
import type { ShotPlan } from './shotplan-types'

export type PipelineStage =
  | 'story'
  | 'shotplan'
  | 'asset'
  | 'previs'
  | 'generation'
  | 'timeline'

export type PipelineChangeAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'generate'
  | 'render'
  | 'assemble'

export type PipelineRisk = 'write' | 'generate' | 'destructive'

export interface PipelineChange {
  /** 幂等键；执行器据此去重 */
  id: string
  stage: PipelineStage
  action: PipelineChangeAction
  kind: string
  targetId?: string
  /** 人类可读，例如「镜 3 · 中景 · 4.2s」 */
  label: string
  detail?: string
  payload: Record<string, unknown>
  risk: PipelineRisk
  dependsOn?: string[]
}

export interface PipelineWarning {
  code: string
  message: string
  changeId?: string
  blocking: boolean
}

export interface PipelineInputs {
  storyNodeId?: string
  shotplanNodeId?: string
  sceneIds?: string[]
  targetModelKey?: string
  aspect?: string
  durationMs?: number
  storyVersion?: number
  shotplanVersion?: number
  skills?: Partial<Record<SkillPipelineRole, ResolvedPipelineSkill>>
}

export interface PipelinePlan {
  version: 1
  id: string
  stage: PipelineStage
  title: string
  summary: string
  inputs: PipelineInputs
  changes: PipelineChange[]
  warnings: PipelineWarning[]
  estimate?: {
    videoGenerations?: number
    imageGenerations?: number
    previsFrames?: number
    nodeCount?: number
  }
  confirm: 'none' | 'light' | 'required'
  status: 'draft' | 'confirmed' | 'running' | 'done' | 'failed' | 'cancelled'
  createdAt: string
  expiresAt?: string
}

export interface PipelineDocSnapshot {
  story?: { nodeId: string; version: number; sceneCount: number }
  shotplan?: {
    nodeId: string
    version: number
    sceneCount: number
    shotCount: number
    durationMs: number
    parseError?: { code: string; line: number }
  }
  stageNodeIds: string[]
  videoNodeIds: string[]
  staleSceneIds: string[]
  skills?: Partial<Record<SkillPipelineRole, ResolvedPipelineSkill>>
}

export interface PipelineStateSnapshot {
  docs: PipelineDocSnapshot
  skills?: Partial<Record<SkillPipelineRole, ResolvedPipelineSkill>>
  next: PipelineStage
  warnings: PipelineWarning[]
}

export function isPipelinePlan(value: unknown): value is PipelinePlan {
  if (!value || typeof value !== 'object') return false
  const plan = value as Partial<PipelinePlan>
  return (
    plan.version === 1 &&
    typeof plan.id === 'string' &&
    Array.isArray(plan.changes) &&
    Array.isArray(plan.warnings)
  )
}

export function pipelineStageOfDoc(
  doc: StoryDoc | ShotPlan | undefined
): PipelineStage | null {
  if (!doc) return null
  if ('characters' in doc && 'scenes' in doc) return 'story'
  if ('rows' in doc && 'scenes' in doc) return 'shotplan'
  return null
}
