import assert from 'node:assert/strict'
import test from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { rpc } from '../lib/rpc'
import { workspace } from '../lib/workspace'
import { empty, Store } from '../lib/contracts'
import { centerOf, contains, errorFor, extent, hectares, offset, seed } from '../lib/geo'
import {
  baseCase,
  constraints,
  drift,
  weatherSource,
  replay,
  soilFor,
  margins,
  telemetry,
} from '../lib/services'
function db() {
  let v = 0,
    state = empty()
  const store: Store = {
    read: async () => ({ version: v, state: structuredClone(state) }),
    commit: async (n, s) => {
      if (n !== v) return false
      v++
      state = structuredClone(s)
      return true
    },
  }
  return store
}
const url = 'http://127.0.0.1:3000/api/mcp',
  p = seed()[0],
  now = new Date('2026-12-28T23:59Z')
const demo = { parcel_id: p.id }
const proposal = {
  ...demo,
  crop: p.crop,
  irrigation_type: 'drip',
  spray_schedule: 'Wait for field review',
}
async function setup() {
  const store = db()
  let cookie = ''
  const owner = (body: object, token?: string) =>
    workspace(
      new Request(url.replace('mcp', 'workspace'), {
        method: 'POST',
        body: JSON.stringify(body),
        headers: {
          cookie,
          'Content-Type': 'application/json',
          'x-agri-ui': '1',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
      }),
      store,
    )
  const pair = await owner({ action: 'pair' })
  cookie = pair.headers.get('set-cookie')!.split(';')[0]
  const { token } = await (await owner({ action: 'token', command: 'issue' })).json()
  const call = (method: string, params = {}, auth = token) =>
    rpc(
      new Request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth },
        body: JSON.stringify({ id: 1, jsonrpc: '2.0', method, params }),
      }),
      store,
    )
  const tool = async (name: string, args: object) =>
    (await call('tools/call', { name, arguments: args })).json()
  return { owner, token, call, tool, store }
}
test('Polygon validity, self-crossings, size and overlap', () => {
  const origin = centerOf(p),
    sq = [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ].map(([x, y]) => offset(origin, x, y))
  assert.ok(Math.abs(hectares(sq) - 1) < 0.001)
  assert.equal(errorFor(sq), '')
  assert.ok(errorFor([sq[0], sq[2], sq[1], sq[3]]))
  assert.ok(errorFor([]))
  assert.ok(contains(sq, extent(sq).center))
  assert.ok(constraints(p)[0].overlap)
  assert.ok(constraints(seed()[1]).every((a) => !a.overlap))
})
test('Scores, routing and season replay use consistent units', () => {
  const s = soilFor(p)
  assert.equal(s.cells.length, 25)
  assert.equal(s.avg, 84)
  assert.ok(s.active.every((a) => a.value >= 0 && a.value <= 100 && a.value <= s.best.value))
  const rows = margins(p.crop, centerOf(p))
  assert.equal(rows.length, 3)
  assert.ok(rows.every((a) => a.net === a.price - a.handling - a.transport))
  assert.ok(replay(p, { ...baseCase, method: 'drip' }).water < replay(p, baseCase).water)
  assert.ok(replay(p, { ...baseCase, late: true }).tons < replay(p, baseCase).tons)
})
test('Upcoming hourly horizon and fail closed on direction or rain', () => {
  const checks = drift(p, now)
  assert.equal(checks.checks.length, 24)
  assert.ok(checks.checks.every((v) => new Date(v.time) >= now))
  for (const [toward, rain] of [
    [75, 0],
    [270, 100],
  ]) {
    const w = drift(p, now, {
      forecast: (o, d, t) =>
        weatherSource.forecast(o, d, t).map((a) => ({ ...a, wind: 6, humidity: 60, rain, toward })),
    })
    assert.equal(w.candidate, null)
  }
})
test('Official MCP SDK client performs handshake, lists schemas and reads resources through Streamable HTTP', async () => {
  const { store, token } = await setup()
  const client = new Client({ name: 'demo-test', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(new URL(url), {
    requestInit: { headers: { Authorization: 'Bearer ' + token } },
    fetch: (input, init) => rpc(new Request(input, init), store),
  })
  await client.connect(transport)
  const { tools } = await client.listTools()
  assert.equal(tools.length, 6)
  assert.ok(tools.every((t) => t.inputSchema.additionalProperties === false))
  const { resources } = await client.listResources()
  assert.equal(resources.length, 6)
  const res = await client.readResource({ uri: resources[0].uri })
  assert.equal(res.contents.length, 1)
  const info = await client.callTool({ name: 'get_soil_suitability', arguments: demo })
  assert.equal((info.structuredContent as { average: number }).average, telemetry(p, now).soil.avg)
  await client.close()
})
test('Five reads, strict argument checks, audit and tool-level denial', async () => {
  const { tool, owner, call, store } = await setup()
  const point = centerOf(p)
  const reads = {
    get_soil_suitability: demo,
    get_field_boundaries: demo,
    get_weather_forecast: { ...point, days: 2 },
    get_spray_window: demo,
    get_mandi_net_margins: { ...point, crop: p.crop },
  }
  for (const [name, args] of Object.entries(reads)) {
    assert.equal((await tool(name, args)).result.isError, false)
    assert.equal((await tool(name, { ...args, admin: true })).result.isError, true)
  }
  assert.equal((await tool('get_weather_forecast', { ...point, days: 8 })).result.isError, true)
  await owner({ action: 'scope', tool: 'get_soil_suitability', on: false })
  assert.equal((await tool('get_soil_suitability', demo)).result.isError, true)
  assert.ok((await (await call('resources/read', { uri: 'agri://parcel/lam-east/soil' })).json()).error)
  const { state } = await store.read()
  assert.equal(state.log.filter((l) => l.outcome === 'denied').length, 2)
  assert.equal(state.plans.length, 0)
})
test('A token cannot approve a draft. Owner records one decision only', async () => {
  const { tool, owner, token, store } = await setup()
  const result = (await tool('propose_farm_plan', proposal)).result.structuredContent
  assert.equal(result.executed, false)
  assert.equal(result.plan.status, 'pending_approval')
  const op = { action: 'decision', draft: result.plan.id, approve: true }
  assert.equal((await owner(op, token)).status, 403)
  assert.ok((await tool('approve_farm_plan', op)).error)
  const responses = await Promise.all([owner(op), owner({ ...op, approve: false })])
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409])
  const { state } = await store.read()
  assert.ok(state.plans[0].decided)
  assert.ok(!JSON.stringify(state).includes(token))
})
test('Edited parcels are visible through MCP and invalidate stale proposals', async () => {
  const { tool, owner } = await setup()
  const { plan } = (await tool('propose_farm_plan', proposal)).result.structuredContent
  assert.equal((await owner({ action: 'save', ...p, name: 'East bed' })).status, 200)
  assert.equal((await tool('get_field_boundaries', demo)).result.structuredContent.name, 'East bed')
  assert.equal((await owner({ action: 'decision', draft: plan.id, approve: true })).status, 409)
  assert.equal((await owner({ action: 'decision', draft: plan.id, approve: false })).status, 200)
})
test('Revocation, rotation, unknown tokens and cross-origin denial', async () => {
  const { call, owner, store } = await setup()
  assert.equal((await call('tools/list', {}, 'bad')).status, 401)
  const { token } = await (await owner({ action: 'token', command: 'issue' })).json()
  assert.equal((await call('tools/list')).status, 401)
  assert.equal((await call('tools/list', {}, token)).status, 200)
  await owner({ action: 'token', command: 'revoke' })
  assert.equal((await call('tools/list', {}, token)).status, 401)
  assert.equal(
    (await rpc(new Request(url, { headers: { Origin: 'https://example.org' } }), store)).status,
    403,
  )
})
test('Untrusted client cannot use an unpaired owner route with an existing owner', async () => {
  const { store } = await setup()
  const r = await workspace(
    new Request(url, {
      method: 'POST',
      headers: { 'x-agri-ui': '1', 'content-type': 'application/json' },
      body: '{"action":"pair"}',
    }),
    store,
  )
  assert.equal(r.status, 401)
})
