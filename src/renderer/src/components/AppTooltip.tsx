import { useEffect, useRef, useState } from 'react'
import { isMobileWeb } from '../lib/mobile-web'
import { LAYER } from './ui/layer-stack'

interface TipState {
  text: string
  x: number
  y: number
  placement: 'top' | 'bottom'
}

function adoptTitle(element: Element): void {
  const text = element.getAttribute('title')
  // 只读取非空 title。移除 title 会再次触发 MutationObserver，
  // 若此时把 data-tip 一起删掉，提示会永久丢失。
  if (!text) return
  if (element.getAttribute('data-tip') !== text) {
    element.setAttribute('data-tip', text)
  }
  element.removeAttribute('title')
}

/**
 * 统一的应用内悬浮提示：
 * 把原生 title 转成 data-tip，避免浏览器默认黑框提示。
 */
export function AppTooltip() {
  const mobile = isMobileWeb()
  const [tip, setTip] = useState<TipState | null>(null)
  const clearTimer = useRef<number | null>(null)

  useEffect(() => {
    const adoptTree = (root: ParentNode): void => {
      if (root instanceof Element) adoptTitle(root)
      root.querySelectorAll('[title]').forEach(adoptTitle)
    }

    adoptTree(document)

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          adoptTitle(mutation.target as Element)
          continue
        }
        mutation.addedNodes.forEach((node) => {
          if (node instanceof Element) adoptTree(node)
        })
      }
    })

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['title']
    })

    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (mobile) return
    const show = (event: MouseEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return

      const element = target.closest('[data-tip]')
      if (!element) return

      const text = element.getAttribute('data-tip')
      if (!text) return

      if (clearTimer.current) {
        window.clearTimeout(clearTimer.current)
        clearTimer.current = null
      }

      const rect = element.getBoundingClientRect()
      const showBelow = rect.top < 48
      const estimatedWidth = Math.min(360, text.length * 13 + 20)
      const half = estimatedWidth / 2
      const x = Math.min(
        Math.max(rect.left + rect.width / 2, half + 8),
        window.innerWidth - half - 8
      )
      setTip({
        text,
        x,
        y: showBelow ? rect.bottom + 6 : rect.top - 6,
        placement: showBelow ? 'bottom' : 'top'
      })
    }

    const hide = (): void => {
      if (clearTimer.current) window.clearTimeout(clearTimer.current)
      clearTimer.current = window.setTimeout(() => {
        setTip(null)
        clearTimer.current = null
      }, 60)
    }

    document.addEventListener('mouseover', show)
    document.addEventListener('mouseout', hide)
    window.addEventListener('scroll', hide, true)

    return () => {
      document.removeEventListener('mouseover', show)
      document.removeEventListener('mouseout', hide)
      window.removeEventListener('scroll', hide, true)
    }
  }, [mobile])

  // 移动端触屏没有 hover-out，自定义悬浮提示会停留不消失；统一关闭提示
  if (mobile || !tip) return null

  return (
    <div
      data-placement={tip.placement}
      className={`pointer-events-none fixed w-max max-w-[min(360px,calc(100vw-16px))] -translate-x-1/2 whitespace-normal break-words rounded-card border border-border bg-surface-raised px-2.5 py-1.5 text-xs leading-[1.4] text-fg shadow-float ${
        tip.placement === 'bottom' ? '' : '-translate-y-full'
      }`}
      style={{ zIndex: LAYER.tooltip, left: tip.x, top: tip.y }}
    >
      {tip.text}
    </div>
  )
}
