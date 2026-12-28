import { block, Model } from './model'

/**
 * The island every classic SkyBlock game starts on: an L of three cubes of 3 × 3 × 3 blocks,
 * with 26 grass blocks, 54 dirt and one bedrock, a tree on the corner of one end and a chest on the other.
 */
export function buildSkyblock(random: () => number): Model {
  const model = new Model()
  for (const [left, front] of [[3, 3], [3, 0], [0, 3]]) {
    for (let x = left; x < left + 3; x++) {
      for (let z = front; z < front + 3; z++) {
        for (let y = -2; y <= 0; y++) model.set(x, y, z, block(y === 0 ? 'grass_block' : 'dirt'))
      }
    }
  }
  model.set(4, -2, 4, block('bedrock'))

  // An oak, with the corners of its crown missing here and there.
  const [tx, tz] = [5, 0]
  model.set(tx, 0, tz, block('dirt'))
  const trunk = 6
  for (const [height, reach] of [[trunk - 2, 2], [trunk - 1, 2], [trunk, 1], [trunk + 1, 1]]) {
    for (let dx = -reach; dx <= reach; dx++) {
      for (let dz = -reach; dz <= reach; dz++) {
        const isCorner = Math.abs(dx) === reach && Math.abs(dz) === reach
        if (isCorner && (height > trunk || random() < 0.5)) continue
        model.set(tx + dx, height, tz + dz, block('oak_leaves'))
      }
    }
  }
  for (let y = 1; y <= trunk; y++) model.set(tx, y, tz, block('oak_log', { axis: 'y' }))
  model.set(0, 1, 4, block('chest', { facing: 'east' }))
  return model
}
