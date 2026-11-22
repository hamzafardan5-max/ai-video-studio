import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { CameraKeyframe } from './battleData';

export interface CameraRigProps {
  keyframes: CameraKeyframe[];
  /** Minimum allowed camera height (Y) to prevent accidental over-zooming in 9:16 */
  minSafeHeight?: number;
  /** Subtle continuous documentary drift amplitude in world units (default: 2.2) */
  driftAmplitude?: number;
  /** Enable golden-hour 3-point documentary lighting & horizon fog (default: true) */
  includeDocumentaryLighting?: boolean;
  fogColor?: string;
}

export const CameraRig: React.FC<CameraRigProps> = ({
  keyframes,
  minSafeHeight = 82,
  driftAmplitude = 2.2,
  includeDocumentaryLighting = true,
  fogColor = '#161920',
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { camera } = useThree();

  const { position, lookAt } = useMemo(() => {
    const defaultPos: [number, number, number] = [0, 120, 60];
    const defaultLook: [number, number, number] = [0, 0, -2];

    if (!keyframes || keyframes.length === 0) {
      return { position: defaultPos, lookAt: defaultLook };
    }

    const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);

    let basePos: [number, number, number];
    let baseLook: [number, number, number];

    if (frame <= sorted[0].frame) {
      basePos = [...sorted[0].position];
      baseLook = [...sorted[0].lookAt];
    } else if (frame >= sorted[sorted.length - 1].frame) {
      const last = sorted[sorted.length - 1];
      basePos = [...last.position];
      baseLook = [...last.lookAt];
    } else {
      basePos = [...sorted[0].position];
      baseLook = [...sorted[0].lookAt];

      for (let i = 0; i < sorted.length - 1; i++) {
        const curr = sorted[i];
        const next = sorted[i + 1];
        if (frame >= curr.frame && frame <= next.frame) {
          const t = interpolate(frame, [curr.frame, next.frame], [0, 1], {
            easing: Easing.inOut(Easing.cubic),
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          });

          basePos = [
            curr.position[0] + (next.position[0] - curr.position[0]) * t,
            curr.position[1] + (next.position[1] - curr.position[1]) * t,
            curr.position[2] + (next.position[2] - curr.position[2]) * t,
          ];

          baseLook = [
            curr.lookAt[0] + (next.lookAt[0] - curr.lookAt[0]) * t,
            curr.lookAt[1] + (next.lookAt[1] - curr.lookAt[1]) * t,
            curr.lookAt[2] + (next.lookAt[2] - curr.lookAt[2]) * t,
          ];
          break;
        }
      }
    }

    // Gentle never-frozen documentary drift, faded in/out at the head and tail.
    const driftAmount = interpolate(
      frame,
      [0, 70, Math.max(71, durationInFrames - 70), Math.max(72, durationInFrames - 1)],
      [0, 1, 1, 0],
      { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
    );
    const driftX = Math.sin(frame / 230) * driftAmplitude * 0.68 * driftAmount;
    const driftZ = Math.cos(frame / 270) * driftAmplitude * 0.5 * driftAmount;

    // Clamp minimum Y height so flanks stay visible in 9:16 portrait framing
    const safeY = Math.max(minSafeHeight, basePos[1]);

    return {
      position: [basePos[0] + driftX, safeY, basePos[2] + driftZ] as [number, number, number],
      lookAt: baseLook,
    };
  }, [frame, durationInFrames, keyframes, minSafeHeight, driftAmplitude]);

  // Apply deterministic camera transform synchronously on every frame
  camera.position.set(position[0], position[1], position[2]);
  camera.lookAt(new THREE.Vector3(lookAt[0], lookAt[1], lookAt[2]));
  camera.updateProjectionMatrix();

  return (
    <>
      {includeDocumentaryLighting && (
        <>
          <color attach="background" args={[fogColor]} />
          <fog attach="fog" args={[fogColor, 155, 290]} />

          {/* Cool Sky / Warm Earth Hemisphere Fill */}
          <hemisphereLight args={['#9ecae1', '#3b332b', 0.72]} />

          {/* Golden-Hour Key Light with Soft Shadows */}
          <directionalLight
            position={[55, 95, 45]}
            intensity={1.75}
            color="#fff1d0"
            castShadow
            shadow-mapSize-width={2048}
            shadow-mapSize-height={2048}
            shadow-camera-left={-65}
            shadow-camera-right={65}
            shadow-camera-top={90}
            shadow-camera-bottom={-90}
            shadow-camera-near={10}
            shadow-camera-far={240}
            shadow-bias={-0.0005}
          />

          {/* Subtle Rear Rim Light for Unit Block Edge Separation */}
          <directionalLight position={[-45, 50, -65]} intensity={0.45} color="#74a9cf" />
        </>
      )}
    </>
  );
};

/**
 * Helper to generate the proven 3-Act Documentary Camera Arc
 * (Establishing -> Climax -> Pull-Back) in the cinematic v2 style: a slow
 * ceremonial push-in, one deliberate zoom onto the climax focus, then a smooth
 * pull-back to the wide overview. `climaxFocus.z` is the look-at depth of the
 * decisive moment; the arc eases toward it and back out.
 */
export function buildThreeActCameraKeyframes(
  totalFrames: number,
  climaxFocus: { x: number; z: number; frame: number }
): CameraKeyframe[] {
  const f = totalFrames / 900;
  const cx = climaxFocus.x;
  const cz = climaxFocus.z;
  const climaxStart = Math.max(Math.round(totalFrames * 0.25), climaxFocus.frame - 45);
  const climaxEnd = Math.min(Math.round(totalFrames * 0.85), climaxFocus.frame + 50);

  const key = (frame: number, position: [number, number, number], lookAtZ: number): CameraKeyframe => ({
    frame: Math.round(frame),
    position: [position[0] + cx * 0.45, position[1], position[2]],
    lookAt: [cx * 0.5, 0, cz * lookAtZ],
  });

  return [
    // Act 1 — wide establishing, slow ceremonial push-in.
    key(0, [0, 135, 65], 0.08),
    key(150 * f, [2, 134, 63], 0.08),
    key(330 * f, [0, 130, 58], 0.25),
    key(470 * f, [0, 126, 50], 0.45),
    // Act 2 -> 3 — deliberate climax zoom onto the encirclement pocket.
    key(climaxStart, [-2, 120, 34], 0.8),
    key(climaxEnd, [0, 118, 17], 1),
    // Final pull-back — full battlefield / outcome overview.
    key(800 * f, [0, 124, 40], 0.6),
    key(860 * f, [0, 134, 64], 0.25),
    key(totalFrames, [0, 135, 65], 0.08),
  ];
}
