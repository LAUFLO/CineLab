const SEARCH_HISTORY_KEY = 'cinelab.node-search-history.v1'
const SEARCH_HISTORY_LIMIT = 12

// 定位历史只存节点 id（最近的在前），跨项目残留由渲染时按存在性过滤
// localStorage 不可用时静默降级为空历史，不影响搜索本身
function readSearchHistory(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .slice(0, SEARCH_HISTORY_LIMIT)
  } catch {
    return []
  }
}

function recordSearchPick(nodeId: string): void {
  if (typeof window === 'undefined') return
  try {
    const history = readSearchHistory().filter((id) => id !== nodeId)
    window.localStorage.setItem(
      SEARCH_HISTORY_KEY,
      JSON.stringify([nodeId, ...history].slice(0, SEARCH_HISTORY_LIMIT))
    )
  } catch {
    // localStorage 不可用时静默降级，不影响定位本身
  }
}

export { readSearchHistory, recordSearchPick }
