import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
if (fs.existsSync('.env.local') && /^AGRI_OWNER_KEY=.+/m.test(fs.readFileSync('.env.local', 'utf8'))) {
  console.error('An operator key is already configured in .env.local. Use that value.')
  process.exit(1)
}
const key = randomBytes(32).toString('hex')
fs.appendFileSync('.env.local', '\nAGRI_OWNER_KEY=' + key + '\n', { mode: 0o600 })
console.log(
  'A local operator key is now in .env.local. Restart the server and enter it in the dashboard. Keep it private.',
)
