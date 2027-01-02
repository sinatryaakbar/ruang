import { describe, expect, it } from 'vitest'
import { FOOTBALL_FRAME_MS, footballFrame } from './football-loop.ts'

describe('original pixel football loop', () => {
  it('runs at a small throttled rate and animates two coloured teams, the ball and the field', () => {
    expect(FOOTBALL_FRAME_MS).toBeGreaterThanOrEqual(83)
    expect(FOOTBALL_FRAME_MS).toBeLessThanOrEqual(125)
    const first = footballFrame(0)
    const later = footballFrame(4)
    expect(first.players).toHaveLength(10)
    expect(first.players.filter((player) => player.team === 0)).toHaveLength(5)
    expect(first.players.filter((player) => player.team === 1)).toHaveLength(5)
    expect(new Set(first.players.map((player) => player.team)).size).toBe(2)
    expect(first.ball.x !== later.ball.x || first.ball.y !== later.ball.y).toBe(true)
    expect(later.fieldX).not.toBe(first.fieldX)
    expect(later.players.some((player, index) => player.x !== first.players[index].x || player.y !== first.players[index].y)).toBe(true)
    expect(later.players.some((player, index) => player.leg !== first.players[index].leg)).toBe(true)
    // Deterministic: the same tick always paints the same frame.
    expect(footballFrame(4)).toEqual(later)
    // All motion stays inside the pixel pitch.
    for (const tick of [0, 1, 7, 40]) {
      const frame = footballFrame(tick)
      expect(frame.ball.x).toBeGreaterThanOrEqual(0)
      expect(frame.ball.x).toBeLessThanOrEqual(96)
      expect(frame.ball.y).toBeGreaterThanOrEqual(0)
      expect(frame.ball.y).toBeLessThanOrEqual(60)
      for (const player of frame.players) {
        expect(player.x).toBeGreaterThanOrEqual(-8)
        expect(player.x).toBeLessThanOrEqual(104)
        expect(player.y).toBeGreaterThanOrEqual(6)
        expect(player.y).toBeLessThanOrEqual(54)
        expect([0, 1]).toContain(player.leg)
      }
    }
  })
})
