// Deploy the same prerendered Next shell to an ESM Worker. No local state or env files.
import fs from 'node:fs'
import { build } from 'esbuild'
import { extname, join } from 'node:path'
if (!fs.existsSync('.openai/hosting.json')) {
  console.log('Local Next app built.')
  process.exit(0)
}
const assets = {}
const add = (url, file, type) => {
  assets[url] = [type, fs.readFileSync(file).toString('base64')]
}
add('/', '.next/server/app/index.html', 'text/html; charset=utf-8')
add('/icon.svg', 'app/icon.svg', 'image/svg+xml')
add('/sw.js', 'public/sw.js', 'text/javascript; charset=utf-8')
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
}
for (const f of fs.readdirSync('.next/static', { recursive: true })) {
  const t = types[extname(f)]
  if (t) add('/_next/static/' + f.replaceAll('\\', '/'), join('.next/static', f), t)
}
fs.mkdirSync('dist/.openai', { recursive: true })
fs.copyFileSync('.openai/hosting.json', 'dist/.openai/hosting.json')
fs.cpSync('drizzle', 'dist/.openai/drizzle', { recursive: true })
await build({
  entryPoints: ['lib/worker.ts'],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  outfile: 'dist/server/index.js',
  banner: { js: 'const ASSETS=' + JSON.stringify(assets) + ';' },
})
console.log('Hosted package ·', Object.keys(assets).length, 'assets')
