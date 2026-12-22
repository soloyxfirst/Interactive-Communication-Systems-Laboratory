import type { IonosphericCondition, IonosphericTimeOfDay, Point2D } from './propagation';
import { SPEED_OF_LIGHT_MPS, computeIonosphericPropagation } from './propagation';
import type { SignalData } from './types';

// ---------- Public Types ----------

export type WirelessEnvMode = 'birds-eye' | 'side-view';
export type EnvObjectKind = 'reflective' | 'blocking';
export type EnvObjectShape = 'rect' | 'diamond';
export type MountainShape = 'peak' | 'ridge' | 'plateau';

export type EnvMaterialId =
  | 'metal'
  | 'glass'
  | 'concrete'
  | 'brick'
  | 'drywall'
  | 'wood'
  | 'rock'
  | 'soil';

export interface EnvMaterialSpec {
  id: EnvMaterialId;
  label: string;
  reflectionCoeff: number; // nominal |Gamma| at ~1 GHz
  absorptionCoeff: number;
  penetrationLossDb: number; // through-material attenuation (dB)
  relativePermittivity: number; // simplified dielectric eps_r for freq scaling
  conductivitySPerM: number;
  color: string;
  stroke: string;
  recommendedFor: EnvObjectKind | 'both';
}

export const ENV_MATERIALS: Record<EnvMaterialId, EnvMaterialSpec> = {
  metal: {
    id: 'metal',
    label: 'Metallic Plate',
    reflectionCoeff: 0.96,
    absorptionCoeff: 0.04,
    penetrationLossDb: 38,
    relativePermittivity: 1,
    conductivitySPerM: 1e6,
    color: '#64748b',
    stroke: '#1e293b',
    recommendedFor: 'reflective',
  },
  glass: {
    id: 'glass',
    label: 'Reflective Glass',
    reflectionCoeff: 0.68,
    absorptionCoeff: 0.14,
    penetrationLossDb: 5,
    relativePermittivity: 6.0,
    conductivitySPerM: 0.01,
    color: '#38bdf8',
    stroke: '#0369a1',
    recommendedFor: 'both',
  },
  concrete: {
    id: 'concrete',
    label: 'Reinforced Concrete',
    reflectionCoeff: 0.56,
    absorptionCoeff: 0.34,
    penetrationLossDb: 18,
    relativePermittivity: 7.0,
    conductivitySPerM: 0.03,
    color: '#334155',
    stroke: '#0f172a',
    recommendedFor: 'blocking',
  },
  brick: {
    id: 'brick',
    label: 'Brick Wall',
    reflectionCoeff: 0.48,
    absorptionCoeff: 0.38,
    penetrationLossDb: 12,
    relativePermittivity: 4.5,
    conductivitySPerM: 0.02,
    color: '#9a3412',
    stroke: '#431407',
    recommendedFor: 'blocking',
  },
  drywall: {
    id: 'drywall',
    label: 'Drywall Partition',
    reflectionCoeff: 0.30,
    absorptionCoeff: 0.25,
    penetrationLossDb: 4,
    relativePermittivity: 2.8,
    conductivitySPerM: 0.005,
    color: '#94a3b8',
    stroke: '#475569',
    recommendedFor: 'blocking',
  },
  wood: {
    id: 'wood',
    label: 'Dense Timber',
    reflectionCoeff: 0.36,
    absorptionCoeff: 0.32,
    penetrationLossDb: 7,
    relativePermittivity: 3.1,
    conductivitySPerM: 0.01,
    color: '#92400e',
    stroke: '#451a03',
    recommendedFor: 'blocking',
  },
  rock: {
    id: 'rock',
    label: 'Granite / Rock',
    reflectionCoeff: 0.52,
    absorptionCoeff: 0.42,
    penetrationLossDb: 42,
    relativePermittivity: 5.5,
    conductivitySPerM: 0.015,
    color: '#475569',
    stroke: '#1e293b',
    recommendedFor: 'blocking',
  },
  soil: {
    id: 'soil',
    label: 'Dense Soil',
    reflectionCoeff: 0.42,
    absorptionCoeff: 0.48,
    penetrationLossDb: 34,
    relativePermittivity: 12.0,
    conductivitySPerM: 0.02,
    color: '#78716c',
    stroke: '#292524',
    recommendedFor: 'blocking',
  },
};

export interface EnvObject2D {
  id: string;
  kind: EnvObjectKind;
  shape: EnvObjectShape;
  label: string;
  x: number; // center X in meters
  y: number; // center Y in meters
  width: number; // meters
  height: number; // meters
  rotationDeg: number; // degrees
  material: EnvMaterialId;
  reflectionCoeff: number; // [0..1]
  penetrationLossDb: number; // dB
  freqDependent: boolean;
}

export interface BoundaryWall {
  id: string;
  label: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  material: EnvMaterialId;
  reflectionCoeff: number;
  absorptionCoeff: number;
  hasGap: boolean;
  gapStart: number; // fractional [0..1] along wall
  gapLength: number; // fractional [0..1] along wall
}

export interface BirdEyeSceneState {
  worldWidthM: number;
  worldHeightM: number;
  tx: Point2D;
  rx: Point2D;
  objects: EnvObject2D[];
  boundaries: BoundaryWall[];
  enableDiffraction: boolean;
  enableBoundaryReflections: boolean;
  enablePenetration: boolean;
  maxBounces: number; // 1 or 2
}

export interface MountainObstacle {
  x: number; // normalized fraction [0.22..0.78] of link distance
  widthKm: number; // base width in km
  heightM: number; // crest height in meters
  shape: MountainShape;
  material: EnvMaterialId;
  attenuationDb: number; // additional clutter/terrain scattering loss
}

export interface SideViewSceneState {
  rangeKm: number;
  txHeightM: number;
  rxHeightM: number;
  mountain: MountainObstacle;
  ionoEnabled: boolean;
  ionoHeightKm: number;
  ionoCondition: IonosphericCondition;
  ionoTimeOfDay: IonosphericTimeOfDay;
  ionoAbsorptionDb: number;
  carrierFreqMHz: number;
}

export interface WirelessEnvConfig {
  enabled: boolean;
  mode: WirelessEnvMode;
  activeScenarioId: string;
  birdEye: BirdEyeSceneState;
  sideView: SideViewSceneState;
}

export type WirelessPathKind = 'direct' | 'reflected' | 'diffracted' | 'skywave' | 'penetrated';

export interface WirelessPathEntry {
  id: string;
  kind: WirelessPathKind;
  label: string;
  points: Point2D[]; // world meters in Bird's-Eye; (x in km, y in m/km display coords) in Side-View
  distanceM: number;
  delaySec: number;
  reflectionAngleDeg?: number;
  reflectionLossDb: number;
  diffractionLossDb: number;
  penetrationLossDb: number;
  fsplDb: number;
  totalLossDb: number;
  phaseRad: number;
  ampLinear: number;
  complexGain: { re: number; im: number };
  obstructed: boolean;
  nu?: number; // Fresnel diffraction parameter
}

export interface ShadowZonePolygon {
  objectId: string;
  points: Point2D[];
}

export interface WirelessEnvResult {
  mode: WirelessEnvMode;
  carrierFreqMHz: number;
  wavelengthM: number;
  txRxDistanceM: number;
  fsplDb: number;
  totalPathLossDb: number;
  receivedPowerDbm: number;
  losPowerDbm: number;
  reflectionLossDb: number;
  diffractionLossDb: number;
  penetrationLossDb: number;
  fadingGainDb: number;
  directStatus: 'clear' | 'obstructed' | 'penetrated';
  directObstructedBy?: string;
  meanDelaySec: number;
  rmsDelaySpreadSec: number;
  paths: WirelessPathEntry[];
  shadowZones: ShadowZonePolygon[];
  fresnelFirstZoneRadiusM?: number;
  fresnelClearanceM?: number;
  diffractionNu?: number;
  mufMHz?: number;
  ionoPenetrates?: boolean;
  ionoDelayMs?: number;
  ionoAbsorptionDb?: number;
  activeModelSummary: string;
}

export interface HeatmapGrid {
  cols: number;
  rows: number;
  valuesDbm: Float32Array;
  minDbm: number;
  maxDbm: number;
}

export interface WirelessScenarioPreset {
  id: string;
  number: number;
  title: string;
  shortTitle: string;
  description: string;
  mode: WirelessEnvMode;
  channelModel: import('./propagation').PropagationChannelModel;
  distanceKm?: number;
  carrierFreqMHz?: number;
  birdEye?: BirdEyeSceneState;
  sideView?: SideViewSceneState;
}

export interface Segment2D {
  id: string;
  ownerId: string;
  label: string;
  p1: Point2D;
  p2: Point2D;
  normal: Point2D; // unit normal
  reflectionCoeff: number;
  absorptionCoeff: number;
  material: EnvMaterialId;
  isBoundary: boolean;
  freqDependent: boolean;
}

// ---------- Helpers ----------

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function dot(a: Point2D, b: Point2D): number {
  return a.x * b.x + a.y * b.y;
}

function sub(a: Point2D, b: Point2D): Point2D {
  return { x: a.x - b.x, y: a.y - b.y };
}

function add(a: Point2D, b: Point2D): Point2D {
  return { x: a.x + b.x, y: a.y + b.y };
}

function scale(v: Point2D, s: number): Point2D {
  return { x: v.x * s, y: v.y * s };
}

function normalize(v: Point2D): Point2D {
  const len = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / len, y: v.y / len };
}

function wrapAngleRad(rad: number): number {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

/**
 * Simplified frequency-dependent effective reflection coefficient.
 * Metals remain near-ideal conductors across MHz–GHz; dielectrics vary gently with frequency
 * via a documented educational dispersion/surface-roughness factor.
 */
export function computeEffectiveReflectionCoeff(
  baseGamma: number,
  material: EnvMaterialId,
  freqMHz: number,
  freqDependent: boolean
): number {
  const g0 = clamp(baseGamma, 0.02, 0.99);
  if (!freqDependent) return g0;
  if (material === 'metal') {
    // Mild skin-depth/surface loss roll-off at very high frequencies
    const loss = 1 - Math.min(0.08, Math.log10(Math.max(1, freqMHz)) * 0.012);
    return clamp(g0 * loss, 0.75, 0.99);
  }
  const spec = ENV_MATERIALS[material];
  // Educational roughness + dielectric relaxation scaling around 900 MHz reference
  const fRatio = Math.max(0.05, freqMHz / 900);
  const epsScale = Math.sqrt(Math.max(1, spec.relativePermittivity)) / 2.6;
  const freqFactor = clamp(0.82 + 0.14 * epsScale - 0.06 * Math.log10(fRatio), 0.55, 1.15);
  return clamp(g0 * freqFactor, 0.05, 0.97);
}

/**
 * ITU-R P.526 single knife-edge diffraction loss J(nu) in dB.
 * Valid for nu = h * sqrt(2*(d1 + d2) / (lambda * d1 * d2)).
 */
export function computeKnifeEdgeLossDb(nu: number): number {
  if (nu <= -0.78) return 0;
  const val = Math.sqrt((nu - 0.1) * (nu - 0.1) + 1) + nu - 0.1;
  return Math.max(0, 6.9 + 20 * Math.log10(Math.max(1e-6, val)));
}

/**
 * First Fresnel zone radius at split distances d1, d2 (meters) for wavelength (meters).
 */
export function computeFirstFresnelRadiusM(wavelengthM: number, d1M: number, d2M: number): number {
  const d1 = Math.max(0.1, d1M);
  const d2 = Math.max(0.1, d2M);
  return Math.sqrt((wavelengthM * d1 * d2) / (d1 + d2));
}

// ---------- Default Scenes & 8 Scenarios ----------

export function createDefaultBoundaries(
  worldWidthM = 100,
  worldHeightM = 60,
  enableGaps = true
): BoundaryWall[] {
  return [
    {
      id: 'wall-top',
      label: 'Top Reflective Boundary',
      x1: 2,
      y1: 2,
      x2: worldWidthM - 2,
      y2: 2,
      material: 'metal',
      reflectionCoeff: 0.88,
      absorptionCoeff: 0.12,
      hasGap: enableGaps,
      gapStart: 0.42,
      gapLength: 0.16,
    },
    {
      id: 'wall-bottom',
      label: 'Bottom Reflective Boundary',
      x1: 2,
      y1: worldHeightM - 2,
      x2: worldWidthM - 2,
      y2: worldHeightM - 2,
      material: 'metal',
      reflectionCoeff: 0.88,
      absorptionCoeff: 0.12,
      hasGap: enableGaps,
      gapStart: 0.42,
      gapLength: 0.16,
    },
  ];
}

export const DEFAULT_BIRD_EYE_SCENE: BirdEyeSceneState = {
  worldWidthM: 100,
  worldHeightM: 60,
  tx: { x: 10, y: 30 },
  rx: { x: 89, y: 30 },
  objects: [
    {
      id: 'obj-prism-1',
      kind: 'reflective',
      shape: 'diamond',
      label: 'Reflective Prism',
      x: 36,
      y: 30,
      width: 9,
      height: 12,
      rotationDeg: 0,
      material: 'metal',
      reflectionCoeff: 0.94,
      penetrationLossDb: 36,
      freqDependent: true,
    },
    {
      id: 'obj-block-1',
      kind: 'blocking',
      shape: 'rect',
      label: 'Blocking Wall',
      x: 61,
      y: 30,
      width: 7.5,
      height: 26,
      rotationDeg: 0,
      material: 'concrete',
      reflectionCoeff: 0.52,
      penetrationLossDb: 20,
      freqDependent: true,
    },
  ],
  boundaries: createDefaultBoundaries(100, 60, true),
  enableDiffraction: true,
  enableBoundaryReflections: true,
  enablePenetration: true,
  maxBounces: 1,
};

export const DEFAULT_SIDE_VIEW_SCENE: SideViewSceneState = {
  rangeKm: 850,
  txHeightM: 65,
  rxHeightM: 55,
  mountain: {
    x: 0.48,
    widthKm: 190,
    heightM: 3400,
    shape: 'peak',
    material: 'rock',
    attenuationDb: 8,
  },
  ionoEnabled: true,
  ionoHeightKm: 285,
  ionoCondition: 'moderate',
  ionoTimeOfDay: 'day',
  ionoAbsorptionDb: 2.2,
  carrierFreqMHz: 7.5,
};

export const DEFAULT_WIRELESS_ENV_CONFIG: WirelessEnvConfig = {
  enabled: true,
  mode: 'birds-eye',
  activeScenarioId: 'combined-reference',
  birdEye: DEFAULT_BIRD_EYE_SCENE,
  sideView: DEFAULT_SIDE_VIEW_SCENE,
};

export const WIRELESS_SCENARIOS: WirelessScenarioPreset[] = [
  {
    id: 'free-space',
    number: 1,
    title: '1. Free-Space Propagation',
    shortTitle: 'Free-Space',
    description: 'Clear line-of-sight with no obstacles or reflecting walls (pure Friis inverse-square loss).',
    mode: 'birds-eye',
    channelModel: 'fspl',
    carrierFreqMHz: 900,
    birdEye: {
      worldWidthM: 100,
      worldHeightM: 60,
      tx: { x: 12, y: 30 },
      rx: { x: 88, y: 30 },
      objects: [],
      boundaries: createDefaultBoundaries(100, 60, true).map((b) => ({ ...b, reflectionCoeff: 0.05 })),
      enableDiffraction: false,
      enableBoundaryReflections: false,
      enablePenetration: false,
      maxBounces: 1,
    },
  },
  {
    id: 'blocking-obstacle',
    number: 2,
    title: '2. Blocking Obstacle & Shadow Zone',
    shortTitle: 'Blocking',
    description: 'Solid concrete barrier blocks the direct LOS ray, creating a deep shadow zone and edge diffraction.',
    mode: 'birds-eye',
    channelModel: 'obstructed',
    carrierFreqMHz: 900,
    birdEye: {
      worldWidthM: 100,
      worldHeightM: 60,
      tx: { x: 12, y: 30 },
      rx: { x: 86, y: 30 },
      objects: [
        {
          id: 'blk-sc2',
          kind: 'blocking',
          shape: 'rect',
          label: 'Concrete Building',
          x: 52,
          y: 30,
          width: 9,
          height: 24,
          rotationDeg: 0,
          material: 'concrete',
          reflectionCoeff: 0.45,
          penetrationLossDb: 22,
          freqDependent: true,
        },
      ],
      boundaries: createDefaultBoundaries(100, 60, true),
      enableDiffraction: true,
      enableBoundaryReflections: false,
      enablePenetration: true,
      maxBounces: 1,
    },
  },
  {
    id: 'reflective-surface',
    number: 3,
    title: '3. Reflective Surface (Mirror Path)',
    shortTitle: 'Reflection',
    description: 'Angled metallic reflector creates a strong specular bounce that interferes with the direct ray.',
    mode: 'birds-eye',
    channelModel: 'reflection',
    carrierFreqMHz: 900,
    birdEye: {
      worldWidthM: 100,
      worldHeightM: 60,
      tx: { x: 12, y: 34 },
      rx: { x: 88, y: 34 },
      objects: [
        {
          id: 'ref-sc3',
          kind: 'reflective',
          shape: 'rect',
          label: 'Metal Reflector',
          x: 50,
          y: 12,
          width: 24,
          height: 3.2,
          rotationDeg: 0,
          material: 'metal',
          reflectionCoeff: 0.96,
          penetrationLossDb: 38,
          freqDependent: true,
        },
      ],
      boundaries: createDefaultBoundaries(100, 60, true),
      enableDiffraction: false,
      enableBoundaryReflections: true,
      enablePenetration: false,
      maxBounces: 1,
    },
  },
  {
    id: 'multi-reflectors',
    number: 4,
    title: '4. Multiple Reflective Objects',
    shortTitle: 'Multi-Reflector',
    description: 'Diamond prism, angled metal panel, and boundary walls produce a dense multipath ray field.',
    mode: 'birds-eye',
    channelModel: 'combined',
    carrierFreqMHz: 900,
    birdEye: {
      worldWidthM: 100,
      worldHeightM: 60,
      tx: { x: 10, y: 30 },
      rx: { x: 89, y: 30 },
      objects: [
        {
          id: 'obj-prism-1',
          kind: 'reflective',
          shape: 'diamond',
          label: 'Reflective Prism',
          x: 38,
          y: 30,
          width: 9,
          height: 14,
          rotationDeg: 0,
          material: 'metal',
          reflectionCoeff: 0.94,
          penetrationLossDb: 36,
          freqDependent: true,
        },
        {
          id: 'obj-panel-2',
          kind: 'reflective',
          shape: 'rect',
          label: 'Upper Panel',
          x: 49,
          y: 10,
          width: 24,
          height: 2.8,
          rotationDeg: 0,
          material: 'glass',
          reflectionCoeff: 0.86,
          penetrationLossDb: 5,
          freqDependent: true,
        },
        {
          id: 'obj-panel-3',
          kind: 'reflective',
          shape: 'rect',
          label: 'Lower Panel',
          x: 49,
          y: 50,
          width: 24,
          height: 2.8,
          rotationDeg: 0,
          material: 'metal',
          reflectionCoeff: 0.92,
          penetrationLossDb: 34,
          freqDependent: true,
        },
        {
          id: 'obj-block-1',
          kind: 'blocking',
          shape: 'rect',
          label: 'Blocking Wall',
          x: 63,
          y: 30,
          width: 7.5,
          height: 22,
          rotationDeg: 0,
          material: 'concrete',
          reflectionCoeff: 0.52,
          penetrationLossDb: 20,
          freqDependent: true,
        },
      ],
      boundaries: createDefaultBoundaries(100, 60, true),
      enableDiffraction: true,
      enableBoundaryReflections: true,
      enablePenetration: true,
      maxBounces: 2,
    },
  },
  {
    id: 'multipath-fading',
    number: 5,
    title: '5. Multipath Fading & Rx Sweep',
    shortTitle: 'Fading',
    description: 'Strong reflections generate alternating constructive peaks and destructive nulls as Rx moves.',
    mode: 'birds-eye',
    channelModel: 'multipath-2d',
    carrierFreqMHz: 900,
    birdEye: {
      worldWidthM: 100,
      worldHeightM: 60,
      tx: { x: 10, y: 30 },
      rx: { x: 86, y: 30 },
      objects: [
        {
          id: 'ref-top-sc5',
          kind: 'reflective',
          shape: 'rect',
          label: 'North Wall Panel',
          x: 48,
          y: 12,
          width: 30,
          height: 3,
          rotationDeg: 4,
          material: 'metal',
          reflectionCoeff: 0.94,
          penetrationLossDb: 38,
          freqDependent: true,
        },
        {
          id: 'ref-bot-sc5',
          kind: 'reflective',
          shape: 'rect',
          label: 'South Glass Facade',
          x: 50,
          y: 48,
          width: 28,
          height: 3,
          rotationDeg: -5,
          material: 'glass',
          reflectionCoeff: 0.84,
          penetrationLossDb: 5,
          freqDependent: true,
        },
      ],
      boundaries: createDefaultBoundaries(100, 60, false),
      enableDiffraction: true,
      enableBoundaryReflections: true,
      enablePenetration: true,
      maxBounces: 2,
    },
  },
  {
    id: 'mountain-obstruction',
    number: 6,
    title: '6. Mountain Obstruction & Diffraction',
    shortTitle: 'Mountain',
    description: 'Side-view VHF link blocked by a tall ridge: knife-edge diffraction bends energy over the crest.',
    mode: 'side-view',
    channelModel: 'diffraction',
    carrierFreqMHz: 145,
    sideView: {
      rangeKm: 45,
      txHeightM: 65,
      rxHeightM: 50,
      mountain: {
        x: 0.50,
        widthKm: 11,
        heightM: 1450,
        shape: 'peak',
        material: 'rock',
        attenuationDb: 10,
      },
      ionoEnabled: false,
      ionoHeightKm: 280,
      ionoCondition: 'moderate',
      ionoTimeOfDay: 'day',
      ionoAbsorptionDb: 2.0,
      carrierFreqMHz: 145,
    },
  },
  {
    id: 'ionospheric-skywave',
    number: 7,
    title: '7. Ionospheric Skywave Over Mountain',
    shortTitle: 'Skywave',
    description: 'HF radio wave refracts through the ionized F-layer overhead, clearing the mountainous terrain.',
    mode: 'side-view',
    channelModel: 'ionospheric',
    carrierFreqMHz: 7.5,
    sideView: {
      rangeKm: 850,
      txHeightM: 65,
      rxHeightM: 55,
      mountain: {
        x: 0.48,
        widthKm: 190,
        heightM: 3400,
        shape: 'peak',
        material: 'rock',
        attenuationDb: 8,
      },
      ionoEnabled: true,
      ionoHeightKm: 285,
      ionoCondition: 'moderate',
      ionoTimeOfDay: 'day',
      ionoAbsorptionDb: 2.2,
      carrierFreqMHz: 7.5,
    },
  },
  {
    id: 'compare-environments',
    number: 8,
    title: '8. Compare Propagation Environments',
    shortTitle: 'Compare',
    description: 'Side-by-side metrics comparing Ideal, Free-Space, Obstructed, Reflective, Multipath, and Ionospheric.',
    mode: 'birds-eye',
    channelModel: 'combined',
    carrierFreqMHz: 900,
    birdEye: DEFAULT_BIRD_EYE_SCENE,
    sideView: DEFAULT_SIDE_VIEW_SCENE,
  },
];

// ---------- Geometry Helpers (Rotated OBB & Diamond) ----------

export function getObjectPolygon(obj: EnvObject2D): Point2D[] {
  const hw = obj.width * 0.5;
  const hh = obj.height * 0.5;
  const rad = (obj.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const localPts: Point2D[] =
    obj.shape === 'diamond'
      ? [
          { x: 0, y: -hh },
          { x: hw, y: 0 },
          { x: 0, y: hh },
          { x: -hw, y: 0 },
        ]
      : [
          { x: -hw, y: -hh },
          { x: hw, y: -hh },
          { x: hw, y: hh },
          { x: -hw, y: hh },
        ];

  return localPts.map((p) => ({
    x: obj.x + p.x * cos - p.y * sin,
    y: obj.y + p.x * sin + p.y * cos,
  }));
}

export function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function intersectSegments(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D,
  eps = 1e-4
): { point: Point2D; t: number; u: number } | null {
  const r = sub(a2, a1);
  const s = sub(b2, b1);
  const denom = r.x * s.y - r.y * s.x;
  if (Math.abs(denom) < 1e-9) return null;
  const qp = sub(b1, a1);
  const t = (qp.x * s.y - qp.y * s.x) / denom;
  const u = (qp.x * r.y - qp.y * r.x) / denom;
  if (t > eps && t < 1 - eps && u >= -eps && u <= 1 + eps) {
    return { point: { x: a1.x + t * r.x, y: a1.y + t * r.y }, t, u };
  }
  return null;
}

export function buildBoundarySegments(boundaries: BoundaryWall[]): Segment2D[] {
  const segs: Segment2D[] = [];
  for (const w of boundaries) {
    const p1 = { x: w.x1, y: w.y1 };
    const p2 = { x: w.x2, y: w.y2 };
    const dir = sub(p2, p1);
    const n = normalize({ x: -dir.y, y: dir.x });

    const pushSeg = (id: string, sp1: Point2D, sp2: Point2D) => {
      if (dist(sp1, sp2) < 0.2) return;
      segs.push({
        id,
        ownerId: w.id,
        label: w.label,
        p1: sp1,
        p2: sp2,
        normal: n,
        reflectionCoeff: w.reflectionCoeff,
        absorptionCoeff: w.absorptionCoeff,
        material: w.material,
        isBoundary: true,
        freqDependent: true,
      });
    };

    if (!w.hasGap || w.gapLength <= 0.01) {
      pushSeg(`${w.id}-full`, p1, p2);
    } else {
      const g0 = clamp(w.gapStart, 0.05, 0.9);
      const g1 = clamp(g0 + w.gapLength, g0 + 0.02, 0.95);
      pushSeg(`${w.id}-a`, p1, { x: p1.x + dir.x * g0, y: p1.y + dir.y * g0 });
      pushSeg(`${w.id}-b`, { x: p1.x + dir.x * g1, y: p1.y + dir.y * g1 }, p2);
    }
  }
  return segs;
}

export function buildObjectSegments(objects: EnvObject2D[]): Segment2D[] {
  const segs: Segment2D[] = [];
  for (const obj of objects) {
    const poly = getObjectPolygon(obj);
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const edge = sub(p2, p1);
      // Outward normal for CW polygon in screen coords (x right, y down)
      const normal = normalize({ x: edge.y, y: -edge.x });
      segs.push({
        id: `${obj.id}-f${i}`,
        ownerId: obj.id,
        label: obj.label,
        p1,
        p2,
        normal,
        reflectionCoeff: obj.reflectionCoeff,
        absorptionCoeff: Math.max(0.02, 1 - obj.reflectionCoeff),
        material: obj.material,
        isBoundary: false,
        freqDependent: obj.freqDependent,
      });
    }
  }
  return segs;
}

/**
 * Mirror point P across the infinite line containing segment (seg.p1, seg.p2).
 */
function reflectPointAcrossSegment(p: Point2D, seg: Segment2D): Point2D {
  const d = dot(sub(p, seg.p1), seg.normal);
  return sub(p, scale(seg.normal, 2 * d));
}

function sameSideOfSegment(a: Point2D, b: Point2D, seg: Segment2D): boolean {
  const da = dot(sub(a, seg.p1), seg.normal);
  const db = dot(sub(b, seg.p1), seg.normal);
  return da * db > 0.05;
}

function segmentIntersectsAnyBlocking(
  p1: Point2D,
  p2: Point2D,
  objects: EnvObject2D[],
  ignoreOwnerId?: string
): EnvObject2D[] {
  const hits: EnvObject2D[] = [];
  for (const obj of objects) {
    if (obj.id === ignoreOwnerId) continue;
    const poly = getObjectPolygon(obj);
    let hit = false;
    for (let i = 0; i < poly.length; i++) {
      if (intersectSegments(p1, p2, poly[i], poly[(i + 1) % poly.length])) {
        hit = true;
        break;
      }
    }
    if (!hit && pointInPolygon({ x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 }, poly)) {
      hit = true;
    }
    if (hit) hits.push(obj);
  }
  return hits;
}

/**
 * Projects a geometric shadow polygon from Tx past an obstacle toward the far boundary.
 */
function computeObjectShadowPolygon(
  tx: Point2D,
  obj: EnvObject2D,
  worldWidthM: number,
  worldHeightM: number
): ShadowZonePolygon | null {
  const poly = getObjectPolygon(obj);
  if (poly.length < 3 || pointInPolygon(tx, poly)) return null;

  // Compute angles of all vertices relative to Tx and find extreme tangent pair
  const baseAngle = Math.atan2(obj.y - tx.y, obj.x - tx.x);
  let minIdx = 0;
  let maxIdx = 0;
  let minDiff = Infinity;
  let maxDiff = -Infinity;

  for (let i = 0; i < poly.length; i++) {
    const a = Math.atan2(poly[i].y - tx.y, poly[i].x - tx.x);
    const diff = wrapAngleRad(a - baseAngle);
    if (diff < minDiff) {
      minDiff = diff;
      minIdx = i;
    }
    if (diff > maxDiff) {
      maxDiff = diff;
      maxIdx = i;
    }
  }

  const vMin = poly[minIdx];
  const vMax = poly[maxIdx];
  const reach = Math.hypot(worldWidthM, worldHeightM) * 1.1;
  const dirMin = normalize(sub(vMin, tx));
  const dirMax = normalize(sub(vMax, tx));

  const farMin = clampPoint(add(vMin, scale(dirMin, reach)), worldWidthM, worldHeightM);
  const farMax = clampPoint(add(vMax, scale(dirMax, reach)), worldWidthM, worldHeightM);

  return {
    objectId: obj.id,
    points: [vMin, farMin, farMax, vMax],
  };
}

function clampPoint(p: Point2D, w: number, h: number): Point2D {
  return { x: clamp(p.x, 0, w), y: clamp(p.y, 0, h) };
}

function makePathEntry(
  id: string,
  kind: WirelessPathKind,
  label: string,
  points: Point2D[],
  carrierFreqHz: number,
  extra: {
    reflectionAngleDeg?: number;
    reflectionCoeff?: number;
    reflectionPhaseRad?: number;
    diffractionLossDb?: number;
    penetrationLossDb?: number;
    obstructed?: boolean;
    nu?: number;
    distanceOverrideM?: number;
  } = {}
): WirelessPathEntry {
  let distanceM = extra.distanceOverrideM ?? 0;
  if (!extra.distanceOverrideM) {
    for (let i = 1; i < points.length; i++) distanceM += dist(points[i - 1], points[i]);
  }
  distanceM = Math.max(0.25, distanceM);

  const wavelengthM = SPEED_OF_LIGHT_MPS / Math.max(1e3, carrierFreqHz);
  const delaySec = distanceM / SPEED_OF_LIGHT_MPS;
  const fsplDb = 20 * Math.log10((4 * Math.PI * distanceM) / wavelengthM);

  const gamma = extra.reflectionCoeff ?? 1;
  const reflectionLossDb = gamma < 0.9999 ? -20 * Math.log10(Math.max(1e-4, gamma)) : 0;
  const diffractionLossDb = Math.max(0, extra.diffractionLossDb ?? 0);
  const penetrationLossDb = Math.max(0, extra.penetrationLossDb ?? 0);
  const totalLossDb = fsplDb + reflectionLossDb + diffractionLossDb + penetrationLossDb;

  // Amplitude relative to isotropic unit transmit field: (lambda / 4 pi d) * 10^(-(refl+diff+pen)/20)
  const excessLossDb = reflectionLossDb + diffractionLossDb + penetrationLossDb;
  const ampLinear = (wavelengthM / (4 * Math.PI * distanceM)) * Math.pow(10, -excessLossDb / 20);
  const phaseRad = wrapAngleRad(-2 * Math.PI * carrierFreqHz * delaySec + (extra.reflectionPhaseRad ?? 0));

  return {
    id,
    kind,
    label,
    points,
    distanceM,
    delaySec,
    reflectionAngleDeg: extra.reflectionAngleDeg,
    reflectionLossDb,
    diffractionLossDb,
    penetrationLossDb,
    fsplDb,
    totalLossDb,
    phaseRad,
    ampLinear,
    complexGain: {
      re: ampLinear * Math.cos(phaseRad),
      im: ampLinear * Math.sin(phaseRad),
    },
    obstructed: Boolean(extra.obstructed),
    nu: extra.nu,
  };
}

// ---------- Mode A: Bird's-Eye 2D Solver ----------

export function solveBirdEyePropagation(
  scene: BirdEyeSceneState,
  opts: {
    txPowerDbm: number;
    txGainDbi: number;
    rxGainDbi: number;
    carrierFreqMHz: number;
  }
): WirelessEnvResult {
  const carrierFreqHz = Math.max(1e5, opts.carrierFreqMHz * 1e6);
  const wavelengthM = SPEED_OF_LIGHT_MPS / carrierFreqHz;
  const { tx, rx, objects, boundaries } = scene;
  const antSum = opts.txPowerDbm + opts.txGainDbi + opts.rxGainDbi;
  const txRxDistanceM = Math.max(0.5, dist(tx, rx));
  const fsplDb = 20 * Math.log10((4 * Math.PI * txRxDistanceM) / wavelengthM);

  const paths: WirelessPathEntry[] = [];
  const shadowZones: ShadowZonePolygon[] = [];

  for (const obj of objects) {
    if (obj.kind === 'blocking') {
      const sh = computeObjectShadowPolygon(tx, obj, scene.worldWidthM, scene.worldHeightM);
      if (sh) shadowZones.push(sh);
    }
  }

  // 1. Direct LOS / Penetrated path
  const directBlockers = segmentIntersectsAnyBlocking(tx, rx, objects);
  let directPenLossDb = 0;
  for (const b of directBlockers) {
    directPenLossDb += b.penetrationLossDb;
  }
  const directObstructed = directBlockers.length > 0;
  const directStatus: WirelessEnvResult['directStatus'] = !directObstructed
    ? 'clear'
    : scene.enablePenetration
      ? 'penetrated'
      : 'obstructed';

  const effectiveDirectPenDb = !directObstructed
    ? 0
    : scene.enablePenetration
      ? directPenLossDb
      : 48; // deep blockage when penetration disabled

  paths.push(
    makePathEntry(
      'direct',
      directObstructed ? 'penetrated' : 'direct',
      directObstructed
        ? scene.enablePenetration
          ? `Direct (Penetrated ${directBlockers.map((b) => b.label).join(', ')})`
          : 'Direct LOS (Obstructed)'
        : 'Direct LOS',
      [tx, rx],
      carrierFreqHz,
      {
        penetrationLossDb: effectiveDirectPenDb,
        obstructed: directObstructed,
      }
    )
  );

  // 2. Specular Reflections (1st-order off reflective objects & boundary walls)
  const objSegs = buildObjectSegments(objects);
  const boundarySegs = scene.enableBoundaryReflections ? buildBoundarySegments(boundaries) : [];
  const reflectiveSegs = [...objSegs, ...boundarySegs];

  for (const seg of reflectiveSegs) {
    // Only consider segments with meaningful reflectivity
    if (seg.reflectionCoeff < 0.12) continue;
    // Both Tx and Rx must lie on the same side of the infinite plane of the wall
    if (!sameSideOfSegment(tx, rx, seg)) continue;
    const rxImg = reflectPointAcrossSegment(rx, seg);
    const hit = intersectSegments(tx, rxImg, seg.p1, seg.p2, 1e-3);
    if (!hit) continue;

    // Occlusion check against all other objects
    const block1 = segmentIntersectsAnyBlocking(tx, hit.point, objects, seg.isBoundary ? undefined : seg.ownerId);
    const block2 = segmentIntersectsAnyBlocking(hit.point, rx, objects, seg.isBoundary ? undefined : seg.ownerId);
    if (block1.length > 0 || block2.length > 0) continue;

    // Reflection angle relative to surface normal
    const incDir = normalize(sub(tx, hit.point));
    const cosTheta = clamp(Math.abs(dot(incDir, seg.normal)), 0, 1);
    const reflectionAngleDeg = (Math.acos(cosTheta) * 180) / Math.PI;
    const effGamma = computeEffectiveReflectionCoeff(
      seg.reflectionCoeff,
      seg.material,
      opts.carrierFreqMHz,
      seg.freqDependent
    );

    paths.push(
      makePathEntry(
        `refl-${seg.id}`,
        'reflected',
        seg.isBoundary ? `Boundary Bounce (${seg.label.split(' ')[0]})` : `Reflected (${seg.label})`,
        [tx, hit.point, rx],
        carrierFreqHz,
        {
          reflectionAngleDeg,
          reflectionCoeff: effGamma,
          reflectionPhaseRad: Math.PI,
        }
      )
    );
  }

  // 3. Optional 2nd-order boundary + object reflections when maxBounces >= 2
  if (scene.maxBounces >= 2 && reflectiveSegs.length > 0) {
    let added = 0;
    for (let i = 0; i < reflectiveSegs.length && added < 3; i++) {
      const s1 = reflectiveSegs[i];
      if (!s1.isBoundary && s1.reflectionCoeff < 0.7) continue;
      if (s1.reflectionCoeff < 0.45) continue;
      const txImg = reflectPointAcrossSegment(tx, s1);
      for (let j = 0; j < reflectiveSegs.length && added < 3; j++) {
        if (i === j) continue;
        const s2 = reflectiveSegs[j];
        if (s1.ownerId === s2.ownerId) continue;
        if (!s2.isBoundary && s2.reflectionCoeff < 0.7) continue;
        // Image-method 2-bounce path: Tx -> h1 on s1 -> h2 on s2 -> Rx
        const rxImg = reflectPointAcrossSegment(rx, s2);
        const h1 = intersectSegments(txImg, rxImg, s1.p1, s1.p2, 2e-3);
        if (!h1) continue;
        const h2 = intersectSegments(h1.point, rxImg, s2.p1, s2.p2, 2e-3);
        if (!h2) continue;
        if (dist(h1.point, h2.point) < 1.5) continue;
        const blocked =
          segmentIntersectsAnyBlocking(tx, h1.point, objects, s1.ownerId).length > 0 ||
          segmentIntersectsAnyBlocking(h1.point, h2.point, objects).length > 0 ||
          segmentIntersectsAnyBlocking(h2.point, rx, objects, s2.ownerId).length > 0;
        if (blocked) continue;
        const g1 = computeEffectiveReflectionCoeff(s1.reflectionCoeff, s1.material, opts.carrierFreqMHz, s1.freqDependent);
        const g2 = computeEffectiveReflectionCoeff(s2.reflectionCoeff, s2.material, opts.carrierFreqMHz, s2.freqDependent);
        paths.push(
          makePathEntry(
            `refl2-${s1.id}-${s2.id}`,
            'reflected',
            `2-Bounce (${s1.isBoundary ? 'Wall' : s1.label} → ${s2.isBoundary ? 'Wall' : s2.label})`,
            [tx, h1.point, h2.point, rx],
            carrierFreqHz,
            {
              reflectionCoeff: g1 * g2 * 0.85,
              reflectionPhaseRad: 0, // two PI reversals
            }
          )
        );
        added++;
      }
    }
  }

  // 4. Knife-Edge Diffraction around blocking object edges
  let maxDiffLossDb = 0;
  if (scene.enableDiffraction && objects.some((o) => o.kind === 'blocking')) {
    const losDir = normalize(sub(rx, tx));
    const losNormal = { x: -losDir.y, y: losDir.x };

    for (const obj of objects) {
      if (obj.kind !== 'blocking') continue;
      // Only generate diffracted paths when obstacle is roughly between Tx and Rx
      const objProj = dot(sub({ x: obj.x, y: obj.y }, tx), losDir);
      if (objProj <= 1 || objProj >= txRxDistanceM - 1) continue;

      const poly = getObjectPolygon(obj);
      let topPt = poly[0];
      let botPt = poly[0];
      let minSigned = Infinity;
      let maxSigned = -Infinity;
      for (const v of poly) {
        const signed = dot(sub(v, tx), losNormal);
        if (signed < minSigned) {
          minSigned = signed;
          topPt = v;
        }
        if (signed > maxSigned) {
          maxSigned = signed;
          botPt = v;
        }
      }

      // Add both upper and lower edge diffracted rays (if edge is not deep inside another blocker)
      for (const edge of [
        { pt: topPt, tag: 'Top Edge', hSign: maxSigned > 0 && minSigned < 0 ? 1 : -1 },
        { pt: botPt, tag: 'Bottom Edge', hSign: maxSigned > 0 && minSigned < 0 ? 1 : -1 },
      ]) {
        const d1 = Math.max(0.5, dist(tx, edge.pt));
        const d2 = Math.max(0.5, dist(edge.pt, rx));
        // Perpendicular clearance offset from Tx-Rx LOS line
        const perp = Math.abs(dot(sub(edge.pt, tx), losNormal));
        const blocksLos = directBlockers.some((b) => b.id === obj.id);
        const hEff = blocksLos ? perp : -perp;
        const nu = hEff * Math.sqrt((2 * (d1 + d2)) / (wavelengthM * d1 * d2));
        const diffLossDb = computeKnifeEdgeLossDb(Math.max(0, nu) * 0.45 + (blocksLos ? 1.5 : -0.8));
        if (!blocksLos && diffLossDb < 0.2) continue;
        // Slight offset around edge for visual clarity
        const outDir = normalize(sub(edge.pt, { x: obj.x, y: obj.y }));
        const edgeVis = add(edge.pt, scale(outDir, 0.35));

        const otherBlock =
          segmentIntersectsAnyBlocking(tx, edgeVis, objects, obj.id).length > 0 ||
          segmentIntersectsAnyBlocking(edgeVis, rx, objects, obj.id).length > 0;
        if (otherBlock) continue;

        maxDiffLossDb = Math.max(maxDiffLossDb, diffLossDb);
        paths.push(
          makePathEntry(
            `diff-${obj.id}-${edge.tag}`,
            'diffracted',
            `Diffracted (${obj.label} ${edge.tag})`,
            [tx, edgeVis, rx],
            carrierFreqHz,
            {
              diffractionLossDb: diffLossDb,
              nu,
              reflectionPhaseRad: -Math.PI / 4,
            }
          )
        );
      }
    }
  }

  // Coherent sum & delay spread
  let sumRe = 0;
  let sumIm = 0;
  let nonCohPwr = 0;
  let delayNum = 0;
  let minReflLoss = Infinity;
  let hasRefl = false;

  for (const p of paths) {
    sumRe += p.complexGain.re;
    sumIm += p.complexGain.im;
    const pwr = p.complexGain.re * p.complexGain.re + p.complexGain.im * p.complexGain.im;
    nonCohPwr += pwr;
    delayNum += pwr * p.delaySec;
    if (p.kind === 'reflected') {
      hasRefl = true;
      minReflLoss = Math.min(minReflLoss, p.reflectionLossDb);
    }
  }

  const combinedMag = Math.max(1e-12, Math.hypot(sumRe, sumIm));
  const meanDelaySec = nonCohPwr > 0 ? delayNum / nonCohPwr : txRxDistanceM / SPEED_OF_LIGHT_MPS;
  let varNum = 0;
  for (const p of paths) {
    const pwr = p.complexGain.re * p.complexGain.re + p.complexGain.im * p.complexGain.im;
    varNum += pwr * (p.delaySec - meanDelaySec) ** 2;
  }
  const rmsDelaySpreadSec = nonCohPwr > 0 ? Math.sqrt(varNum / nonCohPwr) : 0;

  const receivedPowerDbm = antSum + 20 * Math.log10(combinedMag);
  const losPowerDbm = antSum - fsplDb;
  const totalPathLossDb = antSum - receivedPowerDbm;
  const fadingGainDb = receivedPowerDbm - losPowerDbm;

  const activeModelSummary = directObstructed
    ? `2D Bird's-Eye: LOS blocked (${directPenLossDb.toFixed(1)} dB pen.), ${paths.filter((p) => p.kind === 'reflected').length} refl., ${paths.filter((p) => p.kind === 'diffracted').length} diff.`
    : `2D Bird's-Eye: Clear LOS, ${paths.filter((p) => p.kind === 'reflected').length} specular reflections, Δ=${fadingGainDb >= 0 ? '+' : ''}${fadingGainDb.toFixed(1)} dB.`;

  return {
    mode: 'birds-eye',
    carrierFreqMHz: opts.carrierFreqMHz,
    wavelengthM,
    txRxDistanceM,
    fsplDb,
    totalPathLossDb,
    receivedPowerDbm,
    losPowerDbm,
    reflectionLossDb: hasRefl ? minReflLoss : 0,
    diffractionLossDb: maxDiffLossDb,
    penetrationLossDb: directObstructed ? effectiveDirectPenDb : 0,
    fadingGainDb,
    directStatus,
    directObstructedBy: directBlockers[0]?.label,
    meanDelaySec,
    rmsDelaySpreadSec,
    paths,
    shadowZones,
    activeModelSummary,
  };
}

// ---------- Mode B: Side-View Terrain + Ionosphere Solver ----------

export function getMountainHeightAtKm(xKm: number, scene: SideViewSceneState): number {
  const { mountain, rangeKm } = scene;
  const centerKm = mountain.x * rangeKm;
  const halfW = Math.max(0.5, mountain.widthKm * 0.5);
  const d = Math.abs(xKm - centerKm);
  if (d >= halfW) return 0;
  const u = d / halfW; // [0..1]
  if (mountain.shape === 'plateau') {
    if (u < 0.35) return mountain.heightM;
    return mountain.heightM * Math.cos(((u - 0.35) / 0.65) * (Math.PI * 0.5));
  }
  if (mountain.shape === 'ridge') {
    return mountain.heightM * (1 - u * u);
  }
  // sharp peaked mountain
  return mountain.heightM * Math.pow(1 - u, 1.35);
}

export function solveSideViewPropagation(
  scene: SideViewSceneState,
  opts: {
    txPowerDbm: number;
    txGainDbi: number;
    rxGainDbi: number;
    carrierFreqMHz?: number;
  }
): WirelessEnvResult {
  const freqMHz = Math.max(1.5, opts.carrierFreqMHz ?? scene.carrierFreqMHz);
  const freqHz = freqMHz * 1e6;
  const wavelengthM = SPEED_OF_LIGHT_MPS / freqHz;
  const rangeKm = Math.max(2, scene.rangeKm);
  const rangeM = rangeKm * 1000;
  const antSum = opts.txPowerDbm + opts.txGainDbi + opts.rxGainDbi;

  const txPt: Point2D = { x: 0, y: scene.txHeightM };
  const rxPt: Point2D = { x: rangeKm, y: scene.rxHeightM };
  const crestKm = scene.mountain.x * rangeKm;
  const crestM = scene.mountain.heightM;
  const crestPt: Point2D = { x: crestKm, y: crestM };

  // LOS height at mountain crest x
  const losHeightAtCrest = scene.txHeightM + (scene.rxHeightM - scene.txHeightM) * scene.mountain.x;
  const clearanceM = losHeightAtCrest - crestM; // negative = obstructed!
  const hObsM = -clearanceM; // positive when mountain rises above LOS
  const d1M = Math.max(100, scene.mountain.x * rangeM);
  const d2M = Math.max(100, (1 - scene.mountain.x) * rangeM);

  const fresnelR1M = computeFirstFresnelRadiusM(wavelengthM, d1M, d2M);
  const nu = hObsM * Math.sqrt((2 * (d1M + d2M)) / (wavelengthM * d1M * d2M));
  const diffLossDb = computeKnifeEdgeLossDb(nu);
  const losBlocked = clearanceM < 0;

  const txRxDistanceM = Math.hypot(rangeM, scene.rxHeightM - scene.txHeightM);
  const fsplDb = 20 * Math.log10((4 * Math.PI * txRxDistanceM) / wavelengthM);

  const paths: WirelessPathEntry[] = [];

  // 1. Direct LOS path (obstructed through mountain when clearanceM < 0)
  const mountainAtten = losBlocked ? Math.max(18, scene.mountain.attenuationDb + 26) : 0;
  paths.push(
    makePathEntry(
      'sv-direct',
      losBlocked ? 'penetrated' : 'direct',
      losBlocked ? 'Obstructed Direct Path (Terrain)' : 'Direct LOS Path',
      [txPt, rxPt],
      freqHz,
      {
        distanceOverrideM: txRxDistanceM,
        penetrationLossDb: mountainAtten,
        obstructed: losBlocked,
        nu,
      }
    )
  );

  // 2. Knife-edge diffracted path over mountain crest
  const dDiffM = Math.hypot(d1M, crestM - scene.txHeightM) + Math.hypot(d2M, scene.rxHeightM - crestM);
  if (scene.mountain.heightM > 20) {
    paths.push(
      makePathEntry(
        'sv-diffracted',
        'diffracted',
        'Mountain Crest Diffraction (ITU-R P.526)',
        [txPt, crestPt, rxPt],
        freqHz,
        {
          distanceOverrideM: dDiffM,
          diffractionLossDb: diffLossDb,
          nu,
          reflectionPhaseRad: -Math.PI / 4,
        }
      )
    );
  }

  // 3. Ionospheric Skywave refraction path (curved ionized layer)
  let ionoRes: ReturnType<typeof computeIonosphericPropagation> | undefined;
  if (scene.ionoEnabled) {
    ionoRes = computeIonosphericPropagation({
      carrierFreqMHz: freqMHz,
      txHeightM: scene.txHeightM,
      rxDistanceKm: Math.max(50, rangeKm),
      layerHeightKm: scene.ionoHeightKm,
      virtualHeightKm: scene.ionoHeightKm + 22,
      absorptionDb: scene.ionoAbsorptionDb,
      txPowerDbm: opts.txPowerDbm,
      txGainDbi: opts.txGainDbi,
      rxGainDbi: opts.rxGainDbi,
      condition: scene.ionoCondition,
      timeOfDay: scene.ionoTimeOfDay,
    });

    // Visual curved path points in (km, m) display coords (y scaled to ionosphere height in km*1000)
    const apexM = scene.ionoHeightKm * 1000;
    const skyPts: Point2D[] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = t * rangeKm;
      const y = Math.sin(Math.PI * t) * apexM * 0.94 + (1 - t) * scene.txHeightM + t * scene.rxHeightM;
      skyPts.push({ x, y });
    }

    const skyLossExcess = ionoRes.dLayerAbsorptionDb + ionoRes.penetrationLossDb;
    const skyDistM = ionoRes.slantDistanceKm * 1000;

    paths.push(
      makePathEntry(
        'sv-skywave',
        'skywave',
        ionoRes.penetrates
          ? `Skywave (Penetrates > MUF ${ionoRes.mufMHz.toFixed(1)} MHz)`
          : `Ionospheric Skywave (${scene.ionoHeightKm.toFixed(0)} km)`,
        skyPts,
        freqHz,
        {
          distanceOverrideM: skyDistM,
          reflectionCoeff: Math.pow(10, -skyLossExcess / 20),
          reflectionPhaseRad: Math.PI * 0.5,
          obstructed: ionoRes.penetrates,
        }
      )
    );
  }

  // Terrain shadow polygon behind mountain crest down to ground
  const txToCrestSlope = (crestM - scene.txHeightM) / Math.max(0.05, crestKm);
  const shadowEndKm = clamp(
    crestKm + (crestM - 0) / Math.max(1e-3, Math.abs(txToCrestSlope) * (txToCrestSlope > 0 ? 0.35 : 1)),
    crestKm + scene.mountain.widthKm * 0.25,
    rangeKm
  );
  const shadowZones: ShadowZonePolygon[] = losBlocked
    ? [
        {
          objectId: 'mountain-shadow',
          points: [
            crestPt,
            { x: shadowEndKm, y: 0 },
            { x: Math.min(rangeKm, crestKm + scene.mountain.widthKm * 0.5), y: 0 },
          ],
        },
      ]
    : [];

  // Coherent sum across active paths
  let sumRe = 0;
  let sumIm = 0;
  let nonCohPwr = 0;
  let delayNum = 0;
  for (const p of paths) {
    sumRe += p.complexGain.re;
    sumIm += p.complexGain.im;
    const pwr = p.complexGain.re ** 2 + p.complexGain.im ** 2;
    nonCohPwr += pwr;
    delayNum += pwr * p.delaySec;
  }

  const combinedMag = Math.max(1e-12, Math.hypot(sumRe, sumIm));
  const meanDelaySec = nonCohPwr > 0 ? delayNum / nonCohPwr : txRxDistanceM / SPEED_OF_LIGHT_MPS;
  let varNum = 0;
  for (const p of paths) {
    const pwr = p.complexGain.re ** 2 + p.complexGain.im ** 2;
    varNum += pwr * (p.delaySec - meanDelaySec) ** 2;
  }
  const rmsDelaySpreadSec = nonCohPwr > 0 ? Math.sqrt(varNum / nonCohPwr) : 0;

  const receivedPowerDbm = antSum + 20 * Math.log10(combinedMag);
  const losPowerDbm = antSum - fsplDb;
  const totalPathLossDb = antSum - receivedPowerDbm;

  const activeModelSummary = scene.ionoEnabled && ionoRes
    ? ionoRes.penetrates
      ? `Side-View: f = ${freqMHz.toFixed(1)} MHz > MUF (${ionoRes.mufMHz.toFixed(1)} MHz) — skywave penetrates, diffraction loss ${diffLossDb.toFixed(1)} dB.`
      : `Side-View: Skywave refracts (MUF ${ionoRes.mufMHz.toFixed(1)} MHz, ${ionoRes.delayMs.toFixed(2)} ms) over ${crestM.toFixed(0)} m mountain (ν=${nu.toFixed(2)}, ${diffLossDb.toFixed(1)} dB).`
    : `Side-View: Terrain link (${rangeKm.toFixed(0)} km), ${losBlocked ? 'Obstructed' : 'Clear'} LOS, knife-edge loss ${diffLossDb.toFixed(1)} dB (ν=${nu.toFixed(2)}).`;

  return {
    mode: 'side-view',
    carrierFreqMHz: freqMHz,
    wavelengthM,
    txRxDistanceM,
    fsplDb,
    totalPathLossDb,
    receivedPowerDbm,
    losPowerDbm,
    reflectionLossDb: ionoRes ? ionoRes.dLayerAbsorptionDb : 0,
    diffractionLossDb: diffLossDb,
    penetrationLossDb: losBlocked ? mountainAtten : 0,
    fadingGainDb: receivedPowerDbm - losPowerDbm,
    directStatus: losBlocked ? 'obstructed' : 'clear',
    directObstructedBy: losBlocked ? 'Mountain Obstacle' : undefined,
    meanDelaySec,
    rmsDelaySpreadSec,
    paths,
    shadowZones,
    fresnelFirstZoneRadiusM: fresnelR1M,
    fresnelClearanceM: clearanceM,
    diffractionNu: nu,
    mufMHz: ionoRes?.mufMHz,
    ionoPenetrates: ionoRes?.penetrates,
    ionoDelayMs: ionoRes?.delayMs,
    ionoAbsorptionDb: ionoRes?.dLayerAbsorptionDb,
    activeModelSummary,
  };
}

// ---------- Heatmap Field Calculators (Coarse Grid, Recomputed Only on Change) ----------

export function computeBirdEyeHeatmapGrid(
  scene: BirdEyeSceneState,
  opts: {
    txPowerDbm: number;
    txGainDbi: number;
    rxGainDbi: number;
    carrierFreqMHz: number;
  },
  cols = 58,
  rows = 34
): HeatmapGrid {
  const values = new Float32Array(cols * rows);
  const freqHz = Math.max(1e5, opts.carrierFreqMHz * 1e6);
  const wavelengthM = SPEED_OF_LIGHT_MPS / freqHz;
  const antSum = opts.txPowerDbm + opts.txGainDbi + opts.rxGainDbi;
  const blockingObjects = scene.objects.filter((o) => o.kind === 'blocking');
  const reflectiveObjects = scene.objects.filter((o) => o.kind === 'reflective');

  let minDbm = Infinity;
  let maxDbm = -Infinity;

  for (let r = 0; r < rows; r++) {
    const y = ((r + 0.5) / rows) * scene.worldHeightM;
    for (let c = 0; c < cols; c++) {
      const x = ((c + 0.5) / cols) * scene.worldWidthM;
      const pt = { x, y };
      const d = Math.max(2.0, dist(scene.tx, pt));
      const fspl = 20 * Math.log10((4 * Math.PI * d) / wavelengthM);
      let powerDbm = antSum - fspl;

      // Check blockage & knife-edge shadow attenuation
      let blockedLossDb = 0;
      for (const blk of blockingObjects) {
        const poly = getObjectPolygon(blk);
        if (pointInPolygon(pt, poly)) {
          blockedLossDb += blk.penetrationLossDb * 0.9 + 6;
          continue;
        }
        const intersects = poly.some((v, idx) =>
          intersectSegments(scene.tx, pt, v, poly[(idx + 1) % poly.length])
        );
        if (intersects) {
          // Soft shadow gradient blended by diffraction parameter
          const d1 = dist(scene.tx, { x: blk.x, y: blk.y });
          const d2 = Math.max(0.5, d - d1);
          const lossScale = scene.enablePenetration ? Math.min(20, blk.penetrationLossDb) : 22;
          const distFactor = clamp(d2 / 25, 0.35, 1.0);
          blockedLossDb += lossScale * distFactor;
        }
      }
      powerDbm -= blockedLossDb;

      // Subtle standing-wave constructive ripple near reflective objects
      if (reflectiveObjects.length > 0 && blockedLossDb < 8) {
        let boost = 0;
        for (const ro of reflectiveObjects) {
          const dr = dist(pt, { x: ro.x, y: ro.y });
          if (dr < 24) {
            const wave = Math.cos((2 * Math.PI * (d + dr)) / Math.max(6, wavelengthM * 18));
            boost += ro.reflectionCoeff * 2.4 * (1 - dr / 24) * wave;
          }
        }
        powerDbm += boost;
      }

      // Subtle boundary reflection enhancement inside walls
      if (scene.enableBoundaryReflections && blockedLossDb < 12) {
        const distWall = Math.min(y - 2, scene.worldHeightM - 2 - y);
        if (distWall > 0 && distWall < 12) {
          powerDbm += (1 - distWall / 12) * 1.4 * Math.cos(distWall * 0.7);
        }
      }

      values[r * cols + c] = powerDbm;
      if (powerDbm < minDbm) minDbm = powerDbm;
      if (powerDbm > maxDbm) maxDbm = powerDbm;
    }
  }

  return { cols, rows, valuesDbm: values, minDbm, maxDbm };
}

// ---------- Multipath Fading Spatial Sweep (Scenario 5) ----------

export interface WirelessSweepPoint {
  rxX: number;
  receivedPowerDbm: number;
  losPowerDbm: number;
  relativeFadeDb: number;
}

export function computeWirelessRxSweep(
  scene: BirdEyeSceneState,
  opts: {
    txPowerDbm: number;
    txGainDbi: number;
    rxGainDbi: number;
    carrierFreqMHz: number;
  },
  spanM = 2.0,
  points = 64
): WirelessSweepPoint[] {
  const out: WirelessSweepPoint[] = [];
  const startX = clamp(scene.rx.x - spanM * 0.5, 4, scene.worldWidthM - 4);
  for (let i = 0; i < points; i++) {
    const rxX = startX + (i / Math.max(1, points - 1)) * spanM;
    const res = solveBirdEyePropagation(
      { ...scene, rx: { x: rxX, y: scene.rx.y } },
      opts
    );
    out.push({
      rxX,
      receivedPowerDbm: res.receivedPowerDbm,
      losPowerDbm: res.losPowerDbm,
      relativeFadeDb: res.fadingGainDb,
    });
  }
  return out;
}

// ---------- Real DSP Signal Application (Fractional-Delay Coherent Sum) ----------

function sampleLinear(buf: Float64Array, idx: number): number {
  if (idx < 0 || idx >= buf.length) return 0;
  const i0 = Math.floor(idx);
  const i1 = Math.min(buf.length - 1, i0 + 1);
  const frac = idx - i0;
  return buf[i0] * (1 - frac) + buf[i1] * frac;
}

export interface WirelessDspOutput {
  attenuated: Float64Array;
  noise: Float64Array;
  received: Float64Array;
  displayGain: number;
  effectiveSnrDb: number;
  envResult: WirelessEnvResult;
}

function createRng(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Applies computed physical multipath/diffraction/reflection/skywave paths onto
 * the real incoming baseband/passband signal s_TX(t) using fractional-delay linear interpolation:
 *   y[n] = Σ a_i · x_interp(n - τ_i_rel · f_s) + n[n]
 * Normalizes absolute propagation delay so the waveform stays visible in the window while
 * preserving exact physical relative path weights, coherent phase interference, and losses.
 */
export function applyWirelessEnvToSignal(
  txSignal: SignalData,
  envResult: WirelessEnvResult,
  opts: {
    noiseEnabled: boolean;
    targetSnrDb: number;
    noiseSeed: number;
  }
): WirelessDspOutput {
  const n = txSignal.samples.length;
  const fs = txSignal.fs;
  const attenuated = new Float64Array(n);
  const noise = new Float64Array(n);
  const received = new Float64Array(n);

  const validPaths = envResult.paths.filter((p) => p.ampLinear > 1e-12);
  const losRefAmp = Math.max(1e-12, Math.pow(10, -envResult.fsplDb / 20));
  const minDelay = validPaths.length
    ? Math.min(...validPaths.map((p) => p.delaySec))
    : 0;

  // Normalize relative delay span so multi-meter/km delays produce realistic visible echo dispersion
  const maxRelDelay = validPaths.reduce((m, p) => Math.max(m, p.delaySec - minDelay), 0);
  const maxSampleShift = Math.min(Math.floor(n * 0.14), 48);
  const delayScale =
    maxRelDelay > 1e-12
      ? Math.min(maxSampleShift / maxRelDelay, envResult.mode === 'side-view' ? 12000 : fs * 4e5)
      : 0;

  // Coherent narrowband phasor magnitude relative to LOS reference
  let sumRe = 0;
  let sumIm = 0;
  for (const p of validPaths) {
    sumRe += p.complexGain.re;
    sumIm += p.complexGain.im;
  }
  const coherentRatio = clamp(Math.hypot(sumRe, sumIm) / losRefAmp, 0.06, 2.1);

  // Reference phase of strongest path so carrier rotates coherently without random DC drop
  const strongest = [...validPaths].sort((a, b) => b.ampLinear - a.ampLinear)[0];
  const refPhase = strongest?.phaseRad ?? 0;

  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (const p of validPaths) {
      const relAmp = p.ampLinear / losRefAmp;
      const relPhase = p.phaseRad - refPhase;
      const tapGain = relAmp * Math.cos(relPhase);
      const fracDelaySamples = (p.delaySec - minDelay) * delayScale;
      acc += tapGain * sampleLinear(txSignal.samples, i - fracDelaySamples);
    }
    attenuated[i] = acc;
  }

  // Calibrate display amplitude to reflect excess loss + coherent fading while keeping waveforms readable
  let inPow = 0;
  let outPow = 0;
  for (let i = 0; i < n; i++) {
    inPow += txSignal.samples[i] * txSignal.samples[i];
    outPow += attenuated[i] * attenuated[i];
  }
  const baseDisplayGain = clamp(
    coherentRatio * Math.pow(10, -Math.max(0, envResult.diffractionLossDb * 0.08 + envResult.penetrationLossDb * 0.06) / 20),
    0.08,
    1.8
  );
  if (inPow > 1e-12 && outPow > 1e-12) {
    const targetRms = Math.sqrt(inPow / n) * baseDisplayGain;
    const currentRms = Math.sqrt(outPow / n);
    const scaleFactor = clamp(targetRms / currentRms, 0.05, 4.0);
    for (let i = 0; i < n; i++) attenuated[i] *= scaleFactor;
  }

  // Add calibrated AWGN scaled against attenuated signal power
  let sigPow = 0;
  for (let i = 0; i < n; i++) sigPow += attenuated[i] * attenuated[i];
  sigPow /= Math.max(1, n);

  let effectiveSnrDb = opts.targetSnrDb;
  if (opts.noiseEnabled && sigPow > 1e-12) {
    const rng = createRng(opts.noiseSeed);
    const unit = new Float64Array(n);
    for (let i = 0; i < n; i += 2) {
      const u1 = Math.max(1e-12, rng());
      const u2 = rng();
      const mag = Math.sqrt(-2 * Math.log(u1));
      unit[i] = mag * Math.cos(2 * Math.PI * u2);
      if (i + 1 < n) unit[i + 1] = mag * Math.sin(2 * Math.PI * u2);
    }
    let unitPow = 0;
    for (let i = 0; i < n; i++) unitPow += unit[i] * unit[i];
    unitPow /= Math.max(1, n);
    const targetNoisePow = sigPow / Math.max(1e-6, Math.pow(10, opts.targetSnrDb / 10));
    const nScale = Math.sqrt(targetNoisePow / Math.max(1e-12, unitPow));
    for (let i = 0; i < n; i++) {
      noise[i] = unit[i] * nScale;
      received[i] = attenuated[i] + noise[i];
    }
  } else {
    received.set(attenuated);
    effectiveSnrDb = 100;
  }

  return {
    attenuated,
    noise,
    received,
    displayGain: baseDisplayGain,
    effectiveSnrDb,
    envResult,
  };
}

/**
 * Computes a wireless environment result directly from the active config + link params.
 */
export function evaluateWirelessEnv(
  config: WirelessEnvConfig,
  link: {
    txPowerDbm: number;
    txGainDbi: number;
    rxGainDbi: number;
    carrierFreqMHz: number;
  },
  overrideMode?: WirelessEnvMode
): WirelessEnvResult {
  const mode = overrideMode ?? config.mode;
  if (mode === 'side-view') {
    return solveSideViewPropagation(config.sideView, {
      txPowerDbm: link.txPowerDbm,
      txGainDbi: link.txGainDbi,
      rxGainDbi: link.rxGainDbi,
      carrierFreqMHz: config.sideView.carrierFreqMHz,
    });
  }
  return solveBirdEyePropagation(config.birdEye, link);
}

/**
 * Builds the 6-row comparison table used in Scenario 8 (Compare Propagation Environments).
 */
export interface EnvComparisonRow {
  id: string;
  label: string;
  model: import('./propagation').PropagationChannelModel;
  totalLossDb: number;
  receivedPowerDbm: number;
  delayUs: number;
  directStatus: string;
  pathCount: number;
  notes: string;
}

export function computeEnvironmentComparison(
  config: WirelessEnvConfig,
  link: {
    txPowerDbm: number;
    txGainDbi: number;
    rxGainDbi: number;
    carrierFreqMHz: number;
  }
): EnvComparisonRow[] {
  const freeScene = WIRELESS_SCENARIOS.find((s) => s.id === 'free-space')!.birdEye!;
  const blockScene = WIRELESS_SCENARIOS.find((s) => s.id === 'blocking-obstacle')!.birdEye!;
  const reflScene = WIRELESS_SCENARIOS.find((s) => s.id === 'reflective-surface')!.birdEye!;
  const mpScene = WIRELESS_SCENARIOS.find((s) => s.id === 'multipath-fading')!.birdEye!;
  const ionoScene = WIRELESS_SCENARIOS.find((s) => s.id === 'ionospheric-skywave')!.sideView!;

  const resFree = solveBirdEyePropagation(freeScene, link);
  const resBlock = solveBirdEyePropagation(blockScene, link);
  const resRefl = solveBirdEyePropagation(reflScene, link);
  const resMp = solveBirdEyePropagation(mpScene, link);
  const resIono = solveSideViewPropagation(
    { ...ionoScene, ...config.sideView, ionoEnabled: true },
    { ...link, carrierFreqMHz: config.sideView.carrierFreqMHz }
  );

  return [
    {
      id: 'ideal',
      label: 'Ideal Channel',
      model: 'ideal',
      totalLossDb: 0,
      receivedPowerDbm: link.txPowerDbm,
      delayUs: 0,
      directStatus: 'Clear (Lossless)',
      pathCount: 1,
      notes: 'No path loss, no noise, r(t) = s_TX(t)',
    },
    {
      id: 'fspl',
      label: 'Free-Space (FSPL)',
      model: 'fspl',
      totalLossDb: resFree.fsplDb,
      receivedPowerDbm: resFree.losPowerDbm,
      delayUs: resFree.meanDelaySec * 1e6,
      directStatus: 'Clear LOS',
      pathCount: 1,
      notes: `Pure Friis 1/d² attenuation (${resFree.txRxDistanceM.toFixed(0)} m)`,
    },
    {
      id: 'obstructed',
      label: 'Obstructed / Shadowed',
      model: 'obstructed',
      totalLossDb: resBlock.totalPathLossDb,
      receivedPowerDbm: resBlock.receivedPowerDbm,
      delayUs: resBlock.meanDelaySec * 1e6,
      directStatus: 'Obstructed',
      pathCount: resBlock.paths.length,
      notes: `Penetration ${resBlock.penetrationLossDb.toFixed(1)} dB + edge diff.`,
    },
    {
      id: 'reflection',
      label: 'Reflective Surface',
      model: 'reflection',
      totalLossDb: resRefl.totalPathLossDb,
      receivedPowerDbm: resRefl.receivedPowerDbm,
      delayUs: resRefl.meanDelaySec * 1e6,
      directStatus: 'Clear LOS',
      pathCount: resRefl.paths.length,
      notes: `Specular bounce (${resRefl.fadingGainDb >= 0 ? '+' : ''}${resRefl.fadingGainDb.toFixed(1)} dB vs LOS)`,
    },
    {
      id: 'multipath',
      label: 'Multipath Fading',
      model: 'multipath-2d',
      totalLossDb: resMp.totalPathLossDb,
      receivedPowerDbm: resMp.receivedPowerDbm,
      delayUs: resMp.meanDelaySec * 1e6,
      directStatus: 'Clear LOS',
      pathCount: resMp.paths.length,
      notes: `τ_rms = ${(resMp.rmsDelaySpreadSec * 1e9).toFixed(1)} ns (${resMp.paths.length} rays)`,
    },
    {
      id: 'ionospheric',
      label: 'Ionospheric Skywave',
      model: 'ionospheric',
      totalLossDb: resIono.totalPathLossDb,
      receivedPowerDbm: resIono.receivedPowerDbm,
      delayUs: (resIono.ionoDelayMs ?? resIono.meanDelaySec * 1000) * 1000,
      directStatus: resIono.ionoPenetrates ? 'Penetrates (>MUF)' : 'Refracted',
      pathCount: resIono.paths.length,
      notes: `MUF = ${resIono.mufMHz?.toFixed(1) ?? '—'} MHz at ${config.sideView.rangeKm} km`,
    },
  ];
}
