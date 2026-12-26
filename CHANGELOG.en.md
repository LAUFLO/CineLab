# Changelog

Version history for CineLab. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow Semantic Versioning.

> English entries are maintained alongside `CHANGELOG.md`. They may be rephrased,
> but none may be omitted. Historical versions before 0.5.8 are kept in the Chinese file only.

## [0.8.5] - 2026-12-26

### Added

- Full mobile Director Stage: after pairing through Mobile Web, the portrait Director Stage reuses the desktop 3D renderer with top-bar menus (import reference images / models / panoramas, draw paths, scene-to-blockout, export, screenshot, undo / redo / save), objects / cameras / shots / properties / tools panels, touch shot track (tap, long-press reorder, handle trim, ruler seek), camera and action keyframe dragging, auto and dialogue coverage, one-click camera move presets, six aspect ratios and CineBot.
- Screenshot-to-canvas now follows the selected aspect ratio: outputs clean PNGs with a 720p short side (16:9 / 9:16 / 4:3 / 3:4 / 21:9 / 1:1) from both director and camera views, and adds the capture directly as an image node.
- Clean previs export for films and shots: exports no longer burn shot numbers, timecode or dialogue captions into the frame; dialogue stays in the shot sheet and shot-plan script.

### Changed

- Mobile Director Stage UI now uses the global glass overlays and grouped cards: top view / lighting / aspect buttons match the top bar; playback and transform controls move below the 3D viewport so the preview stays unobstructed; transform segments and the focus button share a 32px height; camera-move presets merge into one horizontally scrolling 5-item card with the current preset shown, and the shots panel is split into shot selector, camera moves, smart coverage and current-shot cards.
- Reworked mobile Director Stage icons: added line icons for camera, screenshot, wrench, sliders, camera moves, paths, keyframes and save, replacing mismatched icons across the dock, tools panel, camera-move presets, hand-drawn paths, save, export and keyframes.

### Fixed

- Fixed Director Stage screenshots outputting at the viewport container ratio with letterboxing instead of the selected aspect ratio; director-view captures now follow the selected camera's aspect ratio as well.
- Fixed film and per-shot previs exports burning shot numbers, timecode and dialogue captions into the frame.

### Engineering

- Extracted shared mobile Director Stage layout, panels, tools, export, drawing and list-action modules with unit tests (`stage-list-actions`, `mobile-stage-utils`, `stage-preview`, `stage-program`, etc.); removed the `composeOverlay` / `labels` / `formatTimecode` burn-in pipeline from exports; synced code maps and UI specification docs.

## [0.8.4] - 2026-12-24

### Added

- Exported films in Clip Studio are now regular video nodes: exports appear to the right of the Clip Studio with a visible connection; the first export creates the node automatically, later exports append versions while keeping older versions, and the film node supports all standard video-node capabilities (version switching, preview/playback, download, asset library and downstream connections).
- Drag from the Clip Studio right `+` to an existing video node on the canvas to designate it as the studio's film node; connecting to non-video nodes or nodes already owned by another Clip Studio is rejected with a toast.
- Loading older projects automatically migrates existing film data and adds the visible connection between Clip Studio and its film node (compatible with legacy studio-embedded outputs and legacy film nodes); repeated loads do not duplicate nodes or connections.

### Changed

- Clip Studio nodes now keep only live preview and export controls; film preview and version switch/delete UI are removed. Film nodes are regular video nodes again, without custom badges, back-to-studio buttons or delete-version buttons.
- Deleting a Clip Studio keeps its film node and removes the connection; deleting the film node or connection unbinds them and the next export recreates them; copying/duplicating a Clip Studio does not copy the film node or connection.

### Engineering

- Added unit tests for film node migration, relation-edge sync, manual bind/reject, unbind and copy exclusion; Agent timeline export writes back both film node and connection and returns `filmNodeId`; updated docs, code maps and real desktop/mobile Web regressions.

## [0.8.3] - 2026-12-23

### Added

- Mobile Clip Studio subtitle loop: pick local SRT / VTT files directly on the phone to import subtitles, and VTT exports download to the phone; when auto-subtitle components are missing, confirm to start installing them on the desktop, watch progress and continue transcription automatically when ready.
- Mobile Clip Studio touch editing parity: track visibility / mute / lock with locked-track add protection; magnetic ripple trim and ripple delete, freeze frame, trim left / right at the playhead; box select in multi-select mode; add assets at track end or at the playhead.
- Mobile Clip Studio export feedback: while exporting, the button clearly shows "Cancel export" with progress so one tap cancels the running export.

### Changed

- Clip Studio node footer is now a compact single-row layout: export settings use short quality labels (High / Balanced / Compact) with tighter spacing, keeping Studio, VTT, codec, quality, hardware acceleration and Export film on one line without wrapping or overflowing.
- Clip Studio node footer Studio and VTT buttons now use the standard small Button size; footer buttons, selects and the export button share a 32px height on mobile Web (28px on desktop).

### Fixed

- Fixed "channel not found" errors for stem separation, depth capture and vision tasks on mobile Web, and restored generation progress event subscription, cancel export / auto-subtitle transcription, catalog hot updates and team / storage RPC mappings.
- Fixed saving a canvas with multi-version studio references failing validation on mobile Clip Studio (raw `data.references` array error overlay); both legacy string and array reference formats are accepted.
- Fixed the white thumb of switches in the Custom Toolbar dialog not being vertically centered because of button border height.
- Fixed inconsistent Clip Studio node footer button heights on mobile (28px / 32px mix), wrapped Export film text and squeezed hardware acceleration label.

### Engineering

- `check-mobile-rpc` now validates `api-shim` resolution against all 403 preload API methods, fixes the verb-prefix fallback and adds the missing `catalog` namespace.
- Added pure-function unit tests for mobile Clip Studio marquee selection and asset add commands, plus schema tests for studio node references; synced docs and code maps.

## [0.8.2] - 2026-12-22

### Added

- Clip Studio enhancements: multi-select, box select and clipboard, track management, per-clip volume, fades, blend modes, crop and background editing, word-level subtitles with overlap trimming, script-to-film, one-click storyboard film and music sync.
- Director Stage enhancements: hand-drawn camera paths and one-click camera move presets (dolly in / dolly out / orbit / follow / crane), current camera move name display, hand-drawn move protection with a quick "Regenerate track" action, action tracks, independent lights, rain / snow particles, prop presets, depth calibration for scene images and embedded glTF external resources.
- Director Stage framing and UI: six aspect ratios (16:9 / 9:16 / 4:3 / 3:4 / 21:9 / 1:1) linked across preview and export; tabbed left and right panels (Objects / Cameras / Shots and Properties / Shot / Lights), object names and types following the UI language, current lighting preset name display; new previs export settings dialog (resolution, fps, quality, hardware encoding, time range).
- Model configuration: reference image / audio / video limits; more auth and model discovery strategies for custom providers (OAuth2, Google service account, token exchange, JWT / HMAC and more); built-in model presets checked against official docs and corrected (Seedance 2.5 Flash / 2.6, Kling 4.0 / 4.5, MiniMax H3, Vidu, Seedream 5 Lite and more).
- Agent and MCP: 9 new Director Stage tools (program, paths, lighting and independent lights) and 5 new Clip Studio tools (track management, music sync, script-to-film); CineBot now registers 149 tools and the MCP catalog contains 156 tools.

### Changed

- Clip Studio export and preview: parallel segmented rendering, binary frame channel, hardware encoding detection with fallback and quality presets; isolated preview playhead rendered at container resolution, background, crop and word-level subtitle highlighting, WebAudio preview with volume 0–4 and fades.
- Model configuration simplified: removed preset comparison, diff list, reset-to-preset and detach-from-preset controls; edit inputs, parameters and reference limits directly while differences from presets are still recorded automatically on save.
- Director Stage performance and history: on-demand viewport rendering and object reuse, Immer structural sharing with coalesced continuous edits, shared export encoding / render pipeline; camera move presets computed from the camera view direction.
- UI conventions unified: control heights, radii, theme tokens and no horizontal dividers across Clip Studio and Director Stage, tabbed side panels and no label wrapping.

### Fixed

- Fixed Director Stage aspect ratio switches not affecting the viewport or export size; mixed aspect ratios in a program are now letterboxed per shot.
- Fixed rain / snow particles covering only a small part of the view; the particle volume now scales with camera distance and follows the view focus.
- Fixed Director Stage object lists showing internal English names and the light "Color" label wrapping.
- Fixed Clip Studio fast export and stream copy handling muted tracks, background, crop, blend modes and subtitles incorrectly, plus export concatenation compatibility under Windows transparent encryption.

### Engineering

- Shared export encoding / render worker pipeline for Clip Studio and Director Stage, with shortcuts, save state machine and related tests.
- Model adapter layer refactor: shared adapter registry, declarative auth / discovery / probe / runtime strategies, externalized model catalog JSON with local overrides and optional remote snapshots, plus adapter coverage and replay fixture gates.
- Updated docs, code maps, model configuration skill and i18n; added unit tests and UI gates for Director Stage, Clip Studio and the model adapter layer.

## [0.8.1] - 2026-12-20

### Added

- `http-template` custom protocols now support audio and 3D models: audio and 3D nodes can use `adapter: "http-template"` to map parameters and results to any provider API; templates gain `{{uuid}}` idempotency keys (stable across retries), `{{provider.origin}}`, templated request headers, and authenticated relative-URL downloads via `poll.resultBaseUrl` / `poll.resultAuth`; audio is saved as MP3 / WAV / OGG and 3D models (GLB / OBJ / FBX / STL / USDZ) are saved into the project 3D assets folder based on Content-Type / Content-Disposition.

### Changed

- The PromptBar input no longer shows a blue focus outline; on mobile, the duplicate expand-input button is removed from the toolbar row.

### Fixed

- Fixed mobile PromptBar footer mode, model and parameter options not scrolling horizontally, and the advanced settings and send buttons being clipped.
- Fixed toolbar submenus in image/video preview being covered or blurred by the preview overlay.
- Fixed misplaced caret in the PromptBar when the text contains @ node mentions and other rich tokens (the transparent input layer and visible mirror layer used different font sizes and line heights).
- Fixed raw `TypeError: Failed to fetch` errors appearing on the canvas when the mobile tunnel connection drops; connection loss now uses a localized message, and auto-save keeps pending changes and retries silently with backoff.

## [0.8.0] - 2026-12-20

### Added

- Mobile remote control: after pairing by QR code, phones reach the same project through a tunnel (custom relay / reverse-proxy addresses supported and validated as a reachable CineLab service); Mobile Web reuses the full desktop renderer, letting you browse and pan the canvas, upload local assets, start generations and open the project and asset library, with canvas edits synced both ways in real time.
- Mobile portrait Clip Studio: preview player, multi-track touch timeline (select, cut, split at playhead, trim handles, long-press drag, snapping and magnetism, zoom, undo/redo), subtitles (including auto and imported subtitles), asset and inspector panels, aspect-ratio switching; exports final cuts (H.264 / HEVC / AV1) and VTT subtitles.
- Mobile CineBot: phones share the same session and history as desktop, with streaming output, tool confirmations and remote Agent turns; each paired device has its own expiry (7 days / 30 days / permanent) editable at any time, and revoking a device asks for confirmation.
- 3D model nodes: text-to-3D and image-to-3D with 7 presets (Seed3D 2.0, Hyper3D Gen2, Hitem3D 2.0, Tripo H3.5 / H3.1, Meshy 7.5 / 6 Lite); view local glb / gltf / obj models inside the node (rotate, zoom, pan, remembered view, automatic thumbnail).
- 3D node tools: retexture (inline node editing), multi-image references assigned by view, current-view capture (transparent / white / dark background), six-view turntables and add Director Stage camera; glb / gltf connected to Director Stage join the scene automatically and are removed when disconnected.
- New model presets: Seedance 2.6 / 2.6 Flash, PixVerse V7, HappyWan, Pika H3, Kling 4.5, Bailian image presets, Krea 3, MAI Image 2.6, Nano Banana 3, FLUX Klein and FLUX 3.1 Video.
- New startup loading and failure screens: progress indicator, 8-second slow-network hint, 30-second timeout with retry or return to the Project Center; the theme is parsed before startup to avoid a first-frame flash.
- App-wide motion: menu, dialog and toast entrances, button press, plus-button hover scale, node entrance and pulse, drop hints and more, respecting the Reduce motion setting and the system preference.
- Canvas search now shows the Recent and All nodes lists by default when the query is empty.

### Changed

- Repository-wide UI design cleanup: buttons, inputs, selects, menus and dialogs now share 28px desktop / 32px mobile control heights, radii and theme surfaces, with divider lines removed from groups; icon buttons use full 16px icons.
- Settings redesign: tabs use a gray segmented track; theme switching uses three preview cards (Light / Dark / Follow system) that stay in sync with the top bar; About & Updates is rebuilt with a product identity card (one-click version copy), update status, update-history entry and three community cards.
- Asset library and Project Center layout redesign: rounded thumbnail cards, unified Official / Local / Team styling and batch actions; Project Center header becomes a single row with brand on the left and actions on the right; mobile panels use inset margins and rounded cards.
- Node toolbar default primary actions are tuned per node type (6 each for image and video), with the custom limit unified at 6 items.

### Fixed

- Startup could stall on the placeholder screen when preference, language or IPC waits hung: mounting now continues after a timeout, and the static first frame shows "Taking too long to load" with a Reload button when it times out.
- In reference-image picking mode, the Back to node and Cancel buttons were invisible, and touching the canvas while picking could pan or zoom the canvas by mistake.
- Clicking the taskbar or desktop icon while the app ran in the background did not bring an existing window forward.
- Deleting the same canvas node again in CineBot / MCP no longer errors (idempotent success).

### Engineering

- Updated production and development dependencies (two minor / patch batches).
- Removed unreferenced legacy mobile drawer components and unused exports; added tests and static checks for startup, pairing, 3D, canvas search and UI conventions.

## [0.7.2] - 2026-12-14

### Added

- Project permissions: members can request edit access from the project collaboration panel and the owner can approve or deny; the admin Members page lists pending requests and supports role changes and account suspension.

### Fixed

- Clip Studio / Stage overlays: raised above canvas toolbars so the node toolbar, bottom bar and PromptBar no longer cover them; theme, settings, minimize, maximize and close buttons stay on top.
- Clip Studio and canvas Clip Studio node previews: previews follow the project aspect ratio, removing extra container letterboxing; playback bar buttons match the video node player and the volume button toggles mute.
- Team project assets: asset routes now send CORS headers, fixing black Clip Studio previews and assets that failed to draw to the canvas.
- Clip Studio audio: video audio is attempted even when local probing fails, fixing silence in team projects.
- Clip Studio node preview: fixed a clock-rate bug that caused flicker; preview playback now has audio and shares the single audio slot.
- Server admin UI: restored the missing radius theme variables so cards, dialogs, stat cards and toasts are rounded again; table containers and dropdowns share the same radii; the selected sidebar item uses the theme blue.

### Engineering

- Updated UI spec docs for the server admin, Clip Studio and Stage.

## [0.7.1] - 2026-12-14

### Added

- China update source: update checks probe CNB (cnb.cool) and GitHub in parallel and use whichever responds first, so installers download domestically without a proxy.
- Domestic downloads: release and component assets are mirrored to CNB.

### Changed

- Component downloads are dual-source: manifests are fetched in parallel, downloads prefer the source that answered, and a failed checksum retries the next source.
- Vision models, depth runtime and whisper runtime assets are mirrored to CNB; model weights keep using HuggingFace and hf-mirror.
- Release notifications and community messages link to CNB first (Discord keeps GitHub plus a mirror link).
- Removed the three gh-proxy third-party proxies; the update path no longer depends on external services.

### Engineering

- New component mirror workflow and upload scripts; app releases and component rebuilds sync automatically.
- `pnpm install` now installs the pre-push hook automatically.
- Added dual-source and multi-source download tests.

## [0.7.0] - 2026-12-13

### Added

- Team collaboration: self-hostable CineLab Server (deployment SOPs for Windows / Linux / NAS, downloadable from Settings). Members register with an invite code and sign in, connect multiple servers from the Project Center (per-server sessions kept locally, one active at a time).
- Real-time team projects: see teammates' cursors and edits on the same canvas, with node/region comments and resolution, @ mention notifications, per-project permissions and edit leases, plus an offline queue with gapless replay. The local editing experience is unchanged.
- Team asset library fully mirrors the local one: poses, styles, palettes, prompt templates and workflows plus ordinary media all live on the server with the same grids, forms and operations (rename, move, tags, soft-delete/restore, share to team), badged Official / Local / Team with custom entries first; team poses work in @ generation and team workflows can be saved, instantiated and applied.
- Persistent server sign-in sessions: clients stay signed in across server restarts; the server adds encrypted backup/restore, asset quotas, audit alerts and an admin console.
- Film Study enhancements: prompt fallback (assembled from structured fields only where missing, never overwriting), word-level transcripts merged into per-shot dialogue (transcription failure does not block the study), a completeness pre-check on study cards, and sfx peak events from per-second RMS peaks.
- Settings redesign: two-column layout with grouped navigation (Workspace / Extensions / System) and settings search with jump-to-setting highlight; in-page tabs for Models, Assets & Storage and MCP; network settings moved to General; destructive actions collected into a red danger-zone card; switch rows toggle on row click.

### Changed

- Pose, style, palette, preset-prompt and workflow pickers now mix official, local and team entries (custom and team entries first); the "Providers" tab is renamed "Model providers" and "Runtime components" is renamed "Local components".

### Engineering

- Dependency upgrades (two minor/patch batches for dev and production); face-detection model assets now load from package/local assets.

## [0.6.3] - 2026-12-09

### Added

- Palette library: 18 built-in official palettes with custom color ring, local image and canvas image creation; canvas images support title search, colors use card editing and drag sorting, up to 12 colors.
- Image and video nodes gain a palette slot; generation automatically injects color constraints from the palette snapshot for both image and video models.
- Agent and MCP palette tools: `palette_list`, `palette_search`, `palette_read`, `palette_apply`; MCP tools now 142.

### Changed

- Palettes now use text color values (color names + HEX) instead of swatch reference images and no longer create swatch cache images, preventing color bars from leaking into the scene.

## [0.6.2] - 2026-12-06

### Added

- Expanded model adapters: 34 protocol templates and 25 output contracts, covering more image, video and audio models and providers, including Ideogram, Recraft, Leonardo, Pika, Firefly, FLUX, Kling, Luma, Runway and Hunyuan.
- Model configuration now has a dedicated "Protocol & request" dialog for request extensions, omitted fields and custom HTTP protocols.
- Preset models now derive `profileOverrides` automatically, storing only differences from the preset; untouched fields keep following preset upgrades.
- Local adapters now support request/response capture, connection-level logs, hot reload, automatic disable on failure and repair suggestions.
- Discord community entry and English release notifications.
- MCP tools expanded to 138.

### Changed

- Simplified model configuration: removed "Purpose", override JSON editing, request preview, free test and paid test; inputs are now one row and the footer is fixed.
- Removed the capability/output summary in model configuration and the "Effective output" card in Prompt Bar.
- Parameter groups now default to the parameter name; custom groups are no longer editable in the UI, and multi-parameter grouping is controlled by presets or `models.json`.
- Removed the mask slot from Prompt Bar; local editing now goes through Element Edit.
- Config Skill download filename is now `SKILL.md`.
- Editing preset parameters now stores only differences; untouched fields keep following the preset.

### Fixed

- Prompt Bar input caret misaligning with the mirrored text.
- Long tooltips not wrapping and overlapping text.
- Node toolbars not responding when placed near the top of the window.
- The bottom parameters in the parameter popover being unselectable.
- Boolean default-value dropdown height not matching the input field.
- `resolution` on preset models being incorrectly reported as an unused parameter.
- The pose library popover not closing after selecting a pose.
- Models without the mask feature still showing a mask slot in Prompt Bar.

### Engineering

- Added `check:output-contracts` to validate model parameters, geometry roles and adapter reads.
- Local adapters gained request capture, socket connection logs, hot reload, watchdog and repair suggestions.
- Added the Discord release notification script and Release workflow step.
- Updated the model configuration skill, code maps and docs.

## [0.6.1] - 2026-12-05

### Added

- Action Pose Library: 231 groups / 1,011 views of Shisei CC0 line art, with browsing by group, view switching, search and categories. Multi-select inserts `@name・view` into the prompt and adds the line art to reference slots; official poses are read-only, while custom multi-view groups can be created, edited and deleted.
- Action pose category management: official categories are read-only, and custom categories can be created, renamed and deleted. Categories are metadata only and do not create physical subfolders; deleting a category in use is blocked.
- Canvas auto layout: arrange the whole canvas by layers and center of gravity, or only the selected nodes or groups; on failure, positions stay unchanged with a toast.
- Video operation configuration is open: model configuration can explicitly enable video edit, video extend and other operations; operation nodes can still try modes that are not declared and surface upstream errors.
- 32 more official AI art styles, bringing the official style library to 75.
- Canvas uploads now write to the current project's `assets`; saving to the asset library is explicit. `@` references are deduplicated by `scope:path`, with canvas nodes taking priority.
- Failed generation nodes show error details and the original response, and the media frame fits the actual content ratio.

### Changed

- Canvas zoom of 60% or higher loads original images; lower zoom uses 512px thumbnails to reduce memory use on large canvases.
- Special libraries (styles, action poses, prompts and workflows) show only their top-level entry; physical subfolders no longer appear in the sidebar.
- The action pose popover and asset library now share a card grid and secondary categories; the create form shows five views per row with a fixed footer. Custom categories wrap horizontally in the category dialog, controls are 28px high, and Close is rightmost.
- The reference image count limit is removed, and generation with references and an empty prompt is allowed.

### Fixed

- Action pose `@` capsule width, the name/view separator, insertion caret and view dot alignment; old mentions migrate to the full-width `・`.
- The action pose category dialog being covered by the pose popover, and asset library folder counts misaligning with action buttons.
- Canvas auto layout failures losing node positions.

### Engineering

- Added the `verify:ci` preflight, a `pre-push` hook and `check:release` validation.

## [0.6.0] - 2026-12-03

### Added

- Script-to-cut pipeline: script and shot-plan document nodes support parsing, confirmation, standardization and restoring the original text. One plan connects scene groups, shot groups, Director Stage previs, keyframe / video generation and timeline assembly, with generation-unit merging, first/last-frame continuity, previs slice caching, resume after failure, cancellation and canvas focus.
- Built-in Fatloong screenwriting, directing and prompt-master skills; they enter the pipeline by role when uploaded or imported.
- Film Study rebuilt: nine unified outputs (shot sheet, shot group, story insights, shot videos, scenes, style, full mix, vocals and background); VLM splits scenes and picks a representative shot for each, and shot groups hold four columns including video.
- Video smart matting supports box selection: still one "Smart Matting" entry, then choose automatic or box mode in the in-node editor. The subject inside the box is kept, the rest becomes transparent, and the result is exported as WebM with alpha.
- Canvas thumbnails and low-zoom detail: image nodes load 512px thumbnails first; video nodes always show a poster and play button, and low zoom keeps thumbnails, play buttons and text summaries.
- Agnes Video 2.5 Flash support, plus Intel Mac local runtimes for depth capture, vision enhancement, stem separation and automatic subtitles.
- The local subtitle model moves from Whisper Base to Large-v3 Turbo for better Chinese and multilingual accuracy; existing installs are prompted to update and old weights are removed.

### Changed

- CineBot now exposes 119 tools and MCP 126 tools, including new pipeline and shot-plan tools; pipeline writes require confirmation by default and generation tools are disabled by default.
- Film Study drops character sheets, casting and one-click remake; it now uses scene representative shots and nine unified outputs, with audio split into full mix / vocals / background entries.
- Canvas interactions: selecting all child nodes deletes the whole group; the first Delete after box selection removes selected nodes; Toast moved above the bottom toolbar so it no longer covers it.
- Canvas performance: viewport changes no longer write to the store, nodes are memoized, dragging degrades gracefully, and low-zoom LOD unmounts players, toolbars and overlays.

### Fixed

- Video matting color corruption caused by treating BGR as RGBA; the worker now uses `bgra`.
- Transparent videos and images show a checkerboard inside nodes instead of a black or white background.
- Film Study node layout, insight parsing and emotion-curve fallbacks, plus running states and old-data hints.
- Missing thumbnails fall back to the original image instead of showing a white node.

## [0.5.9] - 2026-12-02

### Added

- Full bilingual UI: `ui.language` supports system / 简体中文 / English; main-process menus, tray, native dialogs, Settings, canvas, Clip Studio, Director Stage, CineBot and built-in content are all bilingual, and switching applies instantly.
- Main-process error codes: 226 IPC handlers now use `AppError` / `IpcResult`; 561 errors migrated to bilingual error codes, and messages follow the UI language.
- Image-node "Element Edit": element remove, modify and replace; select a subject, crop the subject image, handle multiple subjects, and pick the replacement image from canvas, Library or local upload.
- Operation model guard: image operations check `image.i2i` / multi-image capability, disabling unavailable operations with a reason.
- Three Film Study insight text nodes: story structure, emotion curve and macro analysis, with matching Agent tools.
- Canvas context menu can save selected node outputs to the Library, organized by file type.
- Clip Studio project-folder entry and timeline splitter; project cards can open the project folder directly.
- Director Stage high-frequency actions are now standalone buttons with a slimmer top bar.

### Changed

- 720 panorama, shot extrapolation and nine-grid generation (multi-camera / story) now use the in-node panel instead of a centered dialog.
- Default names for new projects, canvases, nodes and groups follow the current UI language; existing data keeps its original names without retroactive translation.
- Library folders use fixed English names (`characters` / `scenes` / `props` / `styles` / `audio` / `prompts` / `workflows`); legacy Chinese folders are migrated on startup and labels follow the UI language.
- Removed the "Reference node" entry; deleted legacy Agent v2, old timeline utilities and zero-reference exports.
- The default shot-extrapolation prompt now explicitly asks for a pose change; image element-edit prompts were corrected based on Agnes tests.
- README restructured: first-screen pitch, quick start, layered features and dual-architecture installation; release flow now includes a README review requirement.

### Fixed

- Node selection border hidden behind images; gap between image and border; inconsistent `+` connector stroke width.
- Tooltips not showing on some controls.
- Element modify description lost when adding a subject before typing the description.
- Generated nodes briefly showing "Failed / Interrupted" right after creation.
- "Panorama view" button overlapped the top window controls and could not be clicked.
- `Save as workflow` text wrapping in the project menu.
- Director Stage menu font and width inconsistencies.

### Engineering

- Dependency upgrades: Electron 45.5.0, Vite 8.4.0, Vitest 5.1.2, pi-ai / pi-coding-agent 1.6.1, etc.; `cross-spawn` raised to 7.1.0 to fix the security audit.
- Added four regression gates (dead code / interaction / docs / plan self-check) wired into CI; docs restructured around current documents and the code map.
- Added English e2e (8 pages), `check:i18n` resource validation and bilingual release notes.

## [0.5.8] - 2026-11-29

### Added

- Portrait texture adjustment: five groups × three levels, using the in-node overlay; result nodes are independent.
- Expression adjustment: 5×5 emotion pad, live 3D head, automatic/manual face selection; models with mask support use path A, models without mask but with multi-image reference use path D.
- Model config: image-to-image cards can enable "Mask", which writes `features: ['mask']`.
- macOS Intel (x64) installer, published separately from Apple Silicon (arm64); minimum macOS 13.
- Canvas node search: search all nodes, groups, titles, types, body text, prompts, models, source assets and output files; fuzzy match ignoring spaces, type filter, keyword highlight, Enter to select and center; search entry added to the bottom toolbar.
- Release notes: the current CHANGELOG section is written to `latest.yml` / `latest-mac.yml` and GitHub Release; Settings → About & Updates renders it as Markdown with a link to the full log.

### Changed

- Node operations now use the in-node overlay; the expression panel only shows the selected character, and the parameter popover follows the trigger button.
- Minimum macOS raised from 12 to 13, aligned with Electron 45.
- Tray context menu uses the native Electron menu.
- Model executor only maps protocols: removed hard-coded capability checks by model name; provider errors are preserved verbatim.
- Release scripts add `release:notes` / `check:release`; the release workflow validates CHANGELOG and README versions before packaging, and release notes now come from CHANGELOG instead of generated notes.

### Fixed

- ESLint ignores third-party runtime assets, fixing CI lint failures.
- 3D head texture loading (CSP `blob:`) and Agnes mask sending.
- Face box labels aligned with character names; manual selection replaces the previous manual character; unselected character icon background.
- Spacing between the parameter popover and PromptBar; model selection width; divider at the bottom of the operation panel.
