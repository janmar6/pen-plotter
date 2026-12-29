import { lettering } from './lettering'
import { clipToPage, createRandom } from './pattern-tools'
import type { Point } from './scene-model'

type Room = { x: number; y: number; w: number; h: number; isRound: boolean }
type Cell = [number, number]

const circle = (x: number, y: number, r: number, steps = 40): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => ({
    x: x + Math.cos((i / steps) * Math.PI * 2) * r,
    y: y + Math.sin((i / steps) * Math.PI * 2) * r,
  }))

/** The parts of a line where a test holds. */
function where(path: Point[], step: number, test: (p: Point) => boolean): Point[][] {
  const parts: Point[][] = []
  let part: Point[] = []
  const flush = () => {
    if (part.length > 1) parts.push(part)
    part = []
  }
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]]
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step))
    for (let k = 0; k < steps; k++) {
      const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
      if (!test(at((k + 0.5) / steps))) {
        flush()
        continue
      }
      if (part.length === 0) part.push(at(k / steps))
      part.push(at((k + 1) / steps))
    }
  }
  flush()
  return parts.map((points) =>
    // Straight runs need only their ends.
    points.filter((p, i) => {
      const [a, b] = [points[i - 1], points[i + 1]]
      return !a || !b || Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) > 1e-4
    }),
  )
}

/** A dungeon for tabletop games, drawn like the old hand-made maps, with hatched rock around it. */
export function dungeonMap(
  width: number,
  height: number,
  seed: number,
  v: Record<string, number>,
  texts: Record<string, string>,
): Point[][] {
  const random = createRandom(seed)
  const whole = (from: number, to: number) => from + Math.floor(random() * (to - from + 1))
  const paths: Point[][] = []
  const titleRoom = texts.title ? Math.min(16, height * 0.12) : 0
  // At least 14 squares each way, or no two rooms fit.
  const size = Math.min(v.square, width / 14, (height - titleRoom) / 14)
  const columns = Math.floor(width / size)
  const rows = Math.floor((height - titleRoom) / size)
  const left = (width - columns * size) / 2
  const top = titleRoom + (height - titleRoom - rows * size) / 2
  const at = (x: number, y: number): Point => ({ x: left + x * size, y: top + y * size })

  const rooms: Room[] = []
  for (let tries = 0; tries < 600 && rooms.length < v.rooms; tries++) {
    const isRound = random() < 0.2
    const w = isRound ? whole(2, 3) * 2 + 1 : whole(3, 8)
    const h = isRound ? w : whole(3, 7)
    const [x, y] = [whole(2, columns - w - 2), whole(2, rows - h - 2)]
    if (x < 2 || y < 2 || x + w > columns - 2 || y + h > rows - 2) continue
    if (rooms.some((o) => x < o.x + o.w + 2 && o.x < x + w + 2 && y < o.y + o.h + 2 && o.y < y + h + 2)) continue
    rooms.push({ x, y, w, h, isRound })
  }
  // Numbered in reading order, so a room is easy to find.
  rooms.sort((a, b) => Math.round((a.y - b.y) / 5) || a.x - b.x)

  /** -1 rock, -2 corridor, otherwise the number of the room. */
  const map = new Int16Array(columns * rows).fill(-1)
  const near = new Uint8Array(columns * rows)
  rooms.forEach((room, i) => {
    for (let y = room.y - 1; y <= room.y + room.h; y++) {
      for (let x = room.x - 1; x <= room.x + room.w; x++) {
        const isInside = x >= room.x && y >= room.y && x < room.x + room.w && y < room.y + room.h
        // The corners around a round room are rock.
        const isCorner = room.isRound && Math.hypot(x + 0.5 - room.x - room.w / 2, y + 0.5 - room.y - room.h / 2) > room.w / 2
        if (isInside && !isCorner) map[y * columns + x] = i
        else near[y * columns + x] = 1
      }
    }
  })
  const middle = (room: Room): Cell => [room.x + Math.floor(room.w / 2), room.y + Math.floor(room.h / 2)]
  const edge = ([ax, ay]: Cell, [bx, by]: Cell) => `${Math.min(ax, bx)},${Math.min(ay, by)},${ax === bx ? 'h' : 'v'}`
  const openings = new Set<string>()
  /** Squares where a corridor runs into a round room. */
  const mouths = new Set<number>()
  const doors: { from: Cell; to: Cell }[] = []
  const ways: Cell[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]

  /** The cheapest route: few turns, along existing corridors, not scraping past rooms. */
  const dig = (a: number, b: number) => {
    const [sx, sy] = middle(rooms[a])
    const [ex, ey] = middle(rooms[b])
    const cost = new Float64Array(columns * rows * 4).fill(Infinity)
    const from = new Int32Array(columns * rows * 4).fill(-1)
    const open: number[] = []
    for (let d = 0; d < 4; d++) {
      cost[(sy * columns + sx) * 4 + d] = 0
      open.push((sy * columns + sx) * 4 + d)
    }
    let end = -1
    while (open.length > 0) {
      let best = 0
      for (let i = 1; i < open.length; i++) if (cost[open[i]] < cost[open[best]]) best = i
      const [state] = open.splice(best, 1)
      const cell = state >> 2
      const [x, y] = [cell % columns, Math.floor(cell / columns)]
      if (x === ex && y === ey) {
        end = state
        break
      }
      ways.forEach(([dx, dy], d) => {
        const [nx, ny] = [x + dx, y + dy]
        if (nx < 1 || ny < 1 || nx >= columns - 1 || ny >= rows - 1) return
        const next = ny * columns + nx
        const kind = map[next]
        const isWall = kind !== map[cell] && !openings.has(edge([x, y], [nx, ny])) && (kind >= 0 || map[cell] >= 0)
        const price =
          (kind === -2 ? 0.4 : kind === a || kind === b ? 1 : kind >= 0 ? 6 : 1.5) +
          (near[next] && kind === -1 ? 2.5 : 0) +
          (isWall ? 3 : 0) +
          (d === (state & 3) ? 0 : 1.2)
        const total = cost[state] + price
        const to = next * 4 + d
        if (total >= cost[to] - 1e-9) return
        if (cost[to] === Infinity) open.push(to)
        cost[to] = total
        from[to] = state
      })
    }
    const route: number[] = []
    for (let state = end; state >= 0; state = from[state]) route.unshift(state >> 2)
    for (let i = 1; i < route.length; i++) {
      const [p, q] = [route[i - 1], route[i]].map((cell): Cell => [cell % columns, Math.floor(cell / columns)])
      const [kp, kq] = [map[route[i - 1]], map[route[i]]]
      if (kq === -1) map[route[i]] = -2
      if (kp === kq || (kp < 0 && kq < 0)) continue
      const key = edge(p, q)
      if (!openings.has(key) && !rooms[Math.max(kp, kq)].isRound) doors.push({ from: p, to: q })
      openings.add(key)
      for (const cell of [route[i - 1], route[i]]) if (map[cell] >= 0 && rooms[map[cell]].isRound) mouths.add(cell)
    }
  }
  // Every room can be reached, by the shortest set of corridors, plus a few extra for loops.
  const reached = new Set([0])
  const distance = (a: number, b: number) => {
    const [[ax, ay], [bx, by]] = [middle(rooms[a]), middle(rooms[b])]
    return Math.abs(ax - bx) + Math.abs(ay - by)
  }
  while (reached.size < rooms.length) {
    let best: [number, number] = [0, 0]
    let shortest = Infinity
    for (const a of reached) {
      for (let b = 0; b < rooms.length; b++) {
        if (reached.has(b) || distance(a, b) >= shortest) continue
        shortest = distance(a, b)
        best = [a, b]
      }
    }
    dig(...best)
    reached.add(best[1])
  }
  for (let i = 0; i < rooms.length / 4; i++) {
    const a = whole(0, rooms.length - 1)
    const others = rooms.map((_, b) => b).filter((b) => b !== a).sort((b, c) => distance(a, b) - distance(a, c))
    if (others.length > 1) dig(a, others[1])
  }

  const rounds = rooms.filter((r) => r.isRound).map((r) => ({ ...at(r.x + r.w / 2, r.y + r.h / 2), r: (r.w / 2) * size }))
  const inRound = (p: Point, grow = 0) => rounds.some((c) => Math.hypot(p.x - c.x, p.y - c.y) < c.r + grow)
  const kindAt = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= columns || y >= rows) return -1
    const kind = map[y * columns + x]
    // A round room is only its circle, plus the squares where corridors enter.
    if (kind >= 0 && rooms[kind].isRound) return mouths.has(y * columns + x) ? -2 : -1
    return kind
  }
  const isFloor = (p: Point) => kindAt(Math.floor((p.x - left) / size), Math.floor((p.y - top) / size)) !== -1 || inRound(p)

  // Walls, joined into long lines.
  const wall = (a: Cell, b: Cell) => {
    const [ka, kb] = [kindAt(...a), kindAt(...b)]
    return ka !== kb && !(openings.has(edge(a, b)) && ka !== -1 && kb !== -1)
  }
  const walls: Point[][] = []
  for (let y = 0; y <= rows; y++) {
    let start = -1
    for (let x = 0; x <= columns; x++) {
      const isWall = x < columns && wall([x, y - 1], [x, y])
      if (isWall && start < 0) start = x
      if (!isWall && start >= 0) {
        walls.push([at(start, y), at(x, y)])
        start = -1
      }
    }
  }
  for (let x = 0; x <= columns; x++) {
    let start = -1
    for (let y = 0; y <= rows; y++) {
      const isWall = y < rows && wall([x - 1, y], [x, y])
      if (isWall && start < 0) start = y
      if (!isWall && start >= 0) {
        walls.push([at(x, start), at(x, y)])
        start = -1
      }
    }
  }
  // Twice, a little apart, so walls stand out from everything else.
  for (const line of walls) {
    const isFlat = line[0].y === line[1].y
    for (const off of [0, 0.25]) {
      const moved = line.map((p) => (isFlat ? { x: p.x, y: p.y + off } : { x: p.x + off, y: p.y }))
      paths.push(...where(moved, 0.2, (p) => !inRound(p, 0.1)))
    }
  }
  for (const c of rounds) {
    for (const off of [0, 0.25]) {
      paths.push(
        ...where(circle(c.x, c.y, c.r + off, 72), 0.3, (p) => {
          const [x, y] = [Math.floor((p.x - left) / size), Math.floor((p.y - top) / size)]
          return kindAt(x, y) === -1
        }),
      )
    }
  }

  // Rock: patches of a few short lines, each patch turned its own way.
  if (v.rock > 0) {
    const reach = v.rock * size
    const patch = 2.9
    const spots: Point[] = []
    const grid = new Map<number, Point[]>()
    const square = (p: Point) => Math.floor(p.y / patch) * 1000 + Math.floor(p.x / patch)
    const around = (p: Point, n: number) => {
      const found: Point[] = []
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) found.push(...(grid.get(square(p) + j * 1000 + i) ?? []))
      return found
    }
    const isNearFloor = (p: Point, far: number) => {
      for (let a = 0; a < 16; a++) {
        for (const r of [0.33, 0.66, 1]) {
          if (isFloor({ x: p.x + Math.cos((a * Math.PI) / 8) * far * r, y: p.y + Math.sin((a * Math.PI) / 8) * far * r })) return true
        }
      }
      return false
    }
    for (let i = 0; i < ((width * height) / patch ** 2) * 25; i++) {
      const p = { x: random() * width, y: top + random() * (height - top) }
      if (around(p, 1).some((q) => Math.hypot(p.x - q.x, p.y - q.y) < patch * 0.8)) continue
      spots.push(p)
      const key = square(p)
      const list = grid.get(key)
      if (list) list.push(p)
      else grid.set(key, [p])
    }
    for (const p of spots) {
      const angle = random() * Math.PI
      const lines = 4
      if (!isFloor(p) && !isNearFloor(p, reach * (0.8 + random() * 0.4))) continue
      const others = around(p, 2).filter((q) => q !== p)
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
      const isMine = (q: Point) => {
        const mine = Math.hypot(q.x - p.x, q.y - p.y) + 0.12
        return !isFloor(q) && !others.some((o) => Math.hypot(q.x - o.x, q.y - o.y) < mine)
      }
      for (let i = 0; i < lines; i++) {
        const away = (i - (lines - 1) / 2) * 0.72
        const ends = [-1, 1].map((k) => ({
          x: p.x - sin * away + cos * patch * 1.1 * k,
          y: p.y + cos * away + sin * patch * 1.1 * k,
        }))
        for (const part of where(ends, 0.12, isMine)) {
          const [a, b] = [part[0], part[part.length - 1]]
          if (Math.hypot(b.x - a.x, b.y - a.y) > 0.5) paths.push(part)
        }
      }
    }
  }

  const box = (x: number, y: number, w: number, h: number) => [at(x, y), at(x + w, y), at(x + w, y + h), at(x, y + h), at(x, y)]
  for (const { from, to } of doors) {
    const [x, y] = [Math.max(from[0], to[0]), Math.max(from[1], to[1])]
    const isFlat = from[0] === to[0]
    const kind = random()
    if (kind < 0.62) paths.push(isFlat ? box(x + 0.18, y - 0.14, 0.64, 0.28) : box(x - 0.14, y + 0.18, 0.28, 0.64))
    if (kind < 0.62) {
      paths.push(isFlat ? [at(x, y), at(x + 0.18, y)] : [at(x, y), at(x, y + 0.18)])
      paths.push(isFlat ? [at(x + 0.82, y), at(x + 1, y)] : [at(x, y + 0.82), at(x, y + 1)])
    }
    if (kind > 0.88) {
      // Secret: looks like wall, marked with an S.
      paths.push(isFlat ? [at(x, y), at(x + 1, y)] : [at(x, y), at(x, y + 1)])
      const spot = isFlat ? at(x + 0.5, y + 0.8) : at(x + 0.5, y + 0.72)
      paths.push(...lettering('S', { ...spot, size: size * 0.5, align: 'middle' }))
    }
  }

  // What's in the rooms. Taken squares keep the grid dots and the number away.
  const taken = new Set<string>()
  const take = (x: number, y: number, w: number, h: number) => {
    for (let j = Math.floor(y); j < y + h; j++) for (let i = Math.floor(x); i < x + w; i++) taken.add(`${i},${j}`)
  }
  rooms.forEach((room, index) => {
    const { x, y, w, h, isRound } = room
    for (const { from, to } of doors) {
      for (const cell of [from, to]) taken.add(cell.join())
    }
    const [cx, cy] = [x + w / 2, y + h / 2]
    const kind = random()
    if (isRound) {
      const c = at(cx, cy)
      if (kind < 0.5) {
        // A pool, with ripples.
        for (const r of [0.55, 0.5, 0.36, 0.2]) paths.push(circle(c.x, c.y, (w / 2) * size * r))
        take(x + 1, y + 1, w - 2, h - 2)
      } else {
        // A star cut into the floor.
        const r = (w / 2) * size * 0.62
        paths.push(circle(c.x, c.y, r), circle(c.x, c.y, r + 0.5))
        paths.push(Array.from({ length: 6 }, (_, i) => ({ x: c.x + Math.sin(i * 0.8 * Math.PI) * r, y: c.y - Math.cos(i * 0.8 * Math.PI) * r })))
        take(x + 1, y + 1, w - 2, h - 2)
      }
    } else if (w >= 5 && h >= 5 && kind < 0.55) {
      for (let i = 1; i < w - 1; i += Math.max(2, w - 3)) {
        for (let j = 1; j < h - 1; j += 2) {
          const c = at(x + i + 0.5, y + j + 0.5)
          for (const r of [0.3, 0.2, 0.1]) paths.push(circle(c.x, c.y, r * size, 20))
          take(x + i, y + j, 1, 1)
        }
      }
    } else if (kind < 0.3 && w >= 4) {
      // Coffins in a row.
      for (let i = 0; i < w; i += 2) {
        if (taken.has(`${x + i},${y}`)) continue
        paths.push(box(x + i + 0.22, y + 0.2, 0.56, 1.2), box(x + i + 0.34, y + 0.32, 0.32, 0.96))
        take(x + i, y, 1, 2)
      }
    } else if (kind < 0.55) {
      // Stairs down, narrowing as they go.
      for (let i = 0; i <= 8; i++) {
        const [far, half] = [i * 0.23, 0.46 - i * 0.045]
        paths.push([at(x + 0.05 + far, y + 0.5 - half), at(x + 0.05 + far, y + 0.5 + half)])
      }
      take(x, y, 2, 1)
    } else if (kind < 0.75) {
      // Rubble in a corner.
      const stones: (Point & { s: number })[] = []
      for (let i = 0; i < 30; i++) {
        const [r, a, s] = [random() ** 0.7 * 1.7, random() * 1.57, 0.06 + random() * 0.13]
        const c = at(x + w - 0.2 - Math.cos(a) * r, y + h - 0.2 - Math.sin(a) * r)
        if (stones.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < (o.s + s) * size * 1.1)) continue
        stones.push({ ...c, s })
        const turn = random() * 6
        paths.push(Array.from({ length: 6 }, (_, k) => ({ x: c.x + Math.cos(turn + k * 1.2566) * s * size, y: c.y + Math.sin(turn + k * 1.2566) * s * size })))
      }
      take(x + w - 2, y + h - 2, 2, 2)
    } else {
      // A chest.
      paths.push(box(x + w - 0.95, y + 0.2, 0.75, 0.5), [at(x + w - 0.95, y + 0.4), at(x + w - 0.2, y + 0.4)], box(x + w - 0.64, y + 0.34, 0.13, 0.14))
      take(x + w - 1, y, 1, 1)
    }
    if (v.numbers) {
      const spots: Cell[] = []
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!taken.has(`${x + i},${y + j}`) && inside(room, i, j)) spots.push([x + i, y + j])
      spots.sort((a, b) => Math.hypot(a[0] + 0.5 - cx, a[1] + 0.5 - cy) - Math.hypot(b[0] + 0.5 - cx, b[1] + 0.5 - cy))
      if (isRound) {
        const letter = Math.min(3, size * 0.55)
        const c = at(cx, cy + (w / 2) * 0.82)
        paths.push(...lettering(String(index + 1), { x: c.x, y: c.y + letter / 2, size: letter, align: 'middle' }))
      } else if (spots[0]) {
        const spot = at(spots[0][0] + 0.5, spots[0][1] + 0.5)
        const letter = Math.min(3.4, size * 0.62)
        paths.push(...lettering(String(index + 1), { x: spot.x, y: spot.y + letter / 2, size: letter, align: 'middle' }))
        for (const i of [0, 1]) for (const j of [0, 1]) taken.add(`dot${spots[0][0] + i},${spots[0][1] + j}`)
      }
    }
  })
  function inside(room: Room, i: number, j: number) {
    return !room.isRound || Math.hypot(i + 0.5 - room.w / 2, j + 0.5 - room.h / 2) < room.w / 2 - 0.8
  }

  // Small crosses where the squares of the floor meet, for counting steps.
  if (v.grid) {
    for (let y = 1; y < rows; y++) {
      for (let x = 1; x < columns; x++) {
        const p = at(x, y)
        const isOpen = [[-1, -1], [0, -1], [-1, 0], [0, 0]].every(([i, j]) => {
          const isTaken = taken.has(`${x + i},${y + j}`)
          return !isTaken && isFloor({ x: p.x + (i + 0.5) * size, y: p.y + (j + 0.5) * size })
        })
        if (!isOpen || taken.has(`dot${x},${y}`)) continue
        const arm = 0.09 * size
        paths.push([{ x: p.x - arm, y: p.y }, { x: p.x + arm, y: p.y }], [{ x: p.x, y: p.y - arm }, { x: p.x, y: p.y + arm }])
      }
    }
  }
  if (texts.title) {
    const letter = titleRoom * 0.5
    paths.push(...lettering(texts.title, { x: width / 2, y: letter, size: letter, align: 'middle', maxWidth: width * 0.75, font: 'script' }))
    const note = lettering(texts.note, { x: width / 2, y: letter + titleRoom * 0.32, size: titleRoom * 0.15, align: 'middle', maxWidth: width, spacing: 0.15 })
    paths.push(...note)
  }
  return clipToPage(paths, width, height)
}
