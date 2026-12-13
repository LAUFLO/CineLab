import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'

type ToastKind = 'success' | 'error' | 'info'

interface ToastItem {
  id: number
  message: string
  kind: ToastKind
}

interface ToastValue {
  showToast: (message: string, kind?: ToastKind) => void
}

const ToastContext = createContext<ToastValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const nextId = useRef(1)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const showToast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = nextId.current
    nextId.current += 1
    setItems((current) => [...current, { id, message, kind }])
    const timer = setTimeout(() => {
      setItems((current) => current.filter((item) => item.id !== id))
      timers.current.delete(id)
    }, 3200)
    timers.current.set(id, timer)
  }, [])

  const value = useMemo(() => ({ showToast }), [showToast])

  useEffect(() => {
    return () => {
      for (const timer of timers.current.values()) clearTimeout(timer)
      timers.current.clear()
    }
  }, [])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="adm-toasts" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`adm-toast adm-toast-${item.kind}`}>
            {item.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastValue {
  const value = useContext(ToastContext)
  if (!value) throw new Error('ToastProvider missing')
  return value
}
