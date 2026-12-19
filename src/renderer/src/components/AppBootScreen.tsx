import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import appIcon from '../assets/app-icon.png'
import { translateError } from '../i18n/translate-error'
import { isMobileWeb } from '../lib/mobile-web'
import { BrandWordmark } from './Brand'
import { Button } from './ui'

/** 超过 8s 提示网络较慢并给出出口；超过 30s 停止进度动画并提示超时 */
const SLOW_AFTER_MS = 8000
const TIMEOUT_AFTER_MS = 30000

type WaitStage = 'normal' | 'slow' | 'timeout'

export interface AppBootScreenProps {
  mode: 'loading' | 'error'
  error?: string | null
  onRetry: () => void
  onBack: () => void
}

const AMBIENT_STYLE: CSSProperties = {
  background:
    'radial-gradient(58% 50% at 50% 46%, var(--boot-halo) 0%, transparent 68%), radial-gradient(44% 40% at 58% 44%, var(--boot-halo-2) 0%, transparent 72%)'
}

const DOTS_STYLE: CSSProperties = {
  backgroundImage: 'radial-gradient(var(--boot-dot) 1px, transparent 1.15px)',
  backgroundSize: '18px 18px'
}

const DOTS_FADE_STYLE: CSSProperties = {
  background:
    'radial-gradient(74% 68% at 50% 46%, transparent 0%, color-mix(in srgb, var(--canvas-bg) 45%, transparent) 48%, var(--canvas-bg) 86%)'
}

/**
 * 启动加载页 / 打开失败页（桌面客户端与移动 Web 共用）。
 *
 * - loading：图标 + 字标 + 文案 + 不确定进度条；≥8s 慢网提示与「重试 / 返回项目中心」，≥30s 超时。
 * - error：图标 + 红色徽标 + 失败说明 + 错误详情卡片 + 重试 / 返回项目中心。
 * 装饰层与文案颜色全部走 tokens.css 的 --boot-* / 语义 token。
 */
export function AppBootScreen({
  mode,
  error,
  onRetry,
  onBack
}: AppBootScreenProps) {
  const { t } = useTranslation()
  const mobile = isMobileWeb()
  const [waitStage, setWaitStage] = useState<WaitStage>('normal')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (mode !== 'loading') return
    setWaitStage('normal')
    const slowTimer = window.setTimeout(
      () => setWaitStage('slow'),
      SLOW_AFTER_MS
    )
    const timeoutTimer = window.setTimeout(
      () => setWaitStage('timeout'),
      TIMEOUT_AFTER_MS
    )
    return () => {
      window.clearTimeout(slowTimer)
      window.clearTimeout(timeoutTimer)
    }
  }, [mode, attempt])

  const errorDetail = useMemo(
    () => (mode === 'error' && error ? translateError(error, t) : ''),
    [mode, error, t]
  )

  const handleRetry = (): void => {
    setAttempt((value) => value + 1)
    onRetry()
  }

  const timedOut = mode === 'loading' && waitStage === 'timeout'
  const showActions = mode === 'error' || waitStage !== 'normal'
  const errorMode = mode === 'error'

  const title = errorMode
    ? t('app.projectOpenFailed')
    : timedOut
      ? t('app.loadingTimeoutTitle')
      : t('app.openingProject')
  const subtitle = errorMode
    ? t('app.projectOpenHint')
    : timedOut
      ? t('app.loadingTimeoutHint')
      : waitStage === 'slow'
        ? t('app.loadingSlow')
        : t('app.openingHint')

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-canvas text-fg">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={AMBIENT_STYLE}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={DOTS_STYLE}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={DOTS_FADE_STYLE}
      />

      <div
        key={errorMode ? 'error' : 'loading'}
        className="relative z-10 flex animate-[boot-fade-in_200ms_ease-out] flex-col items-center px-4 pb-3 text-center [[data-mobile-web]_&]:-translate-y-1.5 [[data-mobile-web]_&]:px-3.5 [[data-mobile-web]_&]:pb-2.5"
      >
        <div className="relative flex size-16 shrink-0 items-center justify-center [[data-mobile-web]_&]:size-[46px]">
          <img
            src={appIcon}
            alt=""
            draggable={false}
            className="block size-full rounded-card [box-shadow:var(--boot-icon-shadow)]"
          />
          {errorMode ? (
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 grid size-[21px] place-items-center rounded-full bg-danger text-[12px] font-bold leading-none text-accent-text [box-shadow:0_0_0_2.5px_var(--canvas-bg)] [[data-mobile-web]_&]:-bottom-[3px] [[data-mobile-web]_&]:-right-[3px] [[data-mobile-web]_&]:size-[18px] [[data-mobile-web]_&]:text-[10.5px]"
            >
              !
            </span>
          ) : null}
        </div>

        <BrandWordmark
          height={mobile ? 22 : 30}
          className="mt-3.5 [[data-mobile-web]_&]:mt-3"
        />

        <div
          role={errorMode ? 'alert' : 'status'}
          aria-live={errorMode ? 'assertive' : 'polite'}
          className="mt-3 flex flex-col items-center gap-1 [[data-mobile-web]_&]:mt-2.5"
        >
          <div
            className={
              errorMode
                ? 'text-[15px] font-semibold leading-[1.35] text-fg [[data-mobile-web]_&]:text-sm'
                : 'text-sm font-medium leading-[1.35] tracking-[0.01em] text-fg-muted [[data-mobile-web]_&]:text-[13px]'
            }
          >
            {title}
          </div>
          <div
            className={
              errorMode
                ? 'max-w-[350px] text-xs leading-[1.65] text-fg-muted [[data-mobile-web]_&]:max-w-[172px] [[data-mobile-web]_&]:text-[10.5px]'
                : 'text-[11.5px] leading-[1.5] tracking-[0.01em] text-fg-subtle [[data-mobile-web]_&]:text-[10.5px]'
            }
          >
            {subtitle}
          </div>
        </div>

        {errorDetail ? (
          <div
            title={errorDetail}
            className="mt-3 w-full max-w-[330px] truncate rounded-md border border-[var(--boot-err-card-border)] bg-[var(--boot-err-card-bg)] px-2.5 py-1.5 text-left font-mono text-[10.5px] leading-[1.55] text-fg-subtle [[data-mobile-web]_&]:mt-[11px] [[data-mobile-web]_&]:max-w-[172px] [[data-mobile-web]_&]:px-2 [[data-mobile-web]_&]:py-[5px] [[data-mobile-web]_&]:text-[10px]"
          >
            {errorDetail}
          </div>
        ) : null}

        {errorMode ? null : (
          <div
            aria-hidden="true"
            className="relative mt-4 h-[3px] w-[168px] overflow-hidden rounded-full bg-[var(--boot-progress-track)] [[data-mobile-web]_&]:mt-[15px] [[data-mobile-web]_&]:w-[132px]"
          >
            <span
              className={
                timedOut
                  ? 'absolute inset-y-0 left-[12%] block w-[38%] animate-none rounded-full opacity-40 [background:linear-gradient(90deg,transparent,var(--accent)_24%,var(--boot-progress-end)_76%,transparent)]'
                  : 'absolute inset-y-0 left-[12%] block w-[38%] animate-[boot-progress-slide_1.6s_ease-in-out_infinite] rounded-full [background:linear-gradient(90deg,transparent,var(--accent)_24%,var(--boot-progress-end)_76%,transparent)] [box-shadow:0_0_10px_var(--boot-progress-glow)] motion-reduce:animate-none'
              }
            />
          </div>
        )}

        {showActions ? (
          <div className="mt-4 flex items-center justify-center gap-2 [[data-mobile-web]_&]:mt-3.5 [[data-mobile-web]_&]:grid [[data-mobile-web]_&]:w-[188px] [[data-mobile-web]_&]:grid-cols-2">
            <Button
              type="button"
              variant={errorMode || timedOut ? 'primary' : 'secondary'}
              size={mobile ? 'xs' : 'sm'}
              className="whitespace-nowrap"
              onClick={handleRetry}
            >
              {t('actions.retry')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size={mobile ? 'xs' : 'sm'}
              className="whitespace-nowrap"
              onClick={onBack}
            >
              {t('app.backToProjectCenter')}
            </Button>
          </div>
        ) : null}
      </div>

      {errorMode || timedOut ? null : (
        <div className="absolute inset-x-0 bottom-[calc(22px+env(safe-area-inset-bottom))] z-10 text-center text-[11px] tracking-[0.02em] text-fg-subtle [[data-mobile-web]_&]:bottom-[calc(16px+env(safe-area-inset-bottom))] [[data-mobile-web]_&]:text-[10px]">
          {t('app.openingFootHint')}
        </div>
      )}
    </div>
  )
}
