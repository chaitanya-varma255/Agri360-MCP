import { workspace } from '@/lib/workspace'
import { localStore } from '@/lib/local'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export function GET(r: Request) {
  return workspace(r, localStore, false, process.env.AGRI_OWNER_KEY)
}
export const POST = GET
