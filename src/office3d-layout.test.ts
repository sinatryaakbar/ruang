import { describe, expect, it } from 'vitest'
import { AISLE_Z, assignChildDesks, BUILDING, DESKS, ENTRANCE_X, GAME_DOOR, GAME_LANE_Z, GAME_ROOM, IDLE_ROUTE, IDLE_STOPS, IDLE_STOP_MS, LOUNGE_LANE_X, LOUNGE_SEATS, MEETING_DOOR_X, MEETING_ROOM_MIN_Z, PAN_BOUNDS, WORKER_FLOOR, WORKER_FREE_DESKS, WORKER_LOUNGE_TABLE_SCALE, WORKER_SIGNS, controlsKey, createLayout, idlePlan, meetingSeat, occupiedProfileDesks, SIDE_LANE_X, SIDEWALK_Z, clampTarget, idleStop, placementFor, stationBadge, walkPath, walkPath3, FLOOR_HEIGHT, FLOOR3_HEIGHT, STAIRS, STAIRS_L3, BALCONY, floorOf, floorElevation, trees, type Vec3 } from './office3d-layout.ts'

type Box = { minX: number; maxX: number; minZ: number; maxZ: number }
const WORKER_STAIRWELL: Box = { minX: STAIRS_L3.lowX - 0.2, maxX: STAIRS_L3.highX + 0.9, minZ: STAIRS.z - STAIRS.width / 2 - 0.2, maxZ: STAIRS.z + STAIRS.width / 2 + 0.2 }
const overlaps = (box: Box, other: Box) => box.minX < other.maxX && box.maxX > other.minX && box.minZ < other.maxZ && box.maxZ > other.minZ
const deskBox = ([x, , z]: Vec3, margin = 0): Box => ({ minX: x - 0.95 - margin, maxX: x + 0.95 + margin, minZ: z - 0.475 - margin, maxZ: z + 0.475 + margin })
const seatBox = ([x, , z]: Vec3, margin = 0): Box => ({ minX: x - 0.28 - margin, maxX: x + 0.28 + margin, minZ: z - 0.28 - margin, maxZ: z + 0.28 + margin })
const frontClusters = (layout: ReturnType<typeof createLayout>) => layout.workerLoungeClusters.filter(({ center: [, z] }) => z > 2.5)
const backClusters = (layout: ReturnType<typeof createLayout>) => layout.workerLoungeClusters.filter(({ center: [, z] }) => z <= 2.5)
const contains = (box: Box, position: Vec3) => position[0] >= box.minX && position[0] <= box.maxX && position[2] >= box.minZ && position[2] <= box.maxZ
const covers = (outer: Box, inner: Box) => outer.minX <= inner.minX && outer.maxX >= inner.maxX && outer.minZ <= inner.minZ && outer.maxZ >= inner.maxZ

type OrientedBox = { x: number; z: number; halfX: number; halfZ: number; rotation: number }
const orientedAxes = (rotation: number): [number, number][] => [
  [Math.cos(rotation), -Math.sin(rotation)],
  [Math.sin(rotation), Math.cos(rotation)],
]
// Largest separating-axis gap between two rotated footprints; positive means they do not touch.
const orientedClearance = (a: OrientedBox, b: OrientedBox) => {
  const aAxes = orientedAxes(a.rotation)
  const bAxes = orientedAxes(b.rotation)
  let clearance = -Infinity
  for (const [ux, uz] of [...aAxes, ...bAxes]) {
    const radius = (box: OrientedBox, axes: [number, number][]) =>
      box.halfX * Math.abs(axes[0][0] * ux + axes[0][1] * uz) + box.halfZ * Math.abs(axes[1][0] * ux + axes[1][1] * uz)
    const gap = Math.abs((b.x - a.x) * ux + (b.z - a.z) * uz) - radius(a, aAxes) - radius(b, bAxes)
    clearance = Math.max(clearance, gap)
  }
  return clearance
}
import type { OfficeStation } from './types.ts'

const station = (overrides: Partial<OfficeStation>): OfficeStation => ({
  id: 'default', name: 'default', role: 'Hermes profile', room: 'Workspace', roomPosition: 'assigned-desk',
  state: 'Working', currentTask: '', recentActivity: '', activity: '', seat: 1, provenance: '', freshness: '', ...overrides,
})

describe('3D office placement', () => {
  it('does not include child agents in profile desk count', () => {
    expect(createLayout(1).deskCount).toBe(1)
    expect(createLayout(5).deskCount).toBe(5)
  })

  it('counts only profiles at their desk as occupied: Idle, Collaborating and sleepers leave it free', () => {
    const stations = [
      station({ id: 'p1', seat: 1, state: 'Working' }),
      station({ id: 'p2', seat: 2, state: 'Idle', room: 'Lounge', roomPosition: 'lounge-seat-2' }),
      station({ id: 'p3', seat: 3, state: 'Collaborating', roomPosition: 'meeting-area' }),
      station({ id: 'p4', seat: 4, state: 'Offline', roomPosition: 'offline-station' }),
      station({ id: 'p5', seat: 5, state: 'Unknown', roomPosition: 'neutral-presence' }),
      station({ id: 'p6', seat: 6, state: 'Reviewing', roomPosition: 'review-desk' }),
      station({ id: 'child', seat: 1, state: 'Working', stationType: 'child', roomPosition: 'child-desk' }),
    ]
    expect(occupiedProfileDesks(stations)).toEqual([1, 4, 5, 6])
  })

  it('hot-desks active children at free profile desks in stable desk order', () => {
    const occupied = [1, 4, 5, 6]
    const layout = createLayout(6, 2, 0, occupied)
    const first = placementFor(station({ stationType: 'child', seat: 1, state: 'Working', roomPosition: 'child-desk' }), layout)
    const second = placementFor(station({ stationType: 'child', seat: 2, state: 'Working', roomPosition: 'child-desk' }), layout)
    expect(first).toMatchObject({ position: layout.childWorkSpots[0], seated: true })
    expect(second).toMatchObject({ position: layout.childWorkSpots[1], seated: true })
    expect(floorOf(first.position)).toBe(1)
    expect(floorOf(second.position)).toBe(1)
    expect(layout.childDesks[0]).toEqual(layout.desks[1])
    expect(layout.childDesks[1]).toEqual(layout.desks[2])
    expect(first.position).toEqual([layout.desks[1][0], 0, layout.desks[1][2] - 0.75])
    expect(second.position).toEqual([layout.desks[2][0], 0, layout.desks[2][2] - 0.75])
  })

  it('sends active children beyond the free profile desks to floor-3 desks in stable order', () => {
    const layout = createLayout(3, 4, 0, [1])
    const placed = Array.from({ length: 4 }, (_, index) => placementFor(station({ id: `child:${index}`, stationType: 'child', seat: index + 1, state: 'Working', roomPosition: 'child-desk' }), layout))
    expect(new Set(placed.map((item) => item.position.join(','))).size).toBe(4)
    expect(placed.map((item) => floorOf(item.position))).toEqual([1, 1, 3, 3])
    expect(layout.workerDesks).toHaveLength(2 + WORKER_FREE_DESKS)
    expect(layout.workerWorkSpots).toHaveLength(2)
    expect(placed[2].position).toEqual(layout.workerWorkSpots[0])
    expect(placed[3].position).toEqual(layout.workerWorkSpots[1])
    for (const [x, y, z] of layout.workerDesks) expect(floorOf([x, y, z])).toBe(3)
    for (let index = 0; index < 2; index += 1) expect(layout.workerWorkSpots[index]).toEqual([layout.workerDesks[index][0], FLOOR3_HEIGHT, layout.workerDesks[index][2] - 0.75])
    // All overflow desks, their chairs and the empty spare desks sit inside the floor-3 plate
    // and are reachable by panning.
    for (const [x, , z] of [...layout.workerDesks, ...layout.workerWorkSpots]) {
      expect(x).toBeGreaterThanOrEqual(layout.workerFloor.minX)
      expect(x).toBeLessThanOrEqual(layout.workerFloor.maxX)
      expect(z).toBeGreaterThanOrEqual(layout.workerFloor.minZ)
      expect(z).toBeLessThanOrEqual(layout.workerFloor.maxZ)
      expect(x).toBeGreaterThanOrEqual(layout.pan.minX)
      expect(x).toBeLessThanOrEqual(layout.pan.maxX)
      expect(z).toBeGreaterThanOrEqual(layout.pan.minZ)
      expect(z).toBeLessThanOrEqual(layout.pan.maxZ)
    }
  })

  it('evicts the worker upstairs by the stairs the moment its profile returns to that desk', () => {
    // Three profiles, all away from their desks: the first two children hot-desk desks 1 and 2.
    const first = assignChildDesks(3, 2, [])
    expect(first).toEqual([1, 2])
    const before = createLayout(3, 2, 0, [], first)
    const beforeSpot = placementFor(station({ stationType: 'child', seat: 1, state: 'Working', roomPosition: 'child-desk' }), before).position
    expect(floorOf(beforeSpot)).toBe(1)
    expect(beforeSpot).toEqual([before.desks[0][0], 0, before.desks[0][2] - 0.75])
    // Profile 1 returns to desk 1. Its worker is evicted straight upstairs, even though desk 3 is
    // free, and the worker already on desk 2 stays where it is.
    const assigned = assignChildDesks(3, 2, [1], first)
    expect(assigned).toEqual([0, 2])
    const after = createLayout(3, 2, 0, [1], assigned)
    const evicted = placementFor(station({ stationType: 'child', seat: 1, state: 'Working', roomPosition: 'child-desk' }), after)
    expect(floorOf(evicted.position)).toBe(3)
    expect(evicted.position).toEqual(after.workerWorkSpots[0])
    expect(after.workerWorkSpots).toHaveLength(1)
    expect(after.workerDesks).toHaveLength(1 + WORKER_FREE_DESKS)
    const staying = placementFor(station({ stationType: 'child', seat: 2, state: 'Working', roomPosition: 'child-desk' }), after)
    expect(staying.position).toEqual([after.desks[1][0], 0, after.desks[1][2] - 0.75])
    // Walking from the old desk to the new one climbs both flights of the stairwell.
    const walk = walkPath3(beforeSpot, evicted.position, after)
    expect(walk.at(-1)).toBe(evicted.position)
    expect(walk.some(([x, y]) => x === STAIRS.lowX && y === 0)).toBe(true)
    expect(walk.some(([x, y]) => x === STAIRS.highX && y === FLOOR_HEIGHT)).toBe(true)
    expect(walk.some(([x, y]) => x === STAIRS_L3.highX && y === FLOOR3_HEIGHT)).toBe(true)
    // A child that starts later takes a free profile desk; the evicted worker stays upstairs.
    expect(assignChildDesks(3, 3, [1], assigned)).toEqual([0, 2, 3])
  })

  it('keeps the floor-1 profile desks unchanged and adds no child bay or courtyard', () => {
    const base = createLayout(4, 0, 0)
    for (const occupied of [[], [1], [1, 2, 3], [2, 4]] as number[][]) {
      for (const active of [0, 2, 4, 6, 24]) {
        for (const completed of [0, 9, 25]) {
          const layout = createLayout(4, active, completed, occupied)
          expect(layout.deskCount).toBe(4)
          expect(layout.desks).toEqual(base.desks)
          expect('childBay' in layout).toBe(false)
          expect('completionArea' in layout).toBe(false)
          const floor1Desks = layout.childDesks.filter(([, y]) => y === 0)
          for (const [cx, , cz] of floor1Desks) {
            const index = layout.desks.findIndex(([dx, , dz]) => dx === cx && dz === cz)
            expect(index).toBeGreaterThanOrEqual(0)
            expect(occupied).not.toContain(index + 1)
          }
          for (const [sx, sy, sz] of layout.childWorkSpots.filter(([, y]) => y === 0)) {
            expect(sy).toBe(0)
            expect(layout.desks.some(([dx, , dz]) => dx === sx && Math.abs(dz - 0.75 - sz) < 1e-9)).toBe(true)
          }
          for (const [dx, dy, dz] of layout.childDesks.filter(([, y]) => y !== 0)) expect(floorOf([dx, dy, dz])).toBe(3)
        }
      }
    }
  })

  it('gives every completed child its own floor-3 lounge seat whatever the active children do', () => {
    for (const occupied of [[], [1, 2], [3]] as number[][]) {
      for (const activeCount of [0, 6, 24]) {
        for (const completedCount of [1, 2, 9, 14, 16, 24, 30]) {
          const layout = createLayout(3, activeCount, completedCount, occupied)
          const positions = Array.from({ length: completedCount }, (_, index) =>
            placementFor(station({ id: `child:done:${completedCount}:${index}`, stationType: 'child', seat: index + 1, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }), layout).position,
          )
          expect(new Set(positions.map((pos) => pos.join(','))).size).toBe(completedCount)
          const activePositions = Array.from({ length: activeCount }, (_, index) => placementFor(station({ id: `child:active:${index}`, stationType: 'child', seat: index + 1, state: 'Working', room: 'Workspace', roomPosition: 'child-desk' }), layout).position)
          for (const [x, y, z] of positions) {
            expect(y).toBe(FLOOR3_HEIGHT)
            expect(floorOf([x, y, z])).toBe(3)
            expect(x).toBeGreaterThanOrEqual(layout.workerFloor.minX)
            expect(x).toBeLessThanOrEqual(layout.workerFloor.maxX)
            expect(z).toBeGreaterThanOrEqual(layout.workerFloor.minZ)
            expect(z).toBeLessThanOrEqual(layout.workerFloor.maxZ)
            expect(activePositions.some((position) => position[0] === x && position[2] === z)).toBe(false)
          }
        }
      }
    }
  })

  it('13a decouples profile desks, beds, meeting room, building, camera and grounds from child counts', () => {
    for (const profileCount of [0, 1, 4, 6]) {
      const baseline = createLayout(profileCount, 0, 0)
      expect(baseline.deskCount).toBe(Math.max(1, profileCount))
      expect(baseline.desks).toHaveLength(Math.max(1, profileCount))
      for (const completedCount of [0, 25]) {
        const reference = createLayout(profileCount, 0, completedCount)
        expect(reference.deskCount).toBe(baseline.deskCount)
        expect(reference.desks).toEqual(baseline.desks)
        expect(reference.beds).toEqual(baseline.beds)
        expect(reference.meetingRoom).toEqual(baseline.meetingRoom)
        expect(reference.building).toEqual(baseline.building)
        expect(reference.camera).toEqual(baseline.camera)
        for (const occupied of [[], [1], [profileCount]] as number[][]) {
          for (const childCount of [1, 4, 12, 13, 24, 30]) {
            const layout = createLayout(profileCount, childCount, completedCount, occupied)
            expect(layout.deskCount).toBe(reference.deskCount)
            expect(layout.desks).toEqual(reference.desks)
            expect(layout.beds).toEqual(reference.beds)
            expect(layout.meetingRoom).toEqual(reference.meetingRoom)
            expect(layout.building).toEqual(reference.building)
            expect(layout.sideLaneX).toBe(reference.sideLaneX)
            expect(layout.gangCenterX).toBe(reference.gangCenterX)
            expect(layout.baksoCart).toEqual(reference.baksoCart)
            expect(layout.kopiBike).toEqual(reference.kopiBike)
            expect(layout.camera).toEqual(reference.camera)
            expect(layout.idleStops).toEqual(reference.idleStops)
            expect(trees(layout)).toEqual(trees(reference))
          }
        }
      }
    }
    const zero = createLayout(0, 0, 0)
    expect(zero.deskCount).toBe(1)
    expect(zero.desks).toHaveLength(1)
  })

  it('13b keeps every active and completed worker on a unique seat for 1..24+ children', () => {
    for (const profileCount of [1, 4, 6]) {
      for (const occupied of [[], [1], [1, 2, 3, 4, 5, 6].slice(0, profileCount)]) {
        for (const childCount of [1, 2, 11, 12, 13, 24, 25, 30]) {
          const layout = createLayout(profileCount, childCount, 24, occupied)
          const active = Array.from({ length: childCount }, (_, index) => placementFor(station({ id: `child:active:${index}`, stationType: 'child', seat: index + 1, state: 'Working', room: 'Workspace', roomPosition: 'child-desk' }), layout))
          const done = Array.from({ length: 24 }, (_, index) => placementFor(station({ id: `child:done:${index}`, stationType: 'child', seat: index + 1, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }), layout))
          expect(new Set(active.map((item) => item.position.join(','))).size).toBe(childCount)
          expect(new Set(done.map((item) => item.position.join(','))).size).toBe(24)
          const all = [...active, ...done]
          expect(new Set(all.map((item) => item.position.join(','))).size).toBe(childCount + 24)
          const freeDesks = profileCount - occupied.length
          for (const [index, item] of active.entries()) {
            expect(item.seated).toBe(true)
            expect(floorOf(item.position)).toBe(index < freeDesks ? 1 : 3)
          }
          for (const item of done) expect(floorOf(item.position)).toBe(3)
          expect(layout.workerWorkSpots).toHaveLength(Math.max(0, childCount - freeDesks))
          expect(layout.workerDesks).toHaveLength(Math.max(0, childCount - freeDesks) + WORKER_FREE_DESKS)
        }
      }
    }
  })

  it('13c keeps the orbit controls, framing and camera stable when child counts or desk assignments change', () => {
    const base = createLayout(2, 0, 0)
    for (const layout of [
      createLayout(2, 24, 0),
      createLayout(2, 0, 25),
      createLayout(2, 24, 25),
      createLayout(2, 30, 30),
      createLayout(2, 24, 25, [1, 2]),
      createLayout(2, 24, 25, [2], [1, 0]),
      createLayout(2, 24, 25, [1], [0, 2]),
    ]) {
      expect(controlsKey(layout)).toBe(controlsKey(base))
      expect(layout.camera).toEqual(base.camera)
      expect(layout.pan.minZ).toBeLessThanOrEqual(layout.workerFloor.minZ)
      expect(layout.pan.maxZ).toBe(base.pan.maxZ)
      expect(layout.desks).toEqual(base.desks)
    }
    // Only a different profile crew (or the 0-profile floor of one desk) changes the controls.
    expect(controlsKey(createLayout(3, 0, 0))).not.toBe(controlsKey(base))
    expect(controlsKey(createLayout(0, 0, 0))).toBe(controlsKey(createLayout(1, 0, 0)))
    // Framing rises one FLOOR_HEIGHT per floor, on floor switches only.
    expect(floorElevation(1)).toBe(0)
    expect(floorElevation(2)).toBe(FLOOR_HEIGHT)
    expect(floorElevation(3)).toBe(FLOOR3_HEIGHT)
  })
})

describe('3D office movement', () => {
  it('puts working agents at their own desk, seated', () => {
    const placement = placementFor(station({ seat: 2, state: 'Working' }))
    expect(placement.position[0]).toBe(DESKS[1][0])
    expect(placement.position[2]).toBeLessThan(DESKS[1][2])
    expect(placement.seated).toBe(true)
  })

  it('walks collaborating agents to the meeting table and idle agents to the lounge', () => {
    expect(placementFor(station({ state: 'Collaborating', roomPosition: 'meeting-area', seat: 3 }), undefined, 2).position).toEqual(meetingSeat(2).position)
    expect(placementFor(station({ state: 'Idle', room: 'Lounge', roomPosition: 'lounge-seat-2', seat: 2 }))).toMatchObject({ position: LOUNGE_SEATS[1], seated: true })
  })

  it('keeps offline and unknown agents standing at their desk and clamps odd seats', () => {
    expect(placementFor(station({ state: 'Offline', roomPosition: 'offline-station', seat: 1 })).seated).toBe(false)
    expect(placementFor(station({ state: 'Unknown', roomPosition: 'neutral-presence', seat: 9 })).position[0]).toBe(DESKS[2][0])
  })
})

describe('3D office movement', () => {
  it('walks via the aisle instead of through desks', () => {
    expect(walkPath([-7.2, -4.25], [-2, -4.25])).toEqual([[-7.2, AISLE_Z], [-2, AISLE_Z], [-2, -4.25]])
    // Lounge spots are reached via the lounge lane, past the TV cabinet.
    expect(walkPath([-7.2, -4.25], [4, -3.55])).toEqual([[-7.2, AISLE_Z], [LOUNGE_LANE_X, AISLE_Z], [LOUNGE_LANE_X, -3.55], [4, -3.55]])
    expect(walkPath([1, 1], [1.1, 1.1])).toEqual([[1.1, 1.1]])
  })

  it('keeps the panned view inside the grounds', () => {
    expect(clampTarget(100, -100)).toEqual([PAN_BOUNDS.maxX, PAN_BOUNDS.minZ])
    expect(clampTarget(1, 2)).toEqual([1, 2])
  })
})

describe('idle agents', () => {
  it('leave and enter the building through the entrance', () => {
    const out = walkPath([4, -3.55], [-4, 6.3])
    expect(out).toContainEqual([ENTRANCE_X, AISLE_Z])
    expect(out).toContainEqual([ENTRANCE_X, SIDEWALK_Z])
    expect(out.at(-1)).toEqual([-4, 6.3])
    const back = walkPath([-4, 6.3], [8.35, -0.4])
    expect(back).toContainEqual([ENTRANCE_X, SIDEWALK_Z])
    expect(back.findIndex(([x, z]) => x === ENTRANCE_X && z === SIDEWALK_Z)).toBeLessThan(back.findIndex(([x, z]) => x === ENTRANCE_X && z === AISLE_Z))
    // Every waypoint outside is on the sidewalk side, never through the front wall.
    for (const [x, z] of out) if (z > BUILDING.maxZ - 0.3 && z < BUILDING.maxZ + 0.3) expect(x).toBe(ENTRANCE_X)
  })

  it('reach the street food in the gang by the side lane, not through the building wall', () => {
    const bakso = IDLE_STOPS.find((stop) => stop.key === 'bakso')!.spots[0].position
    const path = walkPath([8.35, -0.4], [bakso[0], bakso[2]])
    expect(path).toContainEqual([ENTRANCE_X, SIDEWALK_Z])
    expect(path).toContainEqual([SIDE_LANE_X, SIDEWALK_Z])
    expect(path).toContainEqual([SIDE_LANE_X, bakso[2]])
    for (const [x, z] of path) expect(x < BUILDING.minX || z > BUILDING.maxZ || (x === ENTRANCE_X) || z === AISLE_Z || x === 8.35).toBe(true)
    const kopi = IDLE_STOPS.find((stop) => stop.key === 'kopi')!.spots[1].position
    expect(walkPath([bakso[0], bakso[2]], [kopi[0], kopi[2]])).toEqual([[SIDE_LANE_X, bakso[2]], [SIDE_LANE_X, kopi[2]], [kopi[0], kopi[2]]])
    for (const stop of IDLE_STOPS.filter((item) => ['bakso', 'kopi'].includes(item.key))) for (const { position } of stop.spots) expect(position[0]).toBeLessThan(SIDE_LANE_X)
  })

  it('enter the game room through its door, not through the lounge wall', () => {
    for (const key of ['game', 'arcade']) {
      for (const { position } of IDLE_STOPS.find((stop) => stop.key === key)!.spots) {
        const path = walkPath([4, -1.8], [position[0], position[2]])
        // Every crossing of the wall line x = GAME_ROOM.minX happens inside the door.
        let previous: [number, number] = [4, -1.8]
        for (const point of path) {
          if ((previous[0] - GAME_ROOM.minX) * (point[0] - GAME_ROOM.minX) < 0) {
            expect(point[1]).toBe(previous[1])
            expect(point[1]).toBeGreaterThan(GAME_DOOR.fromZ)
            expect(point[1]).toBeLessThan(GAME_DOOR.toZ)
            expect(point[1]).toBe(GAME_LANE_Z)
          }
          previous = point
        }
        expect(path.at(-1)).toEqual([position[0], position[2]])
      }
    }
  })

  it('rotate between stops over time, each seat on its own spot', () => {
    const seen = new Set<string>()
    for (let step = 0; step < IDLE_ROUTE.length; step += 1) seen.add(idleStop(1, step * IDLE_STOP_MS).stop.key)
    expect(seen).toEqual(new Set(IDLE_STOPS.map((stop) => stop.key)))
    for (let step = 0; step < IDLE_ROUTE.length; step += 1) {
      const plan = idlePlan([1, 2, 3], step * IDLE_STOP_MS)
      const spots = [1, 2, 3].map((seat) => plan.get(seat)!.placement.position.join(','))
      expect(new Set(spots).size).toBe(3)
    }
    expect(idleStop(1, 5)).toEqual(idleStop(1, IDLE_STOP_MS - 1))
  })
})

describe('office for any crew size', () => {
  it('has one desk per agent and widens the building to the left only when needed', () => {
    expect(createLayout(3).desks).toHaveLength(3)
    expect(createLayout(3).building.minX).toBe(BUILDING.minX)
    expect(createLayout(6).building.minX).toBe(BUILDING.minX)
    const twelve = createLayout(12)
    expect(twelve.desks).toHaveLength(12)
    expect(twelve.building.minX).toBeLessThan(BUILDING.minX)
    expect(new Set(twelve.desks.map((desk) => desk.join(','))).size).toBe(12)
    for (const [x] of twelve.desks) expect(x).toBeGreaterThan(twelve.building.minX + 1)
    // Everything in the gang moves with the wall, and the camera backs off to fit.
    expect(twelve.sideLaneX).toBeLessThan(twelve.building.minX)
    expect(twelve.baksoCart[0]).toBeLessThan(twelve.sideLaneX)
    expect(Math.hypot(...twelve.camera.offset)).toBeGreaterThan(Math.hypot(...createLayout(3).camera.offset))
  })

  it('seats collaborators in the meeting room: one presents at the whiteboard, the rest sit, nobody shares a place', () => {
    for (const [crew, layout] of [[3, createLayout(3)], [12, createLayout(12)]] as const) {
      const room = layout.meetingRoom
      // Room for the whole crew, every one in a place of their own.
      expect(room.seats.filter((seat) => seat.seated).length).toBeGreaterThanOrEqual(crew - 1)
      const places = Array.from({ length: room.seats.length }, (_, index) => meetingSeat(index, layout))
      expect(new Set(places.map((place) => place.position.join(','))).size).toBe(room.seats.length)
      expect(places[0].label).toBe('Presenting at the whiteboard')
      expect(places[0].position[0]).toBeGreaterThan(room.table.x2)
      expect(places.slice(1, 1 + room.seats.filter((seat) => seat.seated).length).every((place) => place.seated)).toBe(true)
      for (const { position: [x, , z] } of places) {
        expect(x).toBeGreaterThan(room.minX)
        expect(x).toBeLessThan(room.maxX)
        expect(z).toBeGreaterThan(room.minZ)
        expect(z).toBeLessThan(room.maxZ)
      }
    }
    // A bigger building has a longer table with more chairs.
    expect(createLayout(12).meetingRoom.seats.filter((seat) => seat.seated).length).toBeGreaterThan(createLayout(3).meetingRoom.seats.filter((seat) => seat.seated).length)
  })

  it('walks into the meeting room through its door, never through its glass wall', () => {
    const layout = createLayout(6)
    for (let index = 0; index < 9; index += 1) {
      const seat = meetingSeat(index, layout)
      const path = [[DESKS[0][0], DESKS[0][2] - 0.75] as [number, number], ...walkPath([DESKS[0][0], DESKS[0][2] - 0.75], [seat.position[0], seat.position[2]], layout)]
      // Where the path crosses the room's aisle-side wall, it is at the door.
      for (let step = 1; step < path.length; step += 1) {
        const [ax, az] = path[step - 1]
        const [bx, bz] = path[step]
        if ((az - MEETING_ROOM_MIN_Z) * (bz - MEETING_ROOM_MIN_Z) < 0) {
          const crossX = ax + ((MEETING_ROOM_MIN_Z - az) / (bz - az)) * (bx - ax)
          expect(Math.abs(crossX - MEETING_DOOR_X)).toBeLessThan(0.45)
        }
      }
    }
  })

  it('never puts two idle agents on the same spot while free spots remain', () => {
    const layout = createLayout(12)
    const seats = Array.from({ length: 12 }, (_, index) => index + 1)
    for (let step = 0; step < IDLE_ROUTE.length; step += 1) {
      const plan = idlePlan(seats, step * IDLE_STOP_MS, layout)
      const spots = seats.map((seat) => plan.get(seat)!.placement.position.join(','))
      expect(new Set(spots).size).toBe(12)
    }
  })
})

describe('lantai 2', () => {
  it('has one bed per agent upstairs, above the desks, none sharing a place', () => {
    const layout = createLayout(10)
    expect(layout.beds).toHaveLength(10)
    expect(new Set(layout.beds.map((bed) => bed.join(','))).size).toBe(10)
    for (const [x, y] of layout.beds) {
      expect(y).toBe(FLOOR_HEIGHT)
      expect(x).toBeGreaterThan(layout.building.minX + 0.5)
    }
  })

  it('goes up and down by the stairs, climbing them in order', () => {
    const desk: Vec3 = [-4.6, 0, -2.75]
    const bed: Vec3 = [-4.6, FLOOR_HEIGHT, -3.15]
    const up = walkPath3(desk, bed)
    const foot = up.findIndex(([x, y]) => x === STAIRS.lowX && y === 0)
    const head = up.findIndex(([x, y]) => x === STAIRS.highX && y === FLOOR_HEIGHT)
    expect(foot).toBeGreaterThan(-1)
    expect(head).toBe(foot + 1)
    // Nothing floats: before the stairs every point is on the ground, after them upstairs.
    expect(up.slice(0, foot + 1).every(([, y]) => y === 0)).toBe(true)
    expect(up.slice(head).every(([, y]) => y === FLOOR_HEIGHT)).toBe(true)
    expect(up[up.length - 1]).toBe(bed)
    const down = walkPath3(bed, desk)
    expect(down.findIndex(([x, y]) => x === STAIRS.highX && y === FLOOR_HEIGHT)).toBe(down.findIndex(([x, y]) => x === STAIRS.lowX && y === 0) - 1)
    expect(floorOf(down[down.length - 1])).toBe(1)
  })

  it('reaches the balcony through its door and the back row of beds between the columns', () => {
    const layout = createLayout(6)
    const balcony: Vec3 = [0.6 - 0.85, FLOOR_HEIGHT, 5.5]
    const path = walkPath3([-3, FLOOR_HEIGHT, 0.4], balcony, layout)
    // The step onto the balcony goes straight through the sliding door (x 6.2 to 7.4).
    const out = path.findIndex(([, , z]) => z > BALCONY.minZ)
    for (const [x] of [path[out - 1], path[out]]) expect(x > 6.2 && x < 7.4).toBe(true)
    const backBed = layout.beds[0]
    const toBed = walkPath3([backBed[0], FLOOR_HEIGHT, 0.4], [backBed[0], FLOOR_HEIGHT, backBed[2] + 0.95], layout)
    for (const [x, , z] of toBed.slice(0, -1)) if (z < -0.6) expect(Math.abs(x - backBed[0])).toBeGreaterThan(0.6)
  })

  it('sends sleepers to bed first and keeps everyone else off their beds', () => {
    const seats = [1, 2, 3, 4, 5, 6]
    for (let step = 0; step < IDLE_ROUTE.length; step += 1) {
      const plan = idlePlan(seats, step * IDLE_STOP_MS, createLayout(6), [2, 5])
      for (const seat of [2, 5]) {
        expect(plan.get(seat)!.stop.key).toBe('tidur')
        expect(plan.get(seat)!.placement.pose).toBe('lie')
      }
      expect(new Set(seats.map((seat) => plan.get(seat)!.placement.position.join(','))).size).toBe(6)
    }
  })
})

describe('lantai 3 Ruang Worker', () => {
  it('sits two floors above the ground and maps floor heights', () => {
    expect(FLOOR3_HEIGHT).toBe(FLOOR_HEIGHT * 2)
    expect(floorOf([0, 0, 0])).toBe(1)
    expect(floorOf([0, FLOOR_HEIGHT, 0])).toBe(2)
    expect(floorOf([0, FLOOR3_HEIGHT, 0])).toBe(3)
  })

  it('climbs both flights through the stairwell to reach a displaced desk and both Selesai lounges', () => {
    const layout = createLayout(1, 2, 2, [1])
    const desk: Vec3 = [-4.6, 0, -2.75]
    const workerDesk = layout.workerWorkSpots[0]
    const up = walkPath3(desk, workerDesk, layout)
    const firstLow = up.findIndex(([x, y]) => x === STAIRS.lowX && y === 0)
    const firstHigh = up.findIndex(([x, y]) => x === STAIRS.highX && y === FLOOR_HEIGHT)
    const secondHigh = up.findIndex(([x, y]) => x === STAIRS_L3.highX && y === FLOOR3_HEIGHT)
    expect(firstLow).toBeGreaterThan(-1)
    expect(firstHigh).toBeGreaterThan(firstLow)
    expect(secondHigh).toBe(firstHigh + 1)
    expect(up.slice(0, firstLow + 1).every(([, y]) => y === 0)).toBe(true)
    expect(up.slice(secondHigh).every(([, y]) => y === FLOOR3_HEIGHT)).toBe(true)
    expect(up.at(-1)).toBe(workerDesk)
    const down = walkPath3(workerDesk, desk, layout)
    const lastGround = down.findIndex(([, y]) => y === 0)
    expect(lastGround).toBeGreaterThan(-1)
    expect(down.slice(lastGround).every(([, y]) => y === 0)).toBe(true)
    expect(down.at(-1)).toEqual(desk)
    // Two completed children sit one in the front lounge and one in the back-right lounge.
    expect(layout.workerLoungeSeats[0].position[2]).toBeGreaterThan(2.5)
    expect(layout.workerLoungeSeats[1].position[2]).toBeLessThan(1)
    for (const loungeSeat of layout.workerLoungeSeats.map((seat) => seat.position)) {
      const fromGround = walkPath3(desk, loungeSeat, layout)
      expect(fromGround.at(-1)).toEqual(loungeSeat)
      expect(fromGround.some(([x, y]) => x === STAIRS_L3.highX && y === FLOOR3_HEIGHT)).toBe(true)
      expect(fromGround.filter(([, y]) => y === FLOOR_HEIGHT).length).toBeGreaterThan(0)
      expect(fromGround.filter(([, y]) => y === FLOOR3_HEIGHT).length).toBeGreaterThan(0)
      const bed = layout.beds[0]
      const fromBed = walkPath3([bed[0], FLOOR_HEIGHT, bed[2] + 0.95], loungeSeat, layout)
      expect(fromBed.at(-1)).toEqual(loungeSeat)
      expect(fromBed.some(([x, y]) => x === STAIRS_L3.highX && y === FLOOR3_HEIGHT)).toBe(true)
    }
    // Lantai 2 walks still work as before.
    const balcony: Vec3 = [0.6, FLOOR_HEIGHT, 5.5]
    expect(walkPath3([-3, FLOOR_HEIGHT, 0.4], balcony, layout).at(-1)).toEqual(balcony)
  })

  it('furnishes twelve genuinely empty desk setups in a 3 x 4 block at the back left', () => {
    expect(WORKER_FREE_DESKS).toBe(12)
    for (const profileCount of [1, 3, 6]) {
      const occupiedSets = [[], [1], [1, 2, 3].slice(0, profileCount)] as number[][]
      for (const occupied of occupiedSets) {
        const free = profileCount - occupied.length
        for (const overflow of [0, 1, 2, 5, 9, 12]) {
          const layout = createLayout(profileCount, free + overflow, 0, occupied)
          expect(layout.workerWorkSpots).toHaveLength(overflow)
          expect(layout.workerDesks).toHaveLength(overflow + WORKER_FREE_DESKS)
          const spare = layout.workerDesks.slice(overflow)
          expect(spare).toHaveLength(WORKER_FREE_DESKS)
          // 3 rows x 4 columns at the back left: exact grid coordinates.
          expect([...new Set(spare.map(([x]) => x))].sort((a, b) => a - b)).toEqual([-10.15, -7.85, -5.55, -3.25])
          expect([...new Set(spare.map(([, , z]) => z))].sort((a, b) => a - b)).toEqual([-5, -2.7, -0.4])
          for (const [x, y, z] of spare) {
            expect(y).toBe(FLOOR3_HEIGHT)
            expect(x).toBeLessThan(-2.3)
            expect(z).toBeLessThan(0.1)
            expect(overlaps(deskBox([x, y, z]), WORKER_STAIRWELL)).toBe(false)
            expect(x).toBeGreaterThanOrEqual(layout.workerFloor.minX + 0.3)
            expect(x).toBeLessThanOrEqual(layout.workerFloor.maxX - 0.3)
            expect(z).toBeGreaterThanOrEqual(layout.workerFloor.minZ + 0.3)
            expect(z).toBeLessThanOrEqual(layout.workerFloor.maxZ - 0.3)
          }
          // Active desks line up one-to-one with work spots; spare desks and their chairs are
          // always empty: no work spot, child seat or chair lands on them.
          for (let index = 0; index < overflow; index += 1) {
            expect(layout.workerWorkSpots[index]).toEqual([layout.workerDesks[index][0], FLOOR3_HEIGHT, layout.workerDesks[index][2] - 0.75])
          }
          const taken = new Set([...layout.workerWorkSpots, ...layout.childWorkSpots].map((point) => point.join(',')))
          for (const desk of spare) {
            const chair: Vec3 = [desk[0], FLOOR3_HEIGHT, desk[2] - 0.75]
            expect(taken.has(desk.join(','))).toBe(false)
            expect(taken.has(chair.join(','))).toBe(false)
            expect(layout.workerDesks.some((other) => other[0] === chair[0] && other[2] === chair[2])).toBe(false)
            for (const other of layout.workerDesks) {
              if (other === desk) continue
              expect(overlaps(seatBox(chair), deskBox(other))).toBe(false)
            }
            expect(overlaps(seatBox(chair), WORKER_STAIRWELL)).toBe(false)
          }
        }
      }
    }
  })

  it('keeps the twelve free desks fixed and existing workers in place as more arrive or get evicted', () => {
    const spare = createLayout(3, 0, 0, [1, 2, 3]).workerDesks
    expect(spare).toHaveLength(12)
    for (let overflow = 1; overflow <= 10; overflow += 1) {
      const layout = createLayout(3, overflow, 0, [1, 2, 3])
      const before = createLayout(3, overflow - 1, 0, [1, 2, 3])
      expect(layout.workerDesks.slice(overflow)).toEqual(spare)
      expect(layout.workerWorkSpots.slice(0, overflow - 1)).toEqual(before.workerWorkSpots)
      expect(layout.workerDesks.slice(0, overflow - 1)).toEqual(before.workerDesks.slice(0, overflow - 1))
    }
    // After an eviction the single active desk stays and the twelve free desks are unchanged.
    const assigned = assignChildDesks(3, 2, [1], [1, 2])
    expect(assigned).toEqual([0, 2])
    const after = createLayout(3, 2, 0, [1], assigned)
    expect(after.workerWorkSpots).toHaveLength(1)
    expect(after.workerDesks.slice(1)).toEqual(spare)
  })

  it('places three well-separated groups of four in a single front row up to the stairwell', () => {
    const layout = createLayout(3, 0, 12, [1, 2, 3])
    const front = frontClusters(layout)
    expect(front).toHaveLength(3)
    expect(front.reduce((count, cluster) => count + cluster.seats.length, 0)).toBe(12)
    const centers = front.map(({ center }) => center).sort((a, b) => a[0] - b[0])
    expect(centers.map(([x]) => x)).toEqual([-9.45, -4.85, -0.15])
    expect(centers.map(([, z]) => z)).toEqual([3.95, 3.75, 4])
    // One horizontal row across the front left, with a little informal variation in z.
    expect(Math.max(...centers.map(([, z]) => z)) - Math.min(...centers.map(([, z]) => z))).toBeLessThan(0.5)
    const maxDeskZ = Math.max(...layout.workerDesks.map(([, , z]) => z + 0.475))
    const maxDeskChairZ = Math.max(...layout.workerWorkSpots.map(([, , z]) => z + 0.28))
    for (const cluster of front) {
      expect(cluster.seats).toHaveLength(4)
      expect(cluster.bounds.minZ).toBeGreaterThan(maxDeskZ + 1)
      expect(cluster.bounds.minZ).toBeGreaterThan(maxDeskChairZ + 0.5)
      expect(cluster.bounds.maxX).toBeLessThan(STAIRS_L3.lowX - 0.2)
      expect(overlaps(cluster.bounds, WORKER_STAIRWELL)).toBe(false)
    }
    const sorted = [...front].sort((a, b) => a.bounds.minX - b.bounds.minX)
    expect(sorted[0].bounds.minX).toBeCloseTo(-10.75, 2)
    expect(sorted[2].bounds.maxX).toBeCloseTo(1.31, 2)
    // The three groups are well separated along x.
    expect(sorted[1].bounds.minX - sorted[0].bounds.maxX).toBeGreaterThan(1.5)
    expect(sorted[2].bounds.minX - sorted[1].bounds.maxX).toBeGreaterThan(1.5)
  })

  it('places two staggered groups of four at the back right behind the stairwell and right of the desks', () => {
    const layout = createLayout(3, 0, 8, [1, 2, 3])
    const back = backClusters(layout)
    expect(back).toHaveLength(2)
    expect(back.reduce((count, cluster) => count + cluster.seats.length, 0)).toBe(8)
    const sorted = [...back].sort((a, b) => a.center[0] - b.center[0])
    expect(sorted.map(({ center: [x] }) => x)).toEqual([7.2, 10.3])
    expect(sorted.map(({ center: [, z] }) => z)).toEqual([-3.5, -0.7])
    // Staggered in both x and z, not a straight line.
    expect(Math.abs(sorted[0].center[0] - sorted[1].center[0])).toBeGreaterThan(2.5)
    expect(Math.abs(sorted[0].center[1] - sorted[1].center[1])).toBeGreaterThan(2.5)
    const maxDeskX = Math.max(...layout.workerDesks.map(([x]) => x + 0.95))
    for (const cluster of back) {
      expect(cluster.seats).toHaveLength(4)
      expect(cluster.bounds.minX).toBeGreaterThan(maxDeskX + 0.5)
      expect(cluster.bounds.maxZ).toBeLessThan(STAIRS.z - STAIRS.width / 2 - 0.2)
      expect(overlaps(cluster.bounds, WORKER_STAIRWELL)).toBe(false)
    }
    expect(sorted[0].bounds.minX).toBeCloseTo(5.75, 2)
    expect(sorted[1].bounds.maxX).toBeCloseTo(11.86, 2)
    expect(overlaps(sorted[0].bounds, sorted[1].bounds)).toBe(false)
    const gap = Math.max(
      sorted[1].bounds.minX - sorted[0].bounds.maxX,
      sorted[0].bounds.minX - sorted[1].bounds.maxX,
      sorted[1].bounds.minZ - sorted[0].bounds.maxZ,
      sorted[0].bounds.minZ - sorted[1].bounds.maxZ,
    )
    expect(gap).toBeGreaterThan(0.3)
  })

  it('furnishes exactly five groups up to twenty completed workers, then grows left without moving anyone', () => {
    for (const completed of [0, 1, 4, 5, 12, 19, 20]) {
      const layout = createLayout(1, 0, completed, [1])
      expect(layout.workerLoungeClusters).toHaveLength(5)
      expect(frontClusters(layout)).toHaveLength(3)
      expect(backClusters(layout)).toHaveLength(2)
    }
    for (const [completed, expected] of [[21, 6], [24, 6], [25, 7], [30, 8], [36, 9]] as const) {
      expect(createLayout(1, 0, completed, [1]).workerLoungeClusters).toHaveLength(expected)
    }
    // Past twenty, the five base groups and every occupied seat stay exactly where they were; a
    // new front-row group appears to the left and the plate widens to fit it.
    const base = createLayout(1, 0, 20, [1])
    for (const completed of [21, 22, 24, 25, 30]) {
      const grown = createLayout(1, 0, completed, [1])
      expect(grown.workerLoungeClusters.slice(0, 5)).toEqual(base.workerLoungeClusters)
      for (let index = 0; index < 20; index += 1) expect(grown.workerLoungeSeats[index]).toEqual(base.workerLoungeSeats[index])
      expect(grown.workerFloor.minX).toBeLessThan(WORKER_FLOOR.minX)
      expect(grown.workerFloor.maxX).toBe(WORKER_FLOOR.maxX)
      expect(grown.camera).toEqual(createLayout(1, 0, 0, [1]).camera)
    }
    expect(createLayout(1, 0, 21, [1]).workerLoungeClusters[5].center[0]).toBeLessThan(-9.45)
    expect(createLayout(1, 0, 21, [1]).workerLoungeClusters[5].center[1]).toBeGreaterThan(2.5)
    for (const completed of [1, 2, 9, 20, 21, 24, 25, 30, 36]) {
      const seats = createLayout(1, 0, completed, [1]).workerLoungeSeats
      expect(seats).toHaveLength(completed)
      expect(new Set(seats.map((seat) => seat.position.join(','))).size).toBe(completed)
    }
  })

  it('spreads completed workers round-robin across both lounges at low counts', () => {
    for (const completed of [2, 3, 4, 5, 6, 10, 12, 20]) {
      const layout = createLayout(1, 0, completed, [1])
      const front = frontClusters(layout)
      const frontCount = layout.workerLoungeSeats.filter((seat) => front.some((cluster) => contains(cluster.bounds, seat.position))).length
      const backCount = completed - frontCount
      expect(frontCount).toBeGreaterThan(0)
      expect(backCount).toBeGreaterThan(0)
      if (completed < 20) expect(Math.abs(frontCount - backCount)).toBeLessThanOrEqual(2)
      else expect([frontCount, backCount]).toEqual([12, 8])
      const perGroup = layout.workerLoungeClusters.map((cluster) => layout.workerLoungeSeats.filter((seat) => contains(cluster.bounds, seat.position)).length)
      expect(Math.max(...perGroup) - Math.min(...perGroup)).toBeLessThanOrEqual(1)
    }
    // The first two completed workers alternate the two lounges.
    const two = createLayout(1, 0, 2, [1])
    expect(two.workerLoungeSeats[0].position[2]).toBeGreaterThan(2.5)
    expect(two.workerLoungeSeats[1].position[2]).toBeLessThan(1)
    // Twelve completed workers are split across both lounges, seven in front and five at the back right.
    const twelve = createLayout(1, 0, 12, [1])
    expect(twelve.workerLoungeSeats.filter((seat) => contains(twelve.workerLoungeRugs[0], seat.position)).length).toBe(7)
    expect(twelve.workerLoungeSeats.filter((seat) => contains(twelve.workerLoungeRugs[1], seat.position)).length).toBe(5)
  })

  it('seats everyone around their own table, upright and facing it, with varied informal furniture', () => {
    const layout = createLayout(3, 0, 20, [1, 2, 3])
    const clusters = layout.workerLoungeClusters
    expect(clusters).toHaveLength(5)
    expect(new Set(clusters.map((cluster) => cluster.table))).toEqual(new Set(['coffee', 'low']))
    expect(clusters.some((cluster) => cluster.sofa)).toBe(true)
    expect(new Set(clusters.flatMap((cluster) => cluster.seats.map((seat) => seat.kind)))).toEqual(new Set(['sofa', 'armchair', 'beanbag']))
    // Organic variation: the front row is not one exact z line, the sofa changes sides, and the
    // groups do not share one identical footprint.
    const front = frontClusters(layout)
    const back = backClusters(layout)
    expect(new Set(front.map(({ center: [, z] }) => z)).size).toBeGreaterThan(1)
    expect(new Set(back.map(({ center: [, z] }) => z)).size).toBe(2)
    const sofaRotations = new Set(clusters.filter((cluster) => cluster.sofa).map((cluster) => Math.round(cluster.sofa!.rotation * 100) / 100))
    expect(sofaRotations.size).toBeGreaterThanOrEqual(2)
    const footprints = new Set(clusters.map((cluster) => `${(cluster.bounds.maxX - cluster.bounds.minX).toFixed(2)}x${(cluster.bounds.maxZ - cluster.bounds.minZ).toFixed(2)}`))
    expect(footprints.size).toBeGreaterThanOrEqual(3)
    for (const cluster of clusters) {
      expect(cluster.seats).toHaveLength(4)
      const [cx, cz] = cluster.center
      for (const seat of cluster.seats) {
        const [sx, sy, sz] = seat.position
        expect(sy).toBe(FLOOR3_HEIGHT)
        const dx = cx - sx
        const dz = cz - sz
        const distance = Math.hypot(dx, dz)
        expect(distance).toBeGreaterThanOrEqual(0.8)
        expect(distance).toBeLessThanOrEqual(1.25)
        // A character faces +z at facing 0, so its heading is [sin(facing), cos(facing)].
        const alignment = (Math.sin(seat.facing) * dx + Math.cos(seat.facing) * dz) / distance
        expect(alignment).toBeGreaterThan(0.85)
        expect(contains(cluster.bounds, seat.position)).toBe(true)
      }
      for (let a = 0; a < cluster.seats.length; a += 1) {
        for (let b = a + 1; b < cluster.seats.length; b += 1) {
          expect(Math.hypot(cluster.seats[a].position[0] - cluster.seats[b].position[0], cluster.seats[a].position[2] - cluster.seats[b].position[2])).toBeGreaterThanOrEqual(0.95)
        }
      }
      const sofaSeats = cluster.seats.filter((seat) => seat.kind === 'sofa')
      if (sofaSeats.length > 0) {
        expect(cluster.sofa).toBeDefined()
        const [sofaX, , sofaZ] = cluster.sofa!.position
        for (const seat of sofaSeats) {
          expect(seat.facing).toBe(cluster.sofa!.rotation)
          const dx = seat.position[0] - sofaX
          const dz = seat.position[2] - sofaZ
          // The two cushions sit half a metre either side of the sofa's centre, square to its facing.
          expect(Math.hypot(dx, dz)).toBeCloseTo(0.5, 5)
          expect(Math.abs(Math.sin(seat.facing) * dx + Math.cos(seat.facing) * dz)).toBeLessThan(1e-6)
        }
      } else expect(cluster.sofa).toBeUndefined()
    }
    // Every completed worker sits upright on a distinct chair seat, facing the table.
    for (const seat of layout.workerLoungeSeats) {
      expect(seat.seated).toBe(true)
      expect(seat.pose).toBeUndefined()
      expect(seat.position[1]).toBe(FLOOR3_HEIGHT)
      expect(floorOf(seat.position)).toBe(3)
    }
    for (let a = 0; a < layout.workerLoungeSeats.length; a += 1) {
      for (let b = a + 1; b < layout.workerLoungeSeats.length; b += 1) {
        const first = layout.workerLoungeSeats[a].position
        const second = layout.workerLoungeSeats[b].position
        expect(Math.hypot(first[0] - second[0], first[2] - second[2])).toBeGreaterThanOrEqual(0.95)
      }
    }
    // Interrupted and completed workers share the same upright seating.
    const interrupted = placementFor(station({ stationType: 'child', seat: 2, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area', completionStatus: 'interrupted' }), createLayout(1, 0, 4, [1]))
    expect(interrupted.seated).toBe(true)
    expect(interrupted.pose).toBeUndefined()
    expect(interrupted.label).toBe('interrupted')
  })

  it('keeps every lounge table and seating footprint apart using the real rotated props', () => {
    // Real footprints from props.tsx, with the floor-3 table scale applied: coffee table
    // 1.3 x 0.7, low table 1.3 x 0.8, sofa 2.44 x 0.92 (including arms/back),
    // armchair 0.9 x 0.86, beanbag radius 0.42.
    for (const completed of [20, 21, 30]) {
      for (const cluster of createLayout(1, 0, completed, [1]).workerLoungeClusters) {
        const table: OrientedBox = {
          x: cluster.center[0],
          z: cluster.center[1],
          halfX: 0.65 * WORKER_LOUNGE_TABLE_SCALE,
          halfZ: (cluster.table === 'low' ? 0.4 : 0.35) * WORKER_LOUNGE_TABLE_SCALE,
          rotation: 0,
        }
        const seating: OrientedBox[] = []
        if (cluster.sofa) {
          seating.push({ x: cluster.sofa.position[0], z: cluster.sofa.position[2], halfX: 1.22, halfZ: 0.46, rotation: cluster.sofa.rotation })
        }
        for (const seat of cluster.seats) {
          if (seat.kind === 'sofa') continue
          seating.push(seat.kind === 'armchair'
            ? { x: seat.position[0], z: seat.position[2], halfX: 0.45, halfZ: 0.43, rotation: seat.facing }
            : { x: seat.position[0], z: seat.position[2], halfX: 0.42, halfZ: 0.42, rotation: 0 })
        }
        for (const seat of seating) expect(orientedClearance(table, seat)).toBeGreaterThan(0.05)
        for (let a = 0; a < seating.length; a += 1) {
          for (let b = a + 1; b < seating.length; b += 1) {
            expect(orientedClearance(seating[a], seating[b])).toBeGreaterThan(0.05)
          }
        }
      }
    }
  })

  it('fits two rugs under the two lounges and adapts the signs to each area', () => {
    const layout = createLayout(1, 0, 20, [1])
    const { workerLoungeRugs: rugs, workerLoungeClusters: clusters, workerFloor: floor } = layout
    expect(rugs).toHaveLength(2)
    const front = frontClusters(layout)
    const back = backClusters(layout)
    for (const cluster of front) expect(covers(rugs[0], cluster.bounds)).toBe(true)
    for (const cluster of back) expect(covers(rugs[1], cluster.bounds)).toBe(true)
    for (const rug of rugs) {
      expect(overlaps(rug, WORKER_STAIRWELL)).toBe(false)
      expect(rug.minX).toBeGreaterThanOrEqual(floor.minX + 0.3)
      expect(rug.maxX).toBeLessThanOrEqual(floor.maxX - 0.3)
      expect(rug.minZ).toBeGreaterThanOrEqual(floor.minZ + 0.3)
      expect(rug.maxZ).toBeLessThanOrEqual(floor.maxZ - 0.3)
    }
    // Small fitted rugs, not one blanket over the wood floor.
    const floorArea = (floor.maxX - floor.minX) * (floor.maxZ - floor.minZ)
    const rugArea = rugs.reduce((sum, rug) => sum + (rug.maxX - rug.minX) * (rug.maxZ - rug.minZ), 0)
    expect(rugArea).toBeLessThan(floorArea * 0.3)
    // Rugs are fitted to their lounges: front x -11.00..1.56, back 5.50..12.11 at 20 workers.
    expect(rugs[0].minX).toBeCloseTo(-11, 2)
    expect(rugs[0].maxX).toBeCloseTo(1.56, 2)
    expect(rugs[1].minX).toBeCloseTo(5.5, 2)
    expect(rugs[1].maxX).toBeCloseTo(12.11, 2)
    // Signs: floor name on the back wall, and one SELESAI sign over each lounge.
    expect(`${WORKER_SIGNS.subtitle} ${WORKER_SIGNS.title}`).toBe('RUANG WORKER')
    expect(WORKER_SIGNS.lounge).toBe('SELESAI')
    expect(WORKER_SIGNS.titleX).toBe((WORKER_FLOOR.minX + WORKER_FLOOR.maxX) / 2)
    expect(WORKER_SIGNS.loungeXs).toHaveLength(2)
    const meanX = (list: typeof clusters) => list.reduce((sum, { center: [x] }) => sum + x, 0) / list.length
    expect(WORKER_SIGNS.loungeXs[0]).toBeCloseTo(meanX(front), 5)
    expect(WORKER_SIGNS.loungeXs[1]).toBeCloseTo(meanX(back), 5)
    expect(clusters.length).toBe(5)
  })

  it('keeps desks, groups, rugs, stairs and the clear lanes from the stairwell free of collisions', () => {
    const crossAisle: Box = { minX: -100, maxX: 100, minZ: 0.9, maxZ: 1.9 }
    const eastLane: Box = { minX: 4.8, maxX: 5.55, minZ: 1, maxZ: 5.5 }
    const frontAisle: Box = { minX: -100, maxX: 100, minZ: 5.55, maxZ: 6.05 }
    for (const active of [0, 1, 5, 9, 10, 24, 30]) {
      for (const completed of [0, 1, 5, 12, 20, 21, 24, 30]) {
        const layout = createLayout(1, active, completed, [1])
        const { workerFloor, workerDesks, workerWorkSpots, workerLoungeClusters, workerLoungeSeats, workerLoungeRugs, pan } = layout
        const boxes: Box[] = [
          ...workerDesks.map((desk) => deskBox(desk)),
          ...workerWorkSpots.map((spot) => seatBox(spot)),
          ...workerLoungeClusters.map((cluster) => cluster.bounds),
          ...workerLoungeRugs,
        ]
        for (const box of boxes) {
          expect(box.minX).toBeGreaterThanOrEqual(workerFloor.minX + 0.19)
          expect(box.maxX).toBeLessThanOrEqual(workerFloor.maxX - 0.19)
          expect(box.minZ).toBeGreaterThanOrEqual(workerFloor.minZ + 0.19)
          expect(box.maxZ).toBeLessThanOrEqual(workerFloor.maxZ - 0.19)
          expect(overlaps(box, WORKER_STAIRWELL)).toBe(false)
        }
        // Every desk and chair is pannable.
        for (const point of [...workerDesks, ...workerWorkSpots]) {
          expect(point[1]).toBe(FLOOR3_HEIGHT)
          expect(floorOf(point)).toBe(3)
          expect(point[0]).toBeGreaterThanOrEqual(pan.minX)
          expect(point[0]).toBeLessThanOrEqual(pan.maxX)
          expect(point[2]).toBeGreaterThanOrEqual(pan.minZ)
          expect(point[2]).toBeLessThanOrEqual(pan.maxZ)
          expect(point[0]).toBeGreaterThanOrEqual(workerFloor.minX)
          expect(point[0]).toBeLessThanOrEqual(workerFloor.maxX)
          expect(point[2]).toBeGreaterThanOrEqual(workerFloor.minZ)
          expect(point[2]).toBeLessThanOrEqual(workerFloor.maxZ)
        }
        for (const [sx, , sz] of workerWorkSpots) {
          expect(workerDesks.some(([cx, , cz]) => Math.abs(cx - sx) < 1e-9 && Math.abs(cz - (sz + 0.75)) < 1e-9)).toBe(true)
        }
        // No desk overlaps another desk, a foreign chair, or a lounge group.
        for (let a = 0; a < workerDesks.length; a += 1) {
          for (let b = a + 1; b < workerDesks.length; b += 1) expect(overlaps(deskBox(workerDesks[a]), deskBox(workerDesks[b]))).toBe(false)
        }
        for (const desk of workerDesks) {
          for (const spot of workerWorkSpots) {
            const own = Math.abs(desk[0] - spot[0]) < 1e-9 && Math.abs(desk[2] - (spot[2] + 0.75)) < 1e-9
            if (!own) expect(overlaps(deskBox(desk), seatBox(spot))).toBe(false)
          }
          for (const cluster of workerLoungeClusters) expect(overlaps(deskBox(desk, 0.3), cluster.bounds)).toBe(false)
          expect(overlaps(deskBox(desk), WORKER_STAIRWELL)).toBe(false)
        }
        for (const spot of workerWorkSpots) {
          for (const cluster of workerLoungeClusters) expect(overlaps(seatBox(spot, 0.3), cluster.bounds)).toBe(false)
          expect(overlaps(seatBox(spot), WORKER_STAIRWELL)).toBe(false)
        }
        for (let a = 0; a < workerLoungeClusters.length; a += 1) {
          for (let b = a + 1; b < workerLoungeClusters.length; b += 1) {
            const first = workerLoungeClusters[a].bounds
            const second = workerLoungeClusters[b].bounds
            expect(overlaps(first, second)).toBe(false)
            const gap = Math.max(second.minX - first.maxX, first.minX - second.maxX, second.minZ - first.maxZ, first.minZ - second.maxZ)
            expect(gap).toBeGreaterThan(0.3)
          }
        }
        // Two clear lanes from the stair landing: the cross aisle to both lounges, the east lane
        // up from the landing, and the front aisle along the front lounge. No desk, chair or
        // lounge group sits in them (rugs lie flat).
        for (const cluster of workerLoungeClusters) {
          expect(overlaps(cluster.bounds, crossAisle)).toBe(false)
          expect(overlaps(cluster.bounds, eastLane)).toBe(false)
          expect(overlaps(cluster.bounds, frontAisle)).toBe(false)
        }
        for (const desk of workerDesks) {
          expect(overlaps(deskBox(desk), crossAisle)).toBe(false)
          expect(overlaps(deskBox(desk), eastLane)).toBe(false)
          expect(overlaps(deskBox(desk), frontAisle)).toBe(false)
        }
        for (const spot of workerWorkSpots) {
          expect(overlaps(seatBox(spot), crossAisle)).toBe(false)
          expect(overlaps(seatBox(spot), eastLane)).toBe(false)
          expect(overlaps(seatBox(spot), frontAisle)).toBe(false)
        }
        // Completed seats are inside the plate and off the stairwell, never in its hole.
        for (const seat of workerLoungeSeats) {
          expect(floorOf(seat.position)).toBe(3)
          expect(contains(workerFloor, seat.position)).toBe(true)
          expect(contains(WORKER_STAIRWELL, seat.position)).toBe(false)
        }
      }
    }
  })

  it('keeps the stock plate for nine overflow desks and twenty lounge seats, growing only in the right direction', () => {
    const base = createLayout(1, 0, 0, [1])
    for (const active of [1, 6, 9]) {
      for (const completed of [1, 6, 12, 16, 20]) {
        const layout = createLayout(1, active, completed, [1])
        expect(layout.workerFloor).toEqual(WORKER_FLOOR)
        expect(layout.camera).toEqual(base.camera)
        expect(controlsKey(layout)).toBe(controlsKey(base))
      }
    }
    // More than nine overflow desks adds rows behind: the plate grows back, not left or right.
    const moreWorkers = createLayout(1, 10, 0, [1])
    expect(moreWorkers.workerFloor.minZ).toBeLessThan(WORKER_FLOOR.minZ)
    expect(moreWorkers.workerFloor.minX).toBe(WORKER_FLOOR.minX)
    expect(moreWorkers.workerFloor.maxX).toBe(WORKER_FLOOR.maxX)
    // More than twenty completed workers adds a front group to the left: the plate grows left.
    const moreLounge = createLayout(1, 0, 21, [1])
    expect(moreLounge.workerFloor.minX).toBeLessThan(WORKER_FLOOR.minX)
    expect(moreLounge.workerFloor.maxX).toBe(WORKER_FLOOR.maxX)
    expect(moreLounge.workerFloor.minZ).toBe(WORKER_FLOOR.minZ)
    for (const grown of [createLayout(1, 30, 30, [1])]) {
      expect(grown.camera).toEqual(base.camera)
      expect(controlsKey(grown)).toBe(controlsKey(base))
      expect(grown.pan.minX).toBeLessThanOrEqual(grown.workerFloor.minX)
      expect(grown.pan.maxX).toBeGreaterThanOrEqual(grown.workerFloor.maxX)
      expect(grown.pan.minZ).toBeLessThanOrEqual(grown.workerFloor.minZ)
    }
  })

  it('labels completed child badges with a capitalised outcome on the amber completed tone', () => {
    expect(stationBadge(station({ stationType: 'child', state: 'Completed', room: 'Selesai', completionStatus: 'completed' }))).toEqual({ label: 'Completed', tone: 'unknown' })
    expect(stationBadge(station({ stationType: 'child', state: 'Completed', room: 'Selesai', completionStatus: 'interrupted' }))).toEqual({ label: 'Interrupted', tone: 'unknown' })
    expect(stationBadge(station({ stationType: 'child', state: 'Completed', room: 'Selesai', completionStatus: 'completed', privacy: 'locked' }))).toEqual({ label: 'Completed', tone: 'unknown' })
    expect(stationBadge(station({ state: 'Completed' }))).toEqual({ label: 'Completed', tone: 'unknown' })
    expect(stationBadge(station({ state: 'Working' }))).toEqual({ label: 'Working', tone: 'good' })
    expect(stationBadge(station({ state: 'Idle', room: 'Lounge' }))).toEqual({ label: 'Idle', tone: 'unknown' })
    expect(stationBadge(station({ state: 'Offline' }))).toEqual({ label: 'Offline', tone: 'muted' })
    expect(stationBadge(station({ state: 'Unknown', stale: true }))).toEqual({ label: 'Unknown · Stale', tone: 'unknown' })
  })
})