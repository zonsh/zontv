import { contextBridge, ipcRenderer } from 'electron'
import type { CoverBridge } from '../messages.ts'

const bridge: CoverBridge = {
  language: () => ipcRenderer.invoke('cover:language'),
  onShow: (show) => {
    ipcRenderer.on('cover:show', (_, cover) => show(cover))
    ipcRenderer.send('cover:ready')
  },
  find: (typed) => ipcRenderer.invoke('cover:find', typed),
  ask: (what) => ipcRenderer.send('cover:ask', what),
}
contextBridge.exposeInMainWorld('app', bridge)
