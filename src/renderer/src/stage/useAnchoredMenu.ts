import { useCallback, useState } from 'react'

export interface AnchoredMenuPosition {
  x: number
  y: number
}

export interface AnchoredMenuController {
  open: boolean
  position: AnchoredMenuPosition
  /** 按触发按钮矩形打开/关闭菜单；offsetX 为相对按钮右边缘的水平偏移（负值向左） */
  toggle: (
    rect: DOMRect,
    options?: { offsetX?: number; gap?: number }
  ) => void
  openAt: (x: number, y: number) => void
  close: () => void
}

/** 统一锚定菜单状态：open + 坐标 + 按触发按钮定位（替代多套重复 state） */
export function useAnchoredMenu(): AnchoredMenuController {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<AnchoredMenuPosition>({
    x: 0,
    y: 0
  })

  const toggle = useCallback(
    (rect: DOMRect, options?: { offsetX?: number; gap?: number }) => {
      const offsetX = options?.offsetX ?? 0
      const gap = options?.gap ?? 6
      setPosition({ x: rect.right + offsetX, y: rect.bottom + gap })
      setOpen((value) => !value)
    },
    []
  )

  const openAt = useCallback((x: number, y: number) => {
    setPosition({ x, y })
    setOpen(true)
  }, [])

  const close = useCallback(() => setOpen(false), [])

  return { open, position, toggle, openAt, close }
}
