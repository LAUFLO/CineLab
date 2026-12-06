# Contributing to CineLab

CineLab is a local-first Electron app. Contributions should keep the app runnable offline and must not add a required server component.

## Setup

Requirements:

- Node.js 24
- pnpm 12 through Corepack
- Windows for the packaged build; development on other platforms is not currently verified

```bash
corepack pnpm install
corepack pnpm dev
```

Use `corepack pnpm dev:isolated` for a test instance with its own CDP port and temporary user data.

## Before opening a pull request

```bash
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test:coverage
corepack pnpm check:docs
corepack pnpm build
```

For dependency changes also run:

```bash
corepack pnpm audit --prod --audit-level high
```

## Branches and commits

Follow [docs/branch-policy.md](docs/branch-policy.md):

- `feat/<scope>`, `fix/<scope>`, `docs/<scope>`, `chore/<scope>`, `hotfix/<scope>`, `spike/<scope>`
- one concern per pull request
- conventional commit prefixes such as `feat:`, `fix:`, `docs:`, `chore:`

`main` is protected. Open a pull request and wait for the `build` check.

## Pull request expectations

- CI must pass.
- Update the current document affected by the change; use the checklist in the PR template.
- Add tests for behavior changes, especially security boundaries, IPC, file paths, and archive handling.
- Do not commit `.opencode/`, `models.json`, `*.cinelab/`, logs, generated installers, or local absolute paths.
- Keep changes focused; avoid mixing refactors with behavior changes.

## Documentation

The documentation index is [docs/README.md](docs/README.md). Current documents use:

```text
日期：YYYY-MM-DD
状态：现行
适用版本：vX.Y.Z
最后核对：YYYY-MM-DD
```

Completed plans should be marked `状态：历史` instead of being rewritten as current behavior.

## Release

Releases are built from `v*` tags by the `Release` workflow. The tag must match `package.json` version. The current Windows build is unsigned; do not represent it as code-signed.

发版前必须补齐更新内容：

1. 更新 `package.json` 版本号，并确认 tag 与版本一致。
2. 在 `CHANGELOG.md` 增加对应版本段落，至少包含一条列表内容；如果积累了 `[未发布]`，把它移动到新版本号下。
3. 先评估 `README.md` 与 `README.en.md` 的结构和内容是否仍然清晰、准确；需要优化时先改 README，再进入后续步骤。
4. 更新 `README.md` 与 `README.en.md` 的当前版本、安装包文件名和核心能力。
5. 运行 `corepack pnpm check:release` 校验版本、CHANGELOG 和 README。
6. 运行 `corepack pnpm release:notes` 生成 `.tmp/release-notes.md`；打包时 electron-builder 会把它写入 `latest.yml` / `latest-mac.yml`，Release workflow 也会用它作为 GitHub Release 正文。

发布后必须通知飞书群与 Discord：

- 自动：`Release` workflow 的 `publish` job 末尾执行 `scripts/notify-feishu.mjs` 和 `scripts/notify-discord.mjs`，分别读取仓库 Secret `FEISHU_WEBHOOK` 与 `CINELAB_DISCORD_WEBHOOK`。通知失败不会阻塞发布（`continue-on-error`）。
- 手动补发：`CINELAB_FEISHU_WEBHOOK=<webhook> pnpm notify:release`；`CINELAB_DISCORD_WEBHOOK=<webhook> pnpm notify:discord`。
- 预演：`pnpm notify:release --dry-run` 或 `pnpm notify:discord --dry-run` 只打印消息 JSON，不发送。
- Discord 面向海外用户，读取 `CHANGELOG.en.md`，按 `Added` / `Changed` / `Fixed` / `Engineering` 分组发送英文内容。

Webhook 不写入仓库、文档、日志或提交信息。飞书卡片模板见 `scripts/notify-feishu.mjs`；Discord Embed 模板见 `scripts/notify-discord.mjs`（版本、CHANGELOG 摘要、完整日志与下载链接）。

发版时必须同步更新 README：

- 发版前先评估 README 的结构和内容；需要优化时先优化，再进入版本号和打包，不能只改版本号。
- `README.md` 与 `README.en.md`：更新「当前版本」、下载安装包文件名和核心能力列表。
- 两边保持相同章节结构；所有链接必须指向存在的文件。
- 版本徽章使用 GitHub Release 动态徽章，不需要手改；若改回静态徽章，必须在发版 PR 中同步版本号。
- 发版 PR 合并前运行 `corepack pnpm check:docs`。
