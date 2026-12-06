export type ProxyFetchBody =
  | { kind: 'text'; value: string }
  | { kind: 'binary'; value: Uint8Array }
  | { kind: 'search'; value: string }
  | {
      kind: 'form'
      value: Array<
        | { key: string; value: string }
        | {
            key: string
            fileName: string
            type: string
            data: Uint8Array
          }
      >
    }

export interface ProxyFetchRequest {
  url: string
  method: string
  headers: Record<string, string>
  body?: ProxyFetchBody
}

export interface ProxyFetchResponse {
  status: number
  statusText: string
  headers: Record<string, string>
  body: Uint8Array | null
}

async function serializeBody(
  body: BodyInit | null | undefined
): Promise<ProxyFetchBody | undefined> {
  if (body === undefined || body === null) return undefined
  if (typeof body === 'string') return { kind: 'text', value: body }
  if (body instanceof URLSearchParams) {
    return { kind: 'search', value: body.toString() }
  }
  if (body instanceof FormData) {
    const entries: Extract<ProxyFetchBody, { kind: 'form' }>['value'] = []
    for (const [key, value] of body.entries()) {
      if (typeof value === 'string') {
        entries.push({ key, value })
      } else {
        entries.push({
          key,
          fileName: value.name,
          type: value.type,
          data: new Uint8Array(await value.arrayBuffer())
        })
      }
    }
    return { kind: 'form', value: entries }
  }
  if (body instanceof Blob) {
    return {
      kind: 'binary',
      value: new Uint8Array(await body.arrayBuffer())
    }
  }
  if (body instanceof ArrayBuffer) {
    return { kind: 'binary', value: new Uint8Array(body) }
  }
  if (ArrayBuffer.isView(body)) {
    return {
      kind: 'binary',
      value: new Uint8Array(body.buffer, body.byteOffset, body.byteLength)
    }
  }
  throw new Error('ctx.fetch 不支持 ReadableStream 请求体')
}

export async function serializeFetchRequest(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<ProxyFetchRequest> {
  const request = input instanceof Request ? input : null
  const headers = new Headers(init?.headers ?? request?.headers)
  const body =
    init?.body !== undefined && init?.body !== null
      ? await serializeBody(init.body)
      : request?.body
        ? await serializeBody(await request.clone().arrayBuffer())
        : undefined

  return {
    url: request?.url ?? String(input),
    method: init?.method ?? request?.method ?? 'GET',
    headers: Object.fromEntries(headers.entries()),
    ...(body ? { body } : {})
  }
}

export function proxyFetchInit(request: ProxyFetchRequest): RequestInit {
  const body = request.body
  let initBody: BodyInit | undefined
  if (body?.kind === 'text') initBody = body.value
  else if (body?.kind === 'search') initBody = body.value
  else if (body?.kind === 'binary') initBody = body.value as BodyInit
  else if (body?.kind === 'form') {
    const form = new FormData()
    for (const entry of body.value) {
      if ('value' in entry) {
        form.append(entry.key, entry.value)
      } else {
        form.append(
          entry.key,
          new File([entry.data.buffer as ArrayBuffer], entry.fileName, {
            type: entry.type
          })
        )
      }
    }
    initBody = form
  }

  return {
    method: request.method,
    headers: request.headers,
    ...(initBody !== undefined ? { body: initBody } : {})
  }
}

export async function serializeFetchResponse(
  response: Response
): Promise<ProxyFetchResponse> {
  const body =
    response.status === 204 || response.status === 205 || response.status === 304
      ? null
      : new Uint8Array(await response.arrayBuffer())
  return {
    status: response.status,
    statusText: response.statusText,
    headers: Object.fromEntries(response.headers.entries()),
    body
  }
}

export function proxyFetchResponse(response: ProxyFetchResponse): Response {
  return new Response(response.body as BodyInit | null, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers
  })
}
