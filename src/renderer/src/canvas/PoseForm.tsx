import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  POSE_ANGLES,
  POSE_CATEGORIES,
  type PoseAngle,
  type PoseGroup,
  type PoseViewInput
} from '@shared/pose-schema'
import { Button, IconButton, Input, Select } from '../components/ui'
import { Icon } from '../components/Icon'
import { poseImageUrl } from '../lib/pose-url'
import { useLibraryStore } from '../stores/library'

interface ViewDraft {
  angle: PoseAngle
  dataUrl?: string
  imageSourcePath?: string
  existingPath?: string
  existingImage?: string
}

interface PoseFormProps {
  initial?: PoseGroup | null
  onCancel: () => void
  onSaved: (group: PoseGroup) => void
}

function emptyDrafts(): ViewDraft[] {
  return POSE_ANGLES.map((angle) => ({ angle }))
}

function draftsOf(group: PoseGroup): ViewDraft[] {
  return POSE_ANGLES.map((angle) => {
    const view = group.views.find((item) => item.angle === angle)
    return {
      angle,
      existingPath: view?.image,
      existingImage: view ? poseImageUrl(group, view) : undefined
    }
  })
}

export function PoseForm({ initial, onCancel, onSaved }: PoseFormProps) {
  const { t } = useTranslation('library')
  const savePose = useLibraryStore((state) => state.savePose)
  const pickPoseImage = useLibraryStore((state) => state.pickPoseImage)
  const poseCategories = useLibraryStore((state) => state.poseCategories)
  const loadPoseCategories = useLibraryStore((state) => state.loadPoseCategories)
  const error = useLibraryStore((state) => state.error)
  const [name, setName] = useState(initial?.name ?? '')
  const [nameEn, setNameEn] = useState(initial?.nameEn ?? '')
  const [category, setCategory] = useState(initial?.category ?? '站姿')
  const [drafts, setDrafts] = useState<ViewDraft[]>(() =>
    initial ? draftsOf(initial) : emptyDrafts()
  )
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void loadPoseCategories()
  }, [loadPoseCategories])

  useEffect(() => {
    if (!initial) return
    setName(initial.name)
    setNameEn(initial.nameEn)
    setCategory(initial.category)
    setDrafts(draftsOf(initial))
  }, [initial])

  const categoryOptions =
    poseCategories.length > 0
      ? poseCategories.map((item) => ({ value: item.name, label: item.name }))
      : POSE_CATEGORIES.map((item) => ({ value: item, label: item }))

  const hasAnyView = drafts.some(
    (draft) => draft.dataUrl || draft.imageSourcePath || draft.existingPath
  )

  const chooseImage = async (angle: PoseAngle): Promise<void> => {
    const picked = await pickPoseImage()
    if (!picked) return
    setDrafts((current) =>
      current.map((draft) =>
        draft.angle === angle
          ? { ...draft, dataUrl: picked.dataUrl, imageSourcePath: picked.path }
          : draft
      )
    )
  }

  const clearImage = (angle: PoseAngle): void => {
    setDrafts((current) =>
      current.map((draft) =>
        draft.angle === angle
          ? {
              angle,
              dataUrl: undefined,
              imageSourcePath: undefined,
              existingPath: undefined,
              existingImage: undefined
            }
          : draft
      )
    )
  }

  const submit = async (): Promise<void> => {
    if (saving) return
    const views: PoseViewInput[] = drafts
      .filter((draft) => draft.imageSourcePath || draft.existingPath)
      .map((draft) => ({
        angle: draft.angle,
        imageSourcePath: draft.imageSourcePath,
        existingPath: draft.existingPath
      }))
    if (views.length === 0) return

    setSaving(true)
    const saved = await savePose({
      id: initial?.id,
      name,
      nameEn,
      category,
      views
    })
    setSaving(false)
    if (saved) onSaved(saved)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-3 py-2">
        <div className="text-sm font-medium text-fg">
          {initial ? t('pose.formEdit') : t('pose.formCreate')}
        </div>
        <div className="flex-1" />
        <IconButton label={t('common.close')} size="sm" onClick={onCancel}>
          <Icon name="close" size={14} />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block">
            <div className="mb-1.5 text-xs text-fg-muted">{t('pose.name')}</div>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('pose.namePlaceholder')}
              maxLength={30}
            />
          </label>
          <label className="block">
            <div className="mb-1.5 text-xs text-fg-muted">{t('pose.nameEn')}</div>
            <Input
              value={nameEn}
              onChange={(event) => setNameEn(event.target.value)}
              placeholder={t('pose.nameEnPlaceholder')}
              maxLength={80}
            />
          </label>
          <label className="block">
            <div className="mb-1.5 text-xs text-fg-muted">{t('pose.category')}</div>
            <Select
              value={category}
              options={categoryOptions}
              onChange={setCategory}
              menuWidth="trigger"
            />
          </label>
        </div>

        <div className="mt-4 text-xs text-fg-muted">{t('pose.views')}</div>
        <div className="mt-2 grid grid-cols-5 gap-2">
          {drafts.map((draft) => {
            const hasImage = Boolean(draft.dataUrl || draft.existingImage)
            return (
              <div
                key={draft.angle}
                className="flex min-w-0 flex-col items-center gap-1.5 rounded-card border border-border bg-surface p-2"
              >
                <div className="text-xs text-fg">{draft.angle}</div>
                <div className="relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-md border border-border bg-surface-raised">
                  {hasImage ? (
                    <img
                      src={draft.dataUrl ?? draft.existingImage}
                      alt={draft.angle}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Icon name="image" size={16} />
                  )}
                </div>
                <Button
                  size="xs"
                  variant="secondary"
                  className="w-full whitespace-nowrap"
                  onClick={() => void chooseImage(draft.angle)}
                >
                  {hasImage ? t('pose.replaceImage') : t('pose.chooseImage')}
                </Button>
                {hasImage ? (
                  <IconButton
                    label={t('pose.clearView')}
                    size="xs"
                    onClick={() => clearImage(draft.angle)}
                  >
                    <Icon name="trash" size={12} />
                  </IconButton>
                ) : null}
              </div>
            )
          })}
        </div>

        {error ? (
          <div className="mt-3 rounded-card border border-danger/40 px-3 py-2 text-xs text-danger">
            {error}
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 justify-end gap-2 px-3 py-2">
        <Button size="sm" onClick={onCancel}>
          {t('pose.cancel')}
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={saving || !name.trim() || !hasAnyView}
          onClick={() => void submit()}
        >
          {saving ? t('pose.saving') : t('pose.save')}
        </Button>
      </div>
    </div>
  )
}
