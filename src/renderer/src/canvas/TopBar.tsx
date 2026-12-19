import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ExportResult } from '@shared/ipc-contract'
import { isMobileWeb } from '../lib/mobile-web'
import { BrandWordmark } from '../components/Brand'
import { Icon } from '../components/Icon'
import { MobileWebActions } from '../components/MobileWebActions'
import { Toast, Button, IconButton, Input, LAYER, Popover } from '../components/ui'
import { useProjectStore } from '../stores/project'
import { useCanvasStore } from '../stores/canvas'
import { useUIStore } from '../stores/ui'
import { useUpdateStore } from '../stores/update'
import { useTeamStore } from '../stores/team'
import { useAnnotationStore } from '../stores/annotations'
import { ProjectCollabDialog } from '../panels/ProjectCollabDialog'
import { AnnotationListDialog } from './AnnotationListDialog'
import { locateAnnotation } from './annotate-locate'
import { commentToAnnotation } from './annotation-model'
import { focusViewportForNode } from '../panels/collab-locate'
import {
  notificationBody,
  notificationTitle
} from '../lib/notification-text'

export function TopBar() {
  const { t } = useTranslation('canvas')
  const { t: tCommon, i18n } = useTranslation('common')
  const { t: tAnnotation } = useTranslation('annotation')
  const name = useProjectStore((state) => state.name)
  const saving = useProjectStore((state) => state.saving)
  const lastSavedAt = useProjectStore((state) => state.lastSavedAt)
  const canvasId = useProjectStore((state) => state.canvasId)
  const canvasName = useProjectStore((state) => state.canvasName)
  const canvases = useProjectStore((state) => state.canvases)
  const startNew = useProjectStore((state) => state.startNew)
  const remote = useProjectStore((state) => state.remote)
  const phase = useProjectStore((state) => state.phase)
  const annotationListOpen = useAnnotationStore((state) => state.listOpen)
  const openAnnotationList = useAnnotationStore((state) => state.openList)
  const closeAnnotationList = useAnnotationStore((state) => state.closeList)
  const annotationTriggerRef = useRef<HTMLButtonElement>(null)
  const notifications = useTeamStore((state) => state.notifications)
  const comments = useTeamStore((state) => state.comments)
  const loadNotifications = useTeamStore((state) => state.loadNotifications)
  const markNotificationsRead = useTeamStore(
    (state) => state.markNotificationsRead
  )
  const [collabOpen, setCollabOpen] = useState(false)
  const [collabInitialTab, setCollabInitialTab] = useState<
    'comments' | 'project'
  >('comments')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const notificationsTriggerRef = useRef<HTMLButtonElement>(null)
  const collabTriggerRef = useRef<HTMLButtonElement>(null)
  const unreadNotifications = notifications.filter((item) => !item.read).length

  const openNotificationItem = async (
    item: (typeof notifications)[number]
  ): Promise<void> => {
    if (!remote) return
    setNotificationsOpen(false)
    await markNotificationsRead([item.id])
    const targetProjectId = item.projectId ?? remote.projectId
    if (item.kind === 'system') {
      if (targetProjectId !== remote.projectId) {
        await useTeamStore.getState().openProject(targetProjectId, remote.serverId)
      }
      setCollabInitialTab('project')
      setCollabOpen(true)
      return
    }
    if (!item.commentId) return
    let comment =
      targetProjectId === remote.projectId
        ? (comments.find((entry) => entry.id === item.commentId) ?? null)
        : null
    if (!comment) {
      const list = await window.api.team
        .listComments(remote.serverId, targetProjectId)
        .catch(() => [])
      comment = list.find((entry) => entry.id === item.commentId) ?? null
    }
    if (!comment) return
    if (targetProjectId !== remote.projectId) {
      await useTeamStore.getState().openProject(targetProjectId, remote.serverId)
      await useTeamStore.getState().loadComments(targetProjectId)
    }
    const annotation = commentToAnnotation(comment)
    if (annotation) {
      const located = await locateAnnotation(annotation)
      if (located) {
        useAnnotationStore
          .getState()
          .openDetail(annotation.id, { keepSelection: true })
        return
      }
    }
    if (comment.nodeId) {
      if (comment.canvasId && comment.canvasId !== canvasId) {
        await useProjectStore.getState().switchCanvas(comment.canvasId)
      }
      const canvas = useCanvasStore.getState()
      const node = canvas.nodes.find((entry) => entry.id === comment.nodeId)
      if (node) {
        canvas.setViewport(
          focusViewportForNode(node, {
            width: window.innerWidth,
            height: window.innerHeight
          })
        )
        useCanvasStore.setState({
          nodes: canvas.nodes.map((entry) => ({
            ...entry,
            selected: entry.id === comment.nodeId
          }))
        })
        return
      }
    }
    setCollabInitialTab('comments')
    setCollabOpen(true)
  }
  const renameProject = useProjectStore((state) => state.renameProject)
  const createCanvas = useProjectStore((state) => state.createCanvas)
  const switchCanvas = useProjectStore((state) => state.switchCanvas)
  const renameCanvas = useProjectStore((state) => state.renameCanvas)
  const deleteCanvas = useProjectStore((state) => state.deleteCanvas)
  const deleteProject = useProjectStore((state) => state.deleteProject)
  const closeProject = useProjectStore((state) => state.closeProject)
  const requestConfirm = useUIStore((state) => state.requestConfirm)
  const updateStatus = useUpdateStore((state) => state.status)
  const downloadUpdate = useUpdateStore((state) => state.download)
  const installUpdate = useUpdateStore((state) => state.install)
  const updateState = updateStatus?.state
  const showUpdateBadge =
    updateState === 'available' ||
    updateState === 'downloading' ||
    updateState === 'downloaded'
  const updateHint =
    updateState === 'downloading'
      ? t('topBar.updating', { percent: updateStatus?.percent ?? 0 })
      : updateState === 'downloaded'
        ? t('topBar.clickToInstall')
        : t('topBar.clickToUpdate', {
            version: updateStatus?.latestVersion ?? ''
          })
  const openWorkflowSave = useUIStore((state) => state.openWorkflowSave)
  const openProjectCenter = useUIStore((state) => state.openProjectCenter)

  const [projectMenuOpen, setProjectMenuOpen] = useState(false)
  const [canvasMenuOpen, setCanvasMenuOpen] = useState(false)
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const mobile = isMobileWeb()
  const [exportNotice, setExportNotice] = useState<string | null>(null)
  const [editingProject, setEditingProject] = useState(false)
  const [projectDraft, setProjectDraft] = useState(name)
  const [editingCanvasId, setEditingCanvasId] = useState<string | null>(null)
  const [canvasDraft, setCanvasDraft] = useState('')
  const toolbarCardRef = useRef<HTMLDivElement>(null)
  const projectTriggerRef = useRef<HTMLButtonElement>(null)
  const canvasTriggerRef = useRef<HTMLButtonElement>(null)
  const exportTriggerRef = useRef<HTMLButtonElement>(null)
  const mobileMoreRef = useRef<HTMLButtonElement>(null)
  const saveLabel = saving
    ? t('topBar.saving')
    : lastSavedAt
      ? t('topBar.autosaved')
      : t('topBar.ready')

  const closeAll = (): void => {
    setProjectMenuOpen(false)
    setCanvasMenuOpen(false)
  }

  const startNewSafely = async (): Promise<void> => {
    closeAll()
    if (useProjectStore.getState().phase === 'ready') {
      await closeProject()
      if (useProjectStore.getState().phase !== 'welcome') return
    }
    await startNew()
  }

  const submitProjectName = async (): Promise<void> => {
    const next = projectDraft.trim()
    setEditingProject(false)
    if (next && next !== name) await renameProject(next)
  }

  const submitCanvasName = async (id: string): Promise<void> => {
    const next = canvasDraft.trim()
    setEditingCanvasId(null)
    if (next) await renameCanvas(id, next)
  }

  const handleDeleteProject = (): void => {
    closeAll()
    requestConfirm({
      title: t('topBar.deleteProjectTitle'),
      message: t('topBar.deleteProjectMessage'),
      confirmLabel: t('topBar.delete'),
      danger: true,
      onConfirm: async () => {
        await deleteProject()
      }
    })
  }

  const showExportResult = (
    result: ExportResult,
    successText: string
  ): void => {
    if (result.ok) {
      setExportNotice(`${successText}：${result.path ?? ''}`)
    } else if (!result.canceled) {
      setExportNotice(result.error ?? t('topBar.exportFailed'))
    } else {
      return
    }
    window.setTimeout(() => setExportNotice(null), 3600)
  }

  const exportProject = async (includePoseImages = false): Promise<void> => {
    setExportMenuOpen(false)
    // 远程项目整包在服务器侧导出，本地项目走本地导出（含姿势图选项）。
    const result = remote
      ? await window.api.team.exportProject(remote.serverId, remote.projectId, name)
      : await window.api.export.project(name, { includePoseImages })
    showExportResult(result, t('topBar.projectExported'))
  }

  const exportCanvas = async (): Promise<void> => {
    setExportMenuOpen(false)
    document.body.dataset.exporting = ''
    try {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
      showExportResult(
        await window.api.export.canvasPng(name, canvasName),
        t('topBar.canvasExported')
      )
    } finally {
      delete document.body.dataset.exporting
    }
  }

  useEffect(() => {
    if (remote) void loadNotifications()
  }, [remote, loadNotifications])

  return (
    <>
      <header
        data-slot="topbar"
        className="pointer-events-none absolute inset-x-0 top-0 flex h-14 items-start justify-between px-3"
        style={{ zIndex: LAYER.topBar }}
      >
        <div
          data-slot="topbar-left"
          className="pointer-events-auto ml-1 flex items-center gap-1 pt-4 [-webkit-app-region:drag] [[data-platform='darwin']_&]:pl-[68px]"
        >
          <div
            ref={toolbarCardRef}
            className="relative flex h-10 items-center rounded-card border border-border bg-surface px-1.5 py-1 shadow-float"
          >
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="h-[30px] gap-1.5 rounded-md px-2 text-[13px] !font-normal !text-fg"
              ref={projectTriggerRef}
              onClick={() => {
                setProjectMenuOpen((open) => !open)
                setCanvasMenuOpen(false)
              }}
            >
              <BrandWordmark height={16} />
              <Icon name="chevron-down" size={12} />
            </Button>

            <span className="mx-2 h-[18px] w-px bg-divider" />

            {editingProject ? (
              <Input
                className="!h-[30px] !w-[140px] !rounded-md !border-border-strong !bg-surface-hover !px-2 !text-[13px] !text-fg"
                value={projectDraft}
                autoFocus
                onChange={(event) => setProjectDraft(event.target.value)}
                onBlur={() => void submitProjectName()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void submitProjectName()
                  if (event.key === 'Escape') setEditingProject(false)
                }}
              />
            ) : (
              <span
                className="max-w-[180px] overflow-hidden text-ellipsis whitespace-nowrap text-[13px] text-fg [-webkit-app-region:no-drag]"
                title={t('topBar.doubleClickRename')}
                onDoubleClick={() => {
                  setProjectDraft(name)
                  setEditingProject(true)
                }}
              >
                {name}
              </span>
            )}

            <span className="mx-2 h-[18px] w-px bg-divider" />

            {projectMenuOpen ? (
              <Popover
                open={projectMenuOpen}
                onClose={() => setProjectMenuOpen(false)}
                anchorRef={toolbarCardRef}
                align="start"
                width={280}
                className="!p-1.5"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-[42px] w-full !justify-start gap-2.5 rounded-md px-3 text-[15px] !font-normal"
                  onClick={() => {
                    setProjectMenuOpen(false)
                    openProjectCenter()
                  }}
                >
                  <Icon name="folder" size={16} />
                  {t('topBar.allProjects')}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-[42px] w-full !justify-start gap-2.5 rounded-md px-3 text-[15px] !font-normal"
                  onClick={() => {
                    closeAll()
                    void closeProject()
                  }}
                >
                  <Icon name="chevron-left" size={16} />
                  <span>{t('topBar.closeProject')}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-[42px] w-full !justify-start gap-2.5 rounded-md px-3 text-[15px] !font-normal"
                  onClick={() => void startNewSafely()}
                >
                  <Icon name="plus" size={16} />
                  <span>{t('topBar.createProject')}</span>
                </Button>
                <div className="mx-1.5 my-1 h-px bg-divider" />
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-[42px] w-full !justify-start gap-2.5 rounded-md px-3 text-[15px] !font-normal"
                  onClick={() => {
                    setProjectDraft(name)
                    setEditingProject(true)
                    setProjectMenuOpen(false)
                  }}
                >
                  <Icon name="text" size={16} />
                  <span>{t('topBar.renameProject')}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-[42px] w-full !justify-start gap-2.5 rounded-md px-3 text-[15px] !font-normal"
                  onClick={() => {
                    closeAll()
                    openWorkflowSave()
                  }}
                >
                  <Icon name="folder-plus" size={16} />
                  <span>{t('topBar.saveWorkflow')}</span>
                </Button>
                <div className="mx-1.5 my-1 h-px bg-divider" />
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-[42px] w-full !justify-start gap-2.5 rounded-md px-3 text-[15px] !font-normal"
                  onClick={() => void handleDeleteProject()}
                >
                  <Icon name="close" size={16} />
                  <span>{t('topBar.deleteProject')}</span>
                </Button>
              </Popover>
            ) : null}

            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="h-[30px] gap-1 rounded-md px-2 text-[13px] !font-normal"
                ref={canvasTriggerRef}
                onClick={() => {
                  setCanvasMenuOpen((open) => !open)
                  setProjectMenuOpen(false)
                }}
              >
                {canvasName}
                <Icon name="chevron-down" size={12} />
              </Button>

              {canvasMenuOpen ? (
                <Popover
                  open={canvasMenuOpen}
                  onClose={() => setCanvasMenuOpen(false)}
                  anchorRef={canvasTriggerRef}
                  align="start"
                  width={240}
                  className="!p-1.5"
                >
                  {canvases.map((canvas) => (
                    <div key={canvas.id} className="flex items-center gap-0.5">
                      {editingCanvasId === canvas.id ? (
                        <Input
                          className="!h-[30px] !w-auto min-w-0 flex-1 !rounded-md !border-border-strong !bg-surface-hover !px-2 !text-[13px] !text-fg"
                          value={canvasDraft}
                          autoFocus
                          onChange={(event) =>
                            setCanvasDraft(event.target.value)
                          }
                          onBlur={() => void submitCanvasName(canvas.id)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter')
                              void submitCanvasName(canvas.id)
                            if (event.key === 'Escape') setEditingCanvasId(null)
                          }}
                        />
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className={`h-8 min-w-0 flex-1 !justify-start !rounded-md px-2 text-[13px] !font-normal ${
                            canvas.id === canvasId ? 'bg-surface-hover !text-fg' : ''
                          }`}
                          onClick={() => {
                            closeAll()
                            void switchCanvas(canvas.id)
                          }}
                        >
                          <Icon name="grid" size={15} />
                          <span>{canvas.name}</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="none"
                        className="h-7 w-7 shrink-0 rounded-md p-0 max-[720px]:!h-8 max-[720px]:!w-8"
                        title={t('topBar.renameCanvas')}
                        onClick={() => {
                          setEditingCanvasId(canvas.id)
                          setCanvasDraft(canvas.name)
                        }}
                      >
                        <Icon name="text" size={12} />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="none"
                        className="h-7 w-7 shrink-0 rounded-md p-0 max-[720px]:!h-8 max-[720px]:!w-8"
                        title={t('topBar.deleteCanvas')}
                        disabled={canvases.length <= 1}
                        onClick={() => void deleteCanvas(canvas.id)}
                      >
                        <Icon name="close" size={12} />
                      </Button>
                    </div>
                  ))}

                  <div className="mx-1.5 my-1 h-px bg-divider" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="none"
                    className="!flex h-[42px] w-full !justify-start gap-2.5 rounded-md px-3 text-[15px] !font-normal"
                    onClick={() => {
                      closeAll()
                      void createCanvas()
                    }}
                  >
                    <Icon name="plus" size={16} />
                    <span>{t('topBar.newCanvas')}</span>
                  </Button>
                </Popover>
              ) : null}
            </div>
          </div>
        </div>

        <div
          data-slot="topbar-right"
          className="pointer-events-auto flex items-center gap-1 pr-48 pt-1.5 [-webkit-app-region:drag] [[data-platform='darwin']_&]:pr-3"
        >
          <MobileWebActions />
          <span data-slot="topbar-save" className="whitespace-nowrap px-1 text-[11px] text-fg-subtle">
            {saveLabel}
          </span>
          {showUpdateBadge && updateStatus ? (
            <Button
              unstyled
              type="button"
              className={`group cm-desktop-only inline-flex h-7 min-w-7 items-center justify-center focus-visible:outline-none ${
                updateState === 'downloading' ? 'cursor-default' : 'cursor-pointer'
              }`}
              aria-label={updateHint}
              aria-disabled={updateState === 'downloading'}
              onClick={() => {
                if (updateState === 'available') void downloadUpdate()
                else if (updateState === 'downloaded') void installUpdate()
              }}
            >
              <span className="inline-flex h-4 w-4 items-center justify-center gap-1 rounded-full bg-accent/10 px-0 text-[11px] font-medium text-accent transition-[height,width,padding,background-color] duration-150 group-hover:h-6 group-hover:w-auto group-hover:bg-accent/15 group-hover:px-2 group-focus-visible:h-6 group-focus-visible:w-auto group-focus-visible:bg-accent/15 group-focus-visible:px-2 group-focus-visible:ring-2 group-focus-visible:ring-accent/60">
                <span className="hidden whitespace-nowrap group-hover:inline group-focus-visible:inline">
                  {updateHint}
                </span>
                <UpdateSpinner className="h-3 w-3" />
              </span>
            </Button>
          ) : null}
          {remote ? (
            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="relative h-7 w-7 rounded-md p-0"
                title={t('topBar.notifications')}
                ref={notificationsTriggerRef}
                onClick={() => {
                  setNotificationsOpen((open) => !open)
                  void loadNotifications()
                }}
              >
                <Icon name="bell" />
                {unreadNotifications > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 flex h-3 min-w-3 items-center justify-center rounded-full bg-pick-bar px-0.5 text-[8px] text-fg-inverse">
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                ) : null}
              </Button>
              {notificationsOpen ? (
                <Popover
                  open={notificationsOpen}
                  mobilePresentation="framed"
                  onClose={() => setNotificationsOpen(false)}
                  anchorRef={notificationsTriggerRef}
                  align="end"
                  width={340}
                  className="!p-1.5"
                >
                  <div className="flex items-center justify-between gap-2 px-1.5 py-1 max-[720px]:px-2 max-[720px]:py-2.5">
                    <span className="text-[12px] font-medium text-fg max-[720px]:text-[15px]">
                      {t('topBar.notifications')}
                    </span>
                    <div className="flex items-center gap-1">
                      {unreadNotifications > 0 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="none"
                          className="!h-auto px-1 py-0.5 text-[11px] !font-normal text-fg-subtle"
                          onClick={() => void markNotificationsRead()}
                        >
                          {t('topBar.notificationsMarkAllRead')}
                        </Button>
                      ) : null}
                      <IconButton
                        label={tCommon('actions.close')}
                        size="sm"
                        className="cm-mobile-only"
                        onClick={() => setNotificationsOpen(false)}
                      >
                        <Icon name="close" size={15} />
                      </IconButton>
                    </div>
                  </div>
                  <div className="max-h-[360px] space-y-1 overflow-y-auto max-[720px]:max-h-none">
                    {notifications.length === 0 ? (
                      <div className="px-2 py-6 text-center text-[11px] text-fg-subtle">
                        {t('topBar.notificationsEmpty')}
                      </div>
                    ) : (
                      notifications.map((item) => (
                        <Button
                          key={item.id}
                          type="button"
                          variant="ghost"
                          size="none"
                          className={`!block w-full !justify-start rounded-md px-2.5 py-2 text-left !font-normal ${
                            item.read ? '' : 'bg-surface-hover'
                          }`}
                          onClick={() => void openNotificationItem(item)}
                        >
                          <span className="flex items-center gap-1.5 text-[10px] text-fg-subtle">
                            {!item.read ? (
                              <span className="h-1.5 w-1.5 rounded-full bg-pick-bar" />
                            ) : null}
                            <span>
                              {new Date(item.createdAt).toLocaleString()}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-[12px] text-fg">
                            {notificationTitle(
                              item,
                              tCommon as never,
                              i18n.language
                            )}
                          </span>
                          {notificationBody(item, tCommon as never, i18n.language) ? (
                            <span className="mt-0.5 block truncate text-[11px] text-fg-subtle">
                              {notificationBody(
                                item,
                                tCommon as never,
                                i18n.language
                              )}
                            </span>
                          ) : null}
                        </Button>
                      ))
                    )}
                  </div>
                </Popover>
              ) : null}
            </div>
          ) : null}
          {remote ? (
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="relative h-7 w-7 rounded-md p-0"
              title={t('topBar.collab')}
              ref={collabTriggerRef}
              onClick={() => {
                setCollabInitialTab('comments')
                setCollabOpen((open) => !open)
              }}
            >
              <Icon name="users" />
            </Button>
          ) : null}
          {!remote && phase === 'ready' ? (
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="relative h-7 w-7 rounded-md p-0"
              title={tAnnotation('list')}
              ref={annotationTriggerRef}
              onClick={() =>
                annotationListOpen
                  ? closeAnnotationList()
                  : openAnnotationList()
              }
            >
              <Icon name="edit" />
            </Button>
          ) : null}
          <div className="relative cm-desktop-only">
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="h-7 w-7 rounded-md p-0"
              title={t('topBar.export')}
              ref={exportTriggerRef}
              onClick={() => setExportMenuOpen((open) => !open)}
            >
              <Icon name="upload" />
            </Button>
            {exportMenuOpen ? (
              <Popover
                open={exportMenuOpen}
                onClose={() => setExportMenuOpen(false)}
                anchorRef={exportTriggerRef}
                align="end"
                width={264}
                className="!p-1.5"
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-7 w-full gap-2 !justify-start rounded-md px-2.5 text-[13px] !font-normal"
                  onClick={() => void exportProject()}
                >
                  <Icon name="folder" size={16} />
                  <span className="whitespace-nowrap">
                    {t('topBar.exportProject')}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-7 w-full gap-2 !justify-start rounded-md px-2.5 text-[13px] !font-normal"
                  onClick={() => void exportProject(true)}
                >
                  <Icon name="pose" size={16} />
                  <span className="whitespace-nowrap">
                    {t('topBar.exportProjectWithPoses')}
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="none"
                  className="!flex h-7 w-full gap-2 !justify-start rounded-md px-2.5 text-[13px] !font-normal"
                  onClick={() => void exportCanvas()}
                >
                  <Icon name="image" size={16} />
                  <span className="whitespace-nowrap">
                    {t('topBar.exportCanvasPng')}
                  </span>
                </Button>
              </Popover>
            ) : null}
          </div>
        </div>

        {mobile ? (
          <Button
            ref={mobileMoreRef}
            type="button"
            variant="ghost"
            size="none"
            className="cm-mobile-top-more pointer-events-auto h-10 w-10 rounded-card border border-border bg-surface p-0 !text-fg shadow-float"
            aria-label={tCommon('mobileWeb.topbarMore')}
            title={tCommon('mobileWeb.topbarMore')}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            <Icon name="more" size={18} />
          </Button>
        ) : null}
      </header>

      {mobile && mobileMenuOpen ? (
        <Popover
          open={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
          anchorRef={mobileMoreRef}
          align="end"
          width={204}
          className="!p-1.5 cm-mobile-top-menu"
        >
          <div className="flex flex-col gap-0.5">
            <Button
              type="button"
              variant="ghost"
              size="none"
              className="cm-mobile-menu-row"
              onClick={() => {
                setMobileMenuOpen(false)
                window.dispatchEvent(new Event('cinelab:toggle-theme'))
              }}
            >
              <Icon name="sun" size={16} />
              <span>{tCommon('mobileWeb.theme')}</span>
            </Button>
            {remote ? (
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="cm-mobile-menu-row"
                onClick={() => {
                  setMobileMenuOpen(false)
                  setNotificationsOpen(true)
                  void loadNotifications()
                }}
              >
                <Icon name="bell" size={16} />
                <span>{tCommon('mobileWeb.notifications')}</span>
                {unreadNotifications > 0 ? (
                  <span className="cm-mobile-action-state">
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                ) : null}
              </Button>
            ) : null}
            {remote ? (
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="cm-mobile-menu-row"
                onClick={() => {
                  setMobileMenuOpen(false)
                  setCollabInitialTab('comments')
                  setCollabOpen(true)
                }}
              >
                <Icon name="users" size={16} />
                <span>{tCommon('mobileWeb.collab')}</span>
              </Button>
            ) : null}
            {!remote && phase === 'ready' ? (
              <Button
                type="button"
                variant="ghost"
                size="none"
                className="cm-mobile-menu-row"
                onClick={() => {
                  setMobileMenuOpen(false)
                  if (annotationListOpen) closeAnnotationList()
                  else openAnnotationList()
                }}
              >
                <Icon name="edit" size={16} />
                <span>{tCommon('mobileWeb.annotations')}</span>
              </Button>
            ) : null}
          </div>
        </Popover>
      ) : null}

      {exportNotice ? (
        <Toast className="!bottom-[72px] max-w-[560px] !rounded-card border-border !bg-surface !px-3.5 !py-2 !text-xs text-fg">
          {exportNotice}
        </Toast>
      ) : null}
      <AnnotationListDialog anchorRef={annotationTriggerRef} />
      {remote ? (
        <ProjectCollabDialog
          open={collabOpen}
          onClose={() => setCollabOpen(false)}
          serverId={remote.serverId}
          projectId={remote.projectId}
          initialTab={collabInitialTab}
          anchorRef={collabTriggerRef}
        />
      ) : null}
    </>
  )
}

function UpdateSpinner({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`shrink-0 animate-spin text-accent ${className ?? ''}`}
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="10"
        cy="10"
        r="7.25"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="2.2"
      />
      <path
        d="M10 2.75A7.25 7.25 0 1 1 2.86 11.26"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  )
}
