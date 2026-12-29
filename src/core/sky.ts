/** Positions in the sky, good to a fraction of a degree: plenty for a drawing. */

const DEGREE = Math.PI / 180
const turn = (degrees: number) => ((degrees % 360) + 360) % 360

/** Days since noon on 1 January 2000. */
export const daysSince2000 = (time: Date) => time.getTime() / 86_400_000 - 10957.5

export type SkyPoint = { ra: number; dec: number }

/** From the ecliptic, the plane the planets move in, to the grid the stars are listed in. */
export function fromEcliptic(longitude: number, latitude: number): SkyPoint {
  const [l, b, tilt] = [longitude * DEGREE, latitude * DEGREE, 23.4393 * DEGREE]
  return {
    ra: turn(Math.atan2(Math.sin(l) * Math.cos(tilt) - Math.tan(b) * Math.sin(tilt), Math.cos(l)) / DEGREE),
    dec: Math.asin(Math.sin(b) * Math.cos(tilt) + Math.cos(b) * Math.sin(tilt) * Math.sin(l)) / DEGREE,
  }
}

/** Height above the horizon and direction (0 north, 90 east), in degrees. */
export function overPlace({ ra, dec }: SkyPoint, time: Date, latitude: number, longitude: number) {
  const hour = (turn(280.46062 + 360.98564737 * daysSince2000(time) + longitude) - ra) * DEGREE
  const [d, f] = [dec * DEGREE, latitude * DEGREE]
  return {
    height: Math.asin(Math.sin(d) * Math.sin(f) + Math.cos(d) * Math.cos(f) * Math.cos(hour)) / DEGREE,
    direction: turn(Math.atan2(-Math.sin(hour), Math.tan(d) * Math.cos(f) - Math.sin(f) * Math.cos(hour)) / DEGREE),
  }
}

/** Size, roundness, tilt, mean longitude, perihelion and node of each orbit, then their change per century (JPL). */
const ORBITS: Record<string, number[]> = {
  Mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 149472.67411175, 0.16047689, -0.12534081],
  Venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 58517.81538729, 0.00268329, -0.27769418],
  Earth: [1.00000261, 0.01671123, 0, 100.46457166, 102.93768193, 0, 35999.37244981, 0.32327364, 0],
  Mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 19140.30268499, 0.44441088, -0.29257343],
  Jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, 3034.74612775, 0.21252668, 0.20469106],
  Saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, 1222.49362201, -0.41897216, -0.28867794],
  Uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503, 428.48202785, 0.40805281, 0.04240589],
  Neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 218.45945325, -0.32241464, -0.00508664],
}
export const PLANETS = Object.keys(ORBITS)

/** Where a planet is around the Sun, in units of the Earth's distance. */
export function aroundSun(planet: string, time: Date): [number, number, number] {
  const [a, e, tilt, l0, p0, n0, dl, dp, dn] = ORBITS[planet]
  const t = daysSince2000(time) / 36525
  const [perihelion, node] = [p0 + dp * t, n0 + dn * t]
  const mean = turn(l0 + dl * t - perihelion) * DEGREE
  let eccentric = mean
  for (let i = 0; i < 8; i++) eccentric -= (eccentric - e * Math.sin(eccentric) - mean) / (1 - e * Math.cos(eccentric))
  const [x, y] = [a * (Math.cos(eccentric) - e), a * Math.sqrt(1 - e * e) * Math.sin(eccentric)]
  const [w, n, i] = [(perihelion - node) * DEGREE, node * DEGREE, tilt * DEGREE]
  const [u, v] = [x * Math.cos(w) - y * Math.sin(w), x * Math.sin(w) + y * Math.cos(w)]
  return [
    u * Math.cos(n) - v * Math.sin(n) * Math.cos(i),
    u * Math.sin(n) + v * Math.cos(n) * Math.cos(i),
    v * Math.sin(i),
  ]
}

export function planetFromEarth(planet: string, time: Date): SkyPoint {
  const [p, earth] = [aroundSun(planet, time), aroundSun('Earth', time)]
  const [x, y, z] = [p[0] - earth[0], p[1] - earth[1], p[2] - earth[2]]
  return fromEcliptic(Math.atan2(y, x) / DEGREE, Math.atan2(z, Math.hypot(x, y)) / DEGREE)
}

/** The Moon's place, and its phase: 0 new, 0.25 first quarter, 0.5 full. */
export function moon(time: Date): SkyPoint & { phase: number } {
  const d = daysSince2000(time)
  const sin = (degrees: number) => Math.sin(degrees * DEGREE)
  const [l, m, f] = [218.316 + 13.176396 * d, 134.963 + 13.064993 * d, 93.272 + 13.22935 * d]
  const [sunMean, elongation] = [357.529 + 0.98560028 * d, 297.85 + 12.190749 * d]
  const longitude =
    l + 6.289 * sin(m) + 1.274 * sin(2 * elongation - m) + 0.658 * sin(2 * elongation) + 0.214 * sin(2 * m) -
    0.186 * sin(sunMean) - 0.114 * sin(2 * f)
  const latitude = 5.128 * sin(f) + 0.281 * sin(m + f) + 0.278 * sin(m - f) + 0.173 * sin(2 * elongation - f)
  const sun = 280.459 + 0.98564736 * d + 1.915 * sin(sunMean) + 0.02 * sin(2 * sunMean)
  return { ...fromEcliptic(longitude, latitude), phase: turn(longitude - sun) / 360 }
}
