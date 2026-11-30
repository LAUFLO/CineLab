import { contextBridge, ipcRenderer } from 'electron'
import type { CineApi, ThemeMode } from '../shared/ipc-contract'
import type { CanvasData } from '../shared/project-schema'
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
import type { CloudStorageInput } from '../shared/cloud-storage'
import type { LocalAdapterStatus } from '../shared/local-adapter'
import type { McpWriteCommand, McpWriteResult } from '../shared/mcp-command'
import type { TimelineDoc } from '../shared/timeline-schema'
import type { DirectorStageDoc } from '../shared/stage-schema'
import type { StageExportProgress } from '../shared/ipc-contract'
import type {
  FilmStudy,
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
const api: CineApi = {
  app: {
    getInfo: () => ipcRenderer.invoke('app:get-info'),
    setTheme: (theme: ThemeMode) => ipcRenderer.invoke('app:set-theme', theme),
    setZoom: (factor: number) => ipcRenderer.invoke('app:set-zoom', factor),
    onCloseRequested: (callback: () => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('app:close-requested', listener)
      return () => ipcRenderer.removeListener('app:close-requested', listener)
    },
    confirmClose: () => ipcRenderer.send('app:confirm-close'),
    openLogs: () => ipcRenderer.invoke('app:open-logs'),
    openExternal: (url: string) => ipcRenderer.invoke('app:open-external', url),
    log: (level: 'info' | 'warn' | 'error', message: string) =>
      ipcRenderer.invoke('app:log', level, message),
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
    bootstrap: () => ipcRenderer.invoke('project:bootstrap'),
    create: (
      name: string,
      parentDir?: string,
      templateId?: ProjectTemplateId
    ) => ipcRenderer.invoke('project:create', name, parentDir, templateId),
    open: (path: string) => ipcRenderer.invoke('project:open', path),
    saveCanvas: (path: string, canvas: CanvasData) =>
      ipcRenderer.invoke('project:save-canvas', path, canvas),
    recent: () => ipcRenderer.invoke('project:recent'),
    readCover: (path: string) => ipcRenderer.invoke('project:cover-read', path),
    setCoverFromLocal: (path: string) =>
      ipcRenderer.invoke('project:cover-set-local', path),
    setCoverFromAsset: (path: string, assetPath: string) =>
      ipcRenderer.invoke('project:cover-set-asset', path, assetPath),
    removeCover: (path: string) =>
      ipcRenderer.invoke('project:cover-remove', path),
    pickCreate: (templateId?: ProjectTemplateId) =>
      ipcRenderer.invoke('project:pick-create', templateId),
    pickOpen: () => ipcRenderer.invoke('project:pick-open'),
    reveal: (path: string) => ipcRenderer.invoke('project:reveal', path),
    rename: (path: string, name: string) =>
      ipcRenderer.invoke('project:rename', path, name),
    createCanvas: (path: string, name?: string) =>
      ipcRenderer.invoke('project:create-canvas', path, name),
    switchCanvas: (path: string, canvasId: string) =>
      ipcRenderer.invoke('project:switch-canvas', path, canvasId),
    renameCanvas: (path: string, canvasId: string, name: string) =>
      ipcRenderer.invoke('project:rename-canvas', path, canvasId, name),
    deleteCanvas: (path: string, canvasId: string) =>
      ipcRenderer.invoke('project:delete-canvas', path, canvasId),
    delete: () => ipcRenderer.invoke('project:delete'),
    close: () => ipcRenderer.invoke('project:close')
  },
  workflow: {
    list: () => ipcRenderer.invoke('workflow:list'),
    read: (slug: string) => ipcRenderer.invoke('workflow:read', slug),
    save: (input) => ipcRenderer.invoke('workflow:save', input),
    rename: (slug: string, name: string) =>
      ipcRenderer.invoke('workflow:rename', slug, name),
    delete: (slug: string) => ipcRenderer.invoke('workflow:delete', slug),
    export: (slug: string) => ipcRenderer.invoke('workflow:export', slug),
    import: () => ipcRenderer.invoke('workflow:import'),
    apply: (slug: string, offset?: { x: number; y: number }) =>
      ipcRenderer.invoke('workflow:apply', slug, offset)
  },
  settings: {
    listProviders: () => ipcRenderer.invoke('settings:list-providers'),
    saveProvider: (input: ProviderInput) =>
      ipcRenderer.invoke('settings:save-provider', input),
    deleteProvider: (id: string) =>
      ipcRenderer.invoke('settings:delete-provider', id),
    testConnection: (input: ConnectionTestInput) =>
      ipcRenderer.invoke('settings:test-connection', input),
    fetchModels: (input: ConnectionTestInput) =>
      ipcRenderer.invoke('settings:fetch-models', input),
    modelsConfig: () => ipcRenderer.invoke('settings:models-config'),
    openModelsFile: () => ipcRenderer.invoke('settings:open-models-file'),
    downloadModelSkill: () =>
      ipcRenderer.invoke('settings:download-model-skill'),
    copyText: (text: string) => ipcRenderer.invoke('settings:copy-text', text),
    getOperationBindings: () =>
      ipcRenderer.invoke('settings:operation-bindings'),
    saveOperationBindings: (bindings: OperationBindings) =>
      ipcRenderer.invoke('settings:save-operation-bindings', bindings),
    getPreferences: () => ipcRenderer.invoke('settings:get-preferences'),
    savePreferences: (input: Preferences) =>
      ipcRenderer.invoke('settings:save-preferences', input),
    resetPreferences: () => ipcRenderer.invoke('settings:reset-preferences'),
    exportPreferences: () => ipcRenderer.invoke('settings:export-preferences'),
    importPreferences: () => ipcRenderer.invoke('settings:import-preferences'),
    chooseProjectDir: () => ipcRenderer.invoke('settings:choose-project-dir'),
    openDataDir: () => ipcRenderer.invoke('settings:open-data-dir'),
    pendingModels: () => ipcRenderer.invoke('settings:pending-models'),
    applyPendingModels: () =>
      ipcRenderer.invoke('settings:apply-pending-models'),
    discardPendingModels: () =>
      ipcRenderer.invoke('settings:discard-pending-models'),
    onModelsPending: (callback: () => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('settings:models-pending', listener)
      return () =>
        ipcRenderer.removeListener('settings:models-pending', listener)
    },
    onModelsChanged: (callback: () => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('settings:models-changed', listener)
      return () =>
        ipcRenderer.removeListener('settings:models-changed', listener)
    }
  },
  storage: {
    getCloud: () => ipcRenderer.invoke('storage:get-cloud'),
    saveCloud: (input: CloudStorageInput) =>
      ipcRenderer.invoke('storage:save-cloud', input),
    clearCloud: () => ipcRenderer.invoke('storage:clear-cloud'),
    testCloud: () => ipcRenderer.invoke('storage:test-cloud'),
    upload: (path: string, contentType?: string) =>
      ipcRenderer.invoke('storage:upload', path, contentType),
    getUploads: () => ipcRenderer.invoke('storage:cloud-uploads'),
    clearUploads: () => ipcRenderer.invoke('storage:clear-uploads')
  },
  localAdapters: {
    list: () => ipcRenderer.invoke('local-adapters:list'),
    reload: (id: string) => ipcRenderer.invoke('local-adapters:reload', id),
    openDir: () => ipcRenderer.invoke('local-adapters:open-dir'),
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
    status: () => ipcRenderer.invoke('mcp:status'),
    config: () => ipcRenderer.invoke('mcp:config'),
    resetToken: () => ipcRenderer.invoke('mcp:reset-token'),
    revealConfig: () => ipcRenderer.invoke('mcp:reveal-config'),
    copy: (text: string) => ipcRenderer.invoke('mcp:copy', text)
  },
  generate: {
    run: (request: GenerateRequest) =>
      ipcRenderer.invoke('generate:run', request),
    cancel: (runId: string) => ipcRenderer.invoke('generate:cancel', runId),
    cancelAll: () => ipcRenderer.invoke('generate:cancel-all'),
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
    root: () => ipcRenderer.invoke('library:root'),
    chooseRoot: () => ipcRenderer.invoke('library:choose-root'),
    pickRoot: () => ipcRenderer.invoke('library:pick-root'),
    setRoot: (path: string) => ipcRenderer.invoke('library:set-root', path),
    migrateRoot: (target: string) =>
      ipcRenderer.invoke('library:migrate-root', target),
    migrateDefault: () => ipcRenderer.invoke('library:migrate-default'),
    cancelMigrate: () => ipcRenderer.invoke('library:migrate-cancel'),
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
    resetRoot: () => ipcRenderer.invoke('library:reset-root'),
    revealRoot: () => ipcRenderer.invoke('library:reveal-root'),

    tree: () => ipcRenderer.invoke('library:tree'),
    listAssets: (folder: string) =>
      ipcRenderer.invoke('library:list-assets', folder),
    listAllAssets: () => ipcRenderer.invoke('library:list-all-assets'),
    createFolder: (parent: string, name: string) =>
      ipcRenderer.invoke('library:create-folder', parent, name),
    renameFolder: (path: string, name: string) =>
      ipcRenderer.invoke('library:rename-folder', path, name),
    deleteFolder: (path: string) =>
      ipcRenderer.invoke('library:delete-folder', path),

    importAssets: (folder: string) =>
      ipcRenderer.invoke('library:import-assets', folder),
    addAsset: (input: AddToLibraryInput) =>
      ipcRenderer.invoke('library:add-asset', input),
    renameAsset: (path: string, name: string) =>
      ipcRenderer.invoke('library:rename-asset', path, name),
    moveAsset: (path: string, folder: string) =>
      ipcRenderer.invoke('library:move-asset', path, folder),
    deleteAsset: (path: string) =>
      ipcRenderer.invoke('library:delete-asset', path),
    setAssetTags: (path: string, tags: string[]) =>
      ipcRenderer.invoke('library:set-asset-tags', path, tags),
    reveal: (path: string) => ipcRenderer.invoke('library:reveal', path),

    listCharacters: () => ipcRenderer.invoke('library:list-characters'),
    saveAssets: (inputs: SaveAssetInput[], folder?: string) =>
      ipcRenderer.invoke('library:save-assets', inputs, folder),
    listTemplates: () => ipcRenderer.invoke('library:list-templates'),
    saveTemplate: (input: TemplateInput) =>
      ipcRenderer.invoke('library:save-template', input),
    deleteTemplate: (id: string) =>
      ipcRenderer.invoke('library:delete-template', id),
    thumbCacheInfo: () => ipcRenderer.invoke('library:thumb-cache-info'),
    clearThumbCache: () => ipcRenderer.invoke('library:clear-thumb-cache'),
    listStyles: () => ipcRenderer.invoke('library:list-styles'),
    saveStyle: (input: StyleSaveInput) =>
      ipcRenderer.invoke('library:save-style', input),
    deleteStyle: (id: string) => ipcRenderer.invoke('library:delete-style', id),
    pickStyleCover: () => ipcRenderer.invoke('library:pick-style-cover'),
    pickImageDataUrl: () => ipcRenderer.invoke('library:pick-image-data-url')
  },
  components: {
    status: () => ipcRenderer.invoke('components:status'),
    checkUpdates: (force?: boolean) =>
      ipcRenderer.invoke('components:check-updates', force),
    install: (kind: ComponentKind) =>
      ipcRenderer.invoke('components:install', kind),
    pause: (kind: ComponentKind) =>
      ipcRenderer.invoke('components:pause', kind),
    remove: (kind: ComponentKind) =>
      ipcRenderer.invoke('components:remove', kind),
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
    getState: () => ipcRenderer.invoke('update:get-state'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    openFallback: () => ipcRenderer.invoke('update:open-fallback'),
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
      ipcRenderer.invoke('media:split-grid', input),
    stitch: (input: StitchRequest) => ipcRenderer.invoke('media:stitch', input),
    extractFrame: (input: ExtractFrameRequest) =>
      ipcRenderer.invoke('media:extract-frame', input),
    probe: (path: string) => ipcRenderer.invoke('media:probe', path),
    exists: (path: string, scope?: 'project' | 'global') =>
      ipcRenderer.invoke('media:exists', path, scope),
    existsMany: (entries: { path: string; scope: 'project' | 'global' }[]) =>
      ipcRenderer.invoke('media:exists-many', entries),
    thumbnail: (path: string, atSeconds?: number, kind?: 'video' | 'audio') =>
      ipcRenderer.invoke('media:thumbnail', path, atSeconds, kind),
    readImageDataUrl: (path: string, scope?: 'project' | 'global') =>
      ipcRenderer.invoke('media:read-image-data-url', path, scope),
    proxy: (path: string) => ipcRenderer.invoke('media:proxy', path),
    audioPeaks: (input: AudioPeaksRequest) =>
      ipcRenderer.invoke('media:audio-peaks', input),
    listSounds: () => ipcRenderer.invoke('media:list-sounds'),
    importSound: (id: string) => ipcRenderer.invoke('media:import-sound', id),
    splitAv: (input: SplitAvRequest) =>
      ipcRenderer.invoke('media:split-av', input),
    startStemTask: (input: StemTaskRequest) =>
      ipcRenderer.invoke('media:stem-start', input),
    cancelStemTask: (taskId: string) =>
      ipcRenderer.invoke('media:stem-cancel', taskId),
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
      ipcRenderer.invoke('media:crop-video', input),
    cropImage: (input: CropImageRequest) =>
      ipcRenderer.invoke('media:crop-image', input),
    trimVideo: (input: TrimVideoRequest) =>
      ipcRenderer.invoke('media:trim-video', input),
    trimAudio: (input: AudioTrimRequest) =>
      ipcRenderer.invoke('media:trim-audio', input),
    audioSpeed: (input: AudioSpeedRequest) =>
      ipcRenderer.invoke('media:audio-speed', input),
    cropImageRect: (input: CropImageRectRequest) =>
      ipcRenderer.invoke('media:crop-image-rect', input),
    removeSubtitles: (input: RemoveSubtitlesRequest) =>
      ipcRenderer.invoke('media:remove-subtitles', input),
    detectSubtitleRect: (path: string, scope?: 'project' | 'global') =>
      ipcRenderer.invoke('media:detect-subtitle-rect', path, scope),
    captureDepth: (input: DepthCaptureRequest) =>
      ipcRenderer.invoke('media:capture-depth', input),
    startDepthCapture: (input: DepthCaptureRequest) =>
      ipcRenderer.invoke('media:depth-capture-start', input),
    cancelDepthCapture: (taskId: string) =>
      ipcRenderer.invoke('media:depth-capture-cancel', taskId),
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
      ipcRenderer.invoke('media:subject-candidates', input),
    subjectCrop: (input: SubjectCropRequest) =>
      ipcRenderer.invoke('media:subject-crop', input),
    startVisionTask: (input: VisionTaskRequest) =>
      ipcRenderer.invoke('media:vision-start', input),
    cancelVisionTask: (taskId: string) =>
      ipcRenderer.invoke('media:vision-cancel', taskId),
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
      ipcRenderer.invoke('media:save-composite', input)
  },
  timeline: {
    load: (timelineId: string) =>
      ipcRenderer.invoke('timeline:load', timelineId),
    save: (timelineId: string, doc: TimelineDoc) =>
      ipcRenderer.invoke('timeline:save', timelineId, doc),
    duplicate: (timelineId: string) =>
      ipcRenderer.invoke('timeline:duplicate', timelineId),
    delete: (timelineId: string) =>
      ipcRenderer.invoke('timeline:delete', timelineId),
    exportVtt: (doc: TimelineDoc) =>
      ipcRenderer.invoke('timeline:export-vtt', doc),
    export: (
      doc: TimelineDoc,
      settings?: import('../shared/ipc-contract').TimelineExportSettings
    ) => ipcRenderer.invoke('timeline:export', doc, settings),
    cancelExport: () => ipcRenderer.invoke('timeline:export-cancel'),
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
    transcribe: (input) => ipcRenderer.invoke('timeline:transcribe', input),
    cancelTranscribe: () => ipcRenderer.invoke('timeline:transcribe-cancel'),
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
    analyze: (input) => ipcRenderer.invoke('timeline:analyze', input),
    importSubtitles: (path?: string) =>
      ipcRenderer.invoke('timeline:import-subtitles', path)
  },
  filmStudy: {
    extract: (input: FilmStudyExtractRequest) =>
      ipcRenderer.invoke('film-study:extract', input),
    auto: (input: FilmStudyAutoRequest) =>
      ipcRenderer.invoke('film-study:auto', input),
    cancel: (nodeId: string) => ipcRenderer.invoke('film-study:cancel', nodeId),
    load: (studyId: string) => ipcRenderer.invoke('film-study:load', studyId),
    save: (study: FilmStudy) => ipcRenderer.invoke('film-study:save', study),
    exportMarkdown: (studyId: string) =>
      ipcRenderer.invoke('film-study:export-markdown', studyId),
    exportAnalysisPackage: (studyId: string) =>
      ipcRenderer.invoke('film-study:export-analysis-package', studyId),
    exportBundle: (studyId: string) =>
      ipcRenderer.invoke('film-study:export-bundle', studyId),
    importAnalysis: (studyId: string) =>
      ipcRenderer.invoke('film-study:import-analysis', studyId),
    extractSubtitles: (studyId: string) =>
      ipcRenderer.invoke('film-study:extract-subtitles', studyId),
    importSubtitles: (studyId: string) =>
      ipcRenderer.invoke('film-study:import-subtitles', studyId),
    analyze: (studyId: string, modelKey: string) =>
      ipcRenderer.invoke('film-study:analyze', studyId, modelKey),
    rerunShot: (studyId: string, index: number, modelKey?: string) =>
      ipcRenderer.invoke('film-study:rerun-shot', studyId, index, modelKey),
    splitScenes: (studyId: string, modelKey?: string) =>
      ipcRenderer.invoke('film-study:split-scenes', studyId, modelKey),
    contactSheet: (studyId: string) =>
      ipcRenderer.invoke('film-study:contact-sheet', studyId),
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
    project: (projectName: string) =>
      ipcRenderer.invoke('export:project', projectName),
    canvasPng: (projectName: string, canvasName: string) =>
      ipcRenderer.invoke('export:canvas-png', projectName, canvasName),
    asset: (relPath: string, fileName: string, scope?: 'project' | 'global') =>
      ipcRenderer.invoke('export:asset', relPath, fileName, scope),
    deleteFile: (relPath: string) =>
      ipcRenderer.invoke('export:delete-file', relPath),
    assets: (inputs: AssetRef[], fileName: string) =>
      ipcRenderer.invoke('export:assets', inputs, fileName),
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
    ) => ipcRenderer.invoke('export:concat-videos', paths, options),
    pickFile: (kind: 'subtitle' | 'audio') =>
      ipcRenderer.invoke('export:pick-file', kind)
  },
  clipboard: {
    read: () => ipcRenderer.invoke('clipboard:read')
  },
  agent: {
    chat: (input) => ipcRenderer.invoke('agent:chat', input),
    cancel: (turnId) => ipcRenderer.invoke('agent:cancel', turnId),
    toolResult: (input) => ipcRenderer.invoke('agent:tool-result', input),
    confirm: (input) => ipcRenderer.invoke('agent:confirm', input),
    sessionLoad: (sessionId) =>
      ipcRenderer.invoke('agent:session-load', sessionId),
    sessionList: () => ipcRenderer.invoke('agent:session-list'),
    sessionCreate: (title) => ipcRenderer.invoke('agent:session-create', title),
    sessionRename: (sessionId, title) =>
      ipcRenderer.invoke('agent:session-rename', sessionId, title),
    sessionDelete: (sessionId) =>
      ipcRenderer.invoke('agent:session-delete', sessionId),
    sessionCompact: (sessionId, modelKey) =>
      ipcRenderer.invoke('agent:session-compact', sessionId, modelKey),
    modelInfo: (modelKey) => ipcRenderer.invoke('agent:model-info', modelKey),
    textModels: () => ipcRenderer.invoke('agent:text-models'),
    models: () => ipcRenderer.invoke('agent:models'),
    proposalCreate: (input) =>
      ipcRenderer.invoke('agent:proposal-create', input),
    proposalActive: (sessionId) =>
      ipcRenderer.invoke('agent:proposal-active', sessionId),
    proposalSubmit: (proposalId, targetNodeId) =>
      ipcRenderer.invoke('agent:proposal-submit', proposalId, targetNodeId),
    proposalCancel: (proposalId) =>
      ipcRenderer.invoke('agent:proposal-cancel', proposalId),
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
      ipcRenderer.invoke('scene:analyze', input),
    uploadImage: (input: { name: string; mime: string; data: ArrayBuffer }) =>
      ipcRenderer.invoke('scene:upload-image', input),
    pickImage: () => ipcRenderer.invoke('scene:pick-image'),
    uploadAsset: (input: {
      kind: 'image' | 'video' | 'audio' | 'model'
      mime: string
      data: ArrayBuffer
    }) => ipcRenderer.invoke('scene:upload-asset', input),
    pickModel: () => ipcRenderer.invoke('scene:pick-model')
  },
  skills: {
    list: () => ipcRenderer.invoke('skills:list'),
    files: (scope, name) => ipcRenderer.invoke('skills:files', scope, name),
    readFile: (scope, name, path) =>
      ipcRenderer.invoke('skills:read-file', scope, name, path),
    create: (input) => ipcRenderer.invoke('skills:create', input),
    save: (input) => ipcRenderer.invoke('skills:save', input),
    remove: (scope, name) => ipcRenderer.invoke('skills:remove', scope, name),
    uploadFiles: (scope, name, folder) =>
      ipcRenderer.invoke('skills:upload-files', scope, name, folder),
    removeFile: (scope, name, path) =>
      ipcRenderer.invoke('skills:remove-file', scope, name, path),
    clone: (input) => ipcRenderer.invoke('skills:clone', input),
    setOverride: (input) => ipcRenderer.invoke('skills:set-override', input),
    pickImport: (kind) => ipcRenderer.invoke('skills:pick-import', kind),
    installImport: (input) =>
      ipcRenderer.invoke('skills:install-import', input),
    discardImport: (token) =>
      ipcRenderer.invoke('skills:discard-import', token),
    openDirectory: (scope, name) =>
      ipcRenderer.invoke('skills:open-directory', scope, name),
    openFile: (scope, name, path) =>
      ipcRenderer.invoke('skills:open-file', scope, name, path)
  },
  stage: {
    create: (name?: string) => ipcRenderer.invoke('stage:create', name),
    load: (stageId: string) => ipcRenderer.invoke('stage:load', stageId),
    save: (doc: DirectorStageDoc) => ipcRenderer.invoke('stage:save', doc),
    delete: (stageId: string) => ipcRenderer.invoke('stage:delete', stageId),
    duplicate: (stageId: string) =>
      ipcRenderer.invoke('stage:duplicate', stageId),
    capture: (input: { stageId: string; dataUrl: string }) =>
      ipcRenderer.invoke('stage:capture', input),
    exportPreview: (input: import('../shared/ipc-contract').StageExportInput) =>
      ipcRenderer.invoke('stage:export-preview', input),
    cancelExport: (stageId: string) =>
      ipcRenderer.invoke('stage:export-cancel', stageId),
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
  }
}

contextBridge.exposeInMainWorld('api', api)
