/**
 * Battle of Waterloo — 18 June 1815, Mont-Saint-Jean ridge, present-day Belgium.
 *
 * Research protocol: PERIOD_RESEARCH_MATRIX.napoleonic (see shared/battle-engine/historicalResearch.ts)
 *  - Pass 1 (baseline): Wikipedia, "Battle of Waterloo" — geography, order of battle, casualty figures.
 *  - Pass 2 (primary/authoritative): Wellington's Waterloo Dispatch (19 June 1815); Napoleon
 *    Correspondence (Le Caillou order, 11:00); Clausewitz, Campaign of 1815; Siborne (1848);
 *    Barbero, The Battle: A New History of Waterloo (2005).
 *
 * Primary-source anchors used below:
 *  - Wellington's dispatch: "about ten o'clock [Napoleon] commenced a furious attack upon our
 *    post at Hougoumont" — the opening attack (11:00–11:30).
 *  - Napoleon's 11:00 order: Reille (left) and d'Erlon (right) attack Mont-Saint-Jean; a
 *    grande batterie of reserve artillery bombards the centre; d'Erlon then breaks the Allied
 *    left and rolls up the line (Napoleon Correspondence).
 *  - Siborne / Barbero: d'Erlon's four divisions in massed columns (~14,000) advanced a little
 *    after 13:00; the British heavy cavalry (Household + Union Brigades) charged and took two
 *    French eagles, then were cut apart by Milhaud's cuirassiers and Jaquinot's lancers.
 *  - Wellington: "the success of the battle turned upon closing the gates at Hougoumont."
 *  - Prussian IV Corps (Bülow) arrived at Plancenoit ~16:30; Zieten's I Corps followed.
 *  - The Imperial Guard assault (~19:30) was broken by Maitland's Foot Guards; "La Garde recule".
 *  - Casualties: French ~25,000 killed/wounded + ~7,000 captured; Coalition ~24,000
 *    (Wellington ~17,000, Blücher ~7,000).
 *
 * Map convention:
 *  - +X = east, -X = west, +Z = south, -Z = north.
 *  - France (attacker) deploys south (+Z) facing north (-Z).
 *  - Anglo-Allied (defender) holds the Mont-Saint-Jean ridge at z = -14 facing south (+Z).
 *  - Prussian IV Corps (defender reinforcements) enters from the east (+X) and marches west.
 *  - Safe portrait bounds: X in [-34, 34], Z in [-40, 40].
 *
 * Voiceover sync (recording: 77.56s @ 30fps = 2327 frames):
 *  - 0.00–7.56s  (0–227f)    cold open / title card
 *  - 8.37–14.36s (251–431f)  Napoleon escapes Elba, strategic setup
 *  - 15.13–20.96s(454–629f)  Wellington on the ridge; Hougoumont
 *  - 21.44–28.20s(643–846f)  Grand Battery + d'Erlon
 *  - 28.71–34.71s(861–1041f) British heavy cavalry
 *  - 35.27–41.29s(1058–1239f)Ney's massed cavalry
 *  - 41.81–47.74s(1254–1432f)La Haye Sainte falls
 *  - 48.19–53.15s(1446–1595f)Prussians at Plancenoit
 *  - 53.76–60.84s(1613–1825f)Imperial Guard
 *  - 61.28–68.50s(1838–2055f)The rout
 *  - 68.98–77.40s(2069–2327f)Outcome / abdication
 */

import { HistoricalBattleData } from '../shared/battle-engine/battleData';
import { TroopUnitData, UnitWaypoint } from '../shared/battle-engine/TroopUnit';
import { UnitCategory } from '../shared/battle-engine/unitTextureGenerator';
import { createBattleLine } from '../shared/battle-engine/formationBuilder';
import { buildThreeActCameraKeyframes } from '../shared/battle-engine/CameraRig';
import { getResearchGuideForEra } from '../shared/battle-engine/historicalResearch';

const RESEARCH = getResearchGuideForEra('napoleonic');

const FRANCE = '#3f63c8';    // French blue
const COALITION = '#c0453c'; // British red / Coalition

/** France (attacker) at +Z faces north (-Z). */
const FRENCH_FACING = Math.PI;
/** Anglo-Allied (defender) at -Z faces south (+Z). */
const ALLIED_FACING = 0;
/** Prussian reinforcements enter from +X marching west (-X). */
const PRUSSIAN_FACING = -Math.PI / 2;

const p = (
  frame: number,
  x: number,
  z: number,
  rotationY: number,
  strength = 1,
  extra?: Partial<UnitWaypoint>
): UnitWaypoint => ({ frame, x, z, rotationY, strength, ...extra });

const makeUnit = (
  id: string,
  label: string,
  faction: 'attacker' | 'defender',
  category: UnitCategory,
  width: number,
  depth: number,
  waypoints: UnitWaypoint[]
): TroopUnitData => ({ id, label, faction, category, width, depth, waypoints });

// ---------------------------------------------------------------------------
// Anglo-Allied army — reverse-slope line on the Mont-Saint-Jean ridge
// (Wellington's dispatch: line concealed behind the crest, flanks anchored at
//  Hougoumont and Papelotte, La Haye Sainte held by the King's German Legion).
// ---------------------------------------------------------------------------

const alliedLine = createBattleLine({
  prefix: 'allied-line',
  labelPrefix: 'Allied Line',
  count: 6,
  centerX: -2,
  z: -14,
  faction: 'defender',
  category: 'musketeers',
  unitWidth: 6,
  unitDepth: 2.4,
  gapX: 4,
}).map((u) => {
  const x = u.waypoints[0].x;
  const isFlank = Math.abs(x) >= 23;
  return makeUnit(u.id, u.label, 'defender', 'musketeers', u.width, u.depth, [
    p(0, x, -14, ALLIED_FACING),
    p(900, x, -14, ALLIED_FACING, 0.96),
    p(1300, x, -14, ALLIED_FACING, 0.86),
    p(1500, x, -14, ALLIED_FACING, 0.78),
    p(1900, x, isFlank ? -14 : -10, ALLIED_FACING, 0.82),
    p(2069, x, isFlank ? -14 : -10, ALLIED_FACING, 0.82),
  ]);
});

// Hougoumont garrison — the anchor of the Allied right. Held all day.
const hougoumontGarrison = [
  makeUnit('allied-hougoumont-1', 'Hougoumont', 'defender', 'infantry', 5, 2.6, [
    p(0, -31, -9, ALLIED_FACING),
    p(2069, -31, -9, ALLIED_FACING, 0.85),
  ]),
  makeUnit('allied-hougoumont-2', 'Hougoumont Wood', 'defender', 'infantry', 5, 2.6, [
    p(0, -25, -4, ALLIED_FACING),
    p(2069, -25, -4, ALLIED_FACING, 0.8),
  ]),
];

// La Haye Sainte — King's German Legion; overrun in phase 6 when ammunition runs out.
const laHayeSainteGarrison = [
  makeUnit('allied-lhs-1', "King's German Legion", 'defender', 'infantry', 5, 2.6, [
    p(0, -7, -11, ALLIED_FACING),
    p(1254, -7, -11, ALLIED_FACING),
    p(1350, -7, -11, ALLIED_FACING, 0, { isRouting: true }),
  ]),
  makeUnit('allied-lhs-2', 'Lüneburg Battalion', 'defender', 'infantry', 5, 2.6, [
    p(0, 1, -9, ALLIED_FACING),
    p(1254, 1, -9, ALLIED_FACING),
    p(1350, 1, -9, ALLIED_FACING, 0, { isRouting: true }),
  ]),
];

// Papelotte — anchor of the Allied left, commanding the Wavre road.
const papelotteGarrison = makeUnit(
  'allied-papelotte',
  'Papelotte',
  'defender',
  'infantry',
  5,
  2.6,
  [
    p(0, 29, -10, ALLIED_FACING),
    p(2069, 29, -10, ALLIED_FACING, 0.85),
  ]
);

// Allied artillery behind the ridge.
const alliedArtillery = createBattleLine({
  prefix: 'allied-battery',
  labelPrefix: 'Allied Battery',
  count: 3,
  centerX: 0,
  z: -19,
  faction: 'defender',
  category: 'artillery',
  unitWidth: 4.5,
  unitDepth: 2.2,
  gapX: 2.5,
}).map((u) => {
  const x = u.waypoints[0].x;
  return makeUnit(u.id, u.label, 'defender', 'artillery', u.width, u.depth, [
    p(0, x, -19, ALLIED_FACING),
    p(2069, x, -19, ALLIED_FACING, 0.9),
  ]);
});

// British heavy cavalry (Household + Union Brigades) — held behind the ridge on
// the Allied left, then charged d'Erlon's flank and were cut apart (Siborne; Barbero).
const heavyCavalry = [
  makeUnit('allied-household', 'Household Brigade', 'defender', 'cavalry', 4.5, 2.2, [
    p(0, 30, -20, ALLIED_FACING),
    p(900, 30, -20, ALLIED_FACING),
    p(960, 34, -6, ALLIED_FACING, 0.85, { inCombat: true }),
    p(1040, 20, 8, ALLIED_FACING, 0.4, { inCombat: true }),
    p(1120, -10, 8, ALLIED_FACING, 0.35),
    p(2069, -10, 8, ALLIED_FACING, 0.35),
  ]),
  makeUnit('allied-union', 'Union Brigade', 'defender', 'cavalry', 4.5, 2.2, [
    p(0, 30, -20, ALLIED_FACING),
    p(900, 30, -20, ALLIED_FACING),
    p(960, 40, -8, ALLIED_FACING, 0.85, { inCombat: true }),
    p(1040, 26, 8, ALLIED_FACING, 0.4, { inCombat: true }),
    p(1120, 22, 8, ALLIED_FACING, 0.35),
    p(2069, 22, 8, ALLIED_FACING, 0.35),
  ]),
];

const wellington = makeUnit('allied-wellington', 'Wellington', 'defender', 'commander', 4, 2.5, [
  p(0, 0, -28, ALLIED_FACING),
  p(2069, 0, -28, ALLIED_FACING, 0.95),
]);

// ---------------------------------------------------------------------------
// French Army of the North — Napoleon
// ---------------------------------------------------------------------------

// Reille's II Corps (French left) — the all-day attack on Hougoumont.
const reille = createBattleLine({
  prefix: 'french-reille',
  labelPrefix: "Reille's Corps",
  count: 3,
  centerX: -26,
  z: 20,
  faction: 'attacker',
  category: 'musketeers',
  unitWidth: 6,
  unitDepth: 2.4,
  gapX: 1.2,
}).map((u) => {
  const x = u.waypoints[0].x;
  return makeUnit(u.id, u.label, 'attacker', 'musketeers', u.width, u.depth, [
    p(0, x, 20, FRENCH_FACING),
    p(500, x, 20, FRENCH_FACING),
    p(580, x, 10, FRENCH_FACING, 0.9, { inCombat: true }),
    p(643, x, 8, FRENCH_FACING, 0.85, { inCombat: true }),
    p(2069, x, 8, FRENCH_FACING, 0.8),
  ]);
});

// d'Erlon's I Corps (French right) — massed divisions, ~14,000 men.
// The leftmost division rallies and storms La Haye Sainte (phase 6).
const derlon = createBattleLine({
  prefix: 'french-derlon',
  labelPrefix: "d'Erlon's Corps",
  count: 3,
  centerX: 10,
  z: 22,
  faction: 'attacker',
  category: 'musketeers',
  unitWidth: 6,
  unitDepth: 2.4,
  gapX: 2,
}).map((u, i) => {
  const x = u.waypoints[0].x;
  if (i === 0) {
    return makeUnit(u.id, "d'Erlon (LHS Assault)", 'attacker', 'musketeers', u.width, u.depth, [
      p(0, x, 22, FRENCH_FACING),
      p(660, x, 22, FRENCH_FACING),
      p(780, x, 0, FRENCH_FACING, 0.9, { inCombat: true }),
      p(861, x, -4, FRENCH_FACING, 0.8, { inCombat: true }),
      p(960, x, 4, FRENCH_FACING, 0.5, { isRouting: true }),
      p(1120, -18, 2, FRENCH_FACING, 0.7),
      p(1300, -10, -6, FRENCH_FACING, 0.75, { inCombat: true }),
      p(1446, -6, -8, FRENCH_FACING, 0.7, { inCombat: true }),
      p(1600, -2, -4, FRENCH_FACING, 0.6, { isRouting: true }),
      p(1700, -2, 4, FRENCH_FACING, 0.5, { isRouting: true }),
      p(1850, 8, 20, FRENCH_FACING, 0.45, { isRouting: true }),
      p(2069, 20, 40, FRENCH_FACING, 0.4, { isRouting: true }),
    ]);
  }
  if (i === 1) {
    return makeUnit(u.id, u.label, 'attacker', 'musketeers', u.width, u.depth, [
      p(0, x, 22, FRENCH_FACING),
      p(660, x, 22, FRENCH_FACING),
      p(780, x, 0, FRENCH_FACING, 0.9, { inCombat: true }),
      p(861, x, -4, FRENCH_FACING, 0.8, { inCombat: true }),
      p(960, x, 4, FRENCH_FACING, 0.4, { isRouting: true }),
      p(1120, -20, 16, FRENCH_FACING, 0.3, { isRouting: true }),
      p(2069, -20, 16, FRENCH_FACING, 0.3),
    ]);
  }
  return makeUnit(u.id, u.label, 'attacker', 'musketeers', u.width, u.depth, [
    p(0, x, 22, FRENCH_FACING),
    p(660, x, 22, FRENCH_FACING),
    p(780, x, 0, FRENCH_FACING, 0.9, { inCombat: true }),
    p(861, x, -4, FRENCH_FACING, 0.8, { inCombat: true }),
    p(960, x, 4, FRENCH_FACING, 0.4, { isRouting: true }),
    p(1080, 44, 40, FRENCH_FACING, 0.3, { isRouting: true }),
    p(1120, 44, 46, FRENCH_FACING, 0.3, { isRouting: true }),
    p(2069, 44, 46, FRENCH_FACING, 0.3),
  ]);
});

// The grande batterie — massed guns on the flanks of the French centre.
const grandBatteryWest = createBattleLine({
  prefix: 'french-grand-battery-west',
  labelPrefix: 'Grande Batterie',
  count: 2,
  centerX: -23,
  z: 26,
  faction: 'attacker',
  category: 'artillery',
  unitWidth: 4.2,
  unitDepth: 2.2,
  gapX: 2,
}).map((u) => {
  const x = u.waypoints[0].x;
  return makeUnit(u.id, u.label, 'attacker', 'artillery', u.width, u.depth, [
    p(0, x, 26, FRENCH_FACING),
    p(700, x, 26, FRENCH_FACING, 1, { inCombat: true }),
    p(861, x, 26, FRENCH_FACING, 0.95, { inCombat: true }),
    p(2069, x, 26, FRENCH_FACING, 0.9),
  ]);
});

const grandBatteryEast = createBattleLine({
  prefix: 'french-grand-battery-east',
  labelPrefix: 'Grande Batterie',
  count: 2,
  centerX: 21,
  z: 26,
  faction: 'attacker',
  category: 'artillery',
  unitWidth: 4.2,
  unitDepth: 2.2,
  gapX: 2,
}).map((u) => {
  const x = u.waypoints[0].x;
  return makeUnit(u.id, u.label, 'attacker', 'artillery', u.width, u.depth, [
    p(0, x, 26, FRENCH_FACING),
    p(700, x, 26, FRENCH_FACING, 1, { inCombat: true }),
    p(861, x, 26, FRENCH_FACING, 0.95, { inCombat: true }),
    p(2069, x, 26, FRENCH_FACING, 0.9),
  ]);
});

// The Imperial Guard — Napoleon's last reserve, committed at ~19:30.
const imperialGuard = createBattleLine({
  prefix: 'french-guard',
  labelPrefix: 'Imperial Guard',
  count: 4,
  centerX: 0,
  z: 31,
  faction: 'attacker',
  category: 'heavy-infantry',
  unitWidth: 6,
  unitDepth: 2.4,
  gapX: 2,
}).map((u) => {
  const x = u.waypoints[0].x;
  return makeUnit(u.id, u.label, 'attacker', 'heavy-infantry', u.width, u.depth, [
    p(0, x, 31, FRENCH_FACING),
    p(1640, x, 31, FRENCH_FACING),
    p(1740, x, -2, FRENCH_FACING, 0.95, { inCombat: true }),
    p(1800, x, -8, FRENCH_FACING, 0.7, { inCombat: true }),
    p(1860, x, 4, FRENCH_FACING, 0.3, { isRouting: true }),
    p(2069, x, 16, FRENCH_FACING, 0.2, { isRouting: true }),
  ]);
});

// Milhaud's cuirassiers — Ney's massed cavalry against the Allied squares.
const cuirassiers = createBattleLine({
  prefix: 'french-cuirassiers',
  labelPrefix: 'Cuirassiers',
  count: 2,
  centerX: 33,
  z: 20,
  faction: 'attacker',
  category: 'cavalry',
  unitWidth: 4.2,
  unitDepth: 2.2,
  gapX: 2,
}).map((u) => {
  const x = u.waypoints[0].x;
  return makeUnit(u.id, u.label, 'attacker', 'cavalry', u.width, u.depth, [
    p(0, x, 12, FRENCH_FACING),
    p(1080, x, 12, FRENCH_FACING),
    p(1180, x, 10, FRENCH_FACING, 0.9, { inCombat: true }),
    p(1254, x, -2, FRENCH_FACING, 0.7, { inCombat: true }),
    p(2069, x, -2, FRENCH_FACING, 0.55),
  ]);
});

// Jaquinot's lancers — cut apart the British heavy cavalry.
const lancers = makeUnit('french-lancers', 'Lancers', 'attacker', 'lancers', 4.2, 2.2, [
  p(0, 44, 33, FRENCH_FACING),
  p(640, 44, 33, FRENCH_FACING),
  p(720, 42, 22, FRENCH_FACING, 0.85, { inCombat: true }),
  p(1100, 44, 28, FRENCH_FACING, 0.7),
  p(2069, 44, 28, FRENCH_FACING, 0.65),
]);

const napoleon = makeUnit('french-napoleon', 'Napoleon', 'attacker', 'commander', 4, 2.5, [
  p(0, 0, 40, FRENCH_FACING),
  p(2069, 0, 40, FRENCH_FACING, 0.95),
]);

const ney = makeUnit('french-ney', 'Ney', 'attacker', 'commander', 4, 2.5, [
  p(0, 12, 38, FRENCH_FACING),
  p(2069, 12, 38, FRENCH_FACING, 0.95),
]);

// ---------------------------------------------------------------------------
// Prussian IV Corps (Bülow) — arrives from the east, storms Plancenoit.
// ---------------------------------------------------------------------------

const prussians = [
  makeUnit('prussia-bulow-1', 'Prussian IV Corps', 'defender', 'musketeers', 5.5, 2.4, [
    p(0, 42, 3, PRUSSIAN_FACING),
    p(1470, 42, 3, PRUSSIAN_FACING),
    p(1560, 26, 16, PRUSSIAN_FACING, 0.95, { inCombat: true }),
    p(1613, 26, 16, PRUSSIAN_FACING, 0.9, { inCombat: true }),
    p(2069, 26, 16, PRUSSIAN_FACING, 0.9),
  ]),
  makeUnit('prussia-bulow-2', 'Prussian IV Corps', 'defender', 'musketeers', 5.5, 2.4, [
    p(0, 42, 10, PRUSSIAN_FACING),
    p(1470, 42, 10, PRUSSIAN_FACING),
    p(1560, 30, 27, PRUSSIAN_FACING, 0.95, { inCombat: true }),
    p(1613, 30, 27, PRUSSIAN_FACING, 0.9, { inCombat: true }),
    p(2069, 30, 27, PRUSSIAN_FACING, 0.9),
  ]),
  makeUnit('prussia-bulow-3', 'Prussian IV Corps', 'defender', 'musketeers', 5.5, 2.4, [
    p(0, 42, 17, PRUSSIAN_FACING),
    p(1470, 42, 17, PRUSSIAN_FACING),
    p(1560, 26, 34, PRUSSIAN_FACING, 0.95, { inCombat: true }),
    p(1613, 26, 34, PRUSSIAN_FACING, 0.9, { inCombat: true }),
    p(2069, 26, 34, PRUSSIAN_FACING, 0.9),
  ]),
];

const blucher = makeUnit('prussia-blucher', 'Blücher', 'defender', 'commander', 4, 2.5, [
  p(0, 44, -8, PRUSSIAN_FACING),
  p(1470, 44, -8, PRUSSIAN_FACING),
  p(1560, 44, -8, PRUSSIAN_FACING, 0.95),
  p(2069, 44, -8, PRUSSIAN_FACING, 0.95),
]);

// ---------------------------------------------------------------------------
// Battle assembly
// ---------------------------------------------------------------------------

export const battleData: HistoricalBattleData = {
  id: 'battle-of-waterloo',
  title: 'Battle of Waterloo',
  shortTitle: 'Waterloo',
  introKicker: 'Hundred Days · 18 June 1815',
  date: '18 June 1815',
  location: 'Mont-Saint-Jean, Belgium',
  era: RESEARCH.era,
  historicalSources: [
    "Wellington's Waterloo Dispatch to Lord Bathurst, 19 June 1815 (London Gazette, 22 June 1815)",
    'Napoleon Correspondence, 18 June 1815 — General Order, Le Caillou, 11:00',
    'Clausewitz, Campaign of 1815 (Der Feldzug von 1815)',
    'Siborne, History of the War in France and Belgium in 1815 (1848)',
    'Barbero, The Battle: A New History of Waterloo (2005)',
    'Wikipedia, "Battle of Waterloo" (accessed November 2026)',
  ],
  seed: 'waterloo-1815-v1',

  factions: {
    attacker: {
      name: 'France',
      commander: 'Napoleon Bonaparte',
      strength: '72,000',
      color: FRANCE,
    },
    defender: {
      name: 'Anglo-Allied',
      commander: 'Duke of Wellington',
      strength: '68,000',
      color: COALITION,
    },
  },

  terrain: {
    baseColor: '#5a6b4a',
    highlandColor: '#8c7853',
    waterColor: '#264653',
    gridOpacity: 0.12,
    features: [
      // The Mont-Saint-Jean ridge — Wellington's reverse-slope position.
      { id: 'mont-saint-jean', name: 'Mont-Saint-Jean', type: 'ridge', x: 0, z: -16, radiusX: 42, radiusZ: 7, elevation: 1.7 },
      // Hougoumont — the anchor of the Allied right.
      { id: 'hougoumont', name: 'Hougoumont', type: 'fortification', x: -28, z: -10, radiusX: 5, radiusZ: 5, elevation: 0.5 },
      { id: 'hougoumont-wood', name: 'Hougoumont Wood', type: 'forest', x: -34, z: -13, radiusX: 7, radiusZ: 6, elevation: 0.3 },
      // La Haye Sainte — the fortified farmhouse in the centre.
      { id: 'la-haye-sainte', name: 'La Haye Sainte', type: 'fortification', x: -3, z: -10, radiusX: 4, radiusZ: 4, elevation: 0.4 },
      // Papelotte — the anchor of the Allied left.
      { id: 'papelotte', name: 'Papelotte', type: 'fortification', x: 26, z: -11, radiusX: 5, radiusZ: 5, elevation: 0.5 },
      // Plancenoit — the village on the French right, taken by the Prussians.
      { id: 'plancenoit', name: 'Plancenoit', type: 'fortification', x: 29, z: 21, radiusX: 7, radiusZ: 6, elevation: 0.9 },
      { id: 'bois-de-paris', name: 'Bois de Paris', type: 'forest', x: 38, z: 26, radiusX: 7, radiusZ: 7, elevation: 0.3 },
      // The Smohain defile — wet ground on the Allied left.
      { id: 'smohain', name: 'Smohain Defile', type: 'marsh', x: 28, z: -30, radiusX: 8, radiusZ: 6, elevation: -0.5 },
      // Rossomme — Napoleon's command post on the southern ridge.
      { id: 'rossomme', name: 'Rossomme', type: 'hill', x: 0, z: 34, radiusX: 9, radiusZ: 6, elevation: 1.1 },
    ],
  },

  phases: [
    {
      startFrame: 0,
      endFrame: 454,
      title: 'THE RIDGE',
      subtitle: "Wellington's reverse-slope line on the Mont-Saint-Jean ridge",
    },
    {
      startFrame: 454,
      endFrame: 643,
      title: 'HOUGOUMONT',
      subtitle: "Napoleon's opening attack becomes an all-day slaughter",
    },
    {
      startFrame: 643,
      endFrame: 861,
      title: 'THE GRAND BATTERY',
      subtitle: "Eighty guns, then d'Erlon's fourteen thousand",
    },
    {
      startFrame: 861,
      endFrame: 1058,
      title: 'THE HEAVY CAVALRY',
      subtitle: 'Eagles taken — then cut apart by lancers',
    },
    {
      startFrame: 1058,
      endFrame: 1254,
      title: "NEY'S GAMBIT",
      subtitle: 'Nine thousand sabres against the infantry squares',
    },
    {
      startFrame: 1254,
      endFrame: 1446,
      title: 'LA HAYE SAINTE',
      subtitle: 'The Allied centre is exposed',
    },
    {
      startFrame: 1446,
      endFrame: 1613,
      title: 'THE PRUSSIANS',
      subtitle: "Bülow's IV Corps storms Plancenoit",
    },
    {
      startFrame: 1613,
      endFrame: 1838,
      title: 'THE IMPERIAL GUARD',
      subtitle: "'La Garde recule!'",
    },
    {
      startFrame: 1838,
      endFrame: 2069,
      title: 'THE ROUT',
      subtitle: "Wellington waves his hat — the general advance",
    },
  ],

  // 3-act arc: wide establishing (y=135) → single climax zoom onto the
  // Imperial Guard attack at the Allied centre (y≈118) → pull-back to the
  // wide overview for the rout.
  cameraKeyframes: buildThreeActCameraKeyframes(2327, { x: 0, z: -14, frame: 1725 }),

  units: [
    ...alliedLine,
    ...hougoumontGarrison,
    ...laHayeSainteGarrison,
    papelotteGarrison,
    ...alliedArtillery,
    ...heavyCavalry,
    wellington,
    ...reille,
    ...derlon,
    ...grandBatteryWest,
    ...grandBatteryEast,
    ...imperialGuard,
    ...cuirassiers,
    lancers,
    napoleon,
    ney,
    ...prussians,
    blucher,
  ],

  // "Plan → Pause → Execute": each arrow fires ~45 frames before its troops
  // move, holds ≤ 45 frames (1.5s), and fades before the blocks advance.
  arrows: [
    {
      id: 'arrow-hougoumont',
      faction: 'attacker',
      style: 'advance',
      startFrame: 455,
      durationFrames: 45,
      width: 2.6,
      points: [
        [-28, 16],
        [-30, 4],
        [-30, -4],
      ],
    },
    {
      id: 'arrow-derlon',
      faction: 'attacker',
      style: 'advance',
      startFrame: 655,
      durationFrames: 45,
      width: 2.8,
      points: [
        [10, 20],
        [8, 2],
        [6, -6],
      ],
    },
    {
      id: 'arrow-heavy-cavalry',
      faction: 'defender',
      style: 'flank',
      startFrame: 865,
      durationFrames: 45,
      width: 2.6,
      points: [
        [32, -18],
        [32, -2],
        [22, 10],
      ],
    },
    {
      id: 'arrow-ney-cavalry',
      faction: 'attacker',
      style: 'advance',
      startFrame: 1060,
      durationFrames: 45,
      width: 2.8,
      points: [
        [33, 12],
        [33, 6],
        [33, -2],
      ],
    },
    {
      id: 'arrow-la-haye-sainte',
      faction: 'attacker',
      style: 'advance',
      startFrame: 1258,
      durationFrames: 45,
      width: 2.4,
      points: [
        [-4, 2],
        [-6, -4],
        [-6, -8],
      ],
    },
    {
      id: 'arrow-prussians',
      faction: 'defender',
      style: 'flank',
      startFrame: 1448,
      durationFrames: 45,
      width: 2.8,
      points: [
        [36, 10],
        [32, 16],
        [28, 23],
      ],
    },
    {
      id: 'arrow-imperial-guard',
      faction: 'attacker',
      style: 'advance',
      startFrame: 1616,
      durationFrames: 45,
      width: 2.8,
      points: [
        [0, 29],
        [0, 8],
        [0, -6],
      ],
    },
    {
      id: 'arrow-general-advance',
      faction: 'defender',
      style: 'advance',
      startFrame: 1850,
      durationFrames: 45,
      width: 2.6,
      points: [
        [0, -12],
        [0, -2],
        [0, 10],
      ],
    },
  ],

  outcome: {
    winner: 'Anglo-Allied',
    summary:
      'Napoleon abdicates and is exiled to Saint Helena — the Napoleonic age ends at Waterloo',
    casualties:
      'France: ~25,000 killed or wounded, ~7,000 captured. Coalition: ~24,000 (Wellington ~17,000, Blücher ~7,000).',
  },
};

export default battleData;
