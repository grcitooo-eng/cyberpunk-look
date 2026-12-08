import type { Register, ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'

const SCENE_NAME = 'code-rain'

// Near-black purple grays with one glowing purple accent.
const { theme, problems } = makeColors({
  label: 'Purple Code Rain',
  only: 'dark',
  roles: { accent: '#b14dff', danger: '#ff4d6d', success: '#2fd08a', warning: '#f0b429', pro: '#ff6bd6' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#07040f',
        'surface-1': '#0d0818',
        'surface-2': '#130c22',
        'surface-3': '#170f29',
        'text-primary': '#efe6ff',
        'text-secondary': '#c3b3e0',
        'text-muted': '#9d8cc0',
      },
    },
  },
})

const W = 1600
const H = 1000
const BACKGROUND = '#06020d'
const COLUMN = 19
const CELL = 22
const TILE_COLUMNS = 12
const TILE_ROWS = 16
const SWAPS = 30
const LENGTHS = [10, 16, 24]
const FRONT_CELLS = 60

const makeRandom = (seed: number): (() => number) => {
  let state = seed

  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296

    return state / 4294967296
  }
}

type Stroke = ReadonlyArray<readonly [number, number]>

// Made-up signs in a 14 by 20 box: each is a few straight strokes, in the spirit of kana and digits.
const SIGNS: ReadonlyArray<ReadonlyArray<Stroke>> = [
  [[[1, 3], [13, 3]], [[7, 3], [7, 18]]],
  [[[2, 4], [12, 4], [12, 16], [2, 16]]],
  [[[3, 2], [3, 18]], [[3, 9], [12, 9]]],
  [[[1, 3], [13, 3], [5, 18]]],
  [[[1, 6], [13, 6]], [[1, 13], [13, 13]], [[7, 2], [7, 18]]],
  [[[3, 3], [3, 17], [13, 17]]],
  [[[1, 3], [13, 3]], [[2, 10], [12, 10]], [[1, 17], [13, 17]]],
  [[[2, 3], [12, 3], [12, 17], [2, 17], [2, 3]]],
  [[[3, 18], [7, 2], [11, 18]], [[5, 12], [9, 12]]],
  [[[1, 3], [13, 17]], [[13, 3], [1, 17]]],
  [[[2, 3], [12, 3], [12, 10], [2, 10], [2, 17], [12, 17]]],
  [[[4, 2], [4, 18]], [[10, 2], [10, 18]], [[1, 7], [13, 7]]],
  [[[2, 4], [11, 4]], [[2, 10], [11, 10]], [[12, 2], [12, 11], [5, 18]]],
  [[[1, 9], [13, 9]], [[7, 3], [7, 9]], [[2, 18], [7, 9], [12, 18]]],
  [[[7, 2], [7, 18]]],
  [[[2, 3], [12, 3], [12, 17], [2, 17], [2, 3]], [[2, 10], [12, 10]]],
  [[[2, 5], [6, 2]], [[2, 12], [12, 5]], [[4, 18], [12, 11]]],
  [[[1, 4], [13, 4]], [[9, 4], [9, 18]], [[9, 9], [3, 15]]],
]

const buildScene = (): string => {
  const random = makeRandom(20261204)
  const pick = (count: number): number => Math.floor(random() * count)

  // One sign drawn in the cell at a column and row of the grid, sometimes mirrored.
  const sign = (column: number, row: number): string => {
    const strokes = SIGNS[pick(SIGNS.length)] ?? []
    const isMirrored = random() < 0.4

    return strokes
      .map(stroke => stroke.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${column * COLUMN + 3 + Math.round((isMirrored ? 14 - x : x) * 0.86)} ${row * CELL + 2 + Math.round(y * 0.86)}`).join(''))
      .join('')
  }

  // The signs never move, and nothing that moves is masked. The light falls behind a still sheet of night with the
  // signs cut out of it, so a step of the rain moves layers and repaints nothing: masking the moving light itself made
  // every step redraw the whole screen, which is heavy enough for the app to hold the scene still.
  // The tile is the sheet's mask: white keeps the night, and each sign is a dark stroke that lets the light through.
  let tileSigns = ''

  for (let column = 0; column < TILE_COLUMNS; column += 1) {
    for (let row = 0; row < TILE_ROWS; row += 1) {
      tileSigns += sign(column, row)
    }
  }
  const grid =
    `<pattern id="gp" patternUnits="userSpaceOnUse" width="${TILE_COLUMNS * COLUMN}" height="${TILE_ROWS * CELL}">` +
    `<rect x="0" y="0" width="${TILE_COLUMNS * COLUMN}" height="${TILE_ROWS * CELL}" fill="#ffffff"></rect>` +
    `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${tileSigns}" stroke="#a5a5a5" stroke-width="4.8"></path><path d="${tileSigns}" stroke="#000000" stroke-width="1.6"></path></g></pattern>`

  // Some cells change their sign in place. The sheet is left open over those cells, and each gets two small covers of
  // night, one for each sign, that take turns. Only their opacity changes, so the swap repaints nothing either.
  const night = `<rect x="0" y="0" width="${W}" height="${H}" fill="${BACKGROUND}"></rect><ellipse cx="${W / 2}" cy="${H / 2}" rx="950" ry="640" fill="url(#bgl)"></ellipse>`
  let openCells = ''
  const taken = new Set<string>()
  let coverMasks = ''
  let covers = ''

  for (const kind of [0, 1, 2]) {
    let cells = ''
    let first = ''
    let second = ''

    for (let i = 0; i < SWAPS; i += 1) {
      const column = pick(Math.ceil(W / COLUMN))
      const row = pick(Math.ceil(H / CELL))

      // Two covers over one cell would hide each other's sign.
      if (taken.has(`${column} ${row}`)) {
        continue
      }
      taken.add(`${column} ${row}`)
      openCells += `M${column * COLUMN} ${row * CELL}h${COLUMN}v${CELL}h${-COLUMN}z`
      // A cover laps half a unit over the sheet around its cell, so no light leaks along the seam.
      cells += `M${column * COLUMN - 0.5} ${row * CELL - 0.5}h${COLUMN + 1}v${CELL + 1}h${-COLUMN - 1}z`
      first += sign(column, row)
      second += sign(column, row)
    }

    for (const [name, signs] of [['a', first], ['b', second]] as const) {
      coverMasks += `<mask id="${name}${kind}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><path d="${cells}" fill="#ffffff"></path><path d="${signs}" fill="none" stroke="#000000" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"></path></mask>`
      covers += `<g class="${name}${kind}"${name === 'b' ? ' opacity="0"' : ''}><g mask="url(#${name}${kind})">${night}</g></g>`
    }
  }
  const mask = `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect x="0" y="0" width="${W}" height="${H}" fill="url(#gp)"></rect><path d="${openCells}" fill="#000000"></path></mask>${coverMasks}`

  // A drop is light, not signs: a strip that fades in from its top to its bright lower end. Some end in a white head.
  const gradients = LENGTHS.map((length, i) => {
    const head = ((length - 1) / length).toFixed(3)
    const trail = '<stop offset="0" stop-color="#8a2be2" stop-opacity="0"></stop><stop offset=".5" stop-color="#a64dff" stop-opacity=".5"></stop>'

    return (
      `<linearGradient id="h${i}" x1="0" y1="0" x2="0" y2="1">${trail}<stop offset="${head}" stop-color="#d294ff"></stop><stop offset="${head}" stop-color="#ffffff"></stop><stop offset="1" stop-color="#ffffff"></stop></linearGradient>` +
      `<linearGradient id="p${i}" x1="0" y1="0" x2="0" y2="1">${trail}<stop offset="1" stop-color="#d294ff"></stop></linearGradient>`
    )
  }).join('')

  // A layer of drops. Each drop joins one of a few groups, and each group steps down a cell at a time at its own speed,
  // so drops in one column fall at different speeds. Every drop is drawn twice, one period apart, so a group loops without a seam.
  const layer = (columns: number[], groupTimes: ReadonlyArray<readonly [number, number]>, periodCells: number, perColumn: number, className: string, headShare: number): string => {
    const groups = groupTimes.map(([seconds, steps]) => ({ seconds, steps, byFill: new Map<string, string[]>() }))

    for (const column of columns) {
      for (let k = 0; k < perColumn; k += 1) {
        const group = groups[pick(groups.length)]
        const lengthIndex = pick(LENGTHS.length)
        const length = LENGTHS[lengthIndex] ?? 12
        const slot = periodCells / perColumn
        const row = Math.round(k * slot + random() * Math.max(1, slot - length))
        const fill = `${random() < headShare ? 'h' : 'p'}${lengthIndex}`

        if (group === undefined) {
          continue
        }

        const rects = group.byFill.get(fill) ?? []

        for (const copy of [0, -periodCells]) {
          rects.push(`<rect x="${column * COLUMN}" y="${(row + copy) * CELL}" width="${COLUMN}" height="${length * CELL}"></rect>`)
        }
        group.byFill.set(fill, rects)
      }
    }

    return groups
      .map(group => {
        const step = group.seconds / periodCells
        const delay = (Math.floor(random() * periodCells) * step).toFixed(2)
        const drops = [...group.byFill].map(([fill, rects]) => `<g fill="url(#${fill})">${rects.join('')}</g>`).join('')

        return `<g class="${className}" style="animation-duration:${group.seconds}s;animation-timing-function:steps(${group.steps});animation-delay:-${delay}s">${drops}</g>`
      })
      .join('')
  }

  const frontColumns = Array.from({ length: Math.ceil(W / COLUMN) }, (_, column) => column)
  const front = layer(frontColumns, [[6, 120], [6, 120], [12, 240], [18, 360]], FRONT_CELLS, 2, 'r', 0.35)

  const css = [
    `@keyframes r{to{transform:translateY(${FRONT_CELLS * CELL}px)}}`,
    '.r{animation:r infinite;will-change:transform}',
    '.a0,.b0,.a1,.b1,.a2,.b2{will-change:opacity}',
    '@keyframes sa{0%{opacity:1}50%,100%{opacity:0}}',
    '@keyframes sb{0%{opacity:0}50%,100%{opacity:1}}',
    '.a0{animation:sa 1.6s step-end infinite}.b0{animation:sb 1.6s step-end infinite}',
    '.a1{animation:sa 2.4s step-end infinite}.b1{animation:sb 2.4s step-end infinite}',
    '.a2{animation:sa 3.2s step-end infinite}.b2{animation:sb 3.2s step-end infinite}',
  ].join('')

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">`,
    `<style>${css}</style>`,
    `<defs>${grid}${mask}${gradients}<radialGradient id="bgl"><stop offset="0" stop-color="#4a148c" stop-opacity=".42"></stop><stop offset="1" stop-color="#4a148c" stop-opacity="0"></stop></radialGradient></defs>`,
    night,
    `<rect x="0" y="0" width="${W}" height="${H}" fill="#8a2be2" opacity=".11"></rect>`,
    front,
    `<g mask="url(#m)">${night}</g>`,
    covers,
    '</svg>',
  ].join('')
}

const SCENE = buildScene()

const BACKDROP: ThemeSetArgs = {
  colors: theme,
  backdrop: { scene: SCENE_NAME, glass: { blur: 0, tint: '#07040f', opacity: 0.8 } },
}

const LOOK: ThemeSetArgs = {
  ...BACKDROP,
  style: {
    Heading: { color: '#d9a6ff' },
    // The person's bubble: outline and glow only, no fill, so the rain shows through.
    UserMessage: {
      borderColor: '#b14dff',
      borderWidth: 1,
      radius: [14, 3, 14, 3],
      shadow: { blur: 14, color: '#b14dff66' },
    },
    // Claude's reply: neon outline only, no fill, so the rain shows through. Corners mirror the person's bubble.
    AssistantMessage: {
      borderColor: '#5b2a99',
      borderWidth: 1,
      radius: [3, 14, 3, 14],
      padding: 14,
      shadow: { blur: 10, color: '#7a2bd433' },
    },
    // A tool call's row: a thin terminal strip in code type.
    ToolUse: {
      color: '#c3b3e0',
      fontFamily: ['code'],
      backgroundColor: '#0b0716',
      borderColor: '#3b1f63',
      borderWidth: 1,
      radius: 6,
      paddingX: 10,
      paddingY: 4,
    },
  },
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))

    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }

    let set

    try {
      set = await $.theme.set(LOOK)
    } catch (error) {
      // A build that takes no `style`: keep the colors and the scene.
      $.ui.log(String(error))
      set = await $.theme.set(BACKDROP)
    }

    if (!set.isDrawn) {
      $.ui.status(set.reason)
    }

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') {
      return next(e)
    }

    const { Svg } = $.ui.resolve(e)

    return <Svg source={SCENE} alt="Light running down columns of glowing purple signs on a dark screen, like rain" isInteractive />
  })
}
