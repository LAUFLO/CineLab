import { useEffect, useState } from 'react'
import type { MobileCanvasPush, MobileMediaItem } from '@shared/mobile-schema'
import { mobileApi } from './api'

export interface RemotePanelProps {
  state: MobileCanvasPush | null
}

/** 面板页：导演台预演与剪辑成片只读结果（节点编辑在画布页抽屉完成） */

function PanelVideoCard({ id, title }: { id: string; title: string }) {
  const [playing, setPlaying] = useState(false)
  const base = `/api/media/${encodeURIComponent(id)}`
  if (!playing) {
    return (
      <img
        alt={title}
        loading="lazy"
        onClick={() => setPlaying(true)}
        style={{ width: '100%', borderRadius: 8, background: 'var(--media-bg)', cursor: 'pointer' }}
        src={`${base}/thumb`}
      />
    )
  }
  return (
    <video
      controls
      playsInline
      autoPlay
      preload="metadata"
      style={{ width: '100%', borderRadius: 8, background: 'var(--media-bg)' }}
      src={`${base}/preview?transcode=1`}
    />
  )
}
export function RemotePanel({ state }: RemotePanelProps) {
  const [mediaItems, setMediaItems] = useState<MobileMediaItem[]>([])
  const [errorText, setErrorText] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setErrorText(null)
    void mobileApi
      .fetchJson<MobileMediaItem[]>('/api/media')
      .then((items) => {
        if (alive) setMediaItems(items)
      })
      .catch((error) => {
        if (alive) setErrorText(error instanceof Error ? error.message : String(error))
      })
    return () => {
      alive = false
    }
  }, [state?.updatedAt])

  return (
    <div style={{ padding: 12, overflowY: 'auto', flex: 1, minHeight: 0 }}>
      <h3 style={{ margin: '4px 0 10px', fontSize: 15, color: 'var(--text-1)' }}>成片与预演</h3>
      {errorText ? (
        <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errorText}</p>
      ) : null}
      {mediaItems.length === 0 && !errorText ? (
        <p style={{ color: 'var(--text-2)', fontSize: 13 }}>暂无媒体结果</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {mediaItems.map((item) => (
            <div
              key={item.id}
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 10
              }}
            >
              <div style={{ fontSize: 13, marginBottom: 6, color: 'var(--text-1)' }}>
                {item.title}
              </div>
              {item.kind === 'video' ? (
                <PanelVideoCard id={item.id} title={item.title} />
              ) : (
                <img
                  alt={item.title}
                  style={{ width: '100%', borderRadius: 8 }}
                  src={`/api/media/${encodeURIComponent(item.id)}/file`}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}