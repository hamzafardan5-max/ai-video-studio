import {useFrame, useThree} from '@react-three/fiber';
import {DepthOfFieldEffect, EffectComposer, EffectPass, RenderPass} from 'postprocessing';
import {useLayoutEffect, useRef} from 'react';
import {HalfFloatType, Vector3} from 'three';

export const FocusPass: React.FC<{x: number; y: number; amount: number; range: number}> = ({x, y, amount, range}) => {
  const {gl, scene, camera, size} = useThree();
  const pass = useRef<{composer: EffectComposer; focus: DepthOfFieldEffect} | null>(null);
  useLayoutEffect(() => {
    const autoClear = gl.autoClear;
    const composer = new EffectComposer(gl, {frameBufferType: HalfFloatType});
    const focus = new DepthOfFieldEffect(camera, {worldFocusRange: range, bokehScale: amount, resolutionScale: 0.5});
    focus.target = new Vector3();
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new EffectPass(camera, focus));
    composer.setSize(size.width, size.height, false);
    pass.current = {composer, focus};
    return () => {
      pass.current = null;
      composer.dispose();
      gl.autoClear = autoClear;
    };
  }, [gl, scene, camera, size.width, size.height, amount, range]);
  useFrame(() => {
    const state = pass.current;
    if (!state) {
      gl.render(scene, camera);
      return;
    }
    state.focus.target?.set(x, y, 0);
    state.composer.render(0);
  }, 1);
  return null;
};
