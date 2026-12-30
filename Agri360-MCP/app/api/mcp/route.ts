import { rpc } from '@/lib/rpc'
import { localStore } from '@/lib/local'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export function POST(r: Request) {
  return rpc(r, localStore)
}
export const GET = POST
export const DELETE = POST
