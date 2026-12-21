import { contextBridge, ipcRenderer } from 'electron'

const bridge = {
  writeFrame(buffer: ArrayBuffer): Promise<void> {
    return ipcRenderer
      .invoke('timeline-render:frame', new Uint8Array(buffer))
      .then(() => undefined)
  },
  reportProgress(frame: number): void {
    ipcRenderer.send('timeline-render:progress', frame)
  }
}

contextBridge.exposeInMainWorld('timelineRenderBridge', bridge)
