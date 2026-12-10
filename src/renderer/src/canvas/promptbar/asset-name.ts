/**
 * 引用列表的名称来自画布节点标题或资产文件名。
 * 生成文件/导入文件可能是哈希名，直接显示会把整段随机串塞进下拉菜单；
 * 这里只负责识别“不可读”的名称，真正的回退文案由界面按类型提供。
 */
const HEX_HASH = /^[0-9a-f]{16,}$/i
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GENERATED_FILE =
  /^(?:image|video|audio|asset|file)[_-][a-z0-9]+(?:[_-][a-z0-9]+)*$/i
const LONG_RANDOM = /^[a-z0-9]{24,}$/i

export function isOpaqueAssetName(name: string | undefined): boolean {
  const value = name?.trim()
  if (!value) return true
  return (
    HEX_HASH.test(value) ||
    UUID.test(value) ||
    GENERATED_FILE.test(value) ||
    LONG_RANDOM.test(value)
  )
}

export function readableAssetName(
  name: string | undefined,
  fallback: string
): string {
  const value = name?.trim()
  return value && !isOpaqueAssetName(value) ? value : fallback
}
