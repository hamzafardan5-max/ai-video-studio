import {useEffect, useMemo} from 'react';
import * as THREE from 'three';
import type {BallShape, BallStyle} from '../engine/types';
import {GlassBall, type BallProps} from './GlassBall';

export const BallGeometry: React.FC<{shape: BallShape; radius: number}> = ({shape, radius}) => {
  switch (shape) {
    case 'diamond': return <octahedronGeometry args={[radius]} />;
    case 'faceted': return <icosahedronGeometry args={[radius, 1]} />;
    case 'pixel': return <boxGeometry args={[radius * 1.15, radius * 1.15, radius * 1.15]} />;
    default: return <sphereGeometry args={[radius, 64, 48]} />;
  }
};

export const StyledBall: React.FC<BallProps & {style: BallStyle}> = ({style, ...props}) =>
  style === 'glass' ? <GlassBall {...props}><BallGeometry radius={props.radius} shape={props.shape} /></GlassBall> : <OpaqueBall {...props} style={style} />;

const OpaqueBall: React.FC<BallProps & {style: Exclude<BallStyle, 'glass'>}> = ({x, y, rot, radius, tint, shape, style}) => {
  const rainbow = useMemo(() => {
    if (style !== 'rainbow') return null;
    const pixels = new Uint8Array(4 * 7);
    ['#ee485a','#ff9a3c','#ffdb57','#55de83','#38acf8','#8264fa','#ed77df'].forEach((hex, i) => {
      const c = new THREE.Color(hex).convertLinearToSRGB();
      pixels.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4);
    });
    const texture = new THREE.DataTexture(pixels, 1, 7);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }, [style]);
  useEffect(() => () => rainbow?.dispose(), [rainbow]);
  const glow = style === 'glow';
  return (
    <group position={[x, y, 0]}>
      <mesh rotation={[rot * 0.35, 0, rot]} castShadow>
        <BallGeometry radius={radius} shape={shape} />
        <meshPhysicalMaterial color={rainbow ? '#ffffff' : tint} map={rainbow} flatShading={shape === 'faceted'}
          roughness={style === 'chrome' ? 0.16 : style === 'cartoon' ? 0.65 : 0.33}
          metalness={style === 'chrome' ? 1 : 0.12} clearcoat={style === 'cartoon' ? 0.05 : 0.62}
          emissive={glow ? tint : '#000000'} emissiveIntensity={glow ? 1.4 : 0} />
      </mesh>
      {glow ? <pointLight position={[0, 0, 0.45]} color={tint} intensity={10} distance={4.5} /> : null}
    </group>
  );
};
