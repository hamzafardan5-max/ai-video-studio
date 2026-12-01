import {useEffect, useMemo} from 'react';
import type * as THREE from 'three';
import type {Palette} from '../engine/types';

export const BACK_WALL_Z = -1.2;
const DEPTH = 2.4;
const TILE = 3;

type Props = {width: number; topY: number; bottomY: number; texture: THREE.CanvasTexture; palette: Palette};

export const Shaft: React.FC<Props> = ({width, topY, bottomY, texture, palette}) => {
  const height = topY - bottomY;
  const midY = (topY + bottomY) / 2;
  const half = width / 2;
  const backWidth = width + 3;

  const [backMap, sideMap] = useMemo(() => {
    const back = texture.clone();
    back.repeat.set(backWidth / TILE, height / TILE);
    back.needsUpdate = true;
    const side = texture.clone();
    side.repeat.set(DEPTH / TILE, height / TILE);
    side.needsUpdate = true;
    return [back, side];
  }, [texture, backWidth, height]);
  useEffect(() => () => {
    backMap.dispose();
    sideMap.dispose();
  }, [backMap, sideMap]);

  return (
    <group>
      <mesh position={[0, midY, BACK_WALL_Z]} receiveShadow>
        <planeGeometry args={[backWidth, height]} />
        <meshStandardMaterial map={backMap} roughness={0.72} metalness={0.15} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * half, midY, 0]} rotation={[0, -side * (Math.PI / 2), 0]} receiveShadow>
            <planeGeometry args={[DEPTH, height]} />
            <meshStandardMaterial map={sideMap} roughness={0.6} metalness={0.25} />
          </mesh>
          <mesh position={[side * half, midY, DEPTH / 2]}>
            <boxGeometry args={[0.06, height, 0.06]} />
            <meshStandardMaterial color={palette.wallAccent} emissive={palette.wallAccent} emissiveIntensity={1.4} />
          </mesh>
          <mesh position={[side * half, midY, BACK_WALL_Z + 0.02]}>
            <boxGeometry args={[0.04, height, 0.04]} />
            <meshStandardMaterial color={palette.wallAccent} emissive={palette.wallAccent} emissiveIntensity={0.6} />
          </mesh>
        </group>
      ))}
    </group>
  );
};
