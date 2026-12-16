import { useEffect, useState } from 'react'
import { useUIStore } from '../stores/ui'
import { Toast as ToastView } from './ui/Toast'
import { Button } from './ui'

const TOAST_LEAVE_AT_MS = 3480
const TOAST_CLEAR_AT_MS = 3600

export function Toast() {
  const toast = useUIStore((state) => state.toast)
  const clearToast = useUIStore((state) => state.clearToast)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    setLeaving(false)
    if (!toast) return
    const leaveTimer = window.setTimeout(
      () => setLeaving(true),
      TOAST_LEAVE_AT_MS
    )
    const clearTimer = window.setTimeout(clearToast, TOAST_CLEAR_AT_MS)
    return () => {
      window.clearTimeout(leaveTimer)
      window.clearTimeout(clearTimer)
    }
  }, [toast, clearToast])

  if (!toast) return null

  return (
    <ToastView
      key={toast.nonce}
      tone={toast.tone === 'error' ? 'error' : 'default'}
      className={
        leaving
          ? 'animate-[toast-out_120ms_ease-in_forwards]'
          : 'animate-[toast-in_150ms_ease-out]'
      }
    >
      <div className="flex items-center gap-3">
        <span>{toast.message}</span>
        {toast.action ? (
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="h-6 shrink-0 px-1.5 text-xs text-accent"
            onClick={() => {
              toast.action?.onClick()
              clearToast()
            }}
          >
            {toast.action.label}
          </Button>
        ) : null}
      </div>
    </ToastView>
  )
}
