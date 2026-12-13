import { detachWorkspace } from './asset-sync'

export interface ActiveRemoteProject {
  serverId: string
  baseUrl: string
  token: string
  projectId: string
}

let active: ActiveRemoteProject | null = null

export function setActiveRemote(value: ActiveRemoteProject): void {
  active = value
}

export function getActiveRemote(): ActiveRemoteProject | null {
  return active
}

export function clearActiveRemote(): void {
  active = null
  // 切到本地项目/关闭项目时同步停掉资产回传泵，避免在本地项目里继续上传
  detachWorkspace()
}
