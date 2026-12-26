import type { StageDrawController } from './useStageDraw'

/**
 * 导演台手绘路径覆盖层：透明全屏拾取 pointer，实时绘制折线与提示。
 * `showHint=false` 时由移动端在视口卡片内自行渲染提示条与取消按钮。
 */
export function StageDrawOverlay({
  draw,
  showHint = true
}: {
  draw: StageDrawController
  showHint?: boolean
}) {
  if (draw.drawMode === 'off') return null
  const strokeClass =
    draw.drawMode === 'camera'
      ? 'text-accent'
      : draw.drawMode === 'object'
        ? 'text-success'
        : 'text-warning'
  return (
    <div
      className="absolute inset-0 z-[3] cursor-crosshair touch-none"
      {...draw.overlayProps}
    >
      {draw.drawPoints.length > 1 ? (
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          <polyline
            points={draw.drawPoints
              .map((point) => `${point.x},${point.y}`)
              .join(' ')}
            fill="none"
            className={strokeClass}
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
      {showHint ? (
        <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-md bg-[var(--media-scrim)] px-2 py-1 text-[10px] text-media-text/80">
          {draw.drawHint}
        </div>
      ) : null}
    </div>
  )
}
