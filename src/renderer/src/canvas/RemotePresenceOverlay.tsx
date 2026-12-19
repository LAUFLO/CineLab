import { useEffect, useRef, useState } from 'react'
import { useReactFlow, useViewport } from '@xyflow/react'
import { Button } from '../components/ui'
import pointerCursor from '../assets/cursors/pointer.png'
import { useProjectStore } from '../stores/project'
import { useTeamStore } from '../stores/team'
import type { PresenceCursor } from '@shared/team-schema'
import { motionDuration } from './node-motion'

const PRESENCE_COLORS = [
  'var(--group-blue)',
  'var(--group-cyan)',
  'var(--group-green)',
  'var(--group-amber)',
  'var(--group-violet)',
  'var(--group-pink)'
]

export function colorForPresence(userId: string): string {
  let hash = 0
  for (let index = 0; index < userId.length; index += 1) {
    hash = (hash * 31 + userId.charCodeAt(index)) % 997
  }
  return PRESENCE_COLORS[hash % PRESENCE_COLORS.length]
}

/**
 * 单个远端光标：以 flow 坐标在其目标位置间 lerp 插值追赶，
 * 避免数据节流带来的跳帧；用 transform 定位（合成层，不触发布局）。
 * 箭头尖端即真实坐标点，颜色与姓名标签一致；有视口数据时标签可点击跳转。
 */
function RemoteCursorSmooth({
  name,
  color,
  target,
  jumpable,
  onJump
}: {
  name: string
  color: string
  target: PresenceCursor
  jumpable: boolean
  onJump: () => void
}) {
  const viewport = useViewport()
  const [display, setDisplay] = useState<PresenceCursor>(target)
  const targetRef = useRef(target)
  targetRef.current = target
  const displayRef = useRef(target)
  displayRef.current = display

  useEffect(() => {
    // 16ms 定时驱动插值：不用 rAF（窗口不可见时会挂起且无法自动续跑）；
    // 主窗口已禁用后台节流，定时器持续稳定运行。
    const tick = (): void => {
      const goal = targetRef.current
      const prev = displayRef.current
      const dx = goal.x - prev.x
      const dy = goal.y - prev.y
      const dist = Math.hypot(dx, dy)
      if (dist < 0.5) {
        if (Math.abs(dx) + Math.abs(dy) >= 0.01) {
          displayRef.current = { x: goal.x, y: goal.y }
          setDisplay(displayRef.current)
        }
        return
      }
      // 大跳变直接吸附，避免长时间追赶
      displayRef.current =
        dist > 600
          ? { x: goal.x, y: goal.y }
          : { x: prev.x + dx * 0.35, y: prev.y + dy * 0.35 }
      setDisplay(displayRef.current)
    }
    tick()
    const timer = setInterval(tick, 16)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const screenX = display.x * viewport.zoom + viewport.x
  const screenY = display.y * viewport.zoom + viewport.y
  const labelClass =
    'whitespace-nowrap rounded-md px-1 py-0.5 text-[10px] leading-none text-[var(--accent-text)]'

  return (
    <div
      data-remote-cursor={name}
      className="absolute top-0 left-0 flex items-start gap-px will-change-transform"
      style={{
        transform: `translate3d(${screenX}px, ${screenY}px, 0)`
      }}
    >
      {/* 同款 Windows 11 箭头剪影：mask 形状与本地光标一致，填充为该成员分配色；
          负边距把热点（5,10 按 18px 显示等比约 3,6）对齐到坐标点 */}
      <span
        aria-hidden
        className="block shrink-0"
        style={{
          width: 18,
          height: 18,
          marginLeft: -3,
          marginTop: -6,
          backgroundColor: color,
          WebkitMaskImage: `url(${pointerCursor})`,
          maskImage: `url(${pointerCursor})`,
          WebkitMaskSize: '18px 18px',
          maskSize: '18px 18px',
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat'
        }}
      />
      {jumpable ? (
        <Button
          type="button"
          size="xs"
          variant="ghost"
          data-remote-jump={name}
          className={`nodrag nopan pointer-events-auto mt-[9px] h-auto cursor-pointer !rounded-md px-1 py-0.5 text-[10px] leading-none text-[var(--accent-text)] ${labelClass}`}
          style={{ backgroundColor: color }}
          onClick={onJump}
        >
          {name}
        </Button>
      ) : (
        <span
          className={`${labelClass} mt-[9px]`}
          style={{ backgroundColor: color }}
        >
          {name}
        </span>
      )}
    </div>
  )
}

/**
 * 远端成员在线指示：只显示光标箭头 + 姓名标签（过大的视口边框常驻会干扰画布判读，故不渲染；
 * 点击姓名标签可一次性跳转到对方视口中心）。视口数据仍供跳转使用。
 */
export function RemotePresenceOverlay(): React.JSX.Element {
  const users = useTeamStore((state) => state.presenceUsers)
  const selfId = useTeamStore((state) => state.user?.id)
  const canvasId = useProjectStore((state) => state.canvasId)
  const { setCenter } = useReactFlow()
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const update = (): void => {
      const rect = element.getBoundingClientRect()
      setSize({ width: rect.width, height: rect.height })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // 只显示与我同处一张画布的协作成员光标（不同画布互不干扰）
  const visible = users.filter(
    (user) =>
      user.userId !== selfId &&
      user.canvasId != null &&
      user.canvasId === canvasId &&
      (user.cursor || user.viewport)
  )

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute inset-0 z-[5] overflow-hidden"
      aria-hidden
    >
      {visible.map((user) => {
        const color = colorForPresence(user.userId)
        const jumpToUser = (): void => {
          if (!user.viewport || size.width <= 0) return
          const centerX = user.viewport.x + size.width / 2 / user.viewport.zoom
          const centerY = user.viewport.y + size.height / 2 / user.viewport.zoom
          void setCenter(centerX, centerY, {
            zoom: user.viewport.zoom,
            duration: motionDuration(400)
          })
        }

        return (
          <div key={user.userId} data-remote-presence={user.name}>
            {user.cursor ? (
              <RemoteCursorSmooth
                name={user.name}
                color={color}
                target={user.cursor}
                jumpable={Boolean(user.viewport)}
                onJump={jumpToUser}
              />
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
