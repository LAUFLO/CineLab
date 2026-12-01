import { AppError } from '@shared/errors'
import { getCurrentProjectRoot } from '../project/manager'

export function requireProjectRoot(): string {
  const root = getCurrentProjectRoot()
  if (!root) throw new AppError('agent.projectNotOpen')
  return root
}
