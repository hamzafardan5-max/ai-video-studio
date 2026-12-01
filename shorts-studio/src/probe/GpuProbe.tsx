import {AbsoluteFill} from 'remotion';

export type GpuProbeProps = {renderer: string; vendor: string; version: string};

/** Runs inside the render browser (via calculateMetadata) so we see what Chromium actually uses. */
export function probeWebGL(): GpuProbeProps {
  const canvas = document.createElement('canvas');
  const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
  if (!gl) return {renderer: 'NO_WEBGL', vendor: 'NO_WEBGL', version: ''};
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return {
    renderer: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
    vendor: String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
    version: String(gl.getParameter(gl.VERSION)),
  };
}

export const GpuProbe: React.FC<GpuProbeProps> = ({renderer, vendor, version}) => (
  <AbsoluteFill style={{backgroundColor: '#05070d', color: '#e2e8f0', fontFamily: 'monospace', fontSize: 36, padding: 80, gap: 24}}>
    <div>{`WebGL renderer: ${renderer}`}</div>
    <div>{`Vendor: ${vendor}`}</div>
    <div>{`Version: ${version}`}</div>
  </AbsoluteFill>
);
