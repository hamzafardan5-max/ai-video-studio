import type {BallShape, BallStyle, CompConfig, Palette, ThemeName, VisualOptions} from './types';

export const THEME_NAMES = ['original', 'space', 'candy', 'ocean', 'winter', 'retro-arcade'] as const;
export const BALL_STYLES = ['glass', 'glow', 'rainbow', 'solid', 'chrome', 'cartoon'] as const;
export const BALL_SHAPES = ['sphere', 'faceted', 'diamond', 'pixel'] as const;

type Look = {
  theme: ThemeName;
  palette: Palette;
  ballStyle: BallStyle;
  ballShape: BallShape;
  cueBeads: string | null;
  camera: Required<NonNullable<VisualOptions['camera']>>;
};

const palette = (...colors: [string, string, string, string, string, string, string, string]): Palette => {
  const [background, wall, wallAccent, rod, rodGlow, slide, slideGlow, ballTint] = colors;
  return {background, wall, wallAccent, rod, rodGlow, slide, slideGlow, ballTint};
};
const themes: Record<ThemeName, Omit<Look, 'theme'>> = {
  original: {palette: palette('#05070d','#1b2333','#38bdf8','#c7d2fe','#60a5fa','#a3e635','#bef264','#e0f2fe'),
    ballStyle: 'glass', ballShape: 'sphere', cueBeads: null, camera: {tilt: 0, roll: 0, depthOfField: 0, focusRange: 2}},
  space: {palette: palette('#070516','#15122d','#7f66ff','#c5b5ff','#ad87ff','#497df8','#99f7ff','#93bdff'),
    ballStyle: 'chrome', ballShape: 'faceted', cueBeads: '#9b8bff', camera: {tilt: -6, roll: 1.5, depthOfField: 1.6, focusRange: 1.7}},
  candy: {palette: palette('#ffe9f3','#e8aaca','#78e5cd','#fd77ae','#ffd9ee','#74dcca','#c2ffee','#fb5ba9'),
    ballStyle: 'cartoon', ballShape: 'sphere', cueBeads: '#ff477b', camera: {tilt: 4, roll: -1, depthOfField: 1, focusRange: 2.1}},
  ocean: {palette: palette('#052533','#0e4050','#53dac9','#98f5de','#7bffe1','#319bf5','#81ddff','#59d5f2'),
    ballStyle: 'glass', ballShape: 'sphere', cueBeads: '#a4f9ef', camera: {tilt: -3, roll: -1.2, depthOfField: 1.9, focusRange: 1.8}},
  winter: {palette: palette('#d5effc','#819eba','#effbff','#ecfaff','#85d9ff','#759dcb','#e3fdff','#b1e7ff'),
    ballStyle: 'chrome', ballShape: 'diamond', cueBeads: '#d0efff', camera: {tilt: 5, roll: 0.8, depthOfField: 0.85, focusRange: 2.3}},
  'retro-arcade': {palette: palette('#10051e','#271440','#f93cb4','#81ecff','#21fdff','#fb4398','#ff95c9','#eaff48'),
    ballStyle: 'glow', ballShape: 'pixel', cueBeads: '#ffdf56', camera: {tilt: -5, roll: 2, depthOfField: 1.2, focusRange: 1.5}},
};

export function resolveLook(config: Pick<CompConfig, 'visual' | 'palette'>): Look {
  const visual = config.visual;
  const theme = visual?.theme ?? 'original';
  const preset = themes[theme];
  if (!preset) throw new Error(`Unknown visual theme "${theme}".`);
  const ballStyle = visual?.ballStyle ?? preset.ballStyle;
  const ballShape = visual?.ballShape ?? preset.ballShape;
  if (!BALL_STYLES.includes(ballStyle) || !BALL_SHAPES.includes(ballShape)) throw new Error('Unknown ball style or shape. See SKILL.md for supported choices.');
  const camera = {...preset.camera, ...visual?.camera};
  if (!Object.values(camera).every(Number.isFinite) || Math.abs(camera.tilt) > 12 || Math.abs(camera.roll) > 8 ||
      camera.depthOfField < 0 || camera.depthOfField > 4 || camera.focusRange <= 0 || camera.focusRange > 20) {
    throw new Error('Camera tilt must be ±12°, roll ±8°, depthOfField 0–4 and focusRange greater than 0 and at most 20.');
  }
  return {theme, ballStyle, ballShape, camera, cueBeads: visual?.cueBeads === undefined ? preset.cueBeads : visual.cueBeads,
    palette: {...preset.palette, ...config.palette, ...visual?.colors}};
}
