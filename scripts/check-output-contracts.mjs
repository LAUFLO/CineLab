import { build } from 'esbuild'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const dir = mkdtempSync(join(tmpdir(), 'cinelab-output-contracts-'))
const outfile = join(dir, 'check.mjs')

try {
  // 企业透明加密环境下 esbuild 读到的是密文；先用 Node 解密再交给 esbuild。
  const contents = readFileSync(
    join(root, 'scripts/check-output-contracts.impl.ts'),
    'utf8'
  )
  await build({
    stdin: {
      contents,
      resolveDir: join(root, 'scripts'),
      sourcefile: 'check-output-contracts.impl.ts',
      loader: 'ts'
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

  const { checkOutputContracts } = await import(pathToFileURL(outfile).href)
  const errors = checkOutputContracts()

  if (errors.length > 0) {
    console.error(`[check-output-contracts] 失败：${errors.length} 项`)
    for (const error of errors) console.error(`- ${error}`)
    process.exitCode = 1
  } else {
    console.log('[check-output-contracts] 通过：内置模型均有可解析契约、几何参数带 role、适配器读取全部参数')
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
