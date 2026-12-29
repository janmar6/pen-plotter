import { type Mesh, meshFromTriangles, type ObjectStart } from './mesh'

export const MODEL_FILE_TYPES = '.stl,.3mf,.obj'

function readStl(data: ArrayBuffer): number[] | Float64Array {
  const view = new DataView(data)
  const count = data.byteLength >= 84 ? view.getUint32(80, true) : 0
  // Some binary files also start with "solid", so go by the size instead.
  if (count > 0 && data.byteLength >= 84 + count * 50) {
    const corners = new Float64Array(count * 9)
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 9; k++) corners[i * 9 + k] = view.getFloat32(84 + i * 50 + 12 + k * 4, true)
    }
    return corners
  }
  const text = new TextDecoder().decode(data)
  const corners: number[] = []
  for (const [, x, y, z] of text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) corners.push(+x, +y, +z)
  return corners.slice(0, corners.length - (corners.length % 9))
}

function readObj(data: ArrayBuffer): number[] {
  const points: number[][] = []
  const corners: number[] = []
  for (const line of new TextDecoder().decode(data).split('\n')) {
    const [type, ...rest] = line.trim().split(/\s+/)
    if (type === 'v') points.push(rest.slice(0, 3).map(Number))
    else if (type === 'f') {
      const ids = rest.map((part) => {
        const n = parseInt(part, 10)
        return n < 0 ? points.length + n : n - 1
      })
      for (let i = 2; i < ids.length; i++) {
        for (const id of [ids[0], ids[i - 1], ids[i]]) corners.push(...(points[id] ?? [NaN, NaN, NaN]))
      }
    }
  }
  return corners
}

/** The files in a zip archive whose names match. */
async function unzip(data: ArrayBuffer, wanted: RegExp): Promise<Map<string, string>> {
  const view = new DataView(data)
  let end = data.byteLength - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('This file is damaged.')
  const files = new Map<string, string>()
  let at = view.getUint32(end + 16, true)
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const method = view.getUint16(at + 10, true)
    const packed = view.getUint32(at + 20, true)
    const nameLength = view.getUint16(at + 28, true)
    const start = view.getUint32(at + 42, true)
    const name = new TextDecoder().decode(new Uint8Array(data, at + 46, nameLength))
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    if (!wanted.test(name)) continue
    const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
    const bytes = new Blob([new Uint8Array(data, from, packed)])
    const stream = method === 0 ? bytes.stream() : bytes.stream().pipeThrough(new DecompressionStream('deflate-raw'))
    files.set(`/${name.replace(/^\//, '')}`, await new Response(stream).text())
  }
  return files
}

const UNITS: Record<string, number> = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }
const attribute = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`).exec(tag)?.[1]

type Placement = number[]
const IN_PLACE: Placement = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
const placementOf = (tag: string) => attribute(tag, 'transform')?.trim().split(/\s+/).map(Number) ?? IN_PLACE

const turnsInsideOut = ([a, b, c, d, e, f, g, h, i]: Placement) =>
  a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g) < 0

const plainText = (xml: string) =>
  xml.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'").replaceAll('&amp;', '&')

async function read3mf(data: ArrayBuffer): Promise<{ corners: number[]; objects: ObjectStart[] }> {
  const files = await unzip(data, /\.model$/i)
  type Shape = { name: string; corners: number[]; pieces: { key: string; placement: Placement }[] }
  const shapes = new Map<string, Shape>()
  const placed: { key: string; placement: Placement }[] = []
  let unit = 1
  for (const [path, xml] of files) {
    const refer = (tag: string) => ({
      key: `${attribute(tag, '[\\w]+:path') ?? path}#${attribute(tag, 'objectid')}`,
      placement: placementOf(tag),
    })
    for (const [, head, body] of xml.matchAll(/<(?:\w+:)?object\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?object>/g)) {
      const points = [...body.matchAll(/<(?:\w+:)?vertex\b([^>]*)>/g)].map(([, tag]) =>
        ['x', 'y', 'z'].map((axis) => Number(attribute(tag, axis))),
      )
      const corners: number[] = []
      for (const [, tag] of body.matchAll(/<(?:\w+:)?triangle\b([^>]*)>/g)) {
        for (const corner of ['v1', 'v2', 'v3']) {
          for (const c of points[Number(attribute(tag, corner))] ?? [NaN]) corners.push(c)
        }
      }
      const pieces = [...body.matchAll(/<(?:\w+:)?component\b([^>]*)>/g)].map(([, tag]) => refer(tag))
      shapes.set(`${path}#${attribute(head, 'id')}`, { name: plainText(attribute(head, 'name') ?? ''), corners, pieces })
    }
    const items = [...xml.matchAll(/<(?:\w+:)?item\b([^>]*)>/g)]
    if (items.length > 0) {
      unit = UNITS[attribute(/<(?:\w+:)?model\b([^>]*)>/.exec(xml)?.[1] ?? '', 'unit') ?? 'millimeter'] ?? 1
      placed.push(...items.map(([, tag]) => refer(tag)))
    }
  }

  const out: number[] = []
  const objects: ObjectStart[] = []
  const place = (key: string, chain: Placement[], depth: number, group: string) => {
    const shape = shapes.get(key)
    if (!shape || depth > 8) return
    const name = shape.name || group
    if (shape.corners.length > 0) objects.push({ at: out.length, name })
    for (let i = 0; i < shape.corners.length; i += 3) {
      let [x, y, z] = [shape.corners[i], shape.corners[i + 1], shape.corners[i + 2]]
      for (const m of chain) {
        ;[x, y, z] = [0, 1, 2].map((c) => x * m[c] + y * m[c + 3] + z * m[c + 6] + m[c + 9])
      }
      out.push(x * unit, y * unit, z * unit)
    }
    const isMirrored = chain.filter((m) => turnsInsideOut(m)).length % 2 === 1
    if (isMirrored) {
      // Swap two corners of each triangle, so the outside stays outside.
      for (let i = out.length - shape.corners.length; i < out.length; i += 9) {
        for (let k = 0; k < 3; k++) [out[i + k], out[i + 3 + k]] = [out[i + 3 + k], out[i + k]]
      }
    }
    for (const piece of shape.pieces) place(piece.key, [piece.placement, ...chain], depth + 1, name)
  }
  for (const { key, placement } of placed) place(key, [placement], 0, '')
  return { corners: out, objects }
}

/** Reads a 3D model; sizes in the file are taken as millimetres unless it says otherwise. */
export async function readModel(name: string, data: ArrayBuffer): Promise<Mesh> {
  const type = name.split('.').pop()?.toLowerCase()
  switch (type) {
    case 'stl':
      return meshFromTriangles(readStl(data))
    case 'obj':
      return meshFromTriangles(readObj(data))
    case '3mf': {
      const { corners, objects } = await read3mf(data)
      return meshFromTriangles(corners, objects)
    }
    default:
      throw new Error('Only STL, 3MF and OBJ files work. In FreeCAD or Fusion, export the part as one of those.')
  }
}
