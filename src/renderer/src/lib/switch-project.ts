import i18n from '../i18n'
import { useProjectStore } from '../stores/project'
import { useTeamStore } from '../stores/team'
import { useUIStore } from '../stores/ui'

const ft = i18n.getFixedT(null, 'common') as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

export type SwitchProjectTarget =
  | { kind: 'local'; path: string }
  | { kind: 'team'; serverId: string; projectId: string }

let switching = false

/**
 * 统一项目切换入口。
 *
 * 顺序：保存/冲突检查（closeProject 内部完成）→ 释放租约、断开实时连接
 * → 关闭当前项目 → 打开目标项目。失败时保留可回滚的当前状态。
 */
export async function switchProject(
  target: SwitchProjectTarget
): Promise<boolean> {
  if (switching) return false
  switching = true
  const project = useProjectStore.getState()
  const current = project.remote
  try {
    if (target.kind === 'local' && project.path === target.path) {
      return true
    }
    if (
      target.kind === 'team' &&
      current?.serverId === target.serverId &&
      current.projectId === target.projectId
    ) {
      return true
    }

    if (project.phase === 'ready') {
      if (project.conflict) {
        useUIStore
          .getState()
          .showToast(
            String(project.error ?? ft('projectCenter.switchConflict')),
            'error'
          )
        return false
      }
      await project.closeProject()
      if (useProjectStore.getState().phase !== 'welcome') return false
      useUIStore.getState().closeProjectCenter()
    }

    if (target.kind === 'local') {
      await useProjectStore.getState().openPath(target.path)
      const next = useProjectStore.getState()
      if (next.phase !== 'ready' || next.path !== target.path) {
        useUIStore
          .getState()
          .showToast(next.error ?? ft('projectCenter.openFailed'), 'error')
        return false
      }
      return true
    }

    const team = useTeamStore.getState()
    if (
      team.activeServerId !== target.serverId ||
      !team.user
    ) {
      await team.setActive(target.serverId)
    }
    if (!useTeamStore.getState().user) {
      useUIStore.getState().showToast(ft('projectCenter.signInFirst'), 'error')
      return false
    }
    await useTeamStore
      .getState()
      .openProject(target.projectId, target.serverId)
    const next = useProjectStore.getState()
    if (
      next.remote?.serverId !== target.serverId ||
      next.remote.projectId !== target.projectId
    ) {
      useUIStore
        .getState()
        .showToast(
          useTeamStore.getState().error ?? ft('projectCenter.openTeamFailed'),
          'error'
        )
      return false
    }
    return true
  } catch (error) {
    useUIStore.getState().showToast(
      ft('projectCenter.switchFailed', {
        message: error instanceof Error ? error.message : String(error)
      }),
      'error'
    )
    return false
  } finally {
    switching = false
  }
}
