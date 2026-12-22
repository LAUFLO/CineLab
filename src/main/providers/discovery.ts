import { AppError } from '@shared/errors'
import type {
  ConnectionTestInput,
  ConnectionTestResult,
  FetchModelsResult,
  ProviderType
} from '@shared/provider-schema'
import type {
  ProviderDiscovery,
  ProviderProbe,
  DiscoveredModel,
  DiscoveryFields
} from '@shared/discovery'
import { getPathValue } from '@shared/value-path'
import { httpFetch } from './http'
import { mergeHeaders, resolveCustomHeaders } from './headers'
import {
  appendQueryParams,
  defaultBearerHeaders,
  klingAuthorization,
  resolveProviderAuth
} from './auth'
import { runWithRequestPolicy } from './request-policy'

export interface DiscoveryProviderInput {
  type?: ProviderType
  baseUrl: string
  headers?: Record<string, string>
  apiKey?: string
  secretKey?: string
  auth?: ConnectionTestInput['auth']
  discovery?: ProviderDiscovery
  probe?: ProviderProbe
  secrets?: Record<string, string>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

function originOf(baseUrl: string): string {
  try {
    return new URL(baseUrl).origin
  } catch {
    return normalizeBaseUrl(baseUrl)
  }
}

function resolvePath(baseUrl: string, path: string | undefined, fallback: string): string {
  const cleaned = normalizeBaseUrl(baseUrl)
  if (!path) return `${cleaned}/${fallback.replace(/^\/+/, '')}`
  if (path.startsWith('/')) return `${originOf(cleaned)}${path}`
  return `${cleaned}/${path.replace(/^\/+/, '')}`
}

function readStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const items = value.filter(
    (item): item is string => typeof item === 'string' && item.trim().length > 0
  )
  return items.length > 0 ? items : undefined
}

function readNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return undefined
}

function toDiscovered(
  raw: unknown,
  defaultFields: DiscoveryFields,
  fields: DiscoveryFields | undefined,
  idPath: string
): DiscoveredModel | undefined {
  if (typeof raw === 'string') {
    return raw.trim() ? { id: raw.trim() } : undefined
  }
  if (!isRecord(raw)) return undefined
  const f = { ...defaultFields, ...(fields ?? {}) }
  const idValue = getPathValue(raw, idPath)
  const id =
    typeof idValue === 'string' && idValue.trim()
      ? idValue.trim()
      : typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : typeof raw.model_name === 'string' && raw.model_name.trim()
          ? raw.model_name.trim()
          : typeof raw.key === 'string' && raw.key.trim()
            ? raw.key.trim()
            : undefined
  if (!id) return undefined

  const nameValue = f.name ? getPathValue(raw, f.name) : undefined
  const contextValue = f.context ? getPathValue(raw, f.context) : undefined
  const inputValue = f.inputModalities ? getPathValue(raw, f.inputModalities) : undefined
  const outputValue = f.outputModalities ? getPathValue(raw, f.outputModalities) : undefined
  const maxOutputValue = f.maxOutput ? getPathValue(raw, f.maxOutput) : undefined
  const pricingValue = f.pricing ? getPathValue(raw, f.pricing) : undefined

  const model: DiscoveredModel = { id }
  if (typeof nameValue === 'string' && nameValue.trim()) model.name = nameValue.trim()
  const context = readNumber(contextValue)
  if (context !== undefined) model.context = context
  const inputModalities = readStringArray(inputValue)
  if (inputModalities) model.inputModalities = inputModalities
  const outputModalities = readStringArray(outputValue)
  if (outputModalities) model.outputModalities = outputModalities
  const maxOutput = readNumber(maxOutputValue)
  if (maxOutput !== undefined) model.maxOutput = maxOutput
  if (pricingValue !== undefined) model.pricing = pricingValue
  return model
}

function extractList(payload: unknown, resultPath: string | undefined): unknown[] {
  const root = resultPath ? getPathValue(payload, resultPath) : payload
  if (Array.isArray(root)) return root
  if (isRecord(root)) {
    if (Array.isArray(root.data)) return root.data
    if (Array.isArray(root.models)) return root.models
  }
  if (!resultPath && isRecord(payload)) {
    if (Array.isArray(payload.data)) return payload.data
    if (Array.isArray(payload.models)) return payload.models
  }
  return []
}

function parseDiscoveredModels(
  payload: unknown,
  discovery: ProviderDiscovery
): DiscoveredModel[] {
  const format = discovery.format
  const resultPath =
    discovery.resultPath ??
    (format === 'openai' || format === 'openrouter' || format === 'litellm' ? 'data' : undefined)
  const list = extractList(payload, resultPath)
  const idPath = discovery.idPath ?? (format === 'litellm' ? 'model_name' : 'id')
  const fields = discovery.fields ?? {}
  const defaults: DiscoveryFields =
    format === 'openrouter'
      ? {
          name: 'name',
          context: 'context_length',
          inputModalities: 'architecture.input_modalities',
          outputModalities: 'architecture.output_modalities',
          maxOutput: 'top_provider.max_completion_tokens',
          pricing: 'pricing'
        }
      : format === 'litellm'
        ? {
            name: 'model_name',
            context: 'model_info.max_input_tokens',
            maxOutput: 'model_info.max_output_tokens'
          }
        : format === 'openai'
          ? { name: 'name' }
          : {}

  const models: DiscoveredModel[] = []
  for (const item of list) {
    const parsed = toDiscovered(item, defaults, fields, idPath)
    if (!parsed) continue
    if (format === 'litellm' && isRecord(item)) {
      const info = isRecord(item.model_info) ? item.model_info : undefined
      if (info) {
        if (parsed.context === undefined) {
          const ctx = readNumber(getPathValue(info, 'max_input_tokens'))
          if (ctx !== undefined) parsed.context = ctx
        }
        if (parsed.maxOutput === undefined) {
          const out = readNumber(getPathValue(info, 'max_output_tokens'))
          if (out !== undefined) parsed.maxOutput = out
        }
        const modalities: string[] = ['text']
        if (info.supports_vision === true) modalities.push('image')
        if (parsed.inputModalities === undefined) parsed.inputModalities = modalities
      }
    }
    models.push(parsed)
  }
  return models
}

function formatErrorMessage(status: number, text: string): string {
  if (status === 401 || status === 403) {
    return `API Key 无效或没有权限（HTTP ${status}）`
  }
  if (status === 404) {
    return '接口不存在（HTTP 404），请检查 Base URL 或发现路径是否正确'
  }
  if (status >= 500) return `上游服务错误（HTTP ${status}），请稍后重试`
  const detail = text.trim().slice(0, 200)
  return detail ? `HTTP ${status}: ${detail}` : `HTTP ${status}`
}

export async function discoverModels(
  input: DiscoveryProviderInput,
  options: { signal?: AbortSignal } = {}
): Promise<FetchModelsResult> {
  const baseUrl = normalizeBaseUrl(input.baseUrl)
  if (!baseUrl) return { ok: false, message: 'Base URL 不能为空', models: [] }
  if (!input.apiKey && !input.auth) {
    return { ok: false, message: 'API Key 不能为空', models: [] }
  }
  const discovery: ProviderDiscovery = input.discovery ?? {
    format: 'openai'
  }
  const method = discovery.method ?? 'GET'
  const url = resolvePath(baseUrl, discovery.path, '/models')
  const extraHeaders = resolveCustomHeaders(discovery.headers)
  const bodyText =
    discovery.body !== undefined
      ? typeof discovery.body === 'string'
        ? discovery.body
        : JSON.stringify(discovery.body)
      : undefined

  let authHeaders: Record<string, string>
  let authQuery: Record<string, string> = {}
  if (input.auth) {
    try {
      const resolved = await resolveProviderAuth(
        {
          baseUrl,
          apiKey: input.apiKey ?? '',
          secretKey: input.secretKey,
          headers: input.headers,
          auth: input.auth,
          secrets: input.secrets
        },
        { method, url, bodyText, signal: options.signal }
      )
      authHeaders = resolved.headers
      authQuery = resolved.query
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        models: []
      }
    }
  } else {
    authHeaders = defaultBearerHeaders({
      baseUrl,
      apiKey: input.apiKey ?? '',
      headers: input.headers
    })
  }

  const query: Record<string, string> = {
    ...(discovery.query ? resolveCustomHeaders(discovery.query) : {}),
    ...authQuery
  }
  const finalUrl = appendQueryParams(url, query)
  const headers = mergeHeaders(
    {
      ...(discovery.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...authHeaders,
      ...extraHeaders
    },
    input.headers
  )

  const controller = new AbortController()
  const onAbort = (): void => controller.abort()
  if (options.signal) {
    if (options.signal.aborted) controller.abort()
    else options.signal.addEventListener('abort', onAbort, { once: true })
  }

  try {
    const response = await runWithRequestPolicy(
      { timeoutMs: discovery.timeoutMs ?? 20_000 },
      () =>
        httpFetch(finalUrl, {
          method,
          headers,
          ...(bodyText !== undefined ? { body: bodyText } : {}),
          signal: controller.signal
        })
    )
    if (!response.ok) {
      const text = await response.text().catch(() => '')
      return {
        ok: false,
        message: formatErrorMessage(response.status, text),
        models: []
      }
    }
    const payload = (await response.json().catch(() => null)) as unknown
    const details = parseDiscoveredModels(payload, discovery)
    return {
      ok: true,
      message:
        details.length > 0
          ? `找到 ${details.length} 个模型`
          : '连接成功，但接口没有返回模型',
      models: details.map((item) => item.id),
      ...(details.length > 0 ? { details } : {})
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
      models: []
    }
  } finally {
    options.signal?.removeEventListener('abort', onAbort)
  }
}

function stringifyProbeBody(body: unknown): string | undefined {
  if (body === undefined) return undefined
  return typeof body === 'string' ? body : JSON.stringify(body)
}

export async function testProviderConnection(
  input: DiscoveryProviderInput,
  adapter?: string
): Promise<ConnectionTestResult> {
  const baseUrl = normalizeBaseUrl(input.baseUrl)
  if (!baseUrl) return { ok: false, message: 'Base URL 不能为空' }
  if (!input.apiKey && !input.auth) return { ok: false, message: 'API Key 不能为空' }

  if (input.type === 'kling' || adapter === 'kling-video') {
    try {
      const response = await runWithRequestPolicy({ timeoutMs: 15_000 }, () =>
        httpFetch(`${baseUrl}/v1/videos/text2video/0`, {
          headers: mergeHeaders(
            { Authorization: klingAuthorization(input.apiKey ?? '', input.secretKey) },
            input.headers
          )
        })
      )
      if (response.status === 401 || response.status === 403) {
        const text = await response.text().catch(() => '')
        return { ok: false, message: formatErrorMessage(response.status, text) }
      }
      return { ok: true, message: '连接成功，鉴权通过' }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  }

  if (input.probe) {
    return runProbe(input, input.probe)
  }

  const hasDiscovery = Boolean(input.discovery)
  const isCompat = !input.type || input.type === 'openai-compat'
  if (hasDiscovery || isCompat) {
    const result = await discoverModels(input)
    if (result.ok) {
      const count = result.models.length
      return { ok: true, message: count > 0 ? `连接成功，发现 ${count} 个模型` : '连接成功' }
    }
    return { ok: false, message: result.message }
  }

  return {
    ok: true,
    skipped: true,
    message: '该供应商未配置连接探针，已跳过连接测试'
  }
}

async function runProbe(
  input: DiscoveryProviderInput,
  probe: ProviderProbe
): Promise<ConnectionTestResult> {
  const baseUrl = normalizeBaseUrl(input.baseUrl)
  const url = resolvePath(baseUrl, probe.path, probe.path)
  const bodyText = stringifyProbeBody(probe.body)
  let authHeaders: Record<string, string> = {}
  let authQuery: Record<string, string> = {}
  if (input.auth) {
    try {
      const resolved = await resolveProviderAuth(
        {
          baseUrl,
          apiKey: input.apiKey ?? '',
          secretKey: input.secretKey,
          headers: input.headers,
          auth: input.auth,
          secrets: input.secrets
        },
        { method: probe.method, url, bodyText }
      )
      authHeaders = resolved.headers
      authQuery = resolved.query
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  } else {
    authHeaders = defaultBearerHeaders({
      baseUrl,
      apiKey: input.apiKey ?? '',
      headers: input.headers
    })
  }
  const query = {
    ...(probe.query ? resolveCustomHeaders(probe.query) : {}),
    ...authQuery
  }
  const finalUrl = appendQueryParams(url, query)
  const headers = mergeHeaders(
    {
      ...(bodyText !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...authHeaders,
      ...resolveCustomHeaders(probe.headers)
    },
    input.headers
  )
  try {
    const response = await runWithRequestPolicy({ timeoutMs: 15_000 }, () =>
      httpFetch(finalUrl, {
        method: probe.method,
        headers,
        ...(bodyText !== undefined ? { body: bodyText } : {})
      })
    )
    const accepted = probe.acceptStatus
      ? probe.acceptStatus.includes(response.status)
      : response.status >= 200 && response.status < 300
    if (!accepted) {
      const text = await response.text().catch(() => '')
      return { ok: false, message: formatErrorMessage(response.status, text) }
    }
    if (probe.successPath) {
      const payload = (await response.json().catch(() => null)) as unknown
      const value = getPathValue(payload, probe.successPath)
      if (!value) {
        return { ok: false, message: `探针未通过：${probe.successPath} 为空或为假` }
      }
    }
    return { ok: true, message: '连接成功，鉴权通过' }
  } catch (error) {
    if (error instanceof AppError) return { ok: false, message: error.message }
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
