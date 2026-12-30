import { z } from 'zod'
import { crops, Parcel, seed } from './geo'
export const titles = {
  get_field_boundaries: 'Field boundaries',
  get_soil_suitability: 'Soil suitability',
  get_weather_forecast: 'Weather forecast',
  get_mandi_net_margins: 'Mandi net margins',
  get_spray_window: 'Spray window',
  propose_farm_plan: 'Propose a plan',
} as const
export type Tool = keyof typeof titles
export const tools = Object.keys(titles) as Tool[]
export const id = z.string().regex(/^[a-z0-9-]{1,48}$/)
export const coords = { lat: z.number().min(-80).max(80), lng: z.number().min(-180).max(180) }
const crop = z.enum(crops)
const byParcel = z.strictObject({ parcel_id: id })
export const schema = {
  get_field_boundaries: byParcel,
  get_soil_suitability: byParcel,
  get_weather_forecast: z.strictObject({ ...coords, days: z.number().int().min(1).max(7) }),
  get_mandi_net_margins: z.strictObject({ crop, ...coords }),
  get_spray_window: byParcel,
  propose_farm_plan: z.strictObject({
    parcel_id: id,
    crop,
    irrigation_type: z.enum(['drip', 'flood']),
    spray_schedule: z
      .string()
      .trim()
      .min(1)
      .max(180)
      .describe('Review note only. Use "Hold for field inspection" if unsure.'),
  }),
}
export const edit = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('scope'), tool: z.enum(tools), on: z.boolean() }),
  z.strictObject({ action: z.literal('token'), command: z.enum(['issue', 'revoke']) }),
  z.strictObject({ action: z.literal('decision'), draft: id, approve: z.boolean() }),
  z.strictObject({
    action: z.literal('save'),
    name: z.string().trim().min(1).max(44),
    id: id.optional(),
    revision: z.number().int().min(0),
    crop,
    points: z.array(z.strictObject(coords)).min(3).max(60),
  }),
  z.strictObject({ action: z.literal('tour') }),
])
export type Edit = z.infer<typeof edit>
export type Plan = z.infer<typeof schema.propose_farm_plan> & {
  id: string
  created: string
  revision: number
  status: 'pending_approval' | 'approved' | 'rejected'
  decided?: string
}
export type Entry = {
  time: string
  name: string
  args: unknown
  access: 'read' | 'draft' | 'owner'
  outcome: string
  source: string
}
export type Workspace = {
  parcels: Parcel[]
  plans: Plan[]
  log: Entry[]
  scopes: Record<Tool, boolean>
  fingerprint: string
  until: number
}
export type PrivateState = Workspace & { tokenHash: string; ownerHash: string }
export const empty = (): PrivateState => ({
  parcels: seed(),
  log: [],
  plans: [],
  scopes: Object.fromEntries(tools.map((t) => [t, true])) as Workspace['scopes'],
  tokenHash: '',
  ownerHash: '',
  fingerprint: '',
  until: 0,
})
export function view(s: PrivateState): Workspace {
  return {
    parcels: s.parcels,
    plans: s.plans,
    log: s.log,
    scopes: s.scopes,
    fingerprint: s.fingerprint,
    until: s.until,
  }
}
export type Store = {
  read: () => Promise<{ version: number; state: PrivateState }>
  commit: (version: number, next: PrivateState) => Promise<boolean>
}
export type Result = { message?: string; token?: string; selected?: string; state: Workspace }
export async function update<T>(store: Store, fn: (s: PrivateState) => T | Promise<T>): Promise<T> {
  for (let n = 0; n < 8; n++) {
    const { state, version } = await store.read()
    const result = await fn(state)
    if (await store.commit(version, state)) return result
  }
  throw new Error('Simultaneous edits. Retry.')
}
export function secret() {
  return 'agri_' + crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
}
export async function digest(s: string) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
export function audit(
  s: PrivateState,
  name: string,
  args: unknown,
  access: Entry['access'],
  outcome: string,
  source: string,
) {
  s.log.unshift({
    time: new Date().toISOString(),
    name: name.slice(0, 96),
    args,
    access,
    outcome,
    source,
  })
}
export const json = (obj: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(obj, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
export function validOrigin(r: Request) {
  const o = r.headers.get('origin')
  if (!o) return true
  try {
    return (
      new URL(o).host === (r.headers.get('host') ?? new URL(r.url).host) &&
      ['https:', 'http:'].includes(new URL(o).protocol)
    )
  } catch {
    return false
  }
}
export async function readBody(r: Request) {
  if (!r.headers.get('content-type')?.includes('application/json')) throw Error()
  const reader = r.body?.getReader()
  if (!reader) throw Error()
  let n = 0,
    text = ''
  const decoder = new TextDecoder()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    n += value.length
    if (n > 32768) {
      await reader.cancel()
      throw Error()
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode()) as unknown
}
