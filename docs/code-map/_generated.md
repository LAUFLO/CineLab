# 代码地图附录（自动生成）

> 由 `scripts/gen-code-map.mjs` 生成，不要手工修改。
> 更新：`corepack pnpm map:code`；校验：`corepack pnpm check:code-map`。

## 模块规模

| 编号 | 模块 | 文件 | 行数 |
|---|---|---|---|
| 01 | [画布](./01-canvas.md) | 172 | 53458 |
| 02 | [生成与模型](./02-generation.md) | 146 | 48447 |
| 03 | [剪辑室](./03-clip-studio.md) | 65 | 16971 |
| 04 | [导演台与白模预演](./04-director-stage.md) | 78 | 23354 |
| 05 | [逐帧拉片](./05-film-study.md) | 17 | 6242 |
| 06 | [CineBot 与 Agent](./06-agent.md) | 78 | 26592 |
| 07 | [存储、IPC 与安全](./07-storage-ipc.md) | 182 | 46695 |
| 10 | [UI 组件与面板](./10-ui.md) | 101 | 24756 |
| 12 | [i18n](./12-i18n.md) | 7 | 535 |

> 只统计互斥归属的目录/文件；renderer 的节点组件统一归 01，其他模块在正文中引用。

## IPC 接口

| 接口 | 方法 |
|---|---|
| `ProjectApi` | `bootstrap`、`create`、`open`、`saveCanvas`、`readCanvas`、`saveCanvasCopy`、`importAssets`、`recent`、`onCanvasChanged`、`readCover`、`coverCandidates`、`setCoverFromLocal`、`setCoverFromAsset`、`removeCover`、`pickCreate`、`pickOpen`、`reveal`、`rename`、`createCanvas`、`switchCanvas`、`renameCanvas`、`deleteCanvas`、`readAnnotations`、`writeAnnotations`、`onAnnotationsChanged`、`delete`、`close` |
| `TeamApi` | `listServers`、`addServer`、`removeServer`、`testConnection`、`login`、`register`、`logout`、`session`、`listProjects`、`listUsers`、`listLibrary`、`uploadLibrary`、`listFolders`、`createFolder`、`renameFolder`、`deleteFolder`、`shareLibraryConfig`、`importLibraryConfig`、`shareProjectTemplate`、`createProjectFromTemplate`、`deleteLibrary`、`restoreLibrary`、`updateLibraryAsset`、`libraryFileUrl`、`listTeamPoses`、`saveTeamPose`、`deleteTeamPose`、`listTeamPoseCategories`、`saveTeamPoseCategory`、`renameTeamPoseCategory`、`deleteTeamPoseCategory`、`listTeamStyles`、`saveTeamStyle`、`deleteTeamStyle`、`listTeamTemplates`、`saveTeamTemplate`、`deleteTeamTemplate`、`listTeamPalettes`、`saveTeamPalette`、`deleteTeamPalette`、`listTeamWorkflows`、`createTeamWorkflow`、`updateTeamWorkflow`、`deleteTeamWorkflow`、`downloadTeamWorkflowPackage`、`saveTeamWorkflow`、`instantiateTeamWorkflow`、`shareTeamWorkflow`、`shareTeamPose`、`downloadLibraryAsset`、`exportLibraryAsset`、`getLease`、`acquireLease`、`renewLease`、`releaseLease`、`acquireGenerationLock`、`releaseGenerationLock`、`getTeam`、`setTeam`、`transferProject`、`saveCanvas`、`createProject`、`readProjectCover`、`coverCandidates`、`setProjectCoverFromLocal`、`setProjectCoverFromAsset`、`removeProjectCover`、`importProject`、`renameProject`、`deleteProject`、`exportProject`、`extractRemoteFrame`、`transcodeRemoteVideo`、`createMediaTask`、`getMediaTask`、`cancelMediaTask`、`downloadMediaTask`、`openProject`、`fetchSnapshot`、`createCanvas`、`renameCanvas`、`deleteCanvas`、`downloadDeploymentSop`、`revealDeploymentSop`、`listComments`、`addComment`、`resolveComment`、`deleteComment`、`updateComment`、`listNotifications`、`markNotificationsRead`、`listAudit`、`requestProjectAccess`、`listAccessRequests`、`resolveAccessRequest`、`sendPresence`、`sendOp`、`disconnectRealtime`、`onRealtime`、`retryAssetUploads`、`onAssetSyncState` |
| `WorkflowApi` | `list`、`read`、`save`、`rename`、`delete`、`export`、`import`、`apply` |
| `CatalogApi` | `get`、`onChanged` |
| `SettingsApi` | `listProviders`、`saveProvider`、`deleteProvider`、`testConnection`、`fetchModels`、`modelsConfig`、`pendingModels`、`applyPendingModels`、`discardPendingModels`、`onModelsPending`、`openModelsFile`、`downloadModelSkill`、`copyText`、`getOperationBindings`、`saveOperationBindings`、`getPreferences`、`resolvedLanguage`、`savePreferences`、`resetPreferences`、`exportPreferences`、`importPreferences`、`chooseProjectDir`、`openDataDir`、`onModelsChanged`、`onLanguageChanged` |
| `StorageApi` | `getCloud`、`saveCloud`、`clearCloud`、`testCloud`、`upload`、`getUploads`、`clearUploads` |
| `GenerateApi` | `run`、`testModel`、`cancel`、`cancelAll`、`onEvent` |
| `LibraryApi` | `root`、`chooseRoot`、`pickRoot`、`setRoot`、`migrateRoot`、`migrateDefault`、`cancelMigrate`、`onMigrateProgress`、`resetRoot`、`revealRoot`、`tree`、`listAssets`、`listAllAssets`、`createFolder`、`renameFolder`、`deleteFolder`、`importAssets`、`addAsset`、`renameAsset`、`moveAsset`、`deleteAsset`、`setAssetTags`、`reveal`、`listCharacters`、`listStyles`、`saveStyle`、`deleteStyle`、`pickStyleCover`、`listPalettes`、`savePalette`、`deletePalette`、`pickPaletteSource`、`listPoses`、`savePose`、`deletePose`、`checkPoseRefs`、`listPoseCategories`、`savePoseCategory`、`renamePoseCategory`、`deletePoseCategory`、`pickPoseImage`、`pickImageDataUrl`、`saveAssets`、`listTemplates`、`saveTemplate`、`deleteTemplate`、`thumbCacheInfo`、`clearThumbCache` |
| `ClipboardApi` | `read`、`write` |
| `ExportApi` | `project`、`canvasPng`、`asset`、`saveText`、`deleteFile`、`assets`、`concatVideos`、`pickFile` |
| `MediaApi` | `splitGrid`、`stitch`、`extractFrame`、`splitAv`、`startStemTask`、`cancelStemTask`、`onStemTaskEvent`、`cropVideo`、`probe`、`exists`、`existsMany`、`thumbnail`、`readImageDataUrl`、`proxy`、`audioPeaks`、`listSounds`、`importSound`、`cropImage`、`cropImageRect`、`trimVideo`、`trimAudio`、`audioSpeed`、`removeSubtitles`、`detectSubtitleRect`、`captureDepth`、`startDepthCapture`、`cancelDepthCapture`、`onDepthCaptureEvent`、`subjectCandidates`、`subjectCrop`、`startVisionTask`、`cancelVisionTask`、`onVisionTaskEvent`、`saveComposite` |
| `ComponentsApi` | `status`、`checkUpdates`、`install`、`pause`、`remove`、`onEvent` |
| `TimelineApi` | `load`、`save`、`duplicate`、`delete`、`exportVtt`、`export`、`cancelExport`、`onExportProgress`、`onTimelineChanged`、`transcribe`、`cancelTranscribe`、`onTranscribeProgress`、`analyze`、`importSubtitles` |
| `FilmStudyApi` | `extract`、`auto`、`cancel`、`load`、`save`、`exportBundle`、`extractSubtitles`、`importSubtitles`、`analyze`、`rerunShot`、`splitScenes`、`extractAudio`、`contactSheet`、`onProgress` |
| `AgentApi` | `chat`、`cancel`、`toolResult`、`confirm`、`sessionLoad`、`sessionList`、`sessionCreate`、`sessionRename`、`sessionDelete`、`sessionCompact`、`modelInfo`、`textModels`、`models`、`proposalCreate`、`proposalActive`、`proposalSubmit`、`proposalCancel`、`onEvent`、`onToolCall` |
| `SkillsApi` | `list`、`files`、`readFile`、`create`、`save`、`remove`、`uploadFiles`、`removeFile`、`clone`、`setOverride`、`pickImport`、`installImport`、`discardImport`、`openDirectory`、`openFile` |
| `StageApi` | `create`、`load`、`save`、`delete`、`duplicate`、`capture`、`exportPreview`、`cancelExport`、`onExportProgress` |
| `SceneApi` | `analyze`、`uploadImage`、`uploadAsset`、`pickImage`、`pickModel`、`saveModelThumb` |
| `LocalAdapterApi` | `list`、`reload`、`repairPrompt`、`openDir`、`onChanged` |
| `McpApi` | `onCommand`、`sendResult`、`status`、`config`、`resetToken`、`revealConfig`、`copy` |
| `MobileApi` | `getStatus`、`createPairingCode`、`listDevices`、`revokeDevice`、`setDeviceSessionTtl`、`setEnabled`、`setKeepAwake`、`setSessionTtl`、`checkConnectionUrl`、`agreeWarning`、`changePassword`、`resetRemote`、`onStatusChanged`、`onPaired` |

## Agent 工具

| 工具 | id | 需确认 | 只读 |
|---|---|---|---|
| `canvas_get` | `canvas.get` |  | 是 |
| `canvas_remove_edge` | `canvas.removeEdge` | 是 |  |
| `canvas_update_text` | `canvas.updateText` | 是 |  |
| `canvas_update_title` | `canvas.updateTitle` |  |  |
| `canvas_move_node` | `canvas.moveNode` |  |  |
| `canvas_add_node` | `canvas.addNode` |  |  |
| `canvas_connect` | `canvas.connect` |  |  |
| `canvas_delete_node` | `canvas.deleteNode` | 是 |  |
| `canvas_group` | `canvas.group` |  |  |
| `canvas_ungroup` | `canvas.ungroup` |  |  |
| `canvas_node_operations` | `canvas.nodeOperations` |  | 是 |
| `canvas_node_operation` | `canvas.nodeOperation` |  |  |
| `layer_merge` | `canvas.layerMerge` |  |  |
| `layer_detach` | `canvas.layerDetach` | 是 |  |
| `layer_attach` | `canvas.layerAttach` | 是 |  |
| `capability_catalog` | `capability.catalog` |  | 是 |
| `capability_search` | `capability.search` |  | 是 |
| `film_study_get` | `film.studyGet` |  | 是 |
| `film_study_get_shot` | `film.studyGetShot` |  | 是 |
| `film_study_update_shot` | `film.studyUpdateShot` |  |  |
| `film_study_split_scenes` | `film.studySplitScenes` | 是 |  |
| `film_study_auto` | `film.studyAuto` | 是 |  |
| `film_study_export` | `film.studyExport` |  |  |
| `film_study_update_segment` | `film.studyUpdateSegment` |  |  |
| `film_study_extract_subtitles` | `film.studyExtractSubtitles` | 是 |  |
| `film_study_get_insights` | `film.studyGetInsights` |  | 是 |
| `film_study_create_insights` | `film.studyCreateInsights` |  |  |
| `generation_catalog` | `generation.catalog` |  | 是 |
| `library_search` | `library.search` |  | 是 |
| `generation_propose` | `generation.propose` |  |  |
| `preset_list` | `library.presetList` |  | 是 |
| `preset_search` | `library.presetSearch` |  | 是 |
| `preset_read` | `library.presetRead` |  | 是 |
| `style_list` | `library.styleList` |  | 是 |
| `style_search` | `library.styleSearch` |  | 是 |
| `style_read` | `library.styleRead` |  | 是 |
| `preset_create` | `library.presetCreate` | 是 |  |
| `preset_update` | `library.presetUpdate` | 是 |  |
| `preset_delete` | `library.presetDelete` | 是 |  |
| `style_create` | `library.styleCreate` | 是 |  |
| `style_update` | `library.styleUpdate` | 是 |  |
| `style_delete` | `library.styleDelete` | 是 |  |
| `pose_list` | `library.poseList` |  | 是 |
| `pose_search` | `library.poseSearch` |  | 是 |
| `pose_read` | `library.poseRead` |  | 是 |
| `pose_create` | `library.poseCreate` | 是 |  |
| `pose_update` | `library.poseUpdate` | 是 |  |
| `pose_delete` | `library.poseDelete` | 是 |  |
| `pose_apply` | `library.poseApply` | 是 |  |
| `asset_ingest` | `media.assetIngest` | 是 |  |
| `stem_separate` | `media.stemSeparate` | 是 |  |
| `palette_list` | `library.paletteList` |  | 是 |
| `palette_search` | `library.paletteSearch` |  | 是 |
| `palette_read` | `library.paletteRead` |  | 是 |
| `palette_apply` | `library.paletteApply` |  |  |
| `pipeline_get` | `pipeline.get` |  | 是 |
| `pipeline_plan` | `pipeline.plan` |  | 是 |
| `pipeline_run` | `pipeline.run` | 是 |  |
| `shotplan_get` | `shotplan.get` |  | 是 |
| `shotplan_to_stage` | `shotplan.toStage` | 是 |  |
| `story_to_shotplan` | `story.toShotplan` |  | 是 |
| `shotplan_to_prompts` | `shotplan.toPrompts` |  | 是 |
| `timeline_assemble` | `timeline.assemble` | 是 |  |
| `document_set_kind` | `document.setKind` |  |  |
| `story_save` | `story.save` | 是 |  |
| `shotplan_update` | `shotplan.update` | 是 |  |
| `story_get` | `story.get` |  | 是 |
| `asset_get` | `asset.get` |  | 是 |
| `asset_update` | `asset.update` | 是 |  |
| `generation_batch` | `generation.batch` | 是 |  |
| `previs_render` | `previs.render` | 是 |  |
| `pipeline_retry` | `pipeline.retry` | 是 |  |
| `pipeline_focus` | `pipeline.focus` |  | 是 |
| `pipeline_cancel` | `pipeline.cancel` |  | 是 |
| `shotplan_validate` | `shotplan.validate` |  | 是 |
| `shotplan_rebuild_unit` | `shotplan.rebuildUnit` | 是 |  |
| `story_standardize` | `story.standardize` |  |  |
| `project_create` | `project.create` | 是 |  |
| `project_open` | `project.open` | 是 |  |
| `project_export` | `project.export` | 是 |  |
| `provider_inspect` | `provider.inspect` |  | 是 |
| `provider_request_preview` | `provider.requestPreview` |  | 是 |
| `provider_logs` | `provider.logs` |  | 是 |
| `provider_repair_request` | `provider.repairRequest` |  | 是 |
| `provider_plugin_reload` | `provider.pluginReload` | 是 |  |
| `skill_toggle` | `skill.toggle` | 是 |  |
| `skill_create` | `skill.create` | 是 |  |
| `skill_import` | `skill.import` | 是 |  |
| `skill_list` | `skill.list` |  | 是 |
| `skill_read` | `skill.read` |  | 是 |
| `stage_get` | `stage.get` |  | 是 |
| `stage_capabilities` | `stage.capabilities` |  | 是 |
| `stage_add_object` | `stage.addObject` |  |  |
| `stage_transform_object` | `stage.transformObject` |  |  |
| `stage_add_camera` | `stage.addCamera` |  |  |
| `stage_transform_camera` | `stage.transformCamera` |  |  |
| `stage_add_shot` | `stage.addShot` |  |  |
| `stage_update_shot` | `stage.updateShot` |  |  |
| `stage_remove_shot` | `stage.removeShot` | 是 |  |
| `stage_set_camera_track` | `stage.setCameraTrack` | 是 |  |
| `stage_set_background` | `stage.setBackground` |  |  |
| `stage_update_object` | `stage.updateObject` |  |  |
| `stage_export_preview` | `stage.exportPreview` | 是 |  |
| `stage_set_active_camera` | `stage.setActiveCamera` |  |  |
| `stage_remove_object` | `stage.removeObject` | 是 |  |
| `stage_set_shot_intent` | `stage.setShotIntent` |  |  |
| `stage_clear_shot_intent` | `stage.clearShotIntent` |  |  |
| `stage_auto_coverage` | `stage.autoCoverage` |  |  |
| `stage_dialogue_coverage` | `stage.dialogueCoverage` |  |  |
| `stage_add_objects` | `stage.addObjects` |  |  |
| `stage_from_scene_image` | `stage.fromSceneImage` |  |  |
| `stage_set_action_track` | `stage.setActionTrack` |  |  |
| `stage_previs_plan` | `stage.previsPlan` |  |  |
| `stage_capture` | `stage.capture` | 是 |  |
| `stage_set_program` | `stage.setProgram` |  |  |
| `stage_add_path` | `stage.addPath` |  |  |
| `stage_update_path` | `stage.updatePath` |  |  |
| `stage_remove_path` | `stage.removePath` | 是 |  |
| `stage_set_path_visible` | `stage.setPathVisible` |  |  |
| `stage_set_lighting` | `stage.setLighting` |  |  |
| `stage_add_light` | `stage.addLight` |  |  |
| `stage_update_light` | `stage.updateLight` |  |  |
| `stage_remove_light` | `stage.removeLight` | 是 |  |
| `timeline_get` | `timeline.get` |  | 是 |
| `timeline_set_video` | `timeline.setVideo` |  |  |
| `timeline_select_clips` | `timeline.selectClips` |  | 是 |
| `timeline_move_clips` | `timeline.moveClips` |  |  |
| `timeline_trim_clip` | `timeline.trimClip` |  |  |
| `timeline_split_clips` | `timeline.splitClips` |  |  |
| `timeline_split_by_shots` | `timeline.splitByShots` | 是 |  |
| `timeline_beat_markers` | `timeline.beatMarkers` |  |  |
| `timeline_beat_split` | `timeline.beatSplit` | 是 |  |
| `timeline_remove_clips` | `timeline.removeClips` | 是 |  |
| `timeline_update_clip` | `timeline.updateClip` |  |  |
| `timeline_set_track` | `timeline.setTrack` |  |  |
| `timeline_add_marker` | `timeline.addMarker` |  |  |
| `timeline_auto_subtitles` | `timeline.autoSubtitles` |  |  |
| `timeline_remove_silence` | `timeline.removeSilence` | 是 |  |
| `timeline_set_transition` | `timeline.setTransition` |  |  |
| `timeline_export` | `timeline.export` | 是 |  |
| `timeline_export_subtitles` | `timeline.exportSubtitles` | 是 |  |
| `timeline_add_track` | `timeline.addTrack` |  |  |
| `timeline_update_track` | `timeline.updateTrack` |  |  |
| `timeline_remove_track` | `timeline.removeTrack` | 是 |  |
| `timeline_music_sync` | `timeline.musicSync` | 是 |  |
| `timeline_script_film` | `timeline.scriptFilm` | 是 |  |
| `workflow_list` | `workflow.list` |  | 是 |
| `workflow_save` | `workflow.save` | 是 |  |
| `workflow_apply` | `workflow.apply` | 是 |  |

## 节点组件

| 文件 |
|---|
| `AiOperationDialog.tsx` |
| `AudioActionBar.tsx` |
| `AudioPlayer.tsx` |
| `BoxHandles.tsx` |
| `CineNodeView.tsx` |
| `CropDialog.tsx` |
| `DepthCaptureDialog.tsx` |
| `FilmNodeView.tsx` |
| `GroupNodeView.tsx` |
| `ImageSubjectEditor.tsx` |
| `InlineGridEditor.tsx` |
| `InlineMaskEditor.tsx` |
| `InlineMattingEditor.tsx` |
| `InlineModel3dRetextureEditor.tsx` |
| `InlineModelField.tsx` |
| `InlineMotionEditor.tsx` |
| `InlineOutpaintEditor.tsx` |
| `InlinePanelEditor.tsx` |
| `InlinePromptEditor.tsx` |
| `InlineSphereEditor.tsx` |
| `InlineTimelineEditor.tsx` |
| `LayerEditorOverlay.tsx` |
| `LayerEditorPanel.tsx` |
| `LayerSplitOverlay.tsx` |
| `LayerStackPreview.tsx` |
| `MaskEditorDialog.tsx` |
| `Model3dNodeBody.tsx` |
| `Model3dViewer.tsx` |
| `ModelConfigDialog.tsx` |
| `NodeEditOverlayShell.tsx` |
| `NodeErrorPanel.tsx` |
| `NodeInlineEditorHost.tsx` |
| `NodeToolbar.tsx` |
| `PanoramaViewer.tsx` |
| `ShotplanLocatorDialog.tsx` |
| `SphereDialog.tsx` |
| `StageNodeView.tsx` |
| `StudioNodeView.tsx` |
| `StudyNodeCard.tsx` |
| `SubjectEditOverlay.tsx` |
| `SubtitleDialog.tsx` |
| `TextEditorDialog.tsx` |
| `ToolbarSettings.tsx` |
| `TrimDialog.tsx` |
| `VideoCropDialog.tsx` |
| `VideoOpNodeView.tsx` |
| `VideoPlayer.tsx` |
| `VideoPreview.tsx` |
| `WysiwygMarkdownEditor.tsx` |

## 测试清单

- `src/admin/__tests__/admin-model.test.ts`
- `src/main/__tests__/capability-audit.test.ts`
- `src/main/__tests__/deployment-sop-path.test.ts`
- `src/main/__tests__/official-poses.test.ts`
- `src/main/__tests__/official-styles.test.ts`
- `src/main/__tests__/protocol.test.ts`
- `src/main/__tests__/second-instance-action.test.ts`
- `src/main/__tests__/server-deployment-sop.test.ts`
- `src/main/agent/__tests__/capabilities.test.ts`
- `src/main/agent/__tests__/model.test.ts`
- `src/main/agent/__tests__/pipeline-roles.test.ts`
- `src/main/agent/__tests__/proposals.test.ts`
- `src/main/agent/__tests__/provider-tools.test.ts`
- `src/main/agent/__tests__/skills-admin.test.ts`
- `src/main/agent/__tests__/skills-import.test.ts`
- `src/main/agent/__tests__/stage-previs-tools.test.ts`
- `src/main/agent/__tests__/tools.test.ts`
- `src/main/agent/pi/__tests__/events.test.ts`
- `src/main/agent/pi/__tests__/model-runtime.test.ts`
- `src/main/agent/pi/__tests__/session-lock.test.ts`
- `src/main/agent/pi/__tests__/session.test.ts`
- `src/main/agent/pi/__tests__/tools.test.ts`
- `src/main/assets/__tests__/gltf-package.test.ts`
- `src/main/assets/__tests__/ingest.test.ts`
- `src/main/components/__tests__/downloader.test.ts`
- `src/main/components/__tests__/manifest.test.ts`
- `src/main/components/__tests__/service.test.ts`
- `src/main/components/__tests__/zip-extract.test.ts`
- `src/main/engine/__tests__/generation-error.test.ts`
- `src/main/engine/__tests__/http-template-dispatch.test.ts`
- `src/main/engine/__tests__/queue.test.ts`
- `src/main/engine/__tests__/start-generation.test.ts`
- `src/main/engine/__tests__/subject-edit.test.ts`
- `src/main/engine/__tests__/team-pose-refs.test.ts`
- `src/main/export/__tests__/project-export.test.ts`
- `src/main/film-study/__tests__/analysis.test.ts`
- `src/main/film-study/__tests__/auto.test.ts`
- `src/main/film-study/__tests__/model.test.ts`
- `src/main/film-study/__tests__/package.test.ts`
- `src/main/film-study/__tests__/production-review.test.ts`
- `src/main/film-study/__tests__/production.test.ts`
- `src/main/film-study/__tests__/scenes.test.ts`
- `src/main/film-study/__tests__/sfx.test.ts`
- `src/main/film-study/__tests__/shot-detect.test.ts`
- `src/main/film-study/__tests__/shots.test.ts`
- `src/main/film-study/__tests__/style.test.ts`
- `src/main/generation/__tests__/plan.test.ts`
- `src/main/ipc/__tests__/components.test.ts`
- `src/main/ipc/__tests__/index.test.ts`
- `src/main/library/__tests__/migrate-root.test.ts`
- `src/main/library/__tests__/poses.test.ts`
- `src/main/library/__tests__/store.test.ts`
- `src/main/library/__tests__/tag-utils.test.ts`
- `src/main/library/__tests__/workflows.test.ts`
- `src/main/local-adapters/__tests__/build.test.ts`
- `src/main/local-adapters/__tests__/declarative.test.ts`
- `src/main/local-adapters/__tests__/manifest.test.ts`
- `src/main/local-adapters/__tests__/node-http-capture.test.ts`
- `src/main/local-adapters/__tests__/proxy-fetch.test.ts`
- `src/main/local-adapters/__tests__/repair-request.test.ts`
- `src/main/local-adapters/__tests__/socket-capture.test.ts`
- `src/main/local-adapters/__tests__/source-audit.test.ts`
- `src/main/local-adapters/__tests__/watchdog.test.ts`
- `src/main/mcp/__tests__/catalog.test.ts`
- `src/main/media/__tests__/concat.test.ts`
- `src/main/media/__tests__/paths.test.ts`
- `src/main/media/__tests__/range.test.ts`
- `src/main/migrations/__tests__/model-params.test.ts`
- `src/main/mobile/__tests__/mobile-smoke.test.ts`
- `src/main/mobile/__tests__/pairing.test.ts`
- `src/main/mobile/__tests__/rpc-policy.test.ts`
- `src/main/mobile/__tests__/rpc.test.ts`
- `src/main/pipeline/__tests__/storage.test.ts`
- `src/main/project/__tests__/manager.test.ts`
- `src/main/project/__tests__/rename-project.test.ts`
- `src/main/project/__tests__/save-canvas.test.ts`
- `src/main/providers/__tests__/adapter-coverage.test.ts`
- `src/main/providers/__tests__/adapter-handlers.test.ts`
- `src/main/providers/__tests__/agnes.test.ts`
- `src/main/providers/__tests__/audio-voice-ui.test.ts`
- `src/main/providers/__tests__/auth.test.ts`
- `src/main/providers/__tests__/cartesia-fish-stability.test.ts`
- `src/main/providers/__tests__/discovery.test.ts`
- `src/main/providers/__tests__/elevenlabs.test.ts`
- `src/main/providers/__tests__/firefly.test.ts`
- `src/main/providers/__tests__/golden-bodies.test.ts`
- `src/main/providers/__tests__/google.test.ts`
- `src/main/providers/__tests__/headers.test.ts`
- `src/main/providers/__tests__/http-template-dsl.test.ts`
- `src/main/providers/__tests__/http-template.test.ts`
- `src/main/providers/__tests__/kling.test.ts`
- `src/main/providers/__tests__/media.test.ts`
- `src/main/providers/__tests__/meshy.test.ts`
- `src/main/providers/__tests__/minimax.test.ts`
- `src/main/providers/__tests__/model-body.test.ts`
- `src/main/providers/__tests__/pixverse.test.ts`
- `src/main/providers/__tests__/recraft-flux.test.ts`
- `src/main/providers/__tests__/replay.test.ts`
- `src/main/providers/__tests__/request-capture.test.ts`
- `src/main/providers/__tests__/request-policy.test.ts`
- `src/main/providers/__tests__/sora.test.ts`
- `src/main/providers/__tests__/suno.test.ts`
- `src/main/providers/__tests__/tripo.test.ts`
- `src/main/providers/__tests__/volcengine-3d.test.ts`
- `src/main/providers/__tests__/volcengine-audio.test.ts`
- `src/main/providers/__tests__/volcengine.test.ts`
- `src/main/providers/__tests__/xai.test.ts`
- `src/main/security/__tests__/external-url.test.ts`
- `src/main/security/__tests__/navigation.test.ts`
- `src/main/settings/__tests__/model-migration.test.ts`
- `src/main/settings/__tests__/models-config.test.ts`
- `src/main/stage/__tests__/storage.test.ts`
- `src/main/storage/__tests__/s3.test.ts`
- `src/main/team/__tests__/asset-sync.test.ts`
- `src/main/timeline/__tests__/optimization.test.ts`
- `src/main/timeline/__tests__/transcribe.test.ts`
- `src/main/update/__tests__/sources.test.ts`
- `src/main/workflows/__tests__/build.test.ts`
- `src/main/workflows/__tests__/instantiate.test.ts`
- `src/renderer/src/agent/__tests__/canvas-delete.test.ts`
- `src/renderer/src/agent/__tests__/filmBridge.test.ts`
- `src/renderer/src/agent/__tests__/thought-group.test.ts`
- `src/renderer/src/agent/__tests__/timelineBridge.test.ts`
- `src/renderer/src/canvas/__tests__/annotation-model.test.ts`
- `src/renderer/src/canvas/__tests__/delete-actions.test.ts`
- `src/renderer/src/canvas/__tests__/media-size.test.ts`
- `src/renderer/src/canvas/__tests__/promptbar-mention.test.ts`
- `src/renderer/src/canvas/__tests__/promptbar-model.test.ts`
- `src/renderer/src/canvas/emotion/emotion-presets.test.ts`
- `src/renderer/src/canvas/node-motion.test.ts`
- `src/renderer/src/canvas/node-search-history.test.ts`
- `src/renderer/src/canvas/node-search.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/layer-compose.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/layer-split-prompt.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/model3d-roles.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/node-operation-labels.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/node-operations.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/reference-params.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/study-sheet.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/text-markdown.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/wysiwyg-input-rules.test.ts`
- `src/renderer/src/canvas/nodes/__tests__/wysiwyg-markdown-editor.test.ts`
- `src/renderer/src/canvas/nodes/model-config-save.test.ts`
- `src/renderer/src/canvas/nodes/model-profile-form.test.ts`
- `src/renderer/src/canvas/portrait/portrait-texture.test.ts`
- `src/renderer/src/canvas/promptbar/__tests__/asset-name.test.ts`
- `src/renderer/src/components/ui/__tests__/layer-stack-hook.test.ts`
- `src/renderer/src/components/ui/__tests__/layer-stack.test.ts`
- `src/renderer/src/components/ui/native-controls.test.ts`
- `src/renderer/src/lib/__tests__/mentions.test.ts`
- `src/renderer/src/panels/__tests__/collab-locate.test.ts`
- `src/renderer/src/panels/__tests__/project-center-model.test.ts`
- `src/renderer/src/panels/model-draft.test.ts`
- `src/renderer/src/stage/__tests__/optimization.test.ts`
- `src/renderer/src/stage/__tests__/stage-list-actions.test.ts`
- `src/renderer/src/stage/__tests__/stage-model-objects.test.ts`
- `src/renderer/src/stage/mobile/__tests__/mobile-stage-utils.test.ts`
- `src/renderer/src/stores/__tests__/arrange-error.test.ts`
- `src/renderer/src/stores/__tests__/canvas-apply-latency.test.ts`
- `src/renderer/src/stores/__tests__/canvas-ops.test.ts`
- `src/renderer/src/stores/__tests__/canvas.test.ts`
- `src/renderer/src/stores/__tests__/edge-references.test.ts`
- `src/renderer/src/stores/__tests__/film-study-layout.test.ts`
- `src/renderer/src/stores/__tests__/offline-queue-storage.test.ts`
- `src/renderer/src/stores/__tests__/offline-queue.test.ts`
- `src/renderer/src/stores/__tests__/presence-dedupe.test.ts`
- `src/renderer/src/stores/__tests__/studio-film.test.ts`
- `src/renderer/src/stores/__tests__/text-defer.test.ts`
- `src/renderer/src/stores/team/__tests__/access.test.ts`
- `src/renderer/src/studio/__tests__/optimization.test.ts`
- `src/renderer/src/studio/mobile/__tests__/mobile-studio-utils.test.ts`
- `src/server/__tests__/admin.test.ts`
- `src/server/__tests__/alerts.test.ts`
- `src/server/__tests__/audit.test.ts`
- `src/server/__tests__/auth.test.ts`
- `src/server/__tests__/backup.test.ts`
- `src/server/__tests__/broadcast.test.ts`
- `src/server/__tests__/collab.test.ts`
- `src/server/__tests__/features.test.ts`
- `src/server/__tests__/http.test.ts`
- `src/server/__tests__/lease.test.ts`
- `src/server/__tests__/library.test.ts`
- `src/server/__tests__/matting.test.ts`
- `src/server/__tests__/media.test.ts`
- `src/server/__tests__/notification-hub.test.ts`
- `src/server/__tests__/offsite.test.ts`
- `src/server/__tests__/projects.test.ts`
- `src/server/__tests__/transcribe.test.ts`
- `src/server/__tests__/version.test.ts`
- `src/server/__tests__/ws.test.ts`
- `src/shared/__tests__/adapter-registry.test.ts`
- `src/shared/__tests__/agent-proposal.test.ts`
- `src/shared/__tests__/agent-tools.test.ts`
- `src/shared/__tests__/audio-fx.test.ts`
- `src/shared/__tests__/canvas-commands.test.ts`
- `src/shared/__tests__/canvas-layout.test.ts`
- `src/shared/__tests__/canvas-merge.test.ts`
- `src/shared/__tests__/canvas-schema.test.ts`
- `src/shared/__tests__/capabilities.test.ts`
- `src/shared/__tests__/film-study-v2.test.ts`
- `src/shared/__tests__/filters.test.ts`
- `src/shared/__tests__/media.test.ts`
- `src/shared/__tests__/model-3d.test.ts`
- `src/shared/__tests__/model-catalog.test.ts`
- `src/shared/__tests__/model-contracts.test.ts`
- `src/shared/__tests__/model-inputs.test.ts`
- `src/shared/__tests__/model-modes.test.ts`
- `src/shared/__tests__/model-presets.test.ts`
- `src/shared/__tests__/model3d-capture.test.ts`
- `src/shared/__tests__/model3d-persistence.test.ts`
- `src/shared/__tests__/node-operation-specs.test.ts`
- `src/shared/__tests__/outpaint.test.ts`
- `src/shared/__tests__/output-profile-error.test.ts`
- `src/shared/__tests__/output-resolver.test.ts`
- `src/shared/__tests__/output-validation.test.ts`
- `src/shared/__tests__/palette.test.ts`
- `src/shared/__tests__/param-path.test.ts`
- `src/shared/__tests__/param-wire-paths.test.ts`
- `src/shared/__tests__/pose-mention.test.ts`
- `src/shared/__tests__/pose-schema.test.ts`
- `src/shared/__tests__/preferences.test.ts`
- `src/shared/__tests__/preset-variants.test.ts`
- `src/shared/__tests__/profile-overrides.test.ts`
- `src/shared/__tests__/project-schema.test.ts`
- `src/shared/__tests__/prompt-preset.test.ts`
- `src/shared/__tests__/protocol-templates.test.ts`
- `src/shared/__tests__/provider-config-fields.test.ts`
- `src/shared/__tests__/provider-schema.test.ts`
- `src/shared/__tests__/reference-inputs.test.ts`
- `src/shared/__tests__/request-preview.test.ts`
- `src/shared/__tests__/scene-depth.test.ts`
- `src/shared/__tests__/scene-draft.test.ts`
- `src/shared/__tests__/shortcuts.test.ts`
- `src/shared/__tests__/skills.test.ts`
- `src/shared/__tests__/stage-commands.test.ts`
- `src/shared/__tests__/stage-from-scene-build.test.ts`
- `src/shared/__tests__/stage-history.test.ts`
- `src/shared/__tests__/stage-lighting.test.ts`
- `src/shared/__tests__/stage-lights.test.ts`
- `src/shared/__tests__/stage-paths.test.ts`
- `src/shared/__tests__/stage-preview.test.ts`
- `src/shared/__tests__/stage-previs-reference.test.ts`
- `src/shared/__tests__/stage-program.test.ts`
- `src/shared/__tests__/stage-shot-intent.test.ts`
- `src/shared/__tests__/stage-snapshot.test.ts`
- `src/shared/__tests__/stage-timeline.test.ts`
- `src/shared/__tests__/style-prompt.test.ts`
- `src/shared/__tests__/style-schema.test.ts`
- `src/shared/__tests__/subtitles.test.ts`
- `src/shared/__tests__/timeline-canvas.test.ts`
- `src/shared/__tests__/timeline-commands.test.ts`
- `src/shared/__tests__/timeline-edit.test.ts`
- `src/shared/__tests__/timeline-history.test.ts`
- `src/shared/__tests__/timeline-keyframes.test.ts`
- `src/shared/__tests__/timeline-layout.test.ts`
- `src/shared/__tests__/timeline-optimization.test.ts`
- `src/shared/__tests__/timeline-schema.test.ts`
- `src/shared/__tests__/timeline-snap.test.ts`
- `src/shared/__tests__/timeline-tools.test.ts`
- `src/shared/__tests__/timeline-track-flags.test.ts`
- `src/shared/__tests__/timeline-transition.test.ts`
- `src/shared/canvas-commands.doc.test.ts`
- `src/shared/film-study-v2.test.ts`
- `src/shared/image-edit-prompt.test.ts`
- `src/shared/pipeline-layout.test.ts`
- `src/shared/pipeline-retry.test.ts`
- `src/shared/pipeline-skills.test.ts`
- `src/shared/shotplan-mode.test.ts`
- `src/shared/shotplan-schema.test.ts`
- `src/shared/shotplan-units.test.ts`
- `src/shared/stage-from-shotplan.test.ts`
- `src/shared/story-schema.test.ts`
- `src/shared/study-model.test.ts`
