import { contextBridge, ipcRenderer } from 'electron'
import type { CineApi, ThemeMode } from '../shared/ipc-contract'
import type {
  AssetSyncState,
  PresenceCursor,
  PresenceViewport,
  ProjectAcl,
  TeamAssetCategory,
  TeamRealtimeEvent
} from '../shared/team-schema'
import type { CanvasData } from '../shared/project-schema'
import type { LocalAnnotationsFile } from '../shared/annotation-schema'
import type { ProjectTemplateId } from '../shared/project-templates'
import type {
  ConnectionTestInput,
  ProviderInput
} from '../shared/provider-schema'
import type { GenerateRequest, GenerationEvent } from '../shared/generation'
import type { ComponentEvent, ComponentKind } from '../shared/components'
import type { OperationBindings } from '../shared/operation-schema'
import type { DepthTaskEvent } from '../shared/media'
import type { UpdateStatus } from '../shared/update'
import type { AssetRef } from '../shared/asset-schema'
import type { Preferences } from '../shared/preferences'
import type { AppErrorPayload, IpcResult } from '../shared/errors'
import type { LanguageCode } from '../shared/i18n'
import type { CloudStorageInput } from '../shared/cloud-storage'
import type { LocalAdapterStatus } from '../shared/local-adapter'
import type { McpWriteCommand, McpWriteResult } from '../shared/mcp-command'
import type { TimelineDoc } from '../shared/timeline-schema'
import type { CanvasCommand } from '../shared/canvas-commands'
import type { MobileCanvasPush, MobileDeviceInfo, MobileRemoteStatus } from '../shared/mobile-schema'
import type { DirectorStageDoc } from '../shared/stage-schema'
import type { StageExportProgress } from '../shared/ipc-contract'
import type {
  FilmStudy,
  FilmStudyAudioMode,
  FilmStudyAutoRequest,
  FilmStudyExtractRequest,
  FilmStudyProgress
} from '../shared/film-study'
import type {
  AddToLibraryInput,
  SaveAssetInput,
  TemplateInput
} from '../shared/library-schema'
import type { StyleSaveInput } from '../shared/style-schema'
import type { PaletteSaveInput } from '../shared/palette-schema'
import type { PoseSaveInput, PoseRef } from '../shared/pose-schema'
import type {
  AudioPeaksRequest,
  AudioSpeedRequest,
  AudioTrimRequest,
  CropImageRectRequest,
  CropImageRequest,
  CropVideoRequest,
  DepthCaptureRequest,
  ExtractFrameRequest,
  GridSplitRequest,
  RemoveSubtitlesRequest,
  SaveCompositeRequest,
  SplitAvRequest,
  StemTaskEvent,
  StemTaskRequest,
  StitchRequest,
  SubjectCandidatesRequest,
  SubjectCropRequest,
  TrimVideoRequest,
  VisionTaskEvent,
  VisionTaskRequest
} from '../shared/media'

class IpcAppError extends Error {
  readonly code: string
  readonly params?: Record<string, string | number>
  readonly causeText?: string

  constructor(payload: AppErrorPayload) {
    super(payload.message)
    this.name = 'IpcAppError'
    this.code = payload.code
    this.params = payload.params
    this.causeText = payload.cause
  }
}

/** 统一解包主进程的 IpcResult；兼容尚未包装的裸返回值 */
async function invoke(channel: string, ...args: unknown[]): Promise<any> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as
    | IpcResult<unknown>
    | unknown

  if (
    result &&
    typeof result === 'object' &&
    'ok' in result &&
    typeof (result as { ok: unknown }).ok === 'boolean'
  ) {
    const envelope = result as IpcResult<unknown>
    if (envelope.ok) return envelope.data
    throw new IpcAppError(envelope.error)
  }

  return result
}

const api: CineApi = {
  app: {
    getInfo: () => invoke('app:get-info'),
    setTheme: (theme: ThemeMode) => invoke('app:set-theme', theme),
    setZoom: (factor: number) => invoke('app:set-zoom', factor),
    onCloseRequested: (callback: () => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('app:close-requested', listener)
      return () => ipcRenderer.removeListener('app:close-requested', listener)
    },
    confirmClose: () => ipcRenderer.send('app:confirm-close'),
    openLogs: () => invoke('app:open-logs'),
    openExternal: (url: string) => invoke('app:open-external', url),
    log: (level: 'info' | 'warn' | 'error', message: string) =>
      invoke('app:log', level, message),
    notify: (title: string, body: string) =>
      ipcRenderer.send('app:notify', title, body),
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    close: () => ipcRenderer.send('window:close'),
    hideToTray: () => ipcRenderer.send('app:hide-to-tray'),
    restoreWindow: () => ipcRenderer.send('app:restore-window'),
    restoreMainWindow: () => ipcRenderer.send('app:tray-restore'),
    quit: () => ipcRenderer.send('app:quit'),
    quitFromTray: () => ipcRenderer.send('app:tray-quit'),
    requestQuit: () => ipcRenderer.send('app:request-quit'),
    onQuitRequested: (callback: () => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('app:quit-requested', listener)
      return () => ipcRenderer.removeListener('app:quit-requested', listener)
    }
  },
  project: {
    bootstrap: () => invoke('project:bootstrap'),
    create: (
      name: string,
      parentDir?: string,
      templateId?: ProjectTemplateId
    ) => invoke('project:create', name, parentDir, templateId),
    open: (path: string) => invoke('project:open', path),
    saveCanvas: (path: string, canvas: CanvasData, baseHash?: string) =>
      invoke('project:save-canvas', path, canvas, baseHash),
    readCanvas: (path: string, canvasId: string) =>
      invoke('project:read-canvas', path, canvasId),
    readAnnotations: (path: string) =>
      invoke('project:read-annotations', path),
    writeAnnotations: (path: string, data: LocalAnnotationsFile) =>
      invoke('project:write-annotations', path, data),
    saveCanvasCopy: (path: string, canvas: CanvasData) =>
      invoke('project:save-canvas-copy', path, canvas),
    importAssets: () => invoke('project:import-assets'),
    recent: () => invoke('project:recent'),
    readCover: (path: string) => invoke('project:cover-read', path),
    coverCandidates: (path: string) =>
      invoke('project:cover-candidates', path),
    setCoverFromLocal: (path: string) =>
      invoke('project:cover-set-local', path),
    setCoverFromAsset: (path: string, assetPath: string) =>
      invoke('project:cover-set-asset', path, assetPath),
    removeCover: (path: string) =>
      invoke('project:cover-remove', path),
    pickCreate: (templateId?: ProjectTemplateId) =>
      invoke('project:pick-create', templateId),
    pickOpen: () => invoke('project:pick-open'),
    reveal: (path: string) => invoke('project:reveal', path),
    rename: (path: string, name: string) =>
      invoke('project:rename', path, name),
    createCanvas: (path: string, name?: string) =>
      invoke('project:create-canvas', path, name),
    switchCanvas: (path: string, canvasId: string) =>
      invoke('project:switch-canvas', path, canvasId),
    renameCanvas: (path: string, canvasId: string, name: string) =>
      invoke('project:rename-canvas', path, canvasId, name),
    deleteCanvas: (path: string, canvasId: string) =>
      invoke('project:delete-canvas', path, canvasId),
    delete: () => invoke('project:delete'),
    close: () => invoke('project:close')
  },
  team: {
    listServers: () => invoke('team:list-servers'),
    addServer: (input) => invoke('team:add-server', input),
    removeServer: (id: string) => invoke('team:remove-server', id),
    testConnection: (url: string) => invoke('team:test-connection', url),
    login: (serverId: string, input) =>
      invoke('team:login', serverId, input),
    register: (serverId: string, input) =>
      invoke('team:register', serverId, input),
    logout: (serverId: string) => invoke('team:logout', serverId),
    session: (serverId: string) => invoke('team:session', serverId),
    listProjects: (serverId: string) =>
      invoke('team:list-projects', serverId),
    listUsers: (serverId: string) => invoke('team:list-users', serverId),
    listComments: (serverId: string, projectId: string) =>
      invoke('team:list-comments', serverId, projectId),
    addComment: (serverId: string, projectId: string, input: unknown) =>
      invoke('team:add-comment', serverId, projectId, input),
    resolveComment: (
      serverId: string,
      projectId: string,
      commentId: string,
      resolved: boolean
    ) =>
      invoke('team:resolve-comment', serverId, projectId, commentId, resolved),
    deleteComment: (
      serverId: string,
      projectId: string,
      commentId: string
    ) =>
      invoke('team:delete-comment', serverId, projectId, commentId),
    updateComment: (
      serverId: string,
      projectId: string,
      commentId: string,
      input: unknown
    ) =>
      invoke('team:update-comment', serverId, projectId, commentId, input),
    listNotifications: (serverId: string) =>
      invoke('team:list-notifications', serverId),
    markNotificationsRead: (serverId: string, ids?: string[]) =>
      invoke('team:mark-notifications-read', serverId, ids),
    listAudit: (
      serverId: string,
      scope: 'admin' | 'me',
      limit?: number
    ) => invoke('team:list-audit', serverId, scope, limit),
    requestProjectAccess: (serverId: string, projectId: string) =>
      invoke('team:request-project-access', serverId, projectId),
    listAccessRequests: (serverId: string, projectId: string) =>
      invoke('team:list-access-requests', serverId, projectId),
    resolveAccessRequest: (
      serverId: string,
      projectId: string,
      userId: string,
      decision: 'approve' | 'deny'
    ) => invoke('team:resolve-access-request', serverId, projectId, userId, decision),
    sendPresence: (
      nodeId?: string,
      canvasId?: string,
      viewport?: PresenceViewport,
      cursor?: PresenceCursor,
      editingNodeId?: string
    ) => {
      void invoke(
        'team:realtime-presence',
        nodeId,
        canvasId,
        viewport,
        cursor,
        editingNodeId
      )
    },
    sendOp: (op: unknown) => {
      void invoke('team:realtime-op', op)
    },
    disconnectRealtime: () => {
      void invoke('team:realtime-disconnect')
    },
    onRealtime: (callback) => {
      const listener = (_event: unknown, payload: TeamRealtimeEvent): void =>
        callback(payload)
      ipcRenderer.on('team:realtime', listener)
      return () => ipcRenderer.removeListener('team:realtime', listener)
    },
    retryAssetUploads: () => invoke('team:retry-asset-uploads'),
    onAssetSyncState: (callback) => {
      const listener = (_event: unknown, state: AssetSyncState): void =>
        callback(state)
      ipcRenderer.on('team:asset-sync-state', listener)
      return () =>
        ipcRenderer.removeListener('team:asset-sync-state', listener)
    },
    listLibrary: (serverId: string, query?: unknown) =>
      invoke('team:list-library', serverId, query),
    uploadLibrary: (serverId: string, folder?: string) =>
      invoke('team:upload-library', serverId, folder),
    listFolders: (serverId: string) => invoke('team:list-folders', serverId),
    createFolder: (serverId: string, parent: string, name: string) =>
      invoke('team:create-folder', serverId, parent, name),
    renameFolder: (serverId: string, path: string, name: string) =>
      invoke('team:rename-folder', serverId, path, name),
    deleteFolder: (serverId: string, path: string) =>
      invoke('team:delete-folder', serverId, path),
    shareLibraryConfig: (
      serverId: string,
      category: TeamAssetCategory,
      id: string
    ) => invoke('team:share-library-config', serverId, category, id),
    importLibraryConfig: (serverId: string, assetId: string) =>
      invoke('team:import-library-config', serverId, assetId),
    shareProjectTemplate: (serverId: string, projectId: string) =>
      invoke('team:share-project-template', serverId, projectId),
    createProjectFromTemplate: (
      serverId: string,
      assetId: string,
      name?: string
    ) => invoke('team:create-project-from-template', serverId, assetId, name),
    deleteLibrary: (serverId: string, assetId: string) =>
      invoke('team:delete-library', serverId, assetId),
    restoreLibrary: (serverId: string, assetId: string) =>
      invoke('team:restore-library', serverId, assetId),
    updateLibraryAsset: (serverId: string, assetId: string, patch: unknown) =>
      invoke('team:update-library-asset', serverId, assetId, patch),
    libraryFileUrl: (serverId: string, assetId: string) =>
      invoke('team:library-file-url', serverId, assetId),
    listTeamPoses: (serverId: string) =>
      invoke('team:list-team-poses', serverId),
    saveTeamPose: (serverId: string, input: unknown) =>
      invoke('team:save-team-pose', serverId, input),
    deleteTeamPose: (serverId: string, id: string) =>
      invoke('team:delete-team-pose', serverId, id),
    listTeamPoseCategories: (serverId: string) =>
      invoke('team:list-team-pose-categories', serverId),
    saveTeamPoseCategory: (serverId: string, name: string) =>
      invoke('team:save-team-pose-category', serverId, name),
    renameTeamPoseCategory: (
      serverId: string,
      name: string,
      newName: string
    ) => invoke('team:rename-team-pose-category', serverId, name, newName),
    deleteTeamPoseCategory: (serverId: string, name: string) =>
      invoke('team:delete-team-pose-category', serverId, name),
    listTeamStyles: (serverId: string) =>
      invoke('team:list-team-styles', serverId),
    saveTeamStyle: (serverId: string, input: unknown) =>
      invoke('team:save-team-style', serverId, input),
    deleteTeamStyle: (serverId: string, id: string) =>
      invoke('team:delete-team-style', serverId, id),
    listTeamTemplates: (serverId: string) =>
      invoke('team:list-team-templates', serverId),
    saveTeamTemplate: (serverId: string, input: unknown) =>
      invoke('team:save-team-template', serverId, input),
    deleteTeamTemplate: (serverId: string, id: string) =>
      invoke('team:delete-team-template', serverId, id),
    listTeamPalettes: (serverId: string) =>
      invoke('team:list-team-palettes', serverId),
    saveTeamPalette: (serverId: string, input: unknown) =>
      invoke('team:save-team-palette', serverId, input),
    deleteTeamPalette: (serverId: string, id: string) =>
      invoke('team:delete-team-palette', serverId, id),
    listTeamWorkflows: (serverId: string) =>
      invoke('team:list-team-workflows', serverId),
    createTeamWorkflow: (serverId: string, input: unknown) =>
      invoke('team:create-team-workflow', serverId, input),
    updateTeamWorkflow: (serverId: string, id: string, patch: unknown) =>
      invoke('team:update-team-workflow', serverId, id, patch),
    deleteTeamWorkflow: (serverId: string, id: string) =>
      invoke('team:delete-team-workflow', serverId, id),
    downloadTeamWorkflowPackage: (serverId: string, id: string) =>
      invoke('team:download-team-workflow-package', serverId, id),
    saveTeamWorkflow: (serverId: string, input: unknown, overwriteId?: string) =>
      invoke('team:save-team-workflow', serverId, input, overwriteId),
    instantiateTeamWorkflow: (serverId: string, id: string) =>
      invoke('team:instantiate-team-workflow', serverId, id),
    shareTeamWorkflow: (serverId: string, slug: string) =>
      invoke('team:share-team-workflow', serverId, slug),
    shareTeamPose: (serverId: string, poseId: string) =>
      invoke('team:share-team-pose', serverId, poseId),
    downloadLibraryAsset: (serverId: string, assetId: string) =>
      invoke('team:download-library-asset', serverId, assetId),
    exportLibraryAsset: (serverId: string, assetId: string) =>
      invoke('team:export-library-asset', serverId, assetId),
    getLease: (serverId: string, projectId: string) =>
      invoke('team:get-lease', serverId, projectId),
    acquireLease: (serverId: string, projectId: string) =>
      invoke('team:acquire-lease', serverId, projectId),
    renewLease: (serverId: string, projectId: string) =>
      invoke('team:renew-lease', serverId, projectId),
    releaseLease: (serverId: string, projectId: string) =>
      invoke('team:release-lease', serverId, projectId),
    acquireGenerationLock: (
      serverId: string,
      projectId: string,
      nodeId: string,
      originId: string
    ) =>
      invoke(
        'team:acquire-generation-lock',
        serverId,
        projectId,
        nodeId,
        originId
      ),
    releaseGenerationLock: (
      serverId: string,
      projectId: string,
      nodeId: string,
      originId: string
    ) =>
      invoke(
        'team:release-generation-lock',
        serverId,
        projectId,
        nodeId,
        originId
      ),
    getTeam: (serverId: string, projectId: string) =>
      invoke('team:get-team', serverId, projectId),
    setTeam: (serverId: string, projectId: string, team: unknown) =>
      invoke('team:set-team', serverId, projectId, team),
    transferProject: (
      serverId: string,
      projectId: string,
      input: { targetUserId: string; previousOwnerRole?: 'editor' | 'manager' }
    ) => invoke('team:transfer-project', serverId, projectId, input),
    saveCanvas: (
      serverId: string,
      projectId: string,
      canvas: CanvasData,
      baseHash?: string
    ) => invoke('team:save-canvas', serverId, projectId, canvas, baseHash),
    createProject: (
      serverId: string,
      name: string,
      visibility?: ProjectAcl['visibility']
    ) =>
      invoke('team:create-project', serverId, name, visibility),
    readProjectCover: (
      serverId: string,
      projectId: string,
      version?: string
    ) => invoke('team:read-project-cover', serverId, projectId, version),
    coverCandidates: (serverId: string, projectId: string) =>
      invoke('team:cover-candidates', serverId, projectId),
    setProjectCoverFromLocal: (serverId: string, projectId: string) =>
      invoke('team:set-project-cover-local', serverId, projectId),
    setProjectCoverFromAsset: (
      serverId: string,
      projectId: string,
      assetPath: string
    ) =>
      invoke('team:set-project-cover-asset', serverId, projectId, assetPath),
    removeProjectCover: (serverId: string, projectId: string) =>
      invoke('team:remove-project-cover', serverId, projectId),
    importProject: (serverId: string) =>
      invoke('team:import-project', serverId),
    exportProject: (
      serverId: string,
      projectId: string,
      projectName: string
    ) => invoke('team:export-project', serverId, projectId, projectName),
    extractRemoteFrame: (
      serverId: string,
      projectId: string,
      assetPath: string,
      time: number
    ) => invoke('team:extract-frame', serverId, projectId, assetPath, time),
    transcodeRemoteVideo: (
      serverId: string,
      projectId: string,
      assetPath: string,
      options?: { start?: number; duration?: number }
    ) =>
      invoke(
        'team:transcode-video',
        serverId,
        projectId,
        assetPath,
        options
      ),
    createMediaTask: (
      serverId: string,
      projectId: string,
      input: {
        kind: 'frame' | 'transcode' | 'render' | 'transcribe' | 'matte'
        path?: string
        time?: number
        start?: number
        duration?: number
        timelineId?: string
        matteKind?: 'image' | 'video'
      }
    ) => invoke('team:create-media-task', serverId, projectId, input),
    getMediaTask: (serverId: string, taskId: string) =>
      invoke('team:get-media-task', serverId, taskId),
    cancelMediaTask: (serverId: string, taskId: string) =>
      invoke('team:cancel-media-task', serverId, taskId),
    downloadMediaTask: (serverId: string, taskId: string) =>
      invoke('team:download-media-task', serverId, taskId),
    renameProject: (serverId: string, projectId: string, name: string) =>
      invoke('team:rename-project', serverId, projectId, name),
    deleteProject: (serverId: string, projectId: string) =>
      invoke('team:delete-project', serverId, projectId),
    openProject: (serverId: string, projectId: string, canvasId?: string) =>
      invoke('team:open-project', serverId, projectId, canvasId),
    fetchSnapshot: (serverId: string, projectId: string, canvasId?: string) =>
      invoke('team:fetch-snapshot', serverId, projectId, canvasId),
    createCanvas: (serverId: string, projectId: string, name?: string) =>
      invoke('team:create-canvas', serverId, projectId, name),
    renameCanvas: (
      serverId: string,
      projectId: string,
      canvasId: string,
      name: string
    ) => invoke('team:rename-canvas', serverId, projectId, canvasId, name),
    deleteCanvas: (serverId: string, projectId: string, canvasId: string) =>
      invoke('team:delete-canvas', serverId, projectId, canvasId),
    downloadDeploymentSop: () =>
      invoke('team:download-deployment-sop'),
    revealDeploymentSop: (path: string) =>
      invoke('team:reveal-deployment-sop', path)
  },
  workflow: {
    list: () => invoke('workflow:list'),
    read: (slug: string) => invoke('workflow:read', slug),
    save: (input) => invoke('workflow:save', input),
    rename: (slug: string, name: string) =>
      invoke('workflow:rename', slug, name),
    delete: (slug: string) => invoke('workflow:delete', slug),
    export: (slug: string) => invoke('workflow:export', slug),
    import: () => invoke('workflow:import'),
    apply: (slug: string, offset?: { x: number; y: number }) =>
      invoke('workflow:apply', slug, offset)
  },
  settings: {
    listProviders: () => invoke('settings:list-providers'),
    saveProvider: (input: ProviderInput) =>
      invoke('settings:save-provider', input),
    deleteProvider: (id: string) =>
      invoke('settings:delete-provider', id),
    testConnection: (input: ConnectionTestInput) =>
      invoke('settings:test-connection', input),
    fetchModels: (input: ConnectionTestInput) =>
      invoke('settings:fetch-models', input),
    modelsConfig: () => invoke('settings:models-config'),
    openModelsFile: () => invoke('settings:open-models-file'),
    downloadModelSkill: () =>
      invoke('settings:download-model-skill'),
    copyText: (text: string) => invoke('settings:copy-text', text),
    getOperationBindings: () =>
      invoke('settings:operation-bindings'),
    saveOperationBindings: (bindings: OperationBindings) =>
      invoke('settings:save-operation-bindings', bindings),
    getPreferences: () => invoke('settings:get-preferences'),
    resolvedLanguage: () => invoke('settings:resolved-language'),
    savePreferences: (input: Preferences) =>
      invoke('settings:save-preferences', input),
    resetPreferences: () => invoke('settings:reset-preferences'),
    exportPreferences: () => invoke('settings:export-preferences'),
    importPreferences: () => invoke('settings:import-preferences'),
    chooseProjectDir: () => invoke('settings:choose-project-dir'),
    openDataDir: () => invoke('settings:open-data-dir'),
    pendingModels: () => invoke('settings:pending-models'),
    applyPendingModels: () =>
      invoke('settings:apply-pending-models'),
    discardPendingModels: () =>
      invoke('settings:discard-pending-models'),
    onModelsPending: (callback: () => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('settings:models-pending', listener)
      return () =>
        ipcRenderer.removeListener('settings:models-pending', listener)
    },
    onLanguageChanged: (callback: (language: LanguageCode) => void) => {
      const listener = (_event: unknown, language: LanguageCode): void =>
        callback(language)
      ipcRenderer.on('settings:language-changed', listener)
      return () =>
        ipcRenderer.removeListener('settings:language-changed', listener)
    },
    onModelsChanged: (callback: () => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('settings:models-changed', listener)
      return () =>
        ipcRenderer.removeListener('settings:models-changed', listener)
    }
  },
  storage: {
    getCloud: () => invoke('storage:get-cloud'),
    saveCloud: (input: CloudStorageInput) =>
      invoke('storage:save-cloud', input),
    clearCloud: () => invoke('storage:clear-cloud'),
    testCloud: () => invoke('storage:test-cloud'),
    upload: (path: string, contentType?: string) =>
      invoke('storage:upload', path, contentType),
    getUploads: () => invoke('storage:cloud-uploads'),
    clearUploads: () => invoke('storage:clear-uploads')
  },
  localAdapters: {
    list: () => invoke('local-adapters:list'),
    reload: (id: string) => invoke('local-adapters:reload', id),
    repairPrompt: (id: string) => invoke('local-adapters:repair-prompt', id),
    openDir: () => invoke('local-adapters:open-dir'),
    onChanged: (callback: (statuses: LocalAdapterStatus[]) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: LocalAdapterStatus[]
      ): void => callback(payload)

      ipcRenderer.on('local-adapters:changed', listener)
      return () =>
        ipcRenderer.removeListener('local-adapters:changed', listener)
    }
  },
  mcp: {
    onCommand: (callback: (command: McpWriteCommand) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        command: McpWriteCommand
      ): void => callback(command)

      ipcRenderer.on('mcp:command', listener)
      return () => ipcRenderer.removeListener('mcp:command', listener)
    },
    sendResult: (result: McpWriteResult) =>
      ipcRenderer.send('mcp:command-result', result),
    status: () => invoke('mcp:status'),
    config: () => invoke('mcp:config'),
    resetToken: () => invoke('mcp:reset-token'),
    revealConfig: () => invoke('mcp:reveal-config'),
    copy: (text: string) => invoke('mcp:copy', text)
  },
  generate: {
    run: (request: GenerateRequest) =>
      invoke('generate:run', request),
    testModel: (input: {
      modelKey: string
      params: Record<string, unknown>
      prompt: string
    }) => invoke('generate:test-model', input),
    cancel: (runId: string) => invoke('generate:cancel', runId),
    cancelAll: () => invoke('generate:cancel-all'),
    onEvent: (callback: (event: GenerationEvent) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: GenerationEvent
      ): void => callback(payload)

      ipcRenderer.on('generation:event', listener)
      return () => {
        ipcRenderer.removeListener('generation:event', listener)
      }
    }
  },
  library: {
    root: () => invoke('library:root'),
    chooseRoot: () => invoke('library:choose-root'),
    pickRoot: () => invoke('library:pick-root'),
    setRoot: (path: string) => invoke('library:set-root', path),
    migrateRoot: (target: string) =>
      invoke('library:migrate-root', target),
    migrateDefault: () => invoke('library:migrate-default'),
    cancelMigrate: () => invoke('library:migrate-cancel'),
    onMigrateProgress: (
      callback: (
        progress: import('../shared/library-migration').LibraryMigrateProgress
      ) => void
    ) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        progress: import('../shared/library-migration').LibraryMigrateProgress
      ): void => callback(progress)
      ipcRenderer.on('library:migrate-progress', listener)
      return () =>
        ipcRenderer.removeListener('library:migrate-progress', listener)
    },
    resetRoot: () => invoke('library:reset-root'),
    revealRoot: () => invoke('library:reveal-root'),

    tree: () => invoke('library:tree'),
    listAssets: (folder: string) =>
      invoke('library:list-assets', folder),
    listAllAssets: () => invoke('library:list-all-assets'),
    createFolder: (parent: string, name: string) =>
      invoke('library:create-folder', parent, name),
    renameFolder: (path: string, name: string) =>
      invoke('library:rename-folder', path, name),
    deleteFolder: (path: string) =>
      invoke('library:delete-folder', path),

    importAssets: (folder: string) =>
      invoke('library:import-assets', folder),
    addAsset: (input: AddToLibraryInput) =>
      invoke('library:add-asset', input),
    renameAsset: (path: string, name: string) =>
      invoke('library:rename-asset', path, name),
    moveAsset: (path: string, folder: string) =>
      invoke('library:move-asset', path, folder),
    deleteAsset: (path: string) =>
      invoke('library:delete-asset', path),
    setAssetTags: (path: string, tags: string[]) =>
      invoke('library:set-asset-tags', path, tags),
    reveal: (path: string) => invoke('library:reveal', path),

    listCharacters: () => invoke('library:list-characters'),
    saveAssets: (inputs: SaveAssetInput[], folder?: string) =>
      invoke('library:save-assets', inputs, folder),
    listTemplates: () => invoke('library:list-templates'),
    saveTemplate: (input: TemplateInput) =>
      invoke('library:save-template', input),
    deleteTemplate: (id: string) =>
      invoke('library:delete-template', id),
    thumbCacheInfo: () => invoke('library:thumb-cache-info'),
    clearThumbCache: () => invoke('library:clear-thumb-cache'),
    listStyles: () => invoke('library:list-styles'),
    saveStyle: (input: StyleSaveInput) =>
      invoke('library:save-style', input),
    deleteStyle: (id: string) => invoke('library:delete-style', id),
    pickStyleCover: () => invoke('library:pick-style-cover'),
    listPalettes: () => invoke('library:list-palettes'),
    savePalette: (input: PaletteSaveInput) =>
      invoke('library:save-palette', input),
    deletePalette: (id: string) => invoke('library:delete-palette', id),
    pickPaletteSource: () => invoke('library:pick-palette-source'),
    listPoses: () => invoke('library:list-poses'),
    savePose: (input: PoseSaveInput) => invoke('library:save-pose', input),
    deletePose: (id: string) => invoke('library:delete-pose', id),
    checkPoseRefs: (refs: PoseRef[]) =>
      invoke('library:check-pose-refs', refs),
    listPoseCategories: () => invoke('library:list-pose-categories'),
    savePoseCategory: (name: string) =>
      invoke('library:save-pose-category', name),
    renamePoseCategory: (oldName: string, newName: string) =>
      invoke('library:rename-pose-category', oldName, newName),
    deletePoseCategory: (name: string) =>
      invoke('library:delete-pose-category', name),
    pickPoseImage: () => invoke('library:pick-pose-image'),
    pickImageDataUrl: () => invoke('library:pick-image-data-url')
  },
  components: {
    status: () => invoke('components:status'),
    checkUpdates: (force?: boolean) =>
      invoke('components:check-updates', force),
    install: (kind: ComponentKind) =>
      invoke('components:install', kind),
    pause: (kind: ComponentKind) =>
      invoke('components:pause', kind),
    remove: (kind: ComponentKind) =>
      invoke('components:remove', kind),
    onEvent: (callback: (event: ComponentEvent) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: ComponentEvent
      ): void => callback(payload)

      ipcRenderer.on('components:event', listener)
      return () => {
        ipcRenderer.removeListener('components:event', listener)
      }
    }
  },
  update: {
    getState: () => invoke('update:get-state'),
    check: () => invoke('update:check'),
    download: () => invoke('update:download'),
    install: () => invoke('update:install'),
    openFallback: () => invoke('update:open-fallback'),
    onEvent: (callback: (status: UpdateStatus) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: UpdateStatus
      ): void => callback(payload)

      ipcRenderer.on('update:event', listener)
      return () => {
        ipcRenderer.removeListener('update:event', listener)
      }
    }
  },
  media: {
    splitGrid: (input: GridSplitRequest) =>
      invoke('media:split-grid', input),
    stitch: (input: StitchRequest) => invoke('media:stitch', input),
    extractFrame: (input: ExtractFrameRequest) =>
      invoke('media:extract-frame', input),
    probe: (path: string) => invoke('media:probe', path),
    exists: (path: string, scope?: 'project' | 'global') =>
      invoke('media:exists', path, scope),
    existsMany: (entries: { path: string; scope: 'project' | 'global' }[]) =>
      invoke('media:exists-many', entries),
    thumbnail: (path: string, atSeconds?: number, kind?: 'video' | 'audio') =>
      invoke('media:thumbnail', path, atSeconds, kind),
    readImageDataUrl: (path: string, scope?: 'project' | 'global') =>
      invoke('media:read-image-data-url', path, scope),
    proxy: (path: string) => invoke('media:proxy', path),
    audioPeaks: (input: AudioPeaksRequest) =>
      invoke('media:audio-peaks', input),
    listSounds: () => invoke('media:list-sounds'),
    importSound: (id: string) => invoke('media:import-sound', id),
    splitAv: (input: SplitAvRequest) =>
      invoke('media:split-av', input),
    startStemTask: (input: StemTaskRequest) =>
      invoke('media:stem-start', input),
    cancelStemTask: (taskId: string) =>
      invoke('media:stem-cancel', taskId),
    onStemTaskEvent: (callback: (event: StemTaskEvent) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: StemTaskEvent
      ): void => callback(payload)

      ipcRenderer.on('stem-task:event', listener)
      return () => {
        ipcRenderer.removeListener('stem-task:event', listener)
      }
    },
    cropVideo: (input: CropVideoRequest) =>
      invoke('media:crop-video', input),
    cropImage: (input: CropImageRequest) =>
      invoke('media:crop-image', input),
    trimVideo: (input: TrimVideoRequest) =>
      invoke('media:trim-video', input),
    trimAudio: (input: AudioTrimRequest) =>
      invoke('media:trim-audio', input),
    audioSpeed: (input: AudioSpeedRequest) =>
      invoke('media:audio-speed', input),
    cropImageRect: (input: CropImageRectRequest) =>
      invoke('media:crop-image-rect', input),
    removeSubtitles: (input: RemoveSubtitlesRequest) =>
      invoke('media:remove-subtitles', input),
    detectSubtitleRect: (path: string, scope?: 'project' | 'global') =>
      invoke('media:detect-subtitle-rect', path, scope),
    captureDepth: (input: DepthCaptureRequest) =>
      invoke('media:capture-depth', input),
    startDepthCapture: (input: DepthCaptureRequest) =>
      invoke('media:depth-capture-start', input),
    cancelDepthCapture: (taskId: string) =>
      invoke('media:depth-capture-cancel', taskId),
    onDepthCaptureEvent: (callback: (event: DepthTaskEvent) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: DepthTaskEvent
      ): void => callback(payload)

      ipcRenderer.on('depth-task:event', listener)
      return () => {
        ipcRenderer.removeListener('depth-task:event', listener)
      }
    },
    subjectCandidates: (input: SubjectCandidatesRequest) =>
      invoke('media:subject-candidates', input),
    subjectCrop: (input: SubjectCropRequest) =>
      invoke('media:subject-crop', input),
    startVisionTask: (input: VisionTaskRequest) =>
      invoke('media:vision-start', input),
    cancelVisionTask: (taskId: string) =>
      invoke('media:vision-cancel', taskId),
    onVisionTaskEvent: (callback: (event: VisionTaskEvent) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: VisionTaskEvent
      ): void => callback(payload)

      ipcRenderer.on('vision-task:event', listener)
      return () => {
        ipcRenderer.removeListener('vision-task:event', listener)
      }
    },
    saveComposite: (input: SaveCompositeRequest) =>
      invoke('media:save-composite', input)
  },
  timeline: {
    load: (timelineId: string) =>
      invoke('timeline:load', timelineId),
    save: (timelineId: string, doc: TimelineDoc) =>
      invoke('timeline:save', timelineId, doc),
    duplicate: (timelineId: string) =>
      invoke('timeline:duplicate', timelineId),
    delete: (timelineId: string) =>
      invoke('timeline:delete', timelineId),
    exportVtt: (doc: TimelineDoc) =>
      invoke('timeline:export-vtt', doc),
    export: (
      doc: TimelineDoc,
      settings?: import('../shared/ipc-contract').TimelineExportSettings
    ) => invoke('timeline:export', doc, settings),
    cancelExport: () => invoke('timeline:export-cancel'),
    onExportProgress: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        progress: import('../shared/ipc-contract').TimelineExportProgress
      ): void => callback(progress)
      ipcRenderer.on('timeline:export-progress', listener)
      return () => {
        ipcRenderer.removeListener('timeline:export-progress', listener)
      }
    },
    onTimelineChanged: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: { timelineId: string; at: number }
      ): void => callback(payload)
      ipcRenderer.on('timeline:changed', listener)
      return () => {
        ipcRenderer.removeListener('timeline:changed', listener)
      }
    },
    transcribe: (input) => invoke('timeline:transcribe', input),
    cancelTranscribe: () => invoke('timeline:transcribe-cancel'),
    onTranscribeProgress: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        progress: import('../shared/ipc-contract').TimelineTranscribeProgress
      ): void => callback(progress)
      ipcRenderer.on('timeline:transcribe-progress', listener)
      return () => {
        ipcRenderer.removeListener('timeline:transcribe-progress', listener)
      }
    },
    analyze: (input) => invoke('timeline:analyze', input),
    importSubtitles: (path?: string) =>
      invoke('timeline:import-subtitles', path)
  },
  filmStudy: {
    extract: (input: FilmStudyExtractRequest) =>
      invoke('film-study:extract', input),
    auto: (input: FilmStudyAutoRequest) =>
      invoke('film-study:auto', input),
    cancel: (nodeId: string) => invoke('film-study:cancel', nodeId),
    load: (studyId: string) => invoke('film-study:load', studyId),
    save: (study: FilmStudy) => invoke('film-study:save', study),
    exportBundle: (studyId: string) =>
      invoke('film-study:export-bundle', studyId),
    extractSubtitles: (studyId: string) =>
      invoke('film-study:extract-subtitles', studyId),
    importSubtitles: (studyId: string) =>
      invoke('film-study:import-subtitles', studyId),
    analyze: (studyId: string, modelKey: string) =>
      invoke('film-study:analyze', studyId, modelKey),
    rerunShot: (studyId: string, index: number, modelKey?: string) =>
      invoke('film-study:rerun-shot', studyId, index, modelKey),
    splitScenes: (studyId: string, modelKey?: string) =>
      invoke('film-study:split-scenes', studyId, modelKey),
    extractAudio: (studyId: string, mode: FilmStudyAudioMode) =>
      invoke('film-study:extract-audio', studyId, mode),
    contactSheet: (studyId: string) =>
      invoke('film-study:contact-sheet', studyId),
    onProgress: (callback: (progress: FilmStudyProgress) => void) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: FilmStudyProgress
      ): void => callback(payload)

      ipcRenderer.on('film-study:progress', listener)
      return () => {
        ipcRenderer.removeListener('film-study:progress', listener)
      }
    }
  },
  export: {
    project: (
      projectName: string,
      options?: { includePoseImages?: boolean }
    ) => invoke('export:project', projectName, options),
    canvasPng: (projectName: string, canvasName: string) =>
      invoke('export:canvas-png', projectName, canvasName),
    asset: (relPath: string, fileName: string, scope?: 'project' | 'global') =>
      invoke('export:asset', relPath, fileName, scope),
    saveText: (title: string, text: string) =>
      invoke('export:text', title, text),
    deleteFile: (relPath: string) =>
      invoke('export:delete-file', relPath),
    assets: (inputs: AssetRef[], fileName: string) =>
      invoke('export:assets', inputs, fileName),
    concatVideos: (
      paths: string[],
      options?: {
        resolution?: '720p' | '1080p'
        quality?: 'standard' | 'high'
        subtitlePath?: string
        bgmPath?: string
        narrationPath?: string
        originalVolume?: number
        bgmVolume?: number
        narrationVolume?: number
      }
    ) => invoke('export:concat-videos', paths, options),
    pickFile: (kind: 'subtitle' | 'audio') =>
      invoke('export:pick-file', kind)
  },
  clipboard: {
    read: () => invoke('clipboard:read'),
    write: (text: string) => invoke('clipboard:write', text)
  },
  agent: {
    chat: (input) => invoke('agent:chat', input),
    cancel: (turnId) => invoke('agent:cancel', turnId),
    toolResult: (input) => invoke('agent:tool-result', input),
    confirm: (input) => invoke('agent:confirm', input),
    sessionLoad: (sessionId) =>
      invoke('agent:session-load', sessionId),
    sessionList: () => invoke('agent:session-list'),
    sessionCreate: (title) => invoke('agent:session-create', title),
    sessionRename: (sessionId, title) =>
      invoke('agent:session-rename', sessionId, title),
    sessionDelete: (sessionId) =>
      invoke('agent:session-delete', sessionId),
    sessionCompact: (sessionId, modelKey) =>
      invoke('agent:session-compact', sessionId, modelKey),
    modelInfo: (modelKey) => invoke('agent:model-info', modelKey),
    textModels: () => invoke('agent:text-models'),
    models: () => invoke('agent:models'),
    proposalCreate: (input) =>
      invoke('agent:proposal-create', input),
    proposalActive: (sessionId) =>
      invoke('agent:proposal-active', sessionId),
    proposalSubmit: (proposalId, targetNodeId) =>
      invoke('agent:proposal-submit', proposalId, targetNodeId),
    proposalCancel: (proposalId) =>
      invoke('agent:proposal-cancel', proposalId),
    onEvent: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: import('../shared/agent').AgentEvent
      ): void => callback(payload)
      ipcRenderer.on('agent:event', listener)
      return () => {
        ipcRenderer.removeListener('agent:event', listener)
      }
    },
    onToolCall: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: import('../shared/agent').AgentToolCallRequest
      ): void => callback(payload)
      ipcRenderer.on('agent:tool-call', listener)
      return () => {
        ipcRenderer.removeListener('agent:tool-call', listener)
      }
    }
  },
  scene: {
    analyze: (input: import('../shared/scene-analyze').SceneAnalyzeInput) =>
      invoke('scene:analyze', input),
    uploadImage: (input: { name: string; mime: string; data: ArrayBuffer }) =>
      invoke('scene:upload-image', input),
    pickImage: () => invoke('scene:pick-image'),
    uploadAsset: (input: {
      kind: 'image' | 'video' | 'audio' | 'model'
      mime: string
      data: ArrayBuffer
    }) => invoke('scene:upload-asset', input),
    pickModel: () => invoke('scene:pick-model')
  },
  pipeline: {
    savePlan: (plan) => invoke('pipeline:save-plan', plan),
    loadPlan: (planId) => invoke('pipeline:load-plan', planId)
  },
  skills: {
    list: () => invoke('skills:list'),
    files: (scope, name) => invoke('skills:files', scope, name),
    readFile: (scope, name, path) =>
      invoke('skills:read-file', scope, name, path),
    create: (input) => invoke('skills:create', input),
    save: (input) => invoke('skills:save', input),
    remove: (scope, name) => invoke('skills:remove', scope, name),
    uploadFiles: (scope, name, folder) =>
      invoke('skills:upload-files', scope, name, folder),
    removeFile: (scope, name, path) =>
      invoke('skills:remove-file', scope, name, path),
    clone: (input) => invoke('skills:clone', input),
    setOverride: (input) => invoke('skills:set-override', input),
    pickImport: (kind) => invoke('skills:pick-import', kind),
    installImport: (input) =>
      invoke('skills:install-import', input),
    discardImport: (token) =>
      invoke('skills:discard-import', token),
    openDirectory: (scope, name) =>
      invoke('skills:open-directory', scope, name),
    openFile: (scope, name, path) =>
      invoke('skills:open-file', scope, name, path)
  },
  stage: {
    create: (name?: string) => invoke('stage:create', name),
    load: (stageId: string) => invoke('stage:load', stageId),
    save: (doc: DirectorStageDoc) => invoke('stage:save', doc),
    delete: (stageId: string) => invoke('stage:delete', stageId),
    duplicate: (stageId: string) =>
      invoke('stage:duplicate', stageId),
    capture: (input: { stageId: string; dataUrl: string }) =>
      invoke('stage:capture', input),
    exportPreview: (input: import('../shared/ipc-contract').StageExportInput) =>
      invoke('stage:export-preview', input),
    cancelExport: (stageId: string) =>
      invoke('stage:export-cancel', stageId),
    onExportProgress: (callback) => {
      const listener = (
        _event: Electron.IpcRendererEvent,
        payload: StageExportProgress
      ): void => callback(payload)
      ipcRenderer.on('stage:export-progress', listener)
      return () => {
        ipcRenderer.removeListener('stage:export-progress', listener)
      }
    }
  },
  mobile: {
    getStatus: () => invoke('mobile:get-status'),
    createPairingCode: () => invoke('mobile:create-pairing-code'),
    listDevices: () => invoke('mobile:list-devices'),
    revokeDevice: (deviceId: string) => invoke('mobile:revoke-device', deviceId),
    setEnabled: (enabled: boolean, agreedWarning?: boolean) =>
      invoke('mobile:set-enabled', enabled, agreedWarning ?? false),
    setKeepAwake: (keepAwake: boolean) =>
      invoke('mobile:set-keep-awake', keepAwake),
    agreeWarning: () => invoke('mobile:agree-warning'),
    changePassword: (input: unknown) => invoke('mobile:change-password', input),
    resetRemote: () => invoke('mobile:reset-remote'),
    onCanvasCommand: (callback: (commands: CanvasCommand[]) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown): void =>
        callback(payload as CanvasCommand[])
      ipcRenderer.on('mobile:canvas-command', listener)
      return () => {
        ipcRenderer.removeListener('mobile:canvas-command', listener)
      }
    },
    onRunOperation: (callback: (payload: { nodeId: string; operationId?: string }) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown): void =>
        callback(payload as { nodeId: string; operationId?: string })
      ipcRenderer.on('mobile:run-operation', listener)
      return () => {
        ipcRenderer.removeListener('mobile:run-operation', listener)
      }
    },
    onSelectNodes: (callback: (nodeIds: string[]) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown): void =>
        callback(payload as string[])
      ipcRenderer.on('mobile:select-nodes', listener)
      return () => {
        ipcRenderer.removeListener('mobile:select-nodes', listener)
      }
    },
    sendCanvasState: (state: MobileCanvasPush) => ipcRenderer.send('mobile:canvas-state', state),
    onOpenProjectRequest: (callback: (path: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown): void =>
        callback(payload as string)
      ipcRenderer.on('mobile:open-project', listener)
      return () => {
        ipcRenderer.removeListener('mobile:open-project', listener)
      }
    },
    onSwitchCanvasRequest: (callback: (canvasId: string) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown): void =>
        callback(payload as string)
      ipcRenderer.on('mobile:switch-canvas', listener)
      return () => {
        ipcRenderer.removeListener('mobile:switch-canvas', listener)
      }
    },
    onPaired: (callback: (device: MobileDeviceInfo) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown): void =>
        callback(payload as MobileDeviceInfo)
      ipcRenderer.on('mobile:paired', listener)
      return () => {
        ipcRenderer.removeListener('mobile:paired', listener)
      }
    },
    onStatusChanged: (callback: (status: MobileRemoteStatus) => void) => {
      const listener = (_event: Electron.IpcRendererEvent, payload: unknown): void =>
        callback(payload as MobileRemoteStatus)
      ipcRenderer.on('mobile:status-changed', listener)
      return () => {
        ipcRenderer.removeListener('mobile:status-changed', listener)
      }
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
