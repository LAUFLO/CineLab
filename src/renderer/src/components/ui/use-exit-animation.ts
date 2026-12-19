import { useEffect, useRef, useState } from 'react'

export interface ExitAnimation {
  /** 是否仍应渲染（退场动画期间为 true） */
  rendered: boolean
  /** 正在播放退场动画 */
  closing: boolean
}

/**
 * open 变为 false 时先播退场动画再卸载；减少动效开启时零延迟。
 * 快速重开会取消正在进行的退场。
 */
export function useExitAnimation(open: boolean, exitMs = 140): ExitAnimation {
  const [rendered, setRendered] = useState(open)
  const [closing, setClosing] = useState(false)
  const renderedRef = useRef(open)

  useEffect(() => {
    if (open) {
      renderedRef.current = true
      setRendered(true)
      setClosing(false)
      return
    }
    if (!renderedRef.current) return
    setClosing(true)
    const delay =
      document.documentElement.dataset.reduceMotion === 'true' ? 0 : exitMs
    const timer = window.setTimeout(() => {
      renderedRef.current = false
      setRendered(false)
      setClosing(false)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [open, exitMs])

  return { rendered, closing }
}
