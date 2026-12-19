import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import { Button, IconButton } from '../../components/ui'
import { useUIStore } from '../../stores/ui'

export interface NodeErrorPanelProps {
  title: string
  error: string
  detail?: string
  model?: string
  /** 可执行的上游能力纠错建议；canApply 为 true 时显示「应用建议」 */
  suggestion?: { text: string; canApply: boolean }
  onApplySuggestion?: () => void
  /** 本地任务（抠图、人声分离等）显示「检查组件」而不是「检查模型配置」 */
  local: boolean
  /** 小尺寸节点（音频）使用紧凑布局：只保留摘要、复制和操作按钮 */
  compact?: boolean
  /** 覆盖在节点主体区，供有历史结果或文本节点查看详情 */
  overlay?: boolean
  onClose?: () => void
  onCheck: () => void
  onRetry: () => void
}

const SMALL_BUTTON =
  'nodrag nopan !h-6 shrink-0 !rounded-md !px-2 !text-[11px] !font-normal'

export function NodeErrorPanel({
  title,
  error,
  detail,
  model,
  suggestion,
  onApplySuggestion,
  local,
  compact = false,
  overlay = false,
  onClose,
  onCheck,
  onRetry
}: NodeErrorPanelProps) {
  const { t } = useTranslation('canvas')
  const { t: tc } = useTranslation('common')
  const { t: te } = useTranslation('errors')
  const showToast = useUIStore((state) => state.showToast)
  // 旧节点可能把上游原文直接存成 error；渲染时补上翻译摘要，原文仍放详情区。
  const legacyStatus = /HTTP\s+(\d{3})/i.exec(error)?.[1]
  const legacyRawHttp = /^(?:接口请求失败（HTTP|HTTP)\s*\d{3}/i.test(error.trim())
  const displayError = (() => {
    if (!legacyRawHttp || !legacyStatus) return error
    if (legacyStatus === '400' || legacyStatus === '422') {
      return te('generation.invalidRequest')
    }
    if (legacyStatus === '401') return te('generation.invalidApiKey')
    if (legacyStatus === '402') return te('generation.quotaExceeded')
    if (legacyStatus === '403') return te('generation.forbidden')
    if (legacyStatus === '404') return te('generation.modelNotFound')
    if (legacyStatus === '429') return te('generation.rateLimited')
    if (/^5\d\d$/.test(legacyStatus)) return te('generation.serviceUnavailable')
    return error
  })()
  // 旧记录可能把上游原文同时写进摘要和详情，避免同一段文字显示两遍。
  const upstreamDetail =
    detail?.trim() && detail.trim() !== displayError.trim()
      ? detail.trim()
      : undefined

  const copyDetails = async (): Promise<void> => {
    const lines = [
      `CineLab ${t('node.generateFailed')}`,
      `${t('node.errorNode')}：${title}`,
      model ? `${t('node.errorModel')}：${model}` : '',
      `${t('node.errorReason')}：${displayError}`,
      upstreamDetail ? `${t('node.errorUpstream')}：\n${upstreamDetail}` : ''
    ].filter(Boolean)

    try {
      await window.api.clipboard.write(lines.join('\n'))
      showToast(t('node.errorCopied'))
    } catch {
      showToast(t('node.errorCopyFailed'), 'error')
    }
  }

  if (compact) {
    return overlay ? (
      <div className="nodrag nopan absolute inset-0 z-[7] flex flex-col bg-surface-raised p-1.5">
        <div className="flex shrink-0 items-center gap-1">
          <span className="line-clamp-1 min-w-0 flex-1 text-[10px] leading-[1.4] text-danger">
            {displayError}
          </span>
          <IconButton
            size="xs"
            label={tc('actions.copyDetails')}
            className="!text-fg-subtle hover:!text-fg"
            onClick={(event) => {
              event.stopPropagation()
              void copyDetails()
            }}
          >
            <Icon name="copy" size={10} />
          </IconButton>
          <IconButton
            size="xs"
            label={t('node.errorClose')}
            className="!text-fg-muted hover:!text-fg"
            onClick={(event) => {
              event.stopPropagation()
              onClose?.()
            }}
          >
            <Icon name="close" size={10} />
          </IconButton>
        </div>
        <pre className="nowheel mt-1 min-h-0 flex-1 overflow-auto rounded-md bg-canvas p-1 text-[10px] leading-[1.4] break-all whitespace-pre-wrap text-fg-subtle select-text">
          {upstreamDetail || t('node.errorNoDetail')}
        </pre>
      </div>
    ) : (
      <div className="nodrag nopan flex h-full w-full flex-col justify-between gap-0.5 p-1.5">
        <span className="line-clamp-2 min-w-0 text-[10.5px] leading-[1.35] text-danger">
          {displayError}
        </span>
        <div className="flex flex-col gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="none"
            className="nodrag nopan !h-[18px] self-start !rounded-md !bg-transparent !px-0 !text-[10px] !font-normal !text-fg-subtle hover:!text-fg"
            onClick={(event) => {
              event.stopPropagation()
              void copyDetails()
            }}
          >
            {t('node.errorCopyRaw')}
          </Button>
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="secondary"
              size="none"
              className={`${SMALL_BUTTON} cm-desktop-only !h-[22px] !px-1.5 !text-[10.5px]`}
              onClick={(event) => {
                event.stopPropagation()
                onCheck()
              }}
            >
              {local ? t('node.checkComponents') : t('node.checkModelConfig')}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="none"
              className={`${SMALL_BUTTON} !h-[22px] !px-1.5 !text-[10.5px]`}
              onClick={(event) => {
                event.stopPropagation()
                onRetry()
              }}
            >
              {t('node.regenerate')}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className={
        overlay
          ? 'nodrag nopan absolute inset-0 z-[7] flex flex-col bg-surface-raised p-2.5'
          : 'nodrag nopan flex h-full w-full flex-col p-3'
      }
    >
      <div className="flex shrink-0 items-start gap-1">
        <span className="line-clamp-3 min-w-0 flex-1 text-[11px] leading-[1.5] text-danger">
          {displayError}
        </span>
        {overlay && onClose ? (
          <IconButton
            size="xs"
            label={t('node.errorClose')}
            className="!text-fg-muted hover:!text-fg"
            onClick={(event) => {
              event.stopPropagation()
              onClose()
            }}
          >
            <Icon name="close" size={12} />
          </IconButton>
        ) : null}
      </div>

      {model ? (
        <div className="mt-0.5 shrink-0 truncate text-[10px] text-fg-subtle">
          {t('node.errorModel')}：{model}
        </div>
      ) : null}

      {suggestion ? (
        <div className="mt-1 flex shrink-0 items-start gap-1.5 rounded-md bg-surface-hover px-2 py-1">
          <span className="min-w-0 flex-1 text-[10px] leading-[1.5] text-fg-muted">
            {suggestion.text}
          </span>
          {suggestion.canApply && onApplySuggestion ? (
            <Button
              type="button"
              variant="secondary"
              size="none"
              className={`${SMALL_BUTTON} !h-[20px] !px-1.5 !text-[10px]`}
              onClick={(event) => {
                event.stopPropagation()
                onApplySuggestion()
              }}
            >
              {t('node.applySuggestion')}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-1.5 flex shrink-0 items-center justify-between gap-2">
        <span className="text-[10px] text-fg-subtle">
          {t('node.errorUpstream')}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="none"
          className={`${SMALL_BUTTON} !text-fg-subtle hover:!text-fg`}
          onClick={(event) => {
            event.stopPropagation()
            void copyDetails()
          }}
        >
          <Icon name="copy" size={11} />
          <span className="ml-1">{tc('actions.copyDetails')}</span>
        </Button>
      </div>

      <pre className="nowheel mt-1 min-h-0 flex-1 overflow-auto rounded-md bg-canvas p-2 text-[10px] leading-[1.5] break-all whitespace-pre-wrap text-fg-subtle select-text">
        {upstreamDetail || t('node.errorNoDetail')}
      </pre>

      <div className="mt-2 flex shrink-0 justify-end gap-1.5">
        <Button
          type="button"
          variant="secondary"
          size="none"
          className={`${SMALL_BUTTON} cm-desktop-only`}
          onClick={(event) => {
            event.stopPropagation()
            onCheck()
          }}
        >
          {local ? t('node.checkComponents') : t('node.checkModelConfig')}
        </Button>
        <Button
          type="button"
          variant="primary"
          size="none"
          className={SMALL_BUTTON}
          onClick={(event) => {
            event.stopPropagation()
            onRetry()
          }}
        >
          {t('node.regenerate')}
        </Button>
      </div>
    </div>
  )
}
