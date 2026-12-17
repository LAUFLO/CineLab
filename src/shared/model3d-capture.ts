/** 3D 节点截图背景：固定三态，不随主题漂移；旧项目遗留值 surface 读取时按 dark 处理。 */
export type Model3dCaptureBg = 'transparent' | 'white' | 'dark'

export const MODEL3D_CAPTURE_BG_DEFAULT: Model3dCaptureBg = 'white'

export const MODEL3D_CAPTURE_BG_COLORS: Record<
  Exclude<Model3dCaptureBg, 'transparent'>,
  string
> = {
  white: '#ffffff',
  dark: '#161618'
}

export function normalizeModel3dCaptureBg(value: unknown): Model3dCaptureBg {
  if (value === 'transparent') return 'transparent'
  if (value === 'dark' || value === 'surface') return 'dark'
  return MODEL3D_CAPTURE_BG_DEFAULT
}

export function isModel3dCaptureBg(value: unknown): value is Model3dCaptureBg {
  return value === 'transparent' || value === 'white' || value === 'dark'
}
