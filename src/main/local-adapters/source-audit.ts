import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { LocalAdapterCaptureAudit } from '@shared/local-adapter'

interface ClientPattern {
  label: string
  pattern: RegExp
}

const CUSTOM_CLIENTS: ClientPattern[] = [
  { label: 'node:net', pattern: /(?:from\s+['"](?:node:)?net['"]|require\(['"](?:node:)?net['"]\))/ },
  { label: 'node:tls', pattern: /(?:from\s+['"](?:node:)?tls['"]|require\(['"](?:node:)?tls['"]\))/ },
  { label: 'node:dgram', pattern: /(?:from\s+['"](?:node:)?dgram['"]|require\(['"](?:node:)?dgram['"]\))/ },
  { label: 'node:http2', pattern: /(?:from\s+['"](?:node:)?http2['"]|require\(['"](?:node:)?http2['"]\))/ },
  { label: 'ws', pattern: /(?:from\s+['"]ws['"]|require\(['"]ws['"]\))/ },
  { label: 'undici', pattern: /(?:from\s+['"]undici['"]|require\(['"]undici['"]\))/ },
  { label: 'grpc', pattern: /(?:from\s+['"](?:@grpc\/grpc-js|grpc)['"]|require\(['"](?:@grpc\/grpc-js|grpc)['"]\))/ }
]

/**
 * 审计适配器源码里的网络客户端。
 *
 * http/https/fetch/axios 等标准栈已由 host-process 捕获；只有 net/tls/dgram、
 * http2、ws、undici.request、grpc 这类绕过标准 HTTP 栈的客户端需要改用 ctx.fetch。
 */
export function auditAdapterSource(source: string): LocalAdapterCaptureAudit {
  const directClients = CUSTOM_CLIENTS.filter(({ pattern }) =>
    pattern.test(source)
  ).map(({ label }) => label)
  return {
    ready: directClients.length === 0,
    usesCtxFetch: /(?:ctx|context)\.fetch\s*\(/.test(source),
    directClients,
    captureMode: directClients.length === 0 ? 'full' : 'connection'
  }
}

export function auditLocalAdapterDir(dir: string): LocalAdapterCaptureAudit {
  const source = ['adapter.ts', 'adapter.js', 'adapter.mjs']
    .map((name) => {
      try {
        return readFileSync(join(dir, name), 'utf8')
      } catch {
        return ''
      }
    })
    .join('\n')
  return auditAdapterSource(source)
}
