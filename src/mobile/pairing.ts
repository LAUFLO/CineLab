/** 配对落地页逻辑：服务端 /auth/connect/<token> 兑换后 Set-Cookie 并 302 回根路径，此处只需探测登录态。 */

export async function detectPaired(): Promise<boolean> {
  try {
    const response = await fetch('/api/me', { credentials: 'same-origin' })
    return response.ok
  } catch {
    return false
  }
}