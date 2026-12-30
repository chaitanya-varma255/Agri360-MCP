import {
  Point,
  Crop,
  Parcel,
  extent,
  meters,
  hectares,
  offset,
  lamCenter,
  overlap,
  distance,
  contains,
  gridPoint,
  round,
  clamp,
  centerOf,
} from './geo'

export type Soil = {
  elevation: number
  slope: number
  drainage: number
  texture: string
  groundwater: number
}
export type Hour = { time: string; wind: number; toward: number; humidity: number; rain: number }
type Buyer = { name: string; kind: string; point: Point; premium: number; handling: number }
export interface SoilSource {
  sample(p: Point): Soil
}
export interface WeatherSource {
  forecast(p: Point, days: number, start: Date): Hour[]
}
export interface MarketSource {
  quotes(crop: Crop, origin: Point): Buyer[]
}
export const simulated = 'Simulated · planning only'
export const rates: Record<Crop, number> = {
  Chilli: 15500,
  Maize: 2270,
  Rice: 2410,
  Cotton: 7510,
  Groundnut: 6570,
}
const textureScore: Record<string, number> = { Loam: 98, 'Clay loam': 86, 'Sandy loam': 81, Clay: 63 }
export const soilSource: SoilSource = {
  sample(p) {
    const x = ((p.lng - lamCenter.lng) * meters(p)) / 118,
      y = ((p.lat - lamCenter.lat) * 111320) / 98
    const wet = Math.sin(x - 0.56 * y) * Math.cos(y * 0.82) + 0.52 * Math.sin(1.35 * y + 1.1 * x)
    return {
      elevation: round(42 + 5 * Math.cos(y) + 4 * Math.sin(x + y)),
      slope: round(2.3 + 1.5 * Math.sin(y + 0.6 * x) + 0.65 * Math.sin(x)),
      drainage: Math.round(clamp(79 - 23 * wet + 8 * Math.cos(y - x), 22, 100)),
      texture: wet > 0.92 ? 'Clay' : wet > 0.35 ? 'Clay loam' : wet < -0.85 ? 'Sandy loam' : 'Loam',
      groundwater: Math.round(clamp(80 + 16 * Math.cos(1.6 * x + 0.7 * y), 40, 99)),
    }
  },
}
export function score(s: Soil) {
  const factors = {
    Elevation: Math.round(clamp(100 - Math.abs(s.elevation - 43) * 3, 0, 100)),
    Slope: Math.round(clamp(100 - 8 * s.slope, 0, 100)),
    Drainage: s.drainage,
    Texture: textureScore[s.texture] ?? 60,
    Groundwater: s.groundwater,
  }
  const value = Math.round(
    0.12 * factors.Elevation +
      0.19 * factors.Slope +
      0.33 * factors.Drainage +
      0.2 * factors.Texture +
      0.16 * factors.Groundwater,
  )
  return { factors, value }
}
export function soilFor(p: Parcel, source: SoilSource = soilSource) {
  const b = extent(p.points)
  const cells = Array.from({ length: 25 }, (_, i) => {
    const row = Math.floor(i / 5),
      col = i % 5
    const point = gridPoint(b, (col + 0.5) / 5, (row + 0.5) / 5)
    const sample = source.sample(point)
    return {
      zone: 'ABCDE'[row] + (col + 1),
      point,
      inside: contains(p.points, point),
      ...sample,
      ...score(sample),
    }
  })
  const active = cells.filter((c) => c.inside)
  // A narrow sliver can miss all grid centres. Choose a point on its boundary.
  if (!active.length) {
    const point = p.points[0],
      sample = source.sample(point)
    active.push({ zone: 'Edge', point, inside: true, ...sample, ...score(sample) })
  }
  const best = [...active].sort((a, b) => b.value - a.value)[0],
    avg = Math.round(active.reduce((s, z) => s + z.value, 0) / active.length)
  return { cells, avg, best, active }
}
export function neighbors(p: Parcel) {
  const b = extent(p.points),
    w = Math.max(80, b.width),
    h = Math.max(80, b.height)
  return [
    {
      id: 'N-12',
      dx: -0.86,
      dy: 0.35,
      crop: 'Cotton',
      prev: 'Groundnut',
      sensitive: false,
      pest: 'Whitefly',
    },
    { id: 'N-17', dx: 0.84, dy: 0.32, crop: 'Tomato', prev: 'Maize', sensitive: true, pest: '' },
    { id: 'N-21', dx: -0.39, dy: -0.84, crop: 'Pulses', prev: 'Chilli', sensitive: true, pest: '' },
  ].map((n) => {
    const point = offset(b.center, n.dx * w, n.dy * h)
    const polygon = [
      [-0.19, 0.18],
      [0.17, 0.22],
      [0.2, -0.14],
      [-0.14, -0.22],
    ].map(([x, y]) => offset(point, w * x, h * y))
    return {
      ...n,
      point,
      polygon,
      bearing: ((Math.atan2(n.dx * w, n.dy * h) * 180) / Math.PI + 360) % 360,
      dist: Math.round(distance(b.center, point)),
    }
  })
}
export function constraints(p: Parcel) {
  // Static example features stay put when a boundary is edited.
  const features = [
    {
      name: 'Flood zone',
      pts: [
        [-800, -580],
        [660, -620],
        [470, -242],
        [55, -170],
        [-195, -80],
        [-534, -96],
      ],
    },
    {
      name: 'Protected buffer',
      pts: [
        [-660, 420],
        [-71, 560],
        [-110, 234],
        [-298, 161],
        [-687, 179],
      ],
    },
    {
      name: 'Shared channel',
      pts: [
        [112, -450],
        [412, 390],
        [431, 389],
        [131, -450],
      ],
    },
  ]
  return features.map((f) => {
    const polygon = f.pts.map(([x, y]) => offset(lamCenter, x, y))
    return { name: f.name, polygon, overlap: overlap(p.points, polygon) }
  })
}
export const weatherSource: WeatherSource = {
  forecast(p, days, start) {
    const t = Math.ceil((start.getTime() + 1800000) / 3600000) * 3600000 - 1800000
    const delta = Math.round(Math.sin(p.lat * 17 + p.lng * 41) * 2)
    return Array.from({ length: 24 * days }, (_, i) => {
      const date = new Date(t + i * 3600000),
        local = new Date(date.getTime() + 19800000)
      const h = local.getUTCHours(),
        day = local.getUTCDate()
      const wave = Math.sin(((h - 8) * Math.PI) / 12)
      return {
        time: date.toISOString(),
        wind: round(8 + 5 * wave + delta * 0.4 + Math.sin(day + h) * 1.4),
        toward: (h * 28 + day * 4 + delta * 12 + 360) % 360,
        humidity: Math.round(68 - 21 * wave + delta),
        rain: Math.round(
          clamp(21 + 17 * Math.sin((h + delta + day) * 0.55) + (h >= 14 && h <= 17 ? 26 : 0), 0, 95),
        ),
      }
    })
  },
}
export const indiaTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  })
export function drift(p: Parcel, start: Date, weather: WeatherSource = weatherSource) {
  const near = neighbors(p)
  const hours = weather.forecast(centerOf(p), 2, start)
  if (new Date(hours[0].time) < start) hours.shift()
  const checks = hours.slice(0, 24).map((h, i) => {
    const reasons: string[] = [],
      clock = Number(indiaTime(h.time).slice(0, 2))
    const down = near.find(
      (n) => n.sensitive && n.dist < 650 && Math.abs(((h.toward - n.bearing + 540) % 360) - 180) <= 40,
    )
    if (down) reasons.push('Wind toward ' + down.crop.toLowerCase() + ' in ' + down.id)
    if (h.wind < 4 || h.wind > 12) reasons.push(h.wind < 4 ? 'Very light wind' : 'Wind above demo limit')
    if (h.humidity < 50 || h.humidity > 88) reasons.push('Humidity outside the demo range')
    if (hours.slice(i, i + 3).some((a) => a.rain >= 35)) reasons.push('Rain possible within three hours')
    if (clock < 7 || clock >= 18) reasons.push('Outside daylight screen')
    return {
      ...h,
      reasons,
      rank: reasons.length ? 999 : Math.abs(h.wind - 7) + h.rain / 10 + Math.abs(h.humidity - 65) / 15,
    }
  })
  const candidate = [...checks].filter((v) => !v.reasons.length).sort((a, b) => a.rank - b.rank)[0]
  return {
    checks,
    candidate: candidate ?? null,
    warning:
      'Simulated screening only. Check the product label, wind on site, inversion risk, buffers and local requirements. No application is authorised.',
  }
}
export const marketSource: MarketSource = {
  quotes(_crop, o) {
    return [
      { name: 'Chilli yard', kind: 'Mandi', point: offset(o, -5600, -3300), premium: 1, handling: 210 },
      {
        name: 'East cold store',
        kind: 'Storage hub',
        point: offset(o, 10800, 5200),
        premium: 1.025,
        handling: 410,
      },
      {
        name: 'North buyers',
        kind: 'Collection centre',
        point: offset(o, -6800, 14200),
        premium: 1.036,
        handling: 280,
      },
    ]
  },
}
export function margins(crop: Crop, origin: Point, market: MarketSource = marketSource) {
  return market
    .quotes(crop, origin)
    .map((q) => {
      const km = round((distance(origin, q.point) * 1.3) / 1000)
      const minutes = Math.round((km / 32) * 60 + 4)
      const price = Math.round(rates[crop] * q.premium)
      const transport = Math.round(160 + km * 18),
        net = price - transport - q.handling
      return {
        ...q,
        km,
        minutes,
        price,
        transport,
        net,
        units: 'INR per 100 kg, before production costs',
      }
    })
    .sort((a, b) => b.net - a.net)
}
export type Scenario = { method: 'drip' | 'flood'; late: boolean; intercrop: boolean; week: number }
export const baseCase: Scenario = { method: 'flood', late: false, intercrop: false, week: 16 }
const yieldRate: Record<Crop, number> = {
  Chilli: 3.8,
  Rice: 5.1,
  Groundnut: 2.3,
  Cotton: 2.1,
  Maize: 5.9,
}
export function replay(p: Parcel, s: Scenario) {
  const { avg } = soilFor(p),
    area = hectares(p.points),
    drip = s.method === 'drip',
    fraction = s.week / 16
  const water = area * 4600 * (drip ? 0.63 : 1) * (s.intercrop ? 1.06 : 1) * fraction
  const risk = clamp(
    28 +
      (85 - avg) * 0.5 -
      (drip ? 7 : 0) +
      (s.late ? 9 : 0) -
      (s.intercrop ? 6 : 0) +
      3 * Math.sin(s.week * 0.65),
    0,
    100,
  )
  const tons =
    yieldRate[p.crop] *
    area *
    (avg / 85) *
    (drip ? 1.08 : 1) *
    (s.intercrop ? 0.92 : 1) *
    (s.late ? 0.91 : 1) *
    clamp((fraction - 0.45) / 0.55, 0, 1)
  return { tons: round(tons, 2), water: Math.round(water), risk: Math.round(risk) }
}
export function telemetry(p: Parcel, date: Date) {
  const soil = soilFor(p),
    near = neighbors(p)
  return {
    parcel: p,
    asOf: date.toISOString(),
    source: simulated,
    soil,
    near,
    flags: constraints(p),
    spray: drift(p, date),
    buyers: margins(p.crop, centerOf(p)),
  }
}
export type Snapshot = ReturnType<typeof telemetry>
export const models = ['Frontier Reasoning', 'Local Agronomy', 'Water Steward'] as const
export function compare(input: Snapshot, adapter: string) {
  const { soil, parcel, spray, flags } = input
  const drainage = soil.best.drainage,
    limited = flags.some((f) => f.overlap)
  const crop =
    adapter === models[0]
      ? soil.avg >= 78
        ? parcel.crop
        : 'Maize'
      : adapter === models[1]
        ? drainage >= 70
          ? 'Groundnut'
          : 'Rice'
        : 'Groundnut'
  const reason =
    adapter === models[0]
      ? 'Weights the existing crop and field score of ' + soil.avg + '.'
      : adapter === models[1]
        ? 'Prioritises drainage in ' + soil.best.zone + ' (' + drainage + '/100).'
        : 'Prioritises a lower water demand in this scenario.'
  return {
    crop,
    irrigation: crop === 'Rice' && !limited ? 'Flood' : 'Drip',
    spray: spray.candidate ? 'Field check first' : 'Hold',
    reason,
  }
}
