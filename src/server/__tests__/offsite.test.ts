import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { promises as fs } from 'node:fs'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  getOffsite,
  listOffsite,
  offsiteStatus,
  putOffsite,
  type OffsiteConfig
} from '../offsite'
import { BackupStore } from '../backup'

let server: Server
let baseUrl = ''
const objects = new Map<string, Buffer>()
const requests: Array<{ method: string; url: string; auth: string }> = []

const config: OffsiteConfig = {
  enabled: true,
  endpoint: '',
  region: 'us-east-1',
  bucket: 'backups',
  prefix: 'cinelab',
  accessKeyEnv: 'TEST_S3_ACCESS_KEY',
  secretKeyEnv: 'TEST_S3_SECRET_KEY',
  pathStyle: true
}

beforeAll(async () => {
  process.env.TEST_S3_ACCESS_KEY = 'test-access'
  process.env.TEST_S3_SECRET_KEY = 'test-secret'
  server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    requests.push({
      method: req.method ?? '',
      url: `${url.pathname}${url.search}`,
      auth: String(req.headers.authorization ?? '')
    })
    if (req.method === 'PUT') {
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        objects.set(url.pathname, Buffer.concat(chunks))
        res.writeHead(200, { 'Content-Type': 'application/xml' })
        res.end('<ok/>')
      })
      return
    }
    if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
      const prefix = url.searchParams.get('prefix') ?? ''
      const items = [...objects.entries()]
        .filter(([path]) => path.includes(prefix))
        .map(
          ([path, bytes]) =>
            `<Contents><Key>${path.replace(
              '/backups/',
              ''
            )}</Key><Size>${bytes.length}</Size><LastModified>2026-12-09T00:00:00.000Z</LastModified></Contents>`
        )
        .join('')
      res.writeHead(200, { 'Content-Type': 'application/xml' })
      res.end(`<ListBucketResult>${items}</ListBucketResult>`)
      return
    }
    if (req.method === 'GET') {
      const bytes = objects.get(url.pathname)
      if (!bytes) {
        res.writeHead(404)
        res.end()
        return
      }
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': bytes.length
      })
      res.end(bytes)
      return
    }
    if (req.method === 'DELETE') {
      objects.delete(url.pathname)
      res.writeHead(204)
      res.end()
      return
    }
    res.writeHead(405)
    res.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  config.endpoint = baseUrl
})

afterAll(async () => {
  delete process.env.TEST_S3_ACCESS_KEY
  delete process.env.TEST_S3_SECRET_KEY
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe('offsite object storage', () => {
  it('reports readiness from settings and environment', () => {
    expect(offsiteStatus(config)).toEqual({ ready: true })
    expect(
      offsiteStatus({ ...config, secretKeyEnv: 'MISSING_SECRET_ENV' })
    ).toEqual({ ready: false, reason: 'credentials_missing' })
  })

  it('uploads, lists and downloads objects with signed requests', async () => {
    const bytes = Buffer.from('remote-backup-data')
    const uploaded = await putOffsite(config, 'backup-test-1', bytes)
    expect(uploaded.key).toBe('cinelab/backup-test-1.zip')
    expect(uploaded.bytes).toBe(bytes.length)
    expect(objects.get('/backups/cinelab/backup-test-1.zip')).toEqual(bytes)

    const listed = await listOffsite(config)
    expect(listed.map((item) => item.key)).toContain('cinelab/backup-test-1.zip')

    const fetched = await getOffsite(config, uploaded.key)
    expect(fetched).toEqual(bytes)

    expect(
      requests.some(
        (request) =>
          request.method === 'PUT' &&
          request.url.startsWith('/backups/cinelab/') &&
          request.auth.startsWith('AWS4-HMAC-SHA256')
      )
    ).toBe(true)
  })

  it('creates a local backup, uploads the zip, and restores it remotely', async () => {
    const root = await fs.mkdtemp(join(tmpdir(), 'cinelab-offsite-backup-'))
    try {
      const project = join(root, 'projects', 'Demo.cinelab')
      const projectFile = join(project, 'project.json')
      await fs.mkdir(project, { recursive: true })
      await fs.writeFile(projectFile, '{"name":"Offsite"}\n', 'utf8')

      const store = new BackupStore(root)
      const backup = await store.create('offsite-test', { offsite: config })
      expect(backup.offsiteKey).toBe(`cinelab/${backup.id}.zip`)
      expect(backup.offsiteError).toBeUndefined()
      expect(objects.has(`/backups/cinelab/${backup.id}.zip`)).toBe(true)

      await fs.writeFile(projectFile, '{"name":"Changed"}\n', 'utf8')
      const restored = await store.restoreOffsite(backup.offsiteKey!, config)
      expect(restored.restored).toBe(backup.id)
      expect(await fs.readFile(projectFile, 'utf8')).toContain('Offsite')
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})
