import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const python = resolve(root, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')
const vite = resolve(root, 'frontend/node_modules/vite/bin/vite.js')
const apiPort = Number(process.env.AEROVELL_API_PORT || 8000)
const webPort = Number(process.env.AEROVELL_WEB_PORT || 5174)

function checkPort(port) {
  return new Promise((accept, reject) => {
    const server = createServer()
    server.once('error', () => reject(new Error(`Port ${port} is unavailable. Stop the existing server or set AEROVELL_API_PORT / AEROVELL_WEB_PORT.`)))
    server.listen(port, '127.0.0.1', () => server.close(accept))
  })
}

try {
  if (![apiPort, webPort].every(port => Number.isInteger(port) && port > 0 && port <= 65535) || apiPort === webPort) {
    throw new Error('Choose two different port numbers between 1 and 65535.')
  }
  if (!existsSync(python)) throw new Error('Python environment missing. Create .venv and install backend/requirements-dev.txt first (see README).')
  if (!existsSync(vite)) throw new Error('Frontend dependencies missing. Run npm.cmd --prefix frontend ci first.')
  await Promise.all([checkPort(apiPort), checkPort(webPort)])
} catch (error) {
  console.error(`[AEROVELL] ${error.message}`)
  process.exit(1)
}

const children = new Set()
let stopping = false
let exitCode = 0
let killTimer

function finished(child) {
  children.delete(child)
  if (stopping && children.size === 0) {
    clearTimeout(killTimer)
    process.exitCode = exitCode
  }
}

function stop(code = 0) {
  if (stopping) return
  stopping = true
  exitCode = code
  console.log('\n[AEROVELL] Stopping both servers…')
  for (const child of children) child.kill('SIGTERM')
  killTimer = setTimeout(() => {
    for (const child of children) child.kill('SIGKILL')
  }, 2000)
  killTimer.unref()
  if (children.size === 0) process.exitCode = exitCode
}

function start(name, executable, args, cwd, env = process.env) {
  const child = spawn(executable, args, { cwd, env, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true })
  children.add(child)
  child.once('error', error => {
    console.error(`[AEROVELL] ${name} could not start: ${error.message}`)
    finished(child)
    stop(1)
  })
  child.once('exit', (code, signal) => {
    finished(child)
    if (!stopping) {
      console.error(`[AEROVELL] ${name} stopped (${signal || code}).`)
      stop(code || 1)
    }
  })
}

process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
if (process.platform === 'win32') process.on('SIGBREAK', () => stop())
process.on('exit', () => {
  for (const child of children) child.kill('SIGTERM')
})

console.log(`[AEROVELL] App: http://127.0.0.1:${webPort}/`)
console.log(`[AEROVELL] API: http://127.0.0.1:${apiPort}/docs`)
console.log('[AEROVELL] Press Ctrl+C to stop both servers.\n')
start('Backend', python, ['-m', 'uvicorn', 'terminal.api:app', '--app-dir', 'backend', '--host', '127.0.0.1', '--port', String(apiPort)], root)
start('Frontend', process.execPath, [vite, '--host', '127.0.0.1', '--port', String(webPort), '--strictPort'], resolve(root, 'frontend'), {
  ...process.env, TERMINAL_API_URL: `http://127.0.0.1:${apiPort}`,
})
