import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type MouseEvent,
  type RefObject
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  STYLE_CATEGORIES,
  type StyleCard,
  type StyleCategory,
  type StyleSaveInput
} from '@shared/style-schema'
import { Icon } from '../components/Icon'
import {
  Button,
  IconButton,
  Input,
  Popover,
  Select,
  Textarea
} from '../components/ui'
import { styleCoverUrl } from '../lib/style-url'
import { useLibraryStore } from '../stores/library'
import { useTeamStore } from '../stores/team'
import { teamRefIds } from '../lib/team-asset-url'
import { useUIStore } from '../stores/ui'

interface StyleLibraryDialogProps {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  avoidRef?: RefObject<HTMLElement | null>
  onClose: () => void
  onSelect: (style: StyleCard) => void
}

interface CoverDraft {
  path: string
  dataUrl: string
}

interface StyleForm {
  name: string
  category: StyleCategory
  prompt: string
  cover: CoverDraft | null
}

const EMPTY_FORM: StyleForm = {
  name: '',
  category: STYLE_CATEGORIES[0],
  prompt: '',
  cover: null
}

const CATEGORY_OPTIONS = STYLE_CATEGORIES.map((category) => ({
  value: category,
  label: category
}))

export function StyleLibraryDialog({
  open,
  anchorRef,
  avoidRef,
  onClose,
  onSelect
}: StyleLibraryDialogProps) {
  const { t } = useTranslation('library')
  const localStyles = useLibraryStore((state) => state.styles)
  const localError = useLibraryStore((state) => state.error)
  const teamError = useTeamStore((state) => state.error)
  const error = localError ?? teamError
  const loadStyles = useLibraryStore((state) => state.loadStyles)
  const saveStyle = useLibraryStore((state) => state.saveStyle)
  const deleteStyle = useLibraryStore((state) => state.deleteStyle)
  const pickStyleCover = useLibraryStore((state) => state.pickStyleCover)
  // 团队风格合并展示（style_ 前缀 id 区分来源，与本地同版式）
  const teamStyles = useTeamStore((state) => state.teamStyles)
  const teamActiveServerId = useTeamStore((state) => state.activeServerId)
  const teamUser = useTeamStore((state) => state.user)
  const loadTeamStyles = useTeamStore((state) => state.loadTeamStyles)
  const saveTeamStyle = useTeamStore((state) => state.saveTeamStyle)
  const deleteTeamStyle = useTeamStore((state) => state.deleteTeamStyle)
  const ensureFileUrls = useTeamStore((state) => state.ensureFileUrls)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  // 混排：本地自定义与团队在前、官方在后（卡片徽标区分来源）
  const styles: StyleCard[] = [
    ...localStyles.filter((style) => style.source !== 'official'),
    ...(teamActiveServerId ? teamStyles : []),
    ...localStyles.filter((style) => style.source === 'official')
  ]
  const isTeamStyle = (style: StyleCard): boolean =>
    style.id.startsWith('style_')
  const canManageTeamStyle = (style: StyleCard): boolean => {
    const team = teamStyles.find((item) => item.id === style.id)
    if (!team) return false
    return teamUser?.role === 'admin' || team.ownerId === teamUser?.id
  }

  const [category, setCategory] = useState<string>('全部')
  const [query, setQuery] = useState('')
  const [view, setView] = useState<'list' | 'form'>('list')
  const [editing, setEditing] = useState<StyleCard | null>(null)
  const [form, setForm] = useState<StyleForm>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [saveTarget, setSaveTarget] = useState<'local' | 'team'>('local')

  useEffect(() => {
    if (!open) return
    setView('list')
    setEditing(null)
    setSaveTarget('local')
    void loadStyles()
    if (teamActiveServerId) void loadTeamStyles()
  }, [open, loadStyles, teamActiveServerId, loadTeamStyles])

  // 团队封面直链预热（URL 缓存就绪后 styleCoverUrl 同步读到）
  useEffect(() => {
    if (!open || !teamActiveServerId) return
    void ensureFileUrls(teamRefIds(styles.map((style) => style.cover)))
  }, [open, teamActiveServerId, styles, ensureFileUrls])

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return styles.filter((style) => {
      if (category !== '全部' && style.category !== category) return false
      if (!keyword) return true
      return (
        style.name.toLowerCase().includes(keyword) ||
        style.prompt.toLowerCase().includes(keyword) ||
        style.category.toLowerCase().includes(keyword)
      )
    })
  }, [styles, category, query])

  const startCreate = (): void => {
    setEditing(null)
    setForm(EMPTY_FORM)
    setView('form')
  }

  const startEdit = (style: StyleCard): void => {
    setEditing(style)
    setForm({
      name: style.name,
      category: style.category as StyleCategory,
      prompt: style.prompt,
      cover: null
    })
    setView('form')
  }

  const chooseCover = async (): Promise<void> => {
    const picked = await pickStyleCover()
    if (!picked) return
    setForm((current) => ({ ...current, cover: picked }))
  }

  const submit = async (): Promise<void> => {
    if (saving) return
    setSaving(true)

    const toTeam =
      (editing ? isTeamStyle(editing) : saveTarget === 'team') &&
      Boolean(teamActiveServerId)
    const input: StyleSaveInput = {
      id: editing?.id,
      name: form.name,
      category: form.category,
      prompt: form.prompt,
      coverSourcePath: form.cover?.path,
      coverDataUrl: form.cover?.dataUrl
    }

    const ok = toTeam
      ? (await saveTeamStyle(input)) !== null
      : await saveStyle(input)
    setSaving(false)
    if (ok) {
      setView('list')
      setEditing(null)
    }
  }

  const remove = (style: StyleCard): void => {
    const team = isTeamStyle(style)
    requestConfirm({
      title: t('style.deleteTitle'),
      message: t('style.deleteMessage', { name: style.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () =>
        void (team ? deleteTeamStyle(style.id) : deleteStyle(style.id))
    })
  }

  const choose = (style: StyleCard): void => {
    onSelect(style)
    onClose()
  }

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
      ariaLabel={t('style.title')}
      className="overflow-hidden"
    >
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-2 px-3 py-2">
          <div className="shrink-0 whitespace-nowrap text-sm font-medium text-fg">
            {view === 'list'
              ? t('style.title')
              : editing
                ? t('style.formEdit')
                : t('style.formCreate')}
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
                  placeholder={t('style.searchPlaceholder')}
                  aria-label={t('style.search')}
                />
              </div>
              <Button
                size="sm"
                variant="secondary"
                className="shrink-0 whitespace-nowrap"
                onClick={startCreate}
              >
                <Icon name="plus" size={12} />
                {t('style.create')}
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
          <>
            <div className="flex shrink-0 flex-wrap gap-1.5 px-3 pb-1 pt-0.5">
              {['全部', ...STYLE_CATEGORIES].map((item) => (
                <Button
                  key={item}
                  size="xs"
                  variant={category === item ? 'primary' : 'ghost'}
                  onClick={() => setCategory(item)}
                >
                  {item === '全部' ? t('common.all') : item}
                </Button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {filtered.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-fg-muted">
                  {styles.length === 0 ? t('style.loading') : t('style.empty')}
                </div>
              ) : (
                <div className="grid grid-cols-8 gap-1.5 max-[720px]:grid-cols-4 max-[720px]:gap-1">
                  {filtered.map((style) => (
                    <div key={style.id} className="group relative">
                      <Button
                        unstyled
                        onClick={() => choose(style)}
                        className="block w-full text-left"
                        title={style.name}
                      >
                        <div className="relative">
                          <img
                            src={styleCoverUrl(style)}
                            alt={style.name}
                            className="aspect-square w-full rounded-md object-cover transition-opacity hover:opacity-90"
                            loading="lazy"
                          />
                          <span className="absolute left-0.5 top-0.5 rounded-full bg-surface/85 px-1 py-px text-[8px] text-fg-muted">
                            {style.source === 'official'
                              ? t('common.official')
                              : isTeamStyle(style)
                                ? t('window.sourceTeam')
                                : t('window.sourceLocal')}
                          </span>
                        </div>
                        <div className="px-0.5 pt-1">
                          <span className="block truncate text-center text-[10px] text-fg">
                            {style.name}
                          </span>
                        </div>
                      </Button>

                      {style.source === 'user' &&
                      (!isTeamStyle(style) || canManageTeamStyle(style)) ? (
                        <div className="cm-mobile-always-visible absolute right-0.5 top-0.5 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                          <IconButton
                            label={t('style.edit')}
                            unstyled
                            className="flex h-5 w-5 items-center justify-center rounded-md bg-surface/90 text-fg-muted hover:bg-surface-hover hover:text-fg"
                            onClick={(event: MouseEvent<HTMLButtonElement>) => {
                              event.stopPropagation()
                              startEdit(style)
                            }}
                          >
                            <Icon name="edit" size={11} />
                          </IconButton>
                          <IconButton
                            label={t('style.deleteLabel')}
                            unstyled
                            className="flex h-5 w-5 items-center justify-center rounded-md bg-surface/90 text-fg-muted hover:bg-surface-hover hover:text-fg"
                            onClick={(event: MouseEvent<HTMLButtonElement>) => {
                              event.stopPropagation()
                              remove(style)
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
          </>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {teamActiveServerId && !editing ? (
              <div className="mb-3 flex items-center gap-1">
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
            <div className="grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)]">
              <div>
                <div className="mb-1.5 text-xs text-fg-muted">
                  {t('style.cover')}
                </div>
                <Button
                  unstyled
                  onClick={() => void chooseCover()}
                  className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-card border border-dashed border-border bg-surface text-fg-muted hover:border-border-strong"
                >
                  {form.cover ? (
                    <img
                      src={form.cover.dataUrl}
                      alt={t('style.coverAlt')}
                      className="h-full w-full object-cover"
                    />
                  ) : editing ? (
                    <img
                      src={styleCoverUrl(editing)}
                      alt={editing.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="flex flex-col items-center gap-1.5 text-xs">
                      <Icon name="image" size={20} />
                      {t('style.chooseCover')}
                    </span>
                  )}
                </Button>
                <div className="mt-1 text-[11px] text-fg-muted">
                  {t('style.coverHint')}
                </div>
              </div>

              <div className="space-y-3">
                <label className="block">
                  <div className="mb-1.5 text-xs text-fg-muted">
                    {t('style.name')}
                  </div>
                  <Input
                    value={form.name}
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      setForm((current) => ({
                        ...current,
                        name: event.target.value
                      }))
                    }
                    placeholder={t('style.namePlaceholder')}
                    maxLength={30}
                  />
                </label>

                <label className="block">
                  <div className="mb-1.5 text-xs text-fg-muted">
                    {t('style.category')}
                  </div>
                  <Select
                    value={form.category}
                    options={CATEGORY_OPTIONS}
                    onChange={(value) =>
                      setForm((current) => ({
                        ...current,
                        category: value as StyleCategory
                      }))
                    }
                    menuWidth="trigger"
                  />
                </label>

                <label className="block">
                  <div className="mb-1.5 text-xs text-fg-muted">
                    {t('style.prompt')}
                    <span className="ml-2 text-fg-muted">
                      {t('style.promptHint')}
                    </span>
                  </div>
                  <Textarea
                    value={form.prompt}
                    onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
                      setForm((current) => ({
                        ...current,
                        prompt: event.target.value
                      }))
                    }
                    rows={5}
                    maxLength={300}
                    placeholder={t('style.promptPlaceholder')}
                  />
                </label>

                {error ? (
                  <div className="rounded-card border border-danger/40 px-3 py-2 text-xs text-danger">
                    {error}
                  </div>
                ) : null}

                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    size="sm"
                    onClick={() => {
                      setView('list')
                      setEditing(null)
                    }}
                  >
                    {t('style.back')}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={saving}
                    onClick={() => void submit()}
                  >
                    {saving ? t('style.saving') : t('common.save')}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Popover>
  )
}
