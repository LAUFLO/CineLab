import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import { dirname, join } from 'node:path'
import { getActiveRemote } from './active'
import * as teamClient from './client'
import { ensureAssetsLocal } from './asset-sync'

const KIND_DIRS: Record<teamClient.TeamDocKind, string> = {
  timelines: 'timelines',
  stages: 'stages',
  study: 'study'
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/

function assertDocId(id: string): string {
  if (!ID_PATTERN.test(id)) throw new Error(`invalid doc id: ${id}`)
  return id
}

async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  const tmp = `${file}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  await fs.mkdir(dirname(file), { recursive: true })
  await fs.writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  try {
    await fs.rename(tmp, file)
  } catch {
    await fs.rm(file, { force: true })
    await fs.rename(tmp, file)
  }
}

function projectionFile(
  root: string,
  kind: teamClient.TeamDocKind,
  docId: string
): string {
  return join(root, KIND_DIRS[kind], `${assertDocId(docId)}.json`)
}

/**
 * 本地文件操作前：远程时把服务器文档写进投影目录（保持本地 storage 约定），
 * 并把文档引用的资产补下载齐全；本地项目直过。返回可传给本地操作的根目录。
 */
export async function materializeDoc(
  root: string,
  kind: teamClient.TeamDocKind,
  docId: string
): Promise<string> {
  const remote = getActiveRemote()
  if (!remote) return root
  const doc = await teamClient.loadDoc(
    remote.baseUrl,
    remote.token,
    remote.projectId,
    kind,
    docId
  )
  if (doc !== null && doc !== undefined) {
    await writeJsonAtomic(projectionFile(root, kind, docId), doc)
    void ensureAssetsLocal(doc)
  }
  return root
}

/** 本地文件操作后：远程时把投影目录中的文档回传服务器（文件不存在视为已删除）。 */
export async function pushDoc(
  root: string,
  kind: teamClient.TeamDocKind,
  docId: string
): Promise<void> {
  const remote = getActiveRemote()
  if (!remote) return
  const file = projectionFile(root, kind, docId)
  let raw: string
  try {
    raw = await fs.readFile(file, 'utf8')
  } catch {
    await teamClient.deleteDoc(
      remote.baseUrl,
      remote.token,
      remote.projectId,
      kind,
      docId
    )
    return
  }
  await teamClient.saveDoc(
    remote.baseUrl,
    remote.token,
    remote.projectId,
    kind,
    docId,
    JSON.parse(raw) as unknown
  )
}

/** 远程本地操作新建文档后把文档对象直接回传（create 场景）。 */
export async function pushCreatedDoc(
  kind: teamClient.TeamDocKind,
  docId: string,
  doc: unknown
): Promise<void> {
  const remote = getActiveRemote()
  if (!remote) return
  await teamClient.saveDoc(
    remote.baseUrl,
    remote.token,
    remote.projectId,
    kind,
    docId,
    doc
  )
}

/** 远程时删除服务器文档并同步清理投影文件。 */
export async function deleteRemoteDoc(
  root: string,
  kind: teamClient.TeamDocKind,
  docId: string
): Promise<void> {
  const remote = getActiveRemote()
  await fs.rm(projectionFile(root, kind, docId), { force: true })
  if (!remote) return
  await teamClient.deleteDoc(
    remote.baseUrl,
    remote.token,
    remote.projectId,
    kind,
    docId
  )
}
