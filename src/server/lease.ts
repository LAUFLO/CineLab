export interface Lease {
  projectId: string
  userId: string
  expiresAt: number
  updatedAt: number
}

export class LeaseError extends Error {
  constructor(
    readonly code: 'held' | 'not_held',
    readonly lease?: Lease
  ) {
    super(code)
  }
}

/**
 * 内存编辑租约。
 *
 * 同一项目同一时间只允许一个写者；租约过期自动释放。
 * 服务端重启后租约清空，客户端重新打开项目时会重新获取。
 */
export class LeaseStore {
  private readonly leases = new Map<string, Lease>()
  private readonly ttlMs: number

  constructor(ttlMs = 30_000) {
    this.ttlMs = ttlMs
  }

  private active(projectId: string): Lease | null {
    const lease = this.leases.get(projectId)
    if (!lease) return null
    if (lease.expiresAt <= Date.now()) {
      this.leases.delete(projectId)
      return null
    }
    return lease
  }

  acquire(projectId: string, userId: string): Lease {
    const current = this.active(projectId)
    if (current && current.userId !== userId) {
      throw new LeaseError('held', current)
    }
    const now = Date.now()
    const lease: Lease = {
      projectId,
      userId,
      expiresAt: now + this.ttlMs,
      updatedAt: now
    }
    this.leases.set(projectId, lease)
    return lease
  }

  renew(projectId: string, userId: string): Lease {
    const current = this.active(projectId)
    if (!current || current.userId !== userId) {
      throw new LeaseError('not_held', current ?? undefined)
    }
    const now = Date.now()
    const lease: Lease = {
      ...current,
      expiresAt: now + this.ttlMs,
      updatedAt: now
    }
    this.leases.set(projectId, lease)
    return lease
  }

  release(projectId: string, userId: string): void {
    const current = this.active(projectId)
    if (current && current.userId === userId) {
      this.leases.delete(projectId)
    }
  }

  /** 管理员强制释放（返回被释放的租约）；无活跃租约时返回 null。 */
  forceRelease(projectId: string): Lease | null {
    const current = this.active(projectId)
    if (!current) return null
    this.leases.delete(projectId)
    return current
  }

  status(projectId: string): Lease | null {
    return this.active(projectId)
  }

  /**
   * 清理已过期租约并返回它们，供服务端广播 lease_updated。
   */
  sweep(now = Date.now()): Lease[] {
    const expired: Lease[] = []
    for (const [projectId, lease] of this.leases) {
      if (lease.expiresAt <= now) {
        expired.push(lease)
        this.leases.delete(projectId)
      }
    }
    return expired
  }

  /** 仅供测试：强制过期。 */
  expire(projectId: string): void {
    const lease = this.leases.get(projectId)
    if (lease) {
      this.leases.set(projectId, { ...lease, expiresAt: Date.now() - 1 })
    }
  }
}
