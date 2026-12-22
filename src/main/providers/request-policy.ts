import { AsyncLocalStorage } from 'node:async_hooks'
import type { RuntimePolicy } from '@shared/runtime-policy'

const storage = new AsyncLocalStorage<RuntimePolicy>()

export function runWithRequestPolicy<T>(
  policy: RuntimePolicy | undefined,
  fn: () => Promise<T>
): Promise<T> {
  if (!policy) return fn()
  return storage.run(policy, fn)
}

export function currentRequestPolicy(): RuntimePolicy | undefined {
  return storage.getStore()
}
