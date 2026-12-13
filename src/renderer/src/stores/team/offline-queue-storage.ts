const PREFIX = 'cinelab.team.pendingCanvasOps.v1'
const MAX_BATCHES = 500

export function pendingOpsKey(
  serverId: string,
  projectId: string,
  canvasId: string
): string {
  return `${PREFIX}:${serverId}:${projectId}:${canvasId}`
}

function isBatch(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false
  const batch = value as Record<string, unknown>
  return (
    batch.kind === 'canvas-ops' &&
    Array.isArray(batch.ops) &&
    batch.ops.length > 0
  )
}

export function loadPendingOps(
  key: string
): Array<Record<string, unknown>> {
  try {
    const raw = globalThis.localStorage?.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw) as {
      version?: unknown
      batches?: unknown
    }
    if (parsed.version !== 1 || !Array.isArray(parsed.batches)) return []
    return parsed.batches
      .filter(isBatch)
      .slice(-MAX_BATCHES)
      .map((batch) => ({
        ...batch,
        ops: (batch.ops as unknown[]).filter(
          (op) => op && typeof op === 'object'
        )
      }))
      .filter((batch) => (batch.ops as unknown[]).length > 0)
  } catch {
    return []
  }
}

export function savePendingOps(
  key: string,
  batches: Array<Record<string, unknown>>
): void {
  try {
    globalThis.localStorage?.setItem(
      key,
      JSON.stringify({ version: 1, batches: batches.slice(-MAX_BATCHES) })
    )
  } catch {
    // 存储不可用或超限时保留内存队列。
  }
}

export function clearPendingOps(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key)
  } catch {
    // ignore
  }
}
