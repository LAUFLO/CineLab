import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TimelineBackground } from '@shared/timeline-schema'
import { Button, Popover } from '../components/ui'
import { assetUrl } from '../lib/asset-url'
import { useCanvasStore } from '../stores/canvas'
import { useStudioStore } from '../stores/studio'
import { poolFromLibrary, poolFromNodes, type PoolAsset } from './assets'
import { uploadToStudio } from './nodes'

/**
 * 时间线背景图片选择器：复用画布连线素材（poolFromNodes）与资产库图片（poolFromLibrary），
 * 不再要求用户手填相对路径；无合适素材时可直接复用剪辑室上传素材入口。
 */
export function BackgroundPicker({
  background,
  onChange
}: {
  background: TimelineBackground
  onChange: (patch: Partial<TimelineBackground>) => void
}) {
  const { t } = useTranslation('studio')
  const anchorRef = useRef<HTMLButtonElement>(null)
  const studioNodeId = useStudioStore((state) => state.nodeId)
  const nodes = useCanvasStore((state) => state.nodes)
  const edges = useCanvasStore((state) => state.edges)
  const [open, setOpen] = useState(false)
  const [libraryImages, setLibraryImages] = useState<PoolAsset[]>([])
  const [uploading, setUploading] = useState(false)

  const linkedImages = useMemo(() => {
    if (!studioNodeId) return []
    const ids = new Set(
      edges.filter((edge) => edge.target === studioNodeId).map((edge) => edge.source)
    )
    return poolFromNodes(nodes.filter((node) => ids.has(node.id))).filter(
      (asset) => asset.kind === 'image'
    )
  }, [nodes, edges, studioNodeId])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    void window.api.library
      .listAllAssets()
      .then((assets) => {
        if (cancelled) return
        setLibraryImages(
          poolFromLibrary(assets).filter((asset) => asset.kind === 'image')
        )
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [open])

  const options = useMemo(() => {
    const unique = new Map<string, PoolAsset>()
    for (const asset of [...linkedImages, ...libraryImages]) {
      const key = `${asset.scope}:${asset.path}`
      if (!unique.has(key)) unique.set(key, asset)
    }
    return [...unique.values()]
  }, [linkedImages, libraryImages])

  const selected = options.find(
    (asset) =>
      asset.path === background.path &&
      asset.scope === (background.scope ?? 'project')
  )
  const selectedName = selected?.name ?? background.path ?? ''

  const pick = (asset: PoolAsset): void => {
    onChange({ type: 'image', path: asset.path, scope: asset.scope })
    setOpen(false)
  }

  const upload = async (): Promise<void> => {
    if (!studioNodeId || uploading) return
    setUploading(true)
    try {
      const count = await uploadToStudio(studioNodeId)
      if (count > 0) setOpen(false)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <Button
          ref={anchorRef}
          type="button"
          variant="secondary"
          size="xs"
          className="min-w-0 flex-1 !justify-start !font-normal"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="truncate">
            {selectedName || t('inspector.chooseBackgroundImage')}
          </span>
        </Button>
        {background.path ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onChange({ type: 'none', path: undefined, scope: undefined })}
          >
            {t('inspector.clearBackgroundImage')}
          </Button>
        ) : null}
      </div>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchorRef}
        placement="bottom"
        align="start"
        width={280}
        maxHeight={360}
        ariaLabel={t('inspector.chooseBackgroundImage')}
      >
        <div className="flex flex-col gap-2 p-1">
          {options.length === 0 ? (
            <span className="px-1 py-1 text-xs text-fg-subtle">
              {t('inspector.backgroundPickerEmpty')}
            </span>
          ) : (
            <div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
              {options.map((asset) => (
                <Button
                  key={`${asset.scope}:${asset.path}`}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className={`w-full !justify-start !gap-2 !font-normal ${
                    asset.path === background.path &&
                    asset.scope === (background.scope ?? 'project')
                      ? '!bg-[var(--ctl-selected-bg)] !text-accent'
                      : ''
                  }`}
                  onClick={() => pick(asset)}
                >
                  <img
                    src={assetUrl(asset.path, asset.scope)}
                    alt=""
                    className="size-8 shrink-0 rounded-md bg-media-bg object-cover"
                  />
                  <span className="min-w-0 truncate">{asset.name}</span>
                </Button>
              ))}
            </div>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="w-full !justify-center !gap-1.5"
            disabled={uploading || !studioNodeId}
            onClick={() => void upload()}
          >
            {uploading
              ? t('material.importingShort')
              : t('inspector.uploadBackgroundImage')}
          </Button>
        </div>
      </Popover>
    </div>
  )
}
