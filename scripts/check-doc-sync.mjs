import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const base = process.env.DOC_SYNC_BASE || 'HEAD~1'

// 与 scripts/gen-code-map.mjs 的 MODULES 保持一致；新增模块时两处都要登记。
const MODULES = [
  {
    "doc": "docs/code-map/01-canvas.md",
    "dirs": [
      "src/renderer/src/canvas",
      "src/renderer/src/stores/canvas"
    ],
    "files": [
      "src/renderer/src/stores/canvas.ts",
      "src/renderer/src/stores/canvas-model.ts",
      "src/renderer/src/stores/edge-references.ts",
      "src/renderer/src/stores/toolbar.ts",
      "src/shared/canvas-commands.ts",
      "src/shared/canvas-schema.ts",
      "src/shared/canvas-summary.ts",
      "src/shared/node-operation-specs.ts",
      "src/shared/operation-schema.ts",
      "src/shared/components.ts"
    ]
  },
  {
    "doc": "docs/code-map/02-generation.md",
    "dirs": [
      "src/main/providers",
      "src/main/engine",
      "src/main/media",
      "src/main/assets",
      "src/main/local-adapters",
      "src/main/storage"
    ],
    "files": [
      "src/renderer/src/stores/generation.ts",
      "src/renderer/src/stores/generation-history.ts",
      "src/renderer/src/stores/vision-tasks.ts",
      "src/renderer/src/stores/stem-tasks.ts",
      "src/shared/provider-schema.ts",
      "src/shared/provider-presets.ts",
      "src/shared/cloud-storage.ts",
      "src/shared/generation.ts",
      "src/shared/model-modes.ts",
      "src/shared/param-presets.ts",
      "src/shared/param-constraints.ts",
      "src/shared/filters.ts",
      "src/shared/reference-inputs.ts",
      "src/shared/media.ts",
      "src/shared/protocol-templates.ts",
      "src/shared/http-template.ts",
      "src/shared/model-contracts.ts",
      "src/shared/local-adapter.ts",
      "src/shared/style-schema.ts",
      "src/shared/style-prompt.ts",
      "src/shared/prompt-preset.ts",
      "src/shared/outpaint.ts"
    ]
  },
  {
    "doc": "docs/code-map/03-clip-studio.md",
    "dirs": [
      "src/main/timeline",
      "src/renderer/src/studio"
    ],
    "files": [
      "src/renderer/src/stores/timeline.ts",
      "src/renderer/src/stores/studio.ts",
      "src/shared/timeline-commands.ts",
      "src/shared/timeline-edit.ts",
      "src/shared/timeline-history.ts",
      "src/shared/timeline-keyframes.ts",
      "src/shared/timeline-layout.ts",
      "src/shared/timeline-schema.ts",
      "src/shared/timeline-snap.ts",
      "src/shared/timeline-tools.ts",
      "src/shared/timeline-transition.ts",
      "src/shared/subtitles.ts",
      "src/shared/subtitle-presets.ts",
      "src/shared/audio-fx.ts",
      "src/shared/sound-schema.ts"
    ]
  },
  {
    "doc": "docs/code-map/04-director-stage.md",
    "dirs": [
      "src/main/stage",
      "src/main/scene",
      "src/renderer/src/stage",
      "src/shared/previs"
    ],
    "files": [
      "src/shared/stage-schema.ts",
      "src/shared/stage-commands.ts",
      "src/shared/stage-preview.ts",
      "src/shared/stage-shot-intent.ts",
      "src/shared/stage-timeline.ts",
      "src/shared/stage-program.ts",
      "src/shared/stage-lighting.ts",
      "src/shared/stage-motions.ts",
      "src/shared/stage-camera-moves.ts",
      "src/shared/stage-auto-coverage.ts",
      "src/shared/stage-dialogue.ts",
      "src/shared/stage-shot-list.ts",
      "src/shared/scene-analyze.ts",
      "src/shared/scene-calibrate.ts",
      "src/shared/scene-draft.ts",
      "src/shared/scene-object-presets.ts",
      "src/shared/stage-from-scene-build.ts",
      "src/shared/stage-previs-reference.ts",
      "src/shared/stage-paths.ts",
      "src/renderer/src/stage/stage-weather.ts"
    ]
  },
  {
    "doc": "docs/code-map/05-film-study.md",
    "dirs": [
      "src/main/film-study"
    ],
    "files": [
      "src/shared/film-study.ts",
      "src/shared/film-study-v2.ts",
      "src/renderer/src/stores/film-study.ts"
    ]
  },
  {
    "doc": "docs/code-map/06-agent.md",
    "dirs": [
      "src/main/agent",
      "src/main/mcp",
      "src/renderer/src/agent",
      "src/renderer/src/mcp"
    ],
    "files": [
      "src/shared/agent.ts",
      "src/shared/agent-proposal.ts",
      "src/shared/agent-tools.ts",
      "src/shared/agent-commands.ts",
      "src/shared/capabilities.ts",
      "src/shared/skills.ts",
      "src/shared/mcp-command.ts",
      "src/shared/stage-snapshot.ts"
    ]
  },
  {
    "doc": "docs/code-map/07-storage-ipc.md",
    "dirs": [
      "src/main/ipc",
      "src/main/project",
      "src/main/settings",
      "src/main/library",
      "src/main/export",
      "src/main/security",
      "src/main/update",
      "src/main/components",
      "src/main/types",
      "src/main/workflows",
      "src/main/tray",
      "src/preload"
    ],
    "files": [
      "src/main/index.ts",
      "src/main/window.ts",
      "src/main/menu.ts",
      "src/main/logger.ts",
      "src/main/protocol.ts",
      "src/renderer/src/stores/project.ts",
      "src/renderer/src/stores/settings.ts",
      "src/renderer/src/stores/update.ts",
      "src/renderer/src/stores/preferences.ts",
      "src/renderer/src/stores/library.ts",
      "src/renderer/src/stores/depth-tasks.ts",
      "src/renderer/src/stores/components.ts",
      "src/shared/ipc-contract.ts",
      "src/shared/project-schema.ts",
      "src/shared/project-templates.ts",
      "src/shared/preferences.ts",
      "src/shared/library-schema.ts",
      "src/shared/library-migration.ts",
      "src/shared/workflow-schema.ts",
      "src/shared/asset-schema.ts",
      "src/shared/models-file.ts",
      "src/shared/update.ts",
      "src/shared/template-vars.ts"
    ]
  },
  {
    "doc": "docs/code-map/10-ui.md",
    "dirs": [
      "src/renderer/src/components",
      "src/renderer/src/panels",
      "src/renderer/src/styles",
      "src/renderer/src/theme",
      "src/renderer/src/lib",
      "src/renderer/src/shortcuts",
      "src/renderer/src/tray"
    ],
    "files": [
      "src/renderer/src/App.tsx",
      "src/renderer/src/main.tsx",
      "src/renderer/src/env.d.ts",
      "src/renderer/src/stores/ui.ts",
      "src/shared/shortcuts.ts",
      "src/shared/community.ts"
    ]
  }
]

const exemptPath = 'scripts/doc-sync-exempt.json'
let exempt = []
if (existsSync(join(root, exemptPath))) {
  const raw = JSON.parse(readFileSync(join(root, exemptPath), 'utf8'))
  exempt = raw.map((item) => (typeof item === 'string' ? item : item.path)).filter(Boolean)
}

let changed
try {
  changed = execFileSync('git', ['diff', '--name-only', base], { cwd: root, encoding: 'utf8' })
    .trim().split('\n').map((s) => s.trim().replace(/\\/g, '/')).filter(Boolean)
} catch (error) {
  console.error('[doc-sync] 无法获取 git diff（base=' + base + '）：' + error.message)
  process.exit(1)
}

const codeFiles = changed.filter((path) =>
  path.startsWith('src/') &&
  /\.(ts|tsx)$/.test(path) &&
  !path.includes('/__tests__/') &&
  !/\.test\.(ts|tsx)$/.test(path) &&
  !exempt.some((prefix) => path === prefix || path.startsWith(prefix + '/'))
)

const required = new Map()
for (const file of codeFiles) {
  for (const module of MODULES) {
    const hit =
      module.dirs.some((dir) => file === dir || file.startsWith(dir + '/')) ||
      module.files.includes(file)
    if (!hit) continue
    if (!required.has(module.doc)) required.set(module.doc, [])
    required.get(module.doc).push(file)
  }
}

const errors = []
function gitOutput(args) {
  try { return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim() } catch { return '' }
}
function verifiedDate(text) {
  return text.match(/最后核对[:：]\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? ''
}

for (const [doc, sources] of required) {
  if (!changed.includes(doc)) {
    errors.push(
      doc + ' 需要同步，因为以下文件被修改：\n' +
        sources.map((file) => '    - ' + file).join('\n')
    )
    continue
  }
  const beforeDate = verifiedDate(gitOutput(['show', `${base}:${doc}`]))
  const afterDate = verifiedDate(readFileSync(join(root, doc), 'utf8'))
  if (beforeDate && afterDate === beforeDate) {
    errors.push(
      doc + ' 仅出现在 diff 中，「最后核对」仍为 ' + afterDate + '，请实质更新文档后再提交'
    )
  }
}

if (errors.length) {
  console.error('[doc-sync] 检查失败（base=' + base + '）：')
  for (const error of errors) console.error('  - ' + error)
  console.error('')
  console.error('如确认文档无需改动，请在 ' + exemptPath + ' 登记该路径并写明理由。')
  process.exit(1)
}

console.log('[doc-sync] 通过：' + codeFiles.length + ' 个代码文件，' + required.size + ' 份模块文档均已同步（base=' + base + '）')
