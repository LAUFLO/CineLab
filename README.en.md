<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/readme-wordmark-dark.png">
    <img src="docs/brand/readme-wordmark-light.png" alt="CineLab" width="360">
  </picture>
</p>

<p align="center">
  Local-first AI creation workspace · Infinite canvas · Script to final cut + CineBot + MCP + team collaboration
</p>

<p align="center">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-black.svg"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-1f1f1f.svg">
  <a href="https://github.com/LAUFLO/CineLab/releases/latest"><img alt="Version" src="https://img.shields.io/github/v/release/LAUFLO/CineLab?label=version&color=1f1f1f"></a>
  <a href="https://atomgit.com/LAUFLO/CineLab"><img alt="AtomGit" src="https://atomgit.com/LAUFLO/CineLab/star/new_badge.svg"></a>
</p>

<p align="center">
  English | <a href="README.md">简体中文</a>
</p>

<p align="center">
  <a href="https://cnb.cool/LAUFLO/CineLab/-/releases">China mirror</a>
  ·
  <a href="https://github.com/LAUFLO/CineLab/releases/latest">GitHub</a>
  ·
  <a href="docs/README.md">Docs</a>
  ·
  <a href="https://applink.feishu.cn/client/chat/chatter/add_by_link?link_token=ee4gcf5b-e0c4-4ede-b6e8-524abb223c01">Feishu group</a>
  ·
  <a href="https://discord.gg/nM8tMaXeR">Discord</a>
  ·
  <a href="https://qun.qq.com/universal-share/share?ac=1&authKey=Q9ARD0p6c%2BkqnN5F4k%2BMysAX18yETDp%2F9OGNOL%2F%2FVL8eXMcotGtyMs26DyaLTKXH&busi_data=eyJncm91cENvZGUiOiIxMTM2NDMzODU4IiwidG9rZW4iOiJ2Q2ViQmtJSHBQSzh6UlFXVWI2QmtxMUlIZDFzaC95VlFoY05IRXc3Z00rcWFRMjhjZndFMnduTWNPVzBxc1JOIiwidWluIjoiMTE3NTA4MjQyNCJ9&data=-6tZHhq9ZGRpIjIU2f63RJcsU31U4SfF5aNtH5G0T6Cc2rjp_X9mzFu4KQuIToGQb2ODE5RhHgQRjsTnXVDycA&svctype=4&tempid=h5_group_info">QQ group: 1136433858</a>
</p>

## Why CineLab

CineLab is a local-first AI creation workspace. Generate images, video, audio and text on one infinite canvas; write scripts and shot plans, previsualize, study reference films, edit and collaborate with agents inside the same project. Solo work stays on your machine by default; when a team needs to collaborate, self-host a CineLab Server and keep projects and assets there for real-time co-editing.

- **One canvas for generation and sequencing**: nodes, connections, references, result nodes, groups, storyboard groups and version stacks stay on the canvas. No moving files between tools.
- **From script to final cut**: script and shot-plan documents, scene and shot groups, Director Stage previs, generation units and timeline assembly form one pipeline; the Clip Studio owns the final timeline and Film Study turns reference footage into reproducible shot lists.
- **Agents can take over**: CineBot ships with 130+ tools; external agents use the same capabilities through MCP. Generation proposals are submitted only after confirmation.
- **Real-time team collaboration (optional)**: with a self-hosted CineLab Server, teammates see each other's cursors and edits live on the same project and canvas, with comments and region annotations, permissions and edit leases, and offline queue replay. The team asset library mirrors the local one: poses, styles, palettes, prompt templates and workflows can live on the server and are mixed with local and official items, badged official / local / team.
- **Models stay open**: configure providers, models, Base URLs, API keys, headers and parameters yourself. OpenAI-compatible endpoints, self-hosted services, proxies and custom HTTP templates are all supported.

## Quick start

1. Download the installer for your platform from the [CNB mirror](https://cnb.cool/LAUFLO/CineLab/-/releases) (faster in mainland China) or [GitHub Releases](https://github.com/LAUFLO/CineLab/releases/latest), then open CineLab. In-app updates pick a reachable source automatically.
2. Create a project in the Project Center.
3. Open Settings → Model Providers, choose a preset or enter a Base URL / API key.
4. Return to the canvas, double-click empty space or click `+` on the right, then enter a prompt to generate.
5. Local subtitles, depth capture, stem separation and vision enhancement download components on demand; external agents are configured under Settings → MCP.
6. (Optional) Team collaboration: deploy a CineLab Server on your studio machine or this PC following the [deployment SOP](docs/server-deployment-sop.md), register with the invite code and sign in, then add the server from the Project Center and open a team project to collaborate in real time.

## Core capabilities

### Canvas and generation

- Free-form nodes, drag connections and `+` on the right to generate; multiple projects and canvases, autosave, crash recovery and project covers.
- Canvas auto layout: arrange the whole canvas by layers and center of gravity, or only the selected nodes or groups.
- Image nodes load 512px thumbnails; video nodes always show a poster and play button, play only on click, and keep legible content summaries when zoomed out.
- `Ctrl/Cmd+F` searches every node and group on the current canvas, including titles, body text, prompts, models, source assets and output files.
- Groups, storyboard groups, 2K stitching and version stacks; result nodes keep only the toolbar and hide the PromptBar.
- Inline node editors for crop, cutout, subtitle removal, frame crop, outpaint, redraw, erase, element editing (image / video), relighting, multi-angle, color grading, portrait texture, expression adjustment, clip extraction, grid split and depth motion capture.
- Portrait texture: five groups × three levels. Expression adjustment: 5×5 emotion pad, live 3D head, automatic/manual face selection, with mask or multi-reference paths based on model capabilities.
- Text nodes support WYSIWYG Markdown; reference slots accept images, video, audio and text, with `@` mentions for text nodes.
- Palette library with 18 official palettes plus color ring, local image and canvas image extraction; image/video nodes can attach a palette, and generation uses text color values to guide the tone while keeping prompts clean.

### Agents and automation

**CineBot** is the in-app agent with 130+ tools:

- Covers canvas, Clip Studio, Director Stage, the script-to-cut pipeline, Film Study, generation, asset library, prompts, styles, skills and projects.
- Generation proposals are submitted after confirmation; permission modes, turn undo, project-scoped sessions and a three-level skill directory are included.
- Import skills from folders or ZIP files and enable them globally or per project.

**MCP** exposes the same capabilities to external agents with 142 tools:

- Built-in MCP server with HTTP and stdio transports, local-only listening and Bearer token authentication.
- Tool names match CineBot and cover projects, canvas, Clip Studio, Director Stage, the script-to-cut pipeline, Film Study, assets, prompts, styles, skills, media ingest and stem separation.
- Write tools execute directly; read-only mode rejects every write; destructive tools are marked as dangerous in Settings.

### Post-production and previs

**Pipeline**

- Script and shot-plan document nodes: structured Markdown parsing, validation, confirmation and conversion to the standard format, with the original text backed up and restorable.
- One plan runs script → shot plan → scene and shot groups → Director Stage previs → keyframe / video generation → timeline assembly, laying out the canvas by scene.
- Generation-unit merging, first/last-frame continuity, previs slice caching, resume after failure, plan cancellation and canvas focus. Only a plan is produced by default; generation is submitted after confirmation.
- Built-in screenwriting, directing and prompt-master skills enter the pipeline automatically by role when uploaded or imported.

**Clip Studio**

- Multi-track timeline for video, audio, subtitles and images; trim, split, snapping, speed, volume, fades and transitions.
- Automatic rough cut: remove silence, split by shot, beat markers and beat cuts; local Whisper subtitles with WebVTT export.
- Canvas nodes preview the timeline live without exporting first; exported versions can be deleted together with their files and stale connections.

**Director Stage**

- three.js scenes with mannequins, primitives, planes, crowd arrays and local glTF.
- Multi-camera setups, camera keyframe moves, semantic shots and concept-image white models; object position, rotation, scale, pose, color and visibility.
- Export white-model previs back to the canvas; viewport screenshots become image nodes.

**Film Study**

- Video node → film-study node with automatic shot detection and first/middle/last frames; per-shot analysis of shot size, camera, movement, lighting, image, dialogue and prompt.
- Nine unified outputs: shot sheet, shot group, story insights, shot videos, scenes, style, full mix, vocals and background. Shot groups hold four columns including video.
- VLM scene splitting picks a representative shot for every scene; scenes, styles and audio groups can be saved to the asset library, and old data is flagged for regeneration.
- Film Study insights: three text nodes for story structure, emotion curve and macro analysis, ready for CineBot to continue.
- Audio is split into full mix / vocals / background entries; vocals and background reuse local Demucs.

**Local media**

- Stem extraction, depth motion capture, frame extraction, cropping, audio/video separation, subtitle removal and clip retakes.
- Video smart matting with automatic or box selection: keep the subject inside the box and make the rest transparent, exporting WebM with alpha. Image cutout, outpaint, layer split, grid split and storyboard stitching also run inside the node.
- Frame crop supports 16:9 / 9:16 / 1:1 / 4:3 / 3:4 / 21:9 and custom ratios.
- Models and runtimes download on demand instead of shipping in the installer.

### Models, assets and data

- Providers, models, Base URLs, API keys, headers and parameters are all local; use OpenAI-compatible endpoints, self-hosted services, proxies or custom HTTP templates.
- Per-model capability configuration for input media, generation modes, reference audio/video, parameter panels and output features; inputs are validated at the generation entry.
- `models.json` can be backed up, migrated and versioned; local adapters run in a separate utility process with health checks, versions, logs and hot reload.
- Asset library with global/project media, prompt templates, character cards, styles and action poses; prompts, styles, action poses and workflow templates are available to CineBot and MCP. With a team server connected, the same UI switches by data source; items carry official / local / team badges, and team data lives entirely on the server.
- Action Pose Library: 231 groups / 1,011 views of line art; multi-select inserts `@name・view` and adds the pose to reference slots; official poses are read-only, while local custom and team poses can both be managed. Team poses are downloaded and landed as reference images at generation time.
- Local-first: solo projects live in the `.cinelab` folder you choose and configuration lives in the user data directory; team projects live on your self-hosted CineLab Server, with only caches and sign-in sessions kept locally.
- UI in Simplified Chinese and English, following the system or switched manually; menus, error messages and new-item default names update with the language.

## Download and installation

Current version: **v0.7.2**. See [CHANGELOG.md](CHANGELOG.md) for the full change log (Chinese).

| Platform | Recommended file | Requirements |
|---|---|---|
| Windows | `CineLab-0.7.2-x64.exe` | Windows 10 / 11 x64 |
| macOS (Apple Silicon) | `CineLab-0.7.2-arm64.dmg` | macOS 13+, Apple Silicon |
| macOS (Intel) | `CineLab-0.7.2-x64.dmg` | macOS 13+, Intel |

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

## Data and backup

- Local projects live in the `.cinelab` folder you choose and include canvas, timeline, Director Stage, Film Study, assets, agent sessions and generation proposals.
- Model configuration, settings and MCP tokens live in the user data directory: `%APPDATA%\CineLab` on Windows and `~/Library/Application Support/CineLab` on macOS.
- `models.json` can be backed up and migrated separately.
- Projects can be exported as archives from the UI or through MCP `project_export`.
- In local mode all data stays on this machine; media is uploaded only when cloud storage is explicitly configured (see `src/main/storage/s3.ts`).
- In team mode, projects and assets live on your self-hosted CineLab Server, which supports encrypted backup and restore, quotas and audit logs. Sign-in sessions are stored per server on the client and survive server restarts; you can configure multiple servers (one active at a time) and opening any team project reconnects to its server automatically.

## Documentation

- [Documentation index](docs/README.md): current docs, implemented plans and archive
- [Code map](docs/code-map/README.md): module status, entry points and existing implementations
- [Changelog](CHANGELOG.md): changes for every release
- [Architecture](docs/architecture.md): main process, project format, provider interfaces and task system
- [Model configuration](docs/models.md): `models.json` format and provider setup
- [UI specification](docs/ui-spec.md): layout, nodes, Prompt Bar and toolbars
- [CineBot capabilities](docs/agent-capabilities.md): current tools, validation, confirmation rules and turn undo
- [MCP](docs/mcp.md): HTTP / stdio, 142 tools, read-only mode and troubleshooting
- [Team server](docs/team-server.md): self-hosted server capabilities, permissions, real-time sync and API notes
- [Deployment SOP](docs/server-deployment-sop.md): deployment, backup/restore and uninstall steps for Windows / Linux / NAS (also downloadable from Settings)

## Development and contributing

Environment setup, common commands, project structure, branch policy and PR checks are documented in [CONTRIBUTING.md](CONTRIBUTING.md). The project is evolving quickly; issues and PRs are welcome. For larger changes, open an issue first to align on the approach.

## Feedback

Report bugs and feature requests in [GitHub Issues](https://github.com/LAUFLO/CineLab/issues); search for existing reports first. For security vulnerabilities, do not open a public issue; follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
