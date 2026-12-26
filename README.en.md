<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/readme-wordmark-dark.png">
    <img src="docs/brand/readme-wordmark-light.png" alt="CineLab" width="360">
  </picture>
</p>

<p align="center">
  Local-first AI creation workspace · Infinite canvas · Script to final cut
</p>

<p align="center">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-6E40C9.svg"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-1F7A8C.svg">
  <a href="https://github.com/LAUFLO/CineLab/releases/latest"><img alt="Version" src="https://img.shields.io/github/v/release/LAUFLO/CineLab?label=version&color=9A6700"></a>
  <a href="https://atomgit.com/LAUFLO/CineLab"><img alt="AtomGit code hosting" src="https://img.shields.io/badge/AtomGit-Code%20Hosting-DA203E?logo=atomgit&logoColor=white"></a>
</p>

<p align="center">
  <a href="https://cnb.cool/LAUFLO/CineLab/-/releases"><img alt="China mirror" src="https://img.shields.io/badge/China%20mirror-CNB-2EA44F"></a>
  <a href="https://github.com/LAUFLO/CineLab/releases/latest"><img alt="GitHub" src="https://img.shields.io/badge/GitHub-Download-181717?logo=github&logoColor=white"></a>
  <a href="docs/README.md"><img alt="Docs" src="https://img.shields.io/badge/Documentation-Docs-2563EB"></a>
  <a href="https://applink.feishu.cn/client/chat/chatter/add_by_link?link_token=ee4gcf5b-e0c4-4ede-b6e8-524abb223c01"><img alt="Feishu group" src="docs/brand/readme/feishu-badge.svg"></a>
  <a href="https://discord.gg/nM8tMaXeR"><img alt="Discord" src="https://img.shields.io/badge/Discord-Community-5865F2?logo=discord&logoColor=white"></a>
  <a href="https://qun.qq.com/universal-share/share?ac=1&authKey=Q9ARD0p6c%2BkqnN5F4k%2BMysAX18yETDp%2F9OGNOL%2F%2FVL8eXMcotGtyMs26DyaLTKXH&busi_data=eyJncm91cENvZGUiOiIxMTM2NDMzODU4IiwidG9rZW4iOiJ2Q2ViQmtJSHBQSzh6UlFXVWI2QmtxMUlIZDFzaC95VlFoY05IRXc3Z00rcWFRMjhjZndFMnduTWNPVzBxc1JOIiwidWluIjoiMTE3NTA4MjQyNCJ9&data=-6tZHhq9ZGRpIjIU2f63RJcsU31U4SfF5aNtH5G0T6Cc2rjp_X9mzFu4KQuIToGQb2ODE5RhHgQRjsTnXVDycA&svctype=4&tempid=h5_group_info"><img alt="QQ group: 1136433858" src="https://img.shields.io/badge/QQ%20group-1136433858-ED7D31?logo=qq&logoColor=white"></a>
</p>

<p align="center">
  English | <a href="README.md">简体中文</a>
</p>

<p align="center">
  <img src="docs/brand/readme/hero-canvas.png" alt="CineLab infinite canvas: character sheets, shot videos and the Clip Studio on one canvas">
</p>

<p align="center">
  <a href="https://github.com/LAUFLO/CineLab/releases/latest"><b>Download latest release</b></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/README.md">Docs</a> ·
  <a href="CHANGELOG.en.md">Changelog</a>
</p>

## Why CineLab

CineLab is a local-first AI creation workspace. Generate images, video, audio, text and 3D models on one infinite canvas; write scripts and shot plans, generate and inspect 3D models, previsualize on Director Stage, study reference films, edit and collaborate with agents inside the same project. Solo work stays on your machine by default; when a team needs to collaborate, self-host a CineLab Server and keep projects and assets there for real-time co-editing; pair your phone by QR code to pick up the same project anywhere.

- **One canvas for generation and sequencing**: nodes, connections, references, result nodes, groups, storyboard groups and version stacks stay on the canvas, with no moving files between tools. Providers, models, Base URLs, API keys, headers and parameters are all open to configure.
- **From script to final cut**: script and shot-plan documents, scene and shot groups, 3D model generation, Director Stage previs, generation units and timeline assembly form one pipeline; the Clip Studio owns the final timeline and Film Study turns reference footage into reproducible shot lists.
- **3D models and phone collaboration**: text-to-3D and image-to-3D, local glb / gltf / obj viewing and retexturing, viewport captures and six-view turntables go straight back to the canvas, and glTF models join Director Stage when connected; after QR pairing, phones reuse the full desktop renderer, with a portrait Director Stage and Clip Studio for touch editing, previs export and subtitles.
- **Agents can take over**: CineBot currently ships with 149 built-in tools, and external agents use the same capabilities through MCP. Generation proposals are submitted after confirmation, with turn undo and a three-level skill directory.
- **Local-first, with optional team collaboration**: solo projects live in the `.cinelab` folder you choose; with a self-hosted CineLab Server, teammates see each other's cursors and edits live on the same canvas, with comments, permissions and edit leases, offline queue replay and a team asset library.

## Quick start

1. Download the installer for your platform from the [CNB mirror](https://cnb.cool/LAUFLO/CineLab/-/releases) (faster in mainland China) or [GitHub Releases](https://github.com/LAUFLO/CineLab/releases/latest), then open CineLab. In-app updates pick a reachable source automatically.
2. Create a project in the Project Center.
3. Open Settings → Model Providers, choose a preset or enter a Base URL / API key.
4. Return to the canvas, double-click empty space or click `+` on the right, then enter a prompt to generate.
5. Local subtitles, depth capture, stem separation and vision enhancement download components on demand; external agents are configured under Settings → MCP.
6. (Optional) Team collaboration: deploy a CineLab Server on your studio machine or this PC following the [deployment SOP](docs/server-deployment-sop.md), register with the invite code and sign in, then add the server from the Project Center and open a team project to collaborate in real time.

## Download and installation

Current version: **v0.8.5**. See [CHANGELOG.en.md](CHANGELOG.en.md) for the full change log.

| Platform | Recommended file | Requirements |
|---|---|---|
| Windows | `CineLab-0.8.5-x64.exe` | Windows 10 / 11 x64 |
| macOS (Apple Silicon) | `CineLab-0.8.5-arm64.dmg` | macOS 13+, Apple Silicon |
| macOS (Intel) | `CineLab-0.8.5-x64.dmg` | macOS 13+, Intel |

### Windows

- The installer is not code-signed. On SmartScreen, choose "More info → Run anyway".
- Project data stays in the folder you choose; configuration lives in `%APPDATA%\CineLab`.
- Uninstall from Windows Settings → Apps → CineLab.

### macOS

- Separate Apple Silicon (arm64) and Intel (x64) installers are provided; choose by chip. macOS 13+ required.
- The installer is unsigned and not notarized. On first launch, right-click → Open, or allow it in System Settings → Privacy & Security.
- Depth capture, vision enhancement and local subtitle components download per platform and work on both Apple Silicon and Intel; vision enhancement depends on the Local AI Runtime.
- In-app updates on Windows automatically choose between the CNB mirror and GitHub. Auto-update is not available on macOS yet; download new versions manually. Configuration lives in `~/Library/Application Support/CineLab`.

Verify the installer against `SHA256SUMS.txt` on the release page. If update checks or downloads fail, the app offers "Open release page" and "Download in browser" fallbacks, trying the mirror proxy before the original GitHub URL.

## Feature tour

### 3D model nodes: generate, inspect and previsualize

- Text-to-3D and image-to-3D: Seed3D 2.0, Hyper3D Gen2, Hitem3D 2.0, Tripo H3.5 / H3.1 and Meshy 7.5 / 6 Lite (7 presets); multi-image references are assigned by view.
- Local glb / gltf / obj viewing: rotate, zoom and pan inside the node card, with remembered view and automatic thumbnails; supports retexture, current-view capture (transparent / white / dark background) and six-view turntables.
- Connect a glb / gltf to Director Stage to add it as a scene object and remove it when disconnected; add a stage camera from the node toolbar and send captures straight to image nodes.

### Clip Studio: from assets to final cut

![CineLab Clip Studio: live preview, multi-track timeline and inspector](docs/brand/readme/feature-clip-studio.png)

- Multi-track timeline for video, audio, subtitles and images: trim, split, snapping, speed, volume, fades and transitions; multi-select, box select and clipboard, track visibility, mute and lock; canvas assets connect straight into the Clip Studio. Exports appear as a regular video node to the right of the Clip Studio with a visible connection; each export adds a version while keeping older versions, and you can drag a connection to an existing video node to designate it as the film node.
- Automatic rough cut: remove silence, split by shot, beat markers and beat cuts, script-to-film and music sync; local Whisper subtitles with word-level highlighting and WebVTT export.
- Live preview and inspector side by side; clips support volume, fades, blend modes, crop and background editing; exports support quality presets, hardware encoding detection with fallback and parallel segmented rendering.

### Asset library: styles, poses and project assets

![CineLab asset library: film styles, action poses, palettes and project assets](docs/brand/readme/feature-asset-library.png)

- Built in: 18 official palettes, 75 official styles, 231 action-pose groups with 1,011 views, plus prompt templates, props, scenes and workflow templates.
- Local assets and project assets are managed together with search, tags, multi-select batch actions and import/export.
- With a team server connected, the same UI mixes official, local and team sources, while team data lives entirely on the server.

### CineBot and MCP: let agents take over

![CineBot panel: reference canvas assets, confirm generation proposals before submitting](docs/brand/readme/feature-cinebot.png)

- In-app **CineBot** currently ships with 149 built-in tools across canvas, Clip Studio, Director Stage, the script-to-cut pipeline, Film Study, generation, asset library, prompts, styles, skills and projects.
- Generation proposals are submitted after confirmation; permission modes, turn undo, project-scoped sessions and a three-level skill directory are included, with skills imported from folders or ZIP files and enabled globally or per project.
- Built-in **MCP** server (HTTP and stdio transports, local-only listening, Bearer token authentication) currently ships with 156 tools whose names match CineBot; writes execute directly, while read-only mode rejects every write tool.

### Mobile Web: QR pairing, portrait Director Stage and editing

<p align="center">
  <img src="docs/brand/readme/feature-mobile-studio.png" alt="CineLab Mobile Web Clip Studio: preview player, four-track timeline and asset panel" width="340">
  <img src="docs/brand/readme/feature-mobile-stage.png" alt="CineLab Mobile Web Director Stage: 3D viewport, shot track and panel" width="340">
</p>

- Pair by QR code over a tunnel to reach CineLab on your machine (custom relay / reverse-proxy addresses are supported and validated); set 7-day / 30-day / permanent expiry per device, with confirmation before revoking one.
- Phones reuse the full desktop renderer: the same project, CineBot session and history; browse and pan the canvas, upload local assets, start generation and open the asset library, with canvas edits syncing both ways in real time.
- Portrait Director Stage: reuses the desktop 3D renderer so you can open and operate the Director Stage on your phone — top-bar menus (import reference images / models / panoramas, draw paths, scene-to-blockout, export, screenshot, undo / redo / save), objects / cameras / shots / properties / tools panels, touch shot track (long-press reorder, handle trim, ruler seek), camera and action keyframe dragging, auto and dialogue coverage, one-click camera move presets, six aspect ratios, previs export and screenshot-to-canvas (PNG in the selected aspect ratio).
- Portrait Clip Studio: preview player, multi-track touch timeline (select, cut, split at playhead, trim, box select, long-press drag, snapping and magnetism, ripple trim / delete, freeze frame, trim at playhead, zoom, undo/redo), track visibility / mute / lock, subtitles (auto, import from phone, confirm to install missing components and continue), add assets at track end or playhead, asset and inspector panels, aspect-ratio switching; exports final cuts (H.264 / HEVC / AV1) and downloads VTT subtitles.

### More capabilities

<details>
<summary><b>Expand the full capability list</b></summary>

**Canvas and generation**

- Free-form nodes, drag connections and `+` on the right to generate; multiple projects and canvases, autosave, crash recovery and project covers.
- Canvas auto layout arranges the whole canvas by layers and center of gravity, or only selected nodes or groups; `Ctrl/Cmd+F` searches every node and group on the current canvas.
- Image nodes load 320px thumbnails when zoomed out and full-resolution images when zoomed in; video nodes always show a poster and play button, playing only on click.
- Groups, storyboard groups, 2K stitching and version stacks; result nodes keep only the toolbar and hide the PromptBar.
- Inline node operations: crop, cutout, subtitle removal, frame crop, outpaint, redraw, erase, element editing (image / video), relighting, multi-angle, color grading, portrait texture, expression adjustment, clip extraction, grid split, storyboard stitching and depth motion capture.
- Portrait texture with five groups × three levels; expression adjustment with a 5×5 emotion pad, live 3D head and automatic/manual face selection, choosing mask or multi-reference paths based on model capabilities.
- Text nodes support WYSIWYG Markdown; reference slots accept images, video, audio and text, with `@` mentions for text nodes.
- Palette library with 18 official palettes plus color ring, local image and canvas image extraction; image/video nodes can attach palettes, using text color values to guide tone while keeping prompts clean.

**Pipeline, Director Stage and Film Study**

- Script and shot-plan document nodes: structured Markdown parsing, validation, confirmation and conversion to the standard format, with the original text backed up and restorable.
- 3D model nodes: text-to-3D and image-to-3D (7 presets), local glb / gltf / obj viewing, retexture, multi-image references assigned by view, current-view captures / six-view turntables and Director Stage camera sync.
- One plan runs script → shot plan → scene and shot groups → Director Stage previs → keyframe / video generation → timeline assembly; supports generation-unit merging, first/last-frame continuity, previs slice caching, resume after failure and plan cancellation.
- Built-in screenwriting, directing and prompt-master skills enter the pipeline automatically by role when uploaded or imported.
- Director Stage: three.js 3D scenes with mannequins, primitives, planes, crowd arrays and local glTF; multi-camera setups, six aspect ratios (16:9 / 9:16 / 4:3 / 3:4 / 21:9 / 1:1), hand-drawn camera paths and one-click camera move presets, semantic shots, action tracks, independent lights, rain/snow particles and white-model previs export, with viewport screenshots becoming image nodes.
- Film Study: automatic shot detection and first/middle/last frames; per-shot analysis of shot size, camera, movement, lighting, image, dialogue and prompt, with nine unified outputs (shot sheet, shot group, story insights, shot videos, scenes, style, full mix, vocals and background); supports VLM scene splitting, saving to the asset library and story-structure / emotion-curve / macro-analysis insights.

**Models, assets and data**

- Per-model capability configuration: input media, generation modes, reference audio/video, parameter panels and output features are declared per model, with inputs validated at the generation entry.
- Model presets include Seedance 2.6 / 2.6 Flash, PixVerse V7, HappyWan, Pika H3, Kling 4.5, Bailian image presets, Krea 3, MAI Image 2.6, Nano Banana 3, FLUX Klein and FLUX 3.1 Video; 3D generation offers 7 presets.
- `models.json` can be backed up, migrated and versioned; local adapters run in a separate utility process with health checks, versions, logs and hot reload.
- Local-first: projects live in the `.cinelab` folder you choose and configuration lives in the user data directory; media is uploaded only when cloud storage is explicitly configured (see `src/main/storage/s3.ts`).
- Team mode: projects and assets live on your self-hosted CineLab Server, which supports encrypted backup and restore, quotas and audit logs; sign-in sessions are stored per server on the client and survive server restarts, with multiple servers configured and one active at a time.
- UI in Simplified Chinese and English, following the system or switched manually; menus, error messages and new-item default names update with the language.

**Local media**

- Vocal / background stem separation (Demucs), depth motion capture, frame extraction, cropping, audio/video separation, subtitle removal and clip retakes.
- Video smart matting (automatic or box selection: keep the subject inside the box and make the rest transparent, exporting WebM with alpha); image cutout, outpaint, layer split, grid split and storyboard stitching also run inside the node.
- Frame crop supports 16:9 / 9:16 / 1:1 / 4:3 / 3:4 / 21:9 and custom ratios; models and runtimes download on demand instead of shipping in the installer.

</details>

## Data and backup

- Local projects live in the `.cinelab` folder you choose and include canvas, timeline, Director Stage, Film Study, assets, agent sessions and generation proposals.
- Model configuration, settings and MCP tokens live in the user data directory: `%APPDATA%\CineLab` on Windows and `~/Library/Application Support/CineLab` on macOS.
- `models.json` can be backed up and migrated separately; projects can be exported as archives from the UI or through MCP `project_export`.
- In local mode all data stays on this machine; in team mode, projects and assets live on your self-hosted CineLab Server.

## Documentation

- [Documentation index](docs/README.md): current docs, implemented plans and archive
- [Code map](docs/code-map/README.md): module status, entry points and existing implementations
- [Changelog](CHANGELOG.en.md): changes for every release
- [Architecture](docs/architecture.md): main process, project format, provider interfaces and task system
- [Model configuration](docs/models.md): `models.json` format and provider setup
- [UI specification](docs/ui-spec.md): layout, nodes, Prompt Bar and toolbars
- [CineBot capabilities](docs/agent-capabilities.md): current 149 built-in tools, validation, confirmation rules and turn undo
- [MCP](docs/mcp.md): HTTP / stdio, 156 tools, read-only mode and troubleshooting
- [Team server](docs/team-server.md): self-hosted server capabilities, permissions, real-time sync and API notes
- [Deployment SOP](docs/server-deployment-sop.md): deployment, backup/restore and uninstall steps for Windows / Linux / NAS (also downloadable from Settings)

## Development and contributing

Environment setup, common commands, project structure, branch policy and PR checks are documented in [CONTRIBUTING.md](CONTRIBUTING.md). The project is evolving quickly; issues and PRs are welcome. For larger changes, open an issue first to align on the approach.

## Feedback

Report bugs and feature requests in [GitHub Issues](https://github.com/LAUFLO/CineLab/issues); search for existing reports first. For security vulnerabilities, do not open a public issue; follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
