/**
 * Automated smoke test for the PTY execution daemon.
 *
 * Forks out/main/daemon.js as a real Electron utilityProcess (exactly like
 * the app does) and verifies: output streaming, zero/non-zero exit codes,
 * and the kill flow.
 *
 * Usage: npx electron scripts/daemon-smoke.cjs   (requires `npm run build` first)
 */
const { app, utilityProcess } = require('electron')
const { join } = require('node:path')

const DAEMON_PATH = join(__dirname, '..', 'out', 'main', 'daemon.js')
const TIMEOUT_MS = 60_000

function fail(message) {
  console.error(`SMOKE FAIL: ${message}`)
  app.exit(1)
}

app.whenReady().then(() => {
  const daemon = utilityProcess.fork(DAEMON_PATH, [], { serviceName: 'mynah-daemon-smoke' })
  const results = { echo: false, streaming: false, stdin: false, exitCode: false, kill: false }
  const outputs = new Map() // id -> { chunks: number, data: string }

  const overallTimer = setTimeout(() => fail(`timed out after ${TIMEOUT_MS}ms: ${JSON.stringify(results)}`), TIMEOUT_MS)

  const run = (id, command) => {
    outputs.set(id, { chunks: 0, data: '' })
    daemon.postMessage({ type: 'run', id, command })
  }

  daemon.on('message', (event) => {
    const record = outputs.get(event.id)
    if (!record) return

    if (event.type === 'output') {
      record.chunks += 1
      record.data += event.data
    }

    if (event.type === 'exit') {
      switch (event.id) {
        case 'echo':
          if (record.data.includes('mynah-smoke-ok') && event.exitCode === 0) {
            results.echo = true
            console.log(`PASS echo: exit=${event.exitCode} duration=${event.durationMs}ms`)
          } else {
            return fail(`echo: exit=${event.exitCode}, output=${JSON.stringify(record.data.slice(0, 200))}`)
          }
          // Chain test 2: streaming over time (3 pings = at least 2 chunks)
          run('stream', 'ping -n 3 127.0.0.1')
          break

        case 'stream':
          if (record.chunks >= 2 && event.exitCode === 0 && event.durationMs > 1000) {
            results.streaming = true
            console.log(`PASS streaming: ${record.chunks} chunks over ${event.durationMs}ms`)
          } else {
            return fail(`stream: chunks=${record.chunks} exit=${event.exitCode} duration=${event.durationMs}`)
          }
          // Chain test 3: stdin into a running PTY
          run('stdin', '$value = Read-Host "Prompt"; Write-Output "stdin-ok:$value"')
          setTimeout(() => daemon.postMessage({ type: 'write', id: 'stdin', data: 'mynah\r' }), 1200)
          break

        case 'stdin':
          if (record.data.includes('stdin-ok:mynah') && event.exitCode === 0) {
            results.stdin = true
            console.log(`PASS stdin: interactive input reached PTY (${event.durationMs}ms)`)
          } else {
            return fail(`stdin: exit=${event.exitCode}, output=${JSON.stringify(record.data.slice(0, 200))}`)
          }
          // Chain test 4: non-zero exit code
          run('failing', 'exit 7')
          break

        case 'failing':
          if (event.exitCode !== 0) {
            results.exitCode = true
            console.log(`PASS exitCode: non-zero exit reported (${event.exitCode})`)
          } else {
            return fail(`failing command reported exit 0`)
          }
          // Chain test 5: kill a long-running command
          run('longrun', 'ping -n 60 127.0.0.1')
          setTimeout(() => daemon.postMessage({ type: 'kill', id: 'longrun' }), 1500)
          break

        case 'longrun':
          if (event.durationMs < 30_000) {
            results.kill = true
            console.log(`PASS kill: long-running command terminated after ${event.durationMs}ms with exit=${event.exitCode}`)
          } else {
            return fail(`kill: command ran full duration (${event.durationMs}ms)`)
          }
          clearTimeout(overallTimer)
          console.log('SMOKE PASS: all daemon checks green', JSON.stringify(results))
          daemon.kill()
          app.exit(0)
          break
      }
    }

    if (event.type === 'error') {
      fail(`daemon error for ${event.id}: ${event.message}`)
    }
  })

  // Test 1: basic echo with output capture
  run('echo', 'echo mynah-smoke-ok')
})
