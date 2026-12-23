import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import { useTranslation } from 'react-i18next'
import type { SoundAsset } from '@shared/sound-schema'
import { createTrack } from '@shared/timeline-schema'
import { Icon, type IconName } from '../../components/Icon'
import { Button, IconButton } from '../../components/ui'
import { assetUrl } from '../../lib/asset-url'
import { getMediaThumbnail } from '../../lib/media-thumb-cache'
import { nodeOutputs, useCanvasStore } from '../../stores/canvas'
import { useStudioStore, type StudioTab } from '../../stores/studio'
import { useTimelineStore } from '../../stores/timeline'
import { useUIStore } from '../../stores/ui'
import {
  formatDuration,
  poolFromLibrary,
  poolFromNodes,
  type PoolAsset
} from '../assets'
import { InspectorPane } from '../InspectorPane'
import { uploadToStudio } from '../nodes'
import {
  buildMobileAssetAdd,
  TRACK_LETTER,
  TRACK_TONE,
  resolveAssetTrack,
  trackKindOfAssetCompatible,
  type MobileAssetPlacement
} from './mobile-studio-utils'

const TABS = [
  { id: 'linked', labelKey: 'material.tabLinked' },
  { id: 'library', labelKey: 'material.tabLibrary' },
  { id: 'sounds', labelKey: 'material.tabSounds' },
  { id: 'upload', labelKey: 'material.tabUpload' }
] as const satisfies readonly { id: StudioTab; labelKey: string }[]

const ASSET_ICON: Record<PoolAsset['kind'], IconName> = {
  video: 'video',
  image: 'image',
  audio: 'audio'
}

const ASSET_TONE: Record<PoolAsset['kind'], string> = {
  video: 'bg-group-cyan/10 text-group-cyan',
  image: 'bg-group-violet/10 text-group-violet',
  audio: 'bg-group-lime/10 text-group-lime'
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
      className="absolute inset-0 h-full w-full object-cover"
      src={src}
      alt=""
      draggable={false}
      onError={() => setSrc(null)}
    />
  )
}

export interface MobileStudioPanelProps {
  panel: 'assets' | 'props'
  expanded: boolean
  onToggleExpand: () => void
  targetTrackId: string | null
  onClearTarget: () => void
}

/**
 * 移动端工作面板（草图中的下方大矩形）：
 * - 素材：画布素材 / 资产库 / 音效 / 上传；点击素材卡追加到目标轨道（轨道「＋」指定）或主轨/音频轨
 * - 属性：嵌入桌面 InspectorPane 全量内容（属性 / 画面 / 音频），可展开填满工作区
 * 面板 flex-1 自动吸收剩余高度，与底部 dock 保持固定间距，避免出现大片空白。
 */
export function MobileStudioPanel({
  panel,
  expanded,
  onToggleExpand,
  targetTrackId,
  onClearTarget
}: MobileStudioPanelProps) {
  const { t } = useTranslation('studio')
  const tab = useStudioStore((state) => state.tab)
  const setTab = useStudioStore((state) => state.setTab)
  const studioNodeId = useStudioStore((state) => state.nodeId)
  const nodes = useCanvasStore((state) => state.nodes)
  const edges = useCanvasStore((state) => state.edges)
  const doc = useTimelineStore((state) => state.doc)
  const selectedIds = useTimelineStore((state) => state.selectedIds)
  const dispatch = useTimelineStore((state) => state.dispatch)
  const showToast = useUIStore((state) => state.showToast)
  const [libraryAssets, setLibraryAssets] = useState<
    Awaited<ReturnType<typeof window.api.library.listAllAssets>>
  >([])
  const [sounds, setSounds] = useState<SoundAsset[]>([])
  const [importingSound, setImportingSound] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [placement, setPlacement] = useState<MobileAssetPlacement>('append')
  const listRef = useRef<HTMLDivElement>(null)
  const listDragRef = useRef<{
    pointerId: number
    startX: number
    startScrollLeft: number
    moved: boolean
  } | null>(null)
  const suppressListClickRef = useRef(false)
  const [listDragging, setListDragging] = useState(false)
  const [hasMoreRight, setHasMoreRight] = useState(false)

  const syncListOverflow = (): void => {
    const element = listRef.current
    setHasMoreRight(
      Boolean(
        element &&
          element.scrollWidth - element.clientWidth - element.scrollLeft > 2
      )
    )
  }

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

  const linkedAssets = useMemo(() => poolFromNodes(linkedNodes), [linkedNodes])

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

  const targetTrack = targetTrackId
    ? (doc?.tracks.find((track) => track.id === targetTrackId) ?? null)
    : null
  const selectedClip = doc
    ? (doc.clips.find((clip) => clip.id === selectedIds[0]) ?? null)
    : null

  const rawAssets = useMemo<PoolAsset[]>(() => {
    if (tab === 'linked') return linkedAssets
    if (tab === 'library') return poolFromLibrary(libraryAssets)
    return []
  }, [tab, linkedAssets, libraryAssets])

  const assets = useMemo(() => {
    if (!targetTrack || targetTrack.kind === 'subtitle') return rawAssets
    return rawAssets.filter((asset) =>
      trackKindOfAssetCompatible(targetTrack.kind, asset.kind)
    )
  }, [rawAssets, targetTrack])

  useEffect(() => {
    syncListOverflow()
    const element = listRef.current
    if (!element || expanded || panel !== 'assets') return
    const observer = new ResizeObserver(() => syncListOverflow())
    observer.observe(element)
    return () => observer.disconnect()
  }, [expanded, panel, tab, assets.length, sounds.length])

  useEffect(() => {
    const element = listRef.current
    if (!element || expanded || panel !== 'assets') return
    const onWheel = (event: WheelEvent): void => {
      if (
        !event.shiftKey ||
        event.deltaX !== 0 ||
        event.deltaY === 0 ||
        element.scrollWidth <= element.clientWidth + 1
      ) {
        return
      }
      event.preventDefault()
      element.scrollLeft += event.deltaY
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [expanded, panel, tab, assets.length, sounds.length])

  const count =
    tab === 'linked'
      ? linkedAssets.length
      : tab === 'library'
        ? libraryAssets.length
        : tab === 'sounds'
          ? sounds.length
          : null

  const addAsset = (asset: PoolAsset): void => {
    const currentDoc = useTimelineStore.getState().doc
    if (!currentDoc) return
    const track = resolveAssetTrack(currentDoc, asset.kind, targetTrackId)
    if (!track) {
      showToast(t('mobile.noTargetTrack'), 'error')
      return
    }
    if (track.locked) {
      showToast(t('mobile.trackLocked'), 'error')
      return
    }
    const command = buildMobileAssetAdd(
      currentDoc,
      asset,
      track.id,
      placement,
      useTimelineStore.getState().playheadMs
    )
    const addedId =
      command.op === 'addClip'
        ? command.clip.id
        : command.op === 'addClipsInSequence'
          ? command.clips[0]?.id
          : undefined
    dispatch(command)
    if (addedId) useTimelineStore.getState().select([addedId])
    showToast(
      placement === 'playhead'
        ? t('mobile.insertedAtPlayhead', { track: track.name })
        : t('mobile.addedToTrack', { track: track.name })
    )
  }

  const addSound = async (sound: SoundAsset): Promise<void> => {
    if (importingSound) return
    setImportingSound(sound.id)
    try {
      const imported = await window.api.media.importSound(sound.id)
      const state = useTimelineStore.getState()
      const current = state.doc
      if (!current) return
      let track =
        targetTrack?.kind === 'audio'
          ? targetTrack
          : (current.tracks.find((item) => item.kind === 'audio') ?? null)
      if (!track) {
        track = createTrack('audio', t('mobile.soundTrackName'))
        state.dispatch({ op: 'addTrack', track })
      } else if (track.locked) {
        showToast(t('mobile.trackLocked'), 'error')
        return
      }
      const latestDoc = useTimelineStore.getState().doc ?? current
      const asset: PoolAsset = {
        id: `sfx:${sound.id}`,
        name: imported.name,
        kind: 'audio',
        durationMs: imported.durationMs,
        path: imported.path,
        scope: 'project'
      }
      const command = buildMobileAssetAdd(
        latestDoc,
        asset,
        track.id,
        placement,
        useTimelineStore.getState().playheadMs
      )
      const addedId =
        command.op === 'addClip'
          ? command.clip.id
          : command.op === 'addClipsInSequence'
            ? command.clips[0]?.id
            : undefined
      state.dispatch(command)
      if (addedId) state.select([addedId])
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
      const uploadedCount = await uploadToStudio(studioNodeId)
      if (uploadedCount > 0) {
        setTab('linked')
        showToast(t('material.uploaded', { count: uploadedCount }))
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    } finally {
      setUploading(false)
    }
  }

  const renderAssetCard = (item: PoolAsset) => (
    <Button
      key={item.id}
      type="button"
      variant="ghost"
      size="none"
      className={`flex min-w-0 !flex-col !items-stretch !justify-start !gap-1 !rounded-card p-0 text-left !font-normal ${
        expanded ? 'w-full' : 'w-24 shrink-0'
      }`}
      onClick={() => addAsset(item)}
      title={item.name}
    >
      <span
        className={`relative block aspect-[3/2] w-full overflow-hidden rounded-md border border-border ${ASSET_TONE[item.kind]}`}
      >
        <span className="absolute inset-0 flex items-center justify-center">
          <Icon name={ASSET_ICON[item.kind]} size={18} />
        </span>
        <AssetThumbnail asset={item} />
        <span className="absolute bottom-1 right-1 inline-flex items-center rounded-[3px] bg-[var(--overlay)] px-1 text-[10px] leading-4 tabular-nums text-media-text">
          {formatDuration(item.durationMs)}
        </span>
        {targetTrack ? (
          <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-[var(--ctl-primary-bg)] text-accent-text">
            <Icon name="plus" size={9} />
          </span>
        ) : null}
        {item.nodeId && updateNodeIds.has(item.nodeId) ? (
          <span className="absolute left-1 top-1 rounded-[3px] bg-[var(--overlay)] px-1 text-[8px] leading-4 text-media-text">
            {t('material.updateAvailable')}
          </span>
        ) : null}
      </span>
      <span className="block w-full truncate text-[10px] font-medium leading-tight text-fg">
        {item.name}
      </span>
    </Button>
  )

  const renderSoundCard = (sound: SoundAsset) => (
    <Button
      key={sound.id}
      type="button"
      variant="ghost"
      size="none"
      className={`flex min-w-0 !flex-col !items-stretch !justify-start !gap-1 !rounded-card p-0 text-left !font-normal ${
        expanded ? 'w-full' : 'w-24 shrink-0'
      }`}
      disabled={importingSound === sound.id}
      onClick={() => void addSound(sound)}
      title={`${sound.name} · ${sound.category}`}
    >
      <span className="relative block aspect-[3/2] w-full overflow-hidden rounded-md border border-border bg-group-lime/10 text-group-lime">
        <span className="absolute inset-0 flex items-center justify-center">
          <Icon name="audio" size={18} />
        </span>
        <span className="absolute bottom-1 right-1 inline-flex items-center rounded-[3px] bg-[var(--overlay)] px-1 text-[10px] leading-4 tabular-nums text-media-text">
          {formatDuration(Math.round(sound.duration * 1000))}
        </span>
        {targetTrack ? (
          <span className="absolute right-1 top-1 flex size-4 items-center justify-center rounded-full bg-[var(--ctl-primary-bg)] text-accent-text">
            <Icon name="plus" size={9} />
          </span>
        ) : null}
      </span>
      <span className="block w-full truncate text-[10px] font-medium leading-tight text-fg">
        {sound.name}
      </span>
    </Button>
  )

  const soundsBlocked = targetTrack?.kind === 'video'
  const horizontalListClass = `flex min-h-0 flex-1 touch-pan-x items-start gap-2 overflow-x-auto overflow-y-auto overscroll-x-contain px-2 pb-2 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
    listDragging ? 'cursor-grabbing select-none' : 'cursor-grab'
  }`
  const gridListClass =
    'grid min-h-0 flex-1 grid-cols-3 content-start items-start gap-2 overflow-y-auto px-2 pb-2 pt-0.5'

  const handleListPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    if (expanded || event.pointerType !== 'mouse' || event.button !== 0) return
    const element = event.currentTarget
    if (element.scrollWidth <= element.clientWidth + 1) return
    listDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: element.scrollLeft,
      moved: false
    }
    suppressListClickRef.current = false
  }

  const handleListPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ): void => {
    const drag = listDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const delta = event.clientX - drag.startX
    if (!drag.moved) {
      if (Math.abs(delta) < 6) return
      drag.moved = true
      suppressListClickRef.current = true
      setListDragging(true)
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    event.preventDefault()
    event.currentTarget.scrollLeft = drag.startScrollLeft - delta
  }

  const handleListPointerEnd = (
    event: ReactPointerEvent<HTMLDivElement>,
    cancelled = false
  ): void => {
    const drag = listDragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    listDragRef.current = null
    if (cancelled) suppressListClickRef.current = false
    setListDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const handleListClickCapture = (
    event: ReactMouseEvent<HTMLDivElement>
  ): void => {
    if (!suppressListClickRef.current) return
    suppressListClickRef.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  const renderHorizontalList = (children: ReactNode) => (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={listRef}
        className={horizontalListClass}
        onScroll={syncListOverflow}
        onDragStart={(event) => event.preventDefault()}
        onClickCapture={handleListClickCapture}
        onPointerDown={handleListPointerDown}
        onPointerMove={handleListPointerMove}
        onPointerUp={(event) => handleListPointerEnd(event)}
        onPointerCancel={(event) => handleListPointerEnd(event, true)}
      >
        {children}
      </div>
      {hasMoreRight ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-6 [background:linear-gradient(to_left,var(--surface-raised),transparent)]"
        />
      ) : null}
    </div>
  )

  const renderAssetsBody = () => {
    if (tab === 'upload') {
      return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 px-3 pb-2 text-center text-[11px] text-fg-subtle">
          <Icon name="upload" size={18} />
          <span>
            {uploading ? t('material.importing') : t('material.uploadLocal')}
          </span>
          <small className="text-[10px] leading-snug opacity-70">
            {t('material.uploadHint')}
          </small>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={uploading || !studioNodeId}
            onClick={() => void upload()}
          >
            {uploading
              ? t('material.importingShort')
              : t('material.chooseFiles')}
          </Button>
        </div>
      )
    }

    if (tab === 'sounds') {
      if (soundsBlocked || sounds.length === 0) {
        return (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-3 pb-2 text-center text-[11px] text-fg-subtle">
            <Icon name="audio" size={18} />
            <span>
              {soundsBlocked
                ? t('mobile.noCompatibleAssets')
                : t('material.soundsEmpty')}
            </span>
            {!soundsBlocked ? (
              <small className="text-[10px] opacity-70">
                {t('material.soundsEmptyHint')}
              </small>
            ) : null}
          </div>
        )
      }
      return expanded ? (
        <div className={gridListClass}>{sounds.map(renderSoundCard)}</div>
      ) : (
        renderHorizontalList(sounds.map(renderSoundCard))
      )
    }

    if (assets.length === 0) {
      const incompatible = rawAssets.length > 0
      return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-3 pb-2 text-center text-[11px] text-fg-subtle">
          <Icon name="library" size={18} />
          <span>
            {incompatible
              ? t('mobile.noCompatibleAssets')
              : tab === 'linked'
                ? t('material.linkedEmpty')
                : t('material.libraryEmpty')}
          </span>
          {!incompatible ? (
            <small className="text-[10px] opacity-70">
              {tab === 'linked'
                ? t('material.linkedEmptyHint')
                : t('material.libraryEmptyHint')}
            </small>
          ) : null}
        </div>
      )
    }
    return expanded ? (
      <div className={gridListClass}>{assets.map(renderAssetCard)}</div>
    ) : (
      renderHorizontalList(assets.map(renderAssetCard))
    )
  }

  return (
    <section className="mx-2.5 mt-2 flex min-h-[160px] min-w-0 flex-1 flex-col overflow-hidden rounded-card border border-border bg-surface-raised">
      <div className="flex shrink-0 items-center gap-1.5 px-2 py-1">
        <span className="h-1 w-4 shrink-0 rounded-full bg-border-strong" />
        {panel === 'assets' ? (
          targetTrack ? (
            <>
              <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-fg">
                {t('mobile.targetTrack')}
              </span>
              <span className="inline-flex min-w-0 items-center gap-1 rounded-md border border-[var(--ctl-selected-border)] bg-[var(--ctl-selected-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                <span
                  className={`shrink-0 text-[8px] font-extrabold ${TRACK_TONE[targetTrack.kind].letterClass}`}
                >
                  {TRACK_LETTER[targetTrack.kind]}
                </span>
                <span className="max-w-28 truncate">{targetTrack.name}</span>
              </span>
            </>
          ) : (
            <>
              <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-fg">
                {t('mobile.panelAssets')}
              </span>
              {count !== null ? (
                <span className="shrink-0 whitespace-nowrap rounded-full bg-surface-hover px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                  {t('mobile.itemCount', { count })}
                </span>
              ) : null}
            </>
          )
        ) : (
          <>
            <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-fg">
              {t('mobile.panelProps')}
            </span>
            {selectedClip ? (
              <span className="max-w-28 shrink-0 truncate rounded-full bg-surface-hover px-1.5 py-0.5 text-[10px] font-medium text-fg-muted">
                {selectedClip.name}
              </span>
            ) : null}
          </>
        )}
        <span className="min-w-0 flex-1" />
        {panel === 'assets' && targetTrack ? (
          <IconButton
            variant="ghost"
            label={t('mobile.cancelTarget')}
            onClick={onClearTarget}
          >
            <Icon name="close" size={16} />
          </IconButton>
        ) : null}
        <IconButton
          variant="ghost"
          label={expanded ? t('mobile.collapsePanel') : t('mobile.expandPanel')}
          onClick={onToggleExpand}
        >
          <Icon name={expanded ? 'minimize' : 'arrow-up'} size={16} />
        </IconButton>
      </div>

      {panel === 'assets' ? (
        <>
          <div className="flex shrink-0 items-center gap-1 overflow-x-auto px-2 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {TABS.map((item) => (
              <Button
                key={item.id}
                type="button"
                variant="ghost"
                size="xs"
                className={`shrink-0 whitespace-nowrap !px-2 !text-[11px] !font-normal ${
                  tab === item.id
                    ? '!bg-[var(--ctl-selected-bg)] !text-accent'
                    : ''
                }`}
                onClick={() => setTab(item.id)}
              >
                {t(item.labelKey)}
              </Button>
            ))}
          </div>
          {tab !== 'upload' ? (
            <div className="flex shrink-0 items-center gap-1.5 px-2 pb-1.5">
              <span className="shrink-0 whitespace-nowrap text-[10px] font-medium text-fg-subtle">
                {t('mobile.addPosition')}
              </span>
              <div className="flex min-w-0 flex-1 items-center gap-1 rounded-md bg-surface-hover p-0.5">
                {(
                  [
                    ['append', 'mobile.appendToEnd'],
                    ['playhead', 'mobile.insertAtPlayhead']
                  ] as const
                ).map(([value, labelKey]) => (
                  <Button
                    key={value}
                    type="button"
                    variant="ghost"
                    size="xs"
                    className={`min-w-0 flex-1 !justify-center !px-1.5 !text-[10px] !font-normal ${
                      placement === value
                        ? '!bg-[var(--ctl-selected-bg)] !font-semibold !text-accent'
                        : '!text-fg-subtle'
                    }`}
                    aria-pressed={placement === value}
                    onClick={() => setPlacement(value)}
                  >
                    <span className="truncate">{t(labelKey)}</span>
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
          {renderAssetsBody()}
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <InspectorPane embedded />
        </div>
      )}
    </section>
  )
}
