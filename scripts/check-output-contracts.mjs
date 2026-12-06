import { buildSync } from 'esbuild'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const dir = mkdtempSync(join(tmpdir(), 'cinelab-output-contracts-'))
const outfile = join(dir, 'check.mjs')

try {
  buildSync({
    entryPoints: [join(root, 'scripts/check-output-contracts.impl.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile,
    logLevel: 'silent'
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
