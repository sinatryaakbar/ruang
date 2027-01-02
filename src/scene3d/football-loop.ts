// Original, silent pixel-art football loop drawn locally on a small canvas: no streams, audio,
// images or network requests. Kept apart from the TV component so tick logic can be unit-tested.
export const FOOTBALL_FRAME_MS = 100
export const FOOTBALL_WIDTH = 96
export const FOOTBALL_HEIGHT = 60
const PLAYERS_PER_TEAM = 5
const SIM_LEFT = -8
const SIM_SPAN = 112
const TEAM_SHIRTS = ['#e63946', '#3a86ff'] as const
const TEAM_SHORTS = ['#7a1f28', '#1d3f7a'] as const
const TEAM_LEGS = ['#e63946', '#3a86ff'] as const

export interface FootballPlayerFrame {
  x: number
  y: number
  team: 0 | 1
  leg: 0 | 1
}
export interface FootballFrameState {
  tick: number
  /** Horizontal pan of the pitch markings, in pixels. */
  fieldX: number
  ball: { x: number; y: number }
  players: FootballPlayerFrame[]
  score: [number, number]
}

/** Deterministic match pose for a frame tick (10 fps): both teams run, the ball moves and the
 * camera pans the field with it. */
export function footballFrame(tick: number): FootballFrameState {
  const t = tick * FOOTBALL_FRAME_MS / 1000
  const ball = {
    x: 48 + Math.sin(t * 1.25) * 27 + Math.sin(t * 2.8) * 3,
    y: 30 + Math.cos(t * 0.95) * 13 + Math.sin(t * 2.2) * 2,
  }
  const fieldX = Math.sin(t * 0.8) * 7 + (ball.x - 48) * 0.18
  const players = Array.from({ length: PLAYERS_PER_TEAM * 2 }, (_, index): FootballPlayerFrame => {
    const team: 0 | 1 = index < PLAYERS_PER_TEAM ? 0 : 1
    const lane = index % PLAYERS_PER_TEAM
    const direction = team === 0 ? 1 : -1
    const speed = team === 0 ? 11 : 10
    const raw = 6 + lane * 18 + (team === 0 ? 0 : 7) + direction * speed * t + Math.sin(t * 1.7 + index) * 3
    const x = SIM_LEFT + (((raw - SIM_LEFT) % SIM_SPAN) + SIM_SPAN) % SIM_SPAN
    const y = 11 + lane * 8 + (team === 0 ? -2 : 2) + Math.sin(t * 2.1 + index * 0.7) * 2.2
    const leg = ((Math.floor(t * 8) + index) % 2) as 0 | 1
    return { x, y, team, leg }
  })
  return { tick, fieldX, ball, players, score: [2, 1] }
}

/** Paints one crisp pixel-art frame onto the small canvas. */
export function drawFootballFrame(ctx: CanvasRenderingContext2D, state: FootballFrameState) {
  const W = FOOTBALL_WIDTH
  const H = FOOTBALL_HEIGHT
  ctx.imageSmoothingEnabled = false
  // Dark surround and benches behind the touchline.
  ctx.fillStyle = '#12241c'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#263c46'
  ctx.fillRect(0, 0, W, 4)
  ctx.fillRect(0, 52, W, 8)
  const offset = Math.round(state.fieldX)
  // Mown stripes scroll with the camera.
  for (let stripe = -2; stripe < 16; stripe += 1) {
    ctx.fillStyle = stripe % 2 === 0 ? '#2f8f3e' : '#2a8236'
    ctx.fillRect(stripe * 8 - offset, 4, 8, 48)
  }
  // Pitch markings, nudged by the same pan.
  ctx.fillStyle = '#e8f1dc'
  ctx.fillRect(2, 4, W - 4, 1)
  ctx.fillRect(2, 51, W - 4, 1)
  const mid = 48 + Math.round(-offset * 0.5)
  ctx.fillRect(mid, 5, 1, 46)
  const cy = 28
  for (let step = 0; step < 16; step += 1) {
    const angle = (step / 16) * Math.PI * 2
    ctx.fillRect(Math.round(mid + Math.cos(angle) * 8), Math.round(cy + Math.sin(angle) * 8), 1, 1)
  }
  ctx.fillRect(3, 20, 8, 1); ctx.fillRect(3, 36, 8, 1); ctx.fillRect(10, 20, 1, 17)
  ctx.fillRect(W - 11, 20, 8, 1); ctx.fillRect(W - 11, 36, 8, 1); ctx.fillRect(W - 11, 20, 1, 17)
  // Small white goals on both ends.
  ctx.fillStyle = '#f4f1ea'
  ctx.fillRect(0, 23, 3, 1); ctx.fillRect(0, 34, 3, 1); ctx.fillRect(2, 23, 1, 12)
  ctx.fillRect(W - 3, 23, 3, 1); ctx.fillRect(W - 3, 34, 3, 1); ctx.fillRect(W - 3, 23, 1, 12)

  // Players: five reds running right, five blues running left, with alternating pixel legs.
  for (const [index, player] of state.players.entries()) {
    const px = Math.floor(player.x)
    const py = Math.floor(player.y)
    ctx.fillStyle = 'rgba(10,20,12,0.35)'
    ctx.fillRect(px - 3, py + 5, 7, 2)
    // Legs swing: one pixel forward, one back, swapping each run frame.
    ctx.fillStyle = TEAM_LEGS[player.team]
    if (player.leg === 0) {
      ctx.fillRect(px - 2, py + 3, 2, 4)
      ctx.fillRect(px + 1, py + 3, 2, 3)
    } else {
      ctx.fillRect(px - 2, py + 3, 2, 3)
      ctx.fillRect(px + 1, py + 3, 2, 4)
    }
    ctx.fillStyle = TEAM_SHORTS[player.team]
    ctx.fillRect(px - 3, py + 1, 7, 3)
    ctx.fillStyle = TEAM_SHIRTS[player.team]
    ctx.fillRect(px - 3, py - 3, 7, 4)
    ctx.fillStyle = '#f1c27d'
    ctx.fillRect(px - 2, py - 6, 4, 3)
    ctx.fillStyle = index % 2 === 0 ? '#2a1d16' : '#402a1a'
    ctx.fillRect(px - 2, py - 7, 4, 2)
  }

  // Ball with a pixel shadow and a two-tone checker.
  const bx = Math.floor(state.ball.x)
  const by = Math.floor(state.ball.y)
  ctx.fillStyle = 'rgba(10,20,12,0.4)'
  ctx.fillRect(bx, by + 4, 4, 1)
  ctx.fillStyle = '#f7f4e8'
  ctx.fillRect(bx, by, 4, 4)
  ctx.fillStyle = '#1d1d1d'
  ctx.fillRect(bx + 1, by, 2, 1)
  ctx.fillRect(bx, by + 2, 1, 1)
  ctx.fillRect(bx + 2, by + 3, 2, 1)

  // Tiny scoreboard: coloured score pips on a dark strip.
  ctx.fillStyle = '#0d1512'
  ctx.fillRect(34, 0, 28, 7)
  ctx.fillStyle = TEAM_SHIRTS[0]
  ctx.fillRect(36, 2, 4, 3)
  ctx.fillStyle = '#f4f1ea'
  for (let pip = 0; pip < state.score[0]; pip += 1) ctx.fillRect(42 + pip * 3, 2, 2, 3)
  ctx.fillRect(53, 3, 5, 1)
  ctx.fillStyle = TEAM_SHIRTS[1]
  ctx.fillRect(59, 2, 4, 3)
  for (let pip = 0; pip < state.score[1]; pip += 1) ctx.fillRect(48 + pip * 3, 2, 2, 3)
}
