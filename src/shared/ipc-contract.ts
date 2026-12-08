import type { PipelinePlan } from './pipeline-schema'
import type { AssetRef, AssetScope } from './asset-schema'
import type {
  CanvasData,
  ProjectMeta,
  ProjectSnapshot,
  RecentProject
} from './project-schema'
import type { ProjectTemplateId } from './project-templates'
import type {
  WorkflowApplyResult,
  WorkflowImportResult,
  WorkflowPackage,
  WorkflowSaveInput,
  WorkflowSummary
} from './workflow-schema'
import type {
  ConnectionTestInput,
  ConnectionTestResult,
  FetchModelsResult,
  ProviderConfig,
  ProviderInput
} from './provider-schema'
import type {
  GenerateHandle,
  GenerateRequest,
  GeneratedAsset,
  GenerationEvent
} from './generation'
import type {
  ComponentEvent,
  ComponentKind,
  ComponentStatus,
  ComponentUpdateInfo
} from './components'
import type { Preferences } from './preferences'
import type {
  CloudClearResult,
  CloudStorageInput,
  CloudStorageStatus,
  CloudStorageTestResult,
  CloudUploadResult,
  CloudUploadStats
} from './cloud-storage'
import type {
  LocalAdapterRepairPrompt,
  LocalAdapterStatus
} from './local-adapter'
import type { McpWriteCommand, McpWriteResult } from './mcp-command'
import type {
  FilmStudy,
  FilmStudyAudioMode,
  FilmStudyAutoAsset,
  FilmStudyAutoRequest,
  FilmStudyAutoResult,
  FilmStudyExportResult,
  FilmStudyExtractRequest,
  FilmStudyExtractResult,
  FilmStudyProgress
} from './film-study'
import type {
  AddToLibraryInput,
  SaveAssetInput,
  CharacterCard,
  LibraryAsset,
  LibraryFolderNode,
  LibraryRootInfo,
  PromptTemplate,
  TemplateInput,
  ThumbCacheInfo
} from './library-schema'
import type { StyleCard, StyleSaveInput } from './style-schema'
import type { PaletteCard, PaletteSaveInput } from './palette-schema'
import type {
  PoseCategoryEntry,
  PoseGroup,
  PoseRef,
  PoseSaveInput
} from './pose-schema'
import type {
  LibraryMigrateProgress,
  LibraryMigrateResult
} from './library-migration'
import type { ModelsConfigStatus, ModelsFileProvider } from './models-file'
import type {
  AgentChatRequest,
  AgentConfirmInput,
  AgentEvent,
  AgentModelInfo,
  AgentProposal,
  AgentProposalDraft,
  AgentSessionInfo,
  AgentSessionSnapshot,
  AgentToolCallRequest,
  AgentToolResultInput
} from './agent'
import type { DirectorStageDoc } from './stage-schema'
import type {
  SkillAdminEntry,
  SkillCloneInput,
  SkillFileContent,
  SkillFileEntry,
  SkillImportInstallInput,
  SkillImportKind,
  SkillImportPreview,
  SkillOverrideInput,
  SkillScope,
  SkillUploadFolder,
  SkillUploadResult,
  SkillWriteInput
} from './skills'
import type { OperationBindings } from './operation-schema'
import type { TimelineDoc } from './timeline-schema'
import type { ImportedSound, SoundAsset } from './sound-schema'
import type { UpdateApi } from './update'
import type {
  AudioPeaksRequest,
  CropImageRectRequest,
  CropImageRequest,
  CropImageResult,
  CropVideoRequest,
  CropVideoResult,
  DepthCaptureRequest,
  DepthCaptureResult,
  DepthTaskEvent,
  DepthTaskStartResult,
  ExtractFrameRequest,
  ExtractFrameResult,
  GridSplitRequest,
  GridSplitResult,
  RemoveSubtitlesRequest,
  RemoveSubtitlesResult,
  MediaProbe,
  SubtitleRect,
  AudioSpeedRequest,
  AudioSpeedResult,
  AudioTrimRequest,
  AudioTrimResult,
  SplitAvRequest,
  SplitAvResult,
  StemTaskEvent,
  StemTaskRequest,
  StemTaskStartResult,
  StitchRequest,
  StitchResult,
  SubjectCandidatesRequest,
  SubjectCandidatesResult,
  SubjectCropRequest,
  SubjectCropResult,
  TrimVideoRequest,
  TrimVideoResult,
  VisionTaskEvent,
  VisionTaskRequest,
  VisionTaskStartResult,
  SaveCompositeRequest
} from './media'

export type ThemeMode = 'light' | 'dark' | 'system'

export interface AppInfo {
  version: string
  platform: string
  dataDir: string
}

export interface ImportedProjectAsset {
  asset: GeneratedAsset
  name: string
}

export interface ProjectApi {
  bootstrap(): Promise<ProjectSnapshot | null>
  create(
    name: string,
    parentDir?: string,
    templateId?: ProjectTemplateId
  ): Promise<ProjectSnapshot>
  open(path: string): Promise<ProjectSnapshot>
  saveCanvas(path: string, canvas: CanvasData): Promise<void>
  importAssets(): Promise<ImportedProjectAsset[]>
  recent(): Promise<RecentProject[]>
  readCover(path: string): Promise<string | null>
  setCoverFromLocal(path: string): Promise<{ ok: boolean; canceled?: boolean }>
  setCoverFromAsset(path: string, assetPath: string): Promise<{ ok: boolean }>
  removeCover(path: string): Promise<void>
  pickCreate(templateId?: ProjectTemplateId): Promise<ProjectSnapshot | null>
  pickOpen(): Promise<ProjectSnapshot | null>
  reveal(path: string): Promise<void>
  rename(path: string, name: string): Promise<ProjectMeta>
  createCanvas(path: string, name?: string): Promise<ProjectSnapshot>
  switchCanvas(path: string, canvasId: string): Promise<ProjectSnapshot>
  renameCanvas(
    path: string,
    canvasId: string,
    name: string
  ): Promise<ProjectMeta>
  deleteCanvas(path: string, canvasId: string): Promise<ProjectSnapshot>
  delete(): Promise<boolean>
  close(): Promise<void>
}

export interface WorkflowApi {
  list(): Promise<WorkflowSummary[]>
  read(slug: string): Promise<WorkflowPackage>
  save(input: WorkflowSaveInput): Promise<WorkflowSummary>
  rename(slug: string, name: string): Promise<WorkflowSummary>
  delete(slug: string): Promise<void>
  export(slug: string): Promise<ExportResult>
  import(): Promise<WorkflowImportResult | null>
  apply(
    slug: string,
    offset?: { x: number; y: number }
  ): Promise<WorkflowApplyResult>
}

import type { LanguageCode } from './i18n'

export interface SettingsApi {
  listProviders(): Promise<ProviderConfig[]>
  saveProvider(input: ProviderInput): Promise<ProviderConfig>
  deleteProvider(id: string): Promise<void>
  testConnection(input: ConnectionTestInput): Promise<ConnectionTestResult>
  fetchModels(input: ConnectionTestInput): Promise<FetchModelsResult>
  modelsConfig(): Promise<ModelsConfigStatus>
  pendingModels(): Promise<{
    file: string
    exists: boolean
    providers: ModelsFileProvider[]
    errors: string[]
    warnings: string[]
  }>
  applyPendingModels(): Promise<{
    applied: boolean
    message?: string
    providers?: number
  }>
  discardPendingModels(): Promise<void>
  onModelsPending(callback: () => void): () => void
  openModelsFile(): Promise<string>
  downloadModelSkill(): Promise<{ path?: string; canceled?: boolean }>
  copyText(text: string): Promise<void>
  getOperationBindings(): Promise<OperationBindings>
  saveOperationBindings(bindings: OperationBindings): Promise<void>
  getPreferences(): Promise<Preferences>
  /** 主进程已解析的语言（含 CINELAB_LANGUAGE 强制值） */
  resolvedLanguage(): Promise<LanguageCode>
  savePreferences(input: Preferences): Promise<Preferences>
  resetPreferences(): Promise<Preferences>
  exportPreferences(): Promise<{ path?: string; canceled?: boolean }>
  importPreferences(): Promise<Preferences | null>
  chooseProjectDir(): Promise<string | null>
  openDataDir(): Promise<void>
  onModelsChanged(callback: () => void): () => void
  onLanguageChanged(callback: (language: LanguageCode) => void): () => void
}

export interface StorageApi {
  getCloud(): Promise<CloudStorageStatus>
  saveCloud(input: CloudStorageInput): Promise<CloudStorageStatus>
  clearCloud(): Promise<void>
  testCloud(): Promise<CloudStorageTestResult>
  upload(path: string, contentType?: string): Promise<CloudUploadResult>
  getUploads(): Promise<CloudUploadStats>
  clearUploads(): Promise<CloudClearResult>
}

export interface GenerateApi {
  run(request: GenerateRequest): Promise<GenerateHandle>
  testModel(input: {
    modelKey: string
    params: Record<string, unknown>
    prompt: string
  }): Promise<import('./generation').ModelTestResult>
  cancel(runId: string): Promise<void>
  cancelAll(): Promise<void>
  onEvent(callback: (event: GenerationEvent) => void): () => void
}

export interface LibraryApi {
  root(): Promise<LibraryRootInfo>
  chooseRoot(): Promise<LibraryRootInfo | null>
  pickRoot(): Promise<string | null>
  setRoot(path: string): Promise<LibraryRootInfo>
  migrateRoot(target: string): Promise<LibraryMigrateResult>
  migrateDefault(): Promise<LibraryMigrateResult>
  cancelMigrate(): Promise<void>
  onMigrateProgress(
    callback: (progress: LibraryMigrateProgress) => void
  ): () => void
  resetRoot(): Promise<LibraryRootInfo>
  revealRoot(): Promise<void>

  tree(): Promise<LibraryFolderNode[]>
  listAssets(folder: string): Promise<LibraryAsset[]>
  listAllAssets(): Promise<LibraryAsset[]>
  createFolder(parent: string, name: string): Promise<LibraryFolderNode>
  renameFolder(path: string, name: string): Promise<string>
  deleteFolder(path: string): Promise<void>

  importAssets(folder: string): Promise<LibraryAsset[]>
  addAsset(input: AddToLibraryInput): Promise<LibraryAsset>
  renameAsset(path: string, name: string): Promise<string>
  moveAsset(path: string, folder: string): Promise<string>
  deleteAsset(path: string): Promise<void>
  setAssetTags(path: string, tags: string[]): Promise<string[]>
  reveal(path: string): Promise<void>

  listCharacters(): Promise<CharacterCard[]>
  listStyles(): Promise<StyleCard[]>
  saveStyle(input: StyleSaveInput): Promise<StyleCard>
  deleteStyle(id: string): Promise<void>
  pickStyleCover(): Promise<{ path: string; dataUrl: string } | null>
  listPalettes(): Promise<PaletteCard[]>
  savePalette(input: PaletteSaveInput): Promise<PaletteCard>
  deletePalette(id: string): Promise<void>
  pickPaletteSource(): Promise<{ path: string; dataUrl: string } | null>
  listPoses(): Promise<PoseGroup[]>
  savePose(input: PoseSaveInput): Promise<PoseGroup>
  deletePose(id: string): Promise<void>
  checkPoseRefs(refs: PoseRef[]): Promise<string[]>
  listPoseCategories(): Promise<PoseCategoryEntry[]>
  savePoseCategory(name: string): Promise<PoseCategoryEntry[]>
  renamePoseCategory(
    oldName: string,
    newName: string
  ): Promise<PoseCategoryEntry[]>
  deletePoseCategory(name: string): Promise<PoseCategoryEntry[]>
  pickPoseImage(): Promise<{ path: string; dataUrl: string } | null>
  pickImageDataUrl(): Promise<{ path: string; dataUrl: string } | null>
  saveAssets(inputs: SaveAssetInput[], folder?: string): Promise<LibraryAsset[]>

  listTemplates(): Promise<PromptTemplate[]>
  saveTemplate(input: TemplateInput): Promise<PromptTemplate>
  deleteTemplate(id: string): Promise<void>
  thumbCacheInfo(): Promise<ThumbCacheInfo>
  clearThumbCache(): Promise<ThumbCacheInfo>
}

export interface ExportResult {
  ok: boolean
  path?: string
  canceled?: boolean
  error?: string
  copiedAssets?: number
}

export type ClipboardContent =
  | { kind: 'image'; asset: GeneratedAsset }
  | { kind: 'text'; text: string }
  | null

export interface ClipboardApi {
  read(): Promise<ClipboardContent>
  write(text: string): Promise<void>
}

export interface ExportApi {
  project(
    projectName: string,
    options?: { includePoseImages?: boolean }
  ): Promise<ExportResult>
  canvasPng(projectName: string, canvasName: string): Promise<ExportResult>
  asset(
    relPath: string,
    fileName: string,
    scope?: AssetScope
  ): Promise<ExportResult>
  deleteFile(relPath: string): Promise<void>
  assets(inputs: AssetRef[], fileName: string): Promise<ExportResult>
  concatVideos(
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
  ): Promise<ExportResult>
  pickFile(kind: 'subtitle' | 'audio'): Promise<string | null>
}

export interface MediaApi {
  splitGrid(input: GridSplitRequest): Promise<GridSplitResult>
  stitch(input: StitchRequest): Promise<StitchResult>
  extractFrame(input: ExtractFrameRequest): Promise<ExtractFrameResult>
  splitAv(input: SplitAvRequest): Promise<SplitAvResult>
  startStemTask(input: StemTaskRequest): Promise<StemTaskStartResult>
  cancelStemTask(taskId: string): Promise<void>
  onStemTaskEvent(callback: (event: StemTaskEvent) => void): () => void
  cropVideo(input: CropVideoRequest): Promise<CropVideoResult>
  probe(path: string): Promise<MediaProbe>
  exists(path: string, scope?: 'project' | 'global'): Promise<boolean>
  existsMany(
    entries: { path: string; scope: 'project' | 'global' }[]
  ): Promise<boolean[]>
  thumbnail(
    path: string,
    atSeconds?: number,
    kind?: 'video' | 'audio'
  ): Promise<string | null>
  readImageDataUrl(
    path: string,
    scope?: 'project' | 'global'
  ): Promise<{ dataUrl: string }>
  proxy(path: string): Promise<string | null>
  audioPeaks(input: AudioPeaksRequest): Promise<number[]>
  listSounds(): Promise<SoundAsset[]>
  importSound(id: string): Promise<ImportedSound>
  cropImage(input: CropImageRequest): Promise<CropImageResult>
  cropImageRect(input: CropImageRectRequest): Promise<CropImageResult>
  trimVideo(input: TrimVideoRequest): Promise<TrimVideoResult>
  trimAudio(input: AudioTrimRequest): Promise<AudioTrimResult>
  audioSpeed(input: AudioSpeedRequest): Promise<AudioSpeedResult>
  removeSubtitles(input: RemoveSubtitlesRequest): Promise<RemoveSubtitlesResult>
  detectSubtitleRect(
    path: string,
    scope?: 'project' | 'global'
  ): Promise<SubtitleRect | null>
  captureDepth(input: DepthCaptureRequest): Promise<DepthCaptureResult>
  startDepthCapture(input: DepthCaptureRequest): Promise<DepthTaskStartResult>
  cancelDepthCapture(taskId: string): Promise<void>
  onDepthCaptureEvent(callback: (event: DepthTaskEvent) => void): () => void
  subjectCandidates(
    input: SubjectCandidatesRequest
  ): Promise<SubjectCandidatesResult>
  subjectCrop(input: SubjectCropRequest): Promise<SubjectCropResult>
  startVisionTask(input: VisionTaskRequest): Promise<VisionTaskStartResult>
  cancelVisionTask(taskId: string): Promise<void>
  onVisionTaskEvent(callback: (event: VisionTaskEvent) => void): () => void
  saveComposite(input: SaveCompositeRequest): Promise<GeneratedAsset>
}

export interface ComponentsApi {
  status(): Promise<ComponentStatus[]>
  checkUpdates(force?: boolean): Promise<ComponentUpdateInfo[]>
  install(kind: ComponentKind): Promise<{ started: boolean }>
  pause(kind: ComponentKind): Promise<void>
  remove(kind: ComponentKind): Promise<void>
  onEvent(callback: (event: ComponentEvent) => void): () => void
}

export interface TimelineExportProgress {
  frame: number
  total: number
  stage: 'rendering' | 'encoding' | 'done'
}

export interface TimelineExportResult {
  ok: boolean
  path?: string
  canceled?: boolean
}

export type TimelineVideoCodec = 'h264' | 'hevc' | 'av1'

export interface TimelineExportSettings {
  codec?: TimelineVideoCodec
  crf?: number
}

export type TimelineTranscribeRequest =
  | {
      mode: 'clip'
      path: string
      scope: 'project' | 'global'
      sourceStartMs: number
      durationMs: number
      speed: number
    }
  | {
      mode: 'timeline'
      doc: TimelineDoc
    }

export interface TimelineTranscribeSegment {
  startMs: number
  durationMs: number
  text: string
}

export interface TimelineTranscribeResult {
  segments: TimelineTranscribeSegment[]
  language?: string
}

export interface TimelineTranscribeProgress {
  stage: 'extracting' | 'transcribing'
  percent: number
}

export type TimelineAnalysisKind = 'shots' | 'silences' | 'beats'

export interface TimelineAnalysisRequest {
  kind: TimelineAnalysisKind
  path: string
  scope: 'project' | 'global'
  sourceStartMs: number
  durationMs: number
  speed: number
}

export interface TimelineAnalysisMarker {
  /** 相对片段起点的毫秒 */
  atMs: number
  label: string
  durationMs?: number
  color?: string
}

export interface TimelineAnalysisResult {
  markers: TimelineAnalysisMarker[]
}

export interface TimelineSubtitleCue {
  startMs: number
  endMs: number
  text: string
}

export interface TimelineSubtitleImportResult {
  name: string
  cues: TimelineSubtitleCue[]
}

export interface TimelineApi {
  load(timelineId: string): Promise<TimelineDoc | null>
  save(timelineId: string, doc: TimelineDoc): Promise<void>
  duplicate(timelineId: string): Promise<string>
  delete(timelineId: string): Promise<void>
  exportVtt(doc: TimelineDoc): Promise<string>
  export(
    doc: TimelineDoc,
    settings?: TimelineExportSettings
  ): Promise<TimelineExportResult>
  cancelExport(): Promise<void>
  onExportProgress(
    callback: (progress: TimelineExportProgress) => void
  ): () => void
  onTimelineChanged(
    callback: (payload: { timelineId: string; at: number }) => void
  ): () => void
  transcribe(
    input: TimelineTranscribeRequest
  ): Promise<TimelineTranscribeResult>
  cancelTranscribe(): Promise<void>
  onTranscribeProgress(
    callback: (progress: TimelineTranscribeProgress) => void
  ): () => void
  analyze(input: TimelineAnalysisRequest): Promise<TimelineAnalysisResult>
  importSubtitles(path?: string): Promise<TimelineSubtitleImportResult | null>
}

export interface FilmStudyApi {
  extract(input: FilmStudyExtractRequest): Promise<FilmStudyExtractResult>
  auto(input: FilmStudyAutoRequest): Promise<FilmStudyAutoResult>
  cancel(nodeId: string): Promise<void>
  load(studyId: string): Promise<FilmStudy>
  save(study: FilmStudy): Promise<FilmStudy>
  exportMarkdown(studyId: string): Promise<FilmStudyExportResult>
  exportAnalysisPackage(studyId: string): Promise<FilmStudyExportResult>
  exportBundle(studyId: string): Promise<FilmStudyExportResult>
  importAnalysis(studyId: string): Promise<FilmStudy | null>
  extractSubtitles(studyId: string): Promise<FilmStudy>
  importSubtitles(studyId: string): Promise<FilmStudy | null>
  analyze(studyId: string, modelKey: string): Promise<FilmStudy>
  rerunShot(
    studyId: string,
    index: number,
    modelKey?: string
  ): Promise<FilmStudy>
  splitScenes(studyId: string, modelKey?: string): Promise<FilmStudy>
  extractAudio(
    studyId: string,
    mode: FilmStudyAudioMode
  ): Promise<FilmStudyAutoAsset>
  contactSheet(studyId: string): Promise<GeneratedAsset>
  onProgress(callback: (progress: FilmStudyProgress) => void): () => void
}

export interface AgentApi {
  chat(input: AgentChatRequest): Promise<{ turnId: string }>
  cancel(turnId: string): Promise<void>
  toolResult(input: AgentToolResultInput): Promise<void>
  confirm(input: AgentConfirmInput): Promise<void>
  sessionLoad(sessionId: string): Promise<AgentSessionSnapshot>
  sessionList(): Promise<AgentSessionInfo[]>
  sessionCreate(title?: string): Promise<AgentSessionInfo>
  sessionRename(sessionId: string, title: string): Promise<AgentSessionInfo>
  sessionDelete(sessionId: string): Promise<void>
  sessionCompact(
    sessionId: string,
    modelKey?: string
  ): Promise<AgentSessionSnapshot>
  modelInfo(modelKey?: string): Promise<AgentModelInfo | null>
  textModels(): Promise<AgentModelInfo[]>
  models(): Promise<AgentModelInfo[]>
  proposalCreate(input: AgentProposalDraft): Promise<AgentProposal>
  proposalActive(sessionId?: string): Promise<AgentProposal | null>
  proposalSubmit(
    proposalId: string,
    targetNodeId?: string
  ): Promise<AgentProposal>
  proposalCancel(proposalId: string): Promise<AgentProposal>
  onEvent(callback: (event: AgentEvent) => void): () => void
  onToolCall(callback: (call: AgentToolCallRequest) => void): () => void
}

export type StageExportScope = 'shot' | 'program'

export interface StageExportItems {
  previs: boolean
  clips: boolean
  frames: boolean
  overview: boolean
  shotList: boolean
  script: boolean
}

export type StageFrameDensity = 'three' | 'first-only'

export interface StageExportInput {
  stageId: string
  /** 缺省按 'shot' 解释，兼容旧调用 */
  scope?: StageExportScope
  /** scope='shot' 必填；scope='program' 忽略 */
  shotId?: string
  resolution: '720p' | '1080p'
  fps: 24 | 30
  /** 可选时间区间；scope=shot 时相对镜头起点，scope=program 时相对成片时间线 */
  startMs?: number
  endMs?: number
  items?: Partial<StageExportItems>
  /** 分镜图密度：每镜三张（首/中/尾）或仅首帧 */
  frameDensity?: StageFrameDensity
}

export interface StageExportClip {
  shotId: string
  /** 第几镜，从 1 开始 */
  index: number
  asset: GeneratedAsset
  path: string
}

export interface StageExportProgress {
  stageId: string
  shotId?: string
  frame: number
  total: number
  stage: 'rendering' | 'encoding' | 'clips' | 'frames' | 'shot-list' | 'done'
  clipIndex?: number
  clipTotal?: number
}

export interface StageExportFrame {
  shotId: string
  label: string
  asset: GeneratedAsset
  path: string
}

export interface StageExportDocument {
  label: string
  text: string
  path?: string
}

export interface StageExportResult {
  asset: GeneratedAsset
  path: string
  /** 整片导出时的每镜片段 */
  clips?: StageExportClip[]
  /** 每镜分镜图（首/中/尾） */
  frames?: StageExportFrame[]
  /** 场景鸟瞰 */
  overview?: { asset: GeneratedAsset; path: string }
  /** 镜头表、分镜脚本等文本产物 */
  documents?: StageExportDocument[]
  /** 导出被取消，只保留已完成产物 */
  partial?: boolean
}

export interface SkillsApi {
  list(): Promise<SkillAdminEntry[]>
  files(scope: SkillScope, name: string): Promise<SkillFileEntry[]>
  readFile(
    scope: SkillScope,
    name: string,
    path?: string
  ): Promise<SkillFileContent>
  create(input: SkillWriteInput): Promise<SkillAdminEntry>
  save(input: SkillWriteInput): Promise<SkillAdminEntry>
  remove(scope: SkillScope, name: string): Promise<void>
  uploadFiles(
    scope: SkillScope,
    name: string,
    folder: SkillUploadFolder
  ): Promise<SkillUploadResult | null>
  removeFile(
    scope: SkillScope,
    name: string,
    path: string
  ): Promise<SkillFileEntry[]>
  clone(input: SkillCloneInput): Promise<SkillAdminEntry>
  setOverride(input: SkillOverrideInput): Promise<SkillAdminEntry>
  pickImport(kind: SkillImportKind): Promise<SkillImportPreview | null>
  installImport(input: SkillImportInstallInput): Promise<SkillAdminEntry>
  discardImport(token: string): Promise<void>
  openDirectory(scope: SkillScope, name?: string): Promise<void>
  openFile(scope: SkillScope, name: string, path: string): Promise<void>
}

export interface StageApi {
  create(name?: string): Promise<DirectorStageDoc>
  load(stageId: string): Promise<DirectorStageDoc | null>
  save(doc: DirectorStageDoc): Promise<void>
  delete(stageId: string): Promise<void>
  duplicate(stageId: string): Promise<DirectorStageDoc>
  capture(input: { stageId: string; dataUrl: string }): Promise<GeneratedAsset>
  exportPreview(input: StageExportInput): Promise<StageExportResult>
  cancelExport(stageId: string): Promise<void>
  onExportProgress(
    callback: (progress: StageExportProgress) => void
  ): () => void
}

export interface SceneApi {
  analyze(
    input: import('./scene-analyze').SceneAnalyzeInput
  ): Promise<import('./scene-analyze').SceneAnalyzeResult>
  uploadImage(input: {
    name: string
    mime: string
    data: ArrayBuffer
  }): Promise<import('./generation').GeneratedAsset>
  uploadAsset(input: {
    kind: 'image' | 'video' | 'audio' | 'model'
    mime: string
    data: ArrayBuffer
  }): Promise<import('./generation').GeneratedAsset>
  pickImage(): Promise<import('./generation').GeneratedAsset | null>
  pickModel(): Promise<import('./generation').GeneratedAsset | null>
}

export interface LocalAdapterApi {
  list(): Promise<LocalAdapterStatus[]>
  reload(id: string): Promise<void>
  repairPrompt(id: string): Promise<LocalAdapterRepairPrompt>
  openDir(): Promise<void>
  onChanged(callback: (statuses: LocalAdapterStatus[]) => void): () => void
}

export interface McpConfigInfo {
  version: number
  url: string
  token: string
  serverVersion: string
  stdio: {
    command: string
    args: string[]
    env?: Record<string, string>
  }
  pid: number
  startedAt: string
}

export interface McpToolInfo {
  name: string
  title: string
  category: string
  readOnly: boolean
  destructive?: boolean
  confirm: boolean
}

export interface McpServerStatus {
  running: boolean
  url?: string
  configPath: string
  serverVersion: string
  enabled: boolean
  readOnly: boolean
  tools: McpToolInfo[]
}

export interface McpConfigInfo {
  version: number
  url: string
  token: string
  serverVersion: string
  stdio: {
    command: string
    args: string[]
    env?: Record<string, string>
  }
  pid: number
  startedAt: string
}

export interface McpToolInfo {
  name: string
  title: string
  category: string
  readOnly: boolean
  destructive?: boolean
  confirm: boolean
}

export interface McpServerStatus {
  running: boolean
  url?: string
  configPath: string
  serverVersion: string
  enabled: boolean
  readOnly: boolean
  tools: McpToolInfo[]
}

export interface McpApi {
  onCommand(callback: (command: McpWriteCommand) => void): () => void
  sendResult(result: McpWriteResult): void
  status(): Promise<McpServerStatus>
  config(): Promise<McpConfigInfo | null>
  resetToken(): Promise<McpConfigInfo | null>
  revealConfig(): Promise<void>
  copy(text: string): Promise<void>
}

interface PipelineApi {
  savePlan(plan: PipelinePlan): Promise<void>
  loadPlan(planId: string): Promise<PipelinePlan | null>
}

interface PaletteApi {
  saveSwatch(input: {
    paletteId: string
    orientation: 'h' | 'v'
    png: ArrayBuffer
  }): Promise<{
    path: string
    scope: 'project'
    orientation: 'h' | 'v'
    colorsHash: string
  }>
}

export interface CineApi {
  app: {
    getInfo(): Promise<AppInfo>
    setTheme(theme: ThemeMode): Promise<void>
    setZoom(factor: number): Promise<void>
    onCloseRequested(callback: () => void): () => void
    confirmClose(): void
    openLogs(): Promise<void>
    openExternal(url: string): Promise<boolean>
    log(level: 'info' | 'warn' | 'error', message: string): Promise<void>
    notify(title: string, body: string): void
    minimize(): void
    maximize(): void
    close(): void
    hideToTray(): void
    restoreWindow(): void
    restoreMainWindow(): void
    quit(): void
    quitFromTray(): void
    requestQuit(): void
    onQuitRequested(callback: () => void): () => void
  }
  project: ProjectApi
  workflow: WorkflowApi
  settings: SettingsApi
  storage: StorageApi
  localAdapters: LocalAdapterApi
  mcp: McpApi
  generate: GenerateApi
  library: LibraryApi
  palette: PaletteApi
  clipboard: ClipboardApi
  media: MediaApi
  timeline: TimelineApi
  filmStudy: FilmStudyApi
  components: ComponentsApi
  export: ExportApi
  update: UpdateApi
  agent: AgentApi
  stage: StageApi
  scene: SceneApi
  skills: SkillsApi
  pipeline: PipelineApi
}
