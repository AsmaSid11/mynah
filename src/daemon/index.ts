/**
 * Mynah PTY execution daemon.
 *
 * Runs as an Electron utilityProcess, isolated from both the UI and the main
 * process. Speaks only the typed DaemonRequest/DaemonEvent protocol over the
 * parent port, so it can later be swapped for a standalone daemon.
 */
import { PtyManager } from './pty-manager'
import type { DaemonRequest } from '../shared/types'

const parentPort = process.parentPort

const manager = new PtyManager((event) => parentPort.postMessage(event))

parentPort.on('message', (messageEvent) => {
  const request = messageEvent.data as DaemonRequest

  switch (request.type) {
    case 'run':
      manager.run(request.id, request.command, request.cwd, request.pty)
      break
    case 'kill':
      manager.kill(request.id)
      break
    case 'write':
      manager.write(request.id, request.data)
      break
    case 'resize':
      manager.resize(request.id, request.pty)
      break
  }
})

process.on('exit', () => manager.disposeAll())
