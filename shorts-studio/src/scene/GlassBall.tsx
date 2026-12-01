import {useFrame} from '@react-three/fiber';
import {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';

export type BallProps = {x: number; y: number; rot: number; radius: number; tint: string; cubeSize: number; shape: import('../engine/types').BallShape};

/**
 * Optical crystal ball. A CubeCamera re-captures the surrounding scene from the ball's
 * position on every rendered frame, so reflections always show the nearby rods,
 * slides and textured walls. The capture depends only on the current frame's scene,
 * which keeps it deterministic for Remotion's out-of-order, multi-tab rendering.
 */
export const GlassBall: React.FC<React.PropsWithChildren<BallProps>> = ({x, y, rot, radius, tint, cubeSize, children}) => {
  const meshRef = useRef<THREE.Mesh>(null);

  const target = useMemo(
    () =>
      new THREE.WebGLCubeRenderTarget(cubeSize, {
        type: THREE.HalfFloatType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      }),
    [cubeSize],
  );
  const cubeCamera = useMemo(() => new THREE.CubeCamera(0.05, 120, target), [target]);
  useEffect(() => () => target.dispose(), [target]);

  // Priority -1: after the camera rig (-2), before R3F's own render. Values < 1 keep auto-rendering.
  useFrame(({gl, scene}) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.visible = false;
    cubeCamera.position.set(x, y, 0);
    cubeCamera.update(gl, scene);
    mesh.visible = true;
  }, -1);

  return (
    <group>
      <mesh ref={meshRef} position={[x, y, 0]} rotation={[rot * 0.35, 0, rot]} castShadow>
        {children}
        <meshPhysicalMaterial
          envMap={target.texture}
          envMapIntensity={1.8}
          color="#ffffff"
          transmission={1}
          thickness={radius * 1.6}
          ior={1.52}
          dispersion={4}
          roughness={0.015}
          metalness={0}
          clearcoat={1}
          clearcoatRoughness={0.02}
          specularIntensity={1}
          attenuationColor={tint}
          attenuationDistance={2.5}
          iridescence={0.15}
        />
      </mesh>
      <pointLight position={[x, y, 0.9]} intensity={5} distance={4.5} decay={2} color={tint} />
    </group>
  );
};
