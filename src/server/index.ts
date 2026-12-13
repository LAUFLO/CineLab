import { randomBytes } from 'node:crypto'
import { loadConfig } from './config'
import { createServer, type ServerContext } from './http'
import { attachCollabServer } from './ws'
import { backupDue } from './backup'
import { featureEnabled } from './features'
function startBackupScheduler(ctx: ServerContext): () => void {
  let running = false
  const tick = async (): Promise<void> => {
    if (running) return
    running = true
    try {
      const settings = await ctx.settings.get()
      if (!settings.backupEnabled) return
      const last = await ctx.backups.lastCreatedAt()
      if (!backupDue(last, settings.backupIntervalHours)) return
      const backup = await ctx.backups.create('scheduled', {
        offsite: featureEnabled('offsiteBackup') ? settings.offsite : undefined
      })
      const removed = await ctx.backups.prune(settings.backupRetention)
      await ctx.audit
        .append({
          userId: 'system',
          action: 'admin.backup_scheduled',
          detail: `${backup.id} pruned=${removed}`
        })
        .catch(() => undefined)
      console.log(
        `[cinelab-server] backup created: ${backup.id} (${backup.bytes} bytes, pruned ${removed})`
      )
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      await ctx.audit
        .append({
          userId: 'system',
          action: 'admin.backup_failed',
          detail: detail.slice(0, 500)
        })
        .catch(() => undefined)
      console.error('[cinelab-server] scheduled backup failed', error)
    } finally {
      running = false
    }
  }
  const timer = setInterval(() => void tick(), 60_000)
  timer.unref?.()
  setTimeout(() => void tick(), 10_000).unref?.()
  return () => clearInterval(timer)
}

async function main(): Promise<void> {
  const config = loadConfig()
  const { server, ctx } = createServer(config)
  const collab = attachCollabServer(server, ctx)
  const stopBackupScheduler = startBackupScheduler(ctx)
  const leaseSweep = setInterval(() => {
    for (const lease of ctx.leases.sweep()) {
      ctx.broadcastProject?.(lease.projectId, {
        type: 'lease_updated',
        lease: null
      })
    }
  }, 5000)
  leaseSweep.unref?.()

  const userCount = await ctx.users.count()
  const adminPassword =
    config.adminPassword ?? (userCount === 0 ? randomBytes(9).toString('base64url') : undefined)
  const admin = await ctx.users.ensureAdmin(
    config.adminName,
    adminPassword ?? randomBytes(12).toString('base64url')
  )
  const inviteCode = await ctx.invites.load()
  await ctx.projects.scan(admin.id)
  await ctx.library.scan()

  server.listen(config.port, config.host, () => {
    const scheme = config.tlsCertFile && config.tlsKeyFile ? 'https' : 'http'
    const address = `${scheme}://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}`
    console.log(`[cinelab-server] v${config.version} listening on ${config.host}:${config.port} (${scheme.toUpperCase()})`)
    console.log(`[cinelab-server] admin: ${address}/admin`)
    console.log(`[cinelab-server] projects: ${ctx.projects.projectsRoot}`)
    console.log(`[cinelab-server] admin user: ${admin.name}`)
    if (adminPassword) {
      console.log(`[cinelab-server] initial admin password: ${adminPassword}`)
    }
    console.log(`[cinelab-server] invite code: ${inviteCode}`)
  })

  const shutdown = (): void => {
    stopBackupScheduler()
    clearInterval(leaseSweep)
    collab.close()
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3000)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

void main().catch((error) => {
  console.error('[cinelab-server] failed to start', error)
  process.exit(1)
})
