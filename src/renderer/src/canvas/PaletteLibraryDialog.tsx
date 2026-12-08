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
  hexToHsv,
  hsvToHex,
  normalizeHex
} from '@shared/palette-color'
import {
  MAX_PALETTE_COLORS,
  normalizePaletteColors,
  validatePaletteName,
  type PaletteCard,
  type PaletteRule,
  type PaletteValidationError
} from '@shared/palette-schema'
import {
  Button,
  IconButton,
  Input,
  Popover,
  Select,
  Slider
} from '../components/ui'
import { Icon } from '../components/Icon'
import { assetUrl } from '../lib/asset-url'
import { useCanvasStore } from '../stores/canvas'
import { useLibraryStore } from '../stores/library'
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
}

type View = 'list' | 'form'
type CreateMode = 'custom' | 'image'

interface FormState {
  name: string
  colors: string[]
  rule: PaletteRule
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
    rule: 'custom',
    mode: 'custom',
    imageDataUrl: null,
    sourcePath: null
  }
}

function ColorBar({ colors }: { colors: string[] }) {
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
  onSelect
}: PaletteLibraryDialogProps) {
  const { t, i18n } = useTranslation('library')
  const { t: tError } = useTranslation('errors')
  const palettes = useLibraryStore((state) => state.palettes)
  const canvasNodes = useCanvasStore((state) => state.nodes)
  const error = useLibraryStore((state) => state.error)
  const loadPalettes = useLibraryStore((state) => state.loadPalettes)
  const savePalette = useLibraryStore((state) => state.savePalette)
  const deletePalette = useLibraryStore((state) => state.deletePalette)
  const pickPaletteSource = useLibraryStore(
    (state) => state.pickPaletteSource
  )
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  const [view, setView] = useState<View>('list')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<PaletteCard | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm)
  const [selectedColor, setSelectedColor] = useState(0)
  const [canvasPickerOpen, setCanvasPickerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const dragFrom = useRef<number | null>(null)

  useEffect(() => {
    if (!open) return
    setView('list')
    setEditing(null)
    void loadPalettes()
  }, [open, loadPalettes])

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

  const displayName = (palette: PaletteCard): string =>
    i18n.language.startsWith('en') && palette.nameEn
      ? palette.nameEn
      : palette.name

  const startCreate = (): void => {
    setEditing(null)
    setForm(emptyForm())
    setSelectedColor(0)
    setCanvasPickerOpen(false)
    setFormError(null)
    setView('form')
  }

  const startEdit = (palette: PaletteCard): void => {
    setEditing(palette)
    setForm({
      name: palette.name,
      colors: [...palette.colors],
      rule: palette.rule,
      mode: 'custom',
      imageDataUrl: null,
      sourcePath: null
    })
    setSelectedColor(0)
    setCanvasPickerOpen(false)
    setFormError(null)
    setView('form')
  }

  const applyPalette = (palette: PaletteCard): void => {
    onSelect(palette)
    onClose()
  }

  const remove = (palette: PaletteCard): void => {
    requestConfirm({
      title: t('palette.deleteTitle'),
      message: t('palette.deleteMessage', { name: displayName(palette) }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => void deletePalette(palette.id)
    })
  }

  const changeMode = (mode: CreateMode): void => {
    if (mode === 'custom') setCanvasPickerOpen(false)
    setForm((current) => ({
      ...current,
      mode,
      rule: mode === 'image' ? 'custom' : current.rule
    }))
  }

  const changeRule = (rule: PaletteRule): void => {
    setForm((current) => {
      if (current.mode === 'image') return { ...current, rule }
      if (rule === 'custom') return { ...current, rule }
      const base = current.colors[0] ?? generatePalette(rule)[0]
      return {
        ...current,
        rule,
        colors: generatePaletteFromBase(rule, base)
      }
    })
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
    const next = addPaletteColors(form.colors, form.rule, 1)
    setForm((current) => ({ ...current, colors: next }))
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
        mode: 'image',
        imageDataUrl: picked.dataUrl,
        sourcePath: picked.path,
        colors,
        rule: 'custom'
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
        mode: 'image',
        imageDataUrl: dataUrl,
        sourcePath: null,
        colors,
        rule: 'custom'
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
    const ok = await savePalette({
      id: editing?.id,
      name: form.name.trim(),
      colors,
      rule: form.rule,
      ...(form.sourcePath ? { sourceImagePath: form.sourcePath } : {})
    })
    setSaving(false)
    if (ok) {
      setView('list')
      setEditing(null)
    } else {
      setFormError(error ?? tError('library.paletteColorsInvalid'))
    }
  }

  const hsv = hexToHsv(form.colors[selectedColor] ?? '#000000') ?? {
    h: 0,
    s: 0,
    v: 0
  }

  return (
    <Popover
      open={open}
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
        <div className="flex shrink-0 items-center gap-2 px-3 py-2">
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
          <div className="flex-1" />
          {view === 'list' ? (
            <>
              <div className="w-[200px] shrink-0">
                <Input
                  value={query}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    setQuery(event.target.value)
                  }
                  placeholder={t('palette.searchPlaceholder')}
                  className="!h-7"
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
                          <span className="absolute left-1 top-1 rounded-full bg-surface/85 px-1.5 py-px text-[9px] text-fg-muted">
                            {t('common.official')}
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-1 block truncate px-0.5 text-[11px] text-fg">
                        {displayName(palette)}
                      </span>
                    </Button>
                    {palette.source === 'user' ? (
                      <div className="absolute right-1 top-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <IconButton
                          label={t('style.edit')}
                          unstyled
                          className="flex h-5 w-5 items-center justify-center rounded bg-surface/90 text-fg-muted hover:bg-surface-hover hover:text-fg"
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
                          className="flex h-5 w-5 items-center justify-center rounded bg-surface/90 text-fg-muted hover:bg-surface-hover hover:text-fg"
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
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-3">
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
                className="!h-7 flex-1"
                aria-label={t('palette.name')}
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="w-14 shrink-0 text-xs text-fg-muted">
                {t('palette.creationMode')}
              </span>
              <Select
                value={form.mode}
                onChange={(value) => changeMode(value as CreateMode)}
                options={[
                  { value: 'custom', label: t('palette.custom') },
                  { value: 'image', label: t('palette.fromImage') }
                ]}
                size="xs"
                className="w-[180px]"
                ariaLabel={t('palette.creationMode')}
              />
              {form.mode === 'custom' ? (
                <>
                  <span className="ml-2 shrink-0 text-xs text-fg-muted">
                    {t('palette.rule')}
                  </span>
                  <Select
                    value={form.rule}
                    onChange={(value) => changeRule(value as PaletteRule)}
                    options={[
                      { value: 'custom', label: t('palette.ruleCustom') },
                      { value: 'adjacent', label: t('palette.ruleAdjacent') },
                      {
                        value: 'complementary',
                        label: t('palette.ruleComplementary')
                      },
                      { value: 'triadic', label: t('palette.ruleTriadic') }
                    ]}
                    size="xs"
                    className="w-[120px]"
                    ariaLabel={t('palette.rule')}
                  />
                </>
              ) : null}
            </div>

            <div className="flex min-h-0 gap-3">
              <div className="flex w-[210px] shrink-0 flex-col items-center gap-2">
                {form.mode === 'custom' ? (
                  <PaletteRing
                    colors={form.colors}
                    rule={form.rule}
                    onChange={(colors) =>
                      setForm((current) => ({ ...current, colors }))
                    }
                  />
                ) : form.imageDataUrl ? (
                  <div className="relative size-[200px] overflow-hidden rounded-md border border-border">
                    <img
                      src={form.imageDataUrl}
                      alt=""
                      className="size-full cursor-crosshair object-cover"
                      onClick={(event) => void pickFromImage(event)}
                    />
                    <Button
                      size="xs"
                      variant="secondary"
                      className="absolute bottom-2 left-2"
                      onClick={() => void uploadImage()}
                    >
                      {t('palette.replaceImage')}
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="size-[200px] flex-col gap-2"
                    onClick={() => void uploadImage()}
                  >
                    <Icon name="image" size={22} />
                    {t('palette.upload')}
                  </Button>
                )}
                {form.mode === 'image' ? (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => setCanvasPickerOpen((open) => !open)}
                  >
                    <Icon name="image" size={11} />
                    {t('palette.canvasImage')}
                  </Button>
                ) : null}
                {form.mode === 'image' && canvasPickerOpen ? (
                  <div className="max-h-[124px] w-[200px] overflow-y-auto rounded-md border border-border p-1">
                    {canvasImages.length === 0 ? (
                      <div className="p-2 text-[10px] text-fg-subtle">
                        {t('palette.noCanvasImages')}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1">
                        {canvasImages.map((item) => (
                          <Button
                            unstyled
                            key={item.id}
                            type="button"
                            className="min-w-0 text-left"
                            title={item.title}
                            onClick={() => void selectCanvasImage(item)}
                          >
                            <img
                              src={item.thumb}
                              alt=""
                              className="h-12 w-full rounded object-cover"
                            />
                            <span className="block truncate text-[9px] text-fg-muted">
                              {item.title}
                            </span>
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
                {form.mode === 'image' && form.imageDataUrl ? (
                  <span className="text-[10px] text-fg-subtle">
                    {t('palette.pickHint')}
                  </span>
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
                <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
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
                      className={`flex items-center gap-1.5 rounded-md border p-1 ${
                        index === selectedColor
                          ? 'border-border-strong bg-surface-hover'
                          : 'border-transparent'
                      }`}
                    >
                      <Button
                        unstyled
                        type="button"
                        aria-label={color}
                        className="size-6 shrink-0 rounded border border-border"
                        style={{ backgroundColor: color }}
                        onClick={() => setSelectedColor(index)}
                      />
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
                        className="!h-6 flex-1 !text-[11px] uppercase"
                        aria-label={color}
                      />
                      {index === 0 ? (
                        <span className="shrink-0 text-[9px] text-fg-subtle">
                          {t('palette.mainColor')}
                        </span>
                      ) : null}
                      <IconButton
                        label={t('common.delete')}
                        size="xs"
                        disabled={form.colors.length <= 1}
                        onClick={() => removeColor(index)}
                      >
                        <Icon name="close" size={10} />
                      </IconButton>
                    </div>
                  ))}
                </div>
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={form.colors.length >= MAX_PALETTE_COLORS}
                  onClick={addColor}
                >
                  <Icon name="plus" size={11} />
                  {t('palette.addColor')}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['h', hsv.h, 360, '色相'],
                  ['s', hsv.s * 100, 100, '饱和度'],
                  ['v', hsv.v * 100, 100, '明度']
                ] as const
              ).map(([key, value, max, label]) => (
                <label key={key} className="flex flex-col gap-0.5">
                  <span className="text-[10px] text-fg-subtle">{label}</span>
                  <Slider
                    min={0}
                    max={max}
                    value={value}
                    onChange={(event) => {
                      const next = Number(event.target.value)
                      updateColor(
                        selectedColor,
                        hsvToHex(
                          key === 'h' ? next : hsv.h,
                          key === 's' ? next / 100 : hsv.s,
                          key === 'v' ? next / 100 : hsv.v
                        )
                      )
                    }}
                  />
                </label>
              ))}
            </div>

            {formError ? (
              <div className="text-[11px] text-danger">{formError}</div>
            ) : null}

            <div className="mt-auto flex items-center justify-end gap-2 pt-1">
              <Button size="sm" variant="secondary" onClick={() => setView('list')}>
                {t('common.cancel')}
              </Button>
              <Button size="sm" variant="primary" disabled={saving} onClick={() => void submit()}>
                {saving ? t('palette.saving') : t('palette.save')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Popover>
  )
}

function generatePaletteFromBase(rule: PaletteRule, base: string): string[] {
  const hsv = hexToHsv(base)
  if (!hsv) return generatePalette(rule)
  if (rule === 'adjacent') {
    return Array.from({ length: 5 }, (_, index) =>
      hsvToHex(hsv.h + index * 15, 0.72, 1)
    )
  }
  if (rule === 'complementary') {
    return [hsvToHex(hsv.h, 0.72, 1), hsvToHex(hsv.h + 180, 0.72, 1)]
  }
  if (rule === 'triadic') {
    return [0, 1, 2].map((index) => hsvToHex(hsv.h + index * 120, 0.72, 1))
  }
  return generatePalette('custom')
}
