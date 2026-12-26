import { beforeEach, describe, expect, it } from 'vitest'
import { createStageHistory } from '@shared/stage-commands'
import { createStageDoc } from '@shared/stage-schema'
import {
  addShotToProgram,
  applyCameraMovePreset,
  applyLightingPresetId,
  cycleCamera,
  cycleShot,
  groupSelectedObjects,
  removeCurrentSelection
} from '../stage-list-actions'
import { useStageStore } from '../stageStore'

function resetStore(): void {
  useStageStore.setState({
    open: true,
    nodeId: 'stage_node_test',
    doc: createStageDoc('stage_test', 'Test Stage'),
    history: createStageHistory(),
    selectedObjectId: null,
    selectedCameraId: null,
    selectedShotId: null,
    selectedKeyframeIndex: null,
    selectedPathId: null,
    drawMode: 'off',
    pathDragHeightMode: false,
    playing: false,
    playbackMs: 0,
    playbackScope: 'shot',
    programMs: 0,
    error: null
  })
}

function addTwoObjects(): [string, string] {
  const state = useStageStore.getState()
  const first = state.addObject('human')
  const second = state.addObject('box')
  if (!first || !second) throw new Error('failed to add objects')
  return [first, second]
}

describe('stage list actions (mobile/desktop shared)', () => {
  beforeEach(() => {
    resetStore()
  })

  it('groups selected objects under the first parent', () => {
    const [first, second] = addTwoObjects()
    groupSelectedObjects([first, second])
    const objects = useStageStore.getState().doc?.objects ?? []
    expect(objects.find((item) => item.id === second)?.parentId).toBe(first)
    expect(groupSelectedObjects.length).toBe(1)
    groupSelectedObjects([first])
    expect(useStageStore.getState().doc?.objects?.length).toBe(2)
  })

  it('removes the current selection in priority order', () => {
    const [first] = addTwoObjects()
    const state = useStageStore.getState()
    state.selectObject(first)
    expect(removeCurrentSelection()).toBe(true)
    expect(useStageStore.getState().doc?.objects?.length).toBe(1)
    expect(useStageStore.getState().selectedObjectId).toBeNull()
  })

  it('cycles cameras in a loop', () => {
    const state = useStageStore.getState()
    const a = state.addCamera()
    const b = state.addCamera()
    expect(a && b).toBeTruthy()
    state.selectCamera(a)
    cycleCamera(1)
    expect(useStageStore.getState().selectedCameraId).toBe(b)
    cycleCamera(1)
    expect(useStageStore.getState().selectedCameraId).toBe(a)
    cycleCamera(-1)
    expect(useStageStore.getState().selectedCameraId).toBe(b)
  })

  it('cycles shots and applies camera move presets', () => {
    const state = useStageStore.getState()
    const cameraId = state.addCamera()
    if (!cameraId) throw new Error('camera missing')
    const shotA = useStageStore.getState().addShot()
    const shotB = useStageStore.getState().addShot()
    if (!shotA || !shotB) throw new Error('shot missing')
    useStageStore.getState().selectShot(shotA)
    cycleShot(1)
    expect(useStageStore.getState().selectedShotId).toBe(shotB)
    cycleShot(-1)
    expect(useStageStore.getState().selectedShotId).toBe(shotA)

    expect(applyCameraMovePreset(shotA, 'dolly-in')).toBe(true)
    const shot = useStageStore
      .getState()
      .doc?.shots.find((item) => item.id === shotA)
    expect(shot?.cameraMove).toBe('dolly-in')
    expect((shot?.cameraTrack?.length ?? 0) > 0).toBe(true)
    expect(applyCameraMovePreset('missing_shot', 'dolly-in')).toBe(false)
  })

  it('applies lighting presets and writes program entries', () => {
    applyLightingPresetId('rain')
    expect(useStageStore.getState().doc?.lighting).toBeTruthy()

    const state = useStageStore.getState()
    const cameraId = state.addCamera()
    if (!cameraId) throw new Error('camera missing')
    const shotA = useStageStore.getState().addShot()
    const shotB = useStageStore.getState().addShot()
    if (!shotA || !shotB) throw new Error('shot missing')
    const current = useStageStore.getState()
    current.applyCommands([
      {
        type: 'setProgram',
        program: { version: 1, entries: [{ shotId: shotA }] }
      }
    ])
    addShotToProgram(shotB)
    expect(
      useStageStore.getState().doc?.program?.entries.map((entry) => entry.shotId)
    ).toEqual([shotA, shotB])
    addShotToProgram(shotB)
    expect(useStageStore.getState().doc?.program?.entries.length).toBe(2)
  })

  it('toggles the vertical path drag mode used by mobile viewport', () => {
    expect(useStageStore.getState().pathDragHeightMode).toBe(false)
    useStageStore.getState().setPathDragHeightMode(true)
    expect(useStageStore.getState().pathDragHeightMode).toBe(true)
  })
})
