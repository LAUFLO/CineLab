import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, Input, Select, Textarea } from '../components/ui'
import { useUIStore } from '../stores/ui'
import { runScriptFilm } from './script-film'

const RATIOS = [
  { value: '16:9', width: 1920, height: 1080 },
  { value: '9:16', width: 1080, height: 1920 },
  { value: '1:1', width: 1080, height: 1080 },
  { value: '4:3', width: 1440, height: 1080 }
]

export function ScriptFilmDialog({
  open,
  onClose
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation('studio')
  const showToast = useUIStore((state) => state.showToast)
  const [text, setText] = useState('')
  const [modelKey, setModelKey] = useState('')
  const [models, setModels] = useState<Array<{ key: string; label: string }>>([])
  const [useLinkedVisuals, setUseLinkedVisuals] = useState(true)
  const [allowFallback, setAllowFallback] = useState(true)
  const [ratio, setRatio] = useState('16:9')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ current: number; total: number; stage: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setError(null)
    setProgress(null)
    void window.api.agent
      .models()
      .then((list) => {
        if (cancelled) return
        const tts = list
          .filter(
            (model) =>
              model.output === 'audio' &&
              (model.capability === undefined || model.capability === 'audio.tts')
          )
          .map((model) => ({
            key: `${model.providerId}/${model.modelId}`,
            label: model.providerName ? `${model.name} · ${model.providerName}` : model.name
          }))
        setModels(tts)
        setModelKey((current) => current || tts[0]?.key || '')
      })
      .catch(() => {
        if (!cancelled) setModels([])
      })
    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    if (!open && abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
      setBusy(false)
    }
  }, [open])

  const submit = async (): Promise<void> => {
    if (busy || !text.trim()) return
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setError(null)
    setProgress(null)
    const selectedRatio = RATIOS.find((item) => item.value === ratio) ?? RATIOS[0]
    try {
      const result = await runScriptFilm({
        text,
        ttsModelKey: modelKey || null,
        useLinkedVisuals,
        allowFallback,
        width: selectedRatio.width,
        height: selectedRatio.height,
        fps: 30,
        signal: controller.signal,
        onProgress: setProgress
      })
      showToast(
        t('scriptFilm.done', {
          segments: result.segmentCount,
          clips: result.subtitleCount + result.audioCount + result.visualCount
        })
      )
      if (result.fallbackUsed) showToast(t('scriptFilm.fallbackUsed'))
      setText('')
      onClose()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (message !== '已取消') {
        setError(message)
        showToast(message, 'error')
      }
    } finally {
      abortRef.current = null
      setBusy(false)
      setProgress(null)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (busy) abortRef.current?.abort()
        else onClose()
      }}
      title={t('scriptFilm.title')}
      description={t('scriptFilm.description')}
      size="lg"
      closeOnOverlayClick={!busy}
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              if (busy) abortRef.current?.abort()
              else onClose()
            }}
          >
            {busy ? t('scriptFilm.cancelRunning') : t('scriptFilm.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={busy || !text.trim()}
            onClick={() => void submit()}
          >
            {busy ? t('scriptFilm.running') : t('scriptFilm.start')}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-fg-muted">{t('scriptFilm.scriptLabel')}</span>
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={8}
            disabled={busy}
            placeholder={t('scriptFilm.scriptPlaceholder')}
            className="!min-h-[160px] resize-y !rounded-md !bg-surface-raised !px-2 !py-1.5 !text-xs leading-relaxed"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-fg-muted">{t('scriptFilm.voiceModel')}</span>
            <Select
              value={modelKey}
              disabled={busy}
              options={[
                { value: '', label: t('scriptFilm.noVoice') },
                ...models.map((model) => ({ value: model.key, label: model.label }))
              ]}
              onChange={setModelKey}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-fg-muted">{t('scriptFilm.ratio')}</span>
            <Select
              value={ratio}
              disabled={busy}
              options={RATIOS.map((item) => ({ value: item.value, label: item.value }))}
              onChange={setRatio}
            />
          </label>
        </div>
        <div className="flex flex-col gap-2 rounded-card bg-surface-raised p-2.5">
          <label className="inline-flex items-center gap-2 text-xs text-fg-muted">
            <Input
              type="checkbox"
              className="!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar"
              checked={useLinkedVisuals}
              disabled={busy}
              onChange={(event) => setUseLinkedVisuals(event.target.checked)}
            />
            {t('scriptFilm.useLinkedVisuals')}
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-fg-muted">
            <Input
              type="checkbox"
              className="!h-[13px] !w-[13px] !rounded-none !border-0 !bg-transparent !p-0 accent-pick-bar"
              checked={allowFallback}
              disabled={busy}
              onChange={(event) => setAllowFallback(event.target.checked)}
            />
            {t('scriptFilm.allowFallback')}
          </label>
          <small className="text-[10px] leading-snug text-fg-subtle">
            {t('scriptFilm.hint')}
          </small>
        </div>
        {models.length === 0 ? (
          <div className="rounded-card border border-border bg-surface px-2.5 py-2 text-xs text-fg-subtle">
            {t('scriptFilm.noTtsModels')}
          </div>
        ) : null}
        {progress ? (
          <div className="rounded-card border border-border bg-surface px-2.5 py-2 text-xs text-fg-muted">
            {t('scriptFilm.progress', {
              stage: progress.stage,
              current: progress.current,
              total: progress.total
            })}
          </div>
        ) : null}
        {error ? (
          <div className="rounded-card border border-[color-mix(in_srgb,var(--danger)_30%,var(--border))] bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2.5 py-2 text-xs text-danger">
            {error}
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}
