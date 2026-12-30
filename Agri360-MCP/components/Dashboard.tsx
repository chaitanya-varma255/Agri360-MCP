'use client'
import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import {
  Layers3,
  Wind,
  ShieldCheck,
  ChartNoAxesCombined,
  MapPin,
  CloudCheck,
  CloudOff,
  MessageSquareText,
  Play,
  PanelRightClose,
  PanelRightOpen,
  Copy,
  Volume2,
  ChevronDown,
  X,
  Check,
} from 'lucide-react'
import { type Workspace, type Edit, type Result, view, empty } from '@/lib/contracts'
import { telemetry, type Snapshot, indiaTime } from '@/lib/services'
import { FieldMap, Layer, Layers } from './Map'
import { Copilot, LayerPanel, Review, Vault, copy } from './Inspectors'
const defaults: Layers = { soil: true, near: false, buyers: false, flags: false }
const tabs = [
  ['Layers', Layers3],
  ['Copilot', Wind],
  ['MCP vault', ShieldCheck],
  ['Audit & arena', ChartNoAxesCombined],
] as const
const walkthrough = [
  [
    'Read the field',
    'Select a coloured cell to see its soil texture and slope. Green cells score higher.',
  ],
  ['Check the boundary', 'Look for the striped flood zone cutting across the south edge.'],
  [
    'Compare buyers',
    'The rings estimate travel time. Check which buyer pays most after transport and handling.',
  ],
  ['Replay the season', 'Compare drip and flood irrigation, then move the week slider.'],
  [
    'Connect an agent',
    'Issue a token. Below the permissions, select Propose a plan and send a test draft.',
  ],
  [
    'Make the decision',
    'Inspect the draft, approve or reject it and compare two simulated models. Nothing runs automatically.',
  ],
]
const key = 'agri360.snapshot.v1'
async function request(op?: Edit | { action: 'pair' }, password?: string) {
  const r = await fetch('/api/workspace', {
    method: op ? 'POST' : 'GET',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'x-agri-ui': '1',
      ...(password ? { 'x-agri-key': password } : {}),
    },
    body: op ? JSON.stringify(op) : undefined,
  })
  const data: Result = await r.json()
  if (!r.ok)
    throw Object.assign(new Error(data.message || 'Dashboard unavailable'), { status: r.status })
  return data
}
export default function Dashboard() {
  const [state, setState] = useState<Workspace>(() => view(empty())),
    [id, select] = useState('lam-east')
  const [tab, setTab] = useState(0),
    [layers, setLayers] = useState(defaults),
    [zone, setZone] = useState(''),
    [collapsed, fold] = useState(false)
  const [status, connect] = useState<'connecting' | 'live' | 'offline' | 'locked'>('connecting'),
    [cache, cached] = useState(false),
    [stamp, setStamp] = useState(0)
  const [notice, tell] = useState(''),
    [token, setToken] = useState(''),
    [tour, step] = useState(-1),
    [password, pass] = useState(''),
    [summary, summarize] = useState(false)
  const [sample, setSample] = useState(false)
  const [saved, setSaved] = useState<Snapshot | null>(null)
  const epoch = useRef(0),
    current = useRef(''),
    toast = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    dialog = useRef<HTMLDialogElement>(null),
    panel = useRef<HTMLDivElement>(null)
  const notify = useCallback((msg: string) => {
    tell(msg)
    clearTimeout(toast.current)
    toast.current = setTimeout(() => tell(''), 4000)
  }, [])
  const offline = status !== 'live'
  const demo = useMemo(() => empty().parcels[0], [])
  const local = offline && sample ? demo : (state.parcels.find((a) => a.id === id) ?? state.parcels[0])
  const fresh = useMemo(
    () => telemetry(local, new Date(stamp || Date.UTC(2026, 11, 29))),
    [stamp, local],
  )
  const snapshot = offline && saved && !sample ? saved : fresh
  const p = snapshot.parcel,
    plans = state.plans.filter((t) => t.status === 'pending_approval').length
  const useResult = useCallback((data: Result) => {
    const raw = JSON.stringify(data.state)
    if (raw !== current.current) {
      current.current = raw
      setState(data.state)
    }
    setSample(false)
    connect('live')
    if (data.token) setToken(data.token)
    if (data.selected) select(data.selected)
  }, [])
  const lock = useRef(false)
  useEffect(() => {
    let active = true,
      running = false,
      attempted = false
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator)
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    try {
      const s = JSON.parse(localStorage.getItem(key) || 'null')
      if (s?.parcel?.points?.length && s?.spray?.checks && s?.soil?.cells && s?.buyers && s?.flags) {
        setSaved(s)
        select(s.parcel.id)
        cached(true)
      }
    } catch {}
    const refresh = async () => {
      if (running || lock.current) return
      if (!navigator.onLine) {
        connect('offline')
        return
      }
      running = true
      const snapshotVersion = epoch.current
      try {
        let result: Result
        try {
          result = await request()
        } catch (e) {
          if (!active || (e as { status: number }).status !== 401 || attempted) throw e
          attempted = true
          result = await request({ action: 'pair' })
        }
        if (active && !lock.current && snapshotVersion === epoch.current) {
          useResult(result)
          setStamp(Math.floor(Date.now() / 60000) * 60000)
        }
      } catch (e) {
        if (active) {
          const code = (e as { status: number }).status
          connect(code === 401 || code === 403 ? 'locked' : 'offline')
        }
      } finally {
        running = false
      }
    }
    const lost = () => connect('offline')
    refresh()
    const timer = setInterval(refresh, 3500)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', lost)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', lost)
    }
  }, [useResult])
  useEffect(() => {
    if (offline || !stamp) return
    try {
      localStorage.setItem(key, JSON.stringify(snapshot))
      cached(true)
      setSaved(snapshot)
    } catch {
      cached(false)
      setSaved(snapshot)
    }
  }, [snapshot, offline, stamp])
  useEffect(() => {
    setZone('')
    panel.current?.scrollTo(0, 0)
  }, [p.id, p.revision])
  useEffect(() => {
    if (summary) dialog.current?.showModal()
    else dialog.current?.close()
  }, [summary])
  async function save(op: Edit) {
    if (offline || lock.current) return false
    lock.current = true
    epoch.current++
    try {
      const r = await request(op)
      useResult(r)
      if (op.action === 'token' && op.command === 'revoke') setToken('')
      if (op.action !== 'tour')
        notify(
          op.action === 'decision'
            ? 'Decision recorded. No action was executed.'
            : op.action === 'save'
              ? 'Parcel saved.'
              : op.action === 'token'
                ? op.command === 'issue'
                  ? 'Token issued. Copy it before reloading.'
                  : 'Session revoked.'
                : 'Permissions updated.',
        )
      return true
    } catch (e) {
      notify((e as Error).message)
      return false
    } finally {
      lock.current = false
    }
  }
  function activate(n: number) {
    setTab(n)
    fold(false)
    panel.current?.scrollTo(0, 0)
  }
  function show(n: number) {
    step(n)
    activate(n < 3 ? 0 : n - 2)
    setLayers({ ...defaults, soil: n !== 2, flags: n === 1, buyers: n === 2 })
  }
  async function tourStart() {
    if (!offline && !(await save({ action: 'tour' }))) return
    if (offline) setSample(true)
    select('lam-east')
    setZone('')
    show(0)
  }
  function toggle(k: Layer) {
    setLayers((prev) => ({ ...prev, [k]: !prev[k] }))
  }
  const chooseZone = (z: string) => {
    activate(0)
    setZone(z)
    setTimeout(
      () =>
        panel.current
          ?.querySelector('.zoneBox')
          ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
      60,
    )
  }
  const candidate = snapshot.spray.candidate
  const sms =
    'Demo · ' +
    p.name +
    ' scores ' +
    snapshot.soil.avg +
    '/100. Check zone ' +
    snapshot.soil.best.zone +
    '. ' +
    (snapshot.flags.some((f) => f.overlap) ? 'Review mapped overlaps. ' : 'Check local boundaries. ') +
    (candidate
      ? 'Recheck weather ' +
        new Date(candidate.time).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          timeZone: 'Asia/Kolkata',
        }) +
        ' at ' +
        indiaTime(candidate.time) +
        ' IST.'
      : 'No forecast match today.') +
    ' No spray approval.'
  const actions = { save, offline, state, notify }
  return (
    <main className="shell">
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 40 40" aria-hidden="true">
            <rect width="40" height="40" rx="12" fill="#183e30" />
            <path
              d="M5 29Q15 28 25 16L34 18Q22 34 5 32ZM5 21Q17 20 24 7L32 9Q23 23 5 25ZM5 14Q12 13 15 7H21Q17 16 5 18Z"
              fill="#cff47b"
            />
          </svg>
          <strong>Agri360</strong>
          <span>MCP</span>
        </div>
        <div className="selectFarm">
          <MapPin />
          <select
            aria-label="Active parcel"
            value={p.id}
            disabled={offline}
            onChange={(e) => {
              select(e.target.value)
              step(-1)
              setLayers(defaults)
            }}
          >
            {(offline ? [p] : state.parcels).map((a) => (
              <option value={a.id} key={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
        <div className="topActions">
          <button className={'health ' + (offline ? 'off' : '')} onClick={() => activate(2)}>
            <i />
            {status === 'live' ? 'MCP online' : status === 'connecting' ? 'Connecting' : 'MCP offline'}
          </button>
          <span
            className="cache"
            aria-label={cache ? 'Active parcel cached' : 'Cache unavailable'}
            title={cache ? 'Current parcel cached in this browser' : 'No local snapshot available'}
          >
            {offline ? <CloudOff /> : <CloudCheck />}
            <span>{status === 'offline' ? 'Offline mode' : cache ? 'Cached' : 'No cache'}</span>
          </span>
          <button className="tourBtn" onClick={tourStart}>
            <Play />
            <span>Quick demo tour</span>
            <span className="short">Tour</span>
          </button>
        </div>
      </header>
      {status === 'offline' && (
        <div className="offline">
          Offline mode ·{' '}
          {saved && !sample ? 'Snapshot from ' + new Date(saved.asOf).toLocaleString() : 'Sample parcel'}{' '}
          · Changes and agent calls paused
        </div>
      )}
      <div className={'work ' + (collapsed ? 'folded' : '')}>
        <FieldMap
          key={tour === 0 ? 'tour' : 'work'}
          data={snapshot}
          layers={layers}
          onZone={chooseZone}
          zone={zone}
          save={save}
          offline={offline}
          notify={notify}
        />
        <button
          className="fold"
          title={collapsed ? 'Open inspector' : 'Collapse inspector'}
          aria-label={collapsed ? 'Open inspector' : 'Collapse inspector'}
          onClick={() => fold(!collapsed)}
        >
          {collapsed ? <PanelRightOpen /> : <PanelRightClose />}
        </button>
        {!collapsed && (
          <aside>
            <nav className="tabs">
              {tabs.map(([name, Icon], i) => (
                <button key={i} aria-pressed={tab === i} onClick={() => activate(i)}>
                  <Icon />
                  <span>{name}</span>
                  {i === 3 && plans > 0 && <strong>{plans}</strong>}
                </button>
              ))}
            </nav>
            {tour >= 0 && (
              <div className="tourNote">
                <div className="flex items-center justify-between">
                  <b>
                    {tour + 1}/6 · {walkthrough[tour][0]}
                  </b>
                  <button aria-label="End tour" onClick={() => step(-1)}>
                    <X />
                  </button>
                </div>
                <p>{walkthrough[tour][1]}</p>
                <div className="flex gap-2 justify-end">
                  {tour > 0 && <button onClick={() => show(tour - 1)}>Back</button>}
                  <button className="primary" onClick={() => (tour === 5 ? step(-1) : show(tour + 1))}>
                    {tour === 5 ? 'Finish' : 'Next'}
                  </button>
                </div>
              </div>
            )}
            <div className="panelBody" ref={panel}>
              {tab === 0 && (
                <LayerPanel
                  key={tour}
                  start={tour === 1 ? 'flags' : tour === 2 ? 'buyers' : null}
                  d={snapshot}
                  layers={layers}
                  toggle={toggle}
                  zone={zone}
                  pick={setZone}
                />
              )}
              {tab === 1 && <Copilot key={p.id} d={snapshot} />}
              {tab === 2 && (
                <Vault {...actions} d={snapshot} token={token} openAudit={() => activate(3)} />
              )}
              {tab === 3 && <Review {...actions} key={p.id + p.revision} d={snapshot} />}
            </div>
            <footer>
              <span>
                <i />
                Simulated data
              </span>
              <button className="secondary" onClick={() => summarize(true)}>
                <MessageSquareText />
                Field digest
              </button>
            </footer>
          </aside>
        )}
      </div>
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      <dialog
        ref={dialog}
        onClose={() => {
          summarize(false)
          window.speechSynthesis?.cancel()
        }}
      >
        <div className="flex justify-between">
          <h2>Field digest</h2>
          <button aria-label="Close digest" onClick={() => summarize(false)}>
            <X />
          </button>
        </div>
        <p className="sms">{sms}</p>
        <p className="footnote">{sms.length} characters · Preview only. No message sent.</p>
        <div className="flex gap-2 mt-4">
          <button className="primary" onClick={() => copy(sms, notify)}>
            <Copy />
            Copy SMS
          </button>
          <button
            className="secondary"
            onClick={() => {
              if (!window.speechSynthesis) {
                notify('Speech is unavailable on this device.')
                return
              }
              speechSynthesis.cancel()
              const utterance = new SpeechSynthesisUtterance(sms)
              utterance.lang = 'en-IN'
              speechSynthesis.speak(utterance)
            }}
          >
            <Volume2 />
            Read aloud
          </button>
        </div>
      </dialog>
      {status === 'locked' && (
        <div className="lock">
          <form
            className="panel"
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                useResult(await request({ action: 'pair' }, password))
                pass('')
                setStamp(Date.now())
              } catch {
                notify('Check your local operator key.')
              }
            }}
          >
            <h2>Pair this browser</h2>
            <p>
              On the local server, run <code>npm run owner</code>, restart and enter the key in
              .env.local. On the private site, sign in with your account.
            </p>
            <input
              type="password"
              aria-label="Operator key"
              value={password}
              onChange={(e) => pass(e.target.value)}
            />
            <button className="primary mt-3">Connect</button>
          </form>
        </div>
      )}
    </main>
  )
}
