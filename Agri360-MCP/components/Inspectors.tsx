'use client'
import { useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Wind,
  CloudRain,
  Droplets,
  Leaf,
  MapPinned,
  TriangleAlert,
  Copy,
  KeyRound,
  Plug,
  ClipboardCheck,
  Scale,
  Sprout,
  Route,
  LandPlot,
  Bug,
  Grid2x2,
  X,
} from 'lucide-react'
import type { Snapshot, Scenario } from '@/lib/services'
import { compare, models, indiaTime, replay, baseCase } from '@/lib/services'
import { hectares, centerOf, round } from '@/lib/geo'
import { Workspace, Edit, tools, titles, Tool } from '@/lib/contracts'
import { Layer, Layers, color } from './Map'

const INR = (n: number) => '₹' + n.toLocaleString('en-IN')
const cards = [
  { key: 'soil', name: 'Micro-zone suitability', desc: 'Soil, terrain & drainage', icon: Grid2x2 },
  { key: 'near', name: 'Neighbour radar', desc: 'Crop rotation & pest sightings', icon: Bug },
  { key: 'buyers', name: 'Market access', desc: 'Mandi prices & travel time', icon: Route },
  { key: 'flags', name: 'Boundary checks', desc: 'Flood zones, buffers & channels', icon: LandPlot },
] as const
function Switch({
  on,
  change,
  label,
  disabled = false,
}: {
  on: boolean
  change: () => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      className="switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={change}
      disabled={disabled}
    >
      <i />
    </button>
  )
}
function Gauge({ n }: { n: number }) {
  return (
    <div className="gauge">
      <svg viewBox="0 0 90 90" aria-hidden="true">
        <circle cx="45" cy="45" r="39" stroke="#ffffff30" fill="none" strokeWidth="6" />
        <circle
          cx="45"
          cy="45"
          r="39"
          stroke="#cefa75"
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={n * 2.45 + ' 248'}
          transform="rotate(-90 45 45)"
        />
      </svg>
      <strong>{n}</strong>
      <small>/ 100</small>
    </div>
  )
}
export function LayerPanel({
  d,
  layers,
  toggle,
  zone,
  pick,
  start,
}: {
  start: Layer | null
  d: Snapshot
  layers: Layers
  toggle: (l: Layer) => void
  zone: string
  pick: (z: string) => void
}) {
  const [open, setOpen] = useState<Layer | null>(start),
    p = d.parcel,
    soil = d.soil
  const selected = soil.active.find((z) => z.zone === zone) ?? soil.best
  const overlap = d.flags.filter((f) => f.overlap).length
  return (
    <>
      <div className="overview flex items-center justify-between">
        <div className="relative">
          <span className="eyebrow">
            <MapPinned />{' '}
            {p.id === 'lam-east' && p.revision === 1
              ? 'GUNTUR · ANDHRA PRADESH'
              : 'PARCEL · ' + p.id.toUpperCase()}
          </span>
          <h1>{p.name}</h1>
          <p>
            <Sprout />
            {p.crop}
            <i />
            {hectares(p.points).toFixed(2)} ha
          </p>
        </div>
        <div className="text-center relative">
          <Gauge n={soil.avg} />
          <span className="scoreTitle">Suitability</span>
        </div>
      </div>
      <div className="lineTitle">
        <h2>Map layers</h2>
        <span>{Object.values(layers).filter(Boolean).length} active</span>
      </div>
      <div className="layerList">
        {cards.map((c) => {
          const k = c.key,
            on = layers[k],
            expanded = open === k && on
          return (
            <div key={k} className={'layer ' + (on ? 'selected ' : '') + k}>
              <div className="flex items-center gap-3">
                <button
                  aria-expanded={expanded}
                  className="layerText"
                  onClick={() => {
                    setOpen(expanded ? null : k)
                    if (!on) toggle(k)
                  }}
                >
                  <span className="layerIcon">
                    <c.icon />
                  </span>
                  <span className="copy">
                    <b>{c.name}</b>
                    <small>{c.desc}</small>
                  </span>
                  {expanded ? <ChevronUp /> : <ChevronDown />}
                </button>
                <Switch
                  label={c.name}
                  on={on}
                  change={() => {
                    toggle(k)
                    setOpen(on ? null : k)
                  }}
                />
              </div>
              {expanded && (
                <div className="layerMore">
                  {k === 'soil' && (
                    <>
                      <p>
                        Scores use cell centres in the parcel. Pick a square on the map or choose a zone
                        below.
                      </p>
                      <div className="zoneGrid">
                        {soil.cells.map((a) => (
                          <button
                            aria-label={a.zone + ' · ' + a.value}
                            key={a.zone}
                            disabled={!a.inside}
                            className={a.zone === selected.zone ? 'focused' : ''}
                            style={{
                              background: a.inside ? color(a.value) : '#e5ece7',
                              color: a.value >= 90 ? 'white' : '#15341f',
                            }}
                            onClick={() => pick(a.zone)}
                          >
                            {a.inside ? a.zone : '–'}
                          </button>
                        ))}
                      </div>
                      <small>
                        Model weights · Drainage 33%, texture 20%, slope 19%, groundwater proxy 16%,
                        elevation 12%.
                      </small>
                    </>
                  )}
                  {k === 'near' && (
                    <>
                      {d.near.map((n) => (
                        <div className="subrow" key={n.id}>
                          <b>
                            {n.id} · {n.dist} m
                          </b>
                          <span>
                            {n.prev} → {n.crop}
                          </span>
                          <small>
                            {n.pest
                              ? n.pest + ' sighting · 90 / 150 m rings'
                              : n.sensitive
                                ? 'Sensitive neighbour'
                                : 'No reports'}
                          </small>
                        </div>
                      ))}
                      <small>Anonymous sample plots. Distances are between plot centres.</small>
                    </>
                  )}
                  {k === 'buyers' && (
                    <>
                      <p>
                        {p.crop} · one 100 kg load. Modelled routes at 32 km/h. The rings show 15 and 30
                        minutes.
                      </p>
                      {d.buyers.map((a) => (
                        <div className="subrow" key={a.name}>
                          <b>{a.name}</b>
                          <strong>{INR(a.net)} net</strong>
                          <small>
                            {a.kind} · {a.km} km · {a.minutes} min
                          </small>
                          <small>
                            {INR(a.price)} less {INR(a.transport)} transport and {INR(a.handling)}{' '}
                            handling.
                          </small>
                        </div>
                      ))}
                      <small>
                        Illustrative quotes before production costs. Route lines show direction only.
                      </small>
                    </>
                  )}
                  {k === 'flags' && (
                    <>
                      {d.flags.map((f) => (
                        <div className="subrow" key={f.name}>
                          <b>{f.name}</b>
                          <span className={f.overlap ? 'warn' : ''}>
                            {f.overlap ? 'Overlap' : 'No overlap'}
                          </span>
                        </div>
                      ))}
                      <small>
                        Sample boundaries near Lam. An empty map outside the sample area gives no legal
                        clearance.
                      </small>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {layers.soil && (
        <section className="zoneBox">
          <div className="lineTitle">
            <h2>{selected.zone === soil.best.zone ? 'Best micro-zone' : 'Selected zone'}</h2>
            <span className="chip">
              {selected.zone} · {selected.value}/100
            </span>
          </div>
          <div className="metrics">
            <div>
              <small>Texture</small>
              <b>{selected.texture}</b>
            </div>
            <div>
              <small>Elevation</small>
              <b>{selected.elevation} m</b>
            </div>
            <div>
              <small>Slope</small>
              <b>{selected.slope}%</b>
            </div>
          </div>
          <div className="barrow">
            <span>Drainage</span>
            <progress value={selected.drainage} max={100} />
            <b>{selected.drainage}</b>
          </div>
          <div className="barrow">
            <span>Groundwater proxy</span>
            <progress value={selected.groundwater} max={100} />
            <b>{selected.groundwater}</b>
          </div>
        </section>
      )}
      {overlap > 0 && (
        <button
          className="alert"
          onClick={() => {
            if (!layers.flags) toggle('flags')
            setOpen('flags')
          }}
        >
          <TriangleAlert />
          {overlap} boundary overlap{overlap === 1 ? '' : 's'} · Review on map
        </button>
      )}
    </>
  )
}
export function Copilot({ d }: { d: Snapshot }) {
  const [s, set] = useState<Scenario>({ ...baseCase, method: 'drip' }),
    [expanded, expand] = useState(false)
  const { checks, candidate } = d.spray,
    base = replay(d.parcel, { ...baseCase, week: s.week }),
    out = replay(d.parcel, s)
  const nextDay =
    candidate &&
    new Date(Date.parse(candidate.time) + 19800000).getUTCDate() !==
      new Date(Date.parse(d.asOf) + 19800000).getUTCDate()
  const rows = expanded ? checks : checks.slice(0, 3)
  return (
    <>
      <h1>Copilot &amp; what-if</h1>
      <p className="intro">Weather screen and season replay for {d.parcel.name}.</p>
      <div className="panel heroPanel">
        <h3>
          <Wind />
          Spray window
        </h3>
        <strong className="big">
          {candidate
            ? (nextDay ? 'Tomorrow' : 'Today') + ' · ' + indiaTime(candidate.time) + ' IST'
            : 'Hold · no match'}
        </strong>
        <p>
          {candidate
            ? 'Lowest simulated drift score. Wind clears the simulated neighbour screen and the short rain check passes.'
            : 'None of the next 24 hours pass every demo check.'}
        </p>
        {candidate && (
          <div className="metrics">
            <div>
              <small>
                <Wind /> Wind
              </small>
              <b>{candidate.wind} km/h</b>
            </div>
            <div>
              <small>
                <Droplets /> Humidity
              </small>
              <b>{candidate.humidity}%</b>
            </div>
            <div>
              <small>
                <CloudRain /> Rain
              </small>
              <b>{candidate.rain}%</b>
            </div>
          </div>
        )}
      </div>
      <div className="lineTitle">
        <h2>Hourly checks</h2>
        <button className="textBtn" onClick={() => expand(!expanded)}>
          {expanded ? 'Show less' : 'All 24 hours'}
        </button>
      </div>
      {rows.map((h) => (
        <div key={h.time} className="hour">
          <b>{indiaTime(h.time)}</b>
          <div>
            <span>{h.reasons.length ? h.reasons.join(' · ') : 'Passes demo filters'}</span>
            <small>
              {h.wind} km/h toward {h.toward}° · RH {h.humidity}% · Rain {h.rain}%
            </small>
          </div>
        </div>
      ))}
      <details>
        <summary>Screening assumptions</summary>
        <p>
          Illustrative filters use 07–18 IST, wind 4–12 km/h, 50–88% humidity and less than 35% rain
          chance in each of three hours. Hold for wind within 40° of a sensitive plot under 650 m away.
          These limits are arbitrary demo values.
        </p>
      </details>
      <p className="caution">{d.spray.warning}</p>
      <div className="lineTitle">
        <h2>Season replay</h2>
        <span>Week {s.week} / 16</span>
      </div>
      <input
        type="range"
        aria-label="Season week"
        min="1"
        max="16"
        value={s.week}
        onChange={(e) => set({ ...s, week: +e.target.value })}
      />
      <div className="segments">
        {(['drip', 'flood'] as const).map((method) => (
          <button key={method} aria-pressed={s.method === method} onClick={() => set({ ...s, method })}>
            {method === 'drip' ? 'Drip irrigation' : 'Flood irrigation'}
          </button>
        ))}
      </div>
      {(['late', 'intercrop'] as const).map((k) => (
        <label className="checkline" key={k}>
          <input type="checkbox" checked={s[k]} onChange={() => set({ ...s, [k]: !s[k] })} />
          {k === 'late' ? 'Stagger sowing by two weeks' : 'Intercrop with pulses'}
        </label>
      ))}
      <div className="compareGrid">
        <small>Estimate</small>
        <small>Baseline</small>
        <small>Scenario</small>
        {(['tons', 'water', 'risk'] as const).map((k, i) => (
          <div className="contents" key={k}>
            <span>{['Harvest (t)', 'Water (m³)', 'Risk / 100'][i]}</span>
            <b>{base[k].toLocaleString('en-IN')}</b>
            <b>{out[k].toLocaleString('en-IN')}</b>
          </div>
        ))}
      </div>
      <p className="footnote">
        Cumulative main crop vs. flood irrigation with on-time sowing and no intercrop. Illustrative
        model, unvalidated in the field.
      </p>
    </>
  )
}
export type Actions = {
  save: (op: Edit) => Promise<boolean>
  notify: (s: string) => void
  offline: boolean
  state: Workspace
}
export async function copy(text: string, notify: (v: string) => void) {
  try {
    await navigator.clipboard.writeText(text)
    notify('Copied to clipboard.')
  } catch {
    notify('Select the text and copy it manually.')
  }
}
export function Vault({
  d,
  state,
  save,
  offline,
  notify,
  token,
  openAudit,
}: { d: Snapshot; token: string; openAudit: () => void } & Actions) {
  const [chosen, choose] = useState<Tool>('get_soil_suitability'),
    [answer, show] = useState(''),
    [busy, wait] = useState(false),
    [reveal, toggle] = useState(false)
  const home = typeof window === 'undefined' ? '' : location.origin,
    endpoint = home + '/api/mcp'
  const active = state.until > Date.now() && !!state.fingerprint,
    usable = active && !!token && token.endsWith(state.fingerprint)
  const config = (expose: boolean) =>
    JSON.stringify(
      {
        mcpServers: {
          agri360: {
            type: 'http',
            url: endpoint,
            headers: { Authorization: 'Bearer ' + (usable && expose ? token : '<SESSION_TOKEN>') },
          },
        },
      },
      null,
      2,
    )
  const p = d.parcel,
    pt = centerOf(p)
  const args =
    chosen === 'get_weather_forecast'
      ? { ...pt, days: 1 }
      : chosen === 'get_mandi_net_margins'
        ? { ...pt, crop: p.crop }
        : chosen === 'propose_farm_plan'
          ? {
              parcel_id: p.id,
              crop: p.crop,
              irrigation_type: 'drip',
              spray_schedule: 'Hold for field inspection',
            }
          : { parcel_id: p.id }
  async function run() {
    wait(true)
    show('')
    try {
      const r = await fetch('/api/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: 'Bearer ' + token,
        },
        body: JSON.stringify({
          id: 1,
          jsonrpc: '2.0',
          method: 'tools/call',
          params: { name: chosen, arguments: args },
        }),
      })
      const obj = await r.json()
      show(JSON.stringify(obj.result?.structuredContent ?? obj.result?.content ?? obj.error, null, 2))
      if (chosen === 'propose_farm_plan' && obj.result?.structuredContent?.plan)
        notify('Draft added to the approval queue.')
    } catch {
      show('Unable to reach the server.')
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <h1>MCP vault</h1>
      <p className="intro">
        Connect a client over Streamable HTTP. Parcel ID <code>{p.id}</code>
      </p>
      <div className="panel">
        <h3>
          <Plug />
          Endpoint
        </h3>
        <div className="address">
          <code>{endpoint}</code>
          <button aria-label="Copy URL" onClick={() => copy(endpoint, notify)}>
            <Copy />
          </button>
        </div>
        {home.includes('chatgpt.site') && (
          <p className="footnote">
            The private host also requires site access. Use the local Node app for an external client, or
            use the site’s own MCP connection.
          </p>
        )}
        <h3>
          <KeyRound />
          Session token
        </h3>
        <p>
          {active
            ? '••••' + state.fingerprint + ' · Expires ' + new Date(state.until).toLocaleString('en-IN')
            : 'No active session. Tokens last 24 hours.'}
        </p>
        <div className="flex gap-2 mt-3">
          <button
            className="primary"
            disabled={offline}
            onClick={() => save({ action: 'token', command: 'issue' })}
          >
            <KeyRound />
            {active ? 'Rotate token' : 'Issue token'}
          </button>
          <button
            className="secondary"
            disabled={!active || offline}
            onClick={() => save({ action: 'token', command: 'revoke' })}
          >
            Revoke
          </button>
        </div>
        <p className="footnote">
          Rotating replaces the previous session. Copy your config before reloading. Tokens are hidden
          after refresh.
        </p>
        <div className="lineTitle">
          <b>Client JSON</b>
          <button className="textBtn" disabled={!usable} onClick={() => toggle(!reveal)}>
            {reveal ? 'Hide' : 'Reveal'}
          </button>
        </div>
        <pre>{config(reveal)}</pre>
        <button className="secondary w-full" onClick={() => copy(config(true), notify)}>
          <Copy />
          {usable ? 'Copy config with token' : 'Copy template'}
        </button>
      </div>
      <div className="lineTitle">
        <h2>Tool permissions</h2>
        <span>All clients</span>
      </div>
      {tools.map((t) => (
        <div className="permission" key={t}>
          <div>
            <b>{titles[t]}</b>
            <small>{t}</small>
          </div>
          <Switch
            label={titles[t]}
            on={state.scopes[t]}
            disabled={offline}
            change={() => save({ action: 'scope', tool: t, on: !state.scopes[t] })}
          />
        </div>
      ))}
      <p className="footnote">
        Revoking a read tool also hides its corresponding resources. A proposed plan always needs human
        review.
      </p>
      <div className="lineTitle">
        <h2>Test a tool</h2>
      </div>
      <select
        aria-label="Test tool"
        className="w-full"
        value={chosen}
        onChange={(e) => {
          choose(e.target.value as Tool)
          show('')
        }}
      >
        {tools.map((t) => (
          <option key={t} value={t}>
            {titles[t]}
          </option>
        ))}
      </select>
      <pre>{JSON.stringify(args, null, 2)}</pre>
      <div className="flex gap-2">
        <button
          className="primary"
          disabled={!usable || offline || busy || !state.scopes[chosen]}
          onClick={run}
        >
          {chosen === 'propose_farm_plan' ? 'Send draft' : 'Run tool'}
        </button>
        <button className="secondary" onClick={openAudit}>
          View audit
        </button>
      </div>
      {!usable && <p className="footnote">Issue or rotate a token to test locally.</p>}
      {answer && <pre>{answer}</pre>}
    </>
  )
}
export function Review({ state, offline, save, d }: { d: Snapshot } & Actions) {
  const [left, a] = useState<string>(models[0]),
    [right, b] = useState<string>(models[1]),
    [result, set] = useState<ReturnType<typeof compare>[]>([])
  const [limit, more] = useState(15)
  const pending = state.plans.filter((t) => t.status === 'pending_approval')
  return (
    <>
      <h1>Audit &amp; arena</h1>
      <p className="intro">Every proposed plan stops here. Approving records a decision only.</p>
      <div className="lineTitle">
        <h2>Approval queue</h2>
        <span className="chip">{pending.length} pending</span>
      </div>
      {!pending.length && (
        <div className="panel flex gap-3">
          <ClipboardCheck />
          <p>No drafts waiting. Try Propose a plan in the MCP vault.</p>
        </div>
      )}
      {pending.map((t) => (
        <div key={t.id} className="panel">
          <h3>
            <Leaf />
            {t.crop} · {t.irrigation_type}
          </h3>
          <p>
            {state.parcels.find((p) => p.id === t.parcel_id)?.name} · Revision {t.revision}
          </p>
          <p>{t.spray_schedule}</p>
          <small>{new Date(t.created).toLocaleString()}</small>
          <div className="flex gap-2 mt-3">
            {[true, false].map((approve) => (
              <button
                className={approve ? 'primary' : 'secondary'}
                key={String(approve)}
                disabled={offline}
                onClick={() => save({ action: 'decision', draft: t.id, approve })}
              >
                {approve ? <Check /> : <X />}
                {approve ? 'Approve' : 'Reject'}
              </button>
            ))}
          </div>
        </div>
      ))}
      {state.plans.length > pending.length && (
        <details>
          <summary>Reviewed plans</summary>
          {state.plans
            .filter((t) => t.decided)
            .map((t) => (
              <p key={t.id}>
                {t.crop} · {t.parcel_id} · {t.status} · {new Date(t.decided!).toLocaleString()}
              </p>
            ))}
        </details>
      )}
      <div className="lineTitle">
        <h2>Model arena</h2>
        <span>Simulated adapters</span>
      </div>
      <div className="arena">
        {[left, right].map((m, i) => (
          <select
            aria-label={'Adapter ' + (i + 1)}
            key={i}
            value={m}
            onChange={(e) => {
              ;(i ? b : a)(e.target.value)
              set([])
            }}
          >
            {models.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ))}
      </div>
      <button
        className="primary w-full mt-3"
        disabled={left === right}
        onClick={() => set([compare(d, left), compare(d, right)])}
      >
        <Scale />
        Compare on {d.parcel.name}
      </button>
      {result.length === 2 && (
        <>
          {(['crop', 'irrigation', 'spray'] as const).map((k) => (
            <div className={'verdict ' + (result[0][k] === result[1][k] ? 'agree' : '')} key={k}>
              <small>
                {k} · {result[0][k] === result[1][k] ? 'Agree' : 'Differ'}
              </small>
              <div className="arena">
                {result.map((m, i) => (
                  <b key={i}>{m[k]}</b>
                ))}
              </div>
            </div>
          ))}
          <div className="arena">
            {result.map((m, i) => (
              <small key={i}>{m.reason}</small>
            ))}
          </div>
        </>
      )}
      <p className="footnote">
        Both rulesets use the same field snapshot. No model provider or chemical service is contacted.
      </p>
      <div className="lineTitle">
        <h2>Audit log</h2>
        <span>{state.log.length} events</span>
      </div>
      {!state.log.length && <p>Tool calls and decisions will appear here.</p>}
      {state.log.slice(0, limit).map((l, i) => (
        <details key={l.time + i}>
          <summary>
            <b>{l.name}</b> · {l.outcome}
          </summary>
          <small>
            {new Date(l.time).toLocaleString()} · {l.access} · {l.source}
          </small>
          <pre>{JSON.stringify(l.args, null, 2)}</pre>
        </details>
      ))}
      {state.log.length > limit && (
        <button className="secondary" onClick={() => more(limit + 25)}>
          Show more
        </button>
      )}
    </>
  )
}
