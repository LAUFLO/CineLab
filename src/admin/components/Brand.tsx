import wordmarkLight from '../../renderer/src/assets/wordmark-light.png'
import wordmarkDark from '../../renderer/src/assets/wordmark-dark.png'

export function AdminWordmark({ height = 22 }: { height?: number }) {
  return (
    <span className="adm-wordmark" style={{ height }}>
      <img
        src={wordmarkLight}
        alt="CineLab"
        data-brand="light"
        draggable={false}
      />
      <img
        src={wordmarkDark}
        alt="CineLab"
        data-brand="dark"
        draggable={false}
      />
    </span>
  )
}
