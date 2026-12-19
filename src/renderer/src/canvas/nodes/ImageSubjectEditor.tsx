import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { OutputRef } from '@shared/canvas-schema'
import type { ImageSubjectMark } from '@shared/generation'
import {
  buildImageSubjectPrompt,
  imageSubjectRefs,
  type SubjectEditMode
} from '@shared/subject-edit-prompt'
import { Button, Dialog, Textarea } from '../../components/ui'
import { assetUrl } from '../../lib/asset-url'
import { useSettingsStore } from '../../stores/settings'
import { useCanvasStore } from '../../stores/canvas'
import { useLibraryStore } from '../../stores/library'
import { useUIStore, type InlineEditorState } from '../../stores/ui'
import { listImageModels, runImageOperation } from './inline-generation'
import { InlineModelField } from './InlineModelField'
import { NodeEditOverlayShell } from './NodeEditOverlayShell'
import { useBoxEditor } from './useBoxEditor'
import { BoxHandles } from './BoxHandles'

interface ImageSubjectEditorProps {
  editor: InlineEditorState
  current: OutputRef
  rect: { left: number; top: number; width: number; height: number }
}

const MODE_LABEL_KEY = {
  remove: 'subjectRun.modeRemove',
  modify: 'subjectRun.modeModify',
  replace: 'subjectRun.modeReplace'
} as const satisfies Record<SubjectEditMode, string>

function modeOf(editor: InlineEditorState): SubjectEditMode {
  if (editor.subjectMode) return editor.subjectMode
  if (editor.operationId === 'subject-modify') return 'modify'
  if (editor.operationId === 'subject-replace') return 'replace'
  return 'remove'
}

function loadImage(src: string, failureMessage: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(failureMessage))
    image.src = src
  })
}

export function ImageSubjectEditor({
  editor,
  current,
  rect
}: ImageSubjectEditorProps): React.ReactNode {
  const { t } = useTranslation('canvas-overlays')
  const providers = useSettingsStore((state) => state.providers)
  const showToast = useUIStore((state) => state.showToast)
  const close = useUIStore((state) => state.closeInlineEditor)

  const [mode, setMode] = useState<SubjectEditMode>(() => modeOf(editor))
  const [marks, setMarks] = useState<ImageSubjectMark[]>([])
  const [description, setDescription] = useState('')
  const [replaceImage, setReplaceImage] = useState<string | null>(null)
  const [modelKey, setModelKey] = useState('')
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerTab, setPickerTab] = useState<'canvas' | 'library'>('canvas')

  const { box, setBox, startDrag } = useBoxEditor(
    rect.width,
    rect.height,
    { x: 0, y: 0, width: 0, height: 0 },
    editor.nodeId
  )
  const drawingRef = useRef<{ x: number; y: number } | null>(null)

  const models = listImageModels(providers)
  const available = models.filter((item) => !item.disabled)
  const activeModel =
    models.find((item) => item.key === modelKey) ?? available[0] ?? models[0]

  useEffect(() => {
    if (modelKey) return
    const first = available[0]?.key ?? models[0]?.key
    if (first) setModelKey(first)
  }, [available, modelKey, models])

  const imageWidth = Math.max(1, Math.round(current.width ?? 1))
  const imageHeight = Math.max(1, Math.round(current.height ?? 1))
  const label = t(MODE_LABEL_KEY[mode])

  const cropCurrent = async (): Promise<ImageSubjectMark | null> => {
    if (box.width <= 0 || box.height <= 0) return null
    const image = await loadImage(
      assetUrl(current.path, current.scope),
      t('imageSubject.imageLoadFailed')
    )
    const scaleX = imageWidth / Math.max(1, rect.width)
    const scaleY = imageHeight / Math.max(1, rect.height)
    const sx = box.x * scaleX
    const sy = box.y * scaleY
    const sw = box.width * scaleX
    const sh = box.height * scaleY
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sw))
    canvas.height = Math.max(1, Math.round(sh))
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
    return {
      id: 'subject-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      rect: { x: sx, y: sy, width: sw, height: sh },
      imageDataUrl: canvas.toDataURL('image/png'),
      ...(mode === 'modify' && description.trim()
        ? { description: description.trim() }
        : {}),
      ...(mode === 'replace' && replaceImage
        ? { replaceImageDataUrl: replaceImage }
        : {})
    }
  }

  const addMark = async (): Promise<void> => {
    if (running) return
    if (box.width <= 0 || box.height <= 0) {
      setError(t('imageSubject.selectSubjectToEdit'))
      return
    }
    try {
      const mark = await cropCurrent()
      if (!mark) {
        setError(t('imageSubject.cropFailed'))
        return
      }
      setMarks((prev) => [...prev, mark])
      setBox({ x: 0, y: 0, width: 0, height: 0 })
      setDescription('')
      setReplaceImage(null)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('imageSubject.cropError'))
    }
  }

  const nodes = useCanvasStore((state) => state.nodes)
  const allAssets = useLibraryStore((state) => state.allAssets)
  const refreshLibrary = useLibraryStore((state) => state.refresh)

  useEffect(() => {
    void refreshLibrary()
  }, [refreshLibrary])

  const replaceOptions = useMemo(() => {
    const fromCanvas = nodes
      .filter((node) => node.type === 'cine')
      .flatMap((node) => {
        const output =
          (node.data.outputs ?? []).find(
            (entry) => entry.id === node.data.selectedOutputId
          ) ?? node.data.outputs?.[0]
        if (!output || output.kind !== 'image') return []
        return [{
          path: output.path,
          scope: (output.scope ?? 'project') as 'project' | 'global',
          name: node.data.title,
          thumb: output.path
        }]
      })
    const fromLibrary = allAssets
      .filter((asset) => asset.kind === 'image')
      .map((asset) => ({
        path: asset.path,
        scope: 'global' as const,
        name: asset.name,
        thumb: asset.thumbnail ?? asset.path
      }))
    return { canvas: fromCanvas, library: fromLibrary }
  }, [nodes, allAssets])

  const chooseReplace = async (option: {
    path: string
    scope: 'project' | 'global'
  }): Promise<void> => {
    setPicking(true)
    try {
      const { dataUrl } = await window.api.media.readImageDataUrl(
        option.path,
        option.scope
      )
      setReplaceImage(dataUrl)
      setPickerOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('imageSubject.readReplaceFailed'))
    } finally {
      setPicking(false)
    }
  }

  const pickLocalReplace = async (): Promise<void> => {
    setPicking(true)
    try {
      const picked = await window.api.library.pickImageDataUrl()
      if (picked) {
        setReplaceImage(picked.dataUrl)
        setPickerOpen(false)
      }
    } catch {
      // 用户取消
    } finally {
      setPicking(false)
    }
  }


  const submit = async (): Promise<void> => {
    if (running) return
    if (!activeModel || activeModel.disabled) {
      setError(activeModel?.reason ?? t('imageSubject.noImageModel'))
      return
    }
    if (!marks.length && box.width <= 0) {
      setError(t('imageSubject.selectSubjectToGenerate'))
      return
    }
    if (
      mode === 'replace' &&
      !replaceImage &&
      !marks.some((mark) => mark.replaceImageDataUrl)
    ) {
      setError(t('imageSubject.replaceRequired'))
      return
    }
    setError(null)
    setRunning(true)
    try {
      const pending = await cropCurrent()
      // 修改描述/替换图是提交时输入的话，补到没带这些信息的已添加主体上，
      // 避免「先添加主体、再填描述/选替换图」时请求里是空描述或缺替换图。
      const all = (pending ? [...marks, pending] : marks).map((mark) => {
        if (mode === 'modify') {
          const text = mark.description?.trim() || description.trim()
          return text ? { ...mark, description: text } : mark
        }
        if (mode === 'replace' && !mark.replaceImageDataUrl && replaceImage) {
          return { ...mark, replaceImageDataUrl: replaceImage }
        }
        return mark
      })
      if (mode === 'modify' && !all.some((mark) => mark.description?.trim())) {
        setError(t('imageSubject.descriptionRequired'))
        return
      }
      if (mode === 'replace' && all.some((mark) => !mark.replaceImageDataUrl)) {
        setError(t('imageSubject.replaceRequired'))
        return
      }
      const prompt = buildImageSubjectPrompt(mode, all)
      const ratio = (() => {
        const r = imageWidth / Math.max(1, imageHeight)
        const options: Array<[number, string]> = [
          [1, '1:1'], [16 / 9, '16:9'], [9 / 16, '9:16'],
          [4 / 3, '4:3'], [3 / 4, '3:4'], [21 / 9, '21:9']
        ]
        return options.reduce((best, option) =>
          Math.abs(Math.log(r / option[0])) < Math.abs(Math.log(r / best[0]))
            ? option
            : best
        )[1]
      })()
      // 只发原图 + 框选裁图，让模型按参考图匹配主体；不传 mask，避免整图重绘
      const targetId = runImageOperation({
        nodeId: editor.nodeId,
        current,
        opId: editor.operationId,
        label,
        prompt,
        modelKey: activeModel.key,
        model: activeModel.model,
        params: {
          size: imageWidth >= 2048 || imageHeight >= 2048 ? '2K' : '1K',
          ratio
        },
        extraRefs: imageSubjectRefs(mode, all).map((path) => ({
          path,
          role: 'reference' as const
        }))
      })
      if (!targetId) {
        setError(t('imageSubject.createNodeFailed'))
        return
      }
      showToast(t('imageSubject.submitted', { label }))
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('imageSubject.submitFailed'))
    } finally {
      setRunning(false)
    }
  }

  return (
    <>
    <NodeEditOverlayShell
      open
      nodeId={editor.nodeId}
      rect={rect}
      mode="mask"
      title={label}
      icon="droplet"
      onClose={close}
      panelWidth={Math.min(560, Math.max(360, rect.width))}
      panelHeight={420}
      panelClassName="flex flex-col gap-2.5"
      overlay={
        <div
          className="absolute inset-0 cursor-crosshair"
          onPointerDown={(event) => {
            if (running || event.button !== 0) return
            const bounds = event.currentTarget.getBoundingClientRect()
            const point = {
              x: event.clientX - bounds.left,
              y: event.clientY - bounds.top
            }
            drawingRef.current = point
            setBox({ x: point.x, y: point.y, width: 0, height: 0 })
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            const start = drawingRef.current
            if (!start) return
            const bounds = event.currentTarget.getBoundingClientRect()
            const x = event.clientX - bounds.left
            const y = event.clientY - bounds.top
            setBox({
              x: Math.min(start.x, x),
              y: Math.min(start.y, y),
              width: Math.abs(x - start.x),
              height: Math.abs(y - start.y)
            })
          }}
          onPointerUp={() => {
            drawingRef.current = null
          }}
        >
          {box.width > 0 && box.height > 0 ? (
            <div
              className="absolute cursor-move"
              style={{
                left: box.x,
                top: box.y,
                width: box.width,
                height: box.height,
                borderStyle: 'solid',
                borderColor: 'var(--selection-line)',
                borderWidth: 1,
                boxShadow: '0 0 0 1px var(--overlay)'
              }}
              onPointerDown={startDrag('move')}
            >
              <span className="pointer-events-none absolute -left-px -top-5 flex h-[18px] min-w-[18px] items-center justify-center rounded-pill bg-surface-raised px-1 text-[10px] font-medium text-fg shadow-float">
                {marks.length + 1}
              </span>
              <BoxHandles startDrag={startDrag} />
            </div>
          ) : null}
        </div>
      }
      panel={
        <>
          <InlineModelField
            models={models}
            value={activeModel?.key ?? ''}
            onChange={setModelKey}
            label={t('imageSubject.model', { label })}
            disabled={running}
          />

          {mode === 'modify' ? (
            <Textarea
              value={description}
              placeholder={t('imageSubject.descriptionPlaceholder')}
              onChange={(event) => setDescription(event.target.value)}
              className="!h-[44px] !min-h-[44px] !resize-none !text-[12px]"
              disabled={running}
            />
          ) : null}

          {mode === 'replace' ? (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="none"
                className="!h-7 !px-2 !text-[11px]"
                disabled={running || picking}
                onClick={() => setPickerOpen(true)}
              >
                {replaceImage ? t('imageSubject.changeReplace') : t('imageSubject.selectReplace')}
              </Button>
              {replaceImage ? (
                <img src={replaceImage} alt="" className="h-7 w-7 rounded object-cover" />
              ) : null}
            </div>
          ) : null}

          {box.width > 0 || marks.length > 0 ? (
            <div className="flex items-center gap-1.5">
              {box.width > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!h-7 !rounded-md !px-2 !text-[11px] !font-normal"
                  onClick={() => void addMark()}
                  disabled={running}
                >
                  {marks.length > 0
                    ? t('imageSubject.addSubjectN', { index: marks.length + 1 })
                    : t('imageSubject.addSubject')}
                </Button>
              ) : null}
              <span className="text-[11px] text-fg-subtle">
                {marks.length > 0
                  ? t('imageSubject.addedSubjects', { count: marks.length })
                  : box.width > 0
                    ? t('imageSubject.boxSubject')
                    : ''}
              </span>
              {marks.length > 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!h-7 !px-1 !text-[11px] !font-normal"
                  onClick={() => setMarks([])}
                >
                  {t('imageSubject.clear')}
                </Button>
              ) : null}
            </div>
          ) : null}

          <div className="text-[10.5px] text-fg-subtle">
            {box.width > 0
              ? marks.length > 0
                ? t('imageSubject.boxSubjectN', { index: marks.length + 1 })
                : t('imageSubject.boxSubject1Hint')
              : marks.length > 0
                ? t('imageSubject.subjectsReady')
                : t('imageSubject.selectSubjectFirst')}
          </div>

          {!activeModel || activeModel.disabled ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {activeModel?.reason ?? t('imageSubject.noImageModelHint')}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-md bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] px-2 py-1.5 text-[11px] text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex shrink-0 items-center justify-between gap-2 pt-2">
            <div className="text-[10.5px] text-fg-subtle">{t('imageSubject.markedHint')}</div>
            <div className="flex items-center gap-1.5">
              <Button type="button" variant="ghost" size="sm" onClick={close} disabled={running}>
                {t('common.cancel')}
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={() => void submit()} disabled={running}>
                {running ? t('common.submitting') : t('common.generate')}
              </Button>
            </div>
          </div>
        </>
      }
    />
      <Dialog mobilePresentation="framed"
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={t('imageSubject.pickerTitle')}
        size='lg'
        overlayClassName='!z-[1200]'
      >
        <div className='flex flex-col gap-3'>
          <div className='flex items-center gap-1.5'>
            <Button type='button' size='sm' variant={pickerTab === 'canvas' ? 'primary' : 'secondary'} onClick={() => setPickerTab('canvas')}>{t('imageSubject.canvas')}</Button>
            <Button type='button' size='sm' variant={pickerTab === 'library' ? 'primary' : 'secondary'} onClick={() => setPickerTab('library')}>{t('imageSubject.library')}</Button>
            <Button type='button' size='sm' variant='secondary' className='ml-auto' onClick={() => void pickLocalReplace()}>{t('imageSubject.local')}</Button>
          </div>
          <div className='grid max-h-[340px] grid-cols-6 gap-2 overflow-y-auto'>
            {(pickerTab === 'canvas' ? replaceOptions.canvas : replaceOptions.library).map((item) => (
              <Button
                key={item.scope + ':' + item.path}
                type='button'
                variant='ghost'
                size='none'
                className='aspect-square overflow-hidden !rounded-md !border !border-transparent !p-0 hover:!border-border-strong'
                title={item.name}
                disabled={picking}
                onClick={() => void chooseReplace(item)}
              >
                <img src={assetUrl(item.thumb, item.scope)} alt='' className='h-full w-full object-cover' />
              </Button>
            ))}
          </div>
          {(pickerTab === 'canvas' ? replaceOptions.canvas : replaceOptions.library).length === 0 ? (
            <div className='py-8 text-center text-xs text-fg-subtle'>
              {pickerTab === 'canvas' ? t('imageSubject.noCanvasImages') : t('imageSubject.noLibraryImages')}
            </div>
          ) : null}
        </div>
      </Dialog>
    </>
  )
}
