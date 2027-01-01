import { describe, expect, it } from 'vitest'
import { AISLE_Z, assignChildDesks, BUILDING, DESKS, ENTRANCE_X, GAME_DOOR, GAME_LANE_Z, GAME_ROOM, IDLE_ROUTE, IDLE_STOPS, IDLE_STOP_MS, LOUNGE_LANE_X, LOUNGE_SEATS, MEETING_DOOR_X, MEETING_ROOM_MIN_Z, PAN_BOUNDS, WORKER_LOUNGE, WORKER_SIGNS, controlsKey, createLayout, idlePlan, meetingSeat, occupiedProfileDesks, SIDE_LANE_X, SIDEWALK_Z, clampTarget, idleStop, placementFor, stationBadge, walkPath, walkPath3, FLOOR_HEIGHT, FLOOR3_HEIGHT, STAIRS, STAIRS_L3, BALCONY, floorOf, floorElevation, trees, type Vec3 } from './office3d-layout.ts'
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
    expect(layout.workerDesks).toHaveLength(2)
    expect(layout.workerWorkSpots).toHaveLength(2)
    expect(placed[2].position).toEqual(layout.workerWorkSpots[0])
    expect(placed[3].position).toEqual(layout.workerWorkSpots[1])
    for (const [x, y, z] of layout.workerDesks) expect(floorOf([x, y, z])).toBe(3)
    for (let index = 0; index < 2; index += 1) expect(layout.workerWorkSpots[index]).toEqual([layout.workerDesks[index][0], FLOOR3_HEIGHT, layout.workerDesks[index][2] - 0.75])
    // All overflow sits inside the floor-3 plate and is reachable by panning.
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
    expect(after.workerDesks).toHaveLength(1)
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
          expect(layout.workerDesks).toHaveLength(Math.max(0, childCount - freeDesks))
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
      expect(layout.pan.minZ).toBe(base.pan.minZ)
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

  it('climbs both flights through the stairwell to reach a displaced desk and the Selesai lounge', () => {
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
    // Completed children reach their lounge seat from lantai 1 and from the lantai-2 bedroom.
    const loungeSeat = layout.workerLoungeSeats[1].position
    const fromGround = walkPath3(desk, loungeSeat, layout)
    expect(fromGround.at(-1)).toEqual(loungeSeat)
    expect(fromGround.some(([x, y]) => x === STAIRS_L3.highX && y === FLOOR3_HEIGHT)).toBe(true)
    expect(fromGround.filter(([, y]) => y === FLOOR_HEIGHT).length).toBeGreaterThan(0)
    expect(fromGround.filter(([, y]) => y === FLOOR3_HEIGHT).length).toBeGreaterThan(0)
    const bed = layout.beds[0]
    const fromBed = walkPath3([bed[0], FLOOR_HEIGHT, bed[2] + 0.95], loungeSeat, layout)
    expect(fromBed.at(-1)).toEqual(loungeSeat)
    expect(fromBed.some(([x, y]) => x === STAIRS_L3.highX && y === FLOOR3_HEIGHT)).toBe(true)
    // Lantai 2 walks still work as before.
    const balcony: Vec3 = [0.6, FLOOR_HEIGHT, 5.5]
    expect(walkPath3([-3, FLOOR_HEIGHT, 0.4], balcony, layout).at(-1)).toEqual(balcony)
  })

  it('spreads completed children across the lounge rug, clear of props, with fitted signs over the lounge', () => {
    const stairwell = { minX: STAIRS_L3.lowX - 0.2, maxX: STAIRS_L3.highX + 0.9, minZ: STAIRS.z - STAIRS.width / 2 - 0.2, maxZ: STAIRS.z + STAIRS.width / 2 + 0.2 }
    for (const completedCount of [1, 3, 12, 24, 30]) {
      const seats = createLayout(1, 0, completedCount, [1]).workerLoungeSeats.map((seat) => seat.position)
      expect(new Set(seats.map((point) => point.join(','))).size).toBe(completedCount)
      for (const [x, y, z] of seats) {
        expect(y).toBe(FLOOR3_HEIGHT)
        // Inside the lounge rug with a margin, and off the stairwell.
        expect(x).toBeGreaterThanOrEqual(WORKER_LOUNGE.minX + 0.3)
        expect(x).toBeLessThanOrEqual(WORKER_LOUNGE.maxX - 0.3)
        expect(z).toBeGreaterThanOrEqual(WORKER_LOUNGE.minZ + 0.3)
        expect(z).toBeLessThanOrEqual(WORKER_LOUNGE.maxZ - 0.3)
        expect(x > stairwell.minX && x < stairwell.maxX && z > stairwell.minZ && z < stairwell.maxZ).toBe(false)
      }
    }
    // Three completed children spread across the rug instead of bunching at its right edge.
    const three = createLayout(1, 0, 3, [1]).workerLoungeSeats.map((seat) => seat.position)
    expect(Math.min(...three.map((point) => point[0]))).toBeLessThanOrEqual(WORKER_LOUNGE.minX + 1)
    expect(Math.max(...three.map((point) => point[0])) - Math.min(...three.map((point) => point[0]))).toBeGreaterThan(1.5)
    const full = createLayout(1, 0, 24, [1]).workerLoungeSeats.map((seat) => seat.position)
    expect(Math.max(...full.map((point) => point[0])) - Math.min(...full.map((point) => point[0]))).toBeGreaterThan(8)
    // The wall signs: the floor name is split as WORKER over RUANG so it fits the board, and
    // SELESAI hangs over the middle of the lounge it labels.
    expect(`${WORKER_SIGNS.subtitle} ${WORKER_SIGNS.title}`).toBe('RUANG WORKER')
    expect(WORKER_SIGNS.title.length).toBeLessThanOrEqual(8)
    expect(WORKER_SIGNS.lounge).toBe('SELESAI')
    expect(WORKER_SIGNS.loungeX).toBe((WORKER_LOUNGE.minX + WORKER_LOUNGE.maxX) / 2)
    const loungeMeanX = full.reduce((sum, point) => sum + point[0], 0) / full.length
    expect(Math.abs(WORKER_SIGNS.loungeX - loungeMeanX)).toBeLessThan(1.5)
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

  it('keeps floor-3 overflow desks and lounge seats unique for 1..24+ children, apart and off the stairwell', () => {
    const stairwell = { minX: STAIRS_L3.lowX - 0.2, maxX: STAIRS_L3.highX + 0.9, minZ: STAIRS.z - STAIRS.width / 2 - 0.2, maxZ: STAIRS.z + STAIRS.width / 2 + 0.2 }
    const overlaps = (rect: typeof stairwell, [x, , z]: Vec3) => x > rect.minX && x < rect.maxX && z > rect.minZ && z < rect.maxZ
    for (const activeCount of [1, 13, 24, 30]) {
      for (const completedCount of [1, 12, 24, 30]) {
        const layout = createLayout(1, activeCount, completedCount, [1])
        const desks = layout.workerDesks
        const spots = layout.workerWorkSpots
        const seats = layout.workerLoungeSeats.map((seat) => seat.position)
        expect(desks).toHaveLength(activeCount)
        expect(spots).toHaveLength(activeCount)
        expect(seats).toHaveLength(completedCount)
        expect(new Set([...desks, ...seats].map((point) => point.join(','))).size).toBe(activeCount + completedCount)
        expect(new Set(spots.map((point) => point.join(','))).size).toBe(activeCount)
        const floor = layout.workerFloor
        for (const [x, y, z] of [...desks, ...spots, ...seats]) {
          expect(y).toBe(FLOOR3_HEIGHT)
          expect(floorOf([x, y, z])).toBe(3)
          expect(x).toBeGreaterThanOrEqual(floor.minX)
          expect(x).toBeLessThanOrEqual(floor.maxX)
          expect(z).toBeGreaterThanOrEqual(floor.minZ)
          expect(z).toBeLessThanOrEqual(floor.maxZ)
          expect(overlaps(stairwell, [x, y, z])).toBe(false)
        }
        for (const [sx, , sz] of spots) {
          expect(desks.some(([cx, , cz]) => Math.abs(cx - sx) < 1e-9 && Math.abs(cz - (sz + 0.75)) < 1e-9)).toBe(true)
        }
        // Overflow desks stand behind the aisle; completed children sit in the lounge in front of it.
        expect(Math.max(...desks.map(([, , z]) => z))).toBeLessThan(Math.min(...seats.map(([, , z]) => z)))
        for (const seat of layout.workerLoungeSeats) {
          expect(seat.pose).toBe('floor')
          expect(seat.seated).toBe(false)
        }
      }
    }
  })
})
