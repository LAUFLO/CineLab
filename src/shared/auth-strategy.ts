export interface BearerAuth {
  type: 'bearer'
}

export interface HeaderAuth {
  type: 'header'
  header: string
  prefix?: string
}

export interface QueryAuth {
  type: 'query'
  param: string
  prefix?: string
}

export interface HmacAuth {
  type: 'hmac-sha256'
  header?: string
  timestampHeader?: string
  payload: string
  encoding?: 'hex' | 'base64'
  secretField?: 'apiKey' | 'secretKey'
}

export interface JwtHs256Auth {
  type: 'jwt-hs256'
  header?: string
  ttlSeconds?: number
  payload?: Record<string, unknown>
  secretField?: 'apiKey' | 'secretKey'
}

export interface TokenExchangeAuth {
  type: 'token-exchange'
  tokenUrl: string
  body: Record<string, unknown>
  contentType?: 'form' | 'json'
  resultPath?: string
  expiresPath?: string
  header?: string
  prefix?: string
}

export interface OAuth2ClientCredentialsAuth {
  type: 'oauth2-client-credentials'
  tokenUrl: string
  scope?: string
  clientAuth?: 'body' | 'basic'
  resultPath?: string
  expiresPath?: string
  header?: string
  prefix?: string
}

export interface OAuth2RefreshTokenAuth {
  type: 'oauth2-refresh-token'
  tokenUrl: string
  scope?: string
  resultPath?: string
  expiresPath?: string
  header?: string
  prefix?: string
}

export interface GoogleServiceAccountAuth {
  type: 'google-service-account'
  scope: string
  tokenUrl?: string
}

export type ProviderAuth =
  | BearerAuth
  | HeaderAuth
  | QueryAuth
  | HmacAuth
  | JwtHs256Auth
  | TokenExchangeAuth
  | OAuth2ClientCredentialsAuth
  | OAuth2RefreshTokenAuth
  | GoogleServiceAccountAuth

export const AUTH_TYPES: ProviderAuth['type'][] = [
  'bearer',
  'header',
  'query',
  'hmac-sha256',
  'jwt-hs256',
  'token-exchange',
  'oauth2-client-credentials',
  'oauth2-refresh-token',
  'google-service-account'
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

/** 校验并解析 provider.auth；非法时写入 errors 并返回 undefined。 */
export function parseProviderAuth(
  value: unknown,
  path: string,
  errors: string[]
): ProviderAuth | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) {
    errors.push(`${path} 必须是对象`)
    return undefined
  }
  const type = readString(value.type)
  if (!type || !AUTH_TYPES.includes(type as ProviderAuth['type'])) {
    errors.push(`${path}.type 必须是 ${AUTH_TYPES.join(' / ')}`)
    return undefined
  }

  switch (type as ProviderAuth['type']) {
    case 'bearer':
      return { type: 'bearer' }
    case 'header': {
      const header = readString(value.header)
      if (!header) {
        errors.push(`${path}.header 不能为空`)
        return undefined
      }
      const prefix = typeof value.prefix === 'string' ? value.prefix : undefined
      return { type: 'header', header, ...(prefix !== undefined ? { prefix } : {}) }
    }
    case 'query': {
      const param = readString(value.param)
      if (!param) {
        errors.push(`${path}.param 不能为空`)
        return undefined
      }
      const prefix = typeof value.prefix === 'string' ? value.prefix : undefined
      return { type: 'query', param, ...(prefix !== undefined ? { prefix } : {}) }
    }
    case 'hmac-sha256': {
      const payload = readString(value.payload)
      if (!payload) {
        errors.push(`${path}.payload 不能为空`)
        return undefined
      }
      const header = readString(value.header)
      const timestampHeader = readString(value.timestampHeader)
      const encoding = value.encoding === 'base64' ? 'base64' : value.encoding === 'hex' ? 'hex' : undefined
      const secretField =
        value.secretField === 'apiKey' || value.secretField === 'secretKey'
          ? value.secretField
          : undefined
      return {
        type: 'hmac-sha256',
        payload,
        ...(header ? { header } : {}),
        ...(timestampHeader ? { timestampHeader } : {}),
        ...(encoding ? { encoding } : {}),
        ...(secretField ? { secretField } : {})
      }
    }
    case 'jwt-hs256': {
      const header = readString(value.header)
      const ttlSeconds =
        typeof value.ttlSeconds === 'number' && Number.isFinite(value.ttlSeconds)
          ? Math.max(30, Math.min(86_400, Math.floor(value.ttlSeconds)))
          : undefined
      const payload = isRecord(value.payload) ? value.payload : undefined
      const secretField =
        value.secretField === 'apiKey' || value.secretField === 'secretKey'
          ? value.secretField
          : undefined
      return {
        type: 'jwt-hs256',
        ...(header ? { header } : {}),
        ...(ttlSeconds ? { ttlSeconds } : {}),
        ...(payload ? { payload } : {}),
        ...(secretField ? { secretField } : {})
      }
    }
    case 'token-exchange': {
      const tokenUrl = readString(value.tokenUrl)
      if (!tokenUrl) {
        errors.push(`${path}.tokenUrl 不能为空`)
        return undefined
      }
      if (!isRecord(value.body)) {
        errors.push(`${path}.body 必须是对象`)
        return undefined
      }
      const resultPath = readString(value.resultPath)
      const expiresPath = readString(value.expiresPath)
      const header = readString(value.header)
      const prefix = typeof value.prefix === 'string' ? value.prefix : undefined
      const contentType =
        value.contentType === 'json' || value.contentType === 'form'
          ? value.contentType
          : undefined
      return {
        type: 'token-exchange',
        tokenUrl,
        body: value.body,
        ...(contentType ? { contentType } : {}),
        ...(resultPath ? { resultPath } : {}),
        ...(expiresPath ? { expiresPath } : {}),
        ...(header ? { header } : {}),
        ...(prefix !== undefined ? { prefix } : {})
      }
    }
    case 'oauth2-client-credentials': {
      const tokenUrl = readString(value.tokenUrl)
      if (!tokenUrl) {
        errors.push(`${path}.tokenUrl 不能为空`)
        return undefined
      }
      const scope = readString(value.scope)
      const clientAuth =
        value.clientAuth === 'basic' || value.clientAuth === 'body'
          ? value.clientAuth
          : undefined
      const resultPath = readString(value.resultPath)
      const expiresPath = readString(value.expiresPath)
      const header = readString(value.header)
      const prefix = typeof value.prefix === 'string' ? value.prefix : undefined
      return {
        type: 'oauth2-client-credentials',
        tokenUrl,
        ...(scope ? { scope } : {}),
        ...(clientAuth ? { clientAuth } : {}),
        ...(resultPath ? { resultPath } : {}),
        ...(expiresPath ? { expiresPath } : {}),
        ...(header ? { header } : {}),
        ...(prefix !== undefined ? { prefix } : {})
      }
    }
    case 'oauth2-refresh-token': {
      const tokenUrl = readString(value.tokenUrl)
      if (!tokenUrl) {
        errors.push(`${path}.tokenUrl 不能为空`)
        return undefined
      }
      const scope = readString(value.scope)
      const resultPath = readString(value.resultPath)
      const expiresPath = readString(value.expiresPath)
      const header = readString(value.header)
      const prefix = typeof value.prefix === 'string' ? value.prefix : undefined
      return {
        type: 'oauth2-refresh-token',
        tokenUrl,
        ...(scope ? { scope } : {}),
        ...(resultPath ? { resultPath } : {}),
        ...(expiresPath ? { expiresPath } : {}),
        ...(header ? { header } : {}),
        ...(prefix !== undefined ? { prefix } : {})
      }
    }
    case 'google-service-account': {
      const scope = readString(value.scope)
      if (!scope) {
        errors.push(`${path}.scope 不能为空`)
        return undefined
      }
      const tokenUrl = readString(value.tokenUrl)
      return {
        type: 'google-service-account',
        scope,
        ...(tokenUrl ? { tokenUrl } : {})
      }
    }
  }
}

export function authNeedsSecret(auth: ProviderAuth | undefined): boolean {
  if (!auth) return false
  return (
    auth.type === 'hmac-sha256' ||
    auth.type === 'jwt-hs256' ||
    auth.type === 'token-exchange' ||
    auth.type === 'oauth2-client-credentials' ||
    auth.type === 'oauth2-refresh-token' ||
    auth.type === 'google-service-account'
  )
}
