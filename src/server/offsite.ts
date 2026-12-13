import aws4 from 'aws4'
import { createHash } from 'node:crypto'

export interface OffsiteConfig {
  enabled: boolean
  endpoint: string
  region: string
  bucket: string
  prefix: string
  accessKeyEnv: string
  secretKeyEnv: string
  pathStyle: boolean
}

export interface OffsiteObject {
  key: string
  bytes: number
  lastModified: string
}

export interface OffsiteStatus {
  ready: boolean
  reason?: 'disabled' | 'endpoint_missing' | 'bucket_missing' | 'credentials_missing'
}

export function offsiteStatus(config: OffsiteConfig): OffsiteStatus {
  if (!config.enabled) return { ready: false, reason: 'disabled' }
  if (!config.endpoint.trim()) return { ready: false, reason: 'endpoint_missing' }
  if (!config.bucket.trim()) return { ready: false, reason: 'bucket_missing' }
  if (
    !process.env[config.accessKeyEnv]?.trim() ||
    !process.env[config.secretKeyEnv]?.trim()
  ) {
    return { ready: false, reason: 'credentials_missing' }
  }
  return { ready: true }
}

function target(config: OffsiteConfig, key: string): {
  url: string
  host: string
  path: string
  accessKeyId: string
  secretAccessKey: string
} {
  const endpoint = new URL(config.endpoint)
  const accessKeyId = process.env[config.accessKeyEnv]?.trim() ?? ''
  const secretAccessKey = process.env[config.secretKeyEnv]?.trim() ?? ''
  const encodedKey = key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
  const host = config.pathStyle
    ? endpoint.host
    : `${config.bucket}.${endpoint.host}`
  const path = config.pathStyle
    ? `/${encodeURIComponent(config.bucket)}/${encodedKey}`
    : `/${encodedKey}`
  return {
    url: `${endpoint.protocol}//${host}${path}`,
    host,
    path,
    accessKeyId,
    secretAccessKey
  }
}

function signedRequest(
  config: OffsiteConfig,
  method: string,
  key: string,
  extra: {
    headers?: Record<string, string>
    body?: Buffer
    query?: string
  } = {}
): { url: string; init: RequestInit } {
  const targetUrl = target(config, key)
  const path = extra.query ? `${targetUrl.path}?${extra.query}` : targetUrl.path
  const headers: Record<string, string> = {
    ...(extra.headers ?? {})
  }
  if (extra.body) headers['Content-Length'] = String(extra.body.length)
  const signed = aws4.sign(
    {
      host: targetUrl.host,
      path,
      method,
      headers,
      body: extra.body,
      region: config.region || 'us-east-1',
      service: 's3'
    },
    {
      accessKeyId: targetUrl.accessKeyId,
      secretAccessKey: targetUrl.secretAccessKey
    }
  )
  return {
    url: `${targetUrl.url}${extra.query ? `?${extra.query}` : ''}`,
    init: {
      method,
      headers: signed.headers as Record<string, string>,
      body: extra.body ? new Uint8Array(extra.body) : undefined
    }
  }
}

function objectKey(config: OffsiteConfig, id: string): string {
  const prefix = config.prefix.trim().replace(/^\/+|\/+$/g, '')
  return `${prefix ? `${prefix}/` : ''}${id}.zip`
}

export function offsiteKeyFor(config: OffsiteConfig, id: string): string {
  return objectKey(config, id)
}

export async function putOffsite(
  config: OffsiteConfig,
  id: string,
  bytes: Buffer
): Promise<OffsiteObject> {
  const key = objectKey(config, id)
  const request = signedRequest(config, 'PUT', key, {
    headers: { 'Content-Type': 'application/zip' },
    body: bytes
  })
  const response = await fetch(request.url, request.init)
  if (!response.ok) {
    throw new Error(`offsite_put_failed:${response.status}`)
  }
  return {
    key,
    bytes: bytes.length,
    lastModified: new Date().toISOString()
  }
}

export async function listOffsite(
  config: OffsiteConfig
): Promise<OffsiteObject[]> {
  const prefix = `${config.prefix.trim().replace(/^\/+|\/+$/g, '')}${config.prefix.trim() ? '/' : ''}`
  const query = `list-type=2&prefix=${encodeURIComponent(prefix)}`
  const request = signedRequest(config, 'GET', '', { query })
  const response = await fetch(request.url, request.init)
  if (!response.ok) throw new Error(`offsite_list_failed:${response.status}`)
  const xml = await response.text()
  const objects: OffsiteObject[] = []
  const pattern =
    /<Contents>([\s\S]*?)<\/Contents>/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(xml))) {
    const body = match[1]
    const key = /<Key>([\s\S]*?)<\/Key>/.exec(body)?.[1]
    const size = /<Size>([\s\S]*?)<\/Size>/.exec(body)?.[1]
    const modified = /<LastModified>([\s\S]*?)<\/LastModified>/.exec(body)?.[1]
    if (!key) continue
    objects.push({
      key: decodeXml(key),
      bytes: Number(size ?? 0),
      lastModified: modified ?? ''
    })
  }
  return objects.sort((a, b) =>
    b.lastModified.localeCompare(a.lastModified)
  )
}

export async function getOffsite(
  config: OffsiteConfig,
  key: string
): Promise<Buffer> {
  const request = signedRequest(config, 'GET', key)
  const response = await fetch(request.url, request.init)
  if (!response.ok) throw new Error(`offsite_get_failed:${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

export async function deleteOffsite(
  config: OffsiteConfig,
  key: string
): Promise<void> {
  const request = signedRequest(config, 'DELETE', key)
  const response = await fetch(request.url, request.init)
  if (!response.ok && response.status !== 404) {
    throw new Error(`offsite_delete_failed:${response.status}`)
  }
}

export function offsiteChecksum(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}
