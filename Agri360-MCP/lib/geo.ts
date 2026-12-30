export type Point = { lat: number; lng: number }
export type Parcel = { id: string; name: string; crop: Crop; points: Point[]; revision: number }
export const crops = ['Chilli', 'Cotton', 'Maize', 'Rice', 'Groundnut'] as const
export type Crop = (typeof crops)[number]
export const meters = (p: Point) => 111320 * Math.cos((p.lat * Math.PI) / 180)
export function offset(o: Point, e: number, n: number): Point {
  return { lat: o.lat + n / 111320, lng: o.lng + e / meters(o) }
}
export function local(o: Point, p: Point) {
  return { x: (p.lng - o.lng) * meters(o), y: (p.lat - o.lat) * 111320 }
}
export function distance(a: Point, b: Point) {
  const p = local(a, b)
  return Math.hypot(p.x, p.y)
}
export function extent(points: Point[]) {
  const lats = points.map((p) => p.lat),
    lngs = points.map((p) => p.lng)
  const n = Math.max(...lats),
    s = Math.min(...lats),
    e = Math.max(...lngs),
    w = Math.min(...lngs)
  const center = { lat: (n + s) / 2, lng: (w + e) / 2 }
  return { n, s, e, w, center, width: (e - w) * meters(center), height: (n - s) * 111320 }
}
export function hectares(points: Point[]) {
  const pts = points.map((p) => local(points[0], p))
  return (
    Math.abs(
      pts.reduce((a, p, i) => {
        const q = pts[(i + 1) % pts.length]
        return a + p.x * q.y - p.y * q.x
      }, 0),
    ) / 20000
  )
}
function side(a: Point, b: Point, c: Point) {
  const u = local(a, b),
    v = local(a, c)
  return Math.sign(Math.round((u.x * v.y - u.y * v.x) * 1e5))
}
function between(a: Point, b: Point, p: Point) {
  return (
    p.lat >= Math.min(a.lat, b.lat) &&
    p.lat <= Math.max(a.lat, b.lat) &&
    p.lng >= Math.min(a.lng, b.lng) &&
    p.lng <= Math.max(a.lng, b.lng)
  )
}
export function crosses(a: Point, b: Point, c: Point, d: Point) {
  const x = side(a, b, c),
    y = side(a, b, d),
    z = side(c, d, a),
    w = side(c, d, b)
  return (
    (x * y < 0 && z * w < 0) ||
    (!x && between(a, b, c)) ||
    (!y && between(a, b, d)) ||
    (!z && between(c, d, a)) ||
    (!w && between(c, d, b))
  )
}
export function contains(points: Point[], p: Point) {
  let yes = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i],
      b = points[j]
    if (!side(a, b, p) && between(a, b, p)) return true
    if (
      a.lat > p.lat !== b.lat > p.lat &&
      p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng
    )
      yes = !yes
  }
  return yes
}
export function overlap(p: Point[], q: Point[]) {
  return (
    contains(q, p[0]) ||
    contains(p, q[0]) ||
    p.some((a, i) => q.some((b, j) => crosses(a, p[(i + 1) % p.length], b, q[(j + 1) % q.length])))
  )
}
export function errorFor(points: Point[]) {
  if (points.length < 3 || points.length > 60) return 'Mark 3 to 60 corners.'
  if (
    points.some(
      (p) =>
        !Number.isFinite(p.lat) ||
        !Number.isFinite(p.lng) ||
        Math.abs(p.lat) > 80 ||
        Math.abs(p.lng) > 180,
    )
  )
    return 'Choose coordinates between latitudes −80 and 80.'
  const n = points.length,
    box = extent(points)
  if (Math.max(box.width, box.height) > 10000) return 'Keep the parcel within 10 km.'
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    if (distance(points[i], points[j]) < 1) return 'Keep adjacent corners at least one metre apart.'
    for (let k = i + 2; k < n; k++) {
      const l = (k + 1) % n
      if (l !== i && crosses(points[i], points[j], points[k], points[l]))
        return 'The boundary crosses itself. Move or undo a corner.'
    }
  }
  if (hectares(points) < 0.01) return 'Draw at least 100 square metres.'
  return ''
}
const lam = { lat: 16.35942, lng: 80.43835 }
function field(id: string, name: string, crop: Crop, center: Point, pts: number[][]): Parcel {
  return { id, name, crop, revision: 1, points: pts.map(([x, y]) => offset(center, x, y)) }
}
export function seed() {
  return [
    field('lam-east', 'Lam East', 'Chilli', lam, [
      [-214, 90],
      [-67, 146],
      [147, 113],
      [209, 32],
      [158, -123],
      [-60, -151],
      [-191, -85],
    ]),
    field('canal-bend', 'Canal Bend', 'Rice', offset(lam, 910, -486), [
      [-164, 36],
      [15, 160],
      [162, 77],
      [136, -90],
      [-152, -103],
    ]),
    field('north-ridge', 'North Ridge', 'Cotton', offset(lam, -1130, 1349), [
      [-120, 45],
      [-105, 192],
      [118, 157],
      [155, -130],
      [-93, -140],
    ]),
  ]
}
export const centerOf = (p: Parcel) => extent(p.points).center
export const lamCenter = lam
export function gridPoint(b: ReturnType<typeof extent>, x: number, y: number) {
  return { lat: b.n - y * (b.n - b.s), lng: b.w + x * (b.e - b.w) }
}
export const round = (n: number, d = 1) => Number(n.toFixed(d))
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
