import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { TeamAssetGrid } from './TeamAssetGrid'
import { TeamConfigShareDialog } from './TeamConfigShareDialog'
import { useTeamStore } from '../../stores/team'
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
import type { TeamAsset } from '@shared/team-schema'
import { PROMPT_FOLDER, POSES_FOLDER, STYLE_FOLDER } from '@shared/library-schema'
import type { PoseGroup } from '@shared/pose-schema'
import { PALETTE_FOLDER, type PaletteCard } from '@shared/palette-schema'
import {
  WORKFLOW_FOLDER,
  type WorkflowSummary
} from '@shared/workflow-schema'
import { Icon } from '../../components/Icon'
import {
  Button,
  DIALOG_PANEL,
  DIALOG_SURFACE,
  Dialog,
  IconButton,
  Input,
  InputGroup,
  InputGroupButton,
  InputGroupInput,
  InputGroupSeparator,
  useLayerStackZ
} from '../../components/ui'
import { isGroupNode, useCanvasStore } from '../../stores/canvas'
import { isMobileWeb } from '../../lib/mobile-web'
import { fitNodeToMedia, probeMediaSize } from '../../canvas/media-size'
import { useLibraryStore } from '../../stores/library'
import { useUIStore } from '../../stores/ui'
import { AssetGrid } from './AssetGrid'
import { FolderTree } from './FolderTree'
import { NameDialog } from './NameDialog'
import { StyleFolderGrid, filterStyles } from './StyleFolderGrid'
import { PoseFolderGrid, filterPoses } from './PoseFolderGrid'
import {
  PoseCategoryDialog,
  type PoseCategoryDataSource
} from './PoseCategoryDialog'
import { PoseForm, type PoseFormDataSource } from '../../canvas/PoseForm'
import {
  officialPoseCategoryEntries,
  teamPoseCategoryEntries,
  teamPoseToGroup,
  teamPosesToGroups
} from '../../lib/team-library-map'
import { TemplateDialog } from './TemplateDialog'
import { TemplateGrid } from './TemplateGrid'
import { PaletteFolderGrid, filterPalettes } from './PaletteFolderGrid'
import { PaletteLibraryDialog } from '../../canvas/PaletteLibraryDialog'
import { WorkflowGrid } from './WorkflowGrid'
import { useProjectStore } from '../../stores/project'
import { folderLabel } from './folder-labels'

type NameDialogState =
  | { kind: 'create-folder'; parent: string }
  | { kind: 'rename-folder'; node: LibraryFolderNode }
  | { kind: 'rename-asset'; asset: LibraryAsset }
  | null

function toOutput(asset: LibraryAsset, teamAssetId?: string): OutputRef {
  return {
    id: asset.path,
    path: asset.path,
    scope: 'global',
    kind: asset.kind === 'template' ? 'image' : asset.kind,
    createdAt: asset.modifiedAt,
    model: '资产库',
    ...(teamAssetId ? { teamAssetId } : {})
  }
}

/** 特殊库由程序管理，侧栏只展示一级入口，内部目录不暴露。 */
const SPECIAL_FOLDERS = new Set<string>([
  STYLE_FOLDER,
  POSES_FOLDER,
  PROMPT_FOLDER,
  WORKFLOW_FOLDER,
  PALETTE_FOLDER
])

function withSpecialCounts(
  nodes: LibraryFolderNode[],
  styleCount: number,
  templateCount: number,
  poseCount: number,
  paletteCount: number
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
              : node.path === PALETTE_FOLDER
                ? paletteCount
                : node.assetCount,
      children: special
        ? []
        : withSpecialCounts(
            node.children,
            styleCount,
            templateCount,
            poseCount,
            paletteCount
          )
    }
  })
}

async function addAssetToCanvas(
  asset: LibraryAsset,
  teamAssetId?: string
): Promise<void> {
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

  const output = toOutput(asset, teamAssetId)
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
  const mobile = isMobileWeb()
  const [teamCategoryPath, setTeamCategoryPath] = useState('')
  const [shareOpen, setShareOpen] = useState(false)
  const [source, setSource] = useState<'local' | 'team'>('local')
  const [folderSheetOpen, setFolderSheetOpen] = useState(false)
  const activeServerId = useTeamStore((state) => state.activeServerId)
  const open = useLibraryStore((state) => state.panelOpen)
  const layerZ = useLayerStackZ(open)
  useEffect(() => {
    // 每次打开资产库默认回到全部素材（团队分类同步重置；本地 folder 由 openPanel 决定）
    if (open) setTeamCategoryPath('')
  }, [open])
  const mode = useLibraryStore((state) => state.mode)
  const root = useLibraryStore((state) => state.root)
  const tree = useLibraryStore((state) => state.tree)
  const folder = useLibraryStore((state) => state.folder)
  const assets = useLibraryStore((state) => state.assets)
  const templates = useLibraryStore((state) => state.templates)
  const styles = useLibraryStore((state) => state.styles)
  const loadStyles = useLibraryStore((state) => state.loadStyles)
  const loadTemplates = useLibraryStore((state) => state.loadTemplates)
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
  const palettes = useLibraryStore((state) => state.palettes)
  const loadPalettes = useLibraryStore((state) => state.loadPalettes)
  const deletePalette = useLibraryStore((state) => state.deletePalette)
  // 团队特殊库（提示词/风格/配色）数据，与本地同版式复用专属网格
  const teamTemplates = useTeamStore((state) => state.teamTemplates)
  const teamStyles = useTeamStore((state) => state.teamStyles)
  const teamPalettes = useTeamStore((state) => state.teamPalettes)
  const teamUser = useTeamStore((state) => state.user)
  const loadTeamTemplates = useTeamStore((state) => state.loadTeamTemplates)
  const loadTeamStyles = useTeamStore((state) => state.loadTeamStyles)
  const loadTeamPalettes = useTeamStore((state) => state.loadTeamPalettes)
  const saveTeamTemplate = useTeamStore((state) => state.saveTeamTemplate)
  const deleteTeamTemplate = useTeamStore((state) => state.deleteTeamTemplate)
  const deleteTeamPalette = useTeamStore((state) => state.deleteTeamPalette)
  const teamPosesRaw = useTeamStore((state) => state.teamPoses)
  const teamPoseCategoriesRaw = useTeamStore(
    (state) => state.teamPoseCategories
  )
  const teamError = useTeamStore((state) => state.error)
  const loadTeamPoses = useTeamStore((state) => state.loadTeamPoses)
  const loadTeamPoseCategories = useTeamStore(
    (state) => state.loadTeamPoseCategories
  )
  const saveTeamPose = useTeamStore((state) => state.saveTeamPose)
  const deleteTeamPose = useTeamStore((state) => state.deleteTeamPose)
  const saveTeamPoseCategory = useTeamStore(
    (state) => state.saveTeamPoseCategory
  )
  const renameTeamPoseCategory = useTeamStore(
    (state) => state.renameTeamPoseCategory
  )
  const deleteTeamPoseCategory = useTeamStore(
    (state) => state.deleteTeamPoseCategory
  )
  const pickPoseImage = useLibraryStore((state) => state.pickPoseImage)
  const teamWorkflows = useTeamStore((state) => state.teamWorkflows)
  const loadTeamWorkflows = useTeamStore((state) => state.loadTeamWorkflows)
  const updateTeamWorkflowMeta = useTeamStore(
    (state) => state.updateTeamWorkflow
  )
  const deleteTeamWorkflowEntry = useTeamStore(
    (state) => state.deleteTeamWorkflow
  )

  const insertPrompt = useUIStore((state) => state.insertPrompt)
  const showToast = useUIStore((state) => state.showToast)
  const requestConfirm = useUIStore((state) => state.requestConfirm)

  // 搜索词按来源隔离（本地/团队互不串扰，占位文案亦按当前来源文件夹）
  const [localQuery, setLocalQuery] = useState('')
  const [teamQuery, setTeamQuery] = useState('')
  const query = source === 'local' ? localQuery : teamQuery
  const setQuery = source === 'local' ? setLocalQuery : setTeamQuery
  const [nameDialog, setNameDialog] = useState<NameDialogState>(null)
  const [templateDialog, setTemplateDialog] = useState<TemplateInput | null>(
    null
  )
  /** 模板新建的目标来源：团队页签新建为 team，走 tpl id 分流之外的保存 */
  const [templateDialogTeam, setTemplateDialogTeam] = useState(false)
  const [paletteDialog, setPaletteDialog] = useState<{
    editing: PaletteCard | null
    target: 'local' | 'team'
  } | null>(null)
  const paletteAnchorRef = useRef<HTMLElement | null>(null)
  const folderTabsRef = useRef<HTMLDivElement>(null)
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
  const [poseFormTeam, setPoseFormTeam] = useState(false)
  const [poseCategoryDialogTeam, setPoseCategoryDialogTeam] = useState(false)
  const [teamPoseCategory, setTeamPoseCategory] = useState('全部')

  const isStyleFolder = folder === STYLE_FOLDER
  const isPoseFolder = folder === POSES_FOLDER
  const isWorkflowFolder = folder === WORKFLOW_FOLDER
  const isPaletteFolder = folder === PALETTE_FOLDER
  const teamIsTemplateFolder = teamCategoryPath === PROMPT_FOLDER
  const teamIsStyleFolder = teamCategoryPath === STYLE_FOLDER
  const teamIsPaletteFolder = teamCategoryPath === PALETTE_FOLDER
  const teamIsPoseFolder = teamCategoryPath === POSES_FOLDER
  const teamIsWorkflowFolder = teamCategoryPath === WORKFLOW_FOLDER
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
      poses.length,
      palettes.length
    )
    const injected: LibraryFolderNode[] = []
    if (workflows.length > 0) {
      injected.push({
        path: WORKFLOW_FOLDER,
        name: WORKFLOW_FOLDER,
        children: [],
        assetCount: workflows.length
      })
    }
    // 配色目录靠保存时创建：无物理目录但有数据时注入一级入口（与工作流同款）
    if (
      palettes.length > 0 &&
      !tree.some((node) => node.path === PALETTE_FOLDER)
    ) {
      injected.push({
        path: PALETTE_FOLDER,
        name: PALETTE_FOLDER,
        children: [],
        assetCount: palettes.length
      })
    }
    return [...injected, ...nodes]
  }, [
    tree,
    styles.length,
    templates.length,
    poses.length,
    palettes.length,
    workflows.length
  ])
  const filteredPalettes = useMemo(
    () => filterPalettes(palettes, query),
    [palettes, query]
  )
  // 团队工作流：与本地 WorkflowSummary 同构（slug = 服务端条目 id，缩略图为内嵌 SVG data URI）
  const teamWorkflowSummaries = useMemo<WorkflowSummary[]>(
    () =>
      teamWorkflows.map((entry) => ({
        slug: entry.id,
        id: entry.id,
        name: entry.name,
        ...(entry.description ? { description: entry.description } : {}),
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
        meta: entry.meta,
        ...(entry.thumbnailSvg
          ? {
              thumbnail: `data:image/svg+xml;utf8,${encodeURIComponent(entry.thumbnailSvg)}`
            }
          : {})
      })),
    [teamWorkflows]
  )
  // 团队姿势展示数据（与本地同构映射）与分类筛选
  const teamGroups = useMemo(
    () => teamPosesToGroups(teamPosesRaw),
    [teamPosesRaw]
  )
  const teamFilteredPoses = useMemo(
    () =>
      teamGroups.filter(
        (group) =>
          teamPoseCategory === '全部' || group.category === teamPoseCategory
      ),
    [teamGroups, teamPoseCategory]
  )
  const teamPoseCategoryNames = useMemo(() => {
    const names = [
      ...officialPoseCategoryEntries().map((entry) => entry.name),
      ...teamPoseCategoryEntries(teamPoseCategoriesRaw).map(
        (entry) => entry.name
      )
    ]
    return [...new Set(names)]
  }, [teamPoseCategoriesRaw])
  const canManageTeamPose = (group: PoseGroup): boolean => {
    const team = teamPosesRaw.find((item) => item.id === group.id)
    if (!team) return false
    return teamUser?.role === 'admin' || team.ownerId === teamUser?.id
  }
  const teamPoseFormSource: PoseFormDataSource = {
    categories: [
      ...officialPoseCategoryEntries(),
      ...teamPoseCategoryEntries(teamPoseCategoriesRaw)
    ],
    loadCategories: loadTeamPoseCategories,
    pickImage: pickPoseImage,
    save: async (input) => {
      const saved = await saveTeamPose(input)
      return saved ? teamPoseToGroup(saved) : null
    },
    error: teamError
  }
  const teamPoseCategorySource: PoseCategoryDataSource = {
    categories: [
      ...officialPoseCategoryEntries(),
      ...teamPoseCategoryEntries(teamPoseCategoriesRaw)
    ],
    loadCategories: loadTeamPoseCategories,
    saveCategory: saveTeamPoseCategory,
    renameCategory: renameTeamPoseCategory,
    deleteCategory: deleteTeamPoseCategory,
    error: teamError
  }
  const moveTree = useMemo(
    () => displayTree.filter((node) => !SPECIAL_FOLDERS.has(node.path)),
    [displayTree]
  )
  const teamAssetsAll = useTeamStore((state) => state.libraryAssets)
  const teamFolders = useTeamStore((state) => state.folders)
  const teamCreateFolder = useTeamStore((state) => state.createFolder)
  const teamRenameFolder = useTeamStore((state) => state.renameFolder)
  const teamDeleteFolder = useTeamStore((state) => state.deleteFolder)
  // 团队树与本地同构：按服务端文件夹路径建树（空夹也显示）；
  // 计数与本地同口径：普通文件夹直属资产数，特殊文件夹为结构化条目数
  const teamTree = useMemo<LibraryFolderNode[]>(() => {
    const countInFolder = (path: string): number => {
      switch (path) {
        case STYLE_FOLDER:
          return teamStyles.length
        case PROMPT_FOLDER:
          return teamTemplates.length
        case POSES_FOLDER:
          return teamPosesRaw.length
        case WORKFLOW_FOLDER:
          return teamWorkflows.length
        case PALETTE_FOLDER:
          return teamPalettes.length
        default:
          return teamAssetsAll.filter(
            (asset) => (asset.folder ?? '') === path
          ).length
      }
    }
    const build = (prefix: string): LibraryFolderNode[] => {
      const depth = prefix ? prefix.split('/').length + 1 : 1
      return teamFolders
        .filter(
          (folder) =>
            folder.split('/').length === depth &&
            (!prefix || folder.startsWith(`${prefix}/`))
        )
        .sort((a, b) => a.localeCompare(b, 'zh-CN'))
        .map((folder) => ({
          path: folder,
          name: folder.split('/').pop() ?? folder,
          assetCount: countInFolder(folder),
          children: build(folder)
        }))
    }
    const built = build('')
    // 配色目录不在服务端默认文件夹清单内：有团队配色时注入与本地同款一级入口
    if (
      teamPalettes.length > 0 &&
      !teamFolders.includes(PALETTE_FOLDER)
    ) {
      built.push({
        path: PALETTE_FOLDER,
        name: PALETTE_FOLDER,
        assetCount: teamPalettes.length,
        children: []
      })
    }
    return built
  }, [
    teamFolders,
    teamAssetsAll,
    teamStyles.length,
    teamTemplates.length,
    teamPosesRaw.length,
    teamWorkflows.length,
    teamPalettes.length
  ])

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
    if (!open || !mobile) return
    const active =
      folderTabsRef.current?.querySelector<HTMLElement>('.is-active')
    active?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [open, mobile, source, folder, teamCategoryPath])

  useEffect(() => {
    if (!open || !isWorkflowFolder) return
    void loadWorkflows()
  }, [open, isWorkflowFolder, loadWorkflows])

  useEffect(() => {
    if (!open || !isPaletteFolder) return
    void loadPalettes()
  }, [open, isPaletteFolder, loadPalettes])

  useEffect(() => {
    if (!open || source !== 'team') return
    void loadTeamTemplates()
    void loadTeamStyles()
    void loadTeamPalettes()
    void loadTeamPoses()
    void loadTeamPoseCategories()
    void loadTeamWorkflows()
  }, [
    open,
    source,
    loadTeamTemplates,
    loadTeamStyles,
    loadTeamPalettes,
    loadTeamPoses,
    loadTeamPoseCategories,
    loadTeamWorkflows
  ])

  if (!open) return null

  const handleCreateFolder = (parent: string): void => {
    setNameDialog({ kind: 'create-folder', parent })
  }

  const handleConfirmName = (value: string): void => {
    if (!nameDialog) return

    if (nameDialog.kind === 'create-folder') {
      const parent = nameDialog.parent
      if (source === 'team') {
        void teamCreateFolder(parent, value).then((path) => {
          if (path) setTeamCategoryPath(path)
        })
      } else {
        void createFolder(parent, value).then((node) => {
          if (node) void setFolder(node.path)
        })
      }
    } else if (nameDialog.kind === 'rename-folder') {
      if (source === 'team') {
        const oldPath = nameDialog.node.path
        void teamRenameFolder(oldPath, value).then((nextPath) => {
          if (!nextPath) return
          setTeamCategoryPath((current) => {
            if (current === oldPath) return nextPath
            if (current.startsWith(`${oldPath}/`)) {
              return `${nextPath}${current.slice(oldPath.length)}`
            }
            return current
          })
        })
      } else {
        void renameFolder(nameDialog.node.path, value)
      }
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
      onConfirm: () => {
        if (source === 'team') {
          void teamDeleteFolder(node.path).then(() => {
            setTeamCategoryPath((current) => {
              if (
                current === node.path ||
                current.startsWith(`${node.path}/`)
              ) {
                return node.path.split('/').slice(0, -1).join('/')
              }
              return current
            })
          })
        } else {
          void deleteFolder(node.path)
        }
      }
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
    const team = group.id.startsWith('pose_')
    requestConfirm({
      title: t('pose.deleteTitle'),
      message: t('pose.deleteMessage', { name: group.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () =>
        void (team ? deleteTeamPose(group.id) : deletePose(group.id))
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

  const instantiateTeamWorkflow = async (
    entryId: string
  ): Promise<WorkflowSummary | null> => {
    if (!activeServerId) return null
    const result = await window.api.team.instantiateTeamWorkflow(
      activeServerId,
      entryId
    )
    if (result.warnings.length > 0) {
      showToast(result.warnings[0], 'error')
    }
    // 落地后的本地副本刷新列表（命名与本地同款 uniqueSlug 规则）
    void loadWorkflows()
    return result.summary
  }

  const applyTeamWorkflow = async (
    workflow: WorkflowSummary
  ): Promise<void> => {
    try {
      const summary = await instantiateTeamWorkflow(workflow.slug)
      if (summary) await addWorkflowToCanvas(summary)
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : String(error),
        'error'
      )
    }
  }

  const exportTeamWorkflow = async (
    workflow: WorkflowSummary
  ): Promise<void> => {
    try {
      const summary = await instantiateTeamWorkflow(workflow.slug)
      if (!summary) return
      const result = await window.api.workflow.export(summary.slug)
      if (result.ok) showToast(t('window.workflowExported'))
      else if (!result.canceled)
        showToast(result.error ?? t('common.exportFailed'), 'error')
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : String(error),
        'error'
      )
    }
  }

  const createProjectFromTeamWorkflow = async (
    workflow: WorkflowSummary
  ): Promise<void> => {
    try {
      const summary = await instantiateTeamWorkflow(workflow.slug)
      if (!summary) return
      close()
      void useProjectStore.getState().startNew(summary.slug)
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

  const mobileFolderReadOnly =
    source === 'local' &&
    (folder === STYLE_FOLDER ||
      folder === POSES_FOLDER ||
      folder === PROMPT_FOLDER ||
      folder === WORKFLOW_FOLDER ||
      folder === PALETTE_FOLDER)
  const mobileCurrentFolder = source === 'team' ? teamCategoryPath : folder
  const mobileFolderTree = source === 'team' ? teamTree : displayTree
  const selectMobileFolder = (path: string): void => {
    if (source === 'team') setTeamCategoryPath(path)
    else handleSelectFolder(path)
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

  const handleAddTeamAsset = async (asset: TeamAsset): Promise<void> => {
    if (!activeServerId) return
    try {
      const local = await window.api.team.downloadLibraryAsset(
        activeServerId,
        asset.id
      )
      await addAssetToCanvas(local, asset.id)
      showToast(t('window.addToCanvas', { name: asset.name }))
      close()
    } catch (error) {
      showToast(error instanceof Error ? error.message : String(error), 'error')
    }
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
    const toTeam =
      Boolean(input.id?.startsWith('tpl_') || templateDialogTeam) &&
      Boolean(activeServerId)
    const action = toTeam
      ? saveTeamTemplate(input).then((saved) => saved !== null)
      : saveTemplate(input)
    void action.then((ok) => {
      if (!ok) {
        showToast(t('window.templateFailed'), 'error')
        return
      }
      setTemplateDialog(null)
      setTemplateDialogTeam(false)
      showToast(t('window.templateSaved'))
    })
  }

  const handleDeleteTemplate = (template: PromptTemplate): void => {
    if (template.source === 'official') {
      showToast(t('window.officialDeleteBlocked'), 'error')
      return
    }
    const team = template.id.startsWith('tpl_')
    requestConfirm({
      title: t('window.deleteTemplateTitle'),
      message: t('window.deleteTemplateMessage', { name: template.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () =>
        void (team
          ? deleteTeamTemplate(template.id)
          : deleteTemplate(template.id))
    })
  }

  const canManageTeamTemplate = (template: PromptTemplate): boolean => {
    const team = teamTemplates.find((item) => item.id === template.id)
    if (!team) return false
    return teamUser?.role === 'admin' || team.ownerId === teamUser?.id
  }

  const canManageTeamPalette = (palette: PaletteCard): boolean => {
    const team = teamPalettes.find((item) => item.id === palette.id)
    if (!team) return false
    return teamUser?.role === 'admin' || team.ownerId === teamUser?.id
  }

  const openPaletteDialog = (
    editing: PaletteCard | null,
    target: 'local' | 'team',
    anchor: HTMLElement
  ): void => {
    paletteAnchorRef.current = anchor
    setPaletteDialog({ editing, target })
  }

  const handleDeletePalette = (palette: PaletteCard): void => {
    const team = palette.id.startsWith('pal_')
    requestConfirm({
      title: t('palette.deleteTitle'),
      message: t('palette.deleteMessage', { name: palette.name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () =>
        void (team
          ? deleteTeamPalette(palette.id)
          : deletePalette(palette.id))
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
  const shareCategory = isWorkflowFolder
    ? ('workflow' as const)
    : isStyleFolder
      ? ('style' as const)
      : isTemplateFolder
        ? ('template' as const)
        : isPoseFolder
          ? ('pose' as const)
          : isPaletteFolder
            ? ('palette' as const)
            : null
  const shareItems =
    shareCategory === 'workflow'
      ? workflows.map((workflow) => ({
          id: workflow.slug,
          name: workflow.name
        }))
      : shareCategory === 'style'
        ? styles
            .filter((style) => style.source === 'user')
            .map((style) => ({ id: style.id, name: style.name, style }))
        : shareCategory === 'template'
          ? templates
              .filter((template) => template.source !== 'official')
              .map((template) => ({
                id: template.id,
                name: template.name,
                template
              }))
          : shareCategory === 'pose'
            ? poses
                .filter((pose) => pose.source === 'user')
                .map((pose) => ({ id: pose.id, name: pose.name }))
            : shareCategory === 'palette'
              ? palettes
                  .filter((palette) => palette.source === 'user')
                  .map((palette) => ({
                    id: palette.id,
                    name: palette.name,
                    palette
                  }))
              : []
  const concatNotes = [
    concatBgm ? t('window.concatNoteBgm') : null,
    concatNarration ? t('window.concatNoteNarration') : null,
    concatSubtitle ? t('window.concatNoteSubtitle') : null
  ].filter((note): note is string => Boolean(note))
  const searchPlaceholder =
    source === 'team'
      ? teamIsWorkflowFolder
        ? t('window.searchWorkflow')
        : teamIsStyleFolder
          ? t('window.searchStyle')
          : teamIsPoseFolder
            ? t('window.searchPose')
            : t('window.searchCurrent')
      : isWorkflowFolder
        ? t('window.searchWorkflow')
        : isStyleFolder
          ? t('window.searchStyle')
          : isPoseFolder
            ? t('window.searchPose')
            : t('window.searchCurrent')
  const mobilePathSegments = mobileCurrentFolder
    ? mobileCurrentFolder.split('/')
    : []
  const mobileCountLabel = isStyleFolder
    ? t('window.styleCount', {
        count: filteredStyles.length,
        official: styles.filter((style) => style.source === 'official').length,
        custom: styles.filter((style) => style.source === 'user').length
      })
    : isPoseFolder
      ? t('window.poseCount', {
          count: filteredPoses.length,
          official: poses.filter((pose) => pose.source === 'official').length,
          custom: poses.filter((pose) => pose.source === 'user').length
        })
      : isWorkflowFolder
        ? t('window.workflowCount', { count: workflows.length })
        : isPaletteFolder
          ? t('window.paletteCount', {
              count: filteredPalettes.length,
              official: palettes.filter((palette) => palette.source === 'official')
                .length,
              custom: palettes.filter((palette) => palette.source === 'user')
                .length
            })
          : t('window.assetCount', {
              count: assets.length,
              templates: templates.length
            })

  return createPortal(
    <div
      className="cm-library-overlay fixed inset-0 flex items-center justify-center bg-overlay"
      style={{ zIndex: layerZ }}
      onPointerDown={close}
    >
      <div
        data-testid="library-window"
        className="flex h-[min(720px,calc(100vh-80px))] w-[min(1120px,calc(100vw-64px))] flex-col overflow-hidden rounded-panel border border-border bg-surface-raised shadow-float max-[720px]:h-[calc(100dvh-24px)] max-[720px]:w-[calc(100vw-24px)]"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {mobile ? (
          <header className="cm-mobile-lib-header">
            <div className="cm-mobile-lib-headrow">
              <div className="cm-mobile-lib-title">
                <Icon name="library" size={15} />
                <span>
                  {mode === 'pick'
                    ? t('window.chooseFolder')
                    : t('window.title')}
                </span>
              </div>
              <div className="cm-mobile-lib-source" role="tablist">
                <Button
                  type="button"
                  role="tab"
                  aria-selected={source === 'local'}
                  variant="ghost"
                  size="none"
                  onClick={() => setSource('local')}
                >
                  {t('window.sourceLocal')}
                </Button>
                <Button
                  type="button"
                  role="tab"
                  aria-selected={source === 'team'}
                  variant="ghost"
                  size="none"
                  onClick={() => setSource('team')}
                >
                  {t('window.sourceTeam')}
                </Button>
              </div>
              {source === 'local' &&
              mode === 'browse' &&
              !isTemplateFolder &&
              !isStyleFolder &&
              !isWorkflowFolder &&
              !isPoseFolder ? (
                <Button
                  type="button"
                  variant={selectionMode ? 'primary' : 'secondary'}
                  size="sm"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() => {
                    setSelectionMode((current) => !current)
                    setSelectedPaths(new Set())
                  }}
                >
                  {selectionMode ? t('window.selectExit') : t('window.select')}
                </Button>
              ) : null}
              <IconButton
                label={t('common.close')}
                size="sm"
                onClick={close}
              >
                <Icon name="close" size={16} />
              </IconButton>
            </div>
            <div className="relative min-w-0">
              <Icon
                name="search"
                size={14}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-subtle"
              />
              <Input
                size="sm"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={searchPlaceholder}
                className="!rounded-card !pl-8 !pr-10"
              />
              {query ? (
                <IconButton
                  label={t('window.clear')}
                  size="sm"
                  className="!absolute right-1 top-1/2 -translate-y-1/2 !text-fg-subtle"
                  onClick={() => setQuery('')}
                >
                  <Icon name="close" size={13} />
                </IconButton>
              ) : null}
            </div>
          </header>
        ) : (
        <header className="flex h-[52px] shrink-0 items-center justify-between gap-4 pl-[18px] pr-3 max-[720px]:h-auto max-[720px]:flex-wrap max-[720px]:gap-2 max-[720px]:py-2">
          <div className="flex min-w-0 items-center gap-2 text-sm text-fg">
            <Icon name="library" size={16} />
            <span>
              {mode === 'pick' ? t('window.chooseFolder') : t('window.title')}
            </span>
            <div className="ml-1 inline-flex h-7 items-center gap-0.5 rounded-md bg-[var(--ctl-ghost-hover)] p-0.5">
              <Button
                unstyled
                type="button"
                className={`h-full rounded-md px-2.5 text-xs font-medium transition-colors ${
                  source === 'local'
                    ? 'bg-surface text-fg shadow-[var(--ctl-secondary-shadow)]'
                    : 'text-fg-muted hover:text-fg'
                }`}
                onClick={() => setSource('local')}
              >
                {t('window.sourceLocal')}
              </Button>
              <Button
                unstyled
                type="button"
                className={`h-full rounded-md px-2.5 text-xs font-medium transition-colors ${
                  source === 'team'
                    ? 'bg-surface text-fg shadow-[var(--ctl-secondary-shadow)]'
                    : 'text-fg-muted hover:text-fg'
                }`}
                onClick={() => setSource('team')}
              >
                {t('window.sourceTeam')}
              </Button>
            </div>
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
            <InputGroup className="w-[300px]">
              <InputGroupInput
                icon="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
              />
              {query ? (
                <IconButton
                  label={t('window.clear')}
                  size="xs"
                  className="!mr-1"
                  onClick={() => setQuery('')}
                >
                  <Icon name="close" size={12} />
                </IconButton>
              ) : null}
              {source === 'local' && mode === 'browse' && !isTemplateFolder && !isStyleFolder && !isWorkflowFolder && !isPoseFolder ? (
                <>
                  <InputGroupSeparator />
                  <InputGroupButton
                    onClick={() => {
                      setSelectionMode((current) => !current)
                      setSelectedPaths(new Set())
                    }}
                  >
                    {selectionMode ? t('window.selectExit') : t('window.select')}
                  </InputGroupButton>
                </>
              ) : null}
            </InputGroup>
            <IconButton
              label={t('window.openRoot')}
              variant="secondary"
              shape="circle"
              size="sm"
              className="cm-desktop-only"
              onClick={() => void revealRoot()}
            >
              <Icon name="folder" size={14} />
            </IconButton>
            <IconButton
              label={t('common.close')}
              variant="secondary"
              shape="circle"
              size="sm"
              onClick={close}
            >
              <Icon name="close" size={14} />
            </IconButton>
          </div>
        </header>
        )}

        {shareCategory ? (
          <TeamConfigShareDialog
            open={shareOpen}
            category={shareCategory}
            items={shareItems}
            onClose={() => setShareOpen(false)}
            onShared={() => {
              if (shareCategory === 'workflow') void loadWorkflows()
              if (shareCategory === 'style') void loadStyles()
              if (shareCategory === 'template') void loadTemplates()
            }}
          />
        ) : null}

        <div className="flex min-h-0 flex-1 max-[720px]:flex-col">
          {mobile ? (
            <div className="cm-mobile-folder-nav">
              <div
                ref={folderTabsRef}
                className="cm-mobile-folder-tabs"
                role="tablist"
                aria-label={t('folders.root')}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  role="tab"
                  aria-selected={mobileCurrentFolder === ''}
                  className={`cm-mobile-folder-tab ${
                    mobileCurrentFolder === '' ? 'is-active' : ''
                  }`}
                  onClick={() => selectMobileFolder('')}
                >
                  <Icon name="grid" size={13} />
                  {t('folders.root')}
                </Button>
                {mobileFolderTree.map((node) => (
                  <Button
                    key={node.path}
                    type="button"
                    variant="ghost"
                    size="none"
                    role="tab"
                    aria-selected={mobileCurrentFolder === node.path}
                    title={node.path}
                    className={`cm-mobile-folder-tab ${
                      mobileCurrentFolder === node.path ? 'is-active' : ''
                    }`}
                    onClick={() => selectMobileFolder(node.path)}
                  >
                    {folderLabel(node.name, t)}
                  </Button>
                ))}
              </div>
              <div className="cm-mobile-path-row">
                <div className="cm-mobile-path-crumbs">
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className={`cm-mobile-path-crumb ${
                      mobileCurrentFolder === '' ? 'is-current' : ''
                    }`}
                    onClick={() => selectMobileFolder('')}
                  >
                    {t('folders.root')}
                  </Button>
                  {mobilePathSegments.map((segment, index) => {
                    const path = mobilePathSegments
                      .slice(0, index + 1)
                      .join('/')
                    const isLast = index === mobilePathSegments.length - 1
                    return (
                      <Fragment key={path}>
                        <span className="cm-mobile-path-sep" aria-hidden>
                          <Icon name="chevron-right" size={10} />
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className={`cm-mobile-path-crumb ${
                            isLast ? 'is-current' : ''
                          }`}
                          onClick={() => selectMobileFolder(path)}
                        >
                          {folderLabel(segment, t)}
                        </Button>
                      </Fragment>
                    )
                  })}
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="cm-mobile-path-dir-btn shrink-0 whitespace-nowrap"
                  onClick={() => setFolderSheetOpen(true)}
                >
                  <Icon name="folder" size={13} />
                  {t('window.directory')}
                </Button>
              </div>
            </div>
          ) : (
            <aside className="flex w-[248px] shrink-0 flex-col border-r border-divider bg-surface-raised">
            {source === 'team' ? (
              <FolderTree
                tree={teamTree}
                current={teamCategoryPath}
                onSelect={setTeamCategoryPath}
                onCreate={handleCreateFolder}
                onRename={(node) =>
                  setNameDialog({ kind: 'rename-folder', node })
                }
                onDelete={handleDeleteFolder}
              />
            ) : (
              <FolderTree
                tree={displayTree}
                current={folder}
                readOnly={
                  isStyleFolder ||
                  isPoseFolder ||
                  isTemplateFolder ||
                  isWorkflowFolder ||
                  isPaletteFolder
                }
                onSelect={handleSelectFolder}
                onCreate={handleCreateFolder}
                onRename={(node) =>
                  setNameDialog({ kind: 'rename-folder', node })
                }
                onDelete={handleDeleteFolder}
              />
            )}
            {source === 'local' ? (
              <div
                className="shrink-0 truncate px-3 py-[9px] text-[10.5px] text-fg-subtle"
                title={root}
              >
                {root}
              </div>
            ) : null}
            {source === 'team' ? (
              <div className="shrink-0 px-3 py-[9px]">
                <Button
                  variant="secondary"
                  size="xs"
                  className="shrink-0 whitespace-nowrap"
                  onClick={() => handleCreateFolder(teamCategoryPath)}
                >
                  <Icon name="folder-plus" size={13} />
                  {t('window.createFolder')}
                </Button>
              </div>
            ) : null}
          </aside>
          )}

          <main className="min-w-0 flex-1 overflow-y-auto px-[18px] pb-5 pt-[14px]">
            {source === 'team' ? (
              <>
                {!mobile ||
                teamIsTemplateFolder ||
                teamIsPaletteFolder ||
                teamIsPoseFolder ? (
                <div className="mb-[14px] flex items-center gap-0.5 text-xs text-fg-subtle">
                  {!mobile ? (
                    <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className="cursor-pointer rounded-md px-1 py-0.5 text-xs text-fg-muted"
                    onClick={() => setTeamCategoryPath('')}
                  >
                    {t('common.all')}
                  </Button>
                  {(teamCategoryPath ? teamCategoryPath.split('/') : []).map(
                    (segment, index, parts) => {
                      const path = parts.slice(0, index + 1).join('/')
                      return (
                        <span key={path} className="flex items-center gap-0.5">
                          <Icon name="chevron-right" size={10} />
                          <Button
                            type="button"
                            variant="ghost"
                            size="none"
                            className="cursor-pointer rounded-md px-1 py-0.5 text-xs text-fg-muted"
                            onClick={() => setTeamCategoryPath(path)}
                          >
                            {folderLabel(segment, t)}
                          </Button>
                        </span>
                      )
                    }
                  )}
                    </>
                  ) : null}
                  {teamIsTemplateFolder ? (
                    <>
                      <div className="flex-1" />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                        onClick={() => {
                          setTemplateDialogTeam(true)
                          setTemplateDialog({
                            name: '',
                            kind: 'image',
                            prompt: ''
                          })
                        }}
                      >
                        <Icon name="plus" size={12} />
                        {t('window.newTemplate')}
                      </Button>
                    </>
                  ) : null}
                  {teamIsPaletteFolder ? (
                    <>
                      <div className="flex-1" />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                        onClick={(event) =>
                          openPaletteDialog(null, 'team', event.currentTarget)
                        }
                      >
                        <Icon name="plus" size={12} />
                        {t('palette.create')}
                      </Button>
                    </>
                  ) : null}
                  {teamIsPoseFolder ? (
                    <>
                      <div className="flex-1" />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                        onClick={() => {
                          setPoseFormTeam(true)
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
                ) : null}
                {teamIsTemplateFolder ? (
                  <TemplateGrid
                    templates={teamTemplates}
                    query={query}
                    onUse={handleUseTemplate}
                    canEditOf={canManageTeamTemplate}
                    onEdit={(template) => {
                      setTemplateDialogTeam(true)
                      setTemplateDialog(template)
                    }}
                    onDelete={handleDeleteTemplate}
                  />
                ) : teamIsStyleFolder ? (
                  <>
                    <div className="mb-3 text-[11px] text-fg-subtle">
                      {t('window.styleFolderHint')}
                    </div>
                    <StyleFolderGrid styles={teamStyles} query={query} />
                  </>
                ) : teamIsPoseFolder ? (
                  <>
                    <div className="mb-3 flex flex-wrap items-center gap-1.5">
                      <Button
                        size="xs"
                        variant={teamPoseCategory === '全部' ? 'primary' : 'ghost'}
                        onClick={() => setTeamPoseCategory('全部')}
                      >
                        {t('common.all')}
                      </Button>
                      {teamPoseCategoryNames.map((name) => (
                        <Button
                          key={name}
                          size="xs"
                          variant={
                            teamPoseCategory === name ? 'primary' : 'ghost'
                          }
                          onClick={() => setTeamPoseCategory(name)}
                        >
                          {name}
                        </Button>
                      ))}
                      <Button
                        size="xs"
                        variant="ghost"
                        className="ml-auto shrink-0"
                        onClick={() => {
                          setPoseCategoryDialogTeam(true)
                          setPoseCategoryDialogOpen(true)
                        }}
                      >
                        <Icon name="settings" size={12} />
                        {t('pose.categoryManage')}
                      </Button>
                    </div>
                    <PoseFolderGrid
                      poses={teamFilteredPoses}
                      query={query}
                      canEditOf={canManageTeamPose}
                      onEdit={(group) => {
                        setPoseFormTeam(true)
                        setEditingPose(group)
                        setPoseFormOpen(true)
                      }}
                      onDelete={handleDeletePose}
                    />
                  </>
                ) : teamIsPaletteFolder ? (
                  <PaletteFolderGrid
                    palettes={teamPalettes}
                    query={query}
                    canEditOf={canManageTeamPalette}
                    onEdit={(palette, anchor) =>
                      openPaletteDialog(palette, 'team', anchor)
                    }
                    onDelete={handleDeletePalette}
                  />
                ) : teamIsWorkflowFolder ? (
                  <WorkflowGrid
                    workflows={teamWorkflowSummaries}
                    query={query}
                    onPreview={(slug) =>
                      window.api.team.downloadTeamWorkflowPackage(
                        activeServerId as string,
                        slug
                      )
                    }
                    onAddToCanvas={(workflow) =>
                      void applyTeamWorkflow(workflow)
                    }
                    onRename={(slug, name) =>
                      void updateTeamWorkflowMeta(slug, { name })
                    }
                    onDelete={(workflow) =>
                      requestConfirm({
                        title: t('window.deleteWorkflowTitle'),
                        message: t('window.deleteWorkflowMessage', {
                          name: workflow.name
                        }),
                        confirmLabel: t('common.delete'),
                        danger: true,
                        onConfirm: () =>
                          void deleteTeamWorkflowEntry(workflow.slug)
                      })
                    }
                    onExport={(workflow) => void exportTeamWorkflow(workflow)}
                    onCreateProject={(workflow) =>
                      void createProjectFromTeamWorkflow(workflow)
                    }
                  />
                ) : (
                  <TeamAssetGrid
                    query={query}
                    categoryPath={teamCategoryPath}
                    tree={teamTree}
                    onAddToCanvas={(asset) => void handleAddTeamAsset(asset)}
                    onConfigImported={() => {
                      void loadStyles()
                      void loadWorkflows()
                      void loadTemplates()
                    }}
                  />
                )}
              </>
            ) : null}
            <div className={source === 'team' ? 'hidden' : 'contents'}>

            {!mobile ||
            isTemplateFolder ||
            isPoseFolder ||
            isPaletteFolder ||
            Boolean(shareCategory && activeServerId) ? (
            <div className="mb-[14px] flex items-center gap-0.5 text-xs text-fg-subtle">
              {!mobile ? (
                <>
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
                </>
              ) : null}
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
                      setPoseFormTeam(false)
                      setEditingPose(null)
                      setPoseFormOpen(true)
                    }}
                  >
                    <Icon name="plus" size={12} />
                    {t('window.newPose')}
                  </Button>
                </>
              ) : null}
              {isPaletteFolder ? (
                <>
                  <div className="flex-1" />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="shrink-0 whitespace-nowrap"
                    onClick={(event) =>
                      openPaletteDialog(null, 'local', event.currentTarget)
                    }
                  >
                    <Icon name="plus" size={12} />
                    {t('palette.create')}
                  </Button>
                </>
              ) : null}
              {shareCategory && activeServerId ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="ml-auto shrink-0 whitespace-nowrap"
                  onClick={() => setShareOpen(true)}
                >
                  <Icon name="arrow-up" size={12} />
                  {t('window.teamConfigShare')}
                </Button>
              ) : null}
            </div>
            ) : null}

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
                    onClick={() => {
                      setPoseCategoryDialogTeam(false)
                      setPoseCategoryDialogOpen(true)
                    }}
                  >
                    <Icon name="settings" size={12} />
                    {t('pose.categoryManage')}
                  </Button>
                </div>
                <PoseFolderGrid
                  poses={filteredPoses}
                  query={query}
                  onEdit={(group) => {
                    setPoseFormTeam(false)
                    setEditingPose(group)
                    setPoseFormOpen(true)
                  }}
                  onDelete={handleDeletePose}
                />
              </>
            ) : null}

            {!loading && isPaletteFolder ? (
              <PaletteFolderGrid
                palettes={palettes}
                query={query}
                onEdit={(palette, anchor) =>
                  openPaletteDialog(palette, 'local', anchor)
                }
                onDelete={handleDeletePalette}
              />
            ) : null}

            {!loading && !isTemplateFolder && !isStyleFolder && !isWorkflowFolder && !isPoseFolder && !isPaletteFolder ? (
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
            </div>
          </main>
        </div>

        {mobile ? (
          source === 'team' ? null : (
            <footer className="cm-mobile-lib-footer">
              {selectionMode ? (
                <>
                  <div className="cm-mobile-lib-footer-row">
                    <span className="cm-mobile-lib-count">
                      {t('window.selectedCount', {
                        count: selectedAssets.length
                      })}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                      onClick={() =>
                        setSelectedPaths(
                          new Set(assets.map((asset) => asset.path))
                        )
                      }
                    >
                      {t('window.selectAll')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                      onClick={() => setSelectedPaths(new Set())}
                    >
                      {t('window.clear')}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                      onClick={() => {
                        setSelectionMode(false)
                        setSelectedPaths(new Set())
                      }}
                    >
                      {t('window.done')}
                    </Button>
                  </div>
                  <div className="cm-mobile-lib-footer-row">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-w-0 flex-1 whitespace-nowrap"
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
                      size="sm"
                      className="min-w-0 flex-1 whitespace-nowrap"
                      disabled={!canConcat}
                      onClick={() => setConcatOpen(true)}
                    >
                      {t('window.concatTitle')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-w-0 flex-1 whitespace-nowrap !text-danger hover:!text-danger"
                      disabled={selectedAssets.length === 0}
                      onClick={handleBatchDelete}
                    >
                      {t('common.delete')}
                    </Button>
                  </div>
                </>
              ) : mode === 'pick' ? (
                <>
                  {pendingAdds.length > 0 ? (
                    <div className="cm-mobile-lib-footer-row">
                      <span className="cm-mobile-lib-count">
                        {pendingAdds.length === 1
                          ? pendingAdds[0].name
                          : t('window.pendingCount', {
                              count: pendingAdds.length
                            })}
                      </span>
                    </div>
                  ) : null}
                  <div className="cm-mobile-lib-footer-row">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="min-w-0 flex-1 whitespace-nowrap"
                      onClick={close}
                    >
                      {t('common.cancel')}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      className="min-w-0 flex-1 whitespace-nowrap"
                      disabled={
                        !folder || pendingAdds.length === 0 || isStyleFolder
                      }
                      onClick={handleConfirmAdd}
                    >
                      {t('window.confirmAdd')}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="cm-mobile-lib-footer-row">
                  <span className="cm-mobile-lib-count">
                    {mobileCountLabel}
                  </span>
                  {mode === 'browse' &&
                  !isStyleFolder &&
                  !isWorkflowFolder &&
                  !isPoseFolder &&
                  !isPaletteFolder ? (
                    <Button
                      variant="primary"
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                      onClick={handleImport}
                    >
                      <Icon name="plus" size={13} />
                      {t('window.uploadAssets')}
                    </Button>
                  ) : null}
                </div>
              )}
            </footer>
          )
        ) : (
        <footer className={`flex h-14 shrink-0 items-center justify-between gap-3 px-[18px] ${source === 'team' ? 'hidden' : ''}`}>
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
                {mode === 'browse' && !isStyleFolder && !isWorkflowFolder && !isPoseFolder && !isPaletteFolder ? (
                  <Button
                    variant="primary"
                    size="sm"
                    className="shrink-0 whitespace-nowrap"
                    onClick={handleImport}
                  >
                    <Icon name="upload" size={13} />
                    {t('window.upload')}
                  </Button>
                ) : null}
                {!isStyleFolder && !isWorkflowFolder && !isPoseFolder && !isPaletteFolder ? (
                  <Button
                    variant="secondary"
                    size="sm"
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
                        : isPaletteFolder
                          ? t('window.paletteCount', {
                              count: filteredPalettes.length,
                              official: palettes.filter(
                                (palette) => palette.source === 'official'
                              ).length,
                              custom: palettes.filter(
                                (palette) => palette.source === 'user'
                              ).length
                            })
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
        )}
      </div>

      {moveTargets.length > 0 ? (
        <Dialog
          open
          onClose={() => setMoveTargets([])}
          bare
          ariaLabel={t('window.moveTitle')}
          mobilePresentation="framed"
          overlayClassName="fixed inset-0 flex items-center justify-center bg-overlay"
          panelClassName={`w-[420px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] ${DIALOG_PANEL}`}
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
          overlayClassName="fixed inset-0 flex items-center justify-center bg-overlay"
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
                    size="sm"
                    className={`min-w-20 rounded-md px-[14px] text-xs ${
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
                    size="sm"
                    className={`min-w-20 rounded-md px-[14px] text-xs ${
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
                  size="sm"
                  className="shrink-0 rounded-md px-[10px] text-[11px] text-fg"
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
                    size="sm"
                    className="shrink-0 rounded-md px-[10px] text-[11px] text-fg"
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
                  size="sm"
                  className="shrink-0 rounded-md px-[10px] text-[11px] text-fg"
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
                    size="sm"
                    className="shrink-0 rounded-md px-[10px] text-[11px] text-fg"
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
                  size="sm"
                  className="shrink-0 rounded-md px-[10px] text-[11px] text-fg"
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
                    size="sm"
                    className="shrink-0 rounded-md px-[10px] text-[11px] text-fg"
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
          overlayClassName="fixed inset-0 flex items-center justify-center bg-overlay"
          panelClassName={`w-[420px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] ${DIALOG_PANEL}`}
        >
          <div className="mb-[14px] text-sm text-fg">
            {t('window.tagDialogTitle', { name: tagTarget.name })}
          </div>
          <Input
            className="!mt-[14px] !rounded-card !border-border-strong !bg-surface-hover !px-2.5 !text-[13px] focus:!border-border-selected"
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

      {mobile ? (
        <Dialog
          open={folderSheetOpen}
          onClose={() => setFolderSheetOpen(false)}
          title={t('window.directory')}
          ariaLabel={t('window.directory')}
        >
          <div className="cm-mobile-folder-sheet-body">
            <div className="flex items-center gap-1.5 text-[11px] text-fg-subtle">
              <Icon name="folder" size={12} />
              <span className="min-w-0 flex-1 truncate">
                {mobilePathSegments.length > 0
                  ? mobilePathSegments
                      .map((segment) => folderLabel(segment, t))
                      .join(' / ')
                  : t('folders.root')}
              </span>
            </div>
            <div className="cm-mobile-folder-sheet-tree">
              <FolderTree
                tree={mobileFolderTree}
                current={mobileCurrentFolder}
                onSelect={(path) => {
                  selectMobileFolder(path)
                  setFolderSheetOpen(false)
                }}
                onCreate={handleCreateFolder}
                onRename={(node) =>
                  setNameDialog({ kind: 'rename-folder', node })
                }
                onDelete={handleDeleteFolder}
              />
            </div>
            {source === 'team' || !mobileFolderReadOnly ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full shrink-0 justify-center whitespace-nowrap"
                onClick={() => handleCreateFolder(mobileCurrentFolder)}
              >
                <Icon name="folder-plus" size={13} />
                {t('window.createFolder')}
              </Button>
            ) : null}
            {source === 'local' && root ? (
              <div className="break-all text-[10.5px] leading-[1.5] text-fg-subtle">
                {root}
              </div>
            ) : null}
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
          onCancel={() => {
            setTemplateDialog(null)
            setTemplateDialogTeam(false)
          }}
          onSave={handleSaveTemplate}
        />
      ) : null}

      {paletteDialog ? (
        <PaletteLibraryDialog
          open
          anchorRef={paletteAnchorRef}
          initialView="form"
          initialEditing={paletteDialog.editing}
          initialSaveTarget={paletteDialog.target}
          onClose={() => setPaletteDialog(null)}
          onSelect={() => setPaletteDialog(null)}
        />
      ) : null}

      <PoseCategoryDialog
        open={poseCategoryDialogOpen}
        onClose={() => setPoseCategoryDialogOpen(false)}
        dataSource={poseCategoryDialogTeam ? teamPoseCategorySource : undefined}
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
          mobilePresentation="framed"
          overlayClassName="fixed inset-0 flex items-center justify-center bg-overlay"
          panelClassName={`${DIALOG_SURFACE} !max-w-[720px] !p-0`}
        >
          <div className="h-[560px] w-[640px] max-w-[90vw]">
            <PoseForm
              initial={editingPose}
              dataSource={poseFormTeam ? teamPoseFormSource : undefined}
              onCancel={() => {
                setPoseFormOpen(false)
                setEditingPose(null)
                setPoseFormTeam(false)
              }}
              onSaved={() => {
                setPoseFormOpen(false)
                setEditingPose(null)
                setPoseFormTeam(false)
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
