import type { ModelDef } from '@shared/provider-schema'
import type { Model3dViewRole } from '@shared/generation'

export const MODEL3D_VIEW_ROLES: Model3dViewRole[] = [
  'front',
  'back',
  'left',
  'right',
  'top',
  'bottom'
]

/** 未显式指定视角时的默认分配顺序（与 Hitem3D 位图顺序 前/后/左/右 对齐） */
export const MODEL3D_DEFAULT_VIEW_ORDER: Model3dViewRole[] = [
  'front',
  'back',
  'left',
  'right',
  'top',
  'bottom'
]

export const MODEL3D_VIEW_LABEL_KEY: Record<Model3dViewRole, string> = {
  front: 'model3d.viewFront',
  back: 'model3d.viewBack',
  left: 'model3d.viewLeft',
  right: 'model3d.viewRight',
  top: 'model3d.viewTop',
  bottom: 'model3d.viewBottom'
}

export function defaultModel3dViewRole(index: number): Model3dViewRole {
  return MODEL3D_DEFAULT_VIEW_ORDER[index] ?? 'front'
}

export function supportsModel3dViewRoles(model: ModelDef | undefined): boolean {
  if (!model) return false
  if (model.adapter === 'tripo-3d' || model.adapter === 'meshy-3d') return true
  return model.id === 'hitem3d-2-0'
}

export function allowedModel3dViewRoles(
  model: ModelDef | undefined
): Model3dViewRole[] {
  if (!model) return MODEL3D_VIEW_ROLES
  if (model.id === 'hitem3d-2-0') return ['front', 'back', 'left', 'right']
  if (model.adapter === 'tripo-3d') return ['front', 'left', 'back', 'right']
  if (model.adapter === 'meshy-3d') {
    return model.remoteModel === 'meshy-7.5'
      ? MODEL3D_VIEW_ROLES
      : ['front', 'left', 'back', 'right']
  }
  return MODEL3D_VIEW_ROLES
}

/** 当前模型允许集合内解析出的有效视角：已保存值合法则沿用，否则按图片顺序回退默认视角。 */
export function effectiveModel3dViewRole(
  model: ModelDef | undefined,
  path: string,
  index: number,
  views: Record<string, Model3dViewRole> | undefined
): Model3dViewRole {
  const allowed = allowedModel3dViewRoles(model)
  const stored = views?.[path]
  if (stored && allowed.includes(stored)) return stored
  const fallback = defaultModel3dViewRole(index)
  return allowed.includes(fallback) ? fallback : (allowed[0] ?? 'front')
}

/** 按图片顺序生成规范化视角表，用于槽位显示、提交与校验保持一致。 */
export function normalizeModel3dRefViews(
  model: ModelDef | undefined,
  imagePaths: string[],
  views: Record<string, Model3dViewRole> | undefined
): Record<string, Model3dViewRole> {
  const normalized: Record<string, Model3dViewRole> = {}
  imagePaths.forEach((path, index) => {
    normalized[path] = effectiveModel3dViewRole(model, path, index, views)
  })
  return normalized
}
