import { expect, vi } from 'vitest'

export interface ReplayRequestExpectation {
  method?: string
  urlIncludes?: string
  urlEquals?: string
  headers?: Record<string, string>
  bodyIncludes?: string
  bodyJson?: unknown
}

export interface ReplayResponse {
  status?: number
  headers?: Record<string, string>
  json?: unknown
  text?: string
  bodyBase64?: string
}

export interface ReplayStep {
  expect?: ReplayRequestExpectation
  response: ReplayResponse
}

export interface ReplayFixture {
  adapter: string
  synthetic?: boolean
  source?: string
  steps: ReplayStep[]
}

function buildResponse(spec: ReplayResponse): Response {
  if (spec.bodyBase64 !== undefined) {
    return new Response(Buffer.from(spec.bodyBase64, 'base64'), {
      status: spec.status ?? 200,
      headers: spec.headers ?? {}
    })
  }
  if (spec.json !== undefined) {
    return new Response(JSON.stringify(spec.json), {
      status: spec.status ?? 200,
      headers: { 'content-type': 'application/json', ...(spec.headers ?? {}) }
    })
  }
  return new Response(spec.text ?? '', {
    status: spec.status ?? 200,
    headers: spec.headers ?? {}
  })
}

function assertRequest(
  url: string,
  init: RequestInit | undefined,
  expectSpec: ReplayRequestExpectation
): void {
  if (expectSpec.method) {
    expect(String(init?.method ?? 'GET').toUpperCase()).toBe(
      expectSpec.method.toUpperCase()
    )
  }
  if (expectSpec.urlEquals) expect(url).toBe(expectSpec.urlEquals)
  if (expectSpec.urlIncludes) expect(url).toContain(expectSpec.urlIncludes)
  const headers = Object.fromEntries(new Headers(init?.headers ?? {}).entries())
  for (const [key, value] of Object.entries(expectSpec.headers ?? {})) {
    expect(headers[key.toLowerCase()], `header ${key}`).toBe(value)
  }
  const body = init?.body
  if (expectSpec.bodyIncludes) {
    expect(typeof body === 'string' ? body : String(body)).toContain(
      expectSpec.bodyIncludes
    )
  }
  if (expectSpec.bodyJson !== undefined) {
    expect(JSON.parse(String(body))).toMatchObject(
      expectSpec.bodyJson as object
    )
  }
}

export interface ReplayFetch {
  httpFetch: (input: string | URL, init?: RequestInit) => Promise<Response>
  mock: ReturnType<typeof vi.fn>
  assertAllConsumed: () => void
}

export function createReplayFetch(fixture: ReplayFixture): ReplayFetch {
  let index = 0
  const mock = vi.fn(async (input: string | URL, init?: RequestInit): Promise<Response> => {
    const step = fixture.steps[index]
    if (!step) {
      throw new Error(
        `[replay:${fixture.adapter}] 未预期的请求 #${index + 1}: ${String(input)}`
      )
    }
    index += 1
    const url = input instanceof URL ? input.toString() : String(input)
    if (step.expect) assertRequest(url, init, step.expect)
    return buildResponse(step.response)
  })
  return {
    httpFetch: mock as unknown as ReplayFetch['httpFetch'],
    mock,
    assertAllConsumed: () => {
      expect(
        index,
        `[replay:${fixture.adapter}] 未消费完的响应步骤`
      ).toBe(fixture.steps.length)
    }
  }
}
