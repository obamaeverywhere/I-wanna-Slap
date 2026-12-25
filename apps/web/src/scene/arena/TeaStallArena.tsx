/**
 * চায়ের দোকান: a street corner at night. A chalk ring on the road, a tea stall with a steaming kettle
 * and hanging bulbs, a parked rickshaw, a sodium street lamp, a row of shops with shutters and
 * signboards, a tangle of electric wires, and people watching from the pavement.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CatmullRomCurve3, DoubleSide, Vector3, type Group } from 'three'
import { StaticScenery } from '../perf/StaticScenery'
import { useGameStore } from '../../state/gameStore'
import { Crowd, type SeatRow } from './Crowd'
import { glow, GlossyMaterial, LightBeam, SkyDome, StringLights, useTexture } from './parts'
import { STAGE_RADIUS } from './StadiumArena'
import {
  createRickshawArtTexture,
  createRoadTexture,
  createShopInteriorTexture,
  createShutterTexture,
  createSignboardTexture,
  createSkyTexture,
  createTinTexture,
  createWindowsTexture,
  seeded,
} from './sceneryTextures'

/** Animated: left out of the merged scenery. */
const MOVES = { moves: true }
const SHOP_Z = -12.5
const PAVEMENT_Z = -10.2

const ROWS: SeatRow[] = [
  { kind: 'arc', r: 8, y: 0, start: 0.2, length: Math.PI - 0.4, props: true },
  { kind: 'line', from: [-9.5, PAVEMENT_Z + 0.5], to: [1.5, PAVEMENT_Z + 0.5], y: 0.18 },
]

const SHOPS = [
  { name: 'মায়ের দোয়া স্টোর', bg: '#0f7a4a', ink: '#ffffff' },
  { name: 'রহিম টেইলার্স', bg: '#ffd23f', ink: '#b3122f' },
  { name: 'নিউ ফার্মেসী', bg: '#f4f1ea', ink: '#1f5fae' },
  { name: 'বিসমিল্লাহ হোটেল', bg: '#d9243d', ink: '#ffffff' },
  { name: 'মোবাইল ফ্লেক্সিলোড', bg: '#1f5fae', ink: '#ffd23f' },
  { name: 'সেলুন', bg: '#ff8fc8', ink: '#3a0d2e' },
]

export function TeaStallArena() {
  const high = useGameStore((s) => s.quality) === 'high'
  const sky = useTexture(() =>
    createSkyTexture([
      [0, '#1a1420'],
      [0.5, '#3a2a3a'],
      [0.56, '#1c1d36'],
      [0.75, '#0c1024'],
      [1, '#05070f'],
    ]),
  )
  const road = useTexture(() => createRoadTexture())
  return (
    <group>
      <SkyDome map={sky} />
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, -2]} receiveShadow>
        <planeGeometry args={[44, 26]} />
        <GlossyMaterial map={road} roughness={0.7} strength={2.2} mirror={0.25} />
      </mesh>
      {/* Chalk ring marking the fight */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.006}>
        <ringGeometry args={[STAGE_RADIUS - 0.09, STAGE_RADIUS, 96]} />
        <meshStandardMaterial color="#e8e4da" roughness={1} transparent opacity={0.8} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.006}>
        <ringGeometry args={[STAGE_RADIUS - 0.35, STAGE_RADIUS - 0.3, 96]} />
        <meshStandardMaterial color="#e8e4da" roughness={1} transparent opacity={0.45} />
      </mesh>
      <StaticScenery>
        {/* Pavement */}
        <mesh position={[0, 0.09, PAVEMENT_Z - 0.4]} receiveShadow>
          <boxGeometry args={[44, 0.18, 3.2]} />
          <meshStandardMaterial color="#5a5852" roughness={0.95} />
        </mesh>
        <ShopRow />
        <TeaStall />
        <Rickshaw position={[-7.4, 0, -6.6]} rotation={0.5} />
        <StreetLamp position={[-3.2, 0, PAVEMENT_Z]} />
        <Wires />
        <Benches />
      </StaticScenery>
      <Crowd rows={ROWS} density={high ? 1 : 0.6} size={1.45} spacing={2} brightness={1.6} />
    </group>
  )
}

function ShopRow() {
  const shutter = useTexture(() => createShutterTexture())
  const windows = useMemo(() => [5, 6, 7].map((s) => createWindowsTexture(s, '#3a3440')), [])
  const interiors = useMemo(() => (['tailor', 'hotel', 'salon'] as const).map(createShopInteriorTexture), [])
  const signs = useMemo(() => SHOPS.map((s) => createSignboardTexture(s.name, s.bg, s.ink)), [])
  useEffect(() => () => [...windows, ...signs, ...interiors].forEach((t) => t.dispose()), [windows, signs, interiors])
  const shops = useMemo(() => {
    const rnd = seeded(19)
    return SHOPS.map((_, i) => ({ x: -17.5 + i * 7, h: 7 + rnd() * 4, open: i === 1 || i === 3 || i === 5, wall: ['#7a5a4a', '#5a6a7a', '#8a7a5a', '#6a4a5a'][i % 4]! }))
  }, [])
  return (
    <group>
      {shops.map((s, i) => (
        <group key={i} position={[s.x, 0, SHOP_Z]}>
          {/* Upper floors */}
          <mesh position={[0, 3 + s.h / 2, -0.2]}>
            <boxGeometry args={[6.9, s.h, 0.6]} />
            <meshStandardMaterial map={windows[i % 3]} emissiveMap={windows[i % 3]} emissive="#ffffff" emissiveIntensity={0.5} roughness={0.9} color={s.wall} />
          </mesh>
          {/* Ground floor: open shop (lit inside) or rolled-down shutter */}
          <mesh position={[0, 1.4, 0]}>
            <planeGeometry args={[6.2, 2.8]} />
            {s.open ? <meshBasicMaterial map={interiors[(i - 1) / 2]} toneMapped={false} color="#d8d0c8" /> : <meshStandardMaterial map={shutter} roughness={0.6} metalness={0.4} />}
          </mesh>
          {s.open && <pointLight position={[0, 1.6, 1.2]} color="#ffcf8a" intensity={10} distance={7} decay={2} />}
          {/* Signboard */}
          <mesh position={[0, 3.35, 0.15]}>
            <planeGeometry args={[6.4, 1.1]} />
            <meshBasicMaterial map={signs[i]} toneMapped={false} color="#cfcfcf" />
          </mesh>
          {/* Side pillars */}
          {[-3.4, 3.4].map((x) => (
            <mesh key={x} position={[x, 1.6, 0.1]}>
              <boxGeometry args={[0.2, 3.2, 0.4]} />
              <meshStandardMaterial color="#4a4448" roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

function TeaStall() {
  const tin = useTexture(() => createTinTexture())
  const sign = useTexture(() => createSignboardTexture('মামার চা স্টল', '#ffd23f', '#b3122f', 'দুধ চা • রং চা • বিস্কুট'))
  const steam = useRef<Group>(null)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    steam.current?.children.forEach((c, i) => {
      const k = (t * 0.45 + i / 3) % 1
      c.position.y = 1.55 + k * 0.9
      c.scale.setScalar(0.12 + k * 0.25)
      ;((c as unknown as { material: { opacity: number } }).material).opacity = 0.35 * (1 - k)
    })
  })
  return (
    <group position={[5.2, 0, -8.6]} rotation-y={-0.2}>
      {/* Wooden counter */}
      <mesh position-y={0.55} castShadow receiveShadow>
        <boxGeometry args={[3.4, 1.1, 1.3]} />
        <meshStandardMaterial color="#7a4a2a" roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.13, 0]}>
        <boxGeometry args={[3.6, 0.06, 1.45]} />
        <meshStandardMaterial color="#5a3420" roughness={0.7} />
      </mesh>
      {/* Front panel painted */}
      <mesh position={[0, 0.55, 0.66]}>
        <planeGeometry args={[3.2, 0.9]} />
        <meshStandardMaterial color="#1f7a4a" roughness={0.8} />
      </mesh>
      {/* Posts and tin roof */}
      {[-1.6, 1.6].map((x) =>
        [-0.6, 0.6].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 1.4, z]}>
            <cylinderGeometry args={[0.05, 0.05, 2.8, 6]} />
            <meshStandardMaterial color="#4a3020" roughness={0.9} />
          </mesh>
        )),
      )}
      <mesh position={[0, 2.85, 0.15]} rotation-x={0.22}>
        <boxGeometry args={[4, 0.05, 2]} />
        <meshStandardMaterial map={tin} roughness={0.5} metalness={0.6} />
      </mesh>
      <mesh position={[0, 3.3, 0.9]} rotation-x={-0.12}>
        <planeGeometry args={[3.8, 0.95]} />
        <meshBasicMaterial map={sign} toneMapped={false} color="#d4d4d4" />
      </mesh>
      {/* Kettle on a clay stove, glowing coals, steam */}
      <mesh position={[-0.9, 1.3, 0]}>
        <cylinderGeometry args={[0.28, 0.32, 0.3, 16]} />
        <meshStandardMaterial color="#8a4a30" roughness={0.9} />
      </mesh>
      <mesh position={[-0.9, 1.2, 0.3]}>
        <planeGeometry args={[0.25, 0.1]} />
        <meshBasicMaterial color={glow('#ff7a2a', 2.5)} toneMapped={false} />
      </mesh>
      <mesh position={[-0.9, 1.6, 0]}>
        <cylinderGeometry args={[0.15, 0.22, 0.32, 16]} />
        <meshStandardMaterial color="#b8bcc2" roughness={0.3} metalness={0.8} />
      </mesh>
      <mesh position={[-0.68, 1.62, 0]} rotation-z={-0.9}>
        <cylinderGeometry args={[0.025, 0.04, 0.26, 8]} />
        <meshStandardMaterial color="#b8bcc2" roughness={0.3} metalness={0.8} />
      </mesh>
      <group ref={steam} userData={MOVES} position={[-0.9, 0, 0]}>
        {[0, 1, 2].map((i) => (
          <mesh key={i}>
            <sphereGeometry args={[1, 10, 8]} />
            <meshBasicMaterial color="#e8e8f0" transparent opacity={0.3} depthWrite={false} />
          </mesh>
        ))}
      </group>
      {/* Glass jars of biscuits and cups */}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[0.1 + i * 0.38, 1.33, 0.25]}>
          <cylinderGeometry args={[0.14, 0.14, 0.36, 12]} />
          <meshStandardMaterial color={['#e8b060', '#c8783a', '#f0d090', '#d89a50'][i]} roughness={0.3} transparent opacity={0.85} />
        </mesh>
      ))}
      {/* Hanging banana bunch */}
      <group position={[1.2, 2.3, 0.4]}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <mesh key={i} position={[Math.cos(i) * 0.1, -i * 0.06, Math.sin(i) * 0.1]} rotation-z={0.4 * Math.cos(i * 2)}>
            <capsuleGeometry args={[0.04, 0.2, 4, 8]} />
            <meshStandardMaterial color="#f2c230" roughness={0.7} />
          </mesh>
        ))}
      </group>
      {/* Two bare bulbs */}
      {[-0.7, 0.7].map((x) => (
        <group key={x} position={[x, 2.5, 0.2]}>
          <mesh position-y={0.17}>
            <cylinderGeometry args={[0.005, 0.005, 0.35, 3]} />
            <meshBasicMaterial color="#1a1410" />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.08, 12, 8]} />
            <meshBasicMaterial color={glow('#fff2c8', 3)} toneMapped={false} />
          </mesh>
        </group>
      ))}
      <pointLight position={[0, 2.3, 0.6]} color="#ffcf8a" intensity={18} distance={9} decay={2} />
    </group>
  )
}

function Rickshaw({ position, rotation }: { position: [number, number, number]; rotation: number }) {
  const art = useTexture(() => createRickshawArtTexture())
  const wheel = (x: number, z: number, r: number) => (
    <group position={[x, r, z]} rotation-y={Math.PI / 2}>
      <mesh>
        <torusGeometry args={[r, 0.035, 6, 28]} />
        <meshStandardMaterial color="#1a1a1e" roughness={0.6} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <mesh key={k} rotation-z={(k / 6) * Math.PI}>
          <cylinderGeometry args={[0.008, 0.008, r * 2, 3]} />
          <meshStandardMaterial color="#c8ccd2" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
    </group>
  )
  return (
    <group position={position} rotation-y={rotation}>
      {wheel(-0.55, 0.45, 0.42)}
      {wheel(0.55, 0.45, 0.42)}
      {wheel(0, -1.4, 0.36)}
      {/* Frame to the front wheel */}
      <mesh position={[0, 0.5, -0.5]} rotation-x={Math.PI / 2 - 0.15}>
        <cylinderGeometry args={[0.03, 0.03, 1.9, 6]} />
        <meshStandardMaterial color="#2a5fae" roughness={0.5} />
      </mesh>
      {/* Seat box with the painted panel at the back */}
      <mesh position={[0, 0.95, 0.45]} castShadow>
        <boxGeometry args={[1.15, 0.5, 0.75]} />
        <meshStandardMaterial color="#d9243d" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.95, 0.83]}>
        <planeGeometry args={[1.1, 0.48]} />
        <meshStandardMaterial map={art} roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.27, 0.4]}>
        <boxGeometry args={[1.1, 0.15, 0.7]} />
        <meshStandardMaterial color="#1f7a4a" roughness={0.7} />
      </mesh>
      {/* Folded hood */}
      <mesh position={[0, 1.55, 0.7]} rotation-x={-0.25}>
        <cylinderGeometry args={[0.62, 0.62, 1.15, 18, 1, true, 0, Math.PI]} />
        <meshStandardMaterial color="#ffd23f" side={DoubleSide} roughness={0.7} />
      </mesh>
      {/* Handlebar and driver seat */}
      <mesh position={[0, 1.05, -1.35]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.02, 0.02, 0.6, 6]} />
        <meshStandardMaterial color="#c8ccd2" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.95, -0.85]}>
        <boxGeometry args={[0.22, 0.06, 0.3]} />
        <meshStandardMaterial color="#1a1a1e" />
      </mesh>
    </group>
  )
}

function StreetLamp({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position-y={3}>
        <cylinderGeometry args={[0.08, 0.12, 6, 8]} />
        <meshStandardMaterial color="#3a3c42" roughness={0.6} metalness={0.5} />
      </mesh>
      <mesh position={[0.6, 5.9, 0.4]} rotation={[0.6, 0, -0.9]}>
        <cylinderGeometry args={[0.04, 0.04, 1.6, 6]} />
        <meshStandardMaterial color="#3a3c42" roughness={0.6} metalness={0.5} />
      </mesh>
      <mesh position={[1.2, 6.05, 0.85]}>
        <sphereGeometry args={[0.16, 12, 8]} />
        <meshBasicMaterial color={glow('#ffb050', 4)} toneMapped={false} />
      </mesh>
      {/* Faint light cone */}
      <group position={[1.2, 6.05, 0.85]}>
        <LightBeam top={0.15} bottom={2.4} length={5.9} color="#ffa040" opacity={0.22} />
      </group>
      <pointLight position={[1.2, 5.6, 0.85]} color="#ffa64a" intensity={40} distance={14} decay={2} />
    </group>
  )
}

/** The famous tangle of electric and cable wires between a pole and the shop fronts. */
function Wires() {
  const curves = useMemo(() => {
    const rnd = seeded(29)
    const pole = new Vector3(-11, 6.4, -10.4)
    const list: CatmullRomCurve3[] = []
    for (let i = 0; i < 22; i++) {
      const a = pole.clone().add(new Vector3((rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.8, 0))
      const b = new Vector3(-6 + rnd() * 26, 5 + rnd() * 2.5, SHOP_Z + 0.4 + rnd() * 3)
      const mid = a.clone().lerp(b, 0.5)
      mid.y -= 0.4 + rnd() * 1.1
      list.push(new CatmullRomCurve3([a, mid, b]))
    }
    return list
  }, [])
  return (
    <group>
      <mesh position={[-11, 3.5, -10.4]}>
        <cylinderGeometry args={[0.13, 0.17, 7, 8]} />
        <meshStandardMaterial color="#8a8680" roughness={0.9} />
      </mesh>
      <mesh position={[-11, 6.6, -10.4]}>
        <boxGeometry args={[1.6, 0.1, 0.1]} />
        <meshStandardMaterial color="#3a3c42" />
      </mesh>
      {curves.map((c, i) => (
        <mesh key={i}>
          <tubeGeometry args={[c, 20, 0.014, 3, false]} />
          <meshBasicMaterial color="#0a0a0c" />
        </mesh>
      ))}
      {/* Festoon of bulbs across the street for a bit of colour */}
      <StringLights from={[-9, 4.4, PAVEMENT_Z]} to={[9, 4.6, PAVEMENT_Z - 0.5]} sag={0.9} count={20} colors={['#ffd27a', '#ff6b6b', '#7ad1ff', '#9dff8a']} bulb={0.07} />
    </group>
  )
}

function Benches() {
  return (
    <group>
      {[
        [3.4, -8.6, 0.25],
        [9.4, -7.2, -0.5],
      ].map(([x, z, r], i) => (
        <group key={i} position={[x, 0, z]} rotation-y={r}>
          <mesh position-y={0.45} castShadow receiveShadow>
            <boxGeometry args={[2.2, 0.08, 0.45]} />
            <meshStandardMaterial color="#8a5a34" roughness={0.85} />
          </mesh>
          {[-0.95, 0.95].map((lx) => (
            <mesh key={lx} position={[lx, 0.22, 0]}>
              <boxGeometry args={[0.08, 0.45, 0.4]} />
              <meshStandardMaterial color="#6a4228" roughness={0.9} />
            </mesh>
          ))}
          {/* A cup of tea left on the bench */}
          <mesh position={[0.4, 0.55, 0]}>
            <cylinderGeometry args={[0.05, 0.04, 0.1, 10]} />
            <meshStandardMaterial color="#f4f1ea" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
