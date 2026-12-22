import { contextBridge, ipcRenderer } from 'electron'

const bridge = {
  writeFrame(buffer: ArrayBuffer): Promise<void> {
    return ipcRenderer
      .invoke('stage-render:frame', new Uint8Array(buffer))
      .then(() => undefined)
  },
  reportProgress(frame: number): void {
    ipcRenderer.send('stage-render:progress', frame)
  }
}

contextBridge.exposeInMainWorld('stageRenderBridge', bridge)
