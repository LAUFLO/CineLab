import { Button } from './ui'

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error'

export const SAVE_STATE_TONE: Record<SaveState, string> = {
  saved: 'bg-fg-subtle',
  dirty: 'bg-warning',
  saving: 'bg-accent',
  error: 'bg-danger'
}

/** 顶栏保存状态：状态点 + 文案 + 失败重试（剪辑室与导演台共用） */
export function SaveStatus({
  state,
  labels,
  onRetry,
  retryLabel
}: {
  state: SaveState
  labels: Record<SaveState, string>
  onRetry?: () => void
  retryLabel?: string
}) {
  return (
    <span
      className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-fg-muted"
      role="status"
    >
      <span
        className={`rounded-full ${SAVE_STATE_TONE[state]}`}
        style={{ width: 6, height: 6 }}
      />
      <span>{labels[state]}</span>
      {state === 'error' && onRetry ? (
        <Button type="button" variant="secondary" size="xs" onClick={onRetry}>
          {retryLabel ?? '重试'}
        </Button>
      ) : null}
    </span>
  )
}
