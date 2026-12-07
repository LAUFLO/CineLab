import { modelModeIds, type ModelDef } from '@shared/provider-schema'
import type { ModelModeId } from '@shared/model-modes'
import {
  resolveGenerationPlan,
  type GenerationPlan,
  type GenerationWarning
} from '@shared/output'

export interface RequestModeInput {
  model: ModelDef
  imageCount: number
  hasFirstFrame: boolean
  hasLastFrame: boolean
  hasSourceVideo: boolean
  videoOperation?: string
}

/**
 * 从请求素材推断当前模式。主进程不依赖 UI 的 mode 字段，
 * 但输出解析需要知道「首帧」这类会锁定画幅的模式。
 */
export function resolveRequestMode(
  input: RequestModeInput
): ModelModeId | undefined {
  const modes = modelModeIds(input.model)
  const has = (mode: ModelModeId): boolean => modes.includes(mode)

  if (input.model.capability === 'video.t2v') {
    if (input.videoOperation === 'extend' && has('video-extend')) {
      return 'video-extend'
    }
    if (input.videoOperation && has('video-edit')) return 'video-edit'
    if (input.hasSourceVideo && has('reference')) return 'reference'
    if (input.hasLastFrame && has('first-last')) return 'first-last'
    if (input.hasFirstFrame) {
      if (has('first-frame')) return 'first-frame'
      if (has('first-last')) return 'first-last'
    }
    if (input.imageCount > 0 && has('reference')) return 'reference'
    return has('t2v') ? 't2v' : undefined
  }

  if (
    input.model.capability === 'image.t2i' ||
    input.model.capability === 'image.i2i'
  ) {
    if (input.imageCount === 0) return has('t2i') ? 't2i' : undefined
    if (has('i2i')) return 'i2i'
    if (has('reference')) return 'reference'
    return has('t2i') ? 't2i' : undefined
  }

  return undefined
}

export interface GenerationPlanInput {
  model: ModelDef
  /** 原始生成参数；不会被原地修改 */
  params: Record<string, unknown>
  /** 已拼接主体/风格提示词后的最终提示词 */
  prompt: string
  refs: Omit<RequestModeInput, 'model'>
}

export interface BuiltGenerationPlan {
  mode?: ModelModeId
  plan: GenerationPlan
  /** 解析后的提示词；会自动追加 promptSuffix */
  prompt: string
  /** 解析后的参数；不会包含被禁用/移除的几何字段 */
  params: Record<string, unknown>
  warnings: GenerationWarning[]
}

/**
 * 生成前唯一计划构建入口：先推断模式，再调用 shared resolver。
 * 不发起请求、不写文件，便于单测和后续请求预览复用。
 */
export function buildGenerationPlan(
  input: GenerationPlanInput
): BuiltGenerationPlan {
  const mode = resolveRequestMode({ model: input.model, ...input.refs })
  const plan = resolveGenerationPlan({
    model: input.model,
    mode,
    params: { ...input.params },
    prompt: input.prompt
  })

  // 输出契约只清理内置几何控制字段；用户显式配置的 body 参数要保留。
  const userBodyParams = Object.fromEntries(
    input.model.params
      .filter(
        (param) =>
          param.origin === 'user' &&
          (param.transport === undefined || param.transport === 'body')
      )
      .map((param) => [param.key, input.params[param.key]])
      .filter(([, value]) => value !== undefined && value !== null)
  )
  const params = { ...plan.params, ...userBodyParams }
  const resolvedPlan = { ...plan, params }

  return {
    ...(mode ? { mode } : {}),
    plan: resolvedPlan,
    prompt: plan.promptSuffix
      ? `${input.prompt}\n${plan.promptSuffix}`
      : input.prompt,
    params,
    warnings: plan.warnings
  }
}
