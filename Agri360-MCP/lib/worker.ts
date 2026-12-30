// Hosting adapter uses the same domain code and HTTP handlers as Next.
import { empty, type Store } from './contracts'
import { rpc } from './rpc'
import { workspace } from './workspace'
interface Query {
  bind(...args: (string | number)[]): Query
  first(): Promise<{ version: number; body: string } | null>
  run(): Promise<{ meta: { changes: number } }>
}
interface Environment {
  DB: { prepare: (q: string) => Query }
}
function d1(env: Environment): Store {
  return {
    async read() {
      const row = await env.DB.prepare('SELECT version,body FROM workspace WHERE id=1').first()
      return row ? { version: row.version, state: JSON.parse(row.body) } : { version: 0, state: empty() }
    },
    async commit(version, state) {
      const body = JSON.stringify(state)
      const cmd = version
        ? env.DB.prepare('UPDATE workspace SET body=?,version=version+1 WHERE id=1 AND version=?').bind(
            body,
            version,
          )
        : env.DB.prepare('INSERT OR IGNORE INTO workspace (id,version,body) VALUES (1,1,?)').bind(body)
      const { meta } = await cmd.run()
      return meta.changes === 1
    },
  }
}
declare const ASSETS: Record<string, [string, string]>
export default {
  async fetch(r: Request, env: Environment): Promise<Response> {
    const path = new URL(r.url).pathname
    if (path === '/api/workspace') return workspace(r, d1(env), true)
    if (path === '/api/mcp') return rpc(r, d1(env))
    // Private host authenticates the owner and its Site MCP connection upstream.
    if (path === '/mcp') return rpc(r, d1(env), true)
    if (!['GET', 'HEAD'].includes(r.method)) return new Response('Method not allowed', { status: 405 })
    const asset = Object.hasOwn(ASSETS, path) ? ASSETS[path] : null
    if (!asset) return new Response('Not found', { status: 404 })
    const headers = {
      'Content-Type': asset[0],
      'Cache-Control': path.startsWith('/_next/static/')
        ? 'private,max-age=31536000,immutable'
        : 'private,no-cache',
      'X-Content-Type-Options': 'nosniff',
    }
    return new Response(
      r.method === 'HEAD' ? null : Uint8Array.from(atob(asset[1]), (c) => c.charCodeAt(0)),
      { headers },
    )
  },
}
