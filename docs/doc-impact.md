# 代码变更 → 文档影响

日期：2026-11-30
状态：现行
适用版本：v0.6.1
最后核对：2026-12-26

> 用途：PR 修改下列代码路径时，检查对应现行文档是否需要同步。它不替代 `check:docs`，只是把“应该改哪份文档”显式化。
> `check:doc-sync` 门禁基于 `code-map` 模块映射自动执行：改了 `src/` 代码必须同步对应模块文档，确无影响时在 `scripts/doc-sync-exempt.json` 登记并写明理由。

## 映射

| 代码路径 | 需要检查的文档 |
|---|---|
| `src/main/ipc/` | `docs/architecture.md` |
| `src/main/project/` | `docs/architecture.md` |
| `src/shared/` 中的 schema / IPC 合同 | `docs/architecture.md`、`docs/models.md` |
| `src/shared/model-modes.ts`、`model-contracts.ts`、`models-file.ts`、`provider-schema.ts`、`http-template.ts`、`protocol-templates.ts`、`src/main/local-adapters/`、`docs/models.md`、`docs/local-adapters.md` | `resources/model-config-skill/SKILL.md`；`check:model-skill` 会校验自动枚举与指纹 |
| `src/main/agent/tools/` | `docs/agent-capabilities.md`、`docs/code-map/06-agent.md` |
| `src/main/agent/pi/`、`src/main/agent/` | `docs/code-map/06-agent.md`、`docs/agent-capabilities.md` |
| `src/renderer/src/styles/tokens.css`、`src/renderer/src/components/` | `docs/ui-spec.md` |
| `src/renderer/src/canvas/`、`src/renderer/src/studio/` | `docs/ui-spec.md` |
| `src/renderer/src/panels/ProjectCenter.tsx`、`ProjectListCard.tsx`、`ProjectTeamDialog.tsx`、`src/renderer/src/stores/team.ts`、`stores/team/access.ts` | `docs/ui-spec.md`、`docs/team-server.md`、`docs/code-map/08-capabilities.md` |
| `src/main/components/` | `docs/code-map/07-storage-ipc.md`、`docs/code-map/08-capabilities.md` |
| `src/admin/`、`src/shared/admin-schema.ts`、`vite.admin.config.ts`、`scripts/build-admin.mjs` | `docs/team-server.md`、`docs/ui-spec.md`、`docs/code-map/07-storage-ipc.md`、`docs/code-map/08-capabilities.md` |
| `src/server/config.ts`、`src/server/index.ts`、`src/server/features.ts`、`Dockerfile.server`、`docker-compose.team.yml`、`scripts/server-upgrade.mjs` | `docs/team-server.md`、`docs/server-deployment-sop.md` |
| `src/main/media/stems.ts`、`src/main/media/stem-tasks.ts`、`resources/stem-worker/` | `docs/code-map/02-generation.md`、`docs/code-map/08-capabilities.md`、`docs/agent-capabilities.md` |
| `src/main/media/vision.ts`、`src/main/media/subtitle-detect.ts`、`resources/vision-worker/` | `docs/code-map/02-generation.md`、`docs/code-map/08-capabilities.md` |
| `.github/workflows/`、发布脚本 | `docs/branch-policy.md`、`CONTRIBUTING.md` |
| `package.json` 脚本或依赖 | `README.md`、`CONTRIBUTING.md` |

## 使用方式

1. PR 模板勾选已更新的现行文档。
2. 如果不需要更新，在“Not applicable”后写明原因。
3. 修改文档后运行 `corepack pnpm check:docs`。
