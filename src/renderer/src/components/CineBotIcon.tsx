import type { CSSProperties } from 'react'

export interface CineBotIconProps {
  /** avatar：头像圆盘（欢迎区/消息/大尺寸）；glyph：纯脸字形（小尺寸/按钮/触发器具） */
  variant?: 'avatar' | 'glyph'
  size?: number
  className?: string
  /** 非空时作为可访问名称；默认装饰性（aria-hidden） */
  title?: string
  style?: CSSProperties
}

/**
 * CineBot 图标（方案 A 原形轻修）：保留蓝色胶囊脸与两道横线眼睛，
 * 去掉旧版双环描边与硬编码圆盘色，全部走 tokens.css 的 --agent-* 语义 token，
 * 浅色/深色主题自动适配。
 */
export function CineBotIcon({
  variant = 'avatar',
  size = 24,
  className,
  title,
  style
}: CineBotIconProps) {
  const avatar = variant === 'avatar'
  const a11y = title
    ? { role: 'img' as const, 'aria-label': title }
    : { 'aria-hidden': true as const }
  const mergedStyle: CSSProperties = avatar
    ? {
        filter: 'drop-shadow(0 6px 14px var(--agent-shadow))',
        ...style
      }
    : (style ?? {})

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox={avatar ? '0 0 64 64' : '0 0 24 24'}
      className={className}
      style={mergedStyle}
      focusable="false"
      {...a11y}
    >
      {avatar ? (
        <>
          <circle
            cx="32"
            cy="32"
            r="30.6"
            fill="var(--agent-disc)"
            stroke="var(--agent-disc-edge)"
            strokeWidth="1.5"
          />
          <rect
            x="13.6"
            y="20.2"
            width="36.8"
            height="25.2"
            rx="10.4"
            fill="var(--agent-face)"
            stroke="var(--agent-line)"
            strokeWidth="2.8"
          />
          <path
            d="M22.1 24.6c4-2 11.4-2.4 17.2-1.7"
            fill="none"
            stroke="var(--agent-shine)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M23.2 32.4h5.4M35.4 32.4h5.4"
            fill="none"
            stroke="var(--agent-line)"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <rect
            x="3.2"
            y="5.5"
            width="17.6"
            height="13"
            rx="5.4"
            fill="var(--agent-face)"
            stroke="var(--agent-line)"
            strokeWidth="1.8"
          />
          <path
            d="M8.2 12h2.6M13.2 12h2.6"
            fill="none"
            stroke="var(--agent-line)"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  )
}
