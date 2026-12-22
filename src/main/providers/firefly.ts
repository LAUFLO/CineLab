import { AppError } from '@shared/errors'
import type { ModelDef } from '@shared/provider-schema'
import { httpFetch } from './http'
import { applyModelRequestBody } from './model-body'
import { mergeHeaders } from './headers'
import type {
  AdapterContext,
  ProviderOutput,
  ProviderRuntime
} from './openai-compat'
import { resolveProviderAuth } from './auth'
import type { ProviderAuth } from '@shared/auth-strategy'

const TOKEN_URL = 'https://ims-na1.adobelogin.com/ims/token/v3'
const SCOPE =
  'openid,AdobeID,session,additional_info,read_organizations,firefly_api,ff_apis'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const FIREFLY_TOKEN_AUTH: ProviderAuth = {
  type: 'token-exchange',
  tokenUrl: TOKEN_URL,
  body: {
    grant_type: 'client_credentials',
    client_id: '{{provider.apiKey}}',
    client_secret: '{{provider.secretKey}}',
    scope: SCOPE
  }
}

async function accessToken(
  provider: ProviderRuntime,
  ctx: AdapterContext
): Promise<string> {
  if (!provider.auth && !provider.secretKey) {
    throw new AppError(
      'provider.fireflySecretMissing',
      undefined,
      'Firefly 需要 Client Secret'
    )
  }
  const resolved = await resolveProviderAuth(
    { ...provider, auth: provider.auth ?? FIREFLY_TOKEN_AUTH },
    { signal: ctx.signal, url: TOKEN_URL }
  )
  const authorization = Object.entries(resolved.headers).find(
    ([key]) => key.toLowerCase() === 'authorization'
  )?.[1]
  if (!authorization) {
    throw new AppError(
      'provider.fireflyAuthFailed',
      undefined,
      'Firefly 没有返回 access_token'
    )
  }
  return authorization.replace(/^Bearer\s+/i, '')
}

/** Firefly Image 5：先换 IMS token，再同步生成，最后下载 outputs[].image.url。 */
export async function generateImageFirefly(
  model: ModelDef,
  provider: ProviderRuntime,
  prompt: string,
  params: Record<string, unknown>,
  ctx: AdapterContext
): Promise<ProviderOutput[]> {
  const token = await accessToken(provider, ctx)
  ctx.onProgress(15, '提交 Firefly 图像任务')

  const width = Number(params.width ?? 1024)
  const height = Number(params.height ?? 1024)
  const body: Record<string, unknown> = {
    prompt,
    size: { width, height },
    numVariations: Math.max(1, Math.min(4, Number(params.n ?? 1)))
  }
  applyModelRequestBody(body, model, { prompt, params })
  const response = await httpFetch(
    `${provider.baseUrl.replace(/\/+$/, '')}/v3/images/generate`,
    {
      method: 'POST',
      headers: mergeHeaders(
        {
          'x-api-key': provider.apiKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        provider.headers
      ),
      body: JSON.stringify(body),
      signal: ctx.signal
    }
  )

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new AppError(
      'provider.httpError',
      { status: response.status, message: detail.slice(0, 1000) },
      `HTTP ${response.status}: ${detail.slice(0, 1000)}`
    )
  }

  const json = (await response.json()) as unknown
  const outputs =
    isRecord(json) && Array.isArray(json.outputs) ? json.outputs : []
  const urls = outputs
    .map((item) =>
      isRecord(item) && isRecord(item.image) ? item.image.url : undefined
    )
    .filter((url): url is string => typeof url === 'string' && Boolean(url))
  if (urls.length === 0) {
    throw new AppError('provider.imageMissing', undefined, '接口没有返回图片')
  }

  const result: ProviderOutput[] = []
  for (const url of urls) {
    const download = await httpFetch(url, { signal: ctx.signal })
    if (!download.ok) continue
    result.push({
      data: Buffer.from(await download.arrayBuffer()),
      mime: download.headers.get('content-type')?.split(';')[0] ?? 'image/jpeg'
    })
  }
  if (result.length === 0) {
    throw new AppError('provider.downloadFailed', undefined, '下载图像失败')
  }
  ctx.onProgress(92, '下载图像')
  return result
}
