import { build } from 'esbuild'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const args = process.argv.slice(2)
const example = args.includes('--example')
const explicitFile = args.find((arg) => !arg.startsWith('--'))
const file = explicitFile ?? (example ? 'models.example.json' : 'models.json')

if (!existsSync(file)) {
  if (example || explicitFile) {
    console.error(`[models:check] 未找到 ${file}`)
    process.exit(1)
  }
  console.log(`[models:check] 未找到 ${file}，跳过`)
  process.exit(0)
}

const dir = mkdtempSync(join(tmpdir(), 'cinelab-models-check-'))
const outfile = join(dir, 'check.mjs')

try {
  // 企业透明加密环境：由 Node 明文通道读取源码后交给 esbuild 打包。
  await build({
    entryPoints: [join(root, 'src/shared/models-file-parse.ts')],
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

  let json
  try {
    json = JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if (file === 'models.json' && !explicitFile) {
      console.log(`[models:check] 未找到 ${file}，跳过`)
      process.exit(0)
    }
    console.error(`[models:check] ${file} JSON 解析失败：${String(error)}`)
    process.exit(1)
  }

  const { parseModelsFile } = await import(pathToFileURL(outfile).href)
  const parsed = parseModelsFile(json, file)

  if (parsed.errors.length > 0) {
    console.error(`[models:check] ${file} 校验失败：`)
    for (const error of parsed.errors) console.error(`- ${error}`)
    process.exit(1)
  }

  if (parsed.warnings.length > 0) {
    console.warn(`[models:check] ${file} 警告：`)
    for (const warning of parsed.warnings) console.warn(`- ${warning}`)
  }

  const providers = parsed.providers.length
  const models = parsed.providers.reduce(
    (total, provider) => total + provider.models.length,
    0
  )
  console.log(
    `[models:check] ${file} 格式正确：${providers} 个供应商，${models} 个模型`
  )
} finally {
  rmSync(dir, { recursive: true, force: true })
}
