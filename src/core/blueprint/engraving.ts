import { flowLines } from '../flow-lines'
import { lettering } from '../lettering'
import { clipToPage, createRandom } from '../pattern-tools'
import type { Point } from '../scene-model'
import { boundsOf, cross, dot, type Mesh, turnMesh, type Vec } from './mesh'
import type { BlueprintSettings } from './settings'
import { Lines } from './sheet'
import { type Direction, drawView } from './view'

const DEGREE = Math.PI / 180
const unit = (v: Vec): Vec => {
  const length = Math.hypot(...v) || 1
  return [v[0] / length, v[1] / length, v[2] / length]
}

/** Looking at the shape from around and above it. */
export function lookFrom(around: number, above: number): Direction {
  const [a, b] = [around * DEGREE, above * DEGREE]
  const toward: Vec = [Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b)]
  const right: Vec = [Math.cos(a), Math.sin(a), 0]
  return { right, up: cross(toward, right), toward }
}

/** Normals at each corner of each triangle, smoothed over curves but not over sharp edges. */
function cornerNormals({ points, faces }: Mesh, sharp: number): Float32Array {
  const count = faces.length / 3
  const flat = new Float32Array(faces.length)
  const first = new Int32Array(points.length).fill(-1)
  const next = new Int32Array(faces.length)
  for (let f = 0; f < count; f++) {
    const [a, b, c] = [points[faces[f * 3]], points[faces[f * 3 + 1]], points[faces[f * 3 + 2]]]
    // Not made equal in length, so big triangles count for more.
    const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])
    flat.set(n, f * 3)
    for (let k = 0; k < 3; k++) {
      const corner = f * 3 + k
      next[corner] = first[faces[corner]]
      first[faces[corner]] = corner
    }
  }
  const limit = Math.cos(sharp * DEGREE)
  const normals = new Float32Array(faces.length * 3)
  for (let corner = 0; corner < faces.length; corner++) {
    const f = Math.floor(corner / 3) * 3
    const [x, y, z] = [flat[f], flat[f + 1], flat[f + 2]]
    const length = Math.hypot(x, y, z) || 1e-12
    let [sx, sy, sz] = [0, 0, 0]
    for (let other = first[faces[corner]]; other >= 0; other = next[other]) {
      const g = Math.floor(other / 3) * 3
      const [u, v, w] = [flat[g], flat[g + 1], flat[g + 2]]
      if (x * u + y * v + z * w < limit * length * Math.hypot(u, v, w)) continue
      sx += u
      sy += v
      sz += w
    }
    normals.set(unit([sx, sy, sz]), corner * 3)
  }
  return normals
}

type Picture = { columns: number; rows: number; depth: Float32Array; normals: Float32Array | null }

/** What's nearest to the viewer in each square of a fine grid. */
function rasterize(
  { points, faces }: Mesh,
  { right, up, toward }: Direction,
  place: (x: number, y: number) => [number, number],
  columns: number,
  rows: number,
  corners: Float32Array | null,
): Picture {
  const depth = new Float32Array(columns * rows).fill(-Infinity)
  const normals = corners && new Float32Array(columns * rows * 3)
  const flat = points.map((p) => [...place(dot(p, right), dot(p, up)), dot(p, toward)])
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = [flat[faces[i]], flat[faces[i + 1]], flat[faces[i + 2]]]
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (Math.abs(area) < 1e-9) continue
    const [x0, x1] = [Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))), Math.min(columns - 1, Math.floor(Math.max(a[0], b[0], c[0])))]
    const [y0, y1] = [Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))), Math.min(rows - 1, Math.floor(Math.max(a[1], b[1], c[1])))]
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const v = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area
        const w = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area
        const u = 1 - v - w
        if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue
        const z = u * a[2] + v * b[2] + w * c[2]
        const at = y * columns + x
        if (z <= depth[at]) continue
        depth[at] = z
        if (!normals || !corners) continue
        for (let k = 0; k < 3; k++) normals[at * 3 + k] = u * corners[i * 3 + k] + v * corners[i * 3 + 3 + k] + w * corners[i * 3 + 6 + k]
      }
    }
  }
  return { columns, rows, depth, normals }
}

/** The part as an old engraving: lines that follow its form, closer together away from the light. */
export function drawEngraving(source: Mesh, settings: BlueprintSettings, width: number, height: number): Point[][] {
  const mesh = turnMesh(source, settings.turns, settings.tips)
  const view = lookFrom(settings.around, settings.above)
  const { right, up, toward } = view
  const title = settings.title.trim()
  const caption = title ? Math.min(height * 0.1, 14) : 0
  const { min, max } = boundsOf(mesh)
  const span = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2])

  const side = settings.light * DEGREE
  const raw = [0, 1, 2].map((k) => toward[k] * 0.6 + right[k] * Math.sin(side) * 0.75 + up[k] * 0.35 * Math.cos(side)) as Vec
  // Never from below the ground, and never so low that the shadow leaves the page.
  const light = unit([raw[0], raw[1], Math.max(0.6 * Math.hypot(raw[0], raw[1]), raw[2] + 0.35)])
  const ground = min[2]
  const hasShadow = settings.shadow && settings.above > 6

  let [left, top, low, far] = [Infinity, -Infinity, Infinity, -Infinity]
  const include = (p: Vec) => {
    const [x, y] = [dot(p, right), dot(p, up)]
    left = Math.min(left, x)
    far = Math.max(far, x)
    low = Math.min(low, y)
    top = Math.max(top, y)
  }
  for (const p of mesh.points) {
    include(p)
    const t = (p[2] - ground) / light[2]
    if (hasShadow) include([p[0] - light[0] * t, p[1] - light[1] * t, ground])
  }
  const scale = Math.min(width / (far - left), (height - caption) / (top - low))
  const [shiftX, shiftY] = [(width - (far - left) * scale) / 2, (height - caption - (top - low) * scale) / 2]
  const toPage = (x: number, y: number): Point => ({ x: shiftX + (x - left) * scale, y: shiftY + (top - y) * scale })

  // The picture the lines are read from, four dots to the millimetre.
  const fine = Math.min(4, 1100 / Math.max(width, height))
  const [columns, rows] = [Math.ceil(width * fine) + 1, Math.ceil(height * fine) + 1]
  const seen = rasterize(
    mesh,
    view,
    (x, y) => {
      const p = toPage(x, y)
      return [p.x * fine, p.y * fine]
    },
    columns,
    rows,
    cornerNormals(mesh, 16),
  )
  // The same shape seen from the light: whatever isn't nearest there is in shadow.
  const lit: Direction = (() => {
    const sideways = unit(cross([0, 0, 1], light))
    return { right: sideways, up: cross(light, sideways), toward: light }
  })()
  const detail = 1000 / span
  const middle = [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as Vec
  const [mx, my] = [dot(middle, lit.right), dot(middle, lit.up)]
  const onLight = (x: number, y: number): [number, number] => [(x - mx) * detail + 510, (y - my) * detail + 510]
  const fromLight = rasterize(mesh, lit, onLight, 1020, 1020, null)
  const isShaded = (p: Vec, room: number) => {
    const [x, y] = onLight(dot(p, lit.right), dot(p, lit.up)).map(Math.round)
    if (x < 0 || y < 0 || x >= 1020 || y >= 1020) return false
    return fromLight.depth[y * 1020 + x] > dot(p, light) + room
  }

  const dark = new Float32Array(columns * rows)
  const angles = new Float32Array(columns * rows)
  const isPart = new Uint8Array(columns * rows)
  // Lines run around the shape like the marks of a lathe, a little tilted so flat tops get lines too.
  const axis = unit([0.22, -0.3, 1])
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const at = y * columns + x
      const [sx, sy] = [left + (x / fine - shiftX) / scale, top - (y / fine - shiftY) / scale]
      const depth = seen.depth[at]
      const point = (t: number) => [0, 1, 2].map((k) => right[k] * sx + up[k] * sy + toward[k] * t) as Vec
      if (depth === -Infinity) {
        if (!hasShadow) continue
        const p = point((ground - right[2] * sx - up[2] * sy) / toward[2])
        if (isShaded(p, -span)) dark[at] = 0.62
        continue
      }
      isPart[at] = 1
      let n = unit([seen.normals![at * 3], seen.normals![at * 3 + 1], seen.normals![at * 3 + 2]])
      // Some files have triangles facing the wrong way.
      if (dot(n, toward) < 0) n = [-n[0], -n[1], -n[2]]
      const facing = dot(n, light)
      // A step off the surface, so it doesn't shade itself.
      const p = point(depth)
      const off = span * 0.006
      const inShade = facing > 0 && isShaded([p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off], span * 0.006)
      const bright = facing <= 0 ? 0.12 + 0.1 * (1 + facing) : inShade ? 0.24 : 0.22 + 0.82 * facing
      dark[at] = 1 - Math.min(1, bright)
      let along = cross(n, axis)
      if (Math.hypot(...along) < 0.05) along = cross(n, [1, 0, 0])
      angles[at] = Math.atan2(-dot(along, up), dot(along, right))
    }
  }
  const index = (p: Point) => {
    const [x, y] = [Math.round(p.x * fine), Math.round(p.y * fine)]
    return x < 0 || y < 0 || x >= columns || y >= rows ? -1 : y * columns + x
  }
  const random = createRandom(1)
  const spacing = settings.lineMm
  const white = 0.62 - settings.darkness * 0.55
  const toneAt = (p: Point) => {
    const at = index(p)
    return at < 0 || p.x > width || p.y > height ? 0 : Math.max(0, (dark[at] - white) / (0.88 - white))
  }
  const layer = (gapAt: (p: Point) => number, turn: number, tight: number) =>
    flowLines({
      width,
      height,
      spacing: tight,
      random,
      gapAt,
      angleAt: (p) => {
        const at = index(p)
        return at < 0 || !isPart[at] ? 0 : angles[at] + turn
      },
    })
  const paths = [
    ...layer((p) => {
      const tone = toneAt(p)
      return tone <= 0 ? 0 : spacing * (1 + 2.4 * (1 - Math.min(1, tone)) ** 1.3)
    }, 0, spacing),
    // A second set across the first in the darkest places.
    ...layer((p) => {
      const at = index(p)
      return toneAt(p) > 0.86 && isPart[at] ? spacing * 1.5 : 0
    }, 1.1, spacing * 1.5),
  ]

  const { visible } = drawView(mesh, view, { edgeAngle: Math.max(settings.edgeAngle, 20), showHidden: false })
  paths.push(...new Lines().add(visible.map(([a, b]) => [toPage(a.x, a.y), toPage(b.x, b.y)])))
  if (title) {
    paths.push(...lettering(title, { x: width / 2, y: height - caption * 0.3, size: caption * 0.42, align: 'middle', maxWidth: width * 0.9, spacing: 0.12 }))
  }
  return clipToPage(paths, width, height)
}
