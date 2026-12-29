import { describe, expect, it } from 'vitest'
import { defaultPattern } from '../generative-patterns'
import { frameGeometry } from '../pattern-bicycle'

describe('bicycle geometry', () => {
  const v = defaultPattern('bicycle', 1).values
  const g = frameGeometry(v)

  it('puts both axles level, the chainstay and the fork at their lengths', () => {
    expect(g.front.y).toBeCloseTo(g.rear.y)
    expect(Math.hypot(g.rear.x, g.rear.y)).toBeCloseTo(v.chainstay)
    // The front axle is one fork offset away from the steering axis.
    const [dx, dy] = [g.front.x - g.top.x, g.front.y - g.top.y]
    expect(dx * -g.down.y + dy * g.down.x).toBeCloseTo(v.offset)
  })

  it('works out what a maker would list for a road bike', () => {
    expect(g.trail).toBeGreaterThan(54)
    expect(g.trail).toBeLessThan(60)
    expect(g.wheelbase).toBeGreaterThan(980)
    expect(g.wheelbase).toBeLessThan(1000)
    // A slacker head angle moves the wheel forward and adds trail.
    const slack = frameGeometry({ ...v, head: 68 })
    expect(slack.trail).toBeGreaterThan(g.trail + 20)
    expect(slack.wheelbase).toBeGreaterThan(g.wheelbase + 30)
  })
})
