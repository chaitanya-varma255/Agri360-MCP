import { z } from 'zod'
import {
  audit,
  PrivateState,
  Tool,
  tools,
  schema,
  titles,
  Store,
  json,
  readBody,
  digest,
  update,
  validOrigin,
} from './contracts'
import { hectares, round } from './geo'
import { drift, weatherSource, margins, soilFor, simulated } from './services'
const proposal = 'propose_farm_plan'
const description: Record<Tool, string> = {
  get_field_boundaries: 'Read saved polygon coordinates and area in hectares.',
  get_soil_suitability: 'Read simulated soil scores by grid cell with factors.',
  get_weather_forecast:
    'Hourly scenario at coordinates. Times in UTC. Wind in km/h toward degrees clockwise from north.',
  get_mandi_net_margins: 'Compare three simulated buyers in INR per 100 kg after haulage and handling.',
  get_spray_window: 'Illustrative weather and drift checks for 24 hours. No treatment instructions.',
  propose_farm_plan:
    'Create a pending draft for human review. Cannot approve, schedule or execute anything.',
}
const definitions = tools.map((name) => ({
  name,
  title: titles[name],
  description: description[name],
  inputSchema: z.toJSONSchema(schema[name], { target: 'draft-7' }),
  annotations: {
    readOnlyHint: name !== proposal,
    destructiveHint: false,
    idempotentHint: name !== proposal,
    openWorldHint: false,
  },
}))
const message = z.strictObject({
  jsonrpc: z.literal('2.0'),
  method: z.string(),
  id: z.union([z.number().int(), z.string()]).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
})
const versions = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const info = { name: 'agri360-mcp', version: '1.0.0' }
const capabilities = { tools: {}, resources: {} }
type ID = string | number | null
const err = (id: ID, code: number, message: string, status = 200) =>
  json({ jsonrpc: '2.0', id, error: { code, message } }, status)
function runTool(name: Tool, args: unknown, s: PrivateState) {
  const now = new Date()
  const parsed = schema[name].safeParse(args)
  if (!parsed.success)
    throw Error(
      'Invalid arguments. ' +
        parsed.error.issues
          .map((i) => i.path.join('.') + ' ' + i.message)
          .join(' ')
          .slice(0, 300),
    )
  const v = parsed.data
  if ('days' in v)
    return {
      source: simulated,
      hours: weatherSource.forecast(v, v.days, now),
      units: 'UTC, km/h, wind toward degrees, humidity and rain probability in %',
    }
  if ('lat' in v) return { source: simulated, buyers: margins(v.crop, v) }
  const parcel = s.parcels.find((p) => p.id === v.parcel_id)
  if (!parcel) throw Error('Unknown parcel_id. Use resources/list to discover accessible parcels.')
  const header = {
    parcel_id: parcel.id,
    revision: parcel.revision,
    source: simulated,
    as_of: now.toISOString(),
  }
  if ('irrigation_type' in v) {
    const plan = {
      ...schema.propose_farm_plan.parse(args),
      id: crypto.randomUUID(),
      created: now.toISOString(),
      revision: parcel.revision,
      status: 'pending_approval' as const,
    }
    s.plans.unshift(plan)
    return { plan, executed: false }
  }
  if (name === 'get_field_boundaries')
    return {
      ...header,
      name: parcel.name,
      crop: parcel.crop,
      area_ha: round(hectares(parcel.points), 3),
      points: parcel.points,
    }
  if (name === 'get_soil_suitability') {
    const soil = soilFor(parcel)
    return { ...header, average: soil.avg, best_zone: soil.best.zone, cells: soil.active }
  }
  return { ...header, ...drift(parcel, now) }
}
function resources(s: PrivateState) {
  return s.parcels.flatMap((p) =>
    (['get_field_boundaries', 'get_soil_suitability'] as const)
      .filter((n) => s.scopes[n])
      .map((n) => ({
        uri: 'agri://parcel/' + p.id + '/' + (n === 'get_field_boundaries' ? 'boundary' : 'soil'),
        name: p.name + ' · ' + titles[n],
        mimeType: 'application/json',
        description: 'parcel_id ' + p.id,
      })),
  )
}
const unauthorized = () => err(null, -32001, 'Missing, expired or revoked bearer token.', 401)
export async function rpc(r: Request, store: Store, platform = false) {
  if (!validOrigin(r)) return err(null, -32000, 'Origin rejected.', 403)
  if (r.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const auth = r.headers.get('authorization')?.match(/^Bearer (agri_[a-f0-9]{64})$/i)?.[1]
  const hash = auth ? await digest(auth) : ''
  const allowed = (s: PrivateState) =>
    platform || Boolean(hash && hash === s.tokenHash && Date.now() < s.until)
  const { state } = await store.read()
  if (!allowed(state)) return unauthorized()
  let body: unknown
  try {
    body = await readBody(r)
  } catch {
    return err(null, -32700, 'Expected JSON under 32 KiB.', 400)
  }
  const parsed = message.safeParse(body)
  if (!parsed.success) return err(null, -32600, 'Invalid JSON-RPC 2.0 envelope.', 400)
  const { method, params = {}, id } = parsed.data
  if (id === undefined) return new Response(null, { status: 202 })
  const ok = (result: unknown) => json({ jsonrpc: '2.0', id, result })
  const source = platform ? 'Site MCP' : 'Session · ' + state.fingerprint
  switch (method) {
    case 'server/discover':
      return ok({ supportedVersions: versions, capabilities, serverInfo: info })
    case 'initialize':
      return ok({
        protocolVersion: versions.includes(String(params.protocolVersion))
          ? params.protocolVersion
          : '2025-11-25',
        capabilities,
        serverInfo: info,
        instructions:
          'Simulated planning data. No execution. Discover parcel IDs through resources/list.',
      })
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({ tools: definitions.filter((t) => state.scopes[t.name]) })
    case 'resources/list':
      return ok({ resources: resources(state) })
    case 'resources/templates/list':
      return ok({ resourceTemplates: [] })
    case 'resources/read':
    case 'tools/call':
      return update(store, (s) => {
        if (!allowed(s)) return unauthorized()
        const resource = method === 'resources/read'
        const ref = resource ? resources(s).find((a) => a.uri === params.uri) : undefined
        const name = resource
          ? ref?.uri.endsWith('/soil')
            ? 'get_soil_suitability'
            : 'get_field_boundaries'
          : String(params.name ?? '')
        const args = resource
          ? { parcel_id: ref?.uri.split('/')[3] }
          : params.arguments === undefined
            ? {}
            : params.arguments
        const scrub = (value: unknown) =>
          JSON.parse(
            JSON.stringify(value, (key, item) =>
              /token|password|authorization|secret|api_key/i.test(key)
                ? '[redacted]'
                : typeof item === 'string'
                  ? item.replace(/agri_[a-f0-9]{64}/gi, '[redacted]')
                  : item,
            ),
          )
        const log = (outcome: string) =>
          audit(
            s,
            resource ? 'resources/read' : name,
            scrub(resource ? { uri: params.uri } : args),
            name === proposal ? 'draft' : 'read',
            outcome,
            source,
          )
        if (resource && !ref) {
          log('denied')
          return err(id, -32002, 'Resource unavailable.')
        }
        if (!tools.includes(name as Tool)) {
          log('unknown')
          return err(id, -32602, 'Unknown tool.')
        }
        if (!s.scopes[name as Tool]) {
          log('denied')
          return ok({
            content: [{ type: 'text', text: 'Permission revoked for this tool.' }],
            isError: true,
          })
        }
        try {
          const result = runTool(name as Tool, args, s)
          log(name === proposal ? 'pending_approval' : 'ok')
          const text = JSON.stringify(result)
          return ok(
            resource
              ? { contents: [{ ...ref, text }] }
              : { content: [{ type: 'text', text }], structuredContent: result, isError: false },
          )
        } catch (e) {
          log('invalid')
          return ok({
            content: [{ type: 'text', text: e instanceof Error ? e.message : 'Request rejected.' }],
            isError: true,
          })
        }
      })
    default:
      return err(id, -32601, 'Method not found.')
  }
}
