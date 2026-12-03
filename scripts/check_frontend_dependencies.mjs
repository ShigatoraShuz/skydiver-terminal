// Compare installed versions to the lockfile; skip packages for other platforms.
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../frontend')
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const matches = (list, value) => !list || ((!list.some(x => !x.startsWith('!')) || list.includes(value)) && !list.includes(`!${value}`))
try {
  const lock = read(resolve(root, 'package-lock.json'))
  const manifest = read(resolve(root, 'package.json'))
  for (const key of ['dependencies', 'devDependencies']) {
    if (JSON.stringify(manifest[key]) !== JSON.stringify(lock.packages[''][key])) throw new Error('package.json and package-lock.json differ')
  }
  for (const [path, expected] of Object.entries(lock.packages)) {
    if (!path || !matches(expected.os, process.platform) || !matches(expected.cpu, process.arch)) continue
    let installed
    try { installed = read(resolve(root, path, 'package.json')) } catch (error) {
      // npm may omit optional dependency subtrees that are not needed here.
      if (expected.optional) continue
      throw error
    }
    if (installed.version !== expected.version) throw new Error(`Incorrect installed version: ${path}`)
  }
  // Actually load native build bindings as well as checking package metadata.
  const require = createRequire(resolve(root, 'package.json'))
  require('@tailwindcss/oxide')
  await import(pathToFileURL(require.resolve('rolldown')).href)
  console.log('Frontend dependencies match the lockfile and native bindings load.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
