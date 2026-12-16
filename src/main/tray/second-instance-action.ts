export type SecondInstanceAction = 'restore' | 'create' | 'ignore'

/**
 * 再次启动（任务栏/桌面图标点击）时的动作决策：
 * - 无已有窗口：忽略（主实例仍在启动中，稍后会创建自己的窗口）
 * - 允许多开：同进程新建窗口
 * - 默认单实例：唤醒已有窗口
 */
export function decideSecondInstanceAction(input: {
  allowMultipleInstances: boolean
  windowCount: number
}): SecondInstanceAction {
  if (input.windowCount <= 0) return 'ignore'
  return input.allowMultipleInstances ? 'create' : 'restore'
}
