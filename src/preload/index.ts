import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  IPC,
  type ActivityPage,
  type ActivityQuery,
  type DaemonEvent,
  type IntentPlan,
  type LlmCapabilities,
  type MynahApi,
  type MynahSettings,
  type RunMeta,
  type SpeakResult,
  type SttCapabilities,
  type TerminalGeometry,
  type TranscribeResult,
  type TtsCapabilities
} from '../shared/types'

const api: MynahApi = {
  runCommand: (id, command, meta?: RunMeta, pty?: TerminalGeometry) =>
    ipcRenderer.send(IPC.runCommand, id, command, meta, pty),

  killCommand: (id) => ipcRenderer.send(IPC.killCommand, id),

  writeCommand: (id, data) => ipcRenderer.send(IPC.writeCommand, id, data),

  resizeCommand: (id, pty) => ipcRenderer.send(IPC.resizeCommand, id, pty),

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
    const listener = (_event: IpcRendererEvent, settings: MynahSettings): void =>
      callback(settings)
    ipcRenderer.on(IPC.settingsChanged, listener)
    return () => ipcRenderer.removeListener(IPC.settingsChanged, listener)
  },

  speak: (text) => ipcRenderer.invoke(IPC.speak, text) as Promise<SpeakResult | null>,

  getTtsCapabilities: () =>
    ipcRenderer.invoke(IPC.ttsCapabilities) as Promise<TtsCapabilities>,

  setTtsMuted: (muted) =>
    ipcRenderer.invoke(IPC.setTtsMuted, muted) as Promise<MynahSettings>,

  queryActivity: (query?: ActivityQuery) =>
    ipcRenderer.invoke(IPC.queryActivity, query) as Promise<ActivityPage>,

  deleteActivity: (id) => ipcRenderer.invoke(IPC.deleteActivity, id) as Promise<void>,

  clearActivity: () => ipcRenderer.invoke(IPC.clearActivity) as Promise<void>,

  onActivityChanged: (callback) => {
    const listener = (): void => callback()
    ipcRenderer.on(IPC.activityChanged, listener)
    return () => ipcRenderer.removeListener(IPC.activityChanged, listener)
  },

  platform: process.platform
}

contextBridge.exposeInMainWorld('mynah', api)
