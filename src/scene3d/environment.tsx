import { useMemo } from 'react'
import { ARCADES, BALCONY, BALCONY_DOOR, BALCONY_TABLE, BATHROOM, BEANBAGS, CARROM, COFFEE_TABLE, ENTRANCE_X, FLAG, FLOOR_HEIGHT, FLOOR3_HEIGHT, type Floor as FloorNumber, GAME_DOOR, GAME_ROOM, GAME_TV, HAMMOCK, LESEHAN_TABLE, LOUNGE_PARTITION_END_Z, MEETING_DOOR_X, PARTITION_X, PING_PONG, SOFA, STAIRS, STAIRS_L3, STALL_ROTATION, trees, WORKER_LOUNGE_TABLE_SCALE, type OfficeLayout, TV, type Vec3 } from '../office3d-layout.ts'
import { AcOutdoorUnit, AirConditioner, ArcadeCabinet, Armchair, BathroomFittings, Beanbag, Bed, Bookshelf, CarromTable, ClothesLine, CoffeeTable, Cyl, FlagPole, FloorCushion, Fridge, GalonDispenser, Gerobak, Hammock, KopiSepeda, LongTable, LowTable, Nightstand, OfficeChair, OfficeLight, PantryCounter, PingPongTable, Plant, Railing, RattanChair, RBox, SideTable, Sofa, Staircase, StreetLamp, StringLights, Television, Tree, Vendor, WallClock, Wardrobe, WaterTank, Whiteboard } from './props.tsx'
import { FootballTV } from './FootballTV.tsx'
import { asphalt, carpet, grass, pavingStones, signTexture, tileFloor, woodFloor } from './textures.ts'

// The building (floors, walls, windows, furniture) and its surroundings (yard, sidewalk,
// street food, the flag and the road). In the evening (dark theme) the lamps come on. Walls facing the camera are kept low, like a
// cut-away dollhouse, so the inside stays visible from any angle the controls allow.

const WALL = '#efe6d6'
const WALL_TOP = '#d9cdb8'
const WALL_HEIGHT = 2.6
const THICK = 0.25

function Floor({ position, size, map, color = '#ffffff', roughness = 0.8 }: { position: Vec3; size: [number, number]; map?: ReturnType<typeof woodFloor>; color?: string; roughness?: number }) {
  return <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
    <planeGeometry args={size}/>
    <meshStandardMaterial map={map} color={color} roughness={roughness}/>
  </mesh>
}

function Wall({ from, to, height = WALL_HEIGHT }: { from: [number, number]; to: [number, number]; height?: number }) {
  const [x1, z1] = from
  const [x2, z2] = to
  const length = Math.hypot(x2 - x1, z2 - z1)
  const angle = Math.atan2(z2 - z1, x2 - x1)
  return <group position={[(x1 + x2) / 2, 0, (z1 + z2) / 2]} rotation={[0, -angle, 0]}>
    <RBox position={[0, height / 2, 0]} size={[length + THICK, height, THICK]} radius={0.02} color={WALL} roughness={0.9}/>
    <RBox position={[0, height + 0.02, 0]} size={[length + THICK + 0.02, 0.05, THICK + 0.04]} radius={0.01} color={WALL_TOP}/>
  </group>
}

function Window({ position, width = 1.8, night }: { position: Vec3; width?: number; night: boolean }) {
  return <group position={position}>
    <RBox position={[0, 0, 0]} size={[width + 0.12, 1.22, 0.12]} radius={0.02} color="#5a4636"/>
    <mesh position={[0, 0, 0.065]}><planeGeometry args={[width, 1.1]}/><meshStandardMaterial color={night ? '#2d3f5c' : '#9fd3ea'} emissive={night ? '#1c2c4a' : '#6fb6d6'} emissiveIntensity={0.35} roughness={0.05} metalness={0.2}/></mesh>
    <RBox position={[0, 0, 0.08]} size={[0.05, 1.1, 0.03]} radius={0.01} color="#5a4636"/>
  </group>
}

/** A glass pane along x = const, from `bottom` up to near the top of the walls. */
function Glass({ x, fromZ, toZ, bottom }: { x: number; fromZ: number; toZ: number; bottom: number }) {
  const top = WALL_HEIGHT - 0.2
  return <RBox position={[x, (bottom + top) / 2, (fromZ + toZ) / 2]} size={[0.05, top - bottom, Math.abs(toZ - fromZ)]} radius={0.01} color="#cfe8ee" opacity={0.25} roughness={0.05} shadow={false}/>
}

/** The game room wing: ping-pong, arcade machines, a console corner and a karambol board. */
function GameRoom({ night }: { night: boolean }) {
  const { minX, maxX, minZ, maxZ } = GAME_ROOM
  const floor = useMemo(() => carpet('#3b4170', [3, 3]), [])
  return <group>
    <Floor position={[(minX + maxX) / 2, 0.006, (minZ + maxZ) / 2]} size={[maxX - minX, maxZ - minZ]} map={floor} roughness={0.9}/>
    <Wall from={[minX, minZ]} to={[maxX, minZ]}/>
    <Wall from={[maxX, minZ]} to={[maxX, maxZ]}/>
    <Wall from={[minX, maxZ]} to={[maxX, maxZ]} height={0.55}/>
    <group rotation={[0, -Math.PI / 2, 0]} position={[maxX - 0.14, 1.55, -2.2]}><Window position={[0, 0, 0]} width={1.6} night={night}/></group>
    <PingPongTable position={PING_PONG}/>
    {ARCADES.map((position, index) => <ArcadeCabinet key={index} position={position} color={index === 0 ? '#c62828' : '#1d4ed8'}/>)}
    <RBox position={[GAME_TV[0], 0.25, GAME_TV[2] + 0.2]} size={[1.8, 0.5, 0.4]} radius={0.03} color="#1f2328"/>
    <RBox position={[GAME_TV[0] - 0.3, 0.55, GAME_TV[2] + 0.2]} size={[0.36, 0.08, 0.26]} radius={0.02} color="#f2f2f2"/>
    <Television position={[GAME_TV[0], 1.35, GAME_TV[2] + 0.02]}/>
    {BEANBAGS.map((position, index) => <Beanbag key={index} position={position} color={index === 0 ? '#e76f51' : '#2a9d8f'}/>)}
    <CarromTable position={CARROM}/>
    <Plant position={[maxX - 0.5, 0, maxZ - 0.5]} size={0.9}/>
    <AirConditioner position={[(minX + maxX) / 2 - 0.6, 2.3, minZ + 0.125]}/>
    {[[PING_PONG[0], 2.4, PING_PONG[2]], [ARCADES[0][0] + 0.5, 2.4, -3.6], [GAME_TV[0], 2.4, -3.6]].map((position) => <OfficeLight key={position.join(',')} position={position as Vec3} night={night}/>)}
  </group>
}

function Building({ night, layout }: { night: boolean; layout: OfficeLayout }) {
  const { minX, maxX, minZ, maxZ } = layout.building
  const wood = useMemo(() => woodFloor([4, 4]), [])
  const tiles = useMemo(() => tileFloor([3, 5]), [])
  const rug = useMemo(() => carpet('#5b7c8c', [2, 2]), [])
  const meetingRug = useMemo(() => carpet('#8a4b3c', [2, 2]), [])
  return <group>
    {/* Floors: parquet everywhere, tiles in the pantry, rugs in the lounge and meeting area */}
    <Floor position={[(minX + maxX) / 2, 0.005, (minZ + maxZ) / 2]} size={[maxX - minX, maxZ - minZ]} map={wood} roughness={0.55}/>
    <Floor position={[8.35, 0.01, 1.4]} size={[2.3, 5.4]} map={tiles} roughness={0.35}/>
    <Floor position={[4.6, 0.012, -2.9]} size={[4.4, 2.8]} map={rug}/>
    <Floor position={[(layout.meetingRoom.minX + layout.meetingRoom.maxX) / 2, 0.012, (layout.meetingRoom.minZ + layout.meetingRoom.maxZ) / 2]} size={[layout.meetingRoom.maxX - layout.meetingRoom.minX - 0.3, layout.meetingRoom.maxZ - layout.meetingRoom.minZ - 0.3]} map={meetingRug}/>
    {/* Full-height back and left walls, low walls towards the camera */}
    <Wall from={[minX, minZ]} to={[maxX, minZ]}/>
    <Wall from={[minX, minZ]} to={[minX, maxZ]}/>
    {/* Right wall: the lounge side opens into the game room through a door, glass above */}
    <Wall from={[maxX, minZ]} to={[maxX, GAME_DOOR.fromZ]} height={1.1}/>
    <Wall from={[maxX, GAME_DOOR.toZ]} to={[maxX, maxZ]} height={1.1}/>
    <Glass x={maxX} fromZ={minZ} toZ={GAME_DOOR.fromZ} bottom={1.1}/>
    <Glass x={maxX} fromZ={GAME_DOOR.toZ} toZ={GAME_ROOM.maxZ} bottom={1.1}/>
    {/* Glass partition that makes the lounge its own room */}
    <Wall from={[PARTITION_X, minZ]} to={[PARTITION_X, LOUNGE_PARTITION_END_Z]} height={0.9}/>
    <Glass x={PARTITION_X} fromZ={minZ} toZ={LOUNGE_PARTITION_END_Z} bottom={0.9}/>
    <Wall from={[minX, maxZ]} to={[4.9, maxZ]} height={0.55}/>
    <Wall from={[6.7, maxZ]} to={[maxX, maxZ]} height={0.55}/>
    {/* Meeting room: glass-topped half walls with a door by the aisle, and a planter row by the lounge */}
    <MeetingRoom layout={layout} night={night}/>
    {[1.3, 2.3, 3.3].map((z) => <Plant key={z} position={[0.9, 0, z]} size={0.8}/>)}
    {/* Windows on the back and left walls */}
    {[-7, -3.6, 1.4, 6.6].map((x) => <Window key={x} position={[x, 1.55, minZ + 0.14]} night={night}/>)}
    {[-3].map((z) => <group key={z} rotation={[0, Math.PI / 2, 0]} position={[minX + 0.14, 1.55, z]}><Window position={[0, 0, 0]} width={1.6} night={night}/></group>)}
    {/* Workspace */}
    <Bookshelf position={[minX + 0.35, 0, -0.9]} rotation={Math.PI / 2}/>
    <Plant position={[minX + 0.5, 0, -4.6]}/>
    <Plant position={[-0.4, 0, -4.7]} size={0.9}/>
    <WallClock position={[-3.6, 2.35, minZ + 0.14]}/>
    {/* Lounge */}
    <Sofa position={SOFA} rotation={Math.PI}/>
    {/* Armchairs sit exactly behind the lounge seats agents use (LOUNGE_SEATS 2 and 3) */}
    <Armchair position={[2.1, 0, -2.9]} rotation={Math.PI / 2} color="#d9784a"/>
    <Armchair position={[7.1, 0, -2.9]} rotation={-Math.PI / 2} color="#3d7fd6"/>
    <CoffeeTable position={COFFEE_TABLE}/>
    <RBox position={[TV[0], 0.3, TV[2]]} size={[1.8, 0.6, 0.45]} radius={0.03} color="#6b4a32"/>
    <Television position={[TV[0], 1.35, minZ + 0.17]}/>
    <Plant position={[2.1, 0, -4.6]}/>
    {/* Pantry: galon dispenser, fridge and counter */}
    <GalonDispenser position={[maxX - 0.45, 0, -0.4]} rotation={-Math.PI / 2}/>
    <Fridge position={[maxX - 0.5, 0, 0.6]} rotation={-Math.PI / 2}/>
    <PantryCounter position={[maxX - 0.45, 0, 2.6]} rotation={-Math.PI / 2}/>
    {/* Split ACs high on the walls */}
    <AirConditioner position={[-5.3, 2.3, minZ + 0.125]}/>
    <AirConditioner position={[TV[0], 2.3, minZ + 0.125]}/>
    <AirConditioner position={[minX + 0.125, 2.3, 2.6]} rotation={Math.PI / 2}/>
    {/* Office lights: suspended cool-white LED bars */}
    {[...layout.desks.map(([x, , z]): Vec3 => [x, 2.4, z + 0.2]), [(layout.meetingRoom.table.x1 + layout.meetingRoom.table.x2) / 2, 2.4, layout.meetingRoom.table.z] as Vec3, [COFFEE_TABLE[0], 2.4, COFFEE_TABLE[2] + 0.4] as Vec3, [8.2, 2.4, 1.2] as Vec3].map((position) => <OfficeLight key={position.join(',')} position={position} night={night}/>)}
    <Stairs/>
    <GameRoom night={night}/>
  </group>
}

/** A glass pane along z = const, from `bottom` to near the top of the walls. */
function GlassAlongX({ z, fromX, toX, bottom }: { z: number; fromX: number; toX: number; bottom: number }) {
  const top = WALL_HEIGHT - 0.2
  return <RBox position={[(fromX + toX) / 2, (bottom + top) / 2, z]} size={[Math.abs(toX - fromX), top - bottom, 0.05]} radius={0.01} color="#cfe8ee" opacity={0.25} roughness={0.05} shadow={false}/>
}

/** The meeting room: long table and chairs, a TV showing a slide on the left wall, a whiteboard. */
function MeetingRoom({ layout, night }: { layout: OfficeLayout; night: boolean }) {
  const { minX, maxX, minZ, maxZ, table, tv, whiteboard, seats } = layout.meetingRoom
  const door = { from: MEETING_DOOR_X - 0.45, to: MEETING_DOOR_X + 0.45 }
  const chairs = seats.filter((seat) => seat.seated)
  return <group>
    {/* Right wall towards the lounge side, and the aisle-side wall with its door */}
    <Wall from={[maxX, minZ]} to={[maxX, maxZ]} height={0.9}/>
    <Glass x={maxX} fromZ={minZ} toZ={maxZ} bottom={0.9}/>
    {/* Its own left wall when the room is narrower than the building */}
    {minX > layout.building.minX + 0.1 && <><Wall from={[minX, minZ]} to={[minX, maxZ]} height={0.9}/><Glass x={minX} fromZ={minZ} toZ={maxZ} bottom={0.9}/></>}
    <Wall from={[minX, minZ]} to={[door.from, minZ]} height={0.9}/>
    <Wall from={[door.to, minZ]} to={[maxX, minZ]} height={0.9}/>
    <GlassAlongX z={minZ} fromX={minX} toX={door.from} bottom={0.9}/>
    <GlassAlongX z={minZ} fromX={door.to} toX={maxX} bottom={0.9}/>
    <RBox position={[MEETING_DOOR_X, WALL_HEIGHT - 0.15, minZ]} size={[0.95, 0.1, 0.12]} radius={0.02} color={WALL_TOP}/>
    <LongTable position={[(table.x1 + table.x2) / 2, 0, table.z]} length={table.x2 - table.x1}/>
    {chairs.map(({ position: [x, , z], facing }) => <OfficeChair key={`${x},${z}`} position={[x, 0, z]} rotation={facing}/>)}
    {/* TV on a stand at the table's left end, showing a slide */}
    <group position={[tv[0], 0, tv[2]]} rotation={[0, Math.PI / 2, 0]}>
      <RBox position={[0, 0.03, 0]} size={[0.9, 0.05, 0.5]} radius={0.02} color="#2a2f33"/>
      <RBox position={[0, 0.75, -0.08]} size={[0.1, 1.45, 0.08]} radius={0.02} color="#3a3f44" metalness={0.5}/>
      <group position={[0, 1.45, 0]}>
      <Television position={[0, 0, 0]}/>
      <RBox position={[0, 0.36, 0.05]} size={[1.6, 0.14, 0.004]} radius={0.004} color="#f4f1ea" emissive="#f4f1ea" emissiveIntensity={night ? 0.8 : 0.3} shadow={false}/>
      {[0.25, 0.45, 0.32, 0.6].map((height, index) => <RBox key={index} position={[-0.45 + index * 0.3, -0.38 + height / 2, 0.05]} size={[0.18, height, 0.004]} radius={0.004} color={['#e9c46a', '#2a9d8f', '#e76f51', '#8fd18a'][index]} emissive={['#e9c46a', '#2a9d8f', '#e76f51', '#8fd18a'][index]} emissiveIntensity={night ? 0.7 : 0.25} shadow={false}/>)}
      </group>
    </group>
    <Whiteboard position={whiteboard} rotation={-Math.PI / 2}/>
    <Plant position={[maxX - 0.4, 0, maxZ - 0.45]} size={0.8}/>
  </group>
}

function Stairs() {
  return <Staircase position={[STAIRS.lowX, 0, STAIRS.z]} run={STAIRS.highX - STAIRS.lowX} rise={FLOOR_HEIGHT} width={STAIRS.width}/>
}

/** A glass pane along z = const (front walls), from `bottom` to `top`. */
function GlassZ({ z, fromX, toX, bottom, top }: { z: number; fromX: number; toX: number; bottom: number; top: number }) {
  return <RBox position={[(fromX + toX) / 2, (bottom + top) / 2, z]} size={[Math.abs(toX - fromX), top - bottom, 0.05]} radius={0.01} color="#cfe8ee" opacity={0.25} roughness={0.05} shadow={false}/>
}

/**
 * Lantai 1 seen from lantai 2: the building closed up to full height (no cut-away), the game room
 * with its roof and tandon air, and the stairs visible through the stairwell.
 */
function BuildingShell({ night, layout }: { night: boolean; layout: OfficeLayout }) {
  const { minX, maxX, minZ, maxZ } = layout.building
  const g = GAME_ROOM
  return <group>
    <Wall from={[minX, minZ]} to={[maxX, minZ]}/>
    <Wall from={[minX, minZ]} to={[minX, maxZ]}/>
    <Wall from={[maxX, minZ]} to={[maxX, maxZ]}/>
    <Wall from={[minX, maxZ]} to={[4.9, maxZ]}/>
    <Wall from={[6.7, maxZ]} to={[maxX, maxZ]}/>
    {/* Glass entrance doors and shop windows facing the street */}
    <GlassZ z={maxZ} fromX={4.9} toX={6.7} bottom={0} top={2.3}/>
    <RBox position={[ENTRANCE_X, 2.45, maxZ]} size={[1.9, 0.3, 0.3]} radius={0.02} color={WALL_TOP}/>
    {[-7, -3.6, -0.2, 2.6, 8.1].filter((x) => x > minX + 1).map((x) => <Window key={x} position={[x, 1.45, maxZ + 0.14]} night={night}/>)}
    {[-3, 0.6, 3].map((z) => <group key={z} rotation={[0, -Math.PI / 2, 0]} position={[minX - 0.14, 1.45, z]}><Window position={[0, 0, 0]} width={1.6} night={night}/></group>)}
    {/* Game room: full walls and a flat roof with the water tank */}
    <Wall from={[g.minX, g.minZ]} to={[g.maxX, g.minZ]}/>
    <Wall from={[g.maxX, g.minZ]} to={[g.maxX, g.maxZ]}/>
    <Wall from={[g.minX, g.maxZ]} to={[g.maxX, g.maxZ]}/>
    {[11, 13.8].map((x) => <Window key={x} position={[x, 1.45, g.maxZ + 0.14]} width={1.4} night={night}/>)}
    <RBox position={[(g.minX + g.maxX) / 2, WALL_HEIGHT + 0.08, (g.minZ + g.maxZ) / 2]} size={[g.maxX - g.minX + 0.3, 0.16, g.maxZ - g.minZ + 0.3]} radius={0.02} color="#9a9a94" roughness={0.95}/>
    <WaterTank position={[14.2, WALL_HEIGHT + 0.16, -3.8]}/>
    <AcOutdoorUnit position={[11.2, WALL_HEIGHT + 0.16, -4.3]}/>
    <Stairs/>
  </group>
}

/** Lantai 2: dorm bedroom, lesehan corner, bathroom, and the balcony over the front. */
function UpperFloor({ night, layout }: { night: boolean; layout: OfficeLayout }) {
  const { minX, maxX, minZ, maxZ } = layout.building
  const wood = useMemo(() => woodFloor([4, 4]), [])
  const bedroomRug = useMemo(() => carpet('#6d5a8c', [3, 3]), [])
  const lesehanRug = useMemo(() => carpet('#8c3b3b', [2, 2]), [])
  const tiles = useMemo(() => tileFloor([2, 2]), [])
  const balconyTiles = useMemo(() => tileFloor([6, 1]), [])
  // The slab, leaving the stairwell open: [minX, maxX, minZ, maxZ] pieces.
  const hole = { minX: STAIRS.highX, maxX: STAIRS.lowX, minZ: STAIRS.z - STAIRS.width / 2 - 0.05, maxZ: STAIRS.z + STAIRS.width / 2 + 0.05 }
  const slab: [number, number, number, number][] = [
    [minX, maxX, minZ, hole.minZ], [minX, hole.minX, hole.minZ, hole.maxZ], [hole.maxX, maxX, hole.minZ, hole.maxZ], [minX, maxX, hole.maxZ, maxZ],
    [minX, maxX, BALCONY.minZ, BALCONY.maxZ],
  ]
  const blankets = ['#3d7fd6', '#e76f51', '#2a9d8f', '#e9c46a', '#8d5bc1', '#d64545']
  const doorX = (BALCONY_DOOR.fromX + BALCONY_DOOR.toX) / 2
  const balconyPosts = [minX + 0.15, (minX + maxX) / 2, maxX - 0.15]
  const H = FLOOR_HEIGHT
  return <group>
    {/* Balcony columns down to the sidewalk (ruko style) and the frame for the string lights */}
    {balconyPosts.map((x) => <RBox key={x} position={[x, (H + 2.3) / 2, BALCONY.maxZ - 0.12]} size={[0.18, H + 2.3, 0.18]} radius={0.02} color={WALL}/>)}
    <RBox position={[(minX + maxX) / 2, H + 2.3, BALCONY.maxZ - 0.12]} size={[maxX - minX, 0.12, 0.14]} radius={0.02} color={WALL_TOP}/>
    <group position={[0, H, 0]}>
      {slab.map(([x1, x2, z1, z2]) => <RBox key={`${x1},${z1}`} position={[(x1 + x2) / 2, -0.11, (z1 + z2) / 2]} size={[x2 - x1, 0.22, z2 - z1]} radius={0.01} color="#cfc6b5"/>)}
      {slab.slice(0, 4).map(([x1, x2, z1, z2]) => <Floor key={`f${x1},${z1}`} position={[(x1 + x2) / 2, 0.005, (z1 + z2) / 2]} size={[x2 - x1, z2 - z1]} map={wood} roughness={0.55}/>)}
      <Floor position={[(minX + maxX) / 2, 0.005, (BALCONY.minZ + BALCONY.maxZ) / 2]} size={[maxX - minX, BALCONY.maxZ - BALCONY.minZ]} map={balconyTiles} roughness={0.5}/>
      <Floor position={[(minX + PARTITION_X) / 2, 0.012, -2.4]} size={[PARTITION_X - minX - 0.4, 5]} map={bedroomRug}/>
      <Floor position={[LESEHAN_TABLE[0], 0.012, LESEHAN_TABLE[2]]} size={[3.4, 2.8]} map={lesehanRug}/>
      <Floor position={[(BATHROOM.minX + BATHROOM.maxX) / 2, 0.012, (BATHROOM.minZ + BATHROOM.maxZ) / 2]} size={[BATHROOM.maxX - BATHROOM.minX, BATHROOM.maxZ - BATHROOM.minZ]} map={tiles} roughness={0.3}/>
      {/* Walls: full at the back and sides, glass sliding doors onto the balcony */}
      <Wall from={[minX, minZ]} to={[maxX, minZ]}/>
      <Wall from={[minX, minZ]} to={[minX, maxZ]}/>
      <Wall from={[maxX, minZ]} to={[maxX, maxZ]}/>
      <Wall from={[minX, maxZ]} to={[BALCONY_DOOR.fromX, maxZ]} height={0.3}/>
      <Wall from={[BALCONY_DOOR.toX, maxZ]} to={[maxX, maxZ]} height={0.3}/>
      <GlassZ z={maxZ} fromX={minX} toX={BALCONY_DOOR.fromX} bottom={0.3} top={2.2}/>
      <GlassZ z={maxZ} fromX={BALCONY_DOOR.toX} toX={maxX} bottom={0.3} top={2.2}/>
      {[-6, -2.4, 2.6].filter((x) => x > minX + 1).map((x) => <Window key={x} position={[x, 1.55, minZ + 0.14]} night={night}/>)}
      <group rotation={[0, -Math.PI / 2, 0]} position={[maxX - 0.14, 1.55, 0.6]}><Window position={[0, 0, 0]} width={1.6} night={night}/></group>
      {/* Bedroom: one bed per agent, a glass partition, wardrobes and bedside tables */}
      <Wall from={[PARTITION_X, minZ]} to={[PARTITION_X, LOUNGE_PARTITION_END_Z]} height={0.9}/>
      <Glass x={PARTITION_X} fromZ={minZ} toZ={LOUNGE_PARTITION_END_Z} bottom={0.9}/>
      {layout.beds.map(([x, , z], index) => <Bed key={index} position={[x, 0, z]} color={blankets[index % blankets.length]}/>)}
      {layout.beds.filter(([, , z]) => z < -3).map(([x], index) => <Nightstand key={index} position={[x - 0.85, 0, minZ + 0.4]} night={night}/>)}
      <Wardrobe position={[minX + 0.4, 0, 1.4]} rotation={Math.PI / 2}/>
      <Wardrobe position={[minX + 0.4, 0, 2.8]} rotation={Math.PI / 2}/>
      <AirConditioner position={[(minX + PARTITION_X) / 2, 2.3, minZ + 0.125]}/>
      {/* Lesehan corner */}
      <LowTable position={[LESEHAN_TABLE[0], 0, LESEHAN_TABLE[2]]}/>
      {[[-1, 0, '#e9c46a'], [1, 0, '#2a9d8f'], [0, -0.85, '#e76f51'], [0, 0.85, '#3d7fd6']].map(([dx, dz, color]) => <FloorCushion key={color as string} position={[LESEHAN_TABLE[0] + (dx as number), 0, LESEHAN_TABLE[2] + (dz as number)]} color={color as string}/>)}
      <Bookshelf position={[6.5, 0, minZ + 0.3]}/>
      <Plant position={[1.1, 0, minZ + 0.5]} size={0.9}/>
      <Plant position={[7.1, 0, 1.4]}/>
      {/* Bathroom: kamar mandi with a bak mandi */}
      <Wall from={[BATHROOM.minX, minZ]} to={[BATHROOM.minX, BATHROOM.maxZ]} height={1.9}/>
      <Wall from={[BATHROOM.minX, BATHROOM.maxZ]} to={[8, BATHROOM.maxZ]} height={1}/>
      <Wall from={[8.9, BATHROOM.maxZ]} to={[maxX, BATHROOM.maxZ]} height={1}/>
      <BathroomFittings position={[8.2, 0, -2.6]}/>
      {/* Railing around the stairwell, and the second flight up to Ruang Worker */}
      <Railing position={[(hole.minX + hole.maxX) / 2, 0, hole.minZ]} length={hole.maxX - hole.minX}/>
      <Railing position={[hole.maxX, 0, STAIRS.z]} length={hole.maxZ - hole.minZ} rotation={Math.PI / 2}/>
      <Staircase position={[STAIRS_L3.lowX, 0, STAIRS.z]} run={STAIRS_L3.highX - STAIRS_L3.lowX} rise={FLOOR_HEIGHT} width={STAIRS.width}/>
      {[...layout.beds.filter((_, index) => index % 2 === 0).map(([x, , z]): Vec3 => [x, 2.4, z + 0.6]), [LESEHAN_TABLE[0], 2.4, LESEHAN_TABLE[2]] as Vec3, [doorX, 2.4, 2] as Vec3].map((position) => <OfficeLight key={position.join(',')} position={position} night={night}/>)}
      {/* Balcony */}
      <Railing position={[(minX + maxX) / 2, 0, BALCONY.maxZ - 0.05]} length={maxX - minX}/>
      <Railing position={[minX + 0.05, 0, (BALCONY.minZ + BALCONY.maxZ) / 2]} length={BALCONY.maxZ - BALCONY.minZ} rotation={Math.PI / 2}/>
      <Railing position={[maxX - 0.05, 0, (BALCONY.minZ + BALCONY.maxZ) / 2]} length={BALCONY.maxZ - BALCONY.minZ} rotation={Math.PI / 2}/>
      <SideTable position={[BALCONY_TABLE[0], 0, BALCONY_TABLE[2]]}/>
      <RattanChair position={[BALCONY_TABLE[0] - 0.85, 0, BALCONY_TABLE[2]]} rotation={Math.PI / 2}/>
      <RattanChair position={[BALCONY_TABLE[0] + 0.85, 0, BALCONY_TABLE[2]]} rotation={-Math.PI / 2}/>
      <Hammock position={[HAMMOCK[0], 0, HAMMOCK[2]]}/>
      <ClothesLine position={[Math.max(minX + 1.6, -3.2), 0, 6.15]}/>
      <Plant position={[maxX - 0.5, 0, BALCONY.minZ + 0.5]} size={0.9}/>
      <Plant position={[minX + 0.5, 0, BALCONY.minZ + 0.5]} size={0.9}/>
      <StringLights position={[(minX + maxX) / 2, 2.15, BALCONY.maxZ - 0.12]} length={maxX - minX - 0.6} night={night}/>
    </group>
  </group>
}

function Outdoors({ night, layout }: { night: boolean; layout: OfficeLayout }) {
  // How far the building grew to the left for a larger crew; the grounds grow with it.
  const shift = layout.building.minX + 9.5
  const lawn = useMemo(() => grass([14, 12]), [])
  const road = useMemo(() => asphalt([8, 1]), [])
  const sidewalk = useMemo(() => pavingStones([14, 2]), [])
  const gang = useMemo(() => pavingStones([2, 5]), [])

  return <group>
    <Floor position={[shift / 2, -0.02, 2]} size={[60 - shift, 44]} map={lawn} roughness={1}/>
    <Floor position={[shift / 2, -0.005, 7.1]} size={[34 - shift, 5]} map={sidewalk} roughness={0.9}/>
    <Floor position={[shift / 2, -0.01, 12.1]} size={[60 - shift, 5]} map={road} roughness={0.95}/>
    {/* Path from the entrance to the sidewalk */}
    <Floor position={[5.8, 0, 4.7]} size={[1.8, 1]} map={sidewalk}/>
    {/* Merah Putih by the entrance */}
    <FlagPole position={FLAG}/>
    {/* The gang (alley) left of the building, with the street food out of the main view */}
    <Floor position={[layout.gangCenterX, -0.008, -0.4]} size={[3.6, 10]} map={gang} roughness={0.9}/>
    <group position={layout.baksoCart} rotation={[0, STALL_ROTATION, 0]}>
      <Gerobak position={[0, 0, 0]} night={night}/>
      <Vendor position={[-1.6, 0, 0]} rotation={Math.PI / 2} shirt="#f1f1ec" hat="peci"/>
    </group>
    <group position={layout.kopiBike} rotation={[0, STALL_ROTATION, 0]}>
      <KopiSepeda position={[0, 0, 0]} night={night}/>
      <Vendor position={[-1.35, 0, -0.1]} rotation={Math.PI / 2} shirt="#2f6d8f" hat="cap"/>
    </group>
    {/* AC outdoor units behind the building */}
    <AcOutdoorUnit position={[-5.3, 0, layout.building.minZ - 0.45]} rotation={Math.PI}/>
    <AcOutdoorUnit position={[TV[0] - 1.6, 0, layout.building.minZ - 0.45]} rotation={Math.PI}/>
    <StreetLamp position={[-8, 0, 9.3]} night={night}/>
    <StreetLamp position={[4, 0, 9.3]} night={night}/>
    {trees(layout).map(([x, z, size]) => <Tree key={`${x}${z}`} position={[x, 0, z]} size={size}/>)}
  </group>
}

/** Warm pendant lamp over a lounge table: a cord, a rattan shade and a soft glow in the evening. */
function WarmPendant({ position, night, glow }: { position: Vec3; night: boolean; glow: boolean }) {
  return <group position={position}>
    <Cyl position={[0, 0.3, 0]} radius={0.012} height={0.6} color="#5a4636"/>
    <Cyl position={[0, 0, 0]} radius={0.3} top={0.08} height={0.26} color="#c9853f" roughness={0.75}/>
    <Cyl position={[0, -0.12, 0]} radius={0.27} height={0.02} color="#fff1c4" emissive="#ffcf6b" emissiveIntensity={night ? 2 : 0.35}/>
    {night && glow && <pointLight position={[0, -0.35, 0]} color="#ffcf8a" intensity={4} distance={5} decay={2}/>}
  </group>
}

/** Standing lounge lamp beside the seating: a warm shade that glows in the evening. */
function LoungeLamp({ position, night }: { position: Vec3; night: boolean }) {
  return <group position={position}>
    <Cyl position={[0, 0.03, 0]} radius={0.17} height={0.06} color="#3a3f44" metalness={0.4}/>
    <Cyl position={[0, 0.85, 0]} radius={0.025} height={1.58} color="#4a3b2c"/>
    <Cyl position={[0, 1.72, 0]} radius={0.26} top={0.14} height={0.3} color="#f2d7a6" emissive="#ffd27a" emissiveIntensity={night ? 1.3 : 0.25} roughness={0.9}/>
    {night && <pointLight position={[0, 1.6, 0]} color="#ffcf8a" intensity={5} distance={6} decay={2}/>}
  </group>
}

/** Low garden planter for lantai 3's blue gap left of the stairs: a shallow trough of small plants. */
function GardenPlanter({ garden }: { garden: OfficeLayout['workerGarden'] }) {
  const cx = (garden.minX + garden.maxX) / 2
  const cz = (garden.minZ + garden.maxZ) / 2
  const width = garden.maxX - garden.minX
  const depth = garden.maxZ - garden.minZ
  const leaves = ['#4f8a4a', '#5e9a52', '#3f7a3c', '#6aa35b', '#4a8346']
  return <group>
    <RBox position={[cx, 0.12, cz]} size={[width, 0.24, depth]} radius={0.05} color="#b9a98f" roughness={0.85}/>
    <RBox position={[cx, 0.245, cz]} size={[width - 0.16, 0.03, depth - 0.14]} radius={0.02} color="#57402e" roughness={0.95}/>
    {Array.from({ length: 9 }, (_, index) => {
      const x = garden.minX + 0.26 + index * ((width - 0.52) / 8)
      const z = cz + Math.sin(index * 2.1) * 0.07
      const radius = 0.095 + (index % 3) * 0.025
      return <group key={index} position={[x, 0.26, z]}>
        <Cyl position={[0, 0.08, 0]} radius={0.02} height={0.16} color="#3f7a3c"/>
        <mesh position={[0, 0.23 + (index % 2) * 0.03, 0]} castShadow>
          <icosahedronGeometry args={[radius, 0]}/>
          <meshStandardMaterial color={leaves[index % leaves.length]} roughness={0.9} flatShading/>
        </mesh>
        {index % 2 === 0 && <mesh position={[0.07, 0.16, 0.04]} castShadow>
          <icosahedronGeometry args={[radius * 0.62, 0]}/>
          <meshStandardMaterial color={leaves[(index + 2) % leaves.length]} roughness={0.9} flatShading/>
        </mesh>}
      </group>
    })}
  </group>
}

/** Lantai-3 Nobar corner: wall TV with the pixel match, snack console, accent glow and greenery. */
function NobarCorner({ nobar, night }: { nobar: OfficeLayout['workerNobar']; night: boolean }) {
  const H = FLOOR3_HEIGHT
  const [tx, ty, tz] = nobar.tv
  const [sx, , sz] = nobar.snackTable
  const [px, , pz] = nobar.plant
  const cupColors = ['#d64545', '#f4f1ea', '#3d7fd6', '#e9c46a']
  return <group>
    <FootballTV position={[tx, ty - H, tz]} rotation={nobar.rotation}/>
    {/* Neon strip under the screen and a soft pink/cyan spill onto the seating. */}
    <RBox position={[tx - 0.055, 0.94, tz]} size={[0.045, 0.055, 2.1]} radius={0.015} color="#ff5fa8" emissive="#ff3f9a" emissiveIntensity={night ? 2.4 : 0.9} shadow={false}/>
    <pointLight position={[tx - 0.9, 1.5, tz]} color="#ff6fb5" intensity={night ? 5 : 1.4} distance={6} decay={2}/>
    <pointLight position={[tx - 0.75, 1.2, tz - 0.85]} color="#5ad8ff" intensity={night ? 2.4 : 0.7} distance={4.5} decay={2}/>
    {/* Snack and drink console under the TV. */}
    <RBox position={[sx, 0.42, sz]} size={[0.38, 0.84, 1.3]} radius={0.03} color="#4a3b2c" roughness={0.5}/>
    <RBox position={[sx, 0.865, sz]} size={[0.44, 0.05, 1.36]} radius={0.02} color="#d9c3a0" roughness={0.55}/>
    {/* Popcorn machine: red carton with white stripes, glass hopper and buttered corn. */}
    <RBox position={[sx, 0.985, sz - 0.38]} size={[0.29, 0.19, 0.32]} radius={0.02} color="#c62828"/>
    {[-0.09, 0.09].map((dz) => <RBox key={dz} position={[sx - 0.152, 0.99, sz - 0.38 + dz]} size={[0.012, 0.17, 0.07]} radius={0.004} color="#f4f1ea" shadow={false}/>)}
    <RBox position={[sx, 1.27, sz - 0.38]} size={[0.27, 0.32, 0.28]} radius={0.02} color="#f3e4cb" opacity={0.32} roughness={0.05} shadow={false}/>
    <RBox position={[sx, 1.15, sz - 0.38]} size={[0.22, 0.1, 0.23]} radius={0.03} color="#f4d35e" roughness={0.8}/>
    <RBox position={[sx, 1.45, sz - 0.38]} size={[0.3, 0.035, 0.31]} radius={0.01} color="#c62828"/>
    {/* Cups, bottles and a bowl of kerupuk. */}
    {cupColors.map((color, index) => <Cyl key={color} position={[sx + (index % 2 ? 0.06 : -0.05), 0.96, sz + 0.02 + index * 0.13]} radius={0.042} height={0.15} color={color}/>)}
    <Cyl position={[sx - 0.04, 1.06, sz + 0.58]} radius={0.04} height={0.32} color="#3a6b4a" roughness={0.4}/>
    <Cyl position={[sx + 0.07, 1.04, sz + 0.56]} radius={0.038} height={0.28} color="#8a3b2a" roughness={0.4}/>
    <Cyl position={[sx, 0.93, sz + 0.36]} radius={0.1} height={0.08} color="#f4f1ea" roughness={0.5}/>
    {[[-0.04, 0.34], [0.03, 0.39], [0, 0.32]].map(([dx, dz], index) => <mesh key={index} position={[sx + dx, 0.99, sz + dz]}><icosahedronGeometry args={[0.045, 0]}/><meshStandardMaterial color="#e3b04b" roughness={0.85} flatShading/></mesh>)}
    <Plant position={[px, 0, pz]} size={0.65}/>
    <Plant position={[sx - 0.02, 0.89, sz + 0.62]} size={0.28}/>
  </group>
}

/**
 * Lantai 3 'Ruang Worker': a warm wood plate exactly the building's footprint, with the stairwell
 * open where the second flight arrives. The back-left holds the six workstations; ten Selesai
 * lounge groups run along the back wall, down the right side, into the front-right corner and the
 * front-left seating area. The WORKER and SELESAI boards hang on the back wall, above their zones
 * and facing the camera.
 */
function WorkerFloor({ night, layout }: { night: boolean; layout: OfficeLayout }) {
  const { minX, maxX, minZ, maxZ } = layout.workerFloor
  const wood = useMemo(() => woodFloor([4, 4]), [])
  const H = FLOOR3_HEIGHT
  const hole = { minX: STAIRS.highX, maxX: STAIRS.lowX, minZ: STAIRS.z - STAIRS.width / 2 - 0.05, maxZ: STAIRS.z + STAIRS.width / 2 + 0.05 }
  // The slab, leaving the stairwell open: [minX, maxX, minZ, maxZ] pieces.
  const slab: [number, number, number, number][] = [
    [minX, maxX, minZ, hole.minZ], [minX, hole.minX, hole.minZ, hole.maxZ], [hole.maxX, maxX, hole.minZ, hole.maxZ], [minX, maxX, hole.maxZ, maxZ],
  ]
  const clusters = layout.workerLoungeClusters
  const sofaColors = ['#9a5f43', '#7d4b36', '#a86a45']
  const armchairColors = ['#c96a45', '#d99a4e', '#a8634a', '#8a9a5b']
  const beanbagColors = ['#e07a5f', '#2a9d8f', '#e9c46a', '#8d6cab']
  const cushionColors = ['#f2c58a', '#e9c46a', '#d9784a']
  // Two suspended LED bars over the single shared table.
  const deskLights: Vec3[] = [0.28, 0.72].map((t) => [layout.workerTable.x1 + (layout.workerTable.x2 - layout.workerTable.x1) * t, 2.4, layout.workerTable.z])
  return <group position={[0, H, 0]}>
    {slab.map(([x1, x2, z1, z2]) => <RBox key={`slab${x1},${z1}`} position={[(x1 + x2) / 2, -0.11, (z1 + z2) / 2]} size={[x2 - x1, 0.22, z2 - z1]} radius={0.01} color="#cfc6b5"/>) }
    {slab.map(([x1, x2, z1, z2]) => <Floor key={`floor${x1},${z1}`} position={[(x1 + x2) / 2, 0.005, (z1 + z2) / 2]} size={[x2 - x1, z2 - z1]} map={wood} roughness={0.55}/>) }
    {/* Cut-away walls: full at the back and sides, low towards the camera */}
    <Wall from={[minX, minZ]} to={[maxX, minZ]}/>
    <Wall from={[minX, minZ]} to={[minX, maxZ]}/>
    <Wall from={[maxX, minZ]} to={[maxX, maxZ]}/>
    <Wall from={[minX, maxZ]} to={[maxX, maxZ]} height={0.55}/>
    <group rotation={[0, -Math.PI / 2, 0]} position={[maxX - 0.14, 1.55, -3.1]}><Window position={[0, 0, 0]} width={1.6} night={night}/></group>
    <group rotation={[0, -Math.PI / 2, 0]} position={[maxX - 0.14, 1.55, 0.6]}><Window position={[0, 0, 0]} width={1.6} night={night}/></group>
    {/* Selesai lounge groups, including the front-left seating: informal seats around coffee and
        low tables, warm pendants, sofas, armchairs and beanbags. */}
    {clusters.map((cluster, index) => {
      const [cx, cz] = cluster.center
      const sofaColor = sofaColors[index % sofaColors.length]
      return <group key={`lounge-cluster-${index}`}>
        {cluster.table !== 'none' && <group position={[cx, 0, cz]} scale={[WORKER_LOUNGE_TABLE_SCALE, 1, WORKER_LOUNGE_TABLE_SCALE]}>
          {cluster.table === 'low' ? <LowTable position={[0, 0, 0]}/> : <CoffeeTable position={[0, 0, 0]}/>}
        </group>}
        {cluster.sofa && <Sofa position={[cluster.sofa.position[0], 0, cluster.sofa.position[2]]} rotation={cluster.sofa.rotation} color={sofaColor}/>}
        {cluster.seats.map((seat, seatIndex) => {
          const [x, , z] = seat.position
          if (seat.kind === 'sofa') return null
          if (seat.kind === 'beanbag') {
            return <group key={seatIndex} position={[x, 0, z]} rotation={[0, seat.facing, 0]}>
              <Beanbag position={[0, 0, 0]} color={beanbagColors[(index + seatIndex) % beanbagColors.length]}/>
            </group>
          }
          return <group key={seatIndex} position={[x, 0, z]} rotation={[0, seat.facing, 0]}>
            <Armchair position={[0, 0, 0]} rotation={0} color={armchairColors[(index + seatIndex) % armchairColors.length]}/>
            {/* A throw cushion against the armchair's back */}
            <RBox position={[0, 0.63, -0.22]} size={[0.42, 0.32, 0.12]} radius={0.06} color={cushionColors[(index + seatIndex) % cushionColors.length]} roughness={0.95}/>
          </group>
        })}
        {!cluster.nobar && <WarmPendant position={[cx, 2.05, cz]} night={night} glow={index < 8}/>}
      </group>
    })}
    <NobarCorner nobar={layout.workerNobar} night={night}/>
    <GardenPlanter garden={layout.workerGarden}/>
    <LoungeLamp position={[layout.workerLamp[0], 0, layout.workerLamp[2]]} night={night}/>
    <Plant position={[layout.workerPlant[0], 0, layout.workerPlant[2]]} size={0.7}/>
    {/* Signs on the back wall: the floor's name (WORKER over RUANG) above the workstations and
        SELESAI above the Selesai lounge, both facing the default camera. */}
    {layout.workerSigns.map((sign) => <mesh key={sign.kind} position={[sign.x, sign.y, sign.z]} rotation={[0, sign.rotation, 0]}>
      <planeGeometry args={[sign.width, sign.height]}/>
      <meshBasicMaterial map={signTexture(sign.text, sign.kind === 'title' ? '#4a4670' : '#6b5230', '#f2c58a', sign.subtext)} transparent/>
    </mesh>)}
    {/* Railing around the stairwell, and the shared lights over the workstations and lounge */}
    <Railing position={[(hole.minX + hole.maxX) / 2, 0, hole.minZ]} length={hole.maxX - hole.minX}/>
    <Railing position={[hole.maxX, 0, STAIRS.z]} length={hole.maxZ - hole.minZ} rotation={Math.PI / 2}/>
    {deskLights.map((position) => <OfficeLight key={position.join(',')} position={position} night={night}/>) }
    <OfficeLight position={[maxX - 6.1, 2.4, minZ + 3.1]} night={night}/>
  </group>
}

/** The grounds plus the floor in view: lantai 1 as a cut-away, or an upper floor on the closed house. */
export function Environment({ night = false, layout, floor = 1 }: { night?: boolean; layout: OfficeLayout; floor?: FloorNumber }) {
  return <group>
    {floor === 1 ? <Building night={night} layout={layout}/> : <><BuildingShell night={night} layout={layout}/><UpperFloor night={night} layout={layout}/>{floor === 3 && <WorkerFloor night={night} layout={layout}/>}</>}
    <Outdoors night={night} layout={layout}/>
  </group>
}