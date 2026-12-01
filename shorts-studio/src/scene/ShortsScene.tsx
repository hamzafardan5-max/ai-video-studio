import {Audio} from '@remotion/media';
import {useFrame, useThree} from '@react-three/fiber';
import {ThreeCanvas} from '@remotion/three';
import {useLayoutEffect, useMemo, useRef} from 'react';
import {AbsoluteFill, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {CompConfig, Glide, Hit, Timeline} from '../engine/types';
import {FocusPass} from './FocusPass';
import {resolveLook} from '../engine/themes';
import {StyledBall} from './StyledBall';
import {GlideSlide, MelodyRod, hitStateAt} from './Obstacles';
import {Shaft} from './Shaft';
import {useSceneTextures} from './textures';

type Look = ReturnType<typeof resolveLook>;

const CAMERA_Z = 22;
const CAMERA_FOV = 40; // visible height at z=0 ~ 16 units -> 9 units wide at 9:16
const CULL_RANGE = 14;

const SceneEnvironment: React.FC = () => {
  const {gl, scene} = useThree();
  const env = useMemo(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    return texture;
  }, [gl]);
  useLayoutEffect(() => {
    scene.environment = env;
    scene.environmentIntensity = 0.55;
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [env, scene]);
  return null;
};

const CameraRig: React.FC<{camY: number; settings: Look['camera']; shadowSize: number}> = ({camY, settings, shadowSize}) => {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  useFrame(({camera}) => {
    camera.position.set(0, camY + Math.tan(THREE.MathUtils.degToRad(settings.tilt)) * CAMERA_Z, CAMERA_Z);
    camera.lookAt(0, camY, 0);
    camera.rotateZ(THREE.MathUtils.degToRad(settings.roll));
    camera.updateMatrixWorld();
    const light = lightRef.current;
    if (light) {
      light.position.set(4, camY + 9, 12);
      light.target.position.set(0, camY, -1);
      light.target.updateMatrixWorld();
    }
  }, -2);
  return (
    <directionalLight
      ref={lightRef}
      castShadow
      intensity={2.2}
      shadow-mapSize={[shadowSize, shadowSize]}
      shadow-camera-left={-8}
      shadow-camera-right={8}
      shadow-camera-top={11}
      shadow-camera-bottom={-11}
      shadow-camera-near={1}
      shadow-camera-far={40}
      shadow-bias={-0.0004}
    />
  );
};

const groupBy = <T extends {obstacleId: string}>(items: T[]) => {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const list = map.get(item.obstacleId) ?? [];
    list.push(item);
    map.set(item.obstacleId, list);
  }
  return map;
};

const World: React.FC<{seed: number; look: Look; timeline: Timeline; frame: number; time: number; cubeSize: number}> = ({
  seed, look, timeline, frame, time, cubeSize,
}) => {
  const {palette, theme, camera} = look;
  const textures = useSceneTextures(seed, palette, theme);
  const hitsById = useMemo(() => groupBy<Hit>(timeline.hits), [timeline.hits]);
  const glidesById = useMemo(() => groupBy<Glide>(timeline.glides), [timeline.glides]);
  const [bx, by, rot, camY] = timeline.frames[frame];
  const {topY, bottomY} = useMemo(() => {
    const minY = timeline.frames.reduce((m, f) => Math.min(m, f[1]), Infinity);
    return {topY: 14, bottomY: minY - 24};
  }, [timeline.frames]);

  const near = (y: number) => Math.abs(y - camY) < CULL_RANGE;

  return (
    <>
      <color attach="background" args={[palette.background]} />
      <fog attach="fog" args={[palette.background, 20, 46]} />
      <SceneEnvironment />
      <CameraRig camY={camY} settings={camera} shadowSize={cubeSize < 384 ? 512 : 2048} />
      <ambientLight intensity={0.25} />
      <hemisphereLight args={[palette.wallAccent, palette.background, 0.35]} />
      <Shaft width={timeline.shaftWidth} topY={topY} bottomY={bottomY} texture={textures.shaft} palette={palette} />
      {timeline.obstacles.map((o) => {
        if (o.kind === 'rod') {
          if (!near((o.a.y + o.b.y) / 2)) return null;
          return <MelodyRod key={o.id} rod={o} hit={hitStateAt(hitsById.get(o.id), time)} textures={textures} palette={palette} beads={look.cueBeads} />;
        }
        if (!near(o.points[0].y) && !near(o.points[o.points.length - 1].y)) return null;
        return <GlideSlide key={o.id} slide={o} glides={glidesById.get(o.id)} time={time} textures={textures} palette={palette} />;
      })}
      <StyledBall x={bx} y={by} rot={rot} radius={timeline.ballRadius} tint={palette.ballTint} cubeSize={cubeSize} style={look.ballStyle} shape={look.ballShape} />
      {camera.depthOfField > 0 ? <FocusPass x={bx} y={by} amount={camera.depthOfField} range={camera.focusRange} /> : null}
    </>
  );
};

const NotBuilt: React.FC<{id: string}> = ({id}) => (
  <AbsoluteFill style={{alignItems: 'center', justifyContent: 'center', color: '#e2e8f0', fontFamily: 'monospace', fontSize: 42, textAlign: 'center', padding: 80}}>
    {`Composition "${id}" has no timeline yet.\nRun: npm run build:comp -- --comp=${id}`}
  </AbsoluteFill>
);

export const ShortsScene: React.FC<{config: CompConfig; timeline: Timeline}> = ({config, timeline}) => {
  const frame = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  const look = useMemo(() => resolveLook(config), [config]);

  if (timeline.frames.length === 0) {
    return (
      <AbsoluteFill style={{backgroundColor: look.palette.background}}>
        <NotBuilt id={config.id} />
      </AbsoluteFill>
    );
  }

  const index = Math.min(frame, timeline.frames.length - 1);
  return (
    <AbsoluteFill style={{backgroundColor: look.palette.background}}>
      <ThreeCanvas
        width={width}
        height={height}
        dpr={1}
        // three >= 0.18x removed PCFSoftShadowMap (R3F's `shadows` default) and falls back to PCF with a warning.
        shadows="percentage"
        gl={{antialias: true, powerPreference: 'high-performance'}}
        camera={{fov: CAMERA_FOV, near: 0.1, far: 200, position: [0, timeline.frames[index][3], CAMERA_Z]}}
      >
        <World seed={config.seed} look={look} timeline={timeline} frame={index} time={frame / fps} cubeSize={height >= 2560 ? 512 : height <= 640 ? 96 : 384} />
      </ThreeCanvas>
      {timeline.audioFile ? <Audio src={staticFile(timeline.audioFile)} /> : null}
    </AbsoluteFill>
  );
};
