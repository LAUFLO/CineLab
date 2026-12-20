import type { ModelDef } from '../provider-schema'
import type { HttpTemplate } from '../http-template'
import {
  createTemplateResolver,
  replaceTemplateVariables
} from '../template-vars'
import { resolveGenerationPlan } from './resolver'
import type {
  GenerationEffective,
  GenerationWarning
} from './types'

export interface RequestPreviewInput {
  model: ModelDef
  params: Record<string, unknown>
  prompt: string
  template?: HttpTemplate
  extraBody?: Record<string, unknown>
  omitBody?: string[]
  baseUrl?: string
}

export interface RequestPreview {
  method: string
  url: string
  headers: Record<string, string>
  body: unknown
  prompt: string
  params: Record<string, unknown>
  effective: GenerationEffective
  warnings: GenerationWarning[]
  notes: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function joinUrl(baseUrl: string | undefined, path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  const base = (baseUrl ?? '').trim().replace(/\/+$/, '')
  if (!base) return path
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`
}

function originOf(baseUrl: string | undefined): string {
  if (!baseUrl) return ''
  try {
    return new URL(baseUrl).origin
  } catch {
    return baseUrl
  }
}

function templateMode(template: HttpTemplate, model: ModelDef): string {
  if (template.mode) return template.mode
  if (typeof template.submit.path === 'string') return 'text'
  const keys = Object.keys(template.submit.path)
  if (keys.includes('text')) return 'text'
  return keys[0] ?? 'text'
}

function templatePath(
  template: HttpTemplate,
  mode: string,
  resolve: ReturnType<typeof createTemplateResolver>
): string {
  const path =
    typeof template.submit.path === 'string'
      ? template.submit.path
      : template.submit.path[mode as keyof typeof template.submit.path] ??
        Object.values(template.submit.path)[0] ??
        ''
  return String(
    replaceTemplateVariables(path, (token) => {
      if (token.startsWith('refs.')) return '<参考素材>'
      return resolve(token)
    })
  )
}

function defaultEndpoint(model: ModelDef): { method: string; path: string } {
  if (model.capability.startsWith('image.')) {
    return { method: 'POST', path: '/images/generations' }
  }
  if (model.capability === 'audio.tts') {
    return { method: 'POST', path: '/audio/speech' }
  }
  if (model.capability === 'audio.music') {
    return { method: 'POST', path: '/audio/generations' }
  }
  if (model.capability === 'video.t2v') {
    return { method: 'POST', path: '/videos' }
  }
  return { method: 'POST', path: '/chat/completions' }
}

function resolveExtraBody(
  extraBody: Record<string, unknown> | undefined,
  resolve: ReturnType<typeof createTemplateResolver>
): Record<string, unknown> | undefined {
  if (!extraBody) return undefined
  const resolved = replaceTemplateVariables(extraBody, (token) => {
    if (token.startsWith('refs.')) return '<参考素材>'
    return resolve(token)
  })
  return isRecord(resolved) ? resolved : undefined
}

function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const next: Record<string, string> = {}
  for (const [key, value] of Object.entries(headers)) {
    if (/authorization|api[-_]?key|secret|token/i.test(key)) {
      next[key] = /^bearer\s/i.test(value) ? 'Bearer ***' : '***'
    } else {
      next[key] = value
    }
  }
  return next
}

/**
 * 构建配置页的请求预览。
 *
 * 不发送请求、不读取 Key；http-template 按模板解析，其他适配器按统一参数
 * 展示 method/path/body，并标记实际请求可能由代码适配器改写。
 */
export function buildRequestPreview(input: RequestPreviewInput): RequestPreview {
  const plan = resolveGenerationPlan({
    model: input.model,
    params: { ...input.params },
    prompt: input.prompt
  })
  const prompt = plan.promptSuffix
    ? `${input.prompt}\n${plan.promptSuffix}`
    : input.prompt
  const resolver = createTemplateResolver({
    model: input.model.remoteModel,
    prompt,
    params: plan.params,
    uuid: '<uuid>',
    provider: {
      baseUrl: input.baseUrl ?? '',
      origin: originOf(input.baseUrl)
    }
  })
  const template = input.template ?? input.model.template
  const notes: string[] = []
  const extraBody = resolveExtraBody(input.extraBody, resolver)

  let method = 'POST'
  let path = ''
  let body: unknown
  let headers: Record<string, string> = {}

  if (template) {
    const mode = templateMode(template, input.model)
    method = template.submit.method ?? 'POST'
    path = templatePath(template, mode, resolver)
    const rawBody =
      template.submit.bodyByMode?.[
        mode as keyof typeof template.submit.bodyByMode
      ] ??
      template.submit.body ??
      {}
    body = replaceTemplateVariables(rawBody, (token) => {
      if (token.startsWith('refs.')) return '<参考素材>'
      return resolver(token)
    })
    const rawHeaders = replaceTemplateVariables(
      template.submit.headers ?? {},
      (token) => {
        if (token.startsWith('refs.')) return '<参考素材>'
        return resolver(token)
      }
    )
    if (isRecord(rawHeaders)) {
      headers = redactHeaders(
        Object.fromEntries(
          Object.entries(rawHeaders).map(([key, value]) => [key, String(value)])
        )
      )
    }
    notes.push('按 http-template 提交模板解析；API Key 已脱敏。')
  } else {
    const endpoint = defaultEndpoint(input.model)
    method = endpoint.method
    path = endpoint.path
    body = {
      model: input.model.remoteModel,
      prompt,
      ...plan.params
    }
    notes.push(
      `按 ${input.model.adapter ?? 'openai-compat'} 适配器的通用字段预览；实际请求可能由代码适配器改写。`
    )
  }

  if (isRecord(body) && extraBody) {
    body = { ...body, ...extraBody }
    notes.push('已合并 extraBody。')
  }
  if (isRecord(body) && input.omitBody?.length) {
    const next = { ...body }
    for (const key of input.omitBody) delete next[key]
    body = next
    notes.push('已按 omitBody 删除字段。')
  }
  if (template && input.model.adapter !== 'http-template') {
    notes.push('模型挂载了模板，但适配器不是 http-template。')
  }

  return {
    method,
    url: joinUrl(input.baseUrl, path),
    headers,
    body,
    prompt,
    params: plan.params,
    effective: plan.effective,
    warnings: plan.warnings,
    notes
  }
}
