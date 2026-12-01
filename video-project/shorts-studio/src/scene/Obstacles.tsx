import {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import type {Glide, Hit, Palette, PegObstacle, RodObstacle, SlideObstacle} from '../engine/types';
import {BACK_WALL_Z} from './Shaft';
import type {SceneTextures} from './textures';

export type HitState = {age: number; strength: number};
const NO_HIT: HitState = {age: Infinity, strength: 0};

export function hitStateAt(hits: Hit[] | undefined, time: number): HitState {
  if (!hits) return NO_HIT;
  let last: Hit | undefined;
  for (const h of hits) {
    if (h.time > time) break;
    last = h;
  }
  return last ? {age: time - last.time, strength: last.strength} : NO_HIT;
}

const Mount: React.FC<{x: number; y: number; color: string}> = ({x, y, color}) => {
  const length = -BACK_WALL_Z;
  return (
    <mesh position={[x, y, BACK_WALL_Z / 2]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.04, 0.05, length, 12]} />
      <meshStandardMaterial color={color} metalness={0.9} roughness={0.35} />
    </mesh>
  );
};

export const MelodyRod: React.FC<{rod: RodObstacle; hit: HitState; textures: SceneTextures; palette: Palette}> = ({
  rod, hit, textures, palette,
}) => {
  const dx = rod.b.x - rod.a.x, dy = rod.b.y - rod.a.y;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len, ny = dx / len;
  const env = Number.isFinite(hit.age) ? Math.exp(-hit.age * 7) : 0;
  const flash = Number.isFinite(hit.age) ? Math.exp(-hit.age * 9) : 0;
  const wobble = Math.min(1, hit.strength / 14) * 0.09 * env * Math.sin(hit.age * Math.PI * 2 * 17);
  const midX = (rod.a.x + rod.b.x) / 2 + nx * wobble;
  const midY = (rod.a.y + rod.b.y) / 2 + ny * wobble;

  return (
    <group>
      <mesh position={[midX, midY, 0]} rotation={[0, 0, Math.atan2(dy, dx) - Math.PI / 2]} castShadow>
        <capsuleGeometry args={[rod.radius, len, 8, 24]} />
        <meshStandardMaterial
          map={textures.metal}
          color={palette.rod}
          metalness={0.95}
          roughness={0.26}
          emissive={palette.rodGlow}
          emissiveIntensity={0.04 + 2.8 * flash}
        />
      </mesh>
      <Mount x={rod.a.x} y={rod.a.y} color={palette.rod} />
      <Mount x={rod.b.x} y={rod.b.y} color={palette.rod} />
    </group>
  );
};

export const BeatPeg: React.FC<{peg: PegObstacle; hit: HitState; textures: SceneTextures; palette: Palette}> = ({
  peg, hit, textures, palette,
}) => {
  const flash = Number.isFinite(hit.age) ? Math.exp(-hit.age * 10) : 0;
  const scale = 1 + 0.18 * flash * Math.min(1, hit.strength / 10);
  return (
    <group>
      <mesh position={[peg.c.x, peg.c.y, 0]} scale={scale} castShadow>
        <sphereGeometry args={[peg.radius, 48, 32]} />
        <meshStandardMaterial
          map={textures.peg}
          color={palette.peg}
          metalness={0.3}
          roughness={0.35}
          emissive={palette.pegGlow}
          emissiveIntensity={0.35 + 4 * flash}
        />
      </mesh>
      <mesh position={[peg.c.x, peg.c.y, 0]} scale={1 + 0.9 * flash}>
        <sphereGeometry args={[peg.radius * 1.15, 32, 16]} />
        <meshBasicMaterial color={palette.pegGlow} transparent opacity={0.35 * flash} depthWrite={false} />
      </mesh>
      <Mount x={peg.c.x} y={peg.c.y} color={palette.peg} />
    </group>
  );
};

function slideGeometry(slide: SlideObstacle, width: number) {
  const pts = slide.points;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let acc = 0;
  pts.forEach((p, i) => {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next.x - prev.x, ty = next.y - prev.y;
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    let nx = -ty, ny = tx;
    if (ny < 0) { nx = -nx; ny = -ny; }
    if (i > 0) acc += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
    const x = p.x + nx * slide.thickness, y = p.y + ny * slide.thickness;
    positions.push(x, y, -width / 2, x, y, width / 2);
    uvs.push(acc / 1.2, 0, acc / 1.2, 1);
    if (i > 0) {
      const a = (i - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

function glideStateAt(glides: Glide[] | undefined, time: number) {
  if (!glides) return {s: 0, glow: 0};
  for (const g of glides) {
    if (time < g.startTime || time > g.endTime + 0.4) continue;
    const ss = g.samples;
    let s = ss[ss.length - 1][1];
    for (let i = 1; i < ss.length; i++) {
      if (ss[i][0] >= time) {
        const [t0, s0] = ss[i - 1], [t1, s1] = ss[i];
        s = s0 + (s1 - s0) * ((time - t0) / (t1 - t0 || 1));
        break;
      }
    }
    const glow = time <= g.endTime ? 1 : Math.exp(-(time - g.endTime) * 8);
    return {s: Math.min(1, Math.max(0, s)), glow};
  }
  return {s: 0, glow: 0};
}

export const GlideSlide: React.FC<{
  slide: SlideObstacle; glides: Glide[] | undefined; time: number; textures: SceneTextures; palette: Palette;
}> = ({slide, glides, time, textures, palette}) => {
  const ribbon = useMemo(() => slideGeometry(slide, 1.4), [slide]);
  const rails = useMemo(
    () =>
      [-0.7, 0.7].map((z) => {
        const curve = new THREE.CatmullRomCurve3(slide.points.map((p) => new THREE.Vector3(p.x, p.y + slide.thickness, z)));
        return new THREE.TubeGeometry(curve, 64, 0.06, 10, false);
      }),
    [slide],
  );
  useEffect(() => () => ribbon.dispose(), [ribbon]);
  useEffect(() => () => rails.forEach((g) => g.dispose()), [rails]);
  const {s, glow} = glideStateAt(glides, time);
  const idx = Math.min(slide.points.length - 1, Math.round(s * (slide.points.length - 1)));
  const bead = slide.points[idx];
  const first = slide.points[0], last = slide.points[slide.points.length - 1];

  return (
    <group>
      <mesh geometry={ribbon} castShadow receiveShadow>
        <meshStandardMaterial
          map={textures.slide}
          color={palette.slide}
          side={THREE.DoubleSide}
          metalness={0.6}
          roughness={0.3}
          emissive={palette.slideGlow}
          emissiveIntensity={0.15 + 1.4 * glow}
        />
      </mesh>
      {rails.map((geom, i) => (
        <mesh key={i} geometry={geom}>
          <meshStandardMaterial color={palette.slideGlow} emissive={palette.slideGlow} emissiveIntensity={0.5 + 2.5 * glow} metalness={0.8} roughness={0.2} />
        </mesh>
      ))}
      <mesh position={[bead.x, bead.y + slide.thickness, 0]} scale={glow > 0.01 ? 1 : 0.0001}>
        <sphereGeometry args={[0.32, 24, 16]} />
        <meshBasicMaterial color={palette.slideGlow} transparent opacity={0.45 * glow} depthWrite={false} />
      </mesh>
      <Mount x={first.x} y={first.y} color={palette.slide} />
      <Mount x={last.x} y={last.y} color={palette.slide} />
    </group>
  );
};
