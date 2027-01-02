import { describe, expect, it } from 'vitest'
import { AISLE_Z, assignChildDesks, BUILDING, DESKS, ENTRANCE_X, GAME_DOOR, GAME_LANE_Z, GAME_ROOM, IDLE_ROUTE, IDLE_STOPS, IDLE_STOP_MS, LOUNGE_LANE_X, LOUNGE_SEATS, MEETING_DOOR_X, MEETING_ROOM_MIN_Z, PAN_BOUNDS, WORKER_DESK_AISLE_Z, WORKER_DESK_CAPACITY, WORKER_FRONT_LANE_Z, WORKER_FREE_DESKS, WORKER_LANDING_X, WORKER_LOUNGE_SEATS_CAPACITY, WORKER_LOUNGE_TABLE_SCALE, WORKER_PAGE_MS, WORKER_SIGNS, WORKER_SPINE_X, controlsKey, createLayout, idlePlan, meetingSeat, occupiedProfileDesks, SIDE_LANE_X, SIDEWALK_Z, clampTarget, idleStop, placementFor, stationBadge, visibleWorkerDeskSlots, walkPath, walkPath3, FLOOR_HEIGHT, FLOOR3_HEIGHT, STAIRS, STAIRS_L3, BALCONY, floorOf, floorElevation, trees, type Vec3 } from './office3d-layout.ts'

type Box = { minX: number; maxX: number; minZ: number; maxZ: number }
const WORKER_STAIRWELL: Box = { minX: STAIRS_L3.lowX - 0.2, maxX: STAIRS_L3.highX + 0.9, minZ: STAIRS.z - STAIRS.width / 2 - 0.2, maxZ: STAIRS.z + STAIRS.width / 2 + 0.2 }
const overlaps = (box: Box, other: Box) => box.minX < other.maxX && box.maxX > other.minX && box.minZ < other.maxZ && box.maxZ > other.minZ
const deskBox = ([x, , z]: Vec3, margin = 0): Box => ({ minX: x - 0.95 - margin, maxX: x + 0.95 + margin, minZ: z - 0.475 - margin, maxZ: z + 0.475 + margin })
const seatBox = ([x, , z]: Vec3, margin = 0): Box => ({ minX: x - 0.28 - margin, maxX: x + 0.28 + margin, minZ: z - 0.28 - margin, maxZ: z + 0.28 + margin })
type Layout = ReturnType<typeof createLayout>
const backClusters = (layout: Layout) => layout.workerLoungeClusters.filter(({ center: [, z] }) => z < -2)
const rightClusters = (layout: Layout) => layout.workerLoungeClusters.filter(({ center: [x, z] }) => x > 0 && z >= -2 && z <= 1)
const frontClusters = (layout: Layout) => layout.workerLoungeClusters.filter(({ center: [x, z] }) => z > 1 && x > 0)
const frontLeftClusters = (layout: Layout) => layout.workerLoungeClusters.filter(({ center: [x, z] }) => x < 0 && z > -2)
const clusterCount = (layout: Layout, zone: 'back' | 'right' | 'front' | 'frontLeft') => zone === 'back' ? backClusters(layout).length : zone === 'right' ? rightClusters(layout).length : zone === 'front' ? frontClusters(layout).length : frontLeftClusters(layout).length
const clusterForSeat = (layout: Layout, position: Vec3) => layout.workerLoungeClusters.find((cluster) => contains(cluster.bounds, position))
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
    expect(layout.workerDesks).toHaveLength(WORKER_FREE_DESKS)
    expect(layout.workerWorkSpots).toHaveLength(2)
    expect(placed[2].position).toEqual(layout.workerWorkSpots[0])
    expect(placed[3].position).toEqual(layout.workerWorkSpots[1])
    for (const [x, y, z] of layout.workerDesks) expect(floorOf([x, y, z])).toBe(3)
    for (let index = 0; index < 2; index += 1) expect(layout.workerWorkSpots[index]).toEqual(layout.workerDesks[index])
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
    expect(after.workerDesks).toHaveLength(WORKER_FREE_DESKS)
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

  it('13b keeps every visible active and completed worker on a unique seat and pages any overflow', () => {
    for (const profileCount of [1, 4, 6]) {
      for (const occupied of [[], [1], [1, 2, 3, 4, 5, 6].slice(0, profileCount)]) {
        for (const childCount of [1, 2, 11, 12, 13, 24, 25, 30]) {
          const freeDesks = profileCount - occupied.length
          const overflow = Math.max(0, childCount - freeDesks)
          const pages = Math.max(1, Math.ceil(overflow / WORKER_DESK_CAPACITY))
          for (let page = 0; page < pages; page += 1) {
            const layout = createLayout(profileCount, childCount, 24, occupied, [], page)
            const active = Array.from({ length: childCount }, (_, index) => placementFor(station({ id: `child:active:${index}`, stationType: 'child', seat: index + 1, state: 'Working', room: 'Workspace', roomPosition: 'child-desk' }), layout))
            const done = Array.from({ length: 24 }, (_, index) => placementFor(station({ id: `child:done:${index}`, stationType: 'child', seat: index + 1, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }), layout))
            const shownActive = active.filter((item) => !item.hidden)
            const shownDone = done.filter((item) => !item.hidden)
            expect(shownDone.length).toBeLessThanOrEqual(24)
            if (page === 0) expect(shownDone).toHaveLength(24)
            expect(new Set(shownActive.map((item) => item.position.join(','))).size).toBe(shownActive.length)
            expect(new Set(shownDone.map((item) => item.position.join(','))).size).toBe(shownDone.length)
            const all = [...shownActive, ...shownDone]
            expect(new Set(all.map((item) => item.position.join(','))).size).toBe(all.length)
            for (const [index, item] of active.entries()) {
              expect(item.seated).toBe(true)
              expect(floorOf(item.position)).toBe(index < freeDesks ? 1 : 3)
            }
            for (const item of done) expect(floorOf(item.position)).toBe(3)
            expect(layout.workerWorkSpots).toHaveLength(overflow)
            expect(layout.workerDesks).toHaveLength(WORKER_FREE_DESKS)
          }
          // Every overflow worker appears on exactly one page.
          const seen = new Set<number>()
          for (let page = 0; page < pages; page += 1) {
            const layout = createLayout(profileCount, childCount, 0, occupied, [], page)
            const active = Array.from({ length: childCount }, (_, index) => placementFor(station({ id: `a${index}`, stationType: 'child', seat: index + 1, state: 'Working', room: 'Workspace', roomPosition: 'child-desk' }), layout))
            active.forEach((item, index) => { if (!item.hidden && index >= freeDesks) seen.add(index) })
          }
          expect(seen.size).toBe(overflow)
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
    const layout = createLayout(1, 2, 26, [1])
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
    expect(layout.workerLoungeSeats.some(({ position }) => position[2] > 1.5)).toBe(true)
    expect(layout.workerLoungeSeats.some(({ position }) => position[2] < -2)).toBe(true)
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

  it('keeps the floor-3 plate inside the building footprint and never grows it for any count', () => {
    for (const profiles of [1, 3, 6, 12]) {
      const base = createLayout(profiles, 0, 0)
      for (const occupied of [[], [1]] as number[][]) {
        for (const active of [0, 1, 6, 9, 24, 40]) {
          for (const completed of [0, 1, 20, 26, 32, 40, 60]) {
            const layout = createLayout(profiles, active, completed, occupied)
            expect(layout.workerFloor).toEqual(layout.building)
            expect(layout.workerFloor.minX).toBeGreaterThanOrEqual(layout.building.minX)
            expect(layout.workerFloor.maxX).toBeLessThanOrEqual(layout.building.maxX)
            expect(layout.workerFloor.minZ).toBeGreaterThanOrEqual(layout.building.minZ)
            expect(layout.workerFloor.maxZ).toBeLessThanOrEqual(layout.building.maxZ)
            expect(layout.workerFloor).toEqual(base.workerFloor)
            expect(layout.camera).toEqual(base.camera)
            expect(controlsKey(layout)).toBe(controlsKey(base))
          }
        }
      }
    }
  })

  it('furnishes six workstations in a 3 x 2 block inside the building, used first by active overflow', () => {
    expect(WORKER_FREE_DESKS).toBe(6)
    expect(WORKER_DESK_CAPACITY).toBe(6)
    const empty = createLayout(3, 0, 0)
    expect(empty.workerDesks).toHaveLength(6)
    expect(empty.workerWorkSpots).toHaveLength(0)
    expect([...new Set(empty.workerDesks.map(([x]) => x))].sort((a, b) => a - b)).toHaveLength(3)
    expect([...new Set(empty.workerDesks.map(([, , z]) => z))].sort((a, b) => a - b)).toHaveLength(2)
    for (const [x, y, z] of empty.workerDesks) {
      expect(y).toBe(FLOOR3_HEIGHT)
      expect(x).toBeGreaterThanOrEqual(empty.workerFloor.minX + 0.19)
      expect(x).toBeLessThanOrEqual(empty.workerFloor.maxX - 0.19)
      expect(z).toBeGreaterThanOrEqual(empty.workerFloor.minZ + 0.19)
      expect(z).toBeLessThanOrEqual(empty.workerFloor.maxZ - 0.19)
      expect(overlaps(deskBox([x, y, z]), WORKER_STAIRWELL)).toBe(false)
    }
    // Active overflow fills the six workstations first, in stable order, with no second reserved block.
    for (const overflow of [1, 2, 5, 6]) {
      const layout = createLayout(3, overflow, 0, [1, 2, 3])
      expect(layout.workerDesks).toHaveLength(6)
      expect(layout.workerWorkSpots).toHaveLength(overflow)
      for (let index = 0; index < overflow; index += 1) {
        expect(layout.workerWorkSpots[index]).toEqual(layout.workerDesks[index])
      }
      const before = createLayout(3, Math.max(0, overflow - 1), 0, [1, 2, 3])
      expect(layout.workerWorkSpots.slice(0, overflow - 1)).toEqual(before.workerWorkSpots)
      expect(layout.workerDesks).toEqual(before.workerDesks)
    }
    // A seventh overflow worker reuses the six workstations by paging instead of adding desks.
    const seven = createLayout(3, 7, 0, [1, 2, 3])
    expect(seven.workerDesks).toHaveLength(6)
    expect(seven.workerWorkSpots).toHaveLength(7)
    expect(seven.workerDeskPages).toBe(2)
  })

  it('seats 26 finished workers across ten lounge groups including the front-left seating, spread over front, right and back', () => {
    const layout = createLayout(3, 0, 26)
    const floor = layout.workerFloor
    expect(layout.workerLoungeSeats).toHaveLength(26)
    expect(layout.workerLoungeClusters).toHaveLength(10)
    expect(layout.workerLoungeSeats.every((seat) => !seat.hidden)).toBe(true)
    const positions = layout.workerLoungeSeats.map((seat) => seat.position)
    expect(new Set(positions.map((position) => position.join(','))).size).toBe(26)
    for (const seat of layout.workerLoungeSeats) {
      expect(seat.position[1]).toBe(FLOOR3_HEIGHT)
      expect(floorOf(seat.position)).toBe(3)
      expect(seat.seated).toBe(true)
      expect(seat.pose).toBeUndefined()
      expect(contains(floor, seat.position)).toBe(true)
      expect(contains(WORKER_STAIRWELL, seat.position)).toBe(false)
      const cluster = clusterForSeat(layout, seat.position)
      expect(cluster).toBeDefined()
      if (!cluster!.nobar) {
        const [cx, cz] = cluster!.center
        const dx = cx - seat.position[0]
        const dz = cz - seat.position[2]
        const distance = Math.hypot(dx, dz)
        expect(distance).toBeGreaterThanOrEqual(0.8)
        expect(distance).toBeLessThanOrEqual(1.25)
        expect((Math.sin(seat.facing) * dx + Math.cos(seat.facing) * dz) / distance).toBeGreaterThan(0.85)
      }
    }
    // Ten groups: four along the back wall, three down the right side, one at the front right and
    // the two former nook groups at the front left, now real Selesai seating.
    expect(clusterCount(layout, 'back')).toBe(4)
    expect(clusterCount(layout, 'right')).toBe(3)
    expect(clusterCount(layout, 'front')).toBe(1)
    expect(clusterCount(layout, 'frontLeft')).toBe(2)
    expect('workerNookClusters' in layout).toBe(false)
    const frontLeftCenters = frontLeftClusters(layout).map(({ center }) => `${center[0].toFixed(1)},${center[1].toFixed(1)}`).sort()
    expect(frontLeftCenters).toEqual(['-4.7,2.3', '-7.8,2.3'])
    for (const cluster of layout.workerLoungeClusters) expect(covers(floor, cluster.bounds)).toBe(true)
    // Every lounge group fits the plate with a margin.
    for (const cluster of layout.workerLoungeClusters) {
      expect(cluster.bounds.minX).toBeGreaterThanOrEqual(floor.minX + 0.19)
      expect(cluster.bounds.maxX).toBeLessThanOrEqual(floor.maxX - 0.19)
      expect(cluster.bounds.minZ).toBeGreaterThanOrEqual(floor.minZ + 0.19)
      expect(cluster.bounds.maxZ).toBeLessThanOrEqual(floor.maxZ - 0.19)
      expect(overlaps(cluster.bounds, WORKER_STAIRWELL)).toBe(false)
    }
    // Front-left seating is occupied at 26 finished: every group has workers, including both
    // front-left clusters and the back row.
    for (const cluster of layout.workerLoungeClusters) {
      expect(layout.workerLoungeSeats.filter((seat) => contains(cluster.bounds, seat.position)).length).toBeGreaterThanOrEqual(2)
    }
    for (const group of frontLeftClusters(layout)) {
      const sofa = group.seats.filter(seat => seat.kind === 'sofa')
      expect(sofa).toHaveLength(2)
      for (const seat of sofa) expect(positions).toContainEqual(seat.position)
    }
    expect(layout.workerLoungeSeats.some((seat) => seat.position[2] < -2)).toBe(true)
    // No finished worker shares a spot with a shared-table chair.
    for (const seat of layout.workerLoungeSeats) {
      for (const point of layout.workerDesks) {
        expect(Math.hypot(seat.position[0] - point[0], seat.position[2] - point[2])).toBeGreaterThan(0.5)
      }
    }
  })

  it('furnishes ten fixed groups of four, keeps seats in place, and never moves the plate', () => {
    for (const completed of [0, 1, 4, 12, 20, 26, 32, 40, 60]) {
      expect(createLayout(3, 0, completed).workerLoungeClusters).toHaveLength(10)
    }
    const base = createLayout(3, 0, 20)
    for (const completed of [21, 24, 26, 32, 40]) {
      const grown = createLayout(3, 0, completed)
      expect(grown.workerLoungeClusters).toEqual(base.workerLoungeClusters)
      for (let index = 0; index < 20; index += 1) expect(grown.workerLoungeSeats[index]).toEqual(base.workerLoungeSeats[index])
      expect(grown.workerFloor).toEqual(base.workerFloor)
      expect(grown.camera).toEqual(base.camera)
    }
    for (const completed of [1, 2, 9, 20, 26, 32, 40, 41, 42]) {
      const layout = createLayout(3, 0, completed)
      const seats = layout.workerLoungeSeats
      expect(seats).toHaveLength(completed)
      expect(seats.every((seat) => !seat.hidden)).toBe(true)
      expect(new Set(seats.map((seat) => seat.position.join(','))).size).toBe(completed)
    }
  })

  it('seats six Nobar beanbags in three staggered rows of two facing the TV without a central table', () => {
    const layout = createLayout(3, 0, 42)
    const nobar = layout.workerLoungeClusters[layout.workerNobar.clusterIndex]
    expect(nobar.nobar).toBe(true)
    expect(nobar.table).toBe('none')
    expect(nobar.seats).toHaveLength(6)
    expect(nobar.seats.every((seat) => seat.kind === 'beanbag')).toBe(true)
    const rows = new Map<number, typeof nobar.seats>()
    for (const seat of nobar.seats) {
      const row = Math.round(seat.position[0] * 100) / 100
      rows.set(row, [...(rows.get(row) ?? []), seat])
    }
    expect(rows.size).toBe(3)
    expect([...rows.values()].map(row => row.length)).toEqual([2, 2, 2])
    const centers = [...rows.values()].map(row => {
      const [a, b] = row.map(seat => seat.position[2]).sort((a, b) => a - b)
      expect(b - a).toBeGreaterThanOrEqual(0.95)
      expect(a).toBeLessThan(layout.workerNobar.tv[2])
      expect(b).toBeGreaterThan(layout.workerNobar.tv[2])
      return (a + b) / 2
    })
    expect(centers[0]).toBeCloseTo(centers[2])
    expect(Math.abs(centers[1] - centers[0])).toBeGreaterThanOrEqual(0.3)
    expect(nobar.bounds.minX - WORKER_LANDING_X).toBeGreaterThanOrEqual(0.75)
    expect(nobar.bounds.maxX).toBeLessThan(layout.workerNobar.snackTable[0] - 0.22)
    for (const seat of nobar.seats) {
      const dx = layout.workerNobar.tv[0] - seat.position[0]
      const dz = layout.workerNobar.tv[2] - seat.position[2]
      expect((Math.sin(seat.facing) * dx + Math.cos(seat.facing) * dz) / Math.hypot(dx, dz)).toBeGreaterThan(0.99)
    }
    const [front, middle, back] = [...rows.keys()]
    expect(front).toBeGreaterThan(middle)
    expect(middle).toBeGreaterThan(back)
    expect(layout.workerLoungeSeats.slice(0, 6).map(({ position }) => position[0])).toEqual(nobar.seats.map(seat => seat.position[0]))
    expect(Math.abs(front - layout.workerNobar.tv[0])).toBeLessThan(1.5)
    const all = layout.workerLoungeClusters.flatMap((cluster) => cluster.seats)
    expect(all).toHaveLength(42)
    expect(all.filter((seat) => seat.kind === 'beanbag')).toHaveLength(20)
    expect(new Set(all.map((seat) => seat.position.join(','))).size).toBe(42)
    expect(layout.workerLoungeSeats.every((seat) => !seat.hidden)).toBe(true)
    expect(new Set(layout.workerLoungeSeats.map((seat) => seat.position.join(','))).size).toBe(42)
  })

  it('reaches each Nobar pair from the landing without walking through other viewers', () => {
    const layout = createLayout(3, 0, 6)
    const landing: Vec3 = [WORKER_LANDING_X, FLOOR3_HEIGHT, STAIRS.z]
    for (const { position } of layout.workerLoungeSeats) {
      const route = [landing, ...walkPath3(landing, position, layout)]
      for (const [i, [x, , z]] of route.slice(1).entries()) {
        const [x0, , z0] = route[i]
        expect(x).toBeGreaterThanOrEqual(WORKER_LANDING_X)
        expect(x === x0 || z === z0).toBe(true)
        for (const other of layout.workerLoungeSeats) {
          if (other.position === position) continue
          const [sx, , sz] = other.position
          const dx = Math.max(0, Math.min(x0, x) - sx, sx - Math.max(x0, x))
          const dz = Math.max(0, Math.min(z0, z) - sz, sz - Math.max(z0, z))
          expect(Math.hypot(dx, dz)).toBeGreaterThan(0.7)
        }
      }
    }
  })

  it('fills Nobar, then seats facing the starting camera, then rear-facing seats on every page', () => {
    for (const count of [1, 5, 6, 7, 24, 25, 26, 40, 41, 42, 43, 48, 49, 84, 85]) {
      const layout = createLayout(3, 0, count)
      const { target, offset } = layout.camera
      const [x, , z] = target.map((v, i) => v + offset[i])
      const tvSeats = layout.workerLoungeClusters[layout.workerNobar.clusterIndex].seats
      const priorities = layout.workerLoungeSeats.map(({ position, facing }) => {
        if (tvSeats.some(s => s.position[0] === position[0] && s.position[2] === position[2])) return 0
        const towardCamera = Math.sin(facing) * (x - position[0]) + Math.cos(facing) * (z - position[2])
        return towardCamera > 0 ? 1 : 2
      })
      for (let i = 0; i < priorities.length; i += 42) {
        const page = priorities.slice(i, i + 42)
        expect(page.filter(p => p === 0)).toHaveLength(Math.min(6, page.length))
        expect(page).toEqual([...page].sort())
        if (page.length === 42) expect(new Set(page)).toEqual(new Set([0, 1, 2]))
      }
    }
  })

  it('spreads the first camera-facing seats over different groups and repeats the order on page two', () => {
    const layout = createLayout(3, 0, 84)
    const groups = layout.workerLoungeSeats.slice(6, 15).map(seat => clusterForSeat(layout, seat.position))
    expect(new Set(groups).size).toBe(9)
    const spots = layout.workerLoungeSeats.map(s => s.position)
    expect(spots.slice(42)).toEqual(spots.slice(0, 42))
  })

  it('pages very large crowds deterministically through the bounded seats and desks, with every worker reachable and counts correct', () => {
    expect(WORKER_LOUNGE_SEATS_CAPACITY).toBe(42)
    expect(WORKER_PAGE_MS).toBeGreaterThan(0)
    for (const completed of [41, 42, 43, 60, 80, 84, 85]) {
      const pages = Math.ceil(completed / WORKER_LOUNGE_SEATS_CAPACITY)
      const seen = new Set<number>()
      for (let page = 0; page < pages; page += 1) {
        const layout = createLayout(3, 0, completed, [], [], 0, page)
        expect(layout.workerLoungePage).toBe(page)
        expect(layout.workerLoungePages).toBe(pages)
        expect(layout.workerDeskPage).toBe(0)
        expect(layout.workerDeskPages).toBe(1)
        expect(layout.workerLoungeSeats).toHaveLength(completed)
        const visible = layout.workerLoungeSeats.filter((seat) => !seat.hidden)
        expect(visible.length).toBeLessThanOrEqual(WORKER_LOUNGE_SEATS_CAPACITY)
        expect(new Set(visible.map((seat) => seat.position.join(','))).size).toBe(visible.length)
        for (const seat of visible) expect(contains(layout.workerFloor, seat.position)).toBe(true)
        layout.workerLoungeSeats.forEach((seat, index) => { if (!seat.hidden) seen.add(index) })
        // placementFor agrees with the layout's hidden flags and the floor count still sees everyone.
        const placed = Array.from({ length: completed }, (_, index) => placementFor(station({ id: `done${index}`, stationType: 'child', seat: index + 1, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }), layout))
        expect(placed.filter((item) => item.hidden).length).toBe(completed - visible.length)
        expect(placed.every((item) => floorOf(item.position) === 3)).toBe(true)
        expect(placed.map((item) => item.position.join(',')).sort()).toEqual(layout.workerLoungeSeats.map((seat) => seat.position.join(',')).sort())
      }
      expect(seen.size).toBe(completed)
      // Deterministic: the same page always yields the same layout.
      expect(createLayout(3, 0, completed, [], [], 0, 1).workerLoungeSeats).toEqual(createLayout(3, 0, completed, [], [], 0, 1).workerLoungeSeats)
      expect(createLayout(3, 0, completed, [], [], 0, 999).workerLoungePage).toBe((999) % pages)
    }
    // Active overflow beyond the six workstations pages the same way.
    for (const active of [7, 12]) {
      const pages = Math.ceil(active / WORKER_DESK_CAPACITY)
      const seen = new Set<number>()
      for (let page = 0; page < pages; page += 1) {
        const layout = createLayout(3, active, 0, [1, 2, 3], [], page)
        expect(layout.workerDeskPages).toBe(pages)
        expect(layout.workerDeskPage).toBe(page)
        const placed = Array.from({ length: active }, (_, index) => placementFor(station({ id: `active${index}`, stationType: 'child', seat: index + 1, state: 'Working', room: 'Workspace', roomPosition: 'child-desk' }), layout))
        const visible = placed.filter((item) => !item.hidden)
        expect(visible).toHaveLength(Math.min(WORKER_DESK_CAPACITY, active - page * WORKER_DESK_CAPACITY))
        expect(new Set(visible.map((item) => item.position.join(','))).size).toBe(visible.length)
        expect(placed.every((item) => floorOf(item.position) === 3 && item.seated)).toBe(true)
        placed.forEach((item, index) => { if (!item.hidden) seen.add(index) })
      }
      expect(seen.size).toBe(active)
    }
  })

  it('rotates active overflow and completed Selesai cohorts on independent pages so neither hides the other', () => {
    const activeStations = (count: number) => Array.from({ length: count }, (_, index) => station({ id: `active${index}`, stationType: 'child', seat: index + 1, state: 'Working', room: 'Workspace', roomPosition: 'child-desk' }))
    const doneStations = (count: number) => Array.from({ length: count }, (_, index) => station({ id: `done${index}`, stationType: 'child', seat: index + 1, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }))
    // Seven active overflow workers page over two desk pages while 26 finished workers all stay visible.
    for (const deskPage of [0, 1]) {
      const layout = createLayout(3, 7, 26, [1, 2, 3], [], deskPage, 0)
      expect(layout.workerDeskPages).toBe(2)
      expect(layout.workerLoungePages).toBe(1)
      expect(layout.workerDeskPage).toBe(deskPage)
      expect(layout.workerLoungePage).toBe(0)
      const active = activeStations(7).map((item) => placementFor(item, layout))
      const done = doneStations(26).map((item) => placementFor(item, layout))
      expect(active.filter((item) => !item.hidden)).toHaveLength(deskPage === 0 ? 6 : 1)
      expect(done.every((item) => !item.hidden)).toBe(true)
      expect(done.filter((item) => floorOf(item.position) === 3)).toHaveLength(26)
    }
    // Once finished workers page (45 across two lounge pages), the active cohort stays on its page.
    for (const loungePage of [0, 1]) {
      const layout = createLayout(3, 7, 45, [1, 2, 3], [], 1, loungePage)
      expect(layout.workerDeskPage).toBe(1)
      expect(layout.workerLoungePages).toBe(2)
      expect(layout.workerLoungePage).toBe(loungePage)
      const active = activeStations(7).map((item) => placementFor(item, layout))
      const done = doneStations(45).map((item) => placementFor(item, layout))
      expect(active.filter((item) => !item.hidden)).toHaveLength(1)
      expect(done.filter((item) => !item.hidden)).toHaveLength(loungePage === 0 ? 42 : 3)
      expect(done.filter((item) => floorOf(item.position) === 3)).toHaveLength(45)
    }
  })

  it('seats everyone around their own table, upright and facing it, with varied informal furniture', () => {
    const layout = createLayout(3, 0, 20)
    const clusters = layout.workerLoungeClusters
    expect(clusters).toHaveLength(10)
    expect(new Set(clusters.filter((cluster) => !cluster.nobar).map((cluster) => cluster.table))).toEqual(new Set(['coffee', 'low']))
    expect(clusters.find((cluster) => cluster.nobar)!.table).toBe('none')
    expect(clusters.some((cluster) => cluster.sofa)).toBe(true)
    expect(new Set(clusters.flatMap((cluster) => cluster.seats.map((seat) => seat.kind)))).toEqual(new Set(['sofa', 'armchair', 'beanbag']))
    const sofaRotations = new Set(clusters.filter((cluster) => cluster.sofa).map((cluster) => Math.round(cluster.sofa!.rotation * 100) / 100))
    expect(sofaRotations.size).toBeGreaterThanOrEqual(2)
    const footprints = new Set(clusters.map((cluster) => `${(cluster.bounds.maxX - cluster.bounds.minX).toFixed(2)}x${(cluster.bounds.maxZ - cluster.bounds.minZ).toFixed(2)}`))
    expect(footprints.size).toBeGreaterThanOrEqual(3)
    for (const cluster of clusters) {
      expect(cluster.seats).toHaveLength(cluster.nobar ? 6 : 4)
      const [cx, cz] = cluster.center
      for (const seat of cluster.seats) {
        const [sx, sy, sz] = seat.position
        expect(sy).toBe(FLOOR3_HEIGHT)
        const dx = cx - sx
        const dz = cz - sz
        if (cluster.nobar) {
          const tv = layout.workerNobar.tv
          const tx = tv[0] - sx
          const tz = tv[2] - sz
          expect((Math.sin(seat.facing) * tx + Math.cos(seat.facing) * tz) / Math.hypot(tx, tz)).toBeGreaterThan(0.99)
        } else {
          const distance = Math.hypot(dx, dz)
          expect(distance).toBeGreaterThanOrEqual(0.8)
          expect(distance).toBeLessThanOrEqual(1.25)
          const alignment = (Math.sin(seat.facing) * dx + Math.cos(seat.facing) * dz) / distance
          expect(alignment).toBeGreaterThan(0.85)
        }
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
          expect(Math.hypot(dx, dz)).toBeCloseTo(0.5, 5)
          expect(Math.abs(Math.sin(seat.facing) * dx + Math.cos(seat.facing) * dz)).toBeLessThan(1e-6)
        }
      } else expect(cluster.sofa).toBeUndefined()
    }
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
    for (const completed of [20, 26, 30, 40]) {
      const layout = createLayout(3, 0, completed)
      for (const cluster of layout.workerLoungeClusters) {
        const table: OrientedBox | undefined = cluster.table === 'none' ? undefined : {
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
        for (const seat of seating) if (table) expect(orientedClearance(table, seat)).toBeGreaterThan(0.05)
        for (let a = 0; a < seating.length; a += 1) {
          for (let b = a + 1; b < seating.length; b += 1) {
            expect(orientedClearance(seating[a], seating[b])).toBeGreaterThan(0.05)
          }
        }
        // The cluster bounds contain every real prop footprint.
        if (table) {
          const tableBox = { minX: cluster.center[0] - table.halfX, maxX: cluster.center[0] + table.halfX, minZ: cluster.center[1] - table.halfZ, maxZ: cluster.center[1] + table.halfZ }
          expect(covers(cluster.bounds, tableBox)).toBe(true)
        }
        for (const seat of seating) {
          const c = Math.abs(Math.cos(seat.rotation))
          const s = Math.abs(Math.sin(seat.rotation))
          const ex = seat.halfX * c + seat.halfZ * s
          const ez = seat.halfX * s + seat.halfZ * c
          expect(covers(cluster.bounds, { minX: seat.x - ex, maxX: seat.x + ex, minZ: seat.z - ez, maxZ: seat.z + ez })).toBe(true)
        }
      }
    }
  })

  it('leaves the lounge on the continuous wood floor and mounts WORKER and SELESAI signs on the back wall with a clear gap behind SELESAI', () => {
    const layout = createLayout(3, 0, 26)
    const { workerLoungeClusters: clusters, workerFloor: floor } = layout
    expect('workerLoungeRugs' in layout).toBe(false)
    for (const cluster of clusters) {
      expect(cluster.bounds.minX).toBeGreaterThanOrEqual(floor.minX + 0.19)
      expect(cluster.bounds.maxX).toBeLessThanOrEqual(floor.maxX - 0.19)
      expect(cluster.bounds.minZ).toBeGreaterThanOrEqual(floor.minZ + 0.19)
      expect(cluster.bounds.maxZ).toBeLessThanOrEqual(floor.maxZ - 0.19)
      expect(overlaps(cluster.bounds, WORKER_STAIRWELL)).toBe(false)
    }
    for (const seat of layout.workerLoungeSeats) {
      expect(floorOf(seat.position)).toBe(3)
      expect(contains(floor, seat.position)).toBe(true)
      expect(contains(WORKER_STAIRWELL, seat.position)).toBe(false)
    }
    // Signs: the floor name and SELESAI hang flat and vertical on the back wall, above their zones.
    expect(`${WORKER_SIGNS.subtitle} ${WORKER_SIGNS.title}`).toBe('RUANG WORKER')
    expect(WORKER_SIGNS.lounge).toBe('SELESAI')
    expect(layout.workerSigns.map((sign) => sign.text)).toEqual(['WORKER', 'SELESAI'])
    const [title, lounge] = layout.workerSigns
    for (const sign of layout.workerSigns) {
      expect(sign.wall).toBe('back')
      expect(sign.rotation).toBe(0)
      expect(sign.z).toBeCloseTo(floor.minZ + 0.14, 5)
      expect(sign.z).toBeGreaterThan(floor.minZ + 0.125)
      expect(sign.y + sign.height / 2).toBeLessThanOrEqual(2.6)
      expect(sign.y - sign.height / 2).toBeGreaterThan(1.3)
      expect(sign.x - sign.width / 2).toBeGreaterThan(floor.minX + 0.125)
      expect(sign.x + sign.width / 2).toBeLessThan(floor.maxX - 0.125)
    }
    const deskCenter = (Math.min(...layout.workerDesks.map(([x]) => x)) + Math.max(...layout.workerDesks.map(([x]) => x))) / 2
    expect(title.x).toBeCloseTo(deskCenter, 5)
    // SELESAI sits in the widest gap between the back-row groups, with no finished worker seated
    // directly behind it.
    const back = [...backClusters(layout)].sort((a, b) => a.center[0] - b.center[0])
    const gaps = back.slice(1).map((cluster, index) => ({ left: back[index].bounds.maxX, right: cluster.bounds.minX }))
    const widest = gaps.reduce((best, gap) => gap.right - gap.left > best.right - best.left ? gap : best)
    expect(lounge.x).toBeCloseTo((widest.left + widest.right) / 2, 5)
    expect(lounge.x - lounge.width / 2).toBeLessThan(widest.right)
    expect(lounge.x + lounge.width / 2).toBeGreaterThan(widest.left)
    for (const seat of layout.workerLoungeSeats) {
      if (seat.position[2] < -2) {
        expect(seat.position[0] < lounge.x - lounge.width / 2 || seat.position[0] > lounge.x + lounge.width / 2).toBe(true)
      }
    }
    expect(title.x + title.width / 2).toBeLessThan(lounge.x - lounge.width / 2)
    // Signs move with the building, staying inside it for a wider crew.
    for (const profiles of [1, 6, 12]) {
      const wide = createLayout(profiles, 0, 26)
      for (const sign of wide.workerSigns) {
        expect(sign.z).toBeCloseTo(wide.workerFloor.minZ + 0.14, 5)
        expect(sign.x - sign.width / 2).toBeGreaterThan(wide.workerFloor.minX + 0.125)
        expect(sign.x + sign.width / 2).toBeLessThan(wide.workerFloor.maxX - 0.125)
      }
    }
  })

  it('keeps desks, groups, stairs, lamps and the clear lanes collision-free for 1..60 workers', () => {
    for (const active of [0, 1, 6, 7, 12, 30]) {
      for (const completed of [0, 1, 5, 12, 20, 26, 28, 32, 33, 40, 60]) {
        const layout = createLayout(3, active, completed, [1, 2, 3])
        const { workerFloor: floor, workerDesks, workerWorkSpots, workerLoungeClusters, workerLoungeSeats, pan } = layout
        const crossAisle: Box = { minX: floor.minX + 0.2, maxX: 0.65, minZ: WORKER_DESK_AISLE_Z - 0.7, maxZ: WORKER_DESK_AISLE_Z + 0.95 }
        const spine: Box = { minX: WORKER_SPINE_X - 0.3, maxX: WORKER_SPINE_X + 0.3, minZ: -1, maxZ: 2.6 }
        // The cross aisle turns at the stair landing. The Nobar aisle continues between the pairs.
        const frontLane: Box = { minX: WORKER_SPINE_X, maxX: WORKER_LANDING_X + 0.75, minZ: WORKER_FRONT_LANE_Z - 0.6, maxZ: WORKER_FRONT_LANE_Z + 0.6 }
        const landingLane: Box = { minX: WORKER_LANDING_X - 0.3, maxX: WORKER_LANDING_X + 0.75, minZ: WORKER_FRONT_LANE_Z - 0.6, maxZ: floor.maxZ - 0.2 }
        const tableBox: Box = { minX: layout.workerTable.x1, maxX: layout.workerTable.x2, minZ: layout.workerTable.z - layout.workerTable.depth / 2, maxZ: layout.workerTable.z + layout.workerTable.depth / 2 }
        const furniture: Box[] = [
          tableBox,
          ...workerDesks.map((slot) => seatBox(slot)),
          ...workerWorkSpots.map((spot) => seatBox(spot)),
          ...workerLoungeClusters.map((cluster) => cluster.bounds),
          layout.workerGarden,
          deskBox(layout.workerLamp),
          seatBox(layout.workerPlant, 0.05),
        ]
        for (const box of furniture) {
          expect(box.minX).toBeGreaterThanOrEqual(floor.minX + 0.19)
          expect(box.maxX).toBeLessThanOrEqual(floor.maxX - 0.19)
          expect(box.minZ).toBeGreaterThanOrEqual(floor.minZ + 0.19)
          expect(box.maxZ).toBeLessThanOrEqual(floor.maxZ - 0.19)
          expect(overlaps(box, WORKER_STAIRWELL)).toBe(false)
        }
        // Every desk and chair is pannable.
        for (const point of [...workerDesks, ...workerWorkSpots, layout.workerLamp, layout.workerPlant]) {
          expect(point[1]).toBe(FLOOR3_HEIGHT)
          expect(floorOf(point)).toBe(3)
          expect(point[0]).toBeGreaterThanOrEqual(pan.minX)
          expect(point[0]).toBeLessThanOrEqual(pan.maxX)
          expect(point[2]).toBeGreaterThanOrEqual(pan.minZ)
          expect(point[2]).toBeLessThanOrEqual(pan.maxZ)
          expect(contains(floor, point)).toBe(true)
        }
        // One shared long table; overflow chairs belong to their own slot.
        expect(workerDesks).toHaveLength(6)
        expect(workerDesks).toEqual(layout.workerTable.slots.map((slot) => slot.position))
        for (const [sx, , sz] of workerWorkSpots) {
          expect(workerDesks.some(([cx, , cz]) => Math.abs(cx - sx) < 1e-9 && Math.abs(cz - sz) < 1e-9)).toBe(true)
        }
        expect(overlaps(tableBox, WORKER_STAIRWELL)).toBe(false)
        for (const slot of workerDesks) {
          expect(overlaps(seatBox(slot), tableBox)).toBe(false)
          for (const cluster of workerLoungeClusters) expect(overlaps(seatBox(slot, 0.3), cluster.bounds)).toBe(false)
        }
        for (const cluster of workerLoungeClusters) expect(overlaps(tableBox, cluster.bounds)).toBe(false)
        for (const spot of workerWorkSpots) {
          for (const cluster of workerLoungeClusters) expect(overlaps(seatBox(spot, 0.3), cluster.bounds)).toBe(false)
          expect(overlaps(seatBox(spot), WORKER_STAIRWELL)).toBe(false)
        }
        for (const box of workerLoungeClusters.map((cluster) => cluster.bounds)) {
          for (const lane of [crossAisle, spine, frontLane, landingLane]) expect(overlaps(box, lane)).toBe(false)
        }
        for (const desk of workerDesks) {
          for (const lane of [crossAisle, spine, frontLane, landingLane]) expect(overlaps(seatBox(desk), lane)).toBe(false)
        }
        for (const lane of [crossAisle, spine, frontLane, landingLane]) {
          expect(overlaps(tableBox, lane)).toBe(false)
          expect(overlaps(layout.workerGarden, lane)).toBe(false)
        }
        for (const spot of workerWorkSpots) {
          for (const lane of [crossAisle, spine, frontLane, landingLane]) expect(overlaps(seatBox(spot), lane)).toBe(false)
        }
        for (const point of [layout.workerLamp, layout.workerPlant]) {
          for (const cluster of workerLoungeClusters) expect(overlaps(seatBox(point, 0.05), cluster.bounds)).toBe(false)
          for (const desk of workerDesks) expect(overlaps(seatBox(point, 0.05), deskBox(desk))).toBe(false)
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
        for (const seat of workerLoungeSeats.filter((item) => !item.hidden)) {
          expect(floorOf(seat.position)).toBe(3)
          expect(contains(floor, seat.position)).toBe(true)
          expect(contains(WORKER_STAIRWELL, seat.position)).toBe(false)
          expect(contains(clusterForSeat(layout, seat.position)!.bounds, seat.position)).toBe(true)
        }
      }
    }
  })

  it('furnishes one shared long table with three opposing chairs per side facing inward and a laptop per seat', () => {
    const layout = createLayout(3, 0, 0)
    const table = layout.workerTable
    const floor = layout.workerFloor
    expect(table.slots).toHaveLength(6)
    expect(table.depth).toBeGreaterThan(0.9)
    expect(table.x1).toBeGreaterThanOrEqual(floor.minX + 0.19)
    expect(table.x2).toBeLessThanOrEqual(floor.maxX - 0.19)
    expect(table.z - table.depth / 2).toBeGreaterThanOrEqual(floor.minZ + 0.19)
    expect(table.z + table.depth / 2).toBeLessThanOrEqual(floor.maxZ - 0.19)
    const north = table.slots.filter((slot) => slot.position[2] < table.z)
    const south = table.slots.filter((slot) => slot.position[2] > table.z)
    expect(north).toHaveLength(3)
    expect(south).toHaveLength(3)
    expect(new Set(north.map((slot) => slot.position[0])).size).toBe(3)
    expect(new Set(south.map((slot) => slot.position[0])).size).toBe(3)
    for (const slot of table.slots) {
      const [x, y, z] = slot.position
      expect(y).toBe(FLOOR3_HEIGHT)
      expect(Array.from(new Set(south.map((item) => item.position[0]))).sort()).toEqual(Array.from(new Set(north.map((item) => item.position[0]))).sort())
      const side = z < table.z ? -1 : 1
      expect(slot.side).toBe(side)
      expect(slot.facing).toBe(side < 0 ? 0 : Math.PI)
      const dz = table.z - z
      expect((Math.sin(slot.facing) * 0 + Math.cos(slot.facing) * dz) / Math.abs(dz)).toBeGreaterThan(0.99)
      expect(slot.laptop[0]).toBeCloseTo(x, 5)
      expect(slot.laptop[1]).toBeCloseTo(FLOOR3_HEIGHT + 0.79, 5)
      expect(slot.laptop[2]).toBeCloseTo(table.z + side * 0.33, 5)
      expect(slot.laptop[2]).toBeGreaterThan(table.z - table.depth / 2)
      expect(slot.laptop[2]).toBeLessThan(table.z + table.depth / 2)
      expect(slot.laptopFacing).toBe(slot.facing)
    }
    const tableBox: Box = { minX: table.x1, maxX: table.x2, minZ: table.z - table.depth / 2, maxZ: table.z + table.depth / 2 }
    expect(overlaps(tableBox, WORKER_STAIRWELL)).toBe(false)
    for (const slot of table.slots) expect(overlaps(seatBox(slot.position), tableBox)).toBe(false)
    for (const cluster of layout.workerLoungeClusters) expect(overlaps(tableBox, cluster.bounds)).toBe(false)
    expect(layout.workerWorkSpots).toHaveLength(0)
  })

  it('lights each shared-table laptop only for the visible worker on the current page', () => {
    const stations = Array.from({ length: 7 }, (_, index) => station({ id: `active${index}`, stationType: 'child', seat: index + 1, state: 'Working', room: 'Workspace', roomPosition: 'child-desk' }))
    const page0 = createLayout(3, 7, 0, [1, 2, 3], [], 0)
    const page1 = createLayout(3, 7, 0, [1, 2, 3], [], 1)
    expect(visibleWorkerDeskSlots(stations, page0)).toEqual([0, 1, 2, 3, 4, 5])
    expect(visibleWorkerDeskSlots(stations, page1)).toEqual([0])
    const working = stations.map((item, index) => ({ ...item, state: index === 6 ? 'Reviewing' as const : item.state }))
    expect(visibleWorkerDeskSlots(working, page1)).toEqual([0])
    expect(visibleWorkerDeskSlots([], page0)).toEqual([])
  })

  it('keeps the two front-left sofas in place and gives every other long sofa a solid wall behind it', () => {
    const layout = createLayout(3, 0, 26)
    const floor = layout.workerFloor
    const left = layout.workerLoungeClusters.filter((cluster) => cluster.center[0] < -3 && cluster.center[1] > 1).sort((a, b) => a.center[0] - b.center[0])
    expect(left).toHaveLength(2)
    expect(left.map((cluster) => cluster.center[0].toFixed(1))).toEqual(['-7.8', '-4.7'])
    for (const cluster of left) {
      expect(cluster.sofa).toBeDefined()
      expect(cluster.sofa!.position[0]).toBeCloseTo(cluster.center[0], 5)
      expect(cluster.sofa!.position[1]).toBe(FLOOR3_HEIGHT)
      expect(cluster.sofa!.position[2]).toBeCloseTo(cluster.center[1] - 0.86, 5)
      expect(cluster.sofa!.rotation).toBeCloseTo(0, 5)
    }
    const otherSofas = layout.workerLoungeClusters.filter((cluster) => !left.includes(cluster) && cluster.sofa)
    expect(otherSofas.length).toBeGreaterThan(0)
    for (const cluster of otherSofas) {
      const { position, rotation } = cluster.sofa!
      const fx = Math.sin(rotation)
      const fz = Math.cos(rotation)
      const backX = position[0] - fx * 0.46
      const backZ = position[2] - fz * 0.46
      const nearBack = Math.abs(backZ - (floor.minZ + 0.125)) < 0.2
      const nearRight = Math.abs(backX - (floor.maxX - 0.125)) < 0.2
      expect(nearBack || nearRight).toBe(true)
      expect(position[2]).toBeGreaterThanOrEqual(floor.minZ + 0.19)
      expect(position[2]).toBeLessThanOrEqual(floor.maxZ - 0.19)
      expect(position[0]).toBeGreaterThanOrEqual(floor.minX + 0.19)
      expect(position[0]).toBeLessThanOrEqual(floor.maxX - 0.19)
    }
    // The old floating front-right sofa became two individual seats, keeping all four seats.
    const floating = layout.workerLoungeClusters.find((cluster) => Math.abs(cluster.center[0] - 2) < 0.1 && Math.abs(cluster.center[1] + 0.6) < 0.1)!
    expect(floating.sofa).toBeUndefined()
    expect(floating.seats).toHaveLength(4)
    expect(floating.seats.every((seat) => seat.kind !== 'sofa')).toBe(true)
    expect(floating.seats.filter((seat) => seat.kind === 'armchair').length).toBeGreaterThanOrEqual(2)
    expect(layout.workerLoungeClusters.every((cluster) => cluster.seats.length === (cluster.nobar ? 6 : 4))).toBe(true)
  })

  it('puts a low garden only in the blue gap left of the stairs, keeping routes and stairs clear', () => {
    const layout = createLayout(3, 0, 26)
    const garden = layout.workerGarden
    expect(garden.minX).toBeGreaterThanOrEqual(-2.8)
    expect(garden.maxX).toBeLessThanOrEqual(1.3)
    expect(garden.minX).toBeLessThan(garden.maxX)
    expect(garden.minZ).toBeGreaterThan(3.0)
    expect(garden.maxZ).toBeLessThanOrEqual(3.95)
    expect(garden.minZ).toBeGreaterThan(WORKER_FRONT_LANE_Z + 0.6)
    expect(overlaps(garden, WORKER_STAIRWELL)).toBe(false)
    expect(1.6 - garden.maxX).toBeGreaterThanOrEqual(0.2)
    expect(layout.workerFloor.maxZ - garden.maxZ).toBeGreaterThanOrEqual(0.2)
    for (const cluster of layout.workerLoungeClusters) expect(overlaps(garden, cluster.bounds)).toBe(false)
    for (const slot of layout.workerTable.slots) expect(overlaps(garden, seatBox(slot.position))).toBe(false)
    expect(overlaps(garden, { minX: layout.workerTable.x1, maxX: layout.workerTable.x2, minZ: layout.workerTable.z - layout.workerTable.depth / 2, maxZ: layout.workerTable.z + layout.workerTable.depth / 2 })).toBe(false)
  })

  it('places the Nobar TV on a clear right-wall section with viewing seats facing it, snacks and a plant', () => {
    const layout = createLayout(3, 0, 26)
    const floor = layout.workerFloor
    const { workerNobar: nobar } = layout
    expect(nobar.tv[0]).toBeCloseTo(floor.maxX - 0.14, 5)
    expect(nobar.tv[1]).toBeCloseTo(FLOOR3_HEIGHT + 1.55, 5)
    expect(nobar.tv[2]).toBeGreaterThan(1.6)
    expect(nobar.tv[2]).toBeLessThan(3.7)
    expect(nobar.tv[2] - 1.0).toBeGreaterThan(1.56)
    expect(nobar.rotation).toBeCloseTo(-Math.PI / 2, 5)
    const cluster = layout.workerLoungeClusters[nobar.clusterIndex]
    expect(cluster.nobar).toBe(true)
    expect(cluster.table).toBe('none')
    expect(cluster.sofa).toBeUndefined()
    expect(cluster.seats).toHaveLength(6)
    expect(layout.workerLoungeClusters.filter((item) => item.nobar)).toHaveLength(1)
    for (const seat of cluster.seats) {
      const dx = nobar.tv[0] - seat.position[0]
      const dz = nobar.tv[2] - seat.position[2]
      expect((Math.sin(seat.facing) * dx + Math.cos(seat.facing) * dz) / Math.hypot(dx, dz)).toBeGreaterThan(0.99)
      expect(seat.kind === 'armchair' || seat.kind === 'beanbag').toBe(true)
    }
    expect(nobar.snackTable[0]).toBeGreaterThan(cluster.bounds.maxX)
    expect(nobar.snackTable[0]).toBeLessThan(floor.maxX - 0.19)
    expect(nobar.snackTable[2]).toBeLessThan(floor.maxZ - 0.19)
    expect(overlaps({ minX: nobar.snackTable[0] - 0.2, maxX: nobar.snackTable[0] + 0.2, minZ: nobar.snackTable[2] - 0.65, maxZ: nobar.snackTable[2] + 0.65 }, WORKER_STAIRWELL)).toBe(false)
    expect(nobar.plant[0]).toBeLessThan(floor.maxX)
    expect(nobar.plant[2]).toBeGreaterThan(nobar.snackTable[2])
    expect(nobar.plant[2]).toBeLessThan(floor.maxZ - 0.19)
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
