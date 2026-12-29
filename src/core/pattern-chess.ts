import { readGame } from './chess-game'
import { arc, box, line } from './draw-shapes'
import { lettering } from './lettering'
import { Cover, isInside } from './pattern-cranes'
import { clipToPage } from './pattern-tools'
import type { Point } from './scene-model'

/** Half of each piece from its foot to its top, in parts of a square; the other half mirrors it. */
const HALVES: Record<string, number[][]> = {
  P: [[0.27, 0], [0.27, 0.07], [0.2, 0.12], [0.1, 0.24], [0.08, 0.4], [0.16, 0.43], [0.08, 0.47], [0.13, 0.52], [0.15, 0.6], [0.12, 0.68], [0.06, 0.73], [0, 0.74]],
  R: [[0.3, 0], [0.3, 0.08], [0.22, 0.14], [0.17, 0.24], [0.16, 0.52], [0.24, 0.59], [0.24, 0.78], [0.15, 0.78], [0.15, 0.71], [0.06, 0.71], [0.06, 0.78], [0, 0.78]],
  B: [[0.3, 0], [0.3, 0.08], [0.2, 0.14], [0.1, 0.27], [0.08, 0.44], [0.18, 0.48], [0.09, 0.52], [0.15, 0.62], [0.14, 0.72], [0.05, 0.84], [0.05, 0.89], [0, 0.92]],
  Q: [[0.32, 0], [0.32, 0.08], [0.22, 0.15], [0.12, 0.3], [0.1, 0.48], [0.2, 0.52], [0.12, 0.57], [0.25, 0.86], [0.14, 0.76], [0.1, 0.91], [0.04, 0.78], [0, 0.95]],
  K: [[0.32, 0], [0.32, 0.08], [0.23, 0.15], [0.13, 0.3], [0.11, 0.48], [0.21, 0.52], [0.13, 0.57], [0.21, 0.78], [0.05, 0.83], [0.04, 0.88], [0.11, 0.88], [0.11, 0.94], [0.04, 0.94], [0.04, 1.01], [0, 1.01]],
}
const KNIGHT = [[-0.3, 0], [0.3, 0], [0.3, 0.08], [0.23, 0.13], [0.26, 0.34], [0.23, 0.58], [0.12, 0.76], [0.03, 0.82], [0.01, 0.92], [-0.06, 0.8], [-0.16, 0.7], [-0.29, 0.52], [-0.29, 0.43], [-0.2, 0.41], [-0.12, 0.49], [-0.03, 0.46], [-0.14, 0.31], [-0.21, 0.13], [-0.3, 0.08], [-0.3, 0]]

/** A whole game on one board: every move a curve, and the pieces where they ended. */
export function chessGame(
  width: number,
  height: number,
  _seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const { moves, board, tags, result } = (() => {
    try {
      return readGame(texts.pgn)
    } catch {
      return readGame('')
    }
  })()
  const paths: Point[][] = []
  const isWide = width > height * 1.15
  const edge = isWide ? height : Math.min(width, height * 0.72)
  const unit = edge / 100
  const [bx, by] = isWide ? [0, 0] : [(width - edge) / 2, unit * 20]
  const border = unit * 4
  const s = (edge - border * 2) / 8
  const isTurned = v.side > 0
  const at = (square: number): Point => {
    const [x, y] = isTurned ? [7 - (square % 8), square >> 3] : [square % 8, 7 - (square >> 3)]
    return { x: bx + border + (x + 0.5) * s, y: by + border + (y + 0.5) * s }
  }

  const cover = new Cover(width, height)
  const draw = (path: Point[]) => paths.push(...cover.visible(path))
  if (v.pieces) {
    board.forEach((piece, square) => {
      if (piece === ' ') return
      const kind = piece.toUpperCase()
      const c = at(square)
      const half = HALVES[kind]
      const shape = kind === 'N' ? KNIGHT : [...half.map(([x, y]) => [-x, y]), ...[...half].reverse()]
      const size = s * 0.78
      const foot = c.y + s * 0.4
      const outline = [...shape, shape[0]].map(([x, y]) => ({ x: c.x + x * size, y: foot - y * size }))
      draw(outline)
      if (piece !== kind) {
        // Black pieces are filled with fine lines.
        const flat = outline.map((p) => [p.x, p.y])
        for (let y = foot - size * 1.05; y < foot; y += 0.42) {
          let from = -1
          for (let x = c.x - size * 0.4; x <= c.x + size * 0.4; x += 0.1) {
            const isIn = isInside(flat, x - 0.15, y) && isInside(flat, x + 0.15, y)
            if (isIn && from < 0) from = x
            if (!isIn && from >= 0) {
              if (x - from > 0.3) paths.push(line(from, y, x, y))
              from = -1
            }
          }
        }
      } else if (kind === 'N') paths.push(arc(c.x - 0.1 * size, foot - 0.64 * size, 0.022 * size))
      if (piece === kind && kind !== 'N') draw([half[1], half[1]].map(([x, y], i) => ({ x: c.x + (i ? x : -x) * size, y: foot - y * size })))
      cover.addShape(outline)
    })
  }

  // Moves, last one on top; each leaves a little white beside it, so crossings read as over and under.
  const shown = Math.round((moves.length * v.moves) / 100)
  const used = new Map<string, number>()
  const curves = moves.slice(0, shown).map((move, i) => {
    const [a, b] = [at(move.from), at(move.to)]
    const key = [move.from, move.to].sort((p, q) => p - q).join()
    const times = used.get(key) ?? 0
    used.set(key, times + 1)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const [nx, ny] = [-(b.y - a.y) / length, (b.x - a.x) / length]
    const isKnight = move.piece.toUpperCase() === 'N'
    // Knights turn a corner; everything else swings to one side, white and black to opposite ones.
    const bend = (isKnight ? 0.3 : 0.16 + times * 0.1) * length * (v.curve / 50) * (i % 2 ? -1 : 1)
    const middle = { x: (a.x + b.x) / 2 + nx * bend * 2, y: (a.y + b.y) / 2 + ny * bend * 2 }
    const curve = Array.from({ length: 33 }, (_, k) => {
      const t = k / 32
      return { x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * middle.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * middle.y + t * t * b.y }
    })
    return { curve, isBlack: i % 2 === 1, move }
  })
  const beside = (path: Point[], off: number) =>
    path.map((p, i) => {
      const [a, b] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]]
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
      return { x: p.x - ((b.y - a.y) / length) * off, y: p.y + ((b.x - a.x) / length) * off }
    })
  for (const { curve, isBlack, move } of [...curves].reverse()) {
    const end = curve[curve.length - 1]
    const r = s * 0.075
    if (move.isCapture) {
      for (const way of [1, -1]) draw([{ x: end.x - r * 1.3, y: end.y - r * 1.3 * way }, { x: end.x + r * 1.3, y: end.y + r * 1.3 * way }])
    } else draw(arc(end.x, end.y, r))
    cover.addShape(arc(end.x, end.y, r * 1.25))
    if (isBlack) for (const off of [0.3, -0.3]) draw(beside(curve, off))
    else draw(curve)
    const room = isBlack ? 0.85 : 0.6
    const strip = [...beside(curve, room), ...beside(curve, -room).reverse()]
    // In short pieces, because a strip that bends back on itself has no clear inside.
    for (let i = 0; i + 1 < curve.length; i++) {
      const last = strip.length - 1
      cover.addShape([strip[i], strip[i + 1], strip[last - i - 1], strip[last - i], strip[i]])
    }
  }

  // The board, behind everything.
  for (let square = 0; square < 64; square++) {
    if (((square % 8) + (square >> 3)) % 2) continue
    const c = at(square)
    const [x, y] = [c.x - s / 2, c.y - s / 2]
    for (let d = v.hatch; d < s * 2; d += v.hatch) {
      const [p, q] = [Math.min(d, s), Math.max(0, d - s)]
      draw([{ x: x + q, y: y + p }, { x: x + p, y: y + q }])
    }
  }
  const [gx, gy, g] = [bx + border, by + border, s * 8]
  for (let i = 1; i < 8; i++) {
    draw(line(gx + i * s, gy, gx + i * s, gy + g))
    draw(line(gx, gy + i * s, gx + g, gy + i * s))
  }
  paths.push(box(gx, gy, g, g), box(gx - unit * 0.7, gy - unit * 0.7, g + unit * 1.4, g + unit * 1.4))
  for (let i = 0; i < 8; i++) {
    const k = isTurned ? 7 - i : i
    paths.push(...lettering('abcdefgh'[k], { x: gx + (i + 0.5) * s, y: gy + g + border * 0.85, size: unit * 2, align: 'middle' }))
    paths.push(...lettering(String(8 - k), { x: gx - border * 0.62, y: gy + (i + 0.5) * s + unit, size: unit * 2, align: 'middle' }))
  }

  // Title, players and the score.
  const side = isWide ? { x: edge + unit * 4, w: width - edge - unit * 4 } : { x: 0, w: width }
  const middle = side.x + side.w / 2
  const title = texts.title || tags.Event || ''
  paths.push(...lettering(title, { x: middle, y: unit * 9, size: unit * 7.5, align: 'middle', maxWidth: side.w, font: 'script' }))
  const players = texts.players || (tags.White ? `${tags.White} - ${tags.Black ?? ''}` : '')
  const facts = [players, /^\d{4}/.exec(tags.Date ?? '')?.[0], result].filter(Boolean).join('   ')
  paths.push(...lettering(facts, { x: middle, y: unit * 16.5, size: unit * 2.4, align: 'middle', maxWidth: side.w, spacing: 0.12 }))
  const top = isWide ? unit * 24 : by + edge + unit * 5
  const room = { w: side.w, h: height - top }
  const full = Math.ceil(moves.length / 2)
  if (v.score && full > 0 && room.h > 4) {
    // As many columns as it takes to keep the letters big.
    let best = { columns: 1, size: 0 }
    for (let columns = 1; columns <= 8; columns++) {
      const size = Math.min(room.h / Math.ceil(full / columns) / 1.75, room.w / columns / 12.5, unit * 2.4)
      if (size > best.size) best = { columns, size }
    }
    const rows = Math.ceil(full / best.columns)
    const { size } = best
    if (size > 0.7) {
      for (let i = 0; i < full; i++) {
        const x = side.x + (room.w * Math.floor(i / rows)) / best.columns
        const y = top + ((i % rows) + 1) * size * 1.75 - size * 0.5
        paths.push(...lettering(`${i + 1}`, { x: x + size * 1.9, y, size, align: 'right' }))
        paths.push(...lettering(moves[i * 2].text, { x: x + size * 2.7, y, size, maxWidth: size * 4.4 }))
        if (moves[i * 2 + 1]) paths.push(...lettering(moves[i * 2 + 1].text, { x: x + size * 7.5, y, size, maxWidth: size * 4.6 }))
      }
    }
  }
  return clipToPage(paths, width, height)
}
