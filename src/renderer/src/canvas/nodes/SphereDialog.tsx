import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '../../i18n'

const so = i18n.getFixedT(null, 'canvas-overlays') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string
import type { ModelDef } from '@shared/provider-schema'
import { modelInputs } from '@shared/provider-schema'
import { Icon } from '../../components/Icon'
import { mobileWebText } from '../../lib/mobile-web'
import { useSettingsStore } from '../../stores/settings'
import {
  Button,
  DIALOG_PANEL,
  Dialog,
  IconButton,
  Input,
  Select
} from '../../components/ui'

interface SphereDialogProps {
  open: boolean
  mode: 'light' | 'camera'
  busy: boolean
  onClose: () => void
  onConfirm: (prompt: string, modelKey: string, model: ModelDef) => void
}

const CENTER = 120
const RADIUS = 100
const DEG = Math.PI / 180

const AZIMUTH_KEYS = [
  'sphere.front',
  'sphere.rightFront',
  'sphere.right',
  'sphere.rightBack',
  'sphere.back',
  'sphere.leftBack',
  'sphere.left',
  'sphere.leftFront'
] as const

function azimuthLabel(angle: number): string {
  const normalized = ((angle % 360) + 360) % 360
  return so(AZIMUTH_KEYS[Math.round(normalized / 45) % 8] ?? 'sphere.front')
}

function elevationLabel(angle: number): string {
  if (angle > 25) return so('sphere.highLight')
  if (angle < -25) return so('sphere.lowLight')
  return so('sphere.flatLight')
}

function cameraElevationLabel(angle: number): string {
  if (angle > 25) return so('sphere.highCamera')
  if (angle < -25) return so('sphere.lowCamera')
  return so('sphere.flatCamera')
}

export function SphereDialog({
  open,
  mode,
  busy,
  onClose,
  onConfirm
}: SphereDialogProps) {
  const { t } = useTranslation('canvas-overlays')
  const providers = useSettingsStore((state) => state.providers)
  const openSettings = useSettingsStore((state) => state.openPanel)

  const models = useMemo(() => {
    return providers
      .flatMap((provider) =>
        provider.models
          .filter(
            (model) =>
              model.capability === 'image.i2i' ||
              model.capability === 'image.t2i'
          )
          .map((model) => ({
            key: `${provider.id}/${model.id}`,
            providerName: provider.name,
            model
          }))
      )
      .sort((a, b) => {
        const rank = (item: { model: ModelDef }): number =>
          (modelInputs(item.model).includes('image') ? 0 : 10) +
          (item.model.capability === 'image.i2i' ? 0 : 1)
        return rank(a) - rank(b)
      })
  }, [providers])

  const firstModelKey =
    models.find((item) => modelInputs(item.model).includes('image'))?.key ??
    models[0]?.key ??
    ''

  const [azimuth, setAzimuth] = useState(45)
  const [elevation, setElevation] = useState(30)
  const [brightness, setBrightness] = useState(70)
  const [temperature, setTemperature] = useState<'warm' | 'neutral' | 'cool'>(
    'neutral'
  )
  const [shotSize, setShotSize] = useState<'close' | 'medium' | 'wide'>(
    'medium'
  )
  const [modelKey, setModelKey] = useState(firstModelKey)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!open) return
    setAzimuth(45)
    setElevation(30)
    setModelKey(firstModelKey)
  }, [open, firstModelKey])

  if (!open) return null

  const updateFromPointer = (
    clientX: number,
    clientY: number,
    rect: DOMRect
  ): void => {
    const nx = (clientX - rect.left - rect.width / 2) / (rect.width / 2)
    const ny = (clientY - rect.top - rect.height / 2) / (rect.height / 2)
    const length = Math.hypot(nx, ny)
    const x = length > 1 ? nx / length : nx
    const y = length > 1 ? ny / length : ny
    const depth = Math.sqrt(Math.max(0, 1 - x * x - y * y))

    setAzimuth(Math.atan2(x, depth) / DEG)
    setElevation(-Math.asin(Math.max(-1, Math.min(1, y))) / DEG)
  }

  const point = {
    x: CENTER + Math.cos(elevation * DEG) * Math.sin(azimuth * DEG) * RADIUS,
    y: CENTER - Math.sin(elevation * DEG) * RADIUS
  }

  const temperatureLabel =
    temperature === 'warm'
      ? t('sphere.warm')
      : temperature === 'cool'
        ? t('sphere.cool')
        : t('sphere.neutral')
  const shotLabel =
    shotSize === 'close'
      ? so('sphere.closeShot')
      : shotSize === 'wide'
        ? so('sphere.wide')
        : so('sphere.medium')

  const prompt =
    mode === 'light'
      ? `保持画面内容、人物身份、服装和构图不变，只重新打光：主光水平方位${azimuthLabel(
          azimuth
        )}，${elevationLabel(elevation)}，亮度 ${brightness}%，${temperatureLabel}。形成自然的高光、阴影和轮廓光，皮肤质感真实，不要改变人物身份，不要文字、不要水印。`
      : `保持同一角色、服装、发型、场景、光线和画风不变，只改变机位：水平方位${azimuthLabel(
          azimuth
        )}，${cameraElevationLabel(elevation)}，景别${shotLabel}。输出单张画面，不要分屏、不要文字、不要水印。`

  const active = models.find((item) => item.key === modelKey)
  const activeSupportsImage = active
    ? modelInputs(active.model).includes('image')
    : false

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={busy ? () => {} : onClose}
      bare
      ariaLabel={
        mode === 'light' ? t('sphere.lightTitle') : t('sphere.cameraTitle')
      }
      overlayClassName="fixed inset-0 z-[240] flex items-center justify-center bg-overlay px-6 py-12 max-[720px]:px-3 max-[720px]:py-6"
      panelClassName={`w-[520px] max-w-full max-h-[calc(100dvh-48px)] ${DIALOG_PANEL}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[15px] font-semibold">
            {mode === 'light' ? t('sphere.lightTitle') : t('sphere.cameraTitle')}
          </div>
          <div className="mt-1 text-xs text-fg-subtle">
            {t('sphere.dragHint')}
          </div>
        </div>
        <IconButton
          label={t('sphere.close')}
          size="sm"
          className="disabled:!opacity-100"
          disabled={busy}
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </IconButton>
      </div>

      <div className="mt-2.5 flex flex-col items-center gap-2">
        <svg
          viewBox="0 0 240 240"
          className="h-[240px] w-[240px] cursor-grab touch-none active:cursor-grabbing"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            setDragging(true)
            updateFromPointer(
              event.clientX,
              event.clientY,
              event.currentTarget.getBoundingClientRect()
            )
          }}
          onPointerMove={(event) => {
            if (!dragging) return
            updateFromPointer(
              event.clientX,
              event.clientY,
              event.currentTarget.getBoundingClientRect()
            )
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
        >
          <defs>
            <radialGradient id="sphere-fill" cx="35%" cy="30%">
              <stop offset="0%" stopColor="var(--surface-hover)" />
              <stop offset="100%" stopColor="var(--canvas-bg)" />
            </radialGradient>
          </defs>
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="url(#sphere-fill)"
            stroke="var(--border-strong)"
          />
          <ellipse
            cx={CENTER}
            cy={CENTER}
            rx={RADIUS}
            ry={34}
            fill="none"
            stroke="var(--border)"
          />
          <ellipse
            cx={CENTER}
            cy={CENTER}
            rx={34}
            ry={RADIUS}
            fill="none"
            stroke="var(--border)"
          />
          <line
            x1={CENTER - RADIUS}
            y1={CENTER}
            x2={CENTER + RADIUS}
            y2={CENTER}
            stroke="var(--divider)"
          />
          <line
            x1={CENTER}
            y1={CENTER - RADIUS}
            x2={CENTER}
            y2={CENTER + RADIUS}
            stroke="var(--divider)"
          />
          <circle
            cx={point.x}
            cy={point.y}
            r="9"
            fill="var(--accent)"
            stroke="var(--surface)"
            strokeWidth="2"
          />
        </svg>

        <div className="text-xs text-fg-muted">
          {t('sphere.angles', {
          azimuth: Math.round(azimuth),
          elevation: Math.round(elevation)
        })}
        </div>
      </div>

      {mode === 'light' ? (
        <div className="mt-3 flex flex-col gap-2.5">
          <label className="flex flex-col gap-1.5 text-xs text-fg-muted">
            <span>{t('sphere.brightness', { percent: brightness })}</span>
            <Input
              type="range"
              min="10"
              max="100"
              value={brightness}
              onChange={(event) => setBrightness(Number(event.target.value))}
              className="w-full accent-pick-bar !h-6 !border-0 !bg-transparent !px-0"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['warm', t('sphere.warm')],
                ['neutral', t('sphere.neutral')],
                ['cool', t('sphere.cool')]
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                variant="secondary"
                size="none"
                className="h-7 !rounded-md bg-surface-hover px-3 text-xs data-[active]:border-border-selected data-[active]:bg-surface-raised data-[active]:text-fg"
                data-active={temperature === value ? '' : undefined}
                onClick={() => setTemperature(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['close', t('sphere.closeShot')],
                ['medium', t('sphere.medium')],
                ['wide', t('sphere.wide')]
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                type="button"
                variant="secondary"
                size="none"
                className="h-7 !rounded-md bg-surface-hover px-3 text-xs data-[active]:border-border-selected data-[active]:bg-surface-raised data-[active]:text-fg"
                data-active={shotSize === value ? '' : undefined}
                onClick={() => setShotSize(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {models.length === 0 ? (
        <div className="mt-4 flex flex-col gap-2 rounded-card border border-border bg-surface-hover p-[14px] text-xs text-fg-muted">
          <p>{t('sphere.noImageModel')}</p>
          <Button
            type="button"
            variant="primary"
            className="mt-1 self-start cm-desktop-only"
            onClick={() => {
              onClose()
              openSettings()
            }}
          >
            {t('sphere.openSettings')}
          </Button>
          <span className="cm-mobile-only text-[11px] leading-relaxed text-fg-subtle">
            {mobileWebText('settingsDesktopOnly')}
          </span>
        </div>
      ) : (
        <label className="flex flex-col gap-1.5 text-xs text-fg-muted">
          <span>{t('sphere.model')}</span>
          <Select
            value={modelKey}
            options={models.map((item) => ({
              value: item.key,
              label: `${item.providerName} · ${item.model.name}${
                modelInputs(item.model).includes('image')
                  ? ''
                  : t('sphere.noReference')
              }`,
              disabled: !modelInputs(item.model).includes('image')
            }))}
            onChange={(next) => setModelKey(next)}
            disabled={busy}
          />
        </label>
      )}

      <div className="mt-3 max-h-[88px] overflow-y-auto rounded-card border border-border bg-surface-hover p-2.5 text-[11px] leading-[1.6] text-fg-subtle">
        {prompt}
      </div>

      <div className="mt-4 flex justify-end gap-2 pt-3.5">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onClose}
        >
          {t('sphere.cancel')}
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={!active || !activeSupportsImage || busy}
          onClick={() => {
            if (!active || !activeSupportsImage) return
            onConfirm(prompt, modelKey, active.model)
          }}
        >
          {busy ? t('sphere.submitting') : t('sphere.generate')}
        </Button>
      </div>
    </Dialog>
  )
}
