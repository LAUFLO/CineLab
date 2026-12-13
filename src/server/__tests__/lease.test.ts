import { describe, expect, it } from 'vitest'
import { LeaseError, LeaseStore } from '../lease'

describe('lease store', () => {
  it('grants a lease to one user and rejects another', () => {
    const leases = new LeaseStore(30_000)
    const lease = leases.acquire('project_1', 'user_a')
    expect(lease.userId).toBe('user_a')
    expect(leases.status('project_1')?.userId).toBe('user_a')

    expect(() => leases.acquire('project_1', 'user_b')).toThrow(LeaseError)
    expect(leases.status('project_1')?.userId).toBe('user_a')
  })

  it('allows the holder to renew and release', () => {
    const leases = new LeaseStore(30_000)
    leases.acquire('project_1', 'user_a')
    const renewed = leases.renew('project_1', 'user_a')
    expect(renewed.expiresAt).toBeGreaterThan(Date.now())

    leases.release('project_1', 'user_a')
    expect(leases.status('project_1')).toBeNull()
  })

  it('rejects renewal from a non-holder', () => {
    const leases = new LeaseStore(30_000)
    leases.acquire('project_1', 'user_a')
    expect(() => leases.renew('project_1', 'user_b')).toThrow(LeaseError)
  })

  it('expires a lease and lets another user acquire it', () => {
    const leases = new LeaseStore(30_000)
    leases.acquire('project_1', 'user_a')
    leases.expire('project_1')
    expect(leases.status('project_1')).toBeNull()

    const lease = leases.acquire('project_1', 'user_b')
    expect(lease.userId).toBe('user_b')
  })

  it('keeps leases isolated per project', () => {
    const leases = new LeaseStore(30_000)
    leases.acquire('project_1', 'user_a')
    leases.acquire('project_2', 'user_b')
    expect(leases.status('project_1')?.userId).toBe('user_a')
    expect(leases.status('project_2')?.userId).toBe('user_b')
  })
})
