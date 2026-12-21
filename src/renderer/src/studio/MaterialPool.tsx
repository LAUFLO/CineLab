import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LibraryAsset } from '@shared/library-schema'
import type { SoundAsset } from '@shared/sound-schema'
import { createTrack, mainTrackId } from '@shared/timeline-schema'
import { Icon } from '../components/Icon'
import { assetUrl } from '../lib/asset-url'
import { getMediaThumbnail } from '../lib/media-thumb-cache'
import { useCanvasStore, nodeOutputs } from '../stores/canvas'
import { useStudioStore, type StudioTab } from '../stores/studio'
import { useTimelineStore } from '../stores/timeline'
import { useUIStore } from '../stores/ui'
import {
  assetToClip,
  formatDuration,
  poolFromLibrary,
  poolFromNodes,
  type PoolAsset
} from './assets'
import { uploadToStudio } from './nodes'
import { Button } from '../components/ui'

const TABS = [
  { id: 'linked', labelKey: 'material.tabLinked' },
  { id: 'library', labelKey: 'material.tabLibrary' },
  { id: 'sounds', labelKey: 'material.tabSounds' },
  { id: 'upload', labelKey: 'material.tabUpload' }
] as const satisfies readonly { id: StudioTab; labelKey: string }[]

/** 缩略图渐变按素材类型静态映射，Tailwind 需要完整类名才会生成 */
const THUMB_GRADIENT: Record<PoolAsset['kind'], string> = {
  video: '[background:var(--media-placeholder-video)]',
  image: '[background:var(--media-placeholder-image)]',
  audio: '[background:var(--media-placeholder-audio)]'
}

function AssetThumbnail({ asset }: { asset: PoolAsset }) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setSrc(null)
    if (asset.kind === 'image') {
      setSrc(assetUrl(asset.path, asset.scope))
      return
    }
    if (asset.kind !== 'video' && asset.kind !== 'audio') return
    void getMediaThumbnail({
      kind: asset.kind,
      path: asset.path,
      scope: asset.scope
    }).then((url) => {
      if (!cancelled && url) setSrc(url)
    })
    return () => {
      cancelled = true
    }
  }, [asset.id, asset.kind, asset.path, asset.scope])

  if (!src) return null
  return (
    <img
      className="absolute inset-0 h-full w-full bg-media-bg object-contain"
      src={src}
      alt=""
      onError={() => setSrc(null)}
    />
  )
}

export function MaterialPool() {
  const { t } = useTranslation('studio')
  const tab = useStudioStore((state) => state.tab)
  const setTab = useStudioStore((state) => state.setTab)
  const setScriptFilmOpen = useStudioStore((state) => state.setScriptFilmOpen)
  const studioNodeId = useStudioStore((state) => state.nodeId)
  const nodes = useCanvasStore((state) => state.nodes)
  const edges = useCanvasStore((state) => state.edges)
  const doc = useTimelineStore((state) => state.doc)
  const dispatch = useTimelineStore((state) => state.dispatch)
  const showToast = useUIStore((state) => state.showToast)
  const [libraryAssets, setLibraryAssets] = useState<LibraryAsset[]>([])
  const [sounds, setSounds] = useState<SoundAsset[]>([])
  const [importingSound, setImportingSound] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    if (tab !== 'library') return
    void window.api.library
      .listAllAssets()
      .then(setLibraryAssets)
      .catch(() => undefined)
  }, [tab])

  useEffect(() => {
    if (tab !== 'sounds') return
    void window.api.media
      .listSounds()
      .then(setSounds)
      .catch(() => undefined)
  }, [tab])

  const linkedNodes = useMemo(() => {
    if (!studioNodeId) return []
    const ids = new Set(
      edges
        .filter((edge) => edge.target === studioNodeId)
        .map((edge) => edge.source)
    )
    return nodes.filter((node) => ids.has(node.id))
  }, [nodes, edges, studioNodeId])

  const updateNodeIds = useMemo(() => {
    const result = new Set<string>()
    if (!doc) return result
    const nodeMap = new Map(nodes.map((entry) => [entry.id, entry]))

    for (const clip of doc.clips) {
      const media = clip.media
      if (!media?.nodeId || !media.outputId) continue
      const node = nodeMap.get(media.nodeId)
      if (!node || (node.type !== 'cine' && node.type !== 'film')) continue
      const latest = nodeOutputs(node)[0]
      if (
        latest &&
        (latest.id !== media.outputId || latest.path !== media.path)
      ) {
        result.add(media.nodeId)
      }
    }

    return result
  }, [doc, nodes])

  const assets = useMemo<PoolAsset[]>(() => {
    if (tab === 'linked') return poolFromNodes(linkedNodes)
    if (tab === 'library') return poolFromLibrary(libraryAssets)
    return []
  }, [tab, linkedNodes, libraryAssets])

  const addToMain = (asset: PoolAsset): void => {
    if (!doc) return
    const main = mainTrackId(doc)
    if (!main) return
    const end = doc.clips
      .filter((clip) => clip.trackId === main)
      .reduce((max, clip) => Math.max(max, clip.startMs + clip.durationMs), 0)
    dispatch({ op: 'addClip', clip: assetToClip(asset, main, end) })
  }

  const addSound = async (sound: SoundAsset): Promise<void> => {
    if (!doc || importingSound) return
    setImportingSound(sound.id)
    try {
      const imported = await window.api.media.importSound(sound.id)
      const state = useTimelineStore.getState()
      const current = state.doc
      if (!current) return

      let track = current.tracks.find((item) => item.kind === 'audio')
      if (!track) {
        track = createTrack('audio', t('titles.sfxTrack'))
        state.dispatch({ op: 'addTrack', track })
      }
      const end = current.clips
        .filter((clip) => clip.trackId === track.id)
        .reduce((max, clip) => Math.max(max, clip.startMs + clip.durationMs), 0)
      const asset: PoolAsset = {
        id: `sfx:${sound.id}`,
        name: imported.name,
        kind: 'audio',
        durationMs: imported.durationMs,
        path: imported.path,
        scope: 'project'
      }
      const clip = assetToClip(asset, track.id, end)
      state.dispatch({ op: 'addClip', clip })
      state.select([clip.id])
      showToast(t('material.soundAdded', { name: sound.name }))
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setImportingSound(null)
    }
  }

  const upload = async (): Promise<void> => {
    if (!studioNodeId || uploading) return
    setUploading(true)
    try {
      const count = await uploadToStudio(studioNodeId)
      if (count > 0) {
        setTab('linked')
        showToast(t('material.uploaded', { count }))
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setUploading(false)
    }
  }

  return (
    <aside className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-card border border-border bg-surface [grid-area:left]">
      <div className="flex shrink-0 gap-1 p-2">
        {TABS.map((item) => (
          <Button
            key={item.id}
            type="button"
            variant="ghost"
            size="xs"
            className={`min-w-0 flex-1 !justify-center !font-normal ${
              tab === item.id
                ? '!bg-[var(--ctl-selected-bg)] !font-semibold !text-accent'
                : '!text-fg-subtle'
            }`}
            onClick={() => setTab(item.id)}
          >
            {t(item.labelKey)}
          </Button>
        ))}
      </div>

      {tab === 'upload' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-5 text-center text-xs text-fg-subtle">
          <Icon name="plus" size={18} />
          <span>{uploading ? t('material.importing') : t('material.uploadLocal')}</span>
          <small className="text-[11px] opacity-70">
            {t('material.uploadHint')}
          </small>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1 !rounded-md px-2 text-xs !font-normal"
            disabled={uploading || !studioNodeId}
            onClick={() => void upload()}
          >
            {t('material.chooseFiles')}
          </Button>
        </div>
      ) : tab === 'sounds' ? (
        sounds.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-5 text-center text-xs text-fg-subtle">
            <Icon name="audio" size={18} />
            <span>{t('material.soundsEmpty')}</span>
            <small className="text-[11px] opacity-70">
              {t('material.soundsEmptyHint')}
            </small>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-x-2 gap-y-2.5 overflow-y-auto p-2">
            {sounds.map((sound) => (
              <div
                key={sound.id}
                className="group flex min-w-0 cursor-grab flex-col gap-1"
                title={t('material.soundTitle', {
                  name: sound.name,
                  category: sound.category
                })}
                onDoubleClick={() => void addSound(sound)}
              >
                <div
                  className={`relative aspect-[16/10] w-full overflow-hidden rounded-md border border-border bg-surface-raised group-hover:border-border-strong group-hover:brightness-[1.08] ${THUMB_GRADIENT.audio}`}
                >
                  <Icon name="audio" size={16} />
                  <span className="absolute bottom-1 right-1 rounded-[3px] bg-[var(--media-chip-bg-strong)] px-1 py-px text-[10px] tabular-nums text-media-text">
                    {formatDuration(Math.round(sound.duration * 1000))}
                  </span>
                </div>
                <span className="truncate text-[11px] text-fg-muted">
                  {sound.name}
                </span>
                <span className="text-[10px] text-fg-subtle">
                  {sound.category}
                </span>
              </div>
            ))}
          </div>
        )
      ) : assets.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-5 text-center text-xs text-fg-subtle">
          <Icon name="library" size={18} />
          <span>
            {tab === 'linked'
              ? t('material.linkedEmpty')
              : t('material.libraryEmpty')}
          </span>
          <small className="text-[11px] opacity-70">
            {tab === 'linked'
              ? t('material.linkedEmptyHint')
              : t('material.libraryEmptyHint')}
          </small>
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-x-2 gap-y-2.5 overflow-y-auto p-2">
          {assets.map((item) => (
            <div
              key={item.id}
              className="group flex min-w-0 cursor-grab flex-col gap-1"
              title={t('material.assetTitle', { name: item.name })}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(
                  'application/x-cinelab-asset',
                  JSON.stringify(item)
                )
                event.dataTransfer.effectAllowed = 'copy'
              }}
              onDoubleClick={() => addToMain(item)}
            >
              <div
                className={`relative aspect-[16/10] w-full overflow-hidden rounded-md border border-border bg-surface-raised group-hover:border-border-strong group-hover:brightness-[1.08] ${THUMB_GRADIENT[item.kind]}`}
              >
                <AssetThumbnail asset={item} />
                <span className="absolute bottom-1 right-1 rounded-[3px] bg-[var(--media-chip-bg-strong)] px-1 py-px text-[10px] tabular-nums text-media-text">
                  {formatDuration(item.durationMs)}
                </span>
                {item.kind === 'audio' ? (
                  <span className="absolute left-1.5 top-1.5 text-fg-muted">
                    <Icon name="audio" size={16} />
                  </span>
                ) : null}
                {item.nodeId && updateNodeIds.has(item.nodeId) ? (
                  <span className="absolute right-1.5 top-1.5 rounded-full px-1.5 py-px text-[10px] leading-4 text-fg-inverse [background:color-mix(in_srgb,var(--pick-bar)_80%,transparent)]">
                    {t('material.updateAvailable')}
                  </span>
                ) : null}
              </div>
              <span className="truncate text-[11px] text-fg-muted">
                {item.name}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="flex shrink-0 flex-col gap-1.5 p-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="w-full gap-1 !rounded-md px-2 text-xs !font-normal"
          disabled={uploading}
          onClick={() => setScriptFilmOpen(true)}
        >
          <Icon name="sparkles" size={14} />
          {t('scriptFilm.open')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full gap-1 !rounded-md border border-border px-2 text-xs !font-normal"
          disabled={uploading || !studioNodeId}
          onClick={() => void upload()}
        >
          <Icon name="plus" size={14} />{' '}
          {uploading ? t('material.importingShort') : t('material.upload')}
        </Button>
      </div>
    </aside>
  )
}
