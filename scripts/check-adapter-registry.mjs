import { build } from 'esbuild'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const dir = mkdtempSync(join(tmpdir(), 'cinelab-adapter-registry-'))
const outfile = join(dir, 'check.mjs')

try {
  // 企业透明加密环境：由 Node 明文通道读取源码后交给 esbuild 打包。
  await build({
    stdin: {
      contents: `
        export { MODEL_PRESETS, findModelPreset } from './src/shared/provider-schema'
        export { PROTOCOL_TEMPLATES, MODEL_RULES } from './src/shared/protocol-templates'
        export {
          ADAPTER_DEFINITIONS,
          BUILTIN_ADAPTER_IDS,
          ADAPTER_CAPABILITIES,
          isBuiltinAdapter
        } from './src/shared/adapter-registry'
        export { OFFICIAL_CONTRACTS } from './src/shared/model-contracts'
        export { resolveAdapter } from './src/shared/capabilities'
      `,
      resolveDir: root,
      loader: 'ts',
      sourcefile: 'check-adapter-registry-entry.ts'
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
  const errors = []

  const registered = new Set(Object.keys(mod.ADAPTER_DEFINITIONS))
  if (registered.size === 0) errors.push('适配器注册表为空')

  for (const id of mod.BUILTIN_ADAPTER_IDS) {
    const definition = mod.ADAPTER_DEFINITIONS[id]
    if (!definition) {
      errors.push(`注册表缺少适配器定义：${id}`)
      continue
    }
    if (!mod.ADAPTER_CAPABILITIES[id]) {
      errors.push(`能力表缺少适配器：${id}`)
    }
    if (!mod.OFFICIAL_CONTRACTS[id]) {
      errors.push(`契约表缺少适配器：${id}`)
    }
  }

  for (const id of Object.keys(mod.OFFICIAL_CONTRACTS)) {
    if (!registered.has(id)) {
      errors.push(`存在未注册的契约：${id}`)
    }
  }

  for (const preset of mod.MODEL_PRESETS) {
    const adapter = mod.resolveAdapter(preset)
    if (!mod.isBuiltinAdapter(adapter) && !adapter.startsWith('local:')) {
      errors.push(`预设 ${preset.id} 引用了未注册的适配器：${adapter}`)
    }
  }

  for (const template of mod.PROTOCOL_TEMPLATES) {
    const adapter = template.adapter
    if (adapter && !mod.isBuiltinAdapter(adapter)) {
      errors.push(`协议模板 ${template.id} 引用了未注册的适配器：${adapter}`)
    }
  }

  for (const rule of mod.MODEL_RULES) {
    const exists = mod.PROTOCOL_TEMPLATES.some(
      (template) => template.id === rule.template
    )
    if (!exists) {
      errors.push(`模型规则 /${rule.match.source}/ 引用了不存在的模板：${rule.template}`)
    }
  }

  // 目录 JSON 与 meta 计数校验
  const meta = JSON.parse(
    readFileSync(join(root, 'src/shared/catalog/catalog-meta.json'), 'utf8')
  )
  const presetIds = new Set(mod.MODEL_PRESETS.map((item) => item.id))
  const templateIds = new Set(mod.PROTOCOL_TEMPLATES.map((item) => item.id))
  if (presetIds.size !== mod.MODEL_PRESETS.length) {
    errors.push('model-presets.json 存在重复 id')
  }
  if (templateIds.size !== mod.PROTOCOL_TEMPLATES.length) {
    errors.push('protocol-templates.json 存在重复 id')
  }
  if (meta.presetCount !== mod.MODEL_PRESETS.length) {
    errors.push(`catalog-meta.presetCount=${meta.presetCount} 与实际 ${mod.MODEL_PRESETS.length} 不一致`)
  }
  if (meta.templateCount !== mod.PROTOCOL_TEMPLATES.length) {
    errors.push(`catalog-meta.templateCount=${meta.templateCount} 与实际 ${mod.PROTOCOL_TEMPLATES.length} 不一致`)
  }
  if (meta.ruleCount !== mod.MODEL_RULES.length) {
    errors.push(`catalog-meta.ruleCount=${meta.ruleCount} 与实际 ${mod.MODEL_RULES.length} 不一致`)
  }
  if (meta.contractCount !== Object.keys(mod.OFFICIAL_CONTRACTS).length) {
    errors.push(
      `catalog-meta.contractCount=${meta.contractCount} 与实际 ${Object.keys(mod.OFFICIAL_CONTRACTS).length} 不一致`
    )
  }
  if (meta.schemaVersion !== 1) {
    errors.push(`catalog-meta.schemaVersion 必须是 1`)
  }

  if (errors.length > 0) {
    console.error(`[check-adapter-registry] 失败（${errors.length} 项）：`)
    for (const error of errors) console.error(`- ${error}`)
    process.exitCode = 1
  } else {
    console.log(
      `[check-adapter-registry] 通过：${registered.size} 个适配器，${mod.MODEL_PRESETS.length} 个预设，${mod.PROTOCOL_TEMPLATES.length} 个协议模板，${mod.MODEL_RULES.length} 条模型规则，${Object.keys(mod.OFFICIAL_CONTRACTS).length} 个契约`
    )
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
