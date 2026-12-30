'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus,
  Minus,
  LocateFixed,
  Compass,
  Search,
  VectorSquare,
  Undo2,
  PencilLine,
  X,
  Map as MapIcon,
  Check,
  ChevronDown,
} from 'lucide-react'
import {
  offset,
  local,
  Point,
  Parcel,
  extent,
  gridPoint,
  clamp,
  hectares,
  errorFor,
  crops,
  Crop,
  round,
} from '@/lib/geo'
import type { Snapshot } from '@/lib/services'
import type { Edit } from '@/lib/contracts'
import { Atlas } from './Atlas'
export type Layer = 'soil' | 'near' | 'buyers' | 'flags'
export type Layers = Record<Layer, boolean>
type Props = {
  data: Snapshot
  layers: Layers
  onZone: (z: string) => void
  zone: string
  save: (op: Edit) => Promise<boolean>
  offline: boolean
  notify: (v: string) => void
}
type View = { x: number; y: number; zoom: number }
const home = { x: 0, y: 0, zoom: 1 }
const key = process.env.NEXT_PUBLIC_MAPS_API_KEY
let loaded: Promise<typeof google.maps.Map> | undefined
function googleLibrary() {
  return (loaded ??= import('@googlemaps/js-api-loader').then(async (api) => {
    api.setOptions({ key: key!, v: 'weekly' })
    return (await api.importLibrary('maps')).Map
  }))
}
export function color(v: number) {
  return v >= 90
    ? '#19954c'
    : v >= 85
      ? '#77c43b'
      : v >= 80
        ? '#b8db3b'
        : v >= 75
          ? '#f4d037'
          : v >= 68
            ? '#fa9c36'
            : '#e56239'
}
export function FieldMap({ data, layers, onZone, zone, save, offline, notify }: Props) {
  const wrap = useRef<HTMLDivElement>(null),
    gMap = useRef<HTMLDivElement>(null)
  const map = useRef<google.maps.Map | null>(null)
  const [size, setSize] = useState({ w: 900, h: 770 }),
    [view, setView] = useState<View>(home)
  const [mode, setMode] = useState<'draw' | 'edit' | null>(null),
    [points, setPoints] = useState<Point[]>([])
  const [name, setName] = useState(''),
    [crop, setCrop] = useState<Crop>('Chilli'),
    [busy, setBusy] = useState(false)
  const [useGoogle, setUseGoogle] = useState(Boolean(key)),
    [ready, setReady] = useState(false)
  const [search, setSearch] = useState(false),
    [coords, setCoords] = useState('')
  const [active, setActive] = useState(-1),
    [history, setHistory] = useState<Point[][]>([]),
    [tip, setTip] = useState('')
  const drag = useRef<{
    x: number
    y: number
    start: View
    vertex: number
    orig: Point[]
    moved: boolean
    id: number
  } | null>(null)
  const p = data.parcel,
    b = useMemo(() => extent(p.points), [p]),
    center = b.center
  const { w, h } = size,
    regional = layers.buyers && !mode
  const fit = regional
    ? Math.min(w / 39000, h / 51000)
    : Math.min((w * 0.58) / b.width, (h * 0.53) / b.height)
  const scale = Math.max(0.0005, fit * view.zoom)
  const origin = offset(center, view.x, view.y)
  const latitude = origin.lat,
    longitude = origin.lng
  const at = (point: Point) => {
    const { x, y } = local(origin, point)
    return [w / 2 + x * scale, h * 0.5 - y * scale]
  }
  const inverse = (x: number, y: number) => offset(origin, (x - w / 2) / scale, (h * 0.5 - y) / scale)
  const path = (points: Point[]) => points.map((a) => at(a).join(',')).join(' ')
  const [cx, cy] = at(center)
  const fixed = (v: number) => ((((v + 3400) % 3400) + 3400) % 3400) - 1700
  const inView =
    Math.abs(cx - w / 2) < w * 2 + scale * b.width && Math.abs(cy - h / 2) < h * 2 + scale * b.height
  const [west, north] = at({ lat: b.n, lng: b.w }),
    [east, south] = at({ lat: b.s, lng: b.e })
  const gm = !!key && useGoogle && !offline
  const zoom = Math.log2(156543.033928 * Math.cos((latitude * Math.PI) / 180) * scale)
  const validZoom = zoom >= 2 && zoom <= 21
  useEffect(() => {
    const obs = new ResizeObserver(([v]) => setSize({ w: v.contentRect.width, h: v.contentRect.height }))
    obs.observe(wrap.current!)
    return () => obs.disconnect()
  }, [])
  useEffect(() => {
    setView(home)
    setTip('')
    setSearch(false)
  }, [regional, p.id, p.revision])
  useEffect(() => {
    setView(home)
    setMode(null)
    setPoints([])
    setHistory([])
  }, [p.id, p.revision])
  useEffect(() => {
    if (!gm || !gMap.current) return
    let done = false
    function fail() {
      if (done) return
      setReady(false)
      setUseGoogle(false)
      notify('Google Maps unavailable. Using the sample atlas.')
    }
    const windowMap = window as Window & { gm_authFailure?: () => void }
    windowMap.gm_authFailure = fail
    const timer = setTimeout(() => {
      if (!map.current) fail()
    }, 14000)
    googleLibrary()
      .then((MapClass) => {
        if (done || !gMap.current) return
        map.current = new MapClass(gMap.current, {
          mapTypeId: 'satellite',
          disableDefaultUI: true,
          keyboardShortcuts: false,
          gestureHandling: 'none',
          isFractionalZoomEnabled: true,
          tilt: 0,
          heading: 0,
          clickableIcons: false,
        })
        setReady(true)
      })
      .catch(fail)
    return () => {
      done = true
      clearTimeout(timer)
      delete windowMap.gm_authFailure
      map.current = null
      setReady(false)
    }
  }, [gm, notify])
  useEffect(() => {
    if (ready && validZoom) {
      map.current?.setCenter({ lat: latitude, lng: longitude })
      map.current?.setZoom(zoom)
    }
  }, [ready, latitude, longitude, zoom, validZoom, w, h])
  function begin(m: 'draw' | 'edit') {
    if (m === 'edit' || regional) setView(home)
    setSearch(false)
    setMode(m)
    setName(m === 'edit' ? p.name : '')
    setCrop(p.crop)
    setPoints(m === 'edit' ? p.points : [])
    setActive(-1)
    setTip('')
    setHistory([])
  }
  function remember(a: Point[]) {
    setHistory((h) => [...h.slice(-79), a])
  }
  function undo() {
    if (!history.length) return
    setPoints(history.at(-1)!)
    setHistory((h) => h.slice(0, -1))
    setActive(-1)
  }
  function clear() {
    setMode(null)
    setActive(-1)
    setTip('')
  }
  const error = mode ? errorFor(points) : ''
  async function submit() {
    if (error || !name.trim() || busy) return
    setBusy(true)
    const ok = await save({
      action: 'save',
      id: mode === 'edit' ? p.id : undefined,
      revision: mode === 'edit' ? p.revision : 0,
      name: name.trim(),
      crop,
      points,
    })
    setBusy(false)
    if (ok) clear()
  }
  function changeZoom(k: number) {
    setView((v) => ({ ...v, zoom: clamp(v.zoom * k, 0.1, 32) }))
  }
  function down(e: React.PointerEvent<SVGSVGElement>) {
    if (drag.current || e.button !== 0) return
    const t = e.target as SVGElement
    const vertex = Number(t.dataset.vertex ?? -1)
    drag.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: view,
      vertex,
      orig: points,
      moved: false,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (vertex >= 0) setActive(vertex)
    const cell = t.dataset.cell
    if (cell && !mode) {
      onZone(cell)
      setTip('')
    }
    if (t.dataset.info) setTip(t.dataset.info)
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    if (d.vertex >= 0 && !d.moved) remember(d.orig)
    d.moved = true
    if (d.vertex >= 0) {
      setPoints(d.orig.map((o, i) => (i === d.vertex ? offset(o, dx / scale, -dy / scale) : o)))
    } else setView({ ...d.start, x: d.start.x - dx / scale, y: d.start.y + dy / scale })
  }
  function up(e: React.PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (!d.moved && d.vertex < 0 && mode && points.length < 60) {
      const r = e.currentTarget.getBoundingClientRect(),
        pt = inverse(e.clientX - r.left, e.clientY - r.top)
      remember(points)
      if (mode === 'draw' || points.length < 3) {
        setPoints([...points, pt])
        setActive(points.length)
      } else {
        let best = 0,
          min = Infinity
        const [x, y] = at(pt)
        points.forEach((a, i) => {
          const [ax, ay] = at(a),
            [bx, by] = at(points[(i + 1) % points.length]),
            vx = bx - ax,
            vy = by - ay
          const u = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1), 0, 1),
            dist = Math.hypot(x - ax - u * vx, y - ay - u * vy)
          if (dist < min) {
            min = dist
            best = i
          }
        })
        const newPts = [...points]
        newPts.splice(best + 1, 0, pt)
        setPoints(newPts)
        setActive(best + 1)
      }
    }
  }
  const step = Math.pow(10, Math.floor(Math.log10(98 / scale))),
    bar = [1, 2, 5, 10].filter((k) => k * step * scale < 112).at(-1)! * step
  const cellW = (east - west) / 5,
    cellH = (south - north) / 5
  const atlas = !(gm && ready && validZoom)
  function jump(e: React.FormEvent) {
    e.preventDefault()
    const pair = coords
      .trim()
      .split(/[,\s]+/)
      .map(Number)
    if (
      pair.length !== 2 ||
      pair.some((n) => !Number.isFinite(n)) ||
      Math.abs(pair[0]) > 80 ||
      Math.abs(pair[1]) > 180
    ) {
      notify('Use latitude, longitude. For example 16.36, 80.44.')
      return
    }
    setView({ ...local(center, { lat: pair[0], lng: pair[1] }), zoom: 1 })
    setSearch(false)
    setTip('')
  }
  const current = data.soil.cells.find((c) => c.zone === zone && c.inside)
  return (
    <section
      className={'mapbox ' + (mode ? 'drawing' : '')}
      ref={wrap}
      aria-label="Interactive parcel map"
    >
      {gm && <div className="absolute inset-0" ref={gMap} />}
      <svg
        width={w}
        height={h}
        className="mapCanvas"
        style={{ bottom: !atlas ? 26 : 0, height: !atlas ? h - 26 : h }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (drag.current = null)}
        aria-label="Drag to pan, zoom using controls, select cells to inspect"
      >
        {atlas && (
          <Atlas
            w={w}
            h={h}
            x={Math.abs(cx) > 5000 ? w / 2 + fixed(cx) : cx}
            y={Math.abs(cy) > 5000 ? h / 2 + fixed(cy) : cy}
            scale={regional ? 0.8 : scale * 0.67}
            regional={regional}
          />
        )}
        <defs>
          <clipPath id="parcel">
            <polygon points={path(p.points)} />
          </clipPath>
          <pattern
            id="warn"
            width="9"
            height="9"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(32)"
          >
            <rect width="9" height="9" fill="#ff603c" opacity=".25" />
            <path d="M1 0V9" stroke="#fb5d38" strokeWidth="3" />
          </pattern>
        </defs>
        {!mode &&
          layers.flags &&
          data.flags.map((f) => (
            <polygon
              key={f.name}
              points={path(f.polygon)}
              fill={f.overlap ? 'url(#warn)' : '#832cf640'}
              stroke={f.overlap ? '#ef5131' : '#632785'}
              strokeWidth="2.2"
              strokeDasharray="8 5"
              data-info={f.name + ' · ' + (f.overlap ? 'Overlap' : 'Clear')}
            />
          ))}
        {!mode &&
          layers.near &&
          data.near.map((n) => {
            const [x, y] = at(n.point),
              msg = n.id + ' · ' + n.prev + ' → ' + n.crop + ' · ' + n.dist + ' m'
            return (
              <g key={n.id}>
                <polygon
                  points={path(n.polygon)}
                  stroke="#ffe39a"
                  strokeDasharray="6 4"
                  strokeWidth="2.5"
                  fill="#ffd26c55"
                  data-info={msg}
                />
                {n.pest &&
                  [90, 150].map((r) => (
                    <circle
                      key={r}
                      cx={x}
                      cy={y}
                      r={scale * r}
                      stroke="#ff9166"
                      strokeWidth="2.5"
                      fill="#f6754f26"
                      data-info={msg}
                    />
                  ))}
                {!regional && (
                  <g transform={'translate(' + x + ' ' + y + ')'} data-info={msg}>
                    <rect
                      x="-52"
                      y="-14"
                      rx="7"
                      width="104"
                      height="28"
                      fill="#412d1d"
                      data-info={msg}
                    />
                    <text
                      y="4"
                      textAnchor="middle"
                      fill="#fff4cc"
                      fontSize="13"
                      fontWeight="650"
                      pointerEvents="none"
                    >
                      {n.crop}
                      {n.pest ? ' · Pest' : ''}
                    </text>
                  </g>
                )}
              </g>
            )
          })}
        {inView && (!mode || mode === 'draw') && (
          <>
            <polygon
              points={path(p.points)}
              fill="#57934366"
              stroke="#1e3828"
              strokeWidth="6"
              opacity={mode ? 0.46 : 0.85}
            />
            {layers.soil && !mode && (
              <g clipPath="url(#parcel)">
                {data.soil.cells.map((z, i) => {
                  const [x, y] = at(gridPoint(b, (i % 5) / 5, Math.floor(i / 5) / 5))
                  return (
                    <g key={z.zone}>
                      <rect
                        x={x}
                        y={y}
                        width={cellW + 0.45}
                        height={cellH + 0.45}
                        fill={color(z.value)}
                        fillOpacity=".78"
                        stroke="#ffffff55"
                        data-cell={z.inside ? z.zone : undefined}
                        className={z.inside ? 'soilCell' : ''}
                      />
                      {!regional &&
                        z.inside &&
                        cellW > 65 &&
                        cellH > 39 &&
                        Math.hypot(x + cellW / 2 - cx, y + cellH / 2 - cy) >
                          Math.min(62, cellW * 0.7) && (
                          <text
                            className="cellLabel"
                            x={x + cellW / 2}
                            y={y + cellH / 2 + 5 + (i < 5 ? 8 : i >= 20 ? -6 : 0)}
                            textAnchor="middle"
                            pointerEvents="none"
                          >
                            {z.value}
                          </text>
                        )}
                    </g>
                  )
                })}
                {current && (
                  <rect
                    x={at(current.point)[0] - cellW / 2 + 1}
                    y={at(current.point)[1] - cellH / 2 + 1}
                    width={Math.max(1, cellW - 2)}
                    height={Math.max(1, cellH - 2)}
                    fill="#ffffff20"
                    stroke="white"
                    strokeWidth="3"
                    pointerEvents="none"
                  />
                )}
              </g>
            )}
            <polygon
              points={path(p.points)}
              stroke="#fff"
              strokeWidth={mode ? 1 : 3.3}
              fill="none"
              pointerEvents="none"
              strokeLinejoin="round"
            />
            {!regional &&
              !mode &&
              p.points.map((pt, i) => (
                <circle
                  key={i}
                  cx={at(pt)[0]}
                  cy={at(pt)[1]}
                  r="5"
                  fill="#fff"
                  stroke="#214532"
                  strokeWidth="1.7"
                  pointerEvents="none"
                />
              ))}
          </>
        )}
        {regional && (
          <>
            {[30, 15].map((min, i) => (
              <g key={min}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={((((min - 4) / 60) * 32000) / 1.3) * scale}
                  stroke="#205e60"
                  strokeWidth="2"
                  fill="#19847718"
                  strokeDasharray="5 5"
                />
                <text
                  x={cx + 8}
                  y={cy + ((((min - 4) / 60) * 32000) / 1.3) * scale - 4}
                  fontSize="14"
                  fontWeight="700"
                  fill="#143f38"
                >
                  {min} min
                </text>
              </g>
            ))}
            {data.buyers.map((a) => {
              const [x, y] = at(a.point),
                tx = clamp(x, 84, w - 84)
              return (
                <g key={a.name}>
                  <polyline
                    points={
                      cx +
                      ',' +
                      cy +
                      ' ' +
                      (cx * 0.5 + x * 0.5) +
                      ',' +
                      (cy * 0.4 + y * 0.6) +
                      ' ' +
                      x +
                      ',' +
                      y
                    }
                    stroke="#133c36"
                    strokeWidth="3"
                    strokeDasharray="6 5"
                    fill="none"
                  />
                  <circle cx={x} cy={y} r="7" stroke="white" strokeWidth="2" fill="#245944" />
                  <g transform={'translate(' + tx + ' ' + (y - 32) + ')'}>
                    <rect
                      x="-78"
                      y="-25"
                      width="156"
                      height="47"
                      rx="9"
                      fill="#fafef7"
                      stroke="#839b8d"
                    />
                    <text textAnchor="middle" y="-6" fontSize="13" fontWeight="700">
                      {a.name}
                    </text>
                    <text textAnchor="middle" y="12" fontSize="13">
                      {a.minutes} min · ₹{a.net}
                    </text>
                  </g>
                </g>
              )
            })}
            <circle cx={cx} cy={cy} r="7" fill="#205644" stroke="white" strokeWidth="3" />
          </>
        )}
        {mode && (
          <>
            {points.length > 1 && (
              <polygon
                points={path(points)}
                stroke="#ecff8a"
                strokeWidth="3"
                strokeDasharray={mode === 'draw' ? '8 4' : undefined}
                fill="#90ce633f"
              />
            )}
            {points.map((pt, i) => (
              <circle
                key={i}
                data-vertex={i}
                cx={at(pt)[0]}
                cy={at(pt)[1]}
                r={active === i ? 10 : 8}
                fill={active === i ? '#ebff90' : 'white'}
                stroke="#173f30"
                strokeWidth="2.5"
                style={{ cursor: 'move' }}
              />
            ))}
          </>
        )}
      </svg>
      {inView && !mode && !regional && (
        <div className="plot-label" style={{ left: cx, top: cy }}>
          <b>{p.name}</b>
          <span>{hectares(p.points).toFixed(2)} ha</span>
        </div>
      )}
      {!mode ? (
        <div className="mapTools glass">
          <button onClick={() => begin('draw')} disabled={offline}>
            <VectorSquare />
            Draw parcel
          </button>
          <i />
          <button onClick={() => begin('edit')} disabled={offline}>
            <PencilLine />
            Edit
          </button>
          {!regional && (
            <>
              <i />
              <button
                aria-label="Go to coordinates"
                title="Go to coordinates"
                onClick={() => setSearch(!search)}
              >
                <Search />
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="editor glass">
          <div className="flex justify-between items-center">
            <b>{mode === 'draw' ? 'New parcel' : 'Edit parcel'}</b>
            <span>{round(hectares(points), 2)} ha</span>
            <button aria-label="Cancel editing" onClick={clear}>
              <X />
            </button>
          </div>
          <div className="flex gap-2">
            <input
              aria-label="Parcel name"
              maxLength={44}
              placeholder="Parcel name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <select aria-label="Crop" value={crop} onChange={(e) => setCrop(e.target.value as Crop)}>
              {crops.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <p>
            {points.length >= 3 && error
              ? error
              : mode === 'draw'
                ? 'Tap to add corners. Drag a point to adjust.'
                : 'Drag a corner or tap an edge to insert a point.'}
          </p>
          <div className="flex gap-2 items-center">
            <button aria-label="Undo" onClick={undo} disabled={!history.length}>
              <Undo2 />
            </button>
            <button
              disabled={active < 0}
              onClick={() => {
                remember(points)
                setPoints(points.filter((_, i) => i !== active))
                setActive(-1)
              }}
            >
              Remove
            </button>
            <button
              className="primary ml-auto"
              disabled={!!error || !name.trim() || busy || offline}
              onClick={submit}
            >
              <Check />
              Save
            </button>
          </div>
        </div>
      )}
      {search && !mode && (
        <form className="locate glass" onSubmit={jump}>
          <label>
            Latitude, longitude
            <input
              autoFocus
              value={coords}
              onChange={(e) => setCoords(e.target.value)}
              placeholder="16.36, 80.44"
            />
          </label>
          <button className="primary">Go</button>
        </form>
      )}
      <div className="north glass">
        <span>N</span>
        <Compass size={23} />
      </div>
      <div className="zoom">
        <div className="glass">
          <button aria-label="Zoom in" onClick={() => changeZoom(1.35)}>
            <Plus />
          </button>
          <button aria-label="Zoom out" onClick={() => changeZoom(1 / 1.35)}>
            <Minus />
          </button>
        </div>
        <button className="glass" aria-label="Recenter parcel" onClick={() => setView(home)}>
          <LocateFixed />
        </button>
      </div>
      {tip && !mode && (
        <button className="tip glass" onClick={() => setTip('')}>
          {tip}
          <X />
        </button>
      )}
      {layers.soil && !mode && !regional && (
        <div className="legend glass">
          <b>Suitability score</b>
          <div className="ramp" />
          <div className="flex justify-between">
            <span>Low · 0</span>
            <span>High · 100</span>
          </div>
        </div>
      )}
      <div className="mapFooter">
        <button
          className="mapSwitch"
          disabled={!key || offline}
          onClick={() => setUseGoogle(!useGoogle)}
          title={key ? 'Change basemap' : 'Add a Maps key to enable satellite view'}
        >
          <MapIcon /> {atlas ? 'Sample atlas' : 'Satellite'}
          {key && <ChevronDown />}
        </button>
        <span className="scale" style={{ width: Math.round(bar * scale) }}>
          {bar >= 1000 ? round(bar / 1000, 2) + ' km' : round(bar, 2) + ' m'}
        </span>
        <span className="coords">
          {origin.lat.toFixed(5)}°, {origin.lng.toFixed(5)}°
        </span>
      </div>
    </section>
  )
}
