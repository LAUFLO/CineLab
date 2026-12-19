import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type MouseEvent,
  type RefObject
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  addPaletteColors,
  describeColor,
  generatePalette,
  normalizeHex
} from '@shared/palette-color'
import {
  MAX_PALETTE_COLORS,
  normalizePaletteColors,
  validatePaletteName,
  type PaletteCard,
  type PaletteValidationError
} from '@shared/palette-schema'
import {
  Button,
  IconButton,
  Input,
  Popover
} from '../components/ui'
import { Icon } from '../components/Icon'
import { assetUrl } from '../lib/asset-url'
import { useCanvasStore } from '../stores/canvas'
import { useLibraryStore } from '../stores/library'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'
import { PaletteRing } from './PaletteRing'
import {
  extractPaletteFromDataUrl,
  pickColorFromDataUrl,
  urlToDataUrl
} from './palette-utils'

interface PaletteLibraryDialogProps {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  avoidRef?: RefObject<HTMLElement | null>
  onClose: () => void
  onSelect: (palette: PaletteCard) => void
  /** 打开即进表单视图（资产库新建/编辑入口） */
  initialView?: 'list' | 'form'
  /** 表单视图的编辑对象（与 initialView='form' 配合） */
  initialEditing?: PaletteCard | null
  /** 新建时的默认保存来源（资产库团队页签新建为 'team'） */
  initialSaveTarget?: 'local' | 'team'
}

type View = 'list' | 'form'
type CreateMode = 'custom' | 'local' | 'canvas'

interface FormState {
  name: string
  colors: string[]
  mode: CreateMode
  imageDataUrl: string | null
  sourcePath: string | null
}

function paletteErrorKey(error: PaletteValidationError): string {
  switch (error) {
    case 'palette.nameRequired':
      return 'library.paletteNameRequired'
    case 'palette.nameTooLong':
      return 'library.paletteNameTooLong'
    case 'palette.nameIllegal':
      return 'library.paletteNameIllegal'
    case 'palette.nameDuplicateOfficial':
      return 'library.paletteNameDuplicateOfficial'
    case 'palette.nameDuplicateUser':
      return 'library.paletteNameDuplicateUser'
    case 'palette.colorsTooMany':
      return 'library.paletteColorsTooMany'
    default:
      return 'library.paletteColorsInvalid'
  }
}

function emptyForm(): FormState {
  return {
    name: '',
    colors: generatePalette('custom'),
    mode: 'custom',
    imageDataUrl: null,
    sourcePath: null
  }
}

export function ColorBar({ colors }: { colors: string[] }) {
  return (
    <span className="flex h-12 w-full overflow-hidden rounded-md">
      {colors.map((color, index) => (
        <span
          key={`${color}-${index}`}
          className="h-full min-w-0 flex-1"
          style={{ backgroundColor: color }}
        />
      ))}
    </span>
  )
}

export function PaletteLibraryDialog({
  open,
  anchorRef,
  avoidRef,
  onClose,
  onSelect,
  initialView,
  initialEditing,
  initialSaveTarget
}: PaletteLibraryDialogProps) {
  const { t, i18n } = useTranslation('library')
  const { t: tError } = useTranslation('errors')
  const localPalettes = useLibraryStore((state) => state.palettes)
  const canvasNodes = useCanvasStore((state) => state.nodes)
  const localError = useLibraryStore((state) => state.error)
  const teamError = useTeamStore((state) => state.error)
  const error = localError ?? teamError
  const loadPalettes = useLibraryStore((state) => state.loadPalettes)
  const savePalette = useLibraryStore((state) => state.savePalette)
  const deletePalette = useLibraryStore((state) => state.deletePalette)
  const pickPaletteSource = useLibraryStore(
    (state) => state.pickPaletteSource
  )
  // 团队配色合并展示（pal_ 前缀 id 区分来源，与本地同版式）
  const teamPalettes = useTeamStore((state) => state.teamPalettes)
  const teamActiveServerId = useTeamStore((state) => state.activeServerId)
  const teamUser = useTeamStore((state) => state.user)
  const loadTeamPalettes = useTeamStore((state) => state.loadTeamPalettes)
  const saveTeamPalette = useTeamStore((state) => state.saveTeamPalette)
  const deleteTeamPalette = useTeamStore((state) => state.deleteTeamPalette)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  // 混排：本地自定义与团队在前、官方在后（卡片徽标区分来源）
  const palettes: PaletteCard[] = [
    ...localPalettes.filter((palette) => palette.source !== 'official'),
    ...(teamActiveServerId ? teamPalettes : []),
    ...localPalettes.filter((palette) => palette.source === 'official')
  ]
  const isTeamPalette = (palette: PaletteCard): boolean =>
    palette.id.startsWith('pal_')
  const canManageTeamPalette = (palette: PaletteCard): boolean => {
    const team = teamPalettes.find((item) => item.id === palette.id)
    if (!team) return false
    return teamUser?.role === 'admin' || team.ownerId === teamUser?.id
  }

  const [view, setView] = useState<View>('list')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<PaletteCard | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [selectedColor, setSelectedColor] = useState(0)
  const [canvasPickerOpen, setCanvasPickerOpen] = useState(false)
  const [canvasQuery, setCanvasQuery] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [saveTarget, setSaveTarget] = useState<'local' | 'team'>('local')
  const dragFrom = useRef<number | null>(null)

  useEffect(() => {
    if (!open) return
    setSaveTarget(initialSaveTarget ?? 'local')
    if (initialView === 'form') {
      setEditing(initialEditing ?? null)
      setForm(
        initialEditing
          ? {
              name: initialEditing.name,
              colors: [...initialEditing.colors],
              mode: 'custom',
              imageDataUrl: null,
              sourcePath: null
            }
          : emptyForm()
      )
      setSelectedColor(0)
      setCanvasPickerOpen(false)
      setFormError(null)
      setView('form')
    } else {
      setView('list')
      setEditing(null)
    }
    void loadPalettes()
    if (teamActiveServerId) void loadTeamPalettes()
  }, [
    open,
    loadPalettes,
    teamActiveServerId,
    loadTeamPalettes,
    initialView,
    initialEditing,
    initialSaveTarget
  ])

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return palettes
    return palettes.filter((palette) => {
      if (
        palette.name.toLowerCase().includes(keyword) ||
        palette.nameEn?.toLowerCase().includes(keyword)
      ) {
        return true
      }
      if (palette.colors.some((color) => color.toLowerCase().includes(keyword))) {
        return true
      }
      return palette.colors.some((color) =>
        describeColor(color).toLowerCase().includes(keyword)
      )
    })
  }, [palettes, query])

  const canvasImages = useMemo(() => {
    const result: Array<{
      id: string
      title: string
      url: string
      thumb: string
    }> = []
    for (const node of canvasNodes) {
      if (node.type !== 'cine' || node.data.kind !== 'image') continue
      const outputs = node.data.outputs ?? []
      const output =
        outputs.find((item) => item.id === node.data.selectedOutputId) ??
        outputs[0]
      if (!output) continue
      const scope = output.scope ?? 'project'
      const url = /^(https?:|data:)/i.test(output.path)
        ? output.path
        : assetUrl(output.path, scope)
      const thumb = output.thumbPath
        ? assetUrl(output.thumbPath, scope)
        : url
      result.push({
        id: node.id,
        title: String(node.data.title ?? '图片节点'),
        url,
        thumb
      })
    }
    return result
  }, [canvasNodes])

  const filteredCanvasImages = useMemo(() => {
    const keyword = canvasQuery.trim().toLowerCase()
    if (!keyword) return canvasImages
    return canvasImages.filter((item) =>
      item.title.toLowerCase().includes(keyword)
    )
  }, [canvasImages, canvasQuery])

  const displayName = (palette: PaletteCard): string =>
    i18n.language.startsWith('en') && palette.nameEn
      ? palette.nameEn
      : palette.name

  const startCreate = (): void => {
    setEditing(null)
    setForm(emptyForm())
    setSelectedColor(0)
    setCanvasPickerOpen(false)
    setCanvasQuery('')
    setFormError(null)
    setView('form')
  }

  const startEdit = (palette: PaletteCard): void => {
    setEditing(palette)
    setForm({
      name: palette.name,
      colors: [...palette.colors],
      mode: 'custom',
      imageDataUrl: null,
      sourcePath: null
    })
    setSelectedColor(0)
    setCanvasPickerOpen(false)
    setCanvasQuery('')
    setFormError(null)
    setView('form')
  }

  const applyPalette = (palette: PaletteCard): void => {
    onSelect(palette)
    onClose()
  }

  const remove = (palette: PaletteCard): void => {
    const team = isTeamPalette(palette)
    requestConfirm({
      title: t('palette.deleteTitle'),
      message: t('palette.deleteMessage', { name: displayName(palette) }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () =>
        void (team ? deleteTeamPalette(palette.id) : deletePalette(palette.id))
    })
  }

  const changeMode = (mode: CreateMode): void => {
    setCanvasPickerOpen(mode === 'canvas')
    setForm((current) => ({ ...current, mode }))
  }

  const updateColor = (index: number, color: string): void => {
    const normalized = normalizeHex(color)
    if (!normalized) return
    setForm((current) => ({
      ...current,
      colors: current.colors.map((value, valueIndex) =>
        valueIndex === index ? normalized : value
      )
    }))
  }

  const addColor = (): void => {
    if (form.colors.length >= MAX_PALETTE_COLORS) return
    const next = addPaletteColors(form.colors, 'custom', 1)
    // 图片模式没有色环，添加颜色后切回自定义模式，保证新颜色可调。
    setForm((current) => ({
      ...current,
      mode: 'custom',
      imageDataUrl: null,
      sourcePath: null,
      colors: next
    }))
    setSelectedColor(next.length - 1)
  }

  const removeColor = (index: number): void => {
    setForm((current) => {
      if (current.colors.length <= 1) return current
      return {
        ...current,
        colors: current.colors.filter((_, valueIndex) => valueIndex !== index)
      }
    })
    setSelectedColor((current) => Math.max(0, Math.min(current, form.colors.length - 2)))
  }

  const moveColor = (from: number, to: number): void => {
    if (from === to) return
    setForm((current) => {
      const colors = [...current.colors]
      const [item] = colors.splice(from, 1)
      colors.splice(to, 0, item)
      return { ...current, colors }
    })
    setSelectedColor(to)
  }

  const uploadImage = async (): Promise<void> => {
    const picked = await pickPaletteSource()
    if (!picked) return
    try {
      const colors = await extractPaletteFromDataUrl(picked.dataUrl, 5)
      if (colors.length === 0) {
        setFormError(t('palette.extractFailed'))
        return
      }
      setForm((current) => ({
        ...current,
        mode: 'local',
        imageDataUrl: picked.dataUrl,
        sourcePath: picked.path,
        colors
      }))
      setSelectedColor(0)
      setFormError(null)
    } catch {
      setFormError(t('palette.extractFailed'))
    }
  }

  const pickFromImage = async (
    event: MouseEvent<HTMLImageElement>
  ): Promise<void> => {
    if (!form.imageDataUrl) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width
    const y = (event.clientY - rect.top) / rect.height
    const color = await pickColorFromDataUrl(form.imageDataUrl, x, y)
    if (color) updateColor(selectedColor, color)
  }

  const selectCanvasImage = async (item: {
    url: string
  }): Promise<void> => {
    try {
      const dataUrl = item.url.startsWith('data:')
        ? item.url
        : await urlToDataUrl(item.url)
      if (!dataUrl) throw new Error('read-failed')
      const colors = await extractPaletteFromDataUrl(dataUrl, 5)
      if (colors.length === 0) throw new Error('empty')
      setForm((current) => ({
        ...current,
        mode: 'canvas',
        imageDataUrl: dataUrl,
        sourcePath: null,
        colors
      }))
      setSelectedColor(0)
      setCanvasPickerOpen(false)
      setFormError(null)
    } catch {
      setFormError(t('palette.extractFailed'))
    }
  }

  const submit = async (): Promise<void> => {
    if (saving) return
    const nameError = validatePaletteName(form.name)
    if (nameError) {
      setFormError(tError(paletteErrorKey(nameError) as never))
      return
    }
    const colors = normalizePaletteColors(form.colors)
    if (!colors) {
      setFormError(tError('library.paletteColorsInvalid'))
      return
    }

    setSaving(true)
    const toTeam =
      (editing ? isTeamPalette(editing) : saveTarget === 'team') &&
      Boolean(teamActiveServerId)
    const ok = toTeam
      ? (await saveTeamPalette({
          id: editing?.id,
          name: form.name.trim(),
          colors,
          rule: 'custom',
          ...(form.mode !== 'custom' && form.imageDataUrl
            ? { sourceImageDataUrl: form.imageDataUrl }
            : {})
        })) !== null
      : await savePalette({
          id: editing?.id,
          name: form.name.trim(),
          colors,
          rule: 'custom',
          ...(form.mode !== 'custom' && form.sourcePath
            ? { sourceImagePath: form.sourcePath }
            : {})
        })
    setSaving(false)
    if (ok) {
      setView('list')
      setEditing(null)
    } else {
      setFormError(error ?? tError('library.paletteColorsInvalid'))
    }
  }

  const currentColor = form.colors[selectedColor] ?? '#000000'

  return (
    <Popover
      open={open}
      mobilePresentation="framed"
      onClose={onClose}
      anchorRef={anchorRef}
      avoidRef={avoidRef}
      placement="top"
      align="center"
      width={620}
      height={480}
      maxHeight={520}
      gap={14}
      follow
      bare
      ariaLabel={t('palette.title')}
      className="overflow-hidden"
    >
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-2 px-4 py-2.5">
          {view === 'form' ? (
            <IconButton
              label={t('style.back')}
              size="sm"
              onClick={() => setView('list')}
            >
              <Icon name="chevron-left" size={14} />
            </IconButton>
          ) : null}
          <div className="shrink-0 whitespace-nowrap text-sm font-medium text-fg">
            {view === 'list'
              ? t('palette.title')
              : editing
                ? t('palette.formEdit')
                : t('palette.formCreate')}
          </div>
          <div className="flex-1 max-[720px]:hidden" />
          {view === 'list' ? (
            <>
              <div className="w-[200px] shrink-0 max-[720px]:min-w-0 max-[720px]:w-auto max-[720px]:flex-1">
                <Input
                  value={query}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setQuery(event.target.value)
                  }
                  placeholder={t('palette.searchPlaceholder')}
                  aria-label={t('palette.search')}
                />
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0 whitespace-nowrap"
                onClick={startCreate}
              >
                <Icon name="plus" size={12} />
                {t('palette.create')}
              </Button>
            </>
          ) : null}
          <IconButton
            label={t('common.close')}
            size="sm"
            className="shrink-0"
            onClick={onClose}
          >
            <Icon name="close" size={15} />
          </IconButton>
        </div>

        {view === 'list' ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {filtered.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-fg-muted">
                {palettes.length === 0 ? t('palette.loading') : t('palette.empty')}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {filtered.map((palette) => (
                  <div key={palette.id} className="group relative">
                    <Button
                      unstyled
                      type="button"
                      onClick={() => applyPalette(palette)}
                      className="block w-full rounded-md border border-transparent p-1 text-left transition-colors hover:border-border hover:bg-surface-hover"
                      title={displayName(palette)}
                    >
                      <span className="relative block overflow-hidden rounded-md">
                        <ColorBar colors={palette.colors} />
                        {palette.source === 'official' ? (
                          <span className="absolute left-1 top-1 rounded-full bg-surface/85 px-1.5 py-px text-[10px] text-fg-muted">
                            {t('common.official')}
                          </span>
                        ) : isTeamPalette(palette) ? (
                          <span className="absolute left-1 top-1 rounded-full bg-surface/85 px-1.5 py-px text-[10px] text-fg-muted">
                            {t('window.sourceTeam')}
                          </span>
                        ) : (
                          <span className="absolute left-1 top-1 rounded-full bg-surface/85 px-1.5 py-px text-[10px] text-fg-muted">
                            {t('window.sourceLocal')}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 block truncate px-0.5 text-[11px] text-fg">
                        {displayName(palette)}
                      </span>
                    </Button>
                    {palette.source === 'user' &&
                    (!isTeamPalette(palette) || canManageTeamPalette(palette)) ? (
                      <div className="cm-mobile-always-visible absolute right-1 top-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <IconButton
                          label={t('style.edit')}
                          unstyled
                          className="flex h-5 w-5 items-center justify-center rounded-md bg-surface/90 text-fg-muted hover:bg-surface-hover hover:text-fg"
                          onClick={(event: MouseEvent<HTMLButtonElement>) => {
                            event.stopPropagation()
                            startEdit(palette)
                          }}
                        >
                          <Icon name="edit" size={11} />
                        </IconButton>
                        <IconButton
                          label={t('palette.deleteLabel')}
                          unstyled
                          className="flex h-5 w-5 items-center justify-center rounded-md bg-surface/90 text-fg-muted hover:bg-surface-hover hover:text-fg"
                          onClick={(event: MouseEvent<HTMLButtonElement>) => {
                            event.stopPropagation()
                            remove(palette)
                          }}
                        >
                          <Icon name="trash" size={11} />
                        </IconButton>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-3 pt-3">
            {teamActiveServerId && !editing ? (
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant={saveTarget === 'local' ? 'primary' : 'secondary'}
                  onClick={() => setSaveTarget('local')}
                >
                  {t('window.sourceLocal')}
                </Button>
                <Button
                  size="sm"
                  variant={saveTarget === 'team' ? 'primary' : 'secondary'}
                  onClick={() => setSaveTarget('team')}
                >
                  {t('window.sourceTeam')}
                </Button>
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-xs text-fg-muted">
                {t('palette.name')}
              </span>
              <Input
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    name: event.target.value.slice(0, 30)
                  }))
                }
                placeholder={t('palette.namePlaceholder')}
                className="!h-8 flex-1"
                aria-label={t('palette.name')}
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-xs text-fg-muted">
                {t('palette.creationMode')}
              </span>
              <div className="inline-flex items-center gap-0.5 rounded-md border border-border bg-surface/60 p-0.5">
                <Button
                  unstyled
                  className={`h-6 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                    form.mode === 'custom'
                      ? 'bg-surface-hover text-fg'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                  onClick={() => changeMode('custom')}
                >
                  {t('palette.custom')}
                </Button>
                <Button
                  unstyled
                  className={`h-6 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                    form.mode === 'local'
                      ? 'bg-surface-hover text-fg'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                  onClick={() => {
                    changeMode('local')
                    void uploadImage()
                  }}
                >
                  {t('palette.localImage')}
                </Button>
                <Button
                  unstyled
                  className={`h-6 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                    form.mode === 'canvas'
                      ? 'bg-surface-hover text-fg'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                  onClick={() => changeMode('canvas')}
                >
                  {t('palette.canvasImage')}
                </Button>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 gap-3 max-[720px]:flex-col">
              <div className="flex w-[210px] shrink-0 flex-col items-center gap-2 max-[720px]:w-full">
                {form.mode === 'custom' ? (
                  <>
                    <PaletteRing
                      colors={form.colors}
                      rule="custom"
                      selectedIndex={selectedColor}
                      onSelect={setSelectedColor}
                      onChange={(colors) =>
                        setForm((current) => ({ ...current, colors }))
                      }
                    />
                    <div className="flex w-[200px] items-center gap-2 rounded-md border border-border px-2 py-1.5">
                      <span
                        className="size-5 shrink-0 rounded-md border border-border"
                        style={{ backgroundColor: currentColor }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px] font-medium text-fg">
                          {currentColor}
                        </div>
                        {i18n.language.startsWith('zh') ? (
                          <div className="truncate text-[10px] text-fg-subtle">
                            {describeColor(currentColor)}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </>
                ) : form.mode === 'canvas' && canvasPickerOpen ? null : form.imageDataUrl ? (
                  <>
                    <div className="size-[200px] overflow-hidden rounded-md border border-border">
                      <img
                        src={form.imageDataUrl}
                        alt=""
                        className="size-full cursor-crosshair object-cover"
                        onClick={(event) => void pickFromImage(event)}
                      />
                    </div>
                    <div className="flex w-[200px] items-center justify-between gap-2">
                      <Button
                        size="xs"
                        variant="secondary"
                        onClick={() => void uploadImage()}
                      >
                        {t('palette.replaceImage')}
                      </Button>
                      <span className="text-[10px] text-fg-subtle">
                        {t('palette.pickHint')}
                      </span>
                    </div>
                  </>
                ) : form.mode === 'local' ? (
                  <Button
                    unstyled
                    type="button"
                    className="flex h-[200px] w-[200px] flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border text-xs text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
                    onClick={() => void uploadImage()}
                  >
                    <Icon name="image" size={22} />
                    {t('palette.localImage')}
                  </Button>
                ) : null}
                {form.mode === 'canvas' && canvasPickerOpen ? (
                  <>
                    <Input
                      value={canvasQuery}
                      onChange={(event) => setCanvasQuery(event.target.value)}
                      placeholder={t('palette.canvasSearchPlaceholder')}
                      className="!h-7 w-[200px]"
                      aria-label={t('palette.canvasSearchPlaceholder')}
                    />
                    <div className="min-h-0 w-[200px] flex-1 overflow-y-auto rounded-md border border-border p-1">
                      {filteredCanvasImages.length === 0 ? (
                        <div className="p-2 text-[10px] text-fg-subtle">
                          {canvasImages.length === 0
                            ? t('palette.noCanvasImages')
                            : t('palette.canvasSearchEmpty')}
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-1">
                          {filteredCanvasImages.map((item) => (
                            <Button
                              unstyled
                              key={item.id}
                              type="button"
                              className="min-w-0 rounded-md p-0.5 text-left transition-colors hover:bg-surface-hover"
                              title={item.title}
                              onClick={() => void selectCanvasImage(item)}
                            >
                              <img
                                src={item.thumb}
                                alt=""
                                className="h-12 w-full rounded-md object-cover"
                              />
                              <span className="mt-0.5 block truncate text-[10px] text-fg-muted">
                                {item.title}
                              </span>
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : null}
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-fg-muted">
                    {t('palette.colors')}
                  </span>
                  <span className="text-[10px] text-fg-subtle">
                    {form.colors.length}/{MAX_PALETTE_COLORS}
                  </span>
                </div>
                <div className="grid min-h-0 flex-1 grid-cols-3 content-start gap-2 overflow-y-auto pr-0.5">
                  {form.colors.map((color, index) => (
                    <div
                      key={`${index}-${color}`}
                      draggable
                      onDragStart={() => {
                        dragFrom.current = index
                      }}
                      onDragOver={(event: DragEvent<HTMLDivElement>) =>
                        event.preventDefault()
                      }
                      onDrop={() => {
                        if (dragFrom.current !== null) {
                          moveColor(dragFrom.current, index)
                        }
                        dragFrom.current = null
                      }}
                      className={`flex min-w-0 flex-col rounded-md border p-1 transition-colors ${
                        index === selectedColor
                          ? 'border-border-strong bg-surface-hover'
                          : 'border-border hover:border-border-strong'
                      }`}
                    >
                      <div className="relative">
                        <Button
                          unstyled
                          type="button"
                          aria-label={color}
                          className="h-8 w-full rounded-md border border-border"
                          style={{ backgroundColor: color }}
                          onClick={() => setSelectedColor(index)}
                        />
                        {index === 0 ? (
                          <span className="pointer-events-none absolute left-1 top-1 rounded-full bg-surface/85 px-1.5 py-px text-[10px] text-fg-muted">
                            {t('palette.mainColor')}
                          </span>
                        ) : null}
                        <IconButton
                          label={t('common.delete')}
                          size="xs"
                          disabled={form.colors.length <= 1}
                          className="absolute right-1 top-1 bg-surface/85 hover:bg-surface"
                          onClick={() => removeColor(index)}
                        >
                          <Icon name="close" size={10} />
                        </IconButton>
                      </div>
                      <Input
                        key={color}
                        defaultValue={color.replace(/^#/, '')}
                        onBlur={(event) =>
                          updateColor(index, `#${event.target.value}`)
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            updateColor(index, `#${event.currentTarget.value}`)
                          }
                        }}
                        onFocus={() => setSelectedColor(index)}
                        maxLength={6}
                        className="!mt-1 !h-5 !border-transparent !bg-transparent !px-1 !text-[10px] uppercase"
                        aria-label={color}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {formError ? (
              <div className="text-[11px] text-danger">{formError}</div>
            ) : null}

            <div className="mt-auto flex items-center justify-between gap-2 pt-2">
              <Button
                size="sm"
                variant="ghost"
                className="border border-dashed border-border !text-[11px] hover:border-border-strong"
                disabled={form.colors.length >= MAX_PALETTE_COLORS}
                onClick={addColor}
              >
                <Icon name="plus" size={11} />
                {t('palette.addColor')}
              </Button>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setView('list')}>
                  {t('common.cancel')}
                </Button>
                <Button size="sm" variant="primary" disabled={saving} onClick={() => void submit()}>
                  {saving ? t('palette.saving') : t('palette.save')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Popover>
  )
}

