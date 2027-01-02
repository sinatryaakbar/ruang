import type { OfficeStation } from './types.ts'
import { officeStateBadge } from './office-state.ts'

// Layout of the 3D office (world units ≈ metres, y up, +z towards the street).
// Kept apart from the scene so it can be tested. The office adapts to the crew: there is one
// unlabeled desk per agent (hot desking), and the building grows to the left to fit them.
//
//   z -5 ┌──────────── back wall ────────────┬────┬───────────┐
//   gang │ desks (one per agent, two rows,   │ lounge │ game room │
//  bakso │  growing to the left)             │(TV,sofa)│          │
//   kopi │ meeting room (long table, TV,     │  pantry ├──────────┘
//        │  whiteboard) │ stairs
//   z  4 └── low front wall ─── entrance ───────────┘
//        sidewalk · flag      (street food sits in the gang left of the building)
//        road
//
// Lantai 2 sits on the same footprint, FLOOR_HEIGHT up: a dorm bedroom (one bed per agent, above
// the desks), a lesehan corner and a bathroom, reached by the stairs by the entrance, with a
// ruko-style balcony over the front. Positions on lantai 2 have y = FLOOR_HEIGHT.
//
// Lantai 3 sits above that, FLOOR3_HEIGHT up: 'Ruang Worker' on one wood plate — the fixed six
// workstations at the back left, ten Selesai lounge groups (back, right, front-right and the
// front-left seating), with overflow desks and Selesai pages rotating separately.
// Positions on lantai 3 have y = FLOOR3_HEIGHT.

export type Vec3 = [number, number, number]

/** Glass wall between the workspace and the lounge (back part, up to LOUNGE_PARTITION_END_Z). */
export const PARTITION_X = 0.4
export const LOUNGE_PARTITION_END_Z = -0.5
/** Game room wing right of the building, entered through a door in the lounge wall. */
export const GAME_ROOM = { minX: 9.5, maxX: 15.5, minZ: -5.2, maxZ: 0.6 }
/** Walking line from the lounge lane through the game room door, and the door's extent. */
export const GAME_LANE_Z = -3.7
export const GAME_DOOR = { fromZ: -4.4, toZ: -3.0 }
export const PING_PONG: Vec3 = [12.6, 0, -1.4]
export const ARCADES: Vec3[] = [[10.6, 0, -4.75], [11.6, 0, -4.75]]
export const GAME_TV: Vec3 = [14.2, 0, -5.05]
export const BEANBAGS: Vec3[] = [[13.7, 0, -4.35], [14.7, 0, -4.35]]
export const CARROM: Vec3 = [10.6, 0, -0.1]

/** Walkway in front of the desks; agents walk along it between areas instead of through furniture. */
export const AISLE_Z = 0.4
/** The meeting room's right wall (glass), its door in the aisle-side wall, and its table line. */
export const MEETING_ROOM_MAX_X = -3.2
export const MEETING_ROOM_MIN_Z = 0.95
export const MEETING_DOOR_X = -4.15
export const MEETING_TABLE_Z = 2.75
/** Walking lanes inside the meeting room: behind the aisle-side chairs and behind the front ones. */
const MEETING_BACK_LANE_Z = 1.45
const MEETING_FRONT_LANE_Z = 3.95
const MEETING_SEAT_PITCH = 0.8
/** The TV hangs on the back wall; the sofa faces it (backrest towards the aisle). */
export const TV: Vec3 = [4.6, 0, -4.8]
export const SOFA: Vec3 = [4.6, 0, -1.3]
export const LOUNGE_SEATS: Vec3[] = [[4, 0, -1.8], [2.5, 0, -2.9], [6.7, 0, -2.9]]
const LOUNGE_FACING = [Math.PI, Math.PI / 2, -Math.PI / 2]
export const COFFEE_TABLE: Vec3 = [4.6, 0, -2.9]
/** Gap in the low front wall, and the walking line along the sidewalk just outside it. */
export const ENTRANCE_X = 5.8
export const SIDEWALK_Z = 5.4
/** Lounge agents step to this lane first, so they pass between the armchair and the TV. */
export const LOUNGE_LANE_X = 3.1
export const STALL_ROTATION = Math.PI / 2
/** The flag stands at the front-right corner of the grounds, clear of the rooms in view. */
export const FLAG: Vec3 = [16.4, 0, 2.6]

/** Height of lantai 2's floor above the ground, and of lantai 3's above that. */
export const FLOOR_HEIGHT = 2.8
export const FLOOR3_HEIGHT = FLOOR_HEIGHT * 2
export type Floor = 1 | 2 | 3
/** Camera height for a floor: switching floors lifts the view one FLOOR_HEIGHT per storey. */
export const floorElevation = (floor: Floor): number => FLOOR_HEIGHT * (floor - 1)
export const floorOf = (position: Vec3 | number): Floor => {
  const y = typeof position === 'number' ? position : position[1]
  if (y > FLOOR_HEIGHT + FLOOR_HEIGHT / 2) return 3
  return y > FLOOR_HEIGHT / 2 ? 2 : 1
}
/** Straight stairs by the entrance, rising towards -x: lantai 1 at lowX, lantai 2 at highX. */
export const STAIRS = { z: 3.45, width: 0.9, lowX: 4.7, highX: 1.8 }
/** Second flight in the same stairwell: from the lantai-2 landing back up to lantai 3. */
export const STAIRS_L3 = { lowX: STAIRS.highX, highX: STAIRS.lowX }
/** Where agents step on and off the stairs on each floor. */
const LANDINGS: Record<Floor, [number, number]> = { 1: [5.2, STAIRS.z], 2: [1.3, STAIRS.z], 3: [5.2, STAIRS.z] }
const FLIGHTS: { from: Floor; to: Floor; lowX: number; highX: number }[] = [
  { from: 1, to: 2, lowX: STAIRS.lowX, highX: STAIRS.highX },
  { from: 2, to: 3, lowX: STAIRS_L3.lowX, highX: STAIRS_L3.highX },
]
/** Balcony over the front of the building, and the sliding door onto it. */
export const BALCONY = { minZ: 4.2, maxZ: 6.6 }
export const BALCONY_DOOR = { fromX: 6.2, toX: 7.4 }
const BALCONY_LANE_Z = 5
export const BALCONY_TABLE: Vec3 = [0.6, FLOOR_HEIGHT, 5.5]
export const HAMMOCK: Vec3 = [4.2, FLOOR_HEIGHT, 5.95]
/** Lesehan corner upstairs: a low table on a carpet with floor cushions around it. */
export const LESEHAN_TABLE: Vec3 = [4.3, FLOOR_HEIGHT, -3]
export const BATHROOM = { minX: 7.6, maxX: 9.5, minZ: -5.2, maxZ: -2.6 }
/** Beds stand above the desk columns, in two rows with their heads to the back wall. */
const BED_ROWS_Z = [-4.1, -1.6]

/** Hot desking: one unlabeled desk per agent, in two rows that grow to the left. */
const DESK_RIGHT_X = -2
const DESK_PITCH = 2.6
const DESK_ROWS_Z = [-3.5, -1]
const MIN_DESK_COLUMNS = 3
/** Lantai 3 'Ruang Worker' is bounded by the building footprint: its plate is exactly the
 * building's X/Z rectangle and never grows, so it can never overhang lantai 1-2. */
/** Furnished workstations on lantai 3: a 3 x 2 block at the back left, used first by active
 * overflow workers. Larger active crowds page through these slots instead of adding desks. */
export const WORKER_FREE_DESKS = 6
export const WORKER_DESK_CAPACITY = WORKER_FREE_DESKS
/** Selesai lounge groups: nine fixed groups of four plus the six-seat Nobar corner (42 seats). */
const LOUNGE_CLUSTER_SEATS = 4
const NOBAR_SEATS = 6
export const WORKER_LOUNGE_CLUSTER_CAPACITY = 10
export const WORKER_LOUNGE_SEATS_CAPACITY = (WORKER_LOUNGE_CLUSTER_CAPACITY - 1) * LOUNGE_CLUSTER_SEATS + NOBAR_SEATS
/** Very large crowds page through the bounded lantai-3 seats and desks on this interval. */
export const WORKER_PAGE_MS = 24_000
/** Floor-3 lounge tables are scaled down so their full footprint clears the seats. */
export const WORKER_LOUNGE_TABLE_SCALE = 0.6
/** Clear floor lanes on lantai 3: the desk aisle, the central spine, the front lane and the lane
 * up from the stair landing. Furniture and desks stay out of them. */
export const WORKER_DESK_AISLE_Z = -0.3
export const WORKER_SPINE_X = -0.8
export const WORKER_FRONT_LANE_Z = 2
export const WORKER_LANDING_X = 5.2
/** Vertical walk gaps between lounge columns, aligned with the desk-aisle and front lane. */
const WORKER_GAP_XS = [0.55, 3.46, 6.42]
const WORKER_DESK_GAPS_X = [-7.05, -4.75, -2.5]
export type LoungeSeatKind = 'sofa' | 'armchair' | 'beanbag'
export interface LoungeSeat {
  /** Seat spot on lantai 3 (y = FLOOR3_HEIGHT). */
  position: Vec3
  /** The way the character faces, towards the cluster's table. */
  facing: number
  kind: LoungeSeatKind
}
export interface LoungeCluster {
  /** Small table at the centre of the cluster, or 'none' for the Nobar corner. */
  table: 'coffee' | 'low' | 'none'
  center: [number, number]
  /** The sofa the cluster's sofa seats sit on (two seats back to back with its cushions). */
  sofa?: { position: Vec3; rotation: number }
  /** Footprint of the cluster's furniture, to keep it clear of desks, walls, stairs. */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  /** Seat slots around the table, in fill order. */
  seats: LoungeSeat[]
  /** True for the Nobar corner, whose seats face the wall television instead of the table. */
  nobar?: boolean
}
interface LoungeSeatSpec { angle: number; radius: number; kind: 'armchair' | 'beanbag' }
interface LoungeClusterStyle {
  table: 'coffee' | 'low' | 'none'
  sofa?: { angle: number; radius: number }
  seats: LoungeSeatSpec[]
  nobar?: boolean
}
/** Five compact group styles that each fit a 2.6 m cell: sofas change side and depth, the
 * beanbag/armchair mix changes, and the seat rings sit off the cardinal axes. */
const LOUNGE_CLUSTER_STYLES: LoungeClusterStyle[] = [
  { table: 'coffee', sofa: { angle: Math.PI, radius: 0.86 }, seats: [
    { angle: 0.75, radius: 0.98, kind: 'armchair' },
    { angle: -0.75, radius: 0.98, kind: 'armchair' },
  ] },
  { table: 'low', seats: [
    { angle: 0.75, radius: 0.98, kind: 'armchair' },
    { angle: -0.75, radius: 0.98, kind: 'armchair' },
    { angle: Math.PI - 0.65, radius: 0.94, kind: 'beanbag' },
    { angle: Math.PI + 0.65, radius: 0.94, kind: 'beanbag' },
  ] },
  { table: 'coffee', sofa: { angle: 0, radius: 0.86 }, seats: [
    { angle: Math.PI - 0.7, radius: 0.98, kind: 'beanbag' },
    { angle: Math.PI + 0.7, radius: 0.98, kind: 'beanbag' },
  ] },
  { table: 'low', seats: [
    { angle: 0.7, radius: 0.96, kind: 'beanbag' },
    { angle: -0.7, radius: 0.96, kind: 'beanbag' },
    { angle: Math.PI - 0.7, radius: 1.04, kind: 'armchair' },
    { angle: Math.PI + 0.7, radius: 1.04, kind: 'armchair' },
  ] },
  { table: 'low', sofa: { angle: Math.PI, radius: 0.86 }, seats: [
    { angle: 0.8, radius: 0.94, kind: 'armchair' },
    { angle: -0.8, radius: 0.94, kind: 'armchair' },
  ] },
  // Back-wall sofa: its backrest sits against the solid back wall.
  { table: 'coffee', sofa: { angle: Math.PI, radius: 0.97 }, seats: [
    { angle: 0.75, radius: 0.98, kind: 'beanbag' },
    { angle: -0.75, radius: 0.98, kind: 'beanbag' },
  ] },
  // Right-wall sofa, turned so its backrest sits against the solid right wall.
  { table: 'coffee', sofa: { angle: Math.PI / 2, radius: 0.97 }, seats: [
    { angle: -Math.PI / 2 - 0.5162, radius: 1.0123, kind: 'beanbag' },
    { angle: -Math.PI / 2 + 0.5162, radius: 1.0123, kind: 'beanbag' },
  ] },
  // Nobar corner: three pairs of beanbags facing the right-wall television.
  { table: 'none', nobar: true, seats: [] },
]
/** Lantai 3 layout is anchored to the building's right/back edges, so wider profile crews only
 * add empty floor to the left and never move lantai-3 furniture. All offsets are metres from
 * `building.maxX` (x) and `building.minZ` (z). */
export interface WorkerTableSlot {
  /** Chair spot on lantai 3 (y = FLOOR3_HEIGHT). */
  position: Vec3
  /** Way the seated worker faces: inward, across the shared table. */
  facing: number
  /** -1 for the north row, +1 for the south row. */
  side: -1 | 1
  /** Laptop spot on the table in front of the worker. */
  laptop: Vec3
  laptopFacing: number
}
export interface WorkerTable {
  x1: number
  x2: number
  z: number
  depth: number
  slots: WorkerTableSlot[]
}
export interface WorkerGarden {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}
export interface WorkerNobar {
  /** Wall-mounted television (absolute floor-3 coordinates). */
  tv: Vec3
  rotation: number
  /** Index of the Selesai group whose seats face this television. */
  clusterIndex: number
  /** Snack/drink console under the television. */
  snackTable: Vec3
  /** Floor plant by the viewing corner. */
  plant: Vec3
}
const WORKER_TABLE_HALF_LENGTH = 2.6
const WORKER_TABLE_DEPTH = 1.15
const WORKER_SEAT_PITCH = 1.85
const WORKER_SEAT_ROW_OFFSET = 1.15
const WORKER_TABLE_CENTER_OFFSET_X = 15.4
const WORKER_TABLE_CENTER_OFFSET_Z = 2.55
/** Table order breaks ties among seats with the same viewing priority. */
const WORKER_LOUNGE_SLOTS: { x: number; z: number; style: number }[] = [
  { x: 1.35, z: 7.71, style: 7 },
  { x: 10.62, z: 1.65, style: 5 },
  { x: 7.5, z: 4.6, style: 1 },
  { x: 17.3, z: 7.55, style: 4 },
  { x: 7.87, z: 1.65, style: 5 },
  { x: 4.55, z: 4.6, style: 1 },
  { x: 14.2, z: 7.55, style: 0 },
  { x: 4.18, z: 1.65, style: 5 },
  { x: 1.65, z: 4.6, style: 6 },
  { x: 1.43, z: 1.65, style: 5 },
]
/** Lantai 3 wall signs: the floor name is drawn 'WORKER' with 'RUANG' beneath, and 'SELESAI'
 * above the lounge. Both hang on the back wall, the wall the default camera reads head-on. */
export const WORKER_SIGNS = { title: 'WORKER', subtitle: 'RUANG', lounge: 'SELESAI' }
export interface WorkerSign {
  kind: 'title' | 'lounge'
  text: string
  subtext?: string
  /** Always the back wall, facing the room (+z) and the default camera. */
  wall: 'back'
  x: number
  y: number
  z: number
  width: number
  height: number
  rotation: number
}
/** The stock building (up to six agents), the scene width the camera is framed for and the right
 * edge of the grounds it keeps in view (game room wing and the yard beside it). */
const BASE_MIN_X = -9.5
const BASE_SCENE_WIDTH = 28.7
const BASE_SCENE_MAX_X = 16.5
const CAMERA_OFFSET_BASE: Vec3 = [-3.9, 15.2, 18.8]

/**
 * Where and how an agent is. `pose` lying (bed, hammock: `height` is the surface) or sitting on
 * the floor (lesehan); otherwise standing, or sitting on a chair when `seated`.
 */
export interface Placement { position: Vec3; facing: number; seated: boolean; label?: string; pose?: 'lie' | 'floor'; height?: number; hidden?: boolean }
export interface IdleStop { key: string; label: string; spots: Placement[] }

export interface OfficeLayout {
  deskCount: number
  building: { minX: number; maxX: number; minZ: number; maxZ: number }
  desks: Vec3[]
  /** Desks active child agents hot-desk: free profile desks on lantai 1, then overflow desks on
   * lantai 3, one entry per active child in seat order. */
  childDesks: Vec3[]
  /** Where active child characters sit, on the chair in front of their assigned desk. */
  childWorkSpots: Vec3[]
  /** Lantai 3 'Ruang Worker': the plate for overflow desks and the completed children's lounge.
   * Always exactly the building footprint; it never grows with child counts. */
  workerFloor: { minX: number; maxX: number; minZ: number; maxZ: number }
  /** The six stools at the shared lantai-3 table (y = FLOOR3_HEIGHT), three per side. */
  workerDesks: Vec3[]
  /** One long shared table with six opposing laptop places, glass divider and planters. */
  workerTable: WorkerTable
  /** Low garden in the blue gap left of the stairs, clear of every walk lane. */
  workerGarden: WorkerGarden
  /** Nobar viewing corner: wall TV, snacks, plant and the group seated facing it. */
  workerNobar: WorkerNobar
  /** Overflow chairs for active children past the free profile desks, one entry per overflow
   * worker in seat order; beyond six they page through the same six slots. */
  workerWorkSpots: Vec3[]
  /** Selesai lounge seats on lantai 3, one per completed child, in seat order; seats outside the
   * current page are flagged `hidden`. */
  workerLoungeSeats: Placement[]
  /** Furnished Selesai lounge groups on lantai 3: nine fixed groups of four and the six-seat Nobar corner. */
  workerLoungeClusters: LoungeCluster[]
  /** Reading-nook floor lamp and plant (y = FLOOR3_HEIGHT). */
  workerLamp: Vec3
  workerPlant: Vec3
  /** Wall-mounted signs (back wall) for the workspace and the Selesai lounge. */
  workerSigns: WorkerSign[]
  /** Current paging page for very large crowds, per cohort, and how many pages each needs. */
  workerDeskPage: number
  workerDeskPages: number
  workerLoungePage: number
  workerLoungePages: number
  /** One bed per agent on lantai 2 (y = FLOOR_HEIGHT). */
  beds: Vec3[]
  /** Walking line up the gang (alley) along the left outside wall, between the wall and the carts. */
  sideLaneX: number
  /** Street food parks in the gang, turned so its stools and customers face the building. */
  baksoCart: Vec3
  kopiBike: Vec3
  gangCenterX: number
  /** Meeting room in the front of the workspace: a long table (x1..x2) with a TV on a stand at its left end and a whiteboard at its right. */
  meetingRoom: { minX: number; maxX: number; minZ: number; maxZ: number; table: { x1: number; x2: number; z: number }; tv: Vec3; whiteboard: Vec3; seats: Placement[] }
  camera: { target: Vec3; offset: Vec3 }
  /** How far the view may be panned (camera target bounds), so the office never leaves the screen. */
  pan: { minX: number; maxX: number; minZ: number; maxZ: number }
  idleStops: IdleStop[]
}

const spot = (x: number, z: number, facing: number, seated = false, label?: string): Placement => ({ position: [x, 0, z], facing, seated, ...(label ? { label } : {}) })
const upstairs = (x: number, z: number, facing: number, extra: Partial<Placement> = {}): Placement => ({ position: [x, FLOOR_HEIGHT, z], facing, seated: false, ...extra })
/** Lying in a bed: feet at the foot end, head on the pillow by the back wall. */
export const bedSpot = ([x, , z]: Vec3, label?: string): Placement => upstairs(x, z + 0.95, 0, { pose: 'lie', height: 0.5, ...(label ? { label } : {}) })
/** A spot given in a stall's own coordinates (as if unrotated), placed in the world. */
function stallSpot(stall: Vec3, x: number, z: number, facing: number, seated = false): Placement {
  const cos = Math.cos(STALL_ROTATION)
  const sin = Math.sin(STALL_ROTATION)
  return spot(stall[0] + x * cos + z * sin, stall[2] - x * sin + z * cos, facing + STALL_ROTATION, seated)
}

/** One long shared table on lantai 3's back left: two opposing rows of three chairs, each with
 * its laptop facing the seated worker. Column-major order fills both sides evenly. */
function workerTableSlots(building: OfficeLayout['building']): WorkerTable {
  const centerX = building.maxX - WORKER_TABLE_CENTER_OFFSET_X
  const centerZ = building.minZ + WORKER_TABLE_CENTER_OFFSET_Z
  const slots: WorkerTableSlot[] = []
  for (const offset of [-WORKER_SEAT_PITCH, 0, WORKER_SEAT_PITCH]) {
    const x = centerX + offset
    for (const side of [-1, 1] as const) {
      const z = centerZ + side * WORKER_SEAT_ROW_OFFSET
      const facing = side < 0 ? 0 : Math.PI
      slots.push({
        position: [x, FLOOR3_HEIGHT, z],
        facing,
        side,
        laptop: [x, FLOOR3_HEIGHT + 0.79, centerZ + side * 0.33],
        laptopFacing: facing,
      })
    }
  }
  return {
    x1: centerX - WORKER_TABLE_HALF_LENGTH,
    x2: centerX + WORKER_TABLE_HALF_LENGTH,
    z: centerZ,
    depth: WORKER_TABLE_DEPTH,
    slots,
  }
}

/** How many pages the bounded lantai-3 desks and seats each need for the given counts. */
export function workerDeskPageCount(overflow: number): number {
  return Math.max(1, Math.ceil(Math.max(0, overflow) / WORKER_DESK_CAPACITY))
}
export function workerLoungePageCount(completed: number): number {
  return Math.max(1, Math.ceil(Math.max(0, completed) / WORKER_LOUNGE_SEATS_CAPACITY))
}

/** The n-th Selesai lounge group: a small table with four seats gathered around it. Seat angles
 * and radii vary per style, sofa seats ride the sofa's cushions, and every seat turns to the table. */
function workerLoungeClusterAtSlot(slot: { x: number; z: number; style: number }, building: OfficeLayout['building']): LoungeCluster {
  const center: [number, number] = [building.maxX - slot.x, building.minZ + slot.z]
  const style = LOUNGE_CLUSTER_STYLES[slot.style % LOUNGE_CLUSTER_STYLES.length]
  const [cx, cz] = center
  const boxes: Box[] = style.table === 'none' ? [] : [{
    minX: cx - 0.65 * WORKER_LOUNGE_TABLE_SCALE,
    maxX: cx + 0.65 * WORKER_LOUNGE_TABLE_SCALE,
    minZ: cz - (style.table === 'low' ? 0.4 : 0.35) * WORKER_LOUNGE_TABLE_SCALE,
    maxZ: cz + (style.table === 'low' ? 0.4 : 0.35) * WORKER_LOUNGE_TABLE_SCALE,
  }]
  const seats: LoungeSeat[] = []
  let sofa: LoungeCluster['sofa']
  if (style.nobar) {
    // Stagger the middle pair while keeping a central aisle aligned with the screen.
    const tvX = building.maxX - 0.14
    const tvZ = cz + 0.14
    for (const row of [0, 1, 2]) {
      const x = cx + 0.1 - row * 0.91
      const shift = row === 1 ? 0.16 : -0.16
      for (const side of [-0.88, 0.88]) {
        const z = cz + shift + side
        const facing = Math.atan2(tvX - x, tvZ - z)
        seats.push({ position: [x, FLOOR3_HEIGHT, z], facing, kind: 'beanbag' })
        boxes.push(rotatedBox(x, z, 0.42, 0.42, 0))
      }
    }
  }
  if (style.sofa) {
    const [sx, sz] = polarPoint(cx, cz, style.sofa.angle, style.sofa.radius)
    const rotation = normalizeAngle(style.sofa.angle + Math.PI)
    sofa = { position: [sx, FLOOR3_HEIGHT, sz], rotation }
    for (const along of [-0.5, 0.5]) {
      seats.push({
        position: [sx + along * Math.cos(rotation), FLOOR3_HEIGHT, sz - along * Math.sin(rotation)],
        facing: rotation,
        kind: 'sofa',
      })
    }
    boxes.push(rotatedBox(sx, sz, 1.22, 0.46, rotation))
  }
  for (const spec of style.seats) {
    const [x, z] = polarPoint(cx, cz, spec.angle, spec.radius)
    const facing = normalizeAngle(spec.angle + Math.PI)
    seats.push({ position: [x, FLOOR3_HEIGHT, z], facing, kind: spec.kind })
    boxes.push(spec.kind === 'beanbag' ? rotatedBox(x, z, 0.42, 0.42, 0) : rotatedBox(x, z, 0.45, 0.43, facing))
  }
  return {
    table: style.table,
    center,
    ...(sofa ? { sofa } : {}),
    ...(style.nobar ? { nobar: true } : {}),
    bounds: unionBoxes(boxes),
    seats,
  }
}

/** Use the starting view, not live orbit controls: panning must never reseat workers. */
function loungeSeatOrder(clusters: LoungeCluster[], camera: OfficeLayout['camera']): LoungeSeat[] {
  const x = camera.target[0] + camera.offset[0]
  const z = camera.target[2] + camera.offset[2]
  const facesCamera = ({ position, facing }: LoungeSeat) =>
    (x - position[0]) * Math.sin(facing) + (z - position[2]) * Math.cos(facing) > 0
  const order = clusters.filter(group => group.nobar).flatMap(group => group.seats)
  const tables = clusters.filter(group => !group.nobar)
  for (const front of [true, false]) {
    // Give each table a turn within the same priority before filling its next seat.
    const groups = tables.map(group => group.seats.filter(seat => facesCamera(seat) === front))
    for (let i = 0; i < LOUNGE_CLUSTER_SEATS; i++) {
      for (const seats of groups) if (seats[i]) order.push(seats[i])
    }
  }
  return order
}

function workerLoungeSeatAt(index: number, page: number, order: LoungeSeat[]): Placement {
  const { position, facing } = order[index % order.length]
  const hidden = Math.floor(index / order.length) !== page
  return { position, facing, seated: true, ...(hidden ? { hidden: true } : {}) }
}

const normalizeAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const polarPoint = (cx: number, cz: number, angle: number, radius: number): [number, number] => [
  cx + Math.sin(angle) * radius,
  cz + Math.cos(angle) * radius,
]
const rotatedBox = (x: number, z: number, halfX: number, halfZ: number, rotation: number) => {
  const c = Math.abs(Math.cos(rotation))
  const s = Math.abs(Math.sin(rotation))
  const ex = halfX * c + halfZ * s
  const ez = halfX * s + halfZ * c
  return { minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez }
}
type Box = { minX: number; maxX: number; minZ: number; maxZ: number }
const unionBoxes = (boxes: Box[]): Box => ({
  minX: Math.min(...boxes.map((box) => box.minX)),
  maxX: Math.max(...boxes.map((box) => box.maxX)),
  minZ: Math.min(...boxes.map((box) => box.minZ)),
  maxZ: Math.max(...boxes.map((box) => box.maxZ)),
})


/**
 * Where idle agents spend their time. Each stop has a few spots; idlePlan spreads agents so that
 * no two share a spot while free ones remain.
 */
function idleStops(building: OfficeLayout['building'], baksoCart: Vec3, kopiBike: Vec3, beds: Vec3[]): IdleStop[] {
  const [tableX, , tableZ] = LESEHAN_TABLE
  return [
    { key: 'tidur', label: 'Sleeping', spots: beds.map((bed) => bedSpot(bed)) },
    { key: 'balkon', label: 'Relaxing on the balcony', spots: [
      upstairs(BALCONY_TABLE[0] - 0.85, BALCONY_TABLE[2], Math.PI / 2, { seated: true }),
      upstairs(BALCONY_TABLE[0] + 0.85, BALCONY_TABLE[2], -Math.PI / 2, { seated: true }),
      upstairs(HAMMOCK[0] + 0.9, HAMMOCK[2], -Math.PI / 2, { pose: 'lie', height: 0.62, label: 'Napping in the hammock' }),
      upstairs(7.9, BALCONY.maxZ - 0.45, 0, { label: 'Enjoying the view from the balcony' }),
    ] },
    { key: 'lesehan', label: 'Lesehan upstairs', spots: [[-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2], [0, -0.85, 0], [0, 0.85, Math.PI]].map(([dx, dz, facing]) => upstairs(tableX + dx, tableZ + dz, facing, { pose: 'floor' })) },
    { key: 'lounge', label: 'Relaxing in the lounge', spots: LOUNGE_SEATS.map(([x, , z], index) => spot(x, z, LOUNGE_FACING[index], true)) },
    { key: 'galon', label: 'Getting water from the galon', spots: [spot(8.35, -0.4, Math.PI / 2), spot(8.2, -1.05, 2.2), spot(8.2, 0.3, 1.1)] },
    // On the gerobak's plastic stools, facing the cart.
    { key: 'bakso', label: 'Eating bakso', spots: [stallSpot(baksoCart, 0.5, 1.1, Math.PI, true), stallSpot(baksoCart, -0.3, 1.2, Math.PI, true), stallSpot(baksoCart, 1.3, 0.9, -2.4)] },
    { key: 'dapur', label: 'In the kitchen', spots: [spot(8.25, 2.6, Math.PI / 2), spot(8.3, 0.65, Math.PI / 2), spot(8.25, 3.3, Math.PI / 2)] },
    { key: 'kopi', label: 'Coffee at the kopi bike', spots: [stallSpot(kopiBike, -0.5, 0.85, Math.PI), stallSpot(kopiBike, 0.5, 0.85, Math.PI), stallSpot(kopiBike, 1.45, 0.3, -Math.PI / 2)] },
    { key: 'game', label: 'Playing ping-pong', spots: [spot(PING_PONG[0] - 1.75, PING_PONG[2], Math.PI / 2), spot(PING_PONG[0] + 1.75, PING_PONG[2], -Math.PI / 2), spot(BEANBAGS[0][0], BEANBAGS[0][2], Math.PI, true, 'Gaming on the console')] },
    { key: 'arcade', label: 'Playing arcade games', spots: [spot(ARCADES[0][0], ARCADES[0][2] + 0.8, Math.PI), spot(ARCADES[1][0], ARCADES[1][2] + 0.8, Math.PI), spot(BEANBAGS[1][0], BEANBAGS[1][2], Math.PI, true, 'Gaming on the console')] },
    { key: 'jalan', label: 'Taking a stroll', spots: [spot(FLAG[0] - 0.8, FLAG[2] + 0.3, Math.PI / 2), spot(building.minX + 0.95, -0.9, -Math.PI / 2), spot(1.3, -4.4, Math.PI)] },
  ]
}

/**
 * Trees dotted around the grounds as `[x, z, size]`; the three in the gang follow the building.
 */
export function trees(layout: Pick<OfficeLayout, 'building'>): [number, number, number][] {
  const shift = layout.building.minX + 9.5
  return [[-12.8 + shift, -7.4, 1.3], [13.5, -7.2, 1.2], [-14.8 + shift, 2.6, 1.1], [18.6, 4.8, 1.3], [-10.5 + shift, 7.5, 1], [12, 8, 1.1], [-2, -8.5, 1.2], [6, -8, 1.1]]
}

/**
 * Badge text and tone for a 3D station tag. Completed outcomes are capitalised ('completed' ->
 * 'Completed') and wear the amber completed tone, which stays readable on the dark completed tag
 * in either theme.
 */
export function stationBadge(station: OfficeStation): { label: string; tone: 'good' | 'muted' | 'unknown' } {
  if (station.stale) return { label: 'Unknown · Stale', tone: 'unknown' }
  const badge = officeStateBadge(station.state)
  if (station.state !== 'Completed') return badge
  const status = station.privacy === 'locked' ? 'Completed' : (station.completionStatus ?? 'Completed')
  return { label: status.charAt(0).toUpperCase() + status.slice(1), tone: 'unknown' }
}

/**
 * Profile desk seats whose profile is sitting (or standing) at its own desk, so a child cannot
 * hot-desk there. Idle profiles are in the lounge (or bed, in sleep mode) and Collaborating ones
 * at the meeting table, so both leave their desk free.
 */
export function occupiedProfileDesks(stations: OfficeStation[]): number[] {
  return stations
    .filter((station) => station.stationType !== 'child' && station.state !== 'Idle' && station.state !== 'Collaborating')
    .map((station) => station.seat)
    .sort((a, b) => a - b)
}

/**
 * Hot-desking for active child agents, in `[per child seat]` desk seats (a profile desk on
 * lantai 1) or 0 when the child works at an overflow desk on lantai 3.
 * - A child keeps its desk while its profile leaves it free.
 * - A child whose desk its profile claimed is evicted to lantai 3, never to another profile desk.
 * - Children new to the floor fill the free profile desks in stable order (desk index, then
 *   child order); anyone left over overflows to lantai 3.
 */
export function assignChildDesks(deskCount: number, childCount: number, occupiedDeskSeats: number[], previousDeskSeats: number[] = []): number[] {
  const occupied = new Set(occupiedDeskSeats)
  const assigned = Array.from({ length: childCount }, () => 0)
  const taken = new Set<number>()
  for (let index = 0; index < childCount; index += 1) {
    const desk = previousDeskSeats[index] ?? 0
    if (desk >= 1 && desk <= deskCount && !occupied.has(desk) && !taken.has(desk)) {
      assigned[index] = desk
      taken.add(desk)
    }
  }
  const free = Array.from({ length: deskCount }, (_, index) => index + 1).filter((seat) => !occupied.has(seat) && !taken.has(seat))
  for (let index = previousDeskSeats.length; index < childCount; index += 1) {
    if (free.length === 0) break
    assigned[index] = free.shift()!
  }
  return assigned
}

/** The office for a given number of agents: one desk each, and a building wide enough for them. */
export function createLayout(agentCount: number, childCount = 0, completedCount = 0, occupiedDeskSeats: number[] = [], childDeskSeats: number[] = [], workerDeskPage = 0, workerLoungePage = workerDeskPage): OfficeLayout {
  const deskCount = Math.max(1, agentCount)
  const extraWorkSlots = Math.max(0, Math.floor(childCount))
  const completedSlots = Math.max(0, Math.floor(completedCount))
  // Only the profile crew shapes the building: adding or finishing child workers never widens the
  // desk columns, so profile desks, beds, the meeting room and the camera stay put.
  const columns = Math.max(MIN_DESK_COLUMNS, Math.ceil(deskCount / DESK_ROWS_Z.length))
  // The back row fills first (right to left), then the front row.
  const desks: Vec3[] = Array.from({ length: deskCount }, (_, index) => {
    const row = index < columns ? 0 : 1
    const column = row === 0 ? index : index - columns
    return [DESK_RIGHT_X - column * DESK_PITCH, 0, DESK_ROWS_Z[row]]
  })
  const minX = DESK_RIGHT_X - (columns - 1) * DESK_PITCH - 2.3
  const shift = minX - BASE_MIN_X
  const building = { minX, maxX: 9.5, minZ: -5.2, maxZ: 4.2 }
  // Lantai 3 plate is exactly the building footprint: never wider or deeper, whatever the counts.
  const workerFloor = { ...building }
  const workerTable = workerTableSlots(building)
  const deskSlots = workerTable.slots
  const workerGarden: WorkerGarden = {
    minX: building.maxX - 12.2,
    maxX: building.maxX - 8.3,
    minZ: building.minZ + 8.45,
    maxZ: building.minZ + 9.05,
  }
  // Active children hot-desk the profile desks their profiles leave free; only those left over
  // work at the six lantai-3 table places, paging through them when the overflow is larger.
  const assignments = childDeskSeats.length === extraWorkSlots ? childDeskSeats : assignChildDesks(deskCount, extraWorkSlots, occupiedDeskSeats, childDeskSeats)
  const childDesks: Vec3[] = []
  const childWorkSpots: Vec3[] = []
  let overflowCount = 0
  for (const deskSeat of assignments) {
    if (deskSeat >= 1 && deskSeat <= deskCount) {
      const [x, , z] = desks[deskSeat - 1]
      childDesks.push([x, 0, z])
      childWorkSpots.push([x, 0, z - 0.75])
    } else {
      const { position: [x, , z] } = deskSlots[overflowCount % WORKER_DESK_CAPACITY]
      overflowCount += 1
      childDesks.push([x, FLOOR3_HEIGHT, z])
      childWorkSpots.push([x, FLOOR3_HEIGHT, z])
    }
  }
  const deskPages = workerDeskPageCount(overflowCount)
  const deskPage = ((Math.floor(workerDeskPage) % deskPages) + deskPages) % deskPages
  const loungePages = workerLoungePageCount(completedSlots)
  const loungePage = ((Math.floor(workerLoungePage) % loungePages) + loungePages) % loungePages
  const workerDesks: Vec3[] = deskSlots.map((slot) => slot.position)
  const workerWorkSpots: Vec3[] = Array.from({ length: overflowCount }, (_, index) => deskSlots[index % WORKER_DESK_CAPACITY].position)
  const workerLoungeClusters = WORKER_LOUNGE_SLOTS.map(slot => workerLoungeClusterAtSlot(slot, building))
  const backRow = workerLoungeClusters.filter(({ center: [, z] }) => z < -2)
  const workerLamp: Vec3 = [building.maxX - 11.7, FLOOR3_HEIGHT, building.minZ + 6.6]
  const workerPlant: Vec3 = [building.maxX - 11.5, FLOOR3_HEIGHT, building.minZ + 8.05]
  const deskCenterX = (workerTable.x1 + workerTable.x2) / 2
  const nobarSlotIndex = WORKER_LOUNGE_SLOTS.findIndex((slot) => LOUNGE_CLUSTER_STYLES[slot.style % LOUNGE_CLUSTER_STYLES.length].nobar)
  const nobarCenter = [building.maxX - WORKER_LOUNGE_SLOTS[nobarSlotIndex].x, building.minZ + WORKER_LOUNGE_SLOTS[nobarSlotIndex].z]
  const nobarTvZ = nobarCenter[1] + 0.14
  const workerNobar: WorkerNobar = {
    tv: [building.maxX - 0.14, FLOOR3_HEIGHT + 1.55, nobarTvZ],
    rotation: -Math.PI / 2,
    clusterIndex: nobarSlotIndex,
    snackTable: [building.maxX - 0.5, FLOOR3_HEIGHT, nobarTvZ],
    plant: [building.maxX - 0.45, FLOOR3_HEIGHT, building.minZ + 8.95],
  }
  // SELESAI hangs on the back wall over the widest gap between the back-row groups, clear of seats.
  const sortedBack = [...backRow].sort((a, b) => a.center[0] - b.center[0])
  let signGap = { left: sortedBack[0].bounds.maxX, right: sortedBack[1].bounds.minX }
  for (let index = 1; index < sortedBack.length - 1; index += 1) {
    const left = sortedBack[index].bounds.maxX
    const right = sortedBack[index + 1].bounds.minX
    if (right - left > signGap.right - signGap.left) signGap = { left, right }
  }
  const loungeSignX = (signGap.left + signGap.right) / 2
  const workerSigns: WorkerSign[] = [
    { kind: 'title', text: WORKER_SIGNS.title, subtext: WORKER_SIGNS.subtitle, wall: 'back', x: deskCenterX, y: 2.05, z: workerFloor.minZ + 0.14, width: 2.88, height: 0.9, rotation: 0 },
    { kind: 'lounge', text: WORKER_SIGNS.lounge, wall: 'back', x: loungeSignX, y: 2.15, z: workerFloor.minZ + 0.14, width: 2, height: 0.625, rotation: 0 },
  ]
  const beds: Vec3[] = desks.map(([x], index) => [x, FLOOR_HEIGHT, BED_ROWS_Z[index < columns ? 0 : 1]])
  const baksoCart: Vec3 = [-11.9 + shift, 0, -2.3]
  const kopiBike: Vec3 = [-11.9 + shift, 0, 1.6]
  const sceneMinX = minX - 3.7
  // The camera is framed for the profile building and the game room only, so child counts and
  // desk assignments never move it.
  const sceneMaxX = Math.max(GAME_ROOM.maxX, BASE_SCENE_MAX_X)
  const scale = (sceneMaxX - sceneMinX) / BASE_SCENE_WIDTH
  const camera: OfficeLayout['camera'] = {
    target: [(sceneMinX + sceneMaxX) / 2 - 0.15, 0.6, 0.2],
    offset: CAMERA_OFFSET_BASE.map(value => value * scale) as Vec3,
  }
  const seatOrder = loungeSeatOrder(workerLoungeClusters, camera)
  const workerLoungeSeats = Array.from({ length: completedSlots }, (_, index) => workerLoungeSeatAt(index, loungePage, seatOrder))
  return {
    deskCount, building, desks, childDesks, childWorkSpots, workerFloor, workerDesks, workerTable, workerGarden, workerNobar, workerWorkSpots, workerLoungeSeats, workerLoungeClusters,
    workerLamp, workerPlant, workerSigns, workerDeskPage: deskPage, workerDeskPages: deskPages, workerLoungePage: loungePage, workerLoungePages: loungePages,
    beds, baksoCart, kopiBike,
    sideLaneX: -10.15 + shift,
    gangCenterX: -11.4 + shift,
    camera,
    // Panning reaches the whole building footprint, without moving the profile view.
    pan: { minX: Math.min(sceneMinX - 0.3, workerFloor.minX - 0.4), maxX: Math.max(17, workerFloor.maxX + 0.4), minZ: Math.min(-7, workerFloor.minZ - 0.4), maxZ: 11 },
    idleStops: idleStops(building, baksoCart, kopiBike, beds),
    meetingRoom: meetingRoom(building, deskCount),
  }
}

/**
 * The meeting room sits in the front of the workspace, by the aisle. Its long table has a chair for
 * every agent but the presenter (at least six), so the room grows with the crew, up to the
 * building's left wall: a TV on a stand at the table's left end, a whiteboard at its right.
 */
function meetingRoom(building: OfficeLayout['building'], agents: number): OfficeLayout['meetingRoom'] {
  const pairs = Math.max(3, Math.ceil((agents - 1) / 2))
  const x2 = -4.7
  const x1 = Math.max(building.minX + 1.6, x2 - (pairs * MEETING_SEAT_PITCH + 0.5))
  const table = { x1, x2, z: MEETING_TABLE_Z }
  const minX = Math.max(building.minX, x1 - 1.4)
  const whiteboard: Vec3 = [-3.75, 0, MEETING_TABLE_Z]
  // The first agent presents at the whiteboard; the others sit along both sides, nearest the
  // door first, alternating sides; any more stand along the lanes.
  const columns: number[] = []
  for (let x = table.x2 - 0.45; x >= table.x1 + 0.35; x -= MEETING_SEAT_PITCH) columns.push(x)
  const seated = columns.flatMap((x): Placement[] => [
    { position: [x, 0, table.z - 0.7], facing: 0, seated: true },
    { position: [x, 0, table.z + 0.7], facing: Math.PI, seated: true },
  ])
  const standing = columns.flatMap((x): Placement[] => [
    { position: [x, 0, MEETING_BACK_LANE_Z], facing: 0, seated: false },
    { position: [x, 0, MEETING_FRONT_LANE_Z], facing: Math.PI, seated: false },
  ])
  const presenter: Placement = { position: [whiteboard[0] - 0.5, 0, table.z], facing: -Math.PI / 2, seated: false, label: 'Presenting at the whiteboard' }
  return { minX, maxX: MEETING_ROOM_MAX_X, minZ: MEETING_ROOM_MIN_Z, maxZ: building.maxZ, table, tv: [x1 - 0.75, 0, table.z], whiteboard, seats: [presenter, ...seated, ...standing] }
}

/** The n-th place in the meeting room (0-based): the whiteboard, then the chairs, then standing room. */
export function meetingSeat(index: number, layout: OfficeLayout = DEFAULT_LAYOUT): Placement {
  const { seats } = layout.meetingRoom
  return seats[index % seats.length]
}

/**
 * Where a station stands: a desk (seat n uses desk n; desks have no names), a place at the
 * meeting table (`meetingIndex` counts the agents already there), or a lounge seat.
 */
export function placementFor(station: OfficeStation, layout: OfficeLayout = DEFAULT_LAYOUT, meetingIndex = 0): Placement {
  const seat = Math.max(station.seat, 1) - 1
  if (station.stationType === 'child' && station.room === 'Workspace') {
    // Free profile desks first, then the lantai-3 workstations, paged when the overflow is large.
    const spot = layout.childWorkSpots[seat]
    if (spot) {
      if (spot[1] !== FLOOR3_HEIGHT) return { position: [spot[0], spot[1], spot[2]], facing: 0, seated: station.state === 'Working' }
      let overflowIndex = 0
      for (let index = 0; index < seat; index += 1) if (layout.childWorkSpots[index]?.[1] === FLOOR3_HEIGHT) overflowIndex += 1
      const hidden = Math.floor(overflowIndex / WORKER_DESK_CAPACITY) !== layout.workerDeskPage
      const facing = layout.workerTable.slots.find((slot) => slot.position[0] === spot[0] && slot.position[2] === spot[2])?.facing ?? 0
      return { position: [spot[0], spot[1], spot[2]], facing, seated: station.state === 'Working', ...(hidden ? { hidden: true } : {}) }
    }
    const slot = layout.workerTable.slots[seat % WORKER_DESK_CAPACITY]
    const hidden = Math.floor(seat / WORKER_DESK_CAPACITY) !== layout.workerDeskPage
    return { position: slot.position, facing: slot.facing, seated: station.state === 'Working', ...(hidden ? { hidden: true } : {}) }
  }
  if (station.room === 'Selesai') {
    const placed = layout.workerLoungeSeats[seat] ?? workerLoungeSeatAt(seat, layout.workerLoungePage, loungeSeatOrder(layout.workerLoungeClusters, layout.camera))
    return { ...placed, label: station.privacy === 'locked' ? undefined : (station.completionStatus ?? 'Completed') }
  }
  if (station.room === 'Lounge') {
    const [x, y, z] = LOUNGE_SEATS[seat % LOUNGE_SEATS.length]
    return { position: [x, y, z], facing: LOUNGE_FACING[seat % LOUNGE_SEATS.length], seated: true }
  }
  if (station.roomPosition === 'meeting-area') return meetingSeat(meetingIndex, layout)
  const [x, y, z] = layout.desks[seat % layout.desks.length]
  return { position: [x, y, z - 0.75], facing: 0, seated: station.state === 'Working' || station.state === 'Reviewing' }
}

/** Shared-table laptop indexes that belong to a visible active worker on the current page. */
export function visibleWorkerDeskSlots(stations: OfficeStation[], layout: OfficeLayout): number[] {
  const active = new Set<number>()
  for (const station of stations) {
    if (station.stationType !== 'child' || station.room !== 'Workspace') continue
    const placed = placementFor(station, layout)
    if (placed.hidden || floorOf(placed.position) !== 3) continue
    const index = layout.workerTable.slots.findIndex((slot) => slot.position[0] === placed.position[0] && slot.position[2] === placed.position[2])
    if (index >= 0) active.add(index)
  }
  return [...active].sort((a, b) => a - b)
}

const inGameRoom = ([x, z]: [number, number]) => x > GAME_ROOM.minX && x < GAME_ROOM.maxX && z > GAME_ROOM.minZ && z < GAME_ROOM.maxZ
const inLounge = ([x, z]: [number, number]) => x > 1.5 && x < 7.8 && z < -0.6

/**
 * Waypoints from one spot to another, so agents walk around furniture instead of through it:
 * inside along the aisle (lounge spots via the lounge lane), in or out through the entrance,
 * along the sidewalk, and up the gang's lane to the street food. The last point is always the
 * destination.
 */
export function walkPath(from: [number, number], to: [number, number], layout: OfficeLayout = DEFAULT_LAYOUT): [number, number][] {
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.3) return [to]
  return simplify(from, groundRoute(from, to, layout), to)
}

function groundRoute(from: [number, number], to: [number, number], layout: OfficeLayout): [number, number][] {
  const { building, sideLaneX } = layout
  const outside = (point: [number, number]) => point[1] > building.maxZ || point[0] < building.minX || (point[0] > building.maxX && !inGameRoom(point))
  const inGang = ([x]: [number, number]) => x < building.minX
  const route: [number, number][] = [from]
  const room = layout.meetingRoom
  const inMeetingRoom = ([x, z]: [number, number]) => x > room.minX && x < room.maxX && z > room.minZ && z < room.maxZ
  // In the meeting room: along the lane behind the chairs (or past the table's end) to the door.
  const meetingExit = ([x, z]: [number, number]): [number, number][] => x > room.table.x2 ? [[MEETING_DOOR_X, z], [MEETING_DOOR_X, AISLE_Z]]
    : z > room.table.z ? [[x, MEETING_FRONT_LANE_Z], [MEETING_DOOR_X, MEETING_FRONT_LANE_Z], [MEETING_DOOR_X, AISLE_Z]]
      : [[x, MEETING_BACK_LANE_Z], [MEETING_DOOR_X, MEETING_BACK_LANE_Z], [MEETING_DOOR_X, AISLE_Z]]
  const toAisle = (point: [number, number]): [number, number][] => inGameRoom(point) ? [[point[0], GAME_LANE_Z], [LOUNGE_LANE_X, GAME_LANE_Z], [LOUNGE_LANE_X, AISLE_Z]]
    : inLounge(point) ? [[LOUNGE_LANE_X, point[1]], [LOUNGE_LANE_X, AISLE_Z]] : inMeetingRoom(point) ? meetingExit(point) : [[point[0], AISLE_Z]]
  const toSidewalk = (point: [number, number]): [number, number][] => inGang(point) ? [[sideLaneX, point[1]], [sideLaneX, SIDEWALK_Z]] : [[point[0], SIDEWALK_Z]]
  if (!outside(from) && !outside(to)) {
    route.push(...toAisle(from), ...toAisle(to).reverse())
  } else if (inGang(from) && inGang(to)) {
    route.push([sideLaneX, from[1]], [sideLaneX, to[1]])
  } else if (outside(from) && outside(to)) {
    route.push(...toSidewalk(from), ...toSidewalk(to).reverse())
  } else if (outside(to)) {
    route.push(...toAisle(from), [ENTRANCE_X, AISLE_Z], [ENTRANCE_X, SIDEWALK_Z], ...toSidewalk(to).reverse())
  } else {
    route.push(...toSidewalk(from), [ENTRANCE_X, SIDEWALK_Z], [ENTRANCE_X, AISLE_Z], ...toAisle(to).reverse())
  }
  route.push(to)
  return route
}

/** Waypoints on lantai 2: along its aisle, into the bedroom between the bed columns, and out
 * through the sliding door onto the balcony. */
function upperRoute(from: [number, number], to: [number, number], layout: OfficeLayout): [number, number][] {
  const onBalcony = ([, z]: [number, number]) => z > BALCONY.minZ
  const doorX = (BALCONY_DOOR.fromX + BALCONY_DOOR.toX) / 2
  const inBedroom = ([x, z]: [number, number]) => x < PARTITION_X && z < -0.3
  // Beds share columns, so the back row is reached through the gap beside its column.
  const gapX = (x: number) => Math.min(x + DESK_PITCH / 2, PARTITION_X - 0.3)
  const toAisle = (point: [number, number]): [number, number][] => onBalcony(point) ? [[point[0], BALCONY_LANE_Z], [doorX, BALCONY_LANE_Z], [doorX, AISLE_Z]]
    : inBedroom(point) ? [[gapX(point[0]), point[1]], [gapX(point[0]), AISLE_Z]] : [[point[0], AISLE_Z]]
  void layout
  return [from, ...toAisle(from), ...toAisle(to).reverse(), to]
}

/** Waypoints on lantai 3: out of a desk or lounge group to the desk aisle, the central spine,
 * the front lane and the stair landing, so agents do not cut across the floor between areas. */
function workerRoute(from: [number, number], to: [number, number], layout: OfficeLayout): [number, number][] {
  const nearest = (values: number[], value: number) => values.reduce((best, item) => (Math.abs(item - value) < Math.abs(best - value) ? item : best), values[0])
  const nobar = layout.workerLoungeClusters[layout.workerNobar.clusterIndex]
  const aisle = nobar.center[1]
  const inNobar = ([x, z]: [number, number]) => x >= WORKER_LANDING_X && z >= nobar.bounds.minZ
  if (inNobar(from) && inNobar(to)) return [from, [from[0], aisle], [to[0], aisle], to]
  const hub = ([x, z]: [number, number]): [number, number][] => {
    if (x >= nobar.bounds.minX && z >= nobar.bounds.minZ) {
      return [[x, aisle], [WORKER_LANDING_X, aisle], [WORKER_LANDING_X, WORKER_FRONT_LANE_Z], [WORKER_SPINE_X, WORKER_FRONT_LANE_Z], [WORKER_SPINE_X, WORKER_DESK_AISLE_Z]]
    }
    if (z > 0.9) return [[x, WORKER_FRONT_LANE_Z], [WORKER_SPINE_X, WORKER_FRONT_LANE_Z], [WORKER_SPINE_X, WORKER_DESK_AISLE_Z]]
    if (x < -2.3) {
      const gapX = nearest(WORKER_DESK_GAPS_X, x)
      return [[gapX, z], [gapX, WORKER_DESK_AISLE_Z], [WORKER_SPINE_X, WORKER_DESK_AISLE_Z]]
    }
    const gapX = nearest(WORKER_GAP_XS, x)
    return [[gapX, z], [gapX, WORKER_DESK_AISLE_Z], [WORKER_SPINE_X, WORKER_DESK_AISLE_Z]]
  }
  return [from, ...hub(from), ...hub(to).reverse(), to]
}

const floorRoute = (floor: Floor, from: [number, number], to: [number, number], layout: OfficeLayout): [number, number][] =>
  floor === 1 ? groundRoute(from, to, layout) : floor === 2 ? upperRoute(from, to, layout) : workerRoute(from, to, layout)

/**
 * Waypoints between any two spots, on any floor (y is the floor height). Changing floors goes by
 * the stairs: along the floor to the foot (or head) of the flight, up (or down) it, and on. The
 * two flights share one stairwell, so lantai 1 to lantai 3 climbs both in turn.
 */
export function walkPath3(from: Vec3, to: Vec3, layout: OfficeLayout = DEFAULT_LAYOUT): Vec3[] {
  const flat = ([x, , z]: Vec3): [number, number] => [x, z]
  const fromFloor = floorOf(from)
  const toFloor = floorOf(to)
  const route = (floor: Floor, a: [number, number], b: [number, number]): [number, number][] => {
    const distance = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (distance < 0.05) return []
    return distance < 0.3 ? [b] : simplify(a, floorRoute(floor, a, b, layout), b)
  }
  const onFloor = (floor: Floor, waypoints: [number, number][]): Vec3[] => waypoints.map(([x, z]) => [x, floorElevation(floor), z])
  if (fromFloor === toFloor) {
    const waypoints = route(fromFloor, flat(from), flat(to))
    const points = onFloor(fromFloor, waypoints.length > 0 ? waypoints : [flat(to)])
    return points.map((point, index) => index === points.length - 1 ? to : point)
  }
  const points: Vec3[] = [from]
  let floor = fromFloor
  let current = flat(from)
  while (floor !== toFloor) {
    const up = floor < toFloor
    const flight = up ? FLIGHTS[floor - 1] : FLIGHTS[floor - 2]
    points.push(...onFloor(floor, route(floor, current, LANDINGS[floor])))
    if (up) {
      points.push([flight.lowX, floorElevation(flight.from), STAIRS.z], [flight.highX, floorElevation(flight.to), STAIRS.z])
      floor = flight.to
    } else {
      points.push([flight.highX, floorElevation(flight.to), STAIRS.z], [flight.lowX, floorElevation(flight.from), STAIRS.z])
      floor = flight.from
    }
    current = LANDINGS[floor]
  }
  points.push(...onFloor(floor, route(floor, current, flat(to))))
  const result = dedupePoints(points)
  const last = result[result.length - 1]
  if (last && last !== to && samePoint(last, to)) result[result.length - 1] = to
  else if (last !== to) result.push(to)
  return result
}

const samePoint = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.001

/** Drops waypoints that repeat the one before them (a landing shared by two flights, for instance). */
function dedupePoints(points: Vec3[]): Vec3[] {
  const result: Vec3[] = []
  for (const point of points) {
    const last = result[result.length - 1]
    if (!last || !samePoint(point, last)) result.push(point)
  }
  return result
}

function simplify(from: [number, number], route: [number, number][], to: [number, number]): [number, number][] {
  // Drop waypoints that do not move the agent somewhere new, then any middle point of three on
  // one straight line (so going out to the aisle and straight back becomes one straight walk).
  const points: [number, number][] = [from]
  for (const point of route.slice(1)) {
    const last = points[points.length - 1]
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) > 0.2) points.push(point)
  }
  const aligned = (a: [number, number], b: [number, number], c: [number, number]) => (Math.abs(a[0] - b[0]) < 0.01 && Math.abs(b[0] - c[0]) < 0.01) || (Math.abs(a[1] - b[1]) < 0.01 && Math.abs(b[1] - c[1]) < 0.01)
  for (let index = 1; index < points.length - 1;) {
    if (aligned(points[index - 1], points[index], points[index + 1])) points.splice(index, 1)
    else index += 1
  }
  const path = points.slice(1)
  if (path.length === 0 || path[path.length - 1] !== to) path.push(to)
  return path
}

/** How long an idle agent stays at one stop (walking included). */
export const IDLE_STOP_MS = 32_000
export const IDLE_ROUTE = ['lounge', 'galon', 'balkon', 'game', 'bakso', 'tidur', 'jalan', 'arcade', 'lesehan', 'kopi', 'dapur', 'balkon', 'game', 'tidur']

export interface IdleAssignment { stop: IdleStop; placement: Placement }

/**
 * Where each idle agent is at a given time. Purely decorative and deterministic (only the clock
 * and the seats matter, never agent data): each seat starts at a different point of the route, and
 * an agent whose stop is already full moves on along the route, so nobody shares a spot while
 * free ones remain.
 */
export function idlePlan(seats: number[], time: number, layout: OfficeLayout = DEFAULT_LAYOUT, sleepers: number[] = []): Map<number, IdleAssignment> {
  const plan = new Map<number, IdleAssignment>()
  const taken = new Map<string, number>()
  const step = Math.floor(time / IDLE_STOP_MS)
  const stopAt = (index: number) => layout.idleStops.find((item) => item.key === IDLE_ROUTE[index % IDLE_ROUTE.length])!
  // Sleepers (when the viewer sends idle agents to bed) stay in bed; they take the first beds.
  const beds = layout.idleStops.find((item) => item.key === 'tidur')!
  for (const seat of [...sleepers].sort((a, b) => a - b)) {
    const used = taken.get('tidur') ?? 0
    taken.set('tidur', used + 1)
    plan.set(seat, { stop: beds, placement: beds.spots[used % beds.spots.length] })
  }
  for (const seat of [...seats].filter((item) => !plan.has(item)).sort((a, b) => a - b)) {
    const start = step + (Math.max(seat, 1) - 1) * 3
    let stop = stopAt(start)
    for (let offset = 0; offset < IDLE_ROUTE.length; offset += 1) {
      const candidate = stopAt(start + offset)
      if ((taken.get(candidate.key) ?? 0) < candidate.spots.length) { stop = candidate; break }
    }
    const used = taken.get(stop.key) ?? 0
    taken.set(stop.key, used + 1)
    plan.set(seat, { stop, placement: stop.spots[used % stop.spots.length] })
  }
  return plan
}

/** One idle agent on its own. */
export function idleStop(seat: number, time: number, layout: OfficeLayout = DEFAULT_LAYOUT): IdleAssignment {
  return idlePlan([seat], time, layout).get(seat)!
}

/** Keeps a panned camera target inside the office grounds. */
export function clampTarget(x: number, z: number, bounds: OfficeLayout['pan'] = DEFAULT_LAYOUT.pan): [number, number] {
  return [Math.min(Math.max(x, bounds.minX), bounds.maxX), Math.min(Math.max(z, bounds.minZ), bounds.maxZ)]
}

/**
 * Identity of the 3D orbit controls: only the profile crew remounts them, so children starting or
 * finishing leave the user's camera position and orientation alone.
 */
export const controlsKey = (layout: OfficeLayout) => `${layout.deskCount}`

/** The stock office (three agents), for callers that do not know the crew size. */
export const DEFAULT_LAYOUT = createLayout(3)
export const BUILDING = DEFAULT_LAYOUT.building
export const SIDE_LANE_X = DEFAULT_LAYOUT.sideLaneX
export const PAN_BOUNDS = DEFAULT_LAYOUT.pan
export const IDLE_STOPS = DEFAULT_LAYOUT.idleStops
export const DESKS = DEFAULT_LAYOUT.desks