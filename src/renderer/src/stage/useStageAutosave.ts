import { useEffect } from 'react'
import { useStageStore } from './stageStore'

/**
 * 导演台自动保存：500ms 防抖，保存状态机（保存中/已保存/失败重试）
 * 与并发保护由 stageStore.saveNow 维护。
 */
export function useStageAutosave(
  open: boolean,
  doc: unknown,
  dirty: boolean
): void {
  useEffect(() => {
    if (!open || !doc || !dirty) return
    const timer = window.setTimeout(() => {
      void useStageStore.getState().saveNow()
    }, 500)
    return () => window.clearTimeout(timer)
  }, [open, doc, dirty])
}
