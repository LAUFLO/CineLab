# Changelog

Version history for CineLab. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and versions follow Semantic Versioning.

> English entries are maintained alongside `CHANGELOG.md`. They may be rephrased,
> but none may be omitted. Historical versions before 0.5.8 are kept in the Chinese file only.

## [Unreleased]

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
