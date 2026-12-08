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
import type { AppErrorPayload, IpcResult } from '../shared/errors'
import type { LanguageCode } from '../shared/i18n'
import type { CloudStorageInput } from '../shared/cloud-storage'
import type { LocalAdapterStatus } from '../shared/local-adapter'
import type { McpWriteCommand, McpWriteResult } from '../shared/mcp-command'
import type { TimelineDoc } from '../shared/timeline-schema'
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
    saveCanvas: (path: string, canvas: CanvasData) =>
      invoke('project:save-canvas', path, canvas),
    importAssets: () => invoke('project:import-assets'),
    recent: () => invoke('project:recent'),
    readCover: (path: string) => invoke('project:cover-read', path),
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
  palette: {
    saveSwatch: (input: {
      paletteId: string
      orientation: 'h' | 'v'
      png: ArrayBuffer
    }) => invoke('palette:save-swatch', input)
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
    exportMarkdown: (studyId: string) =>
      invoke('film-study:export-markdown', studyId),
    exportAnalysisPackage: (studyId: string) =>
      invoke('film-study:export-analysis-package', studyId),
    exportBundle: (studyId: string) =>
      invoke('film-study:export-bundle', studyId),
    importAnalysis: (studyId: string) =>
      invoke('film-study:import-analysis', studyId),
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
  }
}

contextBridge.exposeInMainWorld('api', api)
