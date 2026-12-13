import { app, safeStorage } from 'electron'
import { promises as fs } from 'node:fs'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import type {
  ServerConfig,
  ServerSession,
  ServerUser
} from '@shared/team-schema'

interface ServersFile {
  version: 1
  servers: ServerConfig[]
}

interface TokensFile {
  version: 1
  tokens: Record<string, { token: string; user: ServerUser }>
}

function serversFile(): string {
  return join(app.getPath('userData'), 'servers.json')
}

function tokensFile(): string {
  return join(app.getPath('userData'), 'server-tokens.json')
}

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as unknown
  } catch {
    return null
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(dirname(file), { recursive: true })
  const temp = `${file}.tmp`
  await fs.writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await fs.rename(temp, file)
}

function encryptToken(token: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    return safeStorage.encryptString(token).toString('base64')
  }
  return Buffer.from(token, 'utf8').toString('base64')
}

function decryptToken(value: string): string {
  const buffer = Buffer.from(value, 'base64')
  if (safeStorage.isEncryptionAvailable()) {
    try {
      return safeStorage.decryptString(buffer)
    } catch {
      return ''
    }
  }
  return buffer.toString('utf8')
}

export async function listServers(): Promise<ServerConfig[]> {
  const raw = (await readJson(serversFile())) as ServersFile | null
  if (!raw || !Array.isArray(raw.servers)) return []
  return raw.servers.filter(
    (server) =>
      server &&
      typeof server.id === 'string' &&
      typeof server.name === 'string' &&
      typeof server.url === 'string'
  )
}

export async function addServer(input: {
  name: string
  url: string
}): Promise<ServerConfig> {
  const servers = await listServers()
  const url = input.url.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('invalid_url')
  }
  const existing = servers.find((server) => server.url === url)
  if (existing) return existing

  const server: ServerConfig = {
    id: `server_${randomUUID()}`,
    name: input.name.trim() || url,
    url,
    createdAt: new Date().toISOString()
  }
  await writeJson(serversFile(), {
    version: 1,
    servers: [...servers, server]
  } satisfies ServersFile)
  return server
}

export async function removeServer(id: string): Promise<void> {
  const servers = await listServers()
  await writeJson(serversFile(), {
    version: 1,
    servers: servers.filter((server) => server.id !== id)
  } satisfies ServersFile)
  await clearSession(id)
}

export async function getServer(id: string): Promise<ServerConfig | null> {
  return (await listServers()).find((server) => server.id === id) ?? null
}

export async function touchServer(id: string): Promise<void> {
  const servers = await listServers()
  const next = servers.map((server) =>
    server.id === id
      ? { ...server, lastConnectedAt: new Date().toISOString() }
      : server
  )
  await writeJson(serversFile(), { version: 1, servers: next } satisfies ServersFile)
}

async function readTokens(): Promise<TokensFile> {
  const raw = (await readJson(tokensFile())) as TokensFile | null
  if (!raw || typeof raw.tokens !== 'object' || !raw.tokens) {
    return { version: 1, tokens: {} }
  }
  return raw
}

export async function saveSession(
  serverId: string,
  token: string,
  user: ServerUser
): Promise<void> {
  const data = await readTokens()
  data.tokens[serverId] = { token: encryptToken(token), user }
  await writeJson(tokensFile(), data)
  await touchServer(serverId)
}

export async function getSession(
  serverId: string
): Promise<ServerSession | null> {
  const data = await readTokens()
  const entry = data.tokens[serverId]
  if (!entry) return null
  const token = decryptToken(entry.token)
  if (!token) return null
  return { serverId, token, user: entry.user }
}

export async function clearSession(serverId: string): Promise<void> {
  const data = await readTokens()
  if (!data.tokens[serverId]) return
  delete data.tokens[serverId]
  await writeJson(tokensFile(), data)
}
