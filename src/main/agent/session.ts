import { getCurrentProjectRoot } from '../project/manager'

export function requireProjectRoot(): string {
  const root = getCurrentProjectRoot()
  if (!root) throw new Error('当前没有打开的项目')
  return root
}
