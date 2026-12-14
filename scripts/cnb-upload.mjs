import { readFileSync } from 'node:fs'

export const DEFAULT_API = 'https://api.cnb.cool'
export const DEFAULT_REPO = 'LAUFLO/CineLab'

/**
 * CNB Release 附件的三段式上传客户端：
 * 申请上传地址 -> PUT 到预签名 URL -> 调用 verify_url 确认。
 * 应用发版与组件镜像共用这一份实现，避免两处协议漂移。
 */
export function createCnbClient(options = {}) {
  const token = options.token ?? process.env.CNB_TOKEN ?? ''
  const repo = options.repo ?? DEFAULT_REPO
  const api = options.api ?? process.env.CNB_API_ENDPOINT ?? DEFAULT_API

  async function request(path, init = {}) {
    const res = await fetch(api + path, {
      ...init,
      headers: {
        Accept: 'application/vnd.cnb.api+json',
        Authorization: 'Bearer ' + token,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {})
      }
    })
    const text = await res.text()
    if (!res.ok) {
      const error = new Error(
        (init.method ?? 'GET') + ' ' + path + ' -> ' + res.status + ' ' + text
      )
      error.status = res.status
      throw error
    }
    return text ? JSON.parse(text) : null
  }

  async function findRelease(tag) {
    try {
      return await request(
        '/' + repo + '/-/releases/tags/' + encodeURIComponent(tag)
      )
    } catch (error) {
      if (error.status === 404) return null
      throw error
    }
  }

  async function getRelease(releaseId) {
    return request('/' + repo + '/-/releases/' + releaseId)
  }

  async function createRelease(tag, options = {}) {
    return request('/' + repo + '/-/releases', {
      method: 'POST',
      body: JSON.stringify({
        tag_name: tag,
        target_commitish: options.target ?? tag,
        name: options.name ?? 'CineLab ' + tag,
        body: options.body ?? '',
        draft: true,
        prerelease: options.prerelease ?? false,
        make_latest: options.makeLatest ? 'true' : 'false'
      })
    })
  }

  async function uploadBuffer(releaseId, name, buffer) {
    // 必须以实际字节数声明 size：Windows 上 statSync 的目录元数据可能陈旧，
    // 曾出现 statSync=4568 而 readFileSync=472，导致服务端 file size not match。
    const size = buffer.length
    const url = await request(
      '/' + repo + '/-/releases/' + releaseId + '/asset-upload-url',
      {
        method: 'POST',
        body: JSON.stringify({
          asset_name: name,
          overwrite: true,
          size,
          ttl: 0
        })
      }
    )

    const put = await fetch(url.upload_url, { method: 'PUT', body: buffer })
    if (!put.ok) {
      throw new Error(
        'PUT ' + name + ' -> ' + put.status + ' ' + (await put.text())
      )
    }

    const confirm = await fetch(url.verify_url, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.cnb.api+json',
        Authorization: 'Bearer ' + token
      }
    })
    if (!confirm.ok) {
      throw new Error(
        'confirm ' +
          name +
          ' -> ' +
          confirm.status +
          ' ' +
          (await confirm.text())
      )
    }
    return size
  }

  async function uploadFile(releaseId, filePath, name) {
    return uploadBuffer(releaseId, name, readFileSync(filePath))
  }

  /** makeLatest 只对应用发版传 true；组件镜像必须省略，避免抢走 latest 指针。 */
  async function publishRelease(releaseId, options = {}) {
    const body = { draft: false }
    if (options.makeLatest) body.make_latest = 'true'
    return request('/' + repo + '/-/releases/' + releaseId, {
      method: 'PATCH',
      body: JSON.stringify(body)
    })
  }

  async function listReleases(pageSize = 100) {
    const payload = await request(
      '/' + repo + '/-/releases?page=1&page_size=' + pageSize
    )
    return Array.isArray(payload) ? payload : (payload?.data ?? [])
  }

  async function deleteRelease(releaseId) {
    return request('/' + repo + '/-/releases/' + releaseId, {
      method: 'DELETE'
    })
  }

  return {
    repo,
    request,
    findRelease,
    getRelease,
    createRelease,
    uploadBuffer,
    uploadFile,
    publishRelease,
    listReleases,
    deleteRelease
  }
}
