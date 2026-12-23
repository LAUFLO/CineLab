import { spawnSync } from 'node:child_process'

const steps = [
  ['lint', ['lint']],
  ['typecheck', ['typecheck']],
  ['test', ['test']],
  ['check:encryption', ['check:encryption']],
  ['check:sensitive-paths', ['check:sensitive-paths']],
  ['check:docs', ['check:docs']],
  ['check:doc-sync', ['check:doc-sync']],
  ['check:dead-code', ['check:dead-code', '--strict']],
  ['check:interaction', ['check:interaction', '--strict']],
  ['check:ui', ['check:ui']]
]

const started = Date.now()

for (const [name, args] of steps) {
  console.log(`\n[verify:ci] ${name}`)
  const result = spawnSync(`corepack pnpm ${args.join(' ')}`, {
    stdio: 'inherit',
    shell: true
  })
  if (result.status !== 0) {
    console.error(`\n[verify:ci] ${name} 失败，已停止`)
    process.exit(result.status ?? 1)
  }
}

console.log(
  `\n[verify:ci] 全部通过（${Math.round((Date.now() - started) / 1000)}s）`
)
