import type { TeamNotification } from '@shared/team-schema'

type NotificationListener = (notification: TeamNotification) => void

/** 按用户分发实时通知；同一用户可有多条 WebSocket 连接。 */
export class NotificationHub {
  private readonly listeners = new Map<string, Set<NotificationListener>>()

  subscribe(userId: string, listener: NotificationListener): () => void {
    const set = this.listeners.get(userId) ?? new Set()
    set.add(listener)
    this.listeners.set(userId, set)
    return () => {
      set.delete(listener)
      if (set.size === 0) this.listeners.delete(userId)
    }
  }

  publish(userId: string, notification: TeamNotification): void {
    const set = this.listeners.get(userId)
    if (!set) return
    for (const listener of set) listener(notification)
  }
}
