import { memo } from 'react'
// Seeded vector basemap. Local farm blocks, canal, lanes and hedges are fictitious.
function Blocks() {
  let counter = 321
  function rand() {
    counter = (counter * 16807) % 2147483647
    return counter / 2147483647
  }
  const colors = [
    '#7e9758',
    '#9ca665',
    '#96ac64',
    '#acb975',
    '#628052',
    '#476d43',
    '#9da968',
    '#b3b871',
    '#718d4c',
    '#ccbd80',
    '#6c864d',
    '#adb978',
    '#426b47',
    '#879d5a',
    '#799451',
    '#b7b977',
    '#c3b270',
    '#a6ad66',
    '#617c45',
    '#a7905f',
  ]
  const fields = [],
    trees = [],
    groves = []
  for (let row = -1; row < 10; row++) {
    let x = -185 - rand() * 100,
      y = row * 170
    while (x < 1570) {
      const w = 62 + 150 * rand(),
        z = rand(),
        color = colors[Math.floor(rand() * colors.length)],
        s = rand() > 0.45 ? 'rows' : 'lines'
      fields.push(
        <g key={fields.length}>
          <rect
            x={x}
            y={y}
            width={w - 2}
            height="168"
            fill={color}
            stroke="#3b5c34"
            strokeOpacity=".54"
            strokeWidth="2"
          />
          {z < 0.54 && (
            <rect
              x={x}
              y={y + z * 76 + 48}
              width={w - 2}
              height={120 - z * 76}
              fill={colors[Math.floor(rand() * colors.length)]}
              stroke="#344f32"
              strokeOpacity=".64"
            />
          )}
          <rect
            x={x}
            y={y}
            width={w - 2}
            height="168"
            fill={z < 0.13 ? 'url(#orchard)' : 'url(#' + s + ')'}
            opacity={0.43 + rand() * 0.55}
          />
          {z > 0.62 && (
            <path
              d={'M' + (x + 6) + ' ' + (y + 8) + 'h' + (w - 15) + 'v152h-' + (w - 15) + 'Z'}
              stroke="#47552a"
              strokeWidth="3"
              fill="none"
              opacity=".35"
            />
          )}
        </g>,
      )
      for (let i = 0; i < 10; i++)
        if (rand() > 0.3)
          trees.push('M' + Math.round(x + rand() * 5) + ' ' + Math.round(y + rand() * 170) + 'h.5')
      if (rand() > 0.63)
        groves.push(
          <rect
            key={groves.length}
            x={x - 5}
            y={y}
            width={8 + rand() * 14}
            height={35 + rand() * 110}
            fill="url(#grove)"
          />,
        )
      x += w
    }
  }
  const lane =
    'M40 1330L437 919Q470 882 470 834L470 520L490 342L882 342Q916 342 916 310L959 -115 M471 845L1003 845L1373 772 M469 680L-30 680 M918 327L1370 252'
  const canal = 'M-150 898Q147 750 265 883T659 987Q955 916 1030 696T1450 340'
  const hedge = trees.join('')
  return (
    <defs>
      <pattern id="rows" patternUnits="userSpaceOnUse" width="9" height="12">
        <path d="M0 0V12M4 0V12" stroke="#2d4524" opacity=".33" strokeWidth="1.5" />
        <path d="M2.3 0V12M6.5 0V12" stroke="#f5eead" opacity=".19" />
      </pattern>
      <pattern id="lines" patternUnits="userSpaceOnUse" width="41" height="8">
        <path d="M0 0H41M0 4H41" stroke="#2b461d" opacity=".26" strokeWidth="1.7" />
        <path d="M0 3H41" stroke="#fff7c5" opacity=".24" />
      </pattern>
      <pattern id="orchard" patternUnits="userSpaceOnUse" width="12" height="11">
        <circle cx="6" cy="6" r="4.1" fill="#274b2d" />
        <circle cx="5" cy="5" r="3.4" fill="#42673b" />
      </pattern>
      <pattern id="grove" patternUnits="userSpaceOnUse" width="30" height="29">
        {Array.from({ length: 26 }, (_, i) => (
          <circle
            key={i}
            cx={rand() * 30}
            cy={rand() * 29}
            r={2 + rand() * 5}
            fill={['#25452a', '#3d5a2b', '#365c35', '#24412d', '#466737'][i % 5]}
          />
        ))}
      </pattern>
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency=".53" numOctaves="3" stitchTiles="stitch" />
      </filter>
      <pattern id="texture" patternUnits="userSpaceOnUse" width="155" height="155">
        <rect width="155" height="155" opacity=".39" filter="url(#grain)" />
      </pattern>
      <pattern id="blocks" width="1360" height="1360" patternUnits="userSpaceOnUse">
        <rect width="1360" height="1360" fill="#526f40" />
        {fields}
        {groves}
        <path d={hedge} stroke="#243b22" strokeWidth="10" strokeLinecap="round" opacity=".67" />
        <path d={hedge} stroke="#456935" strokeWidth="7" strokeLinecap="round" />
        <path d={lane} stroke="#706d47" strokeWidth="13" fill="none" />
        <path d={lane} stroke="#d5c397" strokeWidth="9" fill="none" />
        <path d={lane} stroke="#efe3b3" strokeWidth="1.5" fill="none" />
        <path d={canal} fill="none" stroke="url(#grove)" strokeWidth="53" />
        <path d={canal} fill="none" stroke="#234a40" strokeWidth="25" />
        <path d={canal} fill="none" stroke="#508c82" strokeWidth="21" />
        <path d={canal} fill="none" stroke="#91b9ab" strokeWidth="2" opacity=".8" />
        <path d="M466 866L467 838" stroke="#d7c8a3" strokeWidth="11" />
        <g fill="#e5d6b8" stroke="#55513e" strokeWidth="1.3">
          {[
            [426, 516],
            [489, 637],
            [437, 548],
            [511, 361],
            [511, 387],
            [935, 273],
            [463, 447],
            [943, 407],
            [1038, 875],
            [1012, 850],
            [885, 302],
            [945, 254],
            [501, 741],
          ].map(([x, y], i) => (
            <g key={i}>
              <rect x={x} y={y} width="19" height="12" />
              <path d={'M' + x + ' ' + (y + 6) + 'h19'} stroke="#af7650" />
            </g>
          ))}
        </g>
      </pattern>
    </defs>
  )
}
export const Atlas = memo(function Atlas({
  w,
  h,
  x,
  y,
  scale,
  regional,
}: {
  w: number
  h: number
  x: number
  y: number
  scale: number
  regional: boolean
}) {
  const k = Math.max(0.58, Math.min(3, scale))
  return (
    <>
      <BlocksStatic />
      <g transform={'translate(' + x + ' ' + y + ') rotate(-13) scale(' + k + ') translate(-710 -617)'}>
        <rect x="-8500" y="-8500" width="17000" height="17000" fill="url(#blocks)" />
      </g>
      <rect width={w} height={h} fill="url(#texture)" style={{ mixBlendMode: 'overlay' }} />
      <rect
        width={w}
        height={h}
        fill={regional ? '#f2f6e5' : '#132a18'}
        opacity={regional ? 0.59 : 0.13}
      />
    </>
  )
})
const BlocksStatic = memo(Blocks)
