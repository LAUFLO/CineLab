import { create } from 'zustand'
import type { LanguageCode } from '@shared/i18n'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  type CapabilityGroup,
  type Preferences
} from '@shared/preferences'
import type { ShortcutBinding } from '@shared/shortcuts'
import i18n, { changeRendererLanguage } from '../i18n'
import { useUIStore } from './ui'

interface PreferencesState {
  preferences: Preferences
  loaded: boolean
  load: () => Promise<void>
  save: (next: Preferences) => Promise<void>
  updateStartup: (patch: Partial<Preferences['startup']>) => Promise<void>
  updateProject: (patch: Partial<Preferences['project']>) => Promise<void>
  updateCanvas: (patch: Partial<Preferences['canvas']>) => Promise<void>
  updateGeneration: (patch: Partial<Preferences['generation']>) => Promise<void>
  updateUpdates: (patch: Partial<Preferences['updates']>) => Promise<void>
  updateStorage: (patch: Partial<Preferences['storage']>) => Promise<void>
  updateUi: (patch: Partial<Preferences['ui']>) => Promise<void>
  updateNetwork: (patch: Partial<Preferences['network']>) => Promise<void>
  updateMcp: (patch: Partial<Preferences['mcp']>) => Promise<void>
  setOperationPrompt: (key: string, prompt: string) => Promise<void>
  resetOperationPrompt: (key: string) => Promise<void>
  setShortcut: (actionId: string, binding: ShortcutBinding) => Promise<void>
  resetShortcut: (actionId: string) => Promise<void>
  resetAllShortcuts: () => Promise<void>
  setDefaultModel: (group: CapabilityGroup, key: string | null) => Promise<void>
  toggleSnap: () => Promise<void>
  toggleMinimap: () => Promise<void>
  toggleEdges: () => Promise<void>
  refresh: () => Promise<void>
  reset: () => Promise<void>
}

/** 串行写盘，避免快速切换多个开关时旧值覆盖新值 */
let saveChain: Promise<void> = Promise.resolve()

let systemReduceMotion = false

function applySideEffects(preferences: Preferences): void {
  document.documentElement.dataset.reduceMotion =
    preferences.canvas.reduceMotion || systemReduceMotion ? 'true' : 'false'
  useUIStore.setState({
    snapToGrid: preferences.canvas.snapToGrid,
    minimapVisible: preferences.canvas.minimapVisible,
    edgesVisible: preferences.canvas.edgesVisible
  })
  void window.api.app.setZoom(preferences.ui.scale / 100)

  // system 表示「跟随系统」，启动时已由主进程解析（含 CINELAB_LANGUAGE）；
  // 运行中不重新读 navigator.language，否则会覆盖强制语言。
  const nextLanguage =
    preferences.ui.language === 'system'
      ? (i18n.language as LanguageCode)
      : preferences.ui.language
  if (i18n.language !== nextLanguage) {
    void changeRendererLanguage(nextLanguage)
  }
}

export const usePreferencesStore = create<PreferencesState>((set, get) => {
  const apply = (preferences: Preferences): void => {
    set({ preferences, loaded: true })
    applySideEffects(preferences)
  }

  const loaded = async (): Promise<void> => {
    if (!get().loaded) await get().load()
  }

  const write = (preferences: Preferences): Promise<void> => {
    const save = (): Promise<void> =>
      window.api.settings
        .savePreferences(preferences)
        .then(() => undefined)
        .catch(() => undefined)

    saveChain = saveChain.then(save, save)
    return saveChain
  }

  const commit = (next: Preferences): Promise<void> => {
    const preferences = normalizePreferences(next)
    // 先更新界面，再串行写盘；下一次修改会基于最新值继续合并
    apply(preferences)
    return write(preferences)
  }

  return {
    preferences: normalizePreferences(DEFAULT_PREFERENCES),
    loaded: false,

    load: async () => {
      if (get().loaded) return
      try {
        apply(normalizePreferences(await window.api.settings.getPreferences()))
      } catch {
        set({ loaded: true })
      }
    },

    save: async (next) => {
      await commit(next)
    },

    updateStartup: async (patch) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        startup: { ...current.startup, ...patch }
      })
    },

    updateProject: async (patch) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        project: { ...current.project, ...patch }
      })
    },

    updateCanvas: async (patch) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        canvas: { ...current.canvas, ...patch }
      })
    },

    updateGeneration: async (patch) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        generation: { ...current.generation, ...patch }
      })
    },

    updateUpdates: async (patch) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        updates: { ...current.updates, ...patch }
      })
    },

    updateStorage: async (patch) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        storage: { ...current.storage, ...patch }
      })
    },

    updateUi: async (patch) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        ui: { ...current.ui, ...patch }
      })
    },

    updateNetwork: async (patch) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        network: { ...current.network, ...patch }
      })
    },

    updateMcp: async (patch) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        mcp: { ...current.mcp, ...patch }
      })
    },

    setOperationPrompt: async (key, prompt) => {
      await loaded()
      const text = prompt.trim()
      if (!key || !text) return
      const current = get().preferences
      await commit({
        ...current,
        operationPrompts: { ...current.operationPrompts, [key]: text }
      })
    },

    resetOperationPrompt: async (key) => {
      await loaded()
      const current = get().preferences
      if (!(key in current.operationPrompts)) return
      const next = { ...current.operationPrompts }
      delete next[key]
      await commit({ ...current, operationPrompts: next })
    },

    setShortcut: async (actionId, binding) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        shortcuts: {
          bindings: { ...current.shortcuts.bindings, [actionId]: binding }
        }
      })
    },

    resetShortcut: async (actionId) => {
      await loaded()
      const current = get().preferences
      if (!(actionId in current.shortcuts.bindings)) return
      const bindings = { ...current.shortcuts.bindings }
      delete bindings[actionId]
      await commit({ ...current, shortcuts: { bindings } })
    },

    resetAllShortcuts: async () => {
      await loaded()
      const current = get().preferences
      await commit({ ...current, shortcuts: { bindings: {} } })
    },

    setDefaultModel: async (group, key) => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        generation: {
          ...current.generation,
          defaultModels: { ...current.generation.defaultModels, [group]: key }
        }
      })
    },

    toggleSnap: async () => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        canvas: { ...current.canvas, snapToGrid: !current.canvas.snapToGrid }
      })
    },

    toggleMinimap: async () => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        canvas: {
          ...current.canvas,
          minimapVisible: !current.canvas.minimapVisible
        }
      })
    },

    toggleEdges: async () => {
      await loaded()
      const current = get().preferences
      await commit({
        ...current,
        canvas: {
          ...current.canvas,
          edgesVisible: !current.canvas.edgesVisible
        }
      })
    },

    refresh: async () => {
      try {
        apply(normalizePreferences(await window.api.settings.getPreferences()))
      } catch {
        // 读取失败时保留当前值
      }
    },

    reset: async () => {
      const preferences = normalizePreferences(DEFAULT_PREFERENCES)
      apply(preferences)
      const run = async (): Promise<void> => {
        try {
          const saved = normalizePreferences(
            await window.api.settings.resetPreferences()
          )
          apply(saved)
        } catch {
          // 保持已应用的默认值，磁盘写入失败时下次启动会重新读取
        }
      }
      saveChain = saveChain.then(run, run)
      await saveChain
    }
  }
})

// 系统「减少动效」偏好与应用开关合并：任一开启即减少动效
if (typeof window !== 'undefined') {
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  systemReduceMotion = motionQuery.matches
  if (systemReduceMotion) {
    document.documentElement.dataset.reduceMotion = 'true'
  }
  motionQuery.addEventListener('change', (event) => {
    systemReduceMotion = event.matches
    applySideEffects(usePreferencesStore.getState().preferences)
  })
}
