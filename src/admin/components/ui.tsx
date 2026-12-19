import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode
} from 'react'
import { useI18n } from '../i18n'
import { pageCount } from '../model'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'xs'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { className = '', variant = 'secondary', size = 'md', type = 'button', ...props },
    ref
  ) {
    return (
      <button
        ref={ref}
        type={type}
        className={`adm-btn adm-btn-${variant} adm-btn-${size} ${className}`.trim()}
        {...props}
      />
    )
  }
)

/** 管理端侧栏导航按钮：保留原生 button 语义但不套用 .adm-btn 按钮外观。 */
export function NavButton({
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={className} {...props} />
}

/** 隐藏的原生文件选择框：由可见 Button 触发，统一收口在管理端组件层。 */
export const FileInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function FileInput({ className = '', ...props }, ref) {
  return <input ref={ref} type="file" hidden className={className} {...props} />
})

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className = '', invalid, ...props },
  ref
) {
  return (
    <input
      ref={ref}
      className={`adm-input ${invalid ? 'adm-input-invalid' : ''} ${className}`.trim()}
      {...props}
    />
  )
})

export interface SelectProps {
  options: Array<{ value: string; label: string }>
  value?: string
  disabled?: boolean
  className?: string
  style?: CSSProperties
  'aria-label'?: string
  onChange?: (event: {
    target: { value: string }
    currentTarget: { value: string }
  }) => void
}

/** 自绘下拉：替代原生 select（原生菜单样式不可控、选中项为系统深灰块）。 */
export function Select({
  options,
  value: valueProp,
  disabled,
  className = '',
  onChange,
  ...rest
}: SelectProps) {
  const [open, setOpen] = useState(false)
  const [dropUp, setDropUp] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const selected = options.find((option) => option.value === valueProp)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const choose = (nextValue: string): void => {
    setOpen(false)
    if (nextValue === valueProp) return
    onChange?.({
      target: { value: nextValue },
      currentTarget: { value: nextValue }
    } as ChangeEvent<HTMLSelectElement>)
  }

  return (
    <div ref={wrapRef} className={`adm-select-wrap ${className}`.trim()} {...rest}>
      <button
        ref={triggerRef}
        type="button"
        className="adm-select adm-select-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!open && triggerRef.current) {
            const rect = triggerRef.current.getBoundingClientRect()
            const spaceBelow = window.innerHeight - rect.bottom
            setDropUp(spaceBelow < 300)
          }
          setOpen((current) => !current)
        }}
      >
        <span className="adm-select-label">{selected?.label ?? ''}</span>
        <span className="adm-select-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div
          className={`adm-select-menu${dropUp ? ' adm-select-menu-up' : ''}`}
          role="listbox"
        >
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === valueProp}
              className={`adm-select-option${
                option.value === valueProp ? ' adm-select-option-selected' : ''
              }`}
              onClick={() => choose(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor
}: {
  label: string
  hint?: string
  error?: string
  children: ReactNode
  htmlFor?: string
}) {
  return (
    <label className="adm-field" htmlFor={htmlFor}>
      <span className="adm-field-label">{label}</span>
      {children}
      {hint ? <span className="adm-field-hint">{hint}</span> : null}
      {error ? <span className="adm-field-error">{error}</span> : null}
    </label>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  disabled
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: ReactNode
  disabled?: boolean
}) {
  return (
    <label className={`adm-switch ${disabled ? 'adm-switch-disabled' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="adm-switch-track" aria-hidden="true">
        <span className="adm-switch-knob" />
      </span>
      <span>{label}</span>
    </label>
  )
}

export function Card({
  children,
  className = ''
}: {
  children: ReactNode
  className?: string
}) {
  return <section className={`adm-card ${className}`.trim()}>{children}</section>
}

export function PageHeader({
  title,
  description,
  actions
}: {
  title: string
  description?: string
  actions?: ReactNode
}) {
  return (
    <header className="adm-page-header">
      <div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="adm-page-actions">{actions}</div> : null}
    </header>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <Input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
    />
  )
}

export function Badge({
  children,
  tone = 'neutral'
}: {
  children: ReactNode
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
}) {
  return <span className={`adm-badge adm-badge-${tone}`}>{children}</span>
}

export function Progress({
  percent,
  tone = 'accent'
}: {
  percent: number
  tone?: 'accent' | 'warning' | 'danger'
}) {
  const value = Math.max(0, Math.min(100, percent))
  return (
    <div className="adm-progress" role="progressbar" aria-valuenow={value}>
      <div
        className={`adm-progress-fill adm-progress-${tone}`}
        style={{ width: `${value}%` }}
      />
    </div>
  )
}

export function LoadingState() {
  const { t } = useI18n()
  return (
    <div className="adm-state" role="status">
      <span className="adm-spinner" aria-hidden="true" />
      {t('common.loading')}
    </div>
  )
}

export function EmptyState({ message }: { message?: string }) {
  const { t } = useI18n()
  return <div className="adm-state">{message ?? t('common.empty')}</div>
}

export function ErrorState({
  message,
  onRetry
}: {
  message: string
  onRetry: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="adm-state adm-state-error">
      <div>{message}</div>
      <Button size="sm" onClick={onRetry}>
        {t('common.retry')}
      </Button>
    </div>
  )
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange
}: {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
}) {
  const { t } = useI18n()
  const pages = pageCount(total, pageSize)
  return (
    <div className="adm-pagination">
      <span>{t('common.total', { count: total })}</span>
      <span>{t('common.page', { page, pages })}</span>
      <Button
        size="xs"
        variant="ghost"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        {t('common.prev')}
      </Button>
      <Button
        size="xs"
        variant="ghost"
        disabled={page >= pages}
        onClick={() => onPageChange(page + 1)}
      >
        {t('common.next')}
      </Button>
    </div>
  )
}

export function StatCard({
  label,
  value,
  hint,
  percent
}: {
  label: string
  value: string
  hint?: string
  percent?: number
}) {
  return (
    <div className="adm-stat">
      <span className="adm-stat-label">{label}</span>
      <strong className="adm-stat-value">{value}</strong>
      {percent !== undefined ? <Progress percent={percent} /> : null}
      {hint ? <span className="adm-stat-hint">{hint}</span> : null}
    </div>
  )
}
