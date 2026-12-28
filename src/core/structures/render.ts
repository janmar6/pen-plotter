import { createRandom } from '../pattern-tools'
import type { Point } from '../scene-model'
import { type BlockState, type Model, turnDirection, turnPosition, turnState } from './model'
import type { Path } from './cobble'
import { hasOwnShading, materialOf, R, RIGHT, shapeOf, texture, TOP } from './shapes'

export type RenderOptions = {
  width: number
  height: number
  /** Which corner to look from, in quarter turns. */
  view: number
  /** 0 to 1: how much of the blocks' surface is drawn. */
  texture: number
  /** Shading lines per block on the sides facing right; 0 for none. */
  shade: number
  /** Outline every single block. */
  grid: boolean
  seed: number
  /** Take out the upper front corner, to look inside. */
  cutOpen?: boolean
}

/** Lines closer than this run together on paper. */
const MIN_GAP_MM = 0.7

/** Always goes on with the closest line, so the picture grows outwards and the pen hardly travels. */
function nearestFirst(paths: Point[][], from: Point): Point[][] {
  const left = [...paths]
  const ordered: Point[][] = []
  let { x, y } = from
  while (left.length > 0) {
    let [best, bestDistance, turned] = [0, Infinity, false]
    for (let i = 0; i < left.length; i++) {
      const [first, last] = [left[i][0], left[i][left[i].length - 1]]
      const toFirst = (first.x - x) ** 2 + (first.y - y) ** 2
      const toLast = (last.x - x) ** 2 + (last.y - y) ** 2
      if (Math.min(toFirst, toLast) >= bestDistance) continue
      ;[best, bestDistance, turned] = [i, Math.min(toFirst, toLast), toLast < toFirst]
    }
    const path = turned ? left[best].reverse() : left[best]
    left[best] = left[left.length - 1]
    left.pop()
    // The pen stays down where one line starts at the end of another.
    if (bestDistance < 1e-9 && ordered.length > 0) ordered[ordered.length - 1].push(...path.slice(1))
    else ordered.push(path)
    ;({ x, y } = path[path.length - 1])
  }
  return ordered
}

/**
 * Seen from a corner, every little cube face covers two triangles of one regular grid.
 * Keeping the nearest face for each triangle hides everything behind it exactly.
 * Grid position (a, b) is where the corner (x, y, z) lands: a = x - z, b = y - z.
 */
export function renderModel(model: Model, options: RenderOptions): Point[][] {
  let cells: { x: number; y: number; z: number; state: BlockState }[] = []
  let [minX, minY, minZ] = [Infinity, Infinity, Infinity]
  let [maxX, maxY, maxZ] = [-Infinity, -Infinity, -Infinity]
  model.forEach((x, height, z, state) => {
    const [tx, ty] = turnPosition(x, z, options.view)
    const turned = turnState(state, options.view)
    if (shapeOf(turned).quads.length === 0) return
    cells.push({ x: tx, y: ty, z: height, state: turned })
    minX = Math.min(minX, tx)
    minY = Math.min(minY, ty)
    minZ = Math.min(minZ, height)
    maxX = Math.max(maxX, tx)
    maxY = Math.max(maxY, ty)
    maxZ = Math.max(maxZ, height)
  })
  if (cells.length === 0) return []

  const [sizeX, sizeY, sizeZ] = [maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1]
  if (options.cutOpen) {
    cells = cells.filter(
      (c) =>
        c.x <= (minX + maxX) / 2 || c.y <= (minY + maxY) / 2 || c.z <= minZ + Math.max(1, (maxZ - minZ) * 0.25),
    )
  }
  const solid = new Uint8Array(sizeX * sizeY * sizeZ)
  for (const c of cells) {
    c.x -= minX
    c.y -= minY
    c.z -= minZ
    if (shapeOf(c.state).full) solid[c.x + sizeX * (c.y + sizeY * c.z)] = 1
  }
  const isSolid = (x: number, y: number, z: number) =>
    x < sizeX && y < sizeY && z < sizeZ && solid[x + sizeX * (y + sizeY * z)] === 1

  const offset = sizeZ * R + 2
  const spanA = (sizeX + sizeZ) * R + 5
  const spanB = (sizeY + sizeZ) * R + 5
  const faces = new Int32Array(spanA * spanB * 2).fill(-1)
  const nearest = new Int32Array(spanA * spanB * 2).fill(-1)
  /** Each grid square holds a right-hand (0) and a left-hand (1) triangle. */
  const triangle = (a: number, b: number, half: number) => ((b + offset) * spanA + a + offset) * 2 + half

  cells.forEach((c, index) => {
    const covered = [isSolid(c.x, c.y, c.z + 1), isSolid(c.x + 1, c.y, c.z), isSolid(c.x, c.y + 1, c.z)]
    if (covered[0] && covered[1] && covered[2]) return
    for (const [qx, qy, qz, face] of shapeOf(c.state).quads) {
      const level = face === TOP ? qz : face === RIGHT ? qx : qy
      if (level === R - 1 && covered[face]) continue
      const [x, y, z] = [c.x * R + qx, c.y * R + qy, c.z * R + qz]
      const [p, q, near] = [x - z, y - z, x + y + z]
      const id = index * 12 + face * 4 + level
      const cover = (a: number, b: number, half: number) => {
        const i = triangle(a, b, half)
        if (near <= nearest[i]) return
        nearest[i] = near
        faces[i] = id
      }
      if (face === TOP) {
        cover(p - 1, q - 1, 0)
        cover(p - 1, q - 1, 1)
      } else if (face === RIGHT) {
        cover(p, q, 0)
        cover(p, q - 1, 1)
      } else {
        cover(p, q, 1)
        cover(p - 1, q, 0)
      }
    }
  })

  type GridPoint = [number, number]
  type GridPath = GridPoint[]
  const toPage = ([a, b]: GridPoint) => ({ x: (a - b) * Math.cos(Math.PI / 6), y: (a + b) / 2 })
  const [fromA, toA, fromB, toB] = [1 - offset, spanA - offset - 1, 1 - offset, spanB - offset - 1]
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let b = fromB; b < toB; b++) {
    for (let a = fromA; a < toA; a++) {
      const [first, second] = [faces[triangle(a, b, 0)] >= 0, faces[triangle(a, b, 1)] >= 0]
      if (!first && !second) continue
      const corners: GridPath = [[a, b], [a + 1, b + 1]]
      if (first) corners.push([a + 1, b])
      if (second) corners.push([a, b + 1])
      for (const corner of corners) {
        const p = toPage(corner)
        left = Math.min(left, p.x)
        right = Math.max(right, p.x)
        top = Math.min(top, p.y)
        bottom = Math.max(bottom, p.y)
      }
    }
  }
  // Wires on the far side are left out, or a cage would be a tangle.
  const wires = model.wires
    .filter(({ facing }) => !facing || /south|east/.test(turnDirection(facing, options.view)))
    .map(({ points }) =>
      points.map(([x, height, z]) => {
        const [tx, ty] = turnPosition(x - 0.5, z - 0.5, options.view)
        return [(tx + 0.5 - minX) * R, (ty + 0.5 - minY) * R, (height - minZ) * R]
      }),
    )
  for (const [x, y, z] of wires.flat()) {
    const p = toPage([x - z, y - z])
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
  }
  const scale = Math.min(options.width / (right - left), options.height / (bottom - top))
  const blockMm = scale * R

  const numbers = new Map<string, number>()
  const material = cells.map(({ state }) => {
    const name = materialOf(state.id)
    const known = numbers.get(name) ?? numbers.size
    numbers.set(name, known)
    return known
  })
  /** Where a face lies along the direction it looks in. */
  const plane = (id: number) => {
    const c = cells[Math.floor(id / 12)]
    const face = Math.floor(id / 4) % 3
    return (face === TOP ? c.z : face === RIGHT ? c.x : c.y) * R + (id % 4)
  }
  const differs = (first: number, second: number) => {
    const [f, g] = [faces[first], faces[second]]
    if (f === g) return false
    if (f < 0 || g < 0) return true
    const [cellF, cellG] = [Math.floor(f / 12), Math.floor(g / 12)]
    // Steps and rims inside a block are left out when they'd only make a blot.
    if (cellF === cellG && blockMm < 1.4) return false
    if (Math.floor(f / 4) % 3 !== Math.floor(g / 4) % 3 || plane(f) !== plane(g)) return true
    return material[cellF] !== material[cellG] || (options.grid && cellF !== cellG)
  }

  // Edges, merged into the longest possible straight lines in each of the three directions.
  const outlines: GridPath[] = []
  const run = (
    length: number,
    at: (i: number) => GridPoint,
    drawn: (a: number, b: number) => boolean,
  ) => {
    let start = -1
    for (let i = 0; i <= length; i++) {
      const [a, b] = at(i)
      const on = i < length && a >= fromA && b >= fromB && a < toA && b < toB && drawn(a, b)
      if (on && start < 0) start = i
      if (!on && start >= 0) {
        outlines.push([at(start), at(i)])
        start = -1
      }
    }
  }
  for (let b = fromB; b < toB; b++) {
    run(toA - fromA, (i) => [fromA + i, b], (a) => differs(triangle(a, b, 0), triangle(a, b - 1, 1)))
  }
  for (let a = fromA; a < toA; a++) {
    run(toB - fromB, (i) => [a, fromB + i], (_, b) => differs(triangle(a - 1, b, 0), triangle(a, b, 1)))
  }
  for (let d = fromA - toB; d <= toA - fromB; d++) {
    const start = Math.max(fromA, fromB + d)
    run(
      Math.max(toA - fromA, toB - fromB),
      (i) => [start + i, start + i - d],
      (a, b) => differs(triangle(a, b, 0), triangle(a, b, 1)),
    )
  }

  // Evenly divided blocks, so shading falls on the joints of bricks and boards and not beside them.
  const mostLines = blockMm / MIN_GAP_MM
  const lines = [8, 6, 4, 2, 1].find((n) => n <= mostLines && n <= options.shade + 1)
  const shadeGap = options.shade === 0 ? 0 : lines && (lines > 1 || options.shade === 1) ? 1 / lines : MIN_GAP_MM / blockMm
  const visible = [...new Set(faces)].filter((id) => id >= 0)
  const details = visible.map((id) => {
    const cell = Math.floor(id / 12)
    const c = cells[cell]
    const face = Math.floor(id / 4) % 3
    const level = ((id % 4) + 1) / R
    const paths: Path[] =
      options.texture > 0
        ? texture(c.state, face, {
            random: createRandom(options.seed + cell * 7919 + face),
            amount: options.texture,
            blockMm,
            shadeGapMm: shadeGap * blockMm,
            along: face === RIGHT ? c.y : c.x,
            height: face === TOP ? c.y : c.z,
          })
        : []
    const isShaded = paths.length > 0 && hasOwnShading(c.state.id)
    if (face === RIGHT && shadeGap > 0 && !isShaded) {
      const drawn = paths.filter((p) => p.length === 2 && p[0][1] === p[1][1]).map((p) => p[0][1])
      for (let line = Math.ceil(c.z / shadeGap - 1e-9); line * shadeGap < c.z + 1 - 1e-9; line++) {
        const y = line * shadeGap - c.z
        if (!drawn.some((other) => Math.abs(other - y) < 0.01)) paths.push([[0, y], [1, y]])
      }
    }
    const toGrid = ([s, t]: GridPoint): GridPoint => {
      const [x, y, z] = face === TOP ? [s, t, level] : face === RIGHT ? [level, s, t] : [s, level, t]
      return [(c.x + x - c.z - z) * R, (c.y + y - c.z - z) * R]
    }
    const shown = (s: number, t: number) => {
      // Just inside the face, so lines on its rim count as part of it.
      const [a, b] = toGrid([0.5 + (s - 0.5) * 0.998, 0.5 + (t - 0.5) * 0.998])
      const [ia, ib] = [Math.floor(a), Math.floor(b)]
      return faces[triangle(ia, ib, a - ia >= b - ib ? 0 : 1)] === id
    }
    const pieces: GridPath[] = []
    for (const path of paths) {
      let current: GridPath = []
      for (let i = 1; i < path.length; i++) {
        const [x1, y1] = path[i - 1]
        const [x2, y2] = path[i]
        const at = (t: number): GridPoint => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]
        const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) * 16))
        for (let k = 0; k < steps; k++) {
          if (shown(...at((k + 0.5) / steps))) {
            if (current.length === 0) current.push(toGrid(at(k / steps)))
            if (k === steps - 1) current.push(toGrid(at(1)))
          } else {
            if (current.length > 0) pieces.push(k > 0 ? [...current, toGrid(at(k / steps))] : current)
            current = []
          }
        }
      }
      pieces.push(current)
    }
    return pieces.filter((piece) => piece.length > 1)
  })

  const bars: GridPath[] = []
  for (const points of wires) {
    for (let i = 1; i < points.length; i++) {
      const [from, to] = [points[i - 1], points[i]]
      const at = (t: number) => from.map((v, axis) => v + (to[axis] - v) * t)
      const steps = Math.max(1, Math.ceil(Math.hypot(...from.map((v, axis) => to[axis] - v)) * 2))
      let start = -1
      for (let k = 0; k <= steps; k++) {
        const [x, y, z] = at((k + 0.5) / steps)
        const [a, b] = [x - z, y - z]
        const [ia, ib] = [Math.floor(a), Math.floor(b)]
        const isOnGrid = ia >= fromA && ib >= fromB && ia < toA && ib < toB
        // A face lies about two small cubes nearer than the cube corner it's stored with.
        const inFront = !isOnGrid || x + y + z > nearest[triangle(ia, ib, a - ia >= b - ib ? 0 : 1)] + 1.2
        if (k < steps && inFront) {
          if (start < 0) start = k
        } else if (start >= 0) {
          const ends = [at(start / steps), at(k / steps)]
          bars.push(ends.map(([ex, ey, ez]): GridPoint => [ex - ez, ey - ez]))
          start = -1
        }
      }
    }
  }

  const place = (path: GridPath): Point[] =>
    path.map((corner) => {
      const p = toPage(corner)
      return {
        x: options.width / 2 + (p.x - (left + right) / 2) * scale,
        y: options.height / 2 + (p.y - (top + bottom) / 2) * scale,
      }
    })
  return nearestFirst([...outlines, ...details.flat(), ...bars].map(place), { x: options.width / 2, y: options.height })
}
