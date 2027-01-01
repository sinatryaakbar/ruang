import { describe, expect, it } from 'vitest'
import { AISLE_Z, BUILDING, DESKS, ENTRANCE_X, FLAG, GAME_DOOR, GAME_LANE_Z, GAME_ROOM, IDLE_ROUTE, IDLE_STOPS, IDLE_STOP_MS, LOUNGE_LANE_X, LOUNGE_SEATS, MEETING_DOOR_X, MEETING_ROOM_MIN_Z, PAN_BOUNDS, completionSegments, controlsKey, createLayout, idlePlan, meetingSeat, SIDE_LANE_X, SIDEWALK_Z, clampTarget, idleStop, placementFor, walkPath, walkPath3, FLOOR_HEIGHT, STAIRS, BALCONY, floorOf, trees, type Vec3 } from './office3d-layout.ts'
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

  it('assigns active children separate workspace positions and completed children to Selesai clear of sidewalk/road', () => {
    const activeLayout = createLayout(1, 3)
    expect(placementFor(station({ stationType: 'child', seat: 3, state: 'Working', roomPosition: 'child-desk' }), activeLayout)).toMatchObject({ position: activeLayout.childWorkSpots[2], seated: true })
    const completed = placementFor(station({ stationType: 'child', seat: 2, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }), activeLayout)
    expect(completed.position[0]).toBeGreaterThanOrEqual(activeLayout.completionArea.minX)
    expect(completed.position[0]).toBeLessThanOrEqual(activeLayout.completionArea.maxX)
    expect(completed.position[2]).toBeGreaterThanOrEqual(activeLayout.completionArea.minZ)
    expect(completed.position[2]).toBeLessThanOrEqual(activeLayout.completionArea.maxZ)
    expect(completed.position[2]).toBeLessThan(4.6)
  })

  it('places two completed children in distinct slots', () => {
    const first = placementFor(station({ stationType: 'child', seat: 1, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }))
    const second = placementFor(station({ stationType: 'child', seat: 2, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }))
    expect(first.position).not.toEqual(second.position)
    expect(first.position[0]).toBeGreaterThan(9.5)
    expect(second.position[0]).toBeGreaterThan(9.5)
  })

  it('retains the parent desk and gives concurrent children distinct workspace slots', () => {
    const profile = station({ id: 'default', stationType: 'profile', seat: 1 })
    const childA = station({ id: 'child:deleg_abcd1234:0', stationType: 'child', seat: 1, state: 'Working', roomPosition: 'child-desk' })
    const childB = station({ id: 'child:deleg_d4c3b2a1:0', stationType: 'child', seat: 2, state: 'Working', roomPosition: 'child-desk' })
    const layout = createLayout(1, 2)
    const parentPosition = placementFor(profile, layout).position
    const childPositionA = placementFor(childA, layout).position
    const childPositionB = placementFor(childB, layout).position
    expect(childPositionA).not.toEqual(parentPosition)
    expect(childPositionB).not.toEqual(parentPosition)
    expect(childPositionA).not.toEqual(childPositionB)
    expect(layout.deskCount).toBe(1)
    expect(layout.childDesks).toHaveLength(2)
    for (const [cx, , cz] of layout.childDesks) {
      expect(layout.desks.some(([dx, , dz]) => dx === cx && dz === cz)).toBe(false)
      // The child bay is its own yard right of the building, not a row of profile desks.
      expect(cx).toBeGreaterThan(layout.childBay.minX)
      expect(cx).toBeLessThanOrEqual(layout.childBay.maxX)
      expect(cz).toBeGreaterThanOrEqual(layout.childBay.minZ)
      expect(cz).toBeLessThanOrEqual(layout.childBay.maxZ)
      expect(cx).toBeGreaterThan(layout.building.minX + 1)
      expect(cx).toBeGreaterThan(layout.building.maxX)
      expect(cz).toBeLessThan(layout.building.maxZ)
      expect(cz).toBeLessThan(SIDEWALK_Z)
    }
  })

  it('13a decouples profile desks, beds, meeting room, building, and camera from child counts', () => {
    for (const profileCount of [0, 1, 4, 6]) {
      const baseline = createLayout(profileCount, 0, 0)
      expect(baseline.deskCount).toBe(Math.max(1, profileCount))
      expect(baseline.desks).toHaveLength(Math.max(1, profileCount))
      for (const completedCount of [0, 25]) {
        // The same crew with no active children is the reference for this completed count.
        const reference = createLayout(profileCount, 0, completedCount)
        expect(reference.deskCount).toBe(baseline.deskCount)
        expect(reference.desks).toEqual(baseline.desks)
        expect(reference.beds).toEqual(baseline.beds)
        expect(reference.meetingRoom).toEqual(baseline.meetingRoom)
        expect(reference.building).toEqual(baseline.building)
        for (const childCount of [1, 4, 12, 24]) {
          const layout = createLayout(profileCount, childCount, completedCount)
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
        }
      }
    }
    const zero = createLayout(0, 0, 0)
    expect(zero.deskCount).toBe(1)
    expect(zero.desks).toHaveLength(1)
  })

  it('13b places active child desks and seats in their own overflow bay clear of Selesai and scenery, with pan reaching it', () => {
    const overlaps = (a: { minX: number; maxX: number; minZ: number; maxZ: number }, b: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
      a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ
    for (const profileCount of [0, 1, 4, 6]) {
      for (const completedCount of [0, 25]) {
        for (const childCount of [1, 4, 12, 24]) {
          const layout = createLayout(profileCount, childCount, completedCount)
          const bay = layout.childBay
          expect(layout.childDesks).toHaveLength(childCount)
          expect(layout.childWorkSpots).toHaveLength(childCount)
          expect(new Set(layout.childDesks.map((desk) => desk.join(','))).size).toBe(childCount)
          expect(new Set(layout.childWorkSpots.map((spot) => spot.join(','))).size).toBe(childCount)
          // One packed bay of its own, right of the game room and clear of Selesai, the sidewalk, the building and the trees.
          expect(bay.minX).toBeGreaterThan(GAME_ROOM.maxX)
          expect(bay.maxZ).toBeLessThan(layout.completionArea.minZ)
          expect(bay.maxZ).toBeLessThan(4.6)
          expect(overlaps(bay, layout.completionArea)).toBe(false)
          expect(overlaps(bay, GAME_ROOM)).toBe(false)
          expect(overlaps(bay, layout.building)).toBe(false)
          for (const [tx, tz, size] of trees(layout)) {
            expect(tx + size / 2 < bay.minX || tx - size / 2 > bay.maxX || tz + size / 2 < bay.minZ || tz - size / 2 > bay.maxZ).toBe(true)
          }
          for (const [cx, , cz] of layout.childDesks) {
            // The whole desk footprint (1.9 x 0.95) fits inside the bay.
            expect(cx - 0.95).toBeGreaterThanOrEqual(bay.minX)
            expect(cx + 0.95).toBeLessThanOrEqual(bay.maxX)
            expect(cz - 0.475).toBeGreaterThanOrEqual(bay.minZ)
            expect(cz + 0.475).toBeLessThanOrEqual(bay.maxZ)
            expect(Math.hypot(cx - FLAG[0], cz - FLAG[2])).toBeGreaterThan(1.0)
            for (const [dx, , dz] of layout.desks) expect(Math.hypot(cx - dx, cz - dz)).toBeGreaterThan(2.6)
            for (const bed of layout.beds) expect(Math.hypot(cx - bed[0], cz - bed[2])).toBeGreaterThan(2.6)
            for (const seat of layout.meetingRoom.seats) expect(Math.hypot(cx - seat.position[0], cz - seat.position[2])).toBeGreaterThan(2.6)
            for (const [ox, , oz] of layout.childDesks) if (ox !== cx || oz !== cz) expect(Math.hypot(cx - ox, cz - oz)).toBeGreaterThan(1.9)
          }
          for (const [sx, , sz] of layout.childWorkSpots) {
            // Each seat sits on the chair in front of its own desk, inside the bay and off the profile desks.
            expect(layout.childDesks.some(([cx, , cz]) => Math.abs(cx - sx) < 1e-9 && Math.abs(cz - (sz + 0.75)) < 1e-9)).toBe(true)
            expect(sx).toBeGreaterThanOrEqual(bay.minX)
            expect(sx).toBeLessThanOrEqual(bay.maxX)
            expect(sz).toBeGreaterThanOrEqual(bay.minZ)
            expect(sz).toBeLessThanOrEqual(bay.maxZ)
            expect(layout.desks.some(([dx, , dz]) => Math.hypot(dx - sx, dz - sz) < 1.0)).toBe(false)
          }
          // The camera target can pan across every desk and seat in the bay.
          for (const [x, , z] of [...layout.childDesks, ...layout.childWorkSpots]) {
            expect(x).toBeGreaterThanOrEqual(layout.pan.minX)
            expect(x).toBeLessThanOrEqual(layout.pan.maxX)
            expect(z).toBeGreaterThanOrEqual(layout.pan.minZ)
            expect(z).toBeLessThanOrEqual(layout.pan.maxZ)
          }
          // Active children take the bay seats, one each, seated.
          const placed = Array.from({ length: childCount }, (_, index) => placementFor(station({ id: `child:active:${index}`, stationType: 'child', seat: index + 1, state: 'Working', room: 'Workspace', roomPosition: 'child-desk' }), layout))
          expect(new Set(placed.map((item) => item.position.join(','))).size).toBe(childCount)
          for (const item of placed) expect(item.seated).toBe(true)
        }
      }
    }
  })

  it('13c keeps the orbit controls and their initial framing stable when only child counts change', () => {
    const base = createLayout(2, 0, 0)
    for (const layout of [createLayout(2, 24, 0), createLayout(2, 0, 25), createLayout(2, 24, 25)]) {
      expect(controlsKey(layout)).toBe(controlsKey(base))
    }
    // A different profile crew (or the 0-profile floor of one desk) is the only thing that remounts them.
    expect(controlsKey(createLayout(3, 0, 0))).not.toBe(controlsKey(base))
    expect(controlsKey(createLayout(0, 0, 0))).toBe(controlsKey(createLayout(1, 0, 0)))
  })

  it('assigns unique positions within safe completionArea for >=14 completed children without overlapping flag pole, sidewalk, or road', () => {
    for (const completedCount of [14, 16]) {
      const layout = createLayout(1, 0, completedCount)
      const positions = Array.from({ length: completedCount }, (_, index) =>
        placementFor(station({ id: `child:done:${index}`, stationType: 'child', seat: index + 1, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }), layout).position,
      )
      expect(new Set(positions.map((pos) => pos.join(','))).size).toBe(completedCount)
      for (const [x, , z] of positions) {
        expect(x).toBeGreaterThanOrEqual(layout.completionArea.minX)
        expect(x).toBeLessThanOrEqual(layout.completionArea.maxX)
        expect(z).toBeGreaterThanOrEqual(layout.completionArea.minZ)
        expect(z).toBeLessThanOrEqual(layout.completionArea.maxZ)
        expect(z).toBeGreaterThan(GAME_ROOM.maxZ)
        expect(z).toBeLessThan(4.6)
        expect(Math.hypot(x - FLAG[0], z - FLAG[2])).toBeGreaterThanOrEqual(1.0)
      }
      expect(layout.pan.maxX).toBeGreaterThan(layout.completionArea.maxX)
      expect(Math.hypot(...layout.camera.offset)).toBeGreaterThan(Math.hypot(...createLayout(1, 0, 0).camera.offset))
    }
  })

  it('splits Selesai courtyard floor, curb, and sign around the flagpole gap for >9 completed children while keeping <=9 compact', () => {
    const flagMinX = FLAG[0] - 0.35
    const flagMaxX = FLAG[0] + 0.35
    const flagMinZ = FLAG[2] - 0.35
    const flagMaxZ = FLAG[2] + 0.35
    const overlaps = (a: { minX: number; maxX: number; minZ: number; maxZ: number }, b: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
      a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ

    for (const completedCount of [9, 10, 14, 25]) {
      const layout = createLayout(1, 0, completedCount)
      const segments = completionSegments(layout.completionArea)
      const positions = Array.from({ length: completedCount }, (_, index) =>
        placementFor(station({ id: `child:done:${completedCount}:${index}`, stationType: 'child', seat: index + 1, state: 'Completed', room: 'Selesai', roomPosition: 'completed-area' }), layout).position,
      )
      expect(new Set(positions.map((pos) => pos.join(','))).size).toBe(completedCount)

      for (const [x, , z] of positions) {
        expect(z).toBeGreaterThan(GAME_ROOM.maxZ)
        expect(z).toBeLessThan(4.6)
        expect(Math.hypot(x - FLAG[0], z - FLAG[2])).toBeGreaterThanOrEqual(1.0)
        expect(segments.floors.some((floor) => x >= floor.minX && x <= floor.maxX && z >= floor.minZ && z <= floor.maxZ)).toBe(true)
      }

      if (completedCount <= 9) {
        expect(segments.floors).toEqual([{ minX: 10.2, maxX: 15.6, minZ: 1.4, maxZ: 4.4 }])
        expect(segments.curbs).toHaveLength(1)
        expect(segments.curbs[0]).toMatchObject({ minX: 10.2, maxX: 15.6 })
      } else {
        expect(segments.floors).toEqual([
          { minX: 10.2, maxX: 15.6, minZ: 1.4, maxZ: 4.4 },
          { minX: 17.0, maxX: layout.completionArea.maxX, minZ: 1.4, maxZ: 4.4 },
        ])
        expect(segments.curbs).toHaveLength(2)
        expect(segments.curbs[0]).toMatchObject({ minX: 10.2, maxX: 15.6 })
        expect(segments.curbs[1]).toMatchObject({ minX: 17.0, maxX: layout.completionArea.maxX })
      }

      expect(segments.sign.x).toBeCloseTo(12.9, 5)
      expect(segments.sign.width).toBe(3.2)
      expect(segments.sign.minX).toBeGreaterThanOrEqual(10.2)
      expect(segments.sign.maxX).toBeLessThanOrEqual(15.6)

      const flagBase = { minX: flagMinX, maxX: flagMaxX, minZ: flagMinZ, maxZ: flagMaxZ }
      const flagGap = { minX: 15.6, maxX: 17.0, minZ: layout.completionArea.minZ, maxZ: layout.completionArea.maxZ }
      for (const rect of [...segments.floors, ...segments.curbs, segments.sign]) {
        expect(overlaps(rect, flagBase)).toBe(false)
        expect(overlaps(rect, flagGap)).toBe(false)
      }
      expect(layout.pan.maxX).toBeGreaterThan(layout.completionArea.maxX)
    }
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
