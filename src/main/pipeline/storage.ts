import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import type { PipelinePlan } from '@shared/pipeline-schema'
import { AppError } from '@shared/errors'

const PLAN_ID_PATTERN = /^plan-[a-zA-Z0-9-]{6,80}$/

export function pipelinePlanDirectory(root: string): string {
  return join(root, '.cinelab', 'pipeline', 'plans')
}

export async function savePipelinePlan(
  root: string,
  plan: PipelinePlan
): Promise<void> {
  if (!PLAN_ID_PATTERN.test(plan.id)) {
    throw new AppError('pipeline.planIdInvalid', undefined, '计划 ID 不合法')
  }
  const directory = pipelinePlanDirectory(root)
  await fs.mkdir(directory, { recursive: true })
  const file = join(directory, `${plan.id}.json`)
  const temporary = `${file}.tmp`
  await fs.writeFile(temporary, `${JSON.stringify(plan, null, 2)}\n`, 'utf8')
  await fs.rename(temporary, file)
}

export async function loadPipelinePlan(
  root: string,
  planId: string
): Promise<PipelinePlan | null> {
  if (!PLAN_ID_PATTERN.test(planId)) {
    throw new AppError('pipeline.planIdInvalid', undefined, '计划 ID 不合法')
  }
  try {
    const raw = await fs.readFile(
      join(pipelinePlanDirectory(root), `${planId}.json`),
      'utf8'
    )
    return JSON.parse(raw) as PipelinePlan
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    return null
  }
}
