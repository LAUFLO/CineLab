import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon'
import {
  Button,
  DIALOG_SURFACE,
  Dialog,
  IconButton,
  NativeSelect
} from '../../components/ui'
import type { WysiwygMarkdownEditorHandle } from './WysiwygMarkdownEditor'
import type { CanvasDocKind } from '@shared/canvas-schema'
import { useCanvasStore } from '../../stores/canvas'

const WysiwygMarkdownEditor = lazy(async () => {
  const module = await import('./WysiwygMarkdownEditor')
  return { default: module.WysiwygMarkdownEditor }
})

interface TextEditorDialogProps {
  open: boolean
  title: string
  initialText: string
  docKind?: CanvasDocKind
  /** 正在编辑的节点 id（协作时让远端显示「正在编辑」并延迟文本合并）。 */
  editingNodeId?: string
  onClose: () => void
  onSave: (text: string, docKind: CanvasDocKind) => void
}

export function TextEditorDialog({
  open,
  title,
  initialText,
  docKind = 'note',
  editingNodeId,
  onClose,
  onSave
}: TextEditorDialogProps) {
  const { t } = useTranslation('canvas-overlays')
  const { t: tDoc } = useTranslation('canvas-doc')
  const [draft, setDraft] = useState(initialText)
  const [draftKind, setDraftKind] = useState<CanvasDocKind>(docKind)
  const editorRef = useRef<WysiwygMarkdownEditorHandle>(null)
  const saveRef = useRef<() => void>(() => undefined)

  const save = useCallback((): void => {
    let text = draft
    try {
      text = editorRef.current?.getMarkdown() ?? draft
    } catch {
      // 序列化失败时退回最后一次监听值，避免无法保存
    }
    onSave(text, draftKind)
  }, [draft, draftKind, onSave])
  saveRef.current = save

  useEffect(() => {
    if (!open) return
    setDraft(initialText)
    setDraftKind(docKind)
  }, [open, initialText, docKind])

  useEffect(() => {
    if (!open || !editingNodeId) return
    useCanvasStore.setState({ focusedPromptNodeId: editingNodeId })
    return () => {
      if (useCanvasStore.getState().focusedPromptNodeId === editingNodeId) {
        useCanvasStore.setState({ focusedPromptNodeId: null })
      }
    }
  }, [open, editingNodeId])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        saveRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  if (!open) return null

  return (
    <Dialog mobilePresentation="framed"
      open={open}
      onClose={onClose}
      bare
      ariaLabel={t('textEditor.title')}
      overlayClassName="fixed inset-0 z-[950] flex items-center justify-center bg-overlay p-6"
      panelClassName={`flex h-[min(760px,calc(100vh_-_48px))] w-[min(1200px,calc(100vw_-_48px))] flex-col overflow-hidden ${DIALOG_SURFACE}`}
    >
      <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-divider pl-[18px] pr-[14px]">
        <div className="flex min-w-0 items-center gap-[7px] text-[13px] text-fg">
          <Icon name="text" size={14} />
          <span>{t('textEditor.title')}</span>
          <span className="max-w-[360px] truncate text-xs text-fg-subtle">
            {title}
          </span>
        </div>
        <label className="ml-auto flex shrink-0 items-center gap-1.5 text-[11px] text-fg-subtle">
          <span>{tDoc('kindLabel')}</span>
          <NativeSelect
            value={draftKind}
            onChange={(event) =>
              setDraftKind(event.target.value as CanvasDocKind)
            }
          >
            <option value="note">{tDoc('kind.note')}</option>
            <option value="script">{tDoc('kind.script')}</option>
            <option value="shotplan">{tDoc('kind.shotplan')}</option>
            <option value="anchor">{tDoc('kind.anchor')}</option>
          </NativeSelect>
        </label>
        <IconButton
          label={t('common.close')}
          onClick={onClose}
        >
          <Icon name="close" size={14} />
        </IconButton>
      </header>

      <div className="flex shrink-0 items-center gap-2 border-b border-divider px-4 py-2 text-[11px] text-fg-subtle">
        <span className="shrink-0">{t('textEditor.markdown')}</span>
        <span className="min-w-0 truncate">
          {t('textEditor.markdownHint')}
        </span>
        <span className="ml-auto shrink-0">
          {t('textEditor.saveShortcut')}
        </span>
      </div>

      <div className="min-h-0 flex-1">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-xs text-fg-subtle">
              {t('textEditor.loading')}
            </div>
          }
        >
          <WysiwygMarkdownEditor
            ref={editorRef}
            initialMarkdown={initialText}
            onChange={setDraft}
          />
        </Suspense>
      </div>

      <footer className="flex h-[52px] shrink-0 items-center justify-end gap-2 px-4">
        <span className="mr-auto text-[11px] text-fg-subtle">
          {t('textEditor.chars', { count: draft.length })}
        </span>
        <Button variant="secondary" size="sm" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button variant="primary" size="sm" onClick={save}>
          {t('textEditor.save')}
        </Button>
      </footer>
    </Dialog>
  )
}
