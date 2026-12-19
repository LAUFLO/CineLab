import {
  getBezierPath,
  type ConnectionLineComponentProps
} from '@xyflow/react'

/** 拖线中的临时连接：accent 虚线流动，提示可松手连接 */
export function ConnectionLine({
  fromX,
  fromY,
  toX,
  toY,
  fromPosition,
  toPosition
}: ConnectionLineComponentProps) {
  const [path] = getBezierPath({
    sourceX: fromX,
    sourceY: fromY,
    targetX: toX,
    targetY: toY,
    sourcePosition: fromPosition,
    targetPosition: toPosition,
    curvature: 0.35
  })

  return (
    <g>
      <path
        d={path}
        fill="none"
        stroke="var(--accent)"
        strokeOpacity={0.35}
        strokeWidth={2}
      />
      <path
        d={path}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={2}
        strokeDasharray="7 7"
        strokeLinecap="round"
        className="connection-flow-band [animation:connection-dash-flow_900ms_linear_infinite]"
      />
    </g>
  )
}
