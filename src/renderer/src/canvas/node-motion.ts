const JUST_CREATED_TTL_MS = 2000
const NODE_PULSE_CLASS = 'node-connect-pulse'
const PULSE_RETRY_ATTEMPTS = 8
const PULSE_RETRY_MS = 60
const PULSE_DURATION_MS = 380

const justCreated = new Map<string, number>()

function pruneJustCreated(now: number): void {
  for (const [id, at] of justCreated) {
    if (now - at > JUST_CREATED_TTL_MS) justCreated.delete(id)
  }
}

/** 标记刚经用户操作新建的节点，供节点视图入场动画消费一次 */
export function markNodeJustCreated(id: string): void {
  const now = Date.now()
  pruneJustCreated(now)
  justCreated.set(id, now)
}

export function consumeNodeJustCreated(id: string): boolean {
  const at = justCreated.get(id)
  if (at === undefined) return false
  justCreated.delete(id)
  return Date.now() - at <= JUST_CREATED_TTL_MS
}

function nodeCardElement(nodeId: string): HTMLElement | null {
  const safeId =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(nodeId)
      : nodeId.replace(/"/g, '')
  return document.querySelector(
    `.react-flow__node[data-id="${safeId}"] [data-node-card]`
  )
}

/** 连线落到已有下游节点时，对其卡片播放一次性脉冲（只闪不位移）；节点正在挂载时短重试等待 */
export function pulseNodeCard(nodeId: string): void {
  let attempts = 0
  const tryPulse = (): void => {
    const el = nodeCardElement(nodeId)
    if (!el) {
      attempts += 1
      if (attempts < PULSE_RETRY_ATTEMPTS) {
        window.setTimeout(tryPulse, PULSE_RETRY_MS)
      }
      return
    }
    el.classList.add(NODE_PULSE_CLASS)
    window.setTimeout(
      () => el.classList.remove(NODE_PULSE_CLASS),
      PULSE_DURATION_MS
    )
  }
  tryPulse()
}

/** 当前是否处于减少动效（应用开关或系统偏好，合并后写在 html dataset 上） */
export function isReduceMotion(): boolean {
  return (
    typeof document !== 'undefined' &&
    document.documentElement.dataset.reduceMotion === 'true'
  )
}

/** 画布飞行/定位时长：减少动效开启时为 0（瞬时定位） */
export function motionDuration(ms: number): number {
  return isReduceMotion() ? 0 : ms
}
