import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MediaTask } from '@shared/team-schema'
import { Button, Dialog, Input } from '../components/ui'
import { useUIStore } from '../stores/ui'

interface TeamMediaDialogProps {
  open: boolean
  serverId: string
  projectId: string
  projectName: string
  onClose: () => void
}

const ACTIVE: MediaTask['status'][] = ['queued', 'running']

export function TeamMediaDialog({
  open,
  serverId,
  projectId,
  projectName,
  onClose
}: TeamMediaDialogProps) {
  const { t } = useTranslation()
  const showToast = useUIStore((state) => state.showToast)
  const [assetPath, setAssetPath] = useState('assets/')
  const [time, setTime] = useState('0')
  const [start, setStart] = useState('0')
  const [duration, setDuration] = useState('')
  const [timelineId, setTimelineId] = useState('')
  const [busy, setBusy] = useState('')
  const [task, setTask] = useState<MediaTask | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const downloaded = useRef<string | null>(null)

  useEffect(() => {
    if (!open) {
      setBusy('')
      setTask(null)
      setCancelling(false)
      downloaded.current = null
    }
  }, [open])

  useEffect(() => {
    if (!task || !ACTIVE.includes(task.status)) return
    let disposed = false
    const poll = async (): Promise<void> => {
      try {
        const next = await window.api.team.getMediaTask(serverId, task.id)
        if (disposed) return
        setTask(next)
        if (next.status === 'done' && downloaded.current !== next.id) {
          downloaded.current = next.id
          const result = await window.api.team.downloadMediaTask(
            serverId,
            next.id
          )
          if (disposed) return
          setBusy('')
          if (result.ok) {
            showToast(t('teamMedia.saved', { path: result.path ?? '' }))
            onClose()
          } else if (!result.canceled) {
            showToast(result.error ?? t('teamMedia.failed'), 'error')
          }
        } else if (next.status === 'failed') {
          setBusy('')
          showToast(next.error ?? t('teamMedia.failed'), 'error')
        } else if (next.status === 'cancelled') {
          setBusy('')
          showToast(t('teamMedia.cancelled'))
        }
      } catch (error) {
        setBusy('')
        showToast(String((error as Error).message), 'error')
      }
    }
    void poll()
    const timer = setInterval(() => void poll(), 500)
    return () => {
      disposed = true
      clearInterval(timer)
    }
  }, [task?.id, task?.status, serverId, showToast, t, onClose])

  const run = async (
    kind: 'frame' | 'transcode' | 'render' | 'transcribe' | 'matte',
    matteKind?: 'image' | 'video'
  ): Promise<void> => {
    if (kind !== 'render' && !assetPath.trim()) return
    if (kind === 'render' && !timelineId.trim()) return
    if (kind === 'matte' && !matteKind) return
    if (busy) return
    setBusy(kind)
    try {
      const created = await window.api.team.createMediaTask(
        serverId,
        projectId,
        kind === 'render'
          ? { kind, timelineId: timelineId.trim() }
          : {
              kind,
              path: assetPath.trim(),
              ...(kind === 'matte' ? { matteKind } : {}),
              ...(kind === 'frame'
                ? { time: Number(time) || 0 }
                : {
                    start: Number(start) || 0,
                    ...(duration.trim() ? { duration: Number(duration) } : {})
                  })
            }
      )
      setTask(created)
    } catch (error) {
      setBusy('')
      showToast(String((error as Error).message), 'error')
    }
  }

  const cancel = async (): Promise<void> => {
    if (!task || cancelling) return
    setCancelling(true)
    try {
      setTask(await window.api.team.cancelMediaTask(serverId, task.id))
    } catch (error) {
      showToast(String((error as Error).message), 'error')
    } finally {
      setCancelling(false)
    }
  }

  const active = task && ACTIVE.includes(task.status)

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={onClose}
      title={t('teamMedia.title', { name: projectName })}
      description={t('teamMedia.description')}
      size="md"
    >
      <div className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-xs text-fg-muted">
            {t('teamMedia.path')}
          </span>
          <Input
            value={assetPath}
            placeholder="assets/video.mp4"
            onChange={(event) => setAssetPath(event.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs text-fg-muted">
            {t('teamMedia.timelineId')}
          </span>
          <Input
            value={timelineId}
            placeholder={t('teamMedia.timelineHint')}
            onChange={(event) => setTimelineId(event.target.value)}
          />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs text-fg-muted">
              {t('teamMedia.frameTime')}
            </span>
            <Input
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-fg-muted">
              {t('teamMedia.start')}
            </span>
            <Input
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-fg-muted">
              {t('teamMedia.duration')}
            </span>
            <Input
              value={duration}
              placeholder={t('teamMedia.durationHint')}
              onChange={(event) => setDuration(event.target.value)}
            />
          </label>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            disabled={!assetPath.trim() || Boolean(busy)}
            onClick={() => void run('frame')}
          >
            {busy === 'frame' ? t('teamMedia.working') : t('teamMedia.frame')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!assetPath.trim() || Boolean(busy)}
            onClick={() => void run('transcode')}
          >
            {busy === 'transcode'
              ? t('teamMedia.working')
              : t('teamMedia.transcode')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!assetPath.trim() || Boolean(busy)}
            onClick={() => void run('transcribe')}
          >
            {busy === 'transcribe'
              ? t('teamMedia.working')
              : t('teamMedia.transcribe')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!assetPath.trim() || Boolean(busy)}
            onClick={() => void run('matte', 'image')}
          >
            {busy === 'matte'
              ? t('teamMedia.working')
              : t('teamMedia.matteImage')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!assetPath.trim() || Boolean(busy)}
            onClick={() => void run('matte', 'video')}
          >
            {busy === 'matte'
              ? t('teamMedia.working')
              : t('teamMedia.matteVideo')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={!timelineId.trim() || Boolean(busy)}
            onClick={() => void run('render')}
          >
            {busy === 'render'
              ? t('teamMedia.working')
              : t('teamMedia.render')}
          </Button>
        </div>
        {task ? (
          <div className="rounded-card border border-border bg-surface px-3 py-2">
            <div className="flex items-center gap-2 text-[11px] text-fg-subtle">
              <span>
                {t(`teamMedia.status_${task.status}`)} · {task.progress}%
              </span>
              {active ? (
                <Button
                  size="xs"
                  variant="ghost"
                  className="ml-auto"
                  disabled={cancelling}
                  onClick={() => void cancel()}
                >
                  {cancelling ? t('teamMedia.cancelling') : t('teamMedia.cancel')}
                </Button>
              ) : null}
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-hover">
              <div
                className="h-full bg-accent transition-[width]"
                style={{ width: `${task.progress}%` }}
              />
            </div>
            {task.error ? (
              <div className="mt-1 break-all text-[10.5px] text-danger">
                {task.error}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}
