/** The game's own data format, reduced to what structure files use. */
export type Nbt = number | bigint | string | Nbt[] | { [key: string]: Nbt }

export function parseNbt(buffer: ArrayBuffer): { [key: string]: Nbt } {
  const view = new DataView(buffer)
  const text = new TextDecoder()
  let at = 0
  const int = () => {
    at += 4
    return view.getInt32(at - 4)
  }
  const string = () => {
    const length = view.getUint16(at)
    at += 2 + length
    return text.decode(new Uint8Array(buffer, at - length, length))
  }
  const list = (read: () => Nbt) => Array.from({ length: int() }, read)
  const long = () => {
    at += 8
    return view.getBigInt64(at - 8)
  }
  const value = (type: number): Nbt => {
    switch (type) {
      case 1:
        return view.getInt8(at++)
      case 2:
        at += 2
        return view.getInt16(at - 2)
      case 3:
        return int()
      case 4:
        return long()
      case 5:
        at += 4
        return view.getFloat32(at - 4)
      case 6:
        at += 8
        return view.getFloat64(at - 8)
      case 7:
        return list(() => value(1))
      case 8:
        return string()
      case 9: {
        const inner = view.getUint8(at++)
        return list(() => value(inner))
      }
      case 10: {
        const object: { [key: string]: Nbt } = {}
        for (let inner = view.getUint8(at++); inner !== 0; inner = view.getUint8(at++)) {
          const key = string()
          object[key] = value(inner)
        }
        return object
      }
      case 11:
        return list(int)
      case 12:
        return list(long)
      default:
        throw new Error(`Unknown data type ${type}`)
    }
  }
  const type = view.getUint8(at++)
  string()
  return value(type) as { [key: string]: Nbt }
}
