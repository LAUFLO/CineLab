import { build } from 'esbuild'
import { build as viteBuild } from 'vite'
import { resolve } from 'node:path'

if (process.env.CINELAB_SKIP_ADMIN_BUILD !== '1') {
  await viteBuild({
    configFile: resolve('vite.admin.config.ts'),
    logLevel: 'info'
  })
}

await build({
  entryPoints: [resolve('src/server/index.ts')],
  outfile: resolve('out/server/index.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  sourcemap: true,
  alias: {
    '@shared': resolve('src/shared')
  },
  logLevel: 'info'
})
