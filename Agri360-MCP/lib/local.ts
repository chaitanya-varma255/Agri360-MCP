import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import path from 'node:path'
import { Store, empty, PrivateState } from './contracts'
// Single local Node process. The compare+rename section never awaits.
const file = path.join(process.cwd(), '.agri', 'workspace.json')
function read(): { version: number; state: PrivateState } {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    return { version: 0, state: empty() }
  }
}
export const localStore: Store = {
  async read() {
    return read()
  },
  async commit(version, state) {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    if (read().version !== version) return false
    const tmp = file + '.' + crypto.randomUUID()
    writeFileSync(tmp, JSON.stringify({ version: version + 1, state }), { mode: 0o600 })
    renameSync(tmp, file)
    return true
  },
}
