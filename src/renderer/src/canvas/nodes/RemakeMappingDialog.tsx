import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Dialog, Select } from '../../components/ui'
import { useFilmStudyStore } from '../../stores/film-study'
import { useLibraryStore } from '../../stores/library'

const ROW = 'flex items-center gap-3 py-1'
const NAME = 'min-w-0 flex-1 truncate text-xs text-fg'
const ROLE = 'ml-1.5 text-[11px] text-fg-subtle'

export function RemakeMappingDialog() {
  const { t } = useTranslation('canvas-overlays')
  const remake = useFilmStudyStore((state) => state.remake)
  const confirmRemake = useFilmStudyStore((state) => state.confirmRemake)
  const cancelRemake = useFilmStudyStore((state) => state.cancelRemake)
  const characters = useLibraryStore((state) => state.characters)
  const allAssets = useLibraryStore((state) => state.allAssets)
  const [choices, setChoices] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!remake) return
    const next: Record<string, string> = {}
    for (const item of remake.study.cast ?? []) {
      next[`cast:${item.id}`] = 'original'
    }
    for (const scene of remake.study.scenes ?? []) {
      next[`scene:${scene.id}`] = 'original'
    }
    setChoices(next)
  }, [remake])

  const sceneAssets = useMemo(
    () =>
      allAssets.filter(
        (asset) =>
          asset.kind === 'image' &&
          (asset.path.startsWith('scenes/') ||
            asset.path.startsWith('场景/'))
      ),
    [allAssets]
  )

  const castOptions = useMemo(() => {
    const base = [
      { value: 'original', label: t('remake.keepOriginal') },
      { value: 'new', label: t('remake.newBlank') }
    ]
    const assets = characters.flatMap((card) => {
      const path = card.avatarPath ?? card.referencePaths[0]
      return path
        ? [
            {
              value: `asset:${path}`,
              label: t('remake.assetOption', { name: card.name })
            }
          ]
        : []
    })
    return [...base, ...assets]
  }, [characters, t])

  const sceneOptions = useMemo(
    () => [
      { value: 'original', label: t('remake.keepOriginal') },
      ...sceneAssets.map((asset) => ({
        value: `asset:${asset.path}`,
        label: t('remake.assetOption', { name: asset.name })
      }))
    ],
    [sceneAssets, t]
  )

  if (!remake) return null

  const cast = remake.study.cast ?? []
  const scenes = remake.study.scenes ?? []

  return (
    <Dialog
      open
      onClose={cancelRemake}
      title={t('remake.title')}
      description={t('remake.description')}
      size="lg"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={cancelRemake}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => void confirmRemake(choices)}
          >
            {t('remake.start')}
          </Button>
        </div>
      }
    >
      <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
        <section>
          <h3 className="mb-1.5 text-[11px] font-semibold text-fg-subtle">
            {t('remake.cast')}
          </h3>
          {cast.length === 0 ? (
            <p className="text-xs text-fg-subtle">{t('remake.noCast')}</p>
          ) : (
            <div className="divide-y divide-divider">
              {cast.map((item) => (
                <div key={item.id} className={ROW}>
                  <span className={NAME} title={item.appearance}>
                    {item.name}
                    {item.role ? <span className={ROLE}>{item.role}</span> : null}
                  </span>
                  <Select
                    value={choices[`cast:${item.id}`] ?? 'original'}
                    options={castOptions}
                    onChange={(value) =>
                      setChoices((prev) => ({
                        ...prev,
                        [`cast:${item.id}`]: value
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-1.5 text-[11px] font-semibold text-fg-subtle">
            {t('remake.scene')}
          </h3>
          {scenes.length === 0 ? (
            <p className="text-xs text-fg-subtle">{t('remake.noScene')}</p>
          ) : (
            <div className="divide-y divide-divider">
              {scenes.map((scene) => (
                <div key={scene.id} className={ROW}>
                  <span className={NAME} title={scene.location}>
                    {scene.id} · {scene.name}
                  </span>
                  <Select
                    value={choices[`scene:${scene.id}`] ?? 'original'}
                    options={sceneOptions}
                    onChange={(value) =>
                      setChoices((prev) => ({
                        ...prev,
                        [`scene:${scene.id}`]: value
                      }))
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Dialog>
  )
}
