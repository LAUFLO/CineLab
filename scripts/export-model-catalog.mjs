import { build } from 'esbuild'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const dir = mkdtempSync(join(tmpdir(), 'cinelab-export-catalog-'))
const outfile = join(dir, 'catalog.mjs')

try {
  await build({
    stdin: {
      contents: `
        export { MODEL_PRESETS } from './src/shared/provider-schema'
        export { PROTOCOL_TEMPLATES, MODEL_RULES } from './src/shared/protocol-templates'
        export { OFFICIAL_CONTRACTS } from './src/shared/model-contracts'
      `,
      resolveDir: root,
      loader: 'ts',
      sourcefile: 'export-model-catalog-entry.ts'
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile,
    logLevel: 'silent',
    plugins: [
      {
        name: 'decrypt-sources',
        setup(build) {
          build.onLoad({ filter: /\.ts$/ }, (args) => ({
            contents: readFileSync(args.path, 'utf8'),
            loader: 'ts'
          }))
        }
      }
    ]
  })

  const mod = await import(pathToFileURL(outfile).href)
  const outDir = join(root, 'src/shared/catalog')
  mkdirSync(outDir, { recursive: true })

  const writeJson = (name, value) => {
    writeFileSync(join(outDir, name), JSON.stringify(value, null, 2) + '\n', 'utf8')
  }

  writeJson('model-presets.json', mod.MODEL_PRESETS)
  writeJson('protocol-templates.json', mod.PROTOCOL_TEMPLATES)
  writeJson(
    'model-rules.json',
    mod.MODEL_RULES.map((rule) => ({
      match: { source: rule.match.source, flags: rule.match.flags },
      template: rule.template,
      ...(rule.overrides ? { overrides: rule.overrides } : {})
    }))
  )
  const contracts = {}
  for (const [key, value] of Object.entries(mod.OFFICIAL_CONTRACTS)) {
    contracts[key] = value
  }
  writeJson('model-contracts.json', contracts)
  writeJson('catalog-meta.json', {
    schemaVersion: 1,
    generatedAt: '2026-12-22',
    presetCount: mod.MODEL_PRESETS.length,
    templateCount: mod.PROTOCOL_TEMPLATES.length,
    ruleCount: mod.MODEL_RULES.length,
    contractCount: Object.keys(contracts).length
  })
  console.log(
    `[export-model-catalog] presets=${mod.MODEL_PRESETS.length} templates=${mod.PROTOCOL_TEMPLATES.length} rules=${mod.MODEL_RULES.length} contracts=${Object.keys(contracts).length}`
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
