import { spawn } from 'node:child_process'
// Normalise the preview runner's Vite-style flags for Next.js.
const args = process.argv
  .slice(2)
  .filter((a) => a !== '--strictPort')
  .map((a) => (a === '--host' ? '--hostname' : a))
if (!args.includes('--hostname')) args.push('--hostname', '127.0.0.1')
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '--webpack', ...args], {
  stdio: 'inherit',
})
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig))
child.on('exit', (code) => process.exit(code ?? 0))
