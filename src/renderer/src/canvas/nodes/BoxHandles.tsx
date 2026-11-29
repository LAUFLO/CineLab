import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import type { DragMode } from './useBoxEditor'

const HANDLE_BASE =
  'absolute h-2.5 w-2.5 rounded-[2px] border border-pick-bar bg-surface'

const HANDLES: Array<{ mode: DragMode; position: string }> = [
  { mode: 'nw', position: '-left-[5px] -top-[5px] cursor-nwse-resize' },
  { mode: 'ne', position: '-right-[5px] -top-[5px] cursor-nesw-resize' },
  { mode: 'sw', position: '-left-[5px] -bottom-[5px] cursor-nesw-resize' },
  { mode: 'se', position: '-right-[5px] -bottom-[5px] cursor-nwse-resize' },
  {
    mode: 'n',
    position: 'left-1/2 -top-[5px] -translate-x-1/2 cursor-ns-resize'
  },
  {
    mode: 's',
    position: 'left-1/2 -bottom-[5px] -translate-x-1/2 cursor-ns-resize'
  },
  {
    mode: 'w',
    position: 'top-1/2 -left-[5px] -translate-y-1/2 cursor-ew-resize'
  },
  {
    mode: 'e',
    position: 'top-1/2 -right-[5px] -translate-y-1/2 cursor-ew-resize'
  }
]

interface BoxHandlesProps {
  startDrag: (mode: DragMode) => (event: ReactPointerEvent) => void
}

/** 框选区域四周的 8 个缩放手柄：四角 + 四边中点 */
export function BoxHandles({ startDrag }: BoxHandlesProps): ReactNode {
  return (
    <>
      {HANDLES.map((handle) => (
        <span
          key={handle.mode}
          className={`${HANDLE_BASE} ${handle.position}`}
          onPointerDown={startDrag(handle.mode)}
        />
      ))}
    </>
  )
}
