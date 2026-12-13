const originalFetch = globalThis.fetch

// 测试默认以当前客户端身份访问本地服务端；专门测试旧客户端的用例会显式传入旧版本头。
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(url)) {
    const headers = new Headers(init?.headers)
    if (!headers.has('x-cinelab-api-version')) {
      headers.set('x-cinelab-api-version', '1')
    }
    if (!headers.has('x-cinelab-client-version')) {
      headers.set('x-cinelab-client-version', '0.6.3')
    }
    return originalFetch(input, { ...init, headers })
  }
  return originalFetch(input, init)
}) as typeof fetch
