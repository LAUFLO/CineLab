import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import type { ComponentStatus } from '@shared/components'
import { Button, Select } from '../../components/ui'
import { mobileWebText } from '../../lib/mobile-web'
import { useSettingsStore } from '../../stores/settings'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import { executeNodeOperation } from './node-operation-runner'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'

interface InlineMotionEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

type Quality = 'fast' | 'standard' | 'long'

const QUALITY_OPTIONS = [
  { value: 'fast', labelKey: 'motion.qualityFast' },
  { value: 'standard', labelKey: 'motion.qualityStandard' },
  { value: 'long', labelKey: 'motion.qualityLong' }
] as const

const FPS_OPTIONS = [
  { value: 'source', labelKey: 'motion.fpsSource' },
  { value: '24', labelKey: 'motion.fps24' }
] as const

export function InlineMotionEditor({
  editor,
  current,
  rect
}: InlineMotionEditorProps) {
  const { t } = useTranslation('canvas-overlays')
  const showToast = useUIStore((state) => state.showToast)
  const close = useUIStore((state) => state.closeInlineEditor)
  const openSettings = useSettingsStore((state) => state.openPanel)
  const [quality, setQuality] = useState<Quality>('fast')
  const [fpsMode, setFpsMode] = useState<'source' | '24'>('source')
  const [components, setComponents] = useState<ComponentStatus[] | null>(null)
  const [checking, setChecking] = useState(true)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void window.api.components
      .status()
      .then((status) => {
        if (alive) setComponents(status)
      })
      .catch(() => {
        if (alive) setComponents([])
      })
      .finally(() => {
        if (alive) setChecking(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const runtime = components?.find((item) => item.kind === 'depth-runtime')
  const model = components?.find((item) => item.kind === 'depth-model')
  const installed =
    runtime?.state === 'installed' && model?.state === 'installed'
  const duration = current.duration ?? 0
  const maxSeconds = quality === 'long' ? 30 : 15
  const tooLong = duration > maxSeconds
  const estimatedFrames = Math.round(duration * (fpsMode === '24' ? 24 : 24))
  const estimatedMinutes = Math.max(1, Math.round((estimatedFrames * 1.4) / 60))
  const qualityOptions = QUALITY_OPTIONS.map((item) => ({
    value: item.value,
    label: t(item.labelKey)
  }))

  const submit = async (): Promise<void> => {
    if (running || !installed || tooLong) return
    setError(null)
    setRunning(true)
    try {
      const result = await executeNodeOperation(
        {
          nodeId: editor.nodeId,
          operationId: 'motion-capture',
          params: {
            quality,
            fps: fpsMode === '24' ? 24 : 0
          }
        },
        {
          effect: (effect) => {
            if (effect.type === 'settings') {
              setError(effect.message)
            }
          },
          toast: (message, tone) => {
            if (tone === 'error') setError(message)
          },
          setRunning
        }
      )
      if (!result.ok) {
        setError(result.error ?? t('common.startFailed'))
        return
      }
      showToast(t('motion.started'))
      close()
    } finally {
      setRunning(false)
    }
  }

  return (
    <NodeEditOverlayShell
      open
      nodeId={editor.nodeId}
      rect={rect}
      mode="motion"
      title={t('motion.title')}
      icon="video"
      onClose={close}
      panelWidth={Math.min(440, Math.max(360, rect.width))}
      panelHeight={320}
      panelClassName="flex flex-col gap-2.5"
      overlay={<div className="absolute inset-0" />}
      panel={
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="text-[12px] font-medium">{t('motion.title')}</div>
            <div className="text-[11px] text-fg-subtle">
              {t('motion.sourceDuration', { seconds: duration.toFixed(1) })}
            </div>
          </div>

          {checking ? (
            <div className="text-[11px] text-fg-subtle">
              {t('motion.checking')}
            </div>
          ) : installed ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--success)_12%,transparent)] px-2 py-1.5 text-[11px] text-success">
              {t('motion.installed')}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1.5">
              <div className="text-[11px] leading-[1.5] text-fg-muted">
                {t('motion.needComponents')}
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="cm-desktop-only"
                onClick={() => openSettings('components')}
              >
                {t('motion.install')}
              </Button>
              <span className="text-[11px] text-fg-subtle cm-mobile-only">
                {mobileWebText('settingsDesktopOnly')}
              </span>
            </div>
          )}

          <Select
            size="sm"
            value={quality}
            options={qualityOptions}
            onChange={(value) => setQuality(value as Quality)}
            className="w-full"
            menuWidth="trigger"
            ariaLabel={t('motion.qualityAria')}
            disabled={running}
          />

          <div className="flex items-center gap-1">
            {FPS_OPTIONS.map((entry) => (
              <Button
                key={entry.value}
                type="button"
                variant={fpsMode === entry.value ? 'secondary' : 'ghost'}
                size="none"
                className="!h-7 !rounded-md !px-2 !text-[11px] !font-normal"
                disabled={running}
                onClick={() => setFpsMode(entry.value)}
              >
                {t(entry.labelKey)}
              </Button>
            ))}
            <span className="ml-auto text-[10.5px] text-fg-subtle">
              {t('motion.estimate', {
                frames: estimatedFrames,
                minutes: estimatedMinutes
              })}
            </span>
          </div>

          {tooLong ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {t('motion.tooLong', { seconds: maxSeconds })}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <div className="text-[10.5px] text-fg-subtle">
              {t('common.localOnly')}
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={close}
                disabled={running}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void submit()}
                disabled={running || checking || !installed || tooLong}
              >
                {running ? t('motion.starting') : t('motion.start')}
              </Button>
            </div>
          </div>
        </>
      }
    />
  )
}
