import { useEffect } from 'react'
import { shortcutMatches } from '../shortcuts/useShortcut'
import {
  cycleCamera,
  cycleShot,
  removeCurrentSelection
} from './stage-list-actions'
import { useStageStore } from './stageStore'

const INTERACTIVE_SELECTOR =
  'input, textarea, select, button, [role="button"], [role="menuitem"], [contenteditable="true"]'

/** 导演台快捷键：播放/变换/视角/聚焦/保存/删除/切机位与镜头 */
export function useStageShortcuts(open: boolean, closeStage: () => void): void {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target
      if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) {
        return
      }

      if (event.key === 'Escape') {
        // 导出/确认等弹窗打开时交给弹窗自己处理
        if (
          document.querySelector('[role="dialog"][aria-modal="true"]')
        ) {
          return
        }
        event.preventDefault()
        closeStage()
        return
      }

      const state = useStageStore.getState()
      if (shortcutMatches(event, 'stage.undo')) {
        event.preventDefault()
        state.undo()
        return
      }
      if (shortcutMatches(event, 'stage.redo')) {
        event.preventDefault()
        state.redo()
        return
      }
      if (shortcutMatches(event, 'stage.playToggle')) {
        event.preventDefault()
        if (state.playing) state.pause()
        else state.play()
        return
      }
      if (shortcutMatches(event, 'stage.transform.translate')) {
        event.preventDefault()
        state.setTransformMode('translate')
        return
      }
      if (shortcutMatches(event, 'stage.transform.rotate')) {
        event.preventDefault()
        state.setTransformMode('rotate')
        return
      }
      if (shortcutMatches(event, 'stage.transform.scale')) {
        event.preventDefault()
        state.setTransformMode('scale')
        return
      }
      if (shortcutMatches(event, 'stage.view.toggle')) {
        event.preventDefault()
        state.setViewMode(state.viewMode === 'director' ? 'camera' : 'director')
        return
      }
      if (shortcutMatches(event, 'stage.focus')) {
        event.preventDefault()
        state.focusSelection()
        return
      }
      if (shortcutMatches(event, 'stage.save')) {
        event.preventDefault()
        void state.saveNow()
        return
      }
      if (shortcutMatches(event, 'stage.camera.prev')) {
        event.preventDefault()
        cycleCamera(-1)
        return
      }
      if (shortcutMatches(event, 'stage.camera.next')) {
        event.preventDefault()
        cycleCamera(1)
        return
      }
      if (shortcutMatches(event, 'stage.shot.prev')) {
        event.preventDefault()
        cycleShot(-1)
        return
      }
      if (shortcutMatches(event, 'stage.shot.next')) {
        event.preventDefault()
        cycleShot(1)
        return
      }
      if (shortcutMatches(event, 'stage.delete')) {
        if (removeCurrentSelection()) event.preventDefault()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, closeStage])
}
