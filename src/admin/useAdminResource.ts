import { useCallback, useEffect, useState, type DependencyList } from 'react'
import { AdminApiError } from './api'

export interface AdminResource<T> {
  data: T | null
  loading: boolean
  error: AdminApiError | null
  reload: () => void
  setData: (data: T) => void
}

export function useAdminResource<T>(
  loader: () => Promise<T>,
  deps: DependencyList = []
): AdminResource<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<AdminApiError | null>(null)
  const [nonce, setNonce] = useState(0)
  const reload = useCallback(() => setNonce((value) => value + 1), [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    loader()
      .then((result) => {
        if (active) setData(result)
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError(
          reason instanceof AdminApiError
            ? reason
            : new AdminApiError(0, 'unknown', String(reason))
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce])

  return {
    data,
    loading,
    error,
    reload,
    setData: (next: T) => setData(next)
  }
}
