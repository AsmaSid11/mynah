import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  IPC,
  type DaemonEvent,
  type IntentPlan,
  type LlmCapabilities,
  type MynahApi,
  type MynahSettings,
  type SttCapabilities,
  type TranscribeResult
} from '../shared/types'

const api: MynahApi = {
  runCommand: (id, command) => ipcRenderer.send(IPC.runCommand, id, command),

  killCommand: (id) => ipcRenderer.send(IPC.killCommand, id),

  onDaemonEvent: (callback) => {
    const listener = (_event: IpcRendererEvent, daemonEvent: DaemonEvent): void =>
      callback(daemonEvent)
    ipcRenderer.on(IPC.daemonEvent, listener)
    return () => ipcRenderer.removeListener(IPC.daemonEvent, listener)
  },

  hideWindow: () => ipcRenderer.send(IPC.hideWindow),

  onVisibilityChange: (callback) => {
    const listener = (_event: IpcRendererEvent, visible: boolean): void => callback(visible)
    ipcRenderer.on(IPC.visibility, listener)
    return () => ipcRenderer.removeListener(IPC.visibility, listener)
  },

  setRecording: (recording) => ipcRenderer.send(IPC.recording, recording),

  transcribe: (audio) => ipcRenderer.invoke(IPC.transcribe, audio) as Promise<TranscribeResult>,

  getSttCapabilities: () =>
    ipcRenderer.invoke(IPC.sttCapabilities) as Promise<SttCapabilities>,

  planIntent: (input) => ipcRenderer.invoke(IPC.planIntent, input) as Promise<IntentPlan>,

  getLlmCapabilities: () =>
    ipcRenderer.invoke(IPC.llmCapabilities) as Promise<LlmCapabilities>,

  getSettings: () => ipcRenderer.invoke(IPC.getSettings) as Promise<MynahSettings>,

  setWorkingDirectory: (path) =>
    ipcRenderer.invoke(IPC.setWorkingDirectory, path) as Promise<MynahSettings>,

  pickWorkingDirectory: () =>
    ipcRenderer.invoke(IPC.pickWorkingDirectory) as Promise<MynahSettings | null>,

  onSettingsChanged: (callback) => {
    const listener = (_event: IpcRendererEvent, settings: MynahSettings): void => callback(settings)
    ipcRenderer.on(IPC.settingsChanged, listener)
    return () => ipcRenderer.removeListener(IPC.settingsChanged, listener)
  },

  platform: process.platform
}

contextBridge.exposeInMainWorld('mynah', api)
