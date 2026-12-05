import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import {
  NODE_META,
  TITLE_HEIGHT,
  type NodeKind,
  type OutputRef
} from '@shared/canvas-schema'
import type {
  LibraryAsset,
  LibraryFolderNode,
  PromptTemplate,
  TemplateInput
} from '@shared/library-schema'
import { PROMPT_FOLDER, POSES_FOLDER, STYLE_FOLDER } from '@shared/library-schema'
import type { PoseGroup } from '@shared/pose-schema'
import { WORKFLOW_FOLDER } from '@shared/workflow-schema'
import { Icon } from '../../components/Icon'
import {
  Button,
  DIALOG_PANEL,
  Dialog,
  IconButton,
  Input
} from '../../components/ui'
import { isGroupNode, useCanvasStore } from '../../stores/canvas'
import { fitNodeToMedia, probeMediaSize } from '../../canvas/media-size'
import { useLibraryStore } from '../../stores/library'
import { useUIStore } from '../../stores/ui'
import { AssetGrid } from './AssetGrid'
import { FolderTree } from './FolderTree'
import { NameDialog } from './NameDialog'
import { StyleFolderGrid, filterStyles } from './StyleFolderGrid'
import { PoseFolderGrid, filterPoses } from './PoseFolderGrid'
import { PoseCategoryDialog } from './PoseCategoryDialog'
import { PoseForm } from '../../canvas/PoseForm'
import { TemplateDialog } from './TemplateDialog'
import { TemplateGrid } from './TemplateGrid'
import { WorkflowGrid } from './WorkflowGrid'
import { useProjectStore } from '../../stores/project'
import { folderLabel } from './folder-labels'

type NameDialogState =
  | { kind: 'create-folder'; parent: string }
  | { kind: 'rename-folder'; node: LibraryFolderNode }
  | { kind: 'rename-asset'; asset: LibraryAsset }
  | null

function toOutput(asset: LibraryAsset): OutputRef {
  return {
    id: asset.path,
    path: asset.path,
    scope: 'global',
    kind: asset.kind === 'template' ? 'image' : asset.kind,
    createdAt: asset.modifiedAt,
    model: '资产库'
  }
}

/** 特殊库由程序管理，侧栏只展示一级入口，内部目录不暴露。 */
const SPECIAL_FOLDERS = new Set<string>([
  STYLE_FOLDER,
  POSES_FOLDER,
  PROMPT_FOLDER,
  WORKFLOW_FOLDER
])

function withSpecialCounts(
  nodes: LibraryFolderNode[],
  styleCount: number,
  templateCount: number,
  poseCount: number
): LibraryFolderNode[] {
  return nodes.map((node) => {
    const special = SPECIAL_FOLDERS.has(node.path)
    return {
      ...node,
      assetCount:
        node.path === STYLE_FOLDER
          ? styleCount
          : node.path === PROMPT_FOLDER
            ? templateCount
            : node.path === POSES_FOLDER
              ? poseCount
              : node.assetCount,
      children: special
        ? []
        : withSpecialCounts(
            node.children,
            styleCount,
            templateCount,
            poseCount
          )
    }
  })
}

async function addAssetToCanvas(asset: LibraryAsset): Promise<void> {
  const store = useCanvasStore.getState()
  const kind: NodeKind =
    asset.kind === 'video'
      ? 'video'
      : asset.kind === 'audio'
        ? 'audio'
        : 'image'
  const meta = NODE_META[kind]
  const { viewport } = store
  const center = {
    x: (window.innerWidth / 2 - viewport.x) / viewport.zoom,
    y: (window.innerHeight / 2 - viewport.y) / viewport.zoom
  }

  const output = toOutput(asset)
  const size = await probeMediaSize(output.path)
  const id = store.addNode(kind, {
    x: center.x - meta.width / 2,
    y: center.y - (meta.height + TITLE_HEIGHT) / 2
  })

  store.patchNodeData(id, {
    title: asset.name,
    status: 'done',
    assetOnly: true,
    outputs: [{ ...output, width: size?.width, height: size?.height }],
    selectedOutputId: output.id
  })
  fitNodeToMedia(id, size)
}

/**
 * 移动资产后同步当前画布中的全局引用，避免节点断图。
 * 其他项目里的旧引用无法自动跟随。
 */
function syncCanvasAssetPath(oldPath: string, nextPath: string): void {
  const store = useCanvasStore.getState()

  for (const node of store.nodes) {
    if (isGroupNode(node)) continue
    if (
      node.type !== 'cine' &&
      node.type !== 'film' &&
      node.type !== 'studio'
    ) {
      continue
    }
    const outputs = node.data.outputs
    if (!outputs) continue

    let changed = false
    const nextOutputs = outputs.map((output) => {
      if (output.scope !== 'global' || output.path !== oldPath) return output
      changed = true
      return { ...output, path: nextPath }
    })

    if (!changed) continue
    if (node.type === 'cine')
      store.patchNodeData(node.id, { outputs: nextOutputs })
    else if (node.type === 'studio') {
      store.patchStudioNode(node.id, { outputs: nextOutputs })
    }
  }
}

export function LibraryWindow() {
  const { t } = useTranslation('library')
  const open = useLibraryStore((state) => state.panelOpen)
  const mode = useLibraryStore((state) => state.mode)
  const root = useLibraryStore((state) => state.root)
  const tree = useLibraryStore((state) => state.tree)
  const folder = useLibraryStore((state) => state.folder)
  const assets = useLibraryStore((state) => state.assets)
  const templates = useLibraryStore((state) => state.templates)
  const styles = useLibraryStore((state) => state.styles)
  const loadStyles = useLibraryStore((state) => state.loadStyles)
  const poses = useLibraryStore((state) => state.poses)
  const loadPoses = useLibraryStore((state) => state.loadPoses)
  const poseCategories = useLibraryStore((state) => state.poseCategories)
  const loadPoseCategories = useLibraryStore((state) => state.loadPoseCategories)
  const deletePose = useLibraryStore((state) => state.deletePose)
  const loading = useLibraryStore((state) => state.loading)
  const error = useLibraryStore((state) => state.error)
  const pendingAdds = useLibraryStore((state) => state.pendingAdds)
  const close = useLibraryStore((state) => state.closePanel)
  const setFolder = useLibraryStore((state) => state.setFolder)
  const createFolder = useLibraryStore((state) => state.createFolder)
  const renameFolder = useLibraryStore((state) => state.renameFolder)
  const deleteFolder = useLibraryStore((state) => state.deleteFolder)
  const importAssets = useLibraryStore((state) => state.importAssets)
  const confirmAdd = useLibraryStore((state) => state.confirmAdd)
  const renameAsset = useLibraryStore((state) => state.renameAsset)
  const moveAsset = useLibraryStore((state) => state.moveAsset)
  const deleteAsset = useLibraryStore((state) => state.deleteAsset)
  const setAssetTags = useLibraryStore((state) => state.setAssetTags)
  const reveal = useLibraryStore((state) => state.reveal)
  const revealRoot = useLibraryStore((state) => state.revealRoot)
  const saveTemplate = useLibraryStore((state) => state.saveTemplate)
  const deleteTemplate = useLibraryStore((state) => state.deleteTemplate)
  const workflows = useLibraryStore((state) => state.workflows)
  const loadWorkflows = useLibraryStore((state) => state.loadWorkflows)
  const renameWorkflow = useLibraryStore((state) => state.renameWorkflow)
  const deleteWorkflow = useLibraryStore((state) => state.deleteWorkflow)

  const insertPrompt = useUIStore((state) => state.insertPrompt)
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  const [query, setQuery] = useState('')
  const [nameDialog, setNameDialog] = useState<NameDialogState>(null)
  const [templateDialog, setTemplateDialog] = useState<TemplateInput | null>(
    null
  )
  const [moveTargets, setMoveTargets] = useState<LibraryAsset[]>([])
  const [moveFolder, setMoveFolder] = useState('')
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set())
  const [concatOpen, setConcatOpen] = useState(false)
  const [concatResolution, setConcatResolution] = useState<'720p' | '1080p'>(
    '720p'
  )
  const [concatQuality, setConcatQuality] = useState<'standard' | 'high'>(
    'standard'
  )
  const [concatBusy, setConcatBusy] = useState(false)
  const [concatSubtitle, setConcatSubtitle] = useState<string | null>(null)
  const [concatBgm, setConcatBgm] = useState<string | null>(null)
  const [concatNarration, setConcatNarration] = useState<string | null>(null)
  const [concatOriginalVolume, setConcatOriginalVolume] = useState(100)
  const [concatBgmVolume, setConcatBgmVolume] = useState(25)
  const [concatNarrationVolume, setConcatNarrationVolume] = useState(100)
  const [tagTarget, setTagTarget] = useState<LibraryAsset | null>(null)
  const [tagDraft, setTagDraft] = useState('')
  const [poseFormOpen, setPoseFormOpen] = useState(false)
  const [editingPose, setEditingPose] = useState<PoseGroup | null>(null)
  const [poseCategory, setPoseCategory] = useState('全部')
  const [poseCategoryDialogOpen, setPoseCategoryDialogOpen] = useState(false)

  const isStyleFolder = folder === STYLE_FOLDER
  const isPoseFolder = folder === POSES_FOLDER
  const isWorkflowFolder = folder === WORKFLOW_FOLDER
  const filteredStyles = useMemo(
    () => filterStyles(styles, query),
    [styles, query]
  )
  const filteredPoses = useMemo(
    () =>
      filterPoses(poses, query).filter(
        (pose) => poseCategory === '全部' || pose.category === poseCategory
      ),
    [poses, query, poseCategory]
  )
  const displayTree = useMemo(() => {
    const nodes = withSpecialCounts(
      tree,
      styles.length,
      templates.length,
      poses.length
    )
    if (workflows.length === 0) return nodes
    return [
      {
        path: WORKFLOW_FOLDER,
        name: WORKFLOW_FOLDER,
        children: [],
        assetCount: workflows.length
      },
      ...nodes
    ]
  }, [tree, styles.length, templates.length, poses.length, workflows.length])
  const moveTree = useMemo(
    () => displayTree.filter((node) => !SPECIAL_FOLDERS.has(node.path)),
    [displayTree]
  )

  useEffect(() => {
    if (!open || !isStyleFolder) return
    void loadStyles()
  }, [open, isStyleFolder, loadStyles])

  useEffect(() => {
    if (!open || !isPoseFolder) return
    void loadPoses()
    void loadPoseCategories()
  }, [open, isPoseFolder, loadPoses, loadPoseCategories])

  useEffect(() => {
    if (poseCategory === '全部') return
    if (!poseCategories.some((item) => item.name === poseCategory)) {
      setPoseCategory('全部')
    }
  }, [poseCategories, poseCategory])

  useEffect(() => {
    if (!open || !isWorkflowFolder) return
    void loadWorkflows()
  }, [open, isWorkflowFolder, loadWorkflows])

  if (!open) return null

  const handleCreateFolder = (parent: string): void => {
    setNameDialog({ kind: 'create-folder', parent })
  }

  const handleConfirmName = (value: string): void => {
    if (!nameDialog) return

    if (nameDialog.kind === 'create-folder') {
      const parent = nameDialog.parent
      void createFolder(parent, value).then((node) => {
        if (node) void setFolder(node.path)
      })
    } else if (nameDialog.kind === 'rename-folder') {
      void renameFolder(nameDialog.node.path, value)
    } else {
      void renameAsset(nameDialog.asset.path, value)
    }

    setNameDialog(null)
  }

  const handleDeleteFolder = (node: LibraryFolderNode): void => {
    requestConfirm({
      title: t('window.deleteFolderTitle'),
      message: t('window.deleteFolderMessage', { name: folderLabel(node.name, t) }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => void deleteFolder(node.path)
    })
  }

  const handleDeleteAsset = (asset: LibraryAsset): void => {
    requestConfirm({
      title: t('window.deleteAssetTitle'),
      message: t('window.deleteAssetMessage', { name: asset.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => void deleteAsset(asset.path)
    })
  }

  const handleDeletePose = (group: PoseGroup): void => {
    requestConfirm({
      title: t('pose.deleteTitle'),
      message: t('pose.deleteMessage', { name: group.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => void deletePose(group.id)
    })
  }

  const handleMove = (asset: LibraryAsset): void => {
    setMoveTargets([asset])
    setMoveFolder('')
  }

  const handleConfirmMove = async (): Promise<void> => {
    if (moveTargets.length === 0 || !moveFolder) return

    const targets = [...moveTargets]
    for (const asset of targets) {
      const next = await moveAsset(asset.path, moveFolder)
      if (next) syncCanvasAssetPath(asset.path, next)
    }

    setMoveTargets([])
    setMoveFolder('')
    setSelectedPaths(new Set())
    showToast(
      t('window.moveToast', { count: targets.length, folder: moveFolder })
    )
  }

  const selectedAssets = assets.filter((asset) => selectedPaths.has(asset.path))
  const selectedVideos = selectedAssets.filter(
    (asset) => asset.kind === 'video'
  )
  const canConcat =
    selectedVideos.length >= 2 &&
    selectedVideos.length === selectedAssets.length

  const addWorkflowToCanvas = async (
    workflow: (typeof workflows)[number]
  ): Promise<void> => {
    const store = useCanvasStore.getState()
    const { viewport } = store
    const offset = {
      x: (window.innerWidth / 2 - viewport.x) / viewport.zoom - 300,
      y: (window.innerHeight / 2 - viewport.y) / viewport.zoom - 200
    }

    try {
      const result = await window.api.workflow.apply(workflow.slug, offset)
      store.loadCanvas(
        result.canvas.nodes as never,
        result.canvas.edges as never,
        result.canvas.viewport
      )
      useCanvasStore.getState().onNodesChange(
        result.nodeIds.map((id) => ({
          id,
          type: 'select' as const,
          selected: true
        }))
      )
      showToast(t('window.addedWorkflow', { name: workflow.name }))
      useUIStore.getState().requestFitView()
      if (result.warnings.length > 0) {
        showToast(result.warnings[0], 'error')
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : String(error),
        'error'
      )
    }
  }

  const handleSelectFolder = (path: string): void => {
    setSelectedPaths(new Set())
    setSelectionMode(false)
    void setFolder(path)
  }

  const toggleSelect = (asset: LibraryAsset): void => {
    setSelectedPaths((current) => {
      const next = new Set(current)
      if (next.has(asset.path)) next.delete(asset.path)
      else next.add(asset.path)
      return next
    })
  }

  const handleBatchDelete = (): void => {
    if (selectedAssets.length === 0) return
    const targets = [...selectedAssets]

    requestConfirm({
      title: t('window.batchDeleteTitle'),
      message: t('window.batchDeleteMessage', { count: targets.length }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: async () => {
        for (const asset of targets) {
          await deleteAsset(asset.path)
        }
        setSelectedPaths(new Set())
        showToast(t('window.deletedAssets', { count: targets.length }))
      }
    })
  }

  const handleConcat = async (): Promise<void> => {
    if (!canConcat) return

    setConcatBusy(true)
    try {
      const result = await window.api.export.concatVideos(
        selectedVideos.map((asset) => asset.path),
        {
          resolution: concatResolution,
          quality: concatQuality,
          ...(concatSubtitle ? { subtitlePath: concatSubtitle } : {}),
          ...(concatBgm ? { bgmPath: concatBgm } : {}),
          ...(concatNarration ? { narrationPath: concatNarration } : {}),
          originalVolume: concatOriginalVolume / 100,
          bgmVolume: concatBgmVolume / 100,
          narrationVolume: concatNarrationVolume / 100
        }
      )

      if (result.ok) {
        showToast(t('window.concatDone', { path: result.path ?? '' }))
        setConcatOpen(false)
        setSelectionMode(false)
        setSelectedPaths(new Set())
        setConcatSubtitle(null)
        setConcatBgm(null)
        setConcatNarration(null)
        setConcatOriginalVolume(100)
        setConcatBgmVolume(25)
        setConcatNarrationVolume(100)
      } else if (!result.canceled) {
        showToast(result.error ?? t('window.concatFailed'), 'error')
      }
    } finally {
      setConcatBusy(false)
    }
  }

  const handleSaveTags = async (): Promise<void> => {
    if (!tagTarget) return

    const tags = tagDraft
      .split(/[,，]/)
      .map((tag) => tag.trim())
      .filter(Boolean)

    await setAssetTags(tagTarget.path, tags)
    setTagTarget(null)
    setTagDraft('')
    showToast(
      tags.length > 0
        ? t('window.tagSaved', { count: tags.length })
        : t('window.tagCleared')
    )
  }

  const handleExport = (asset: LibraryAsset): void => {
    void window.api.export
      .asset(asset.path, asset.name, 'global')
      .then((result) => {
        if (result.ok) showToast(t('window.exported', { path: result.path ?? '' }))
        else if (!result.canceled)
          showToast(result.error ?? t('common.exportFailed'), 'error')
      })
  }

  const handleAddToCanvas = (asset: LibraryAsset): void => {
    void addAssetToCanvas(asset)
    showToast(t('window.addToCanvas', { name: asset.name }))
    close()
  }

  const handleImport = (): void => {
    void importAssets().then((imported) => {
      if (imported.length > 0)
        showToast(t('window.importDone', { count: imported.length }))
    })
  }

  const handleUseTemplate = (template: PromptTemplate): void => {
    insertPrompt(template.prompt)
    showToast(t('window.insertTemplate', { name: template.name }))
    close()
  }

  const handleSaveTemplate = (input: TemplateInput): void => {
    void saveTemplate(input).then((ok) => {
      if (!ok) {
        showToast(t('window.templateFailed'), 'error')
        return
      }
      setTemplateDialog(null)
      showToast(t('window.templateSaved'))
    })
  }

  const handleDeleteTemplate = (template: PromptTemplate): void => {
    if (template.source === 'official') {
      showToast(t('window.officialDeleteBlocked'), 'error')
      return
    }
    requestConfirm({
      title: t('window.deleteTemplateTitle'),
      message: t('window.deleteTemplateMessage', { name: template.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => void deleteTemplate(template.id)
    })
  }

  const handleConfirmAdd = (): void => {
    if (!folder) {
      showToast(t('window.noFolder'), 'error')
      return
    }

    void confirmAdd(folder).then((saved) => {
      if (saved.length === 1) {
        showToast(t('window.addToLibrary', { path: saved[0].path }))
      } else if (saved.length > 1) {
        showToast(t('window.addToLibraryMulti', { count: saved.length }))
      }
    })
  }

  const segments = folder ? folder.split('/') : []
  const isTemplateFolder = folder === PROMPT_FOLDER
  const concatNotes = [
    concatBgm ? t('window.concatNoteBgm') : null,
    concatNarration ? t('window.concatNoteNarration') : null,
    concatSubtitle ? t('window.concatNoteSubtitle') : null
  ].filter((note): note is string => Boolean(note))

  return createPortal(
    <div
      className="fixed inset-0 z-[250] flex items-center justify-center bg-overlay"
      onPointerDown={close}
    >
      <div
        data-testid="library-window"
        className="flex h-[min(720px,calc(100vh-80px))] w-[min(1120px,calc(100vw-64px))] flex-col overflow-hidden rounded-panel border border-border bg-surface-raised shadow-float"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-divider pl-[18px] pr-3">
          <div className="flex min-w-0 items-center gap-2 text-sm text-fg">
            <Icon name="library" size={16} />
            <span>
              {mode === 'pick' ? t('window.chooseFolder') : t('window.title')}
            </span>
            {mode === 'pick' && pendingAdds.length > 0 ? (
              <span className="max-w-[320px] truncate text-xs text-fg-muted">
                ·{' '}
                {pendingAdds.length === 1
                  ? pendingAdds[0].name
                  : t('window.pendingCount', { count: pendingAdds.length })}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex h-7 items-center gap-1.5 rounded-md border border-border bg-surface-raised px-[9px] text-fg-subtle focus-within:border-border-strong">
              <Icon name="search" size={13} />
              <Input
                size="sm"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={
                  isWorkflowFolder
                    ? t('window.searchWorkflow')
                    : isStyleFolder
                      ? t('window.searchStyle')
                      : isPoseFolder
                        ? t('window.searchPose')
                        : t('window.searchCurrent')
                }
                className="!w-[180px] !rounded-none !border-0 !bg-transparent !p-0 focus:!border-0"
              />
            </div>
            {mode === 'browse' && !isTemplateFolder && !isStyleFolder && !isWorkflowFolder && !isPoseFolder ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSelectionMode((current) => !current)
                  setSelectedPaths(new Set())
                }}
              >
                {selectionMode ? t('window.selectExit') : t('window.select')}
              </Button>
            ) : null}
            <IconButton
              label={t('window.openRoot')}
              size="sm"
              onClick={() => void revealRoot()}
            >
              <Icon name="folder" size={14} />
            </IconButton>
            <IconButton label={t('common.close')} size="sm" onClick={close}>
              <Icon name="close" size={14} />
            </IconButton>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className="flex w-[248px] shrink-0 flex-col border-r border-divider bg-surface-raised">
            <FolderTree
              tree={displayTree}
              current={folder}
              readOnly={
                isStyleFolder ||
                isPoseFolder ||
                isTemplateFolder ||
                isWorkflowFolder
              }
              onSelect={handleSelectFolder}
              onCreate={handleCreateFolder}
              onRename={(node) =>
                setNameDialog({ kind: 'rename-folder', node })
              }
              onDelete={handleDeleteFolder}
            />
            <div
              className="shrink-0 truncate border-t border-divider px-3 py-[9px] text-[10.5px] text-fg-subtle"
              title={root}
            >
              {root}
            </div>
          </aside>

          <main className="min-w-0 flex-1 overflow-y-auto px-[18px] pb-5 pt-[14px]">
            <div className="mb-[14px] flex items-center gap-0.5 text-xs text-fg-subtle">
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="cursor-pointer rounded-md px-1 py-0.5 text-xs text-fg-muted"
                onClick={() => handleSelectFolder('')}
              >
                {t('common.all')}
              </Button>
              {segments.map((segment, index) => {
                const path = segments.slice(0, index + 1).join('/')
                return (
                  <span key={path} className="flex items-center gap-0.5">
                    <Icon name="chevron-right" size={10} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="none"
                      className="cursor-pointer rounded-md px-1 py-0.5 text-xs text-fg-muted"
                      onClick={() => handleSelectFolder(path)}
                    >
                      {folderLabel(segment, t)}
                    </Button>
                  </span>
                )
              })}
              {isTemplateFolder ? (
                <>
                  <div className="flex-1" />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="shrink-0 whitespace-nowrap"
                    onClick={() =>
                      setTemplateDialog({ name: '', kind: 'image', prompt: '' })
                    }
                  >
                    <Icon name="plus" size={12} />
                    {t('window.newTemplate')}
                  </Button>
                </>
              ) : null}
              {isPoseFolder ? (
                <>
                  <div className="flex-1" />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="shrink-0 whitespace-nowrap"
                    onClick={() => {
                      setEditingPose(null)
                      setPoseFormOpen(true)
                    }}
                  >
                    <Icon name="plus" size={12} />
                    {t('window.newPose')}
                  </Button>
                </>
              ) : null}
            </div>

            {error ? (
              <div className="mb-3 break-all rounded-md bg-danger/8 px-2.5 py-2 text-xs leading-[1.6] text-danger">
                {error}
              </div>
            ) : null}
            {loading ? (
              <div className="py-10 text-center text-xs text-fg-subtle">
                {t('common.loading')}
              </div>
            ) : null}

            {!loading && isTemplateFolder ? (
              <TemplateGrid
                templates={templates}
                query={query}
                onUse={handleUseTemplate}
                onEdit={(template) => {
                  if (template.source === 'official') {
                    showToast(t('window.officialEditBlocked'), 'error')
                    return
                  }
                  setTemplateDialog(template)
                }}
                onDelete={handleDeleteTemplate}
              />
            ) : null}

            {!loading && isWorkflowFolder ? (
              <WorkflowGrid
                workflows={workflows}
                query={query}
                onAddToCanvas={(workflow) => void addWorkflowToCanvas(workflow)}
                onRename={(slug, name) => void renameWorkflow(slug, name)}
                onDelete={(workflow) =>
                  requestConfirm({
                    title: t('window.deleteWorkflowTitle'),
                    message: t('window.deleteWorkflowMessage', {
                      name: workflow.name
                    }),
                    confirmLabel: t('common.delete'),
                    danger: true,
                    onConfirm: () => void deleteWorkflow(workflow.slug)
                  })
                }
                onExport={(workflow) => {
                  void window.api.workflow
                    .export(workflow.slug)
                    .then((result) => {
                      if (result.ok) showToast(t('window.workflowExported'))
                      else if (!result.canceled)
                        showToast(result.error ?? t('common.exportFailed'), 'error')
                    })
                }}
                onCreateProject={(workflow) => {
                  close()
                  void useProjectStore.getState().startNew(workflow.slug)
                }}
              />
            ) : null}

            {!loading && isStyleFolder ? (
              <>
                <div className="mb-3 text-[11px] text-fg-subtle">
                  {t('window.styleFolderHint')}
                </div>
                <StyleFolderGrid styles={styles} query={query} />
              </>
            ) : null}

            {!loading && isPoseFolder ? (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                  <Button
                    size="xs"
                    variant={poseCategory === '全部' ? 'primary' : 'ghost'}
                    onClick={() => setPoseCategory('全部')}
                  >
                    {t('common.all')}
                  </Button>
                  {poseCategories.map((item) => (
                    <Button
                      key={item.name}
                      size="xs"
                      variant={poseCategory === item.name ? 'primary' : 'ghost'}
                      onClick={() => setPoseCategory(item.name)}
                    >
                      {item.name}
                    </Button>
                  ))}
                  <Button
                    size="xs"
                    variant="ghost"
                    className="ml-auto shrink-0"
                    onClick={() => setPoseCategoryDialogOpen(true)}
                  >
                    <Icon name="settings" size={12} />
                    {t('pose.categoryManage')}
                  </Button>
                </div>
                <PoseFolderGrid
                  poses={filteredPoses}
                  query={query}
                  onEdit={(group) => {
                    setEditingPose(group)
                    setPoseFormOpen(true)
                  }}
                  onDelete={handleDeletePose}
                />
              </>
            ) : null}

            {!loading && !isTemplateFolder && !isStyleFolder && !isWorkflowFolder && !isPoseFolder ? (
              <AssetGrid
                assets={assets}
                query={query}
                selectionMode={selectionMode}
                selectedPaths={selectedPaths}
                onToggleSelect={toggleSelect}
                onAddToCanvas={handleAddToCanvas}
                onExport={handleExport}
                onMove={handleMove}
                onRename={(asset) =>
                  setNameDialog({ kind: 'rename-asset', asset })
                }
                onEditTags={(asset) => {
                  setTagTarget(asset)
                  setTagDraft((asset.tags ?? []).join(', '))
                }}
                onDelete={handleDeleteAsset}
                onReveal={(asset) => void reveal(asset.path)}
              />
            ) : null}
          </main>
        </div>

        <footer className="flex h-14 shrink-0 items-center justify-between gap-3 border-t border-divider px-[18px]">
          <div className="flex min-w-0 items-center gap-2">
            {selectionMode ? (
              <>
                <Button
                  variant="secondary"
                  size="xs"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() =>
                    setSelectedPaths(new Set(assets.map((asset) => asset.path)))
                  }
                >
                  {t('window.selectAll')}
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() => setSelectedPaths(new Set())}
                >
                  {t('window.clear')}
                </Button>
                <span className="ml-1 min-w-0 truncate text-[11px] text-fg-subtle">
                  {t('window.selectedCount', { count: selectedAssets.length })}
                </span>
              </>
            ) : (
              <>
                {mode === 'browse' && !isStyleFolder && !isWorkflowFolder && !isPoseFolder ? (
                  <Button
                    variant="secondary"
                    className="shrink-0 whitespace-nowrap"
                    onClick={handleImport}
                  >
                    <Icon name="plus" size={13} />
                    {t('window.upload')}
                  </Button>
                ) : null}
                {!isStyleFolder && !isWorkflowFolder && !isPoseFolder ? (
                  <Button
                    variant="secondary"
                    className="shrink-0 whitespace-nowrap"
                    onClick={() => handleCreateFolder(folder)}
                  >
                    <Icon name="folder-plus" size={13} />
                    {t('window.createFolder')}
                  </Button>
                ) : null}
                <span className="ml-1 min-w-0 truncate text-[11px] text-fg-subtle">
                  {isStyleFolder
                    ? t('window.styleCount', {
                        count: filteredStyles.length,
                        official: styles.filter(
                          (style) => style.source === 'official'
                        ).length,
                        custom: styles.filter((style) => style.source === 'user')
                          .length
                      })
                    : isPoseFolder
                      ? t('window.poseCount', {
                          count: filteredPoses.length,
                          official: poses.filter(
                            (pose) => pose.source === 'official'
                          ).length,
                          custom: poses.filter((pose) => pose.source === 'user')
                            .length
                        })
                      : isWorkflowFolder
                        ? t('window.workflowCount', { count: workflows.length })
                        : t('window.assetCount', {
                            count: assets.length,
                            templates: templates.length
                          })}
                </span>
              </>
            )}
          </div>

          <div className="flex min-w-0 items-center gap-2">
            {selectionMode ? (
              <>
                <Button
                  variant="secondary"
                  size="xs"
                  className="shrink-0 whitespace-nowrap"
                  disabled={selectedAssets.length === 0}
                  onClick={() => {
                    setMoveTargets(selectedAssets)
                    setMoveFolder('')
                  }}
                >
                  {t('window.moveTo')}
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  className="shrink-0 whitespace-nowrap"
                  disabled={!canConcat}
                  onClick={() => setConcatOpen(true)}
                >
                  {t('window.concatTitle')}
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  className="shrink-0 whitespace-nowrap !px-3.5 !text-danger hover:!text-danger"
                  disabled={selectedAssets.length === 0}
                  onClick={handleBatchDelete}
                >
                  {t('common.delete')}
                </Button>
                <Button
                  variant="primary"
                  size="xs"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() => {
                    setSelectionMode(false)
                    setSelectedPaths(new Set())
                  }}
                >
                  {t('window.done')}
                </Button>
              </>
            ) : mode === 'pick' ? (
              <>
                <Button
                  variant="secondary"
                  className="shrink-0 whitespace-nowrap"
                  onClick={close}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  variant="primary"
                  className="shrink-0 whitespace-nowrap"
                  onClick={handleConfirmAdd}
                  disabled={!folder || pendingAdds.length === 0 || isStyleFolder}
                >
                  {t('window.confirmAdd')}
                </Button>
              </>
            ) : (
              <Button
                variant="secondary"
                className="shrink-0 whitespace-nowrap"
                onClick={close}
              >
                {t('common.close')}
              </Button>
            )}
          </div>
        </footer>
      </div>

      {moveTargets.length > 0 ? (
        <Dialog
          open
          onClose={() => setMoveTargets([])}
          bare
          ariaLabel={t('window.moveTitle')}
          overlayClassName="fixed inset-0 z-[260] flex items-center justify-center bg-overlay"
          panelClassName={`w-[420px] ${DIALOG_PANEL}`}
        >
          <div className="mb-[14px] text-sm text-fg">
            {moveTargets.length === 1
              ? t('window.moveOne', { name: moveTargets[0].name })
              : t('window.moveAssets', { count: moveTargets.length })}
          </div>
          <div className="mt-3 max-h-[340px] overflow-y-auto rounded-card border border-border bg-surface-raised p-1.5">
            <FolderTree
              tree={moveTree}
              current={moveFolder}
              onSelect={(path) => setMoveFolder(path)}
              onCreate={() => {}}
              onRename={() => {}}
              onDelete={() => {}}
              readOnly
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMoveTargets([])}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleConfirmMove()}
              disabled={!moveFolder}
            >
              {t('window.moveConfirm')}
            </Button>
          </div>
        </Dialog>
      ) : null}

      {concatOpen ? (
        <Dialog
          open
          onClose={() => setConcatOpen(false)}
          bare
          ariaLabel={t('window.concatTitle')}
          overlayClassName="fixed inset-0 z-[260] flex items-center justify-center bg-overlay"
          panelClassName={`w-[560px] ${DIALOG_PANEL}`}
        >
          <div className="mb-[14px] text-sm text-fg">
            {t('window.concatTitle')}
          </div>
          <div className="mb-5 mt-4 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4 text-xs text-fg-muted">
              <span>{t('window.concatResolution')}</span>
              <div className="flex gap-2">
                {(['720p', '1080p'] as const).map((value) => (
                  <Button
                    key={value}
                    type="button"
                    variant="secondary"
                    size="none"
                    className={`h-[34px] min-w-20 rounded-md bg-surface-hover px-[14px] text-xs ${
                      concatResolution === value
                        ? '!border-border-selected !bg-surface-raised !text-fg'
                        : ''
                    }`}
                    onClick={() => setConcatResolution(value)}
                  >
                    {value === '720p' ? '720P' : '1080P'}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 text-xs text-fg-muted">
              <span>{t('window.concatQuality')}</span>
              <div className="flex gap-2">
                {(
                  [
                    ['standard', t('window.concatQualityStandard')],
                    ['high', t('window.concatQualityHigh')]
                  ] as const
                ).map(([value, label]) => (
                  <Button
                    key={value}
                    type="button"
                    variant="secondary"
                    size="none"
                    className={`h-[34px] min-w-20 rounded-md bg-surface-hover px-[14px] text-xs ${
                      concatQuality === value
                        ? '!border-border-selected !bg-surface-raised !text-fg'
                        : ''
                    }`}
                    onClick={() => setConcatQuality(value)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 text-xs text-fg-muted">
              <span>{t('window.concatSubtitle')}</span>
              <div className="flex min-w-0 items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="none"
                  className="h-[30px] shrink-0 rounded-md bg-surface-hover px-[10px] text-[11px] text-fg"
                  onClick={() =>
                    void window.api.export
                      .pickFile('subtitle')
                      .then((path) => path && setConcatSubtitle(path))
                  }
                >
                  {concatSubtitle
                    ? t('window.concatSubtitleReplace')
                    : t('window.concatSubtitleChoose')}
                </Button>
                <span
                  className="max-w-[220px] truncate text-[11px] text-fg-subtle"
                  title={concatSubtitle ?? ''}
                >
                  {concatSubtitle
                    ? concatSubtitle.split(/[\\/]/).pop()
                    : t('common.emptyOptional')}
                </span>
                {concatSubtitle ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="none"
                    className="h-[30px] shrink-0 rounded-md bg-surface-hover px-[10px] text-[11px] text-fg"
                    onClick={() => setConcatSubtitle(null)}
                  >
                    {t('window.concatClear')}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 text-xs text-fg-muted">
              <span>{t('window.concatBgm')}</span>
              <div className="flex min-w-0 items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="none"
                  className="h-[30px] shrink-0 rounded-md bg-surface-hover px-[10px] text-[11px] text-fg"
                  onClick={() =>
                    void window.api.export
                      .pickFile('audio')
                      .then((path) => path && setConcatBgm(path))
                  }
                >
                  {concatBgm
                    ? t('window.concatAudioReplace')
                    : t('window.concatAudioChoose')}
                </Button>
                <span
                  className="max-w-[220px] truncate text-[11px] text-fg-subtle"
                  title={concatBgm ?? ''}
                >
                  {concatBgm
                    ? concatBgm.split(/[\\/]/).pop()
                    : t('common.emptyOptional')}
                </span>
                {concatBgm ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="none"
                    className="h-[30px] shrink-0 rounded-md bg-surface-hover px-[10px] text-[11px] text-fg"
                    onClick={() => setConcatBgm(null)}
                  >
                    {t('window.concatClear')}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 text-xs text-fg-muted">
              <span>{t('window.concatNarration')}</span>
              <div className="flex min-w-0 items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="none"
                  className="h-[30px] shrink-0 rounded-md bg-surface-hover px-[10px] text-[11px] text-fg"
                  onClick={() =>
                    void window.api.export
                      .pickFile('audio')
                      .then((path) => path && setConcatNarration(path))
                  }
                >
                  {concatNarration
                    ? t('window.concatAudioReplace')
                    : t('window.concatAudioChoose')}
                </Button>
                <span
                  className="max-w-[220px] truncate text-[11px] text-fg-subtle"
                  title={concatNarration ?? ''}
                >
                  {concatNarration
                    ? concatNarration.split(/[\\/]/).pop()
                    : t('common.emptyOptional')}
                </span>
                {concatNarration ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="none"
                    className="h-[30px] shrink-0 rounded-md bg-surface-hover px-[10px] text-[11px] text-fg"
                    onClick={() => setConcatNarration(null)}
                  >
                    {t('window.concatClear')}
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 text-xs text-fg-muted">
              <span>{t('window.concatVolume')}</span>
              <div className="flex min-w-[260px] flex-col gap-1.5">
                <label className="grid grid-cols-[36px_1fr_40px] items-center gap-2 text-[11px] text-fg-subtle">
                  {t('window.concatVolumeOriginal')}
                  <Input
                    type="range"
                    min={0}
                    max={100}
                    value={concatOriginalVolume}
                    onChange={(event) =>
                      setConcatOriginalVolume(Number(event.target.value))
                    }
                    className="!h-auto !rounded-none !border-0 !bg-transparent !p-0"
                  />
                  <em className="text-right not-italic">
                    {concatOriginalVolume}%
                  </em>
                </label>
                <label className="grid grid-cols-[36px_1fr_40px] items-center gap-2 text-[11px] text-fg-subtle">
                  BGM
                  <Input
                    type="range"
                    min={0}
                    max={100}
                    value={concatBgmVolume}
                    onChange={(event) =>
                      setConcatBgmVolume(Number(event.target.value))
                    }
                    className="!h-auto !rounded-none !border-0 !bg-transparent !p-0"
                  />
                  <em className="text-right not-italic">{concatBgmVolume}%</em>
                </label>
                <label className="grid grid-cols-[36px_1fr_40px] items-center gap-2 text-[11px] text-fg-subtle">
                  {t('window.concatVolumeNarration')}
                  <Input
                    type="range"
                    min={0}
                    max={100}
                    value={concatNarrationVolume}
                    onChange={(event) =>
                      setConcatNarrationVolume(Number(event.target.value))
                    }
                    className="!h-auto !rounded-none !border-0 !bg-transparent !p-0"
                  />
                  <em className="text-right not-italic">
                    {concatNarrationVolume}%
                  </em>
                </label>
              </div>
            </div>

            <div className="text-[11px] leading-[1.6] text-fg-subtle">
              {concatNotes.length > 0
                ? t('window.concatSummaryWithNotes', {
                    count: selectedVideos.length,
                    notes: concatNotes.join(t('window.concatNoteSeparator'))
                  })
                : t('window.concatSummary', {
                    count: selectedVideos.length
                  })}
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button
              variant="secondary"
              disabled={concatBusy}
              onClick={() => setConcatOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              disabled={concatBusy}
              onClick={() => void handleConcat()}
            >
              {concatBusy ? t('window.concatBusy') : t('window.concatStart')}
            </Button>
          </div>
        </Dialog>
      ) : null}

      {tagTarget ? (
        <Dialog
          open
          onClose={() => setTagTarget(null)}
          bare
          ariaLabel={t('window.tagDialogTitle', { name: tagTarget.name })}
          overlayClassName="fixed inset-0 z-[260] flex items-center justify-center bg-overlay"
          panelClassName={`w-[420px] ${DIALOG_PANEL}`}
        >
          <div className="mb-[14px] text-sm text-fg">
            {t('window.tagDialogTitle', { name: tagTarget.name })}
          </div>
          <Input
            className="!mt-[14px] !h-[38px] !rounded-card !border-border-strong !bg-surface-hover !px-2.5 !text-[13px] focus:!border-border-selected"
            value={tagDraft}
            placeholder={t('window.tagPlaceholder')}
            autoFocus
            onChange={(event) => setTagDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void handleSaveTags()
            }}
          />

          <div className="mt-2 text-[11px] leading-[1.6] text-fg-subtle">
            {t('window.tagHint')}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTagTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" onClick={() => void handleSaveTags()}>
              {t('window.tagsSave')}
            </Button>
          </div>
        </Dialog>
      ) : null}

      {nameDialog ? (
        <NameDialog
          title={
            nameDialog.kind === 'create-folder'
              ? t('window.createFolder')
              : nameDialog.kind === 'rename-folder'
                ? t('window.renameFolder')
                : t('window.renameAsset')
          }
          label={t('window.nameLabel')}
          initial={
            nameDialog.kind === 'create-folder'
              ? ''
              : nameDialog.kind === 'rename-folder'
                ? nameDialog.node.name
                : nameDialog.asset.name
          }
          confirmLabel={
            nameDialog.kind === 'create-folder'
              ? t('common.create')
              : t('common.save')
          }
          onCancel={() => setNameDialog(null)}
          onConfirm={handleConfirmName}
        />
      ) : null}

      {templateDialog ? (
        <TemplateDialog
          initial={templateDialog.name ? templateDialog : null}
          onCancel={() => setTemplateDialog(null)}
          onSave={handleSaveTemplate}
        />
      ) : null}

      <PoseCategoryDialog
        open={poseCategoryDialogOpen}
        onClose={() => setPoseCategoryDialogOpen(false)}
      />

      {poseFormOpen ? (
        <Dialog
          open
          onClose={() => {
            setPoseFormOpen(false)
            setEditingPose(null)
          }}
          bare
          size="lg"
          ariaLabel={t('pose.title')}
          overlayClassName="fixed inset-0 z-[260] flex items-center justify-center bg-overlay"
          panelClassName="!max-w-[720px] !p-0"
        >
          <div className="h-[560px] w-[640px] max-w-[90vw]">
            <PoseForm
              initial={editingPose}
              onCancel={() => {
                setPoseFormOpen(false)
                setEditingPose(null)
              }}
              onSaved={() => {
                setPoseFormOpen(false)
                setEditingPose(null)
                void loadPoses()
              }}
            />
          </div>
        </Dialog>
      ) : null}
    </div>,
    document.body
  )
}
