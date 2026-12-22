import type { SignalData } from './types';

export const SPEED_OF_LIGHT_MPS = 299_792_458;
export const EARTH_RADIUS_KM = 6371;

export type PropagationChannelModel =
  | 'ideal'
  | 'fspl'
  | 'obstructed'
  | 'reflection'
  | 'diffraction'
  | 'ionospheric'
  | 'multipath-2d'
  | 'rayleigh'
  | 'rician'
  | 'awgn'
  | 'combined';

export type IonosphericCondition = 'quiet' | 'moderate' | 'disturbed';
export type IonosphericTimeOfDay = 'day' | 'night';

export type SurfaceMaterial =
  | 'concrete'
  | 'glass'
  | 'metal'
  | 'brick'
  | 'soil'
  | 'water';

export const SURFACE_MATERIALS: Record<
  SurfaceMaterial,
  { label: string; reflectionMag: number; phaseShiftRad: number; color: string }
> = {
  concrete: { label: 'Concrete', reflectionMag: 0.65, phaseShiftRad: Math.PI, color: '#64748b' },
  brick: { label: 'Brick Wall', reflectionMag: 0.58, phaseShiftRad: Math.PI, color: '#b45309' },
  glass: { label: 'Glass Facade', reflectionMag: 0.72, phaseShiftRad: Math.PI, color: '#0284c7' },
  metal: { label: 'Metal Sheet', reflectionMag: 0.94, phaseShiftRad: Math.PI, color: '#334155' },
  soil: { label: 'Dry Soil', reflectionMag: 0.45, phaseShiftRad: Math.PI, color: '#92400e' },
  water: { label: 'Water Surface', reflectionMag: 0.85, phaseShiftRad: Math.PI, color: '#0369a1' },
};

export interface Point2D {
  x: number;
  y: number;
}

export interface Obstacle2D {
  id: string;
  label: string;
  x: number; // left edge in meters
  y: number; // bottom edge in meters (0 = ground)
  width: number; // meters
  height: number; // meters
  reflectionCoeff: number; // |Gamma| in [0, 1]
  material: SurfaceMaterial;
}

export interface PropagationPathResult {
  id: string;
  label: string;
  kind: 'direct' | 'ground' | 'obstacle' | 'obstacle-2nd' | 'skywave';
  points: Point2D[];
  distanceM: number;
  delaySec: number;
  pathLossDb: number;
  attenuationLinear: number;
  reflectionCoeff: number;
  phaseRad: number;
  obstructed?: boolean;
  contributionComplex: { re: number; im: number };
}

export interface IonosphericParams {
  carrierFreqMHz: number;
  txHeightM: number;
  rxDistanceKm: number;
  layerHeightKm: number;
  virtualHeightKm: number;
  absorptionDb: number; // base additional absorption factor
  txPowerDbm: number;
  txGainDbi: number;
  rxGainDbi: number;
  condition: IonosphericCondition;
  timeOfDay: IonosphericTimeOfDay;
}

export interface IonosphericResult {
  params: IonosphericParams;
  foF2MHz: number;
  mufMHz: number;
  penetrates: boolean;
  skipZoneActive: boolean;
  incidenceAngleDeg: number;
  elevationAngleDeg: number;
  halfHopAngleDeg: number;
  slantDistanceKm: number;
  delayMs: number;
  fsplDb: number;
  dLayerAbsorptionDb: number;
  penetrationLossDb: number;
  totalSkywaveLossDb: number;
  receivedPowerDbm: number;
  groundWaveLossDb: number;
  groundWaveRxDbm: number;
  idealReflectionLossDb: number;
  idealReflectionRxDbm: number;
  maxGroundWaveRangeKm: number;
  skipDistanceKm: number;
  summary: string;
}

export interface Multipath2DParams {
  worldWidthM: number;
  worldHeightM: number;
  tx: Point2D;
  rx: Point2D;
  txPowerDbm: number;
  txGainDbi: number;
  rxGainDbi: number;
  carrierFreqMHz: number;
  groundReflectionCoeff: number;
  groundMaterial: SurfaceMaterial;
  maxReflections: number; // 0 = direct only, 1 = ground + 1st order, 2 = include 2nd order
  environmentalAttenuationDbPer100m: number;
  obstacles: Obstacle2D[];
}

export interface Multipath2DResult {
  paths: PropagationPathResult[];
  losDistanceM: number;
  losPowerDbm: number;
  coherentPowerDbm: number;
  nonCoherentPowerDbm: number;
  coherentGainDb: number; // relative to LOS
  fadingDepthDb: number; // negative when destructive
  rmsDelaySpreadNs: number;
  meanDelayNs: number;
  wavelengthM: number;
  combinedPhasor: { re: number; im: number; mag: number; phaseDeg: number };
  interferenceState: 'constructive' | 'destructive' | 'neutral';
  losBlocked: boolean;
}

export interface FriisResult {
  distanceM: number;
  freqHz: number;
  wavelengthM: number;
  fsplDb: number;
  receivedPowerDbm: number;
  receivedPowerW: number;
  linearVoltageRatio: number; // |E_rx / E_tx| normalized factor lambda/(4 pi d)
}

export interface FadingSweepPoint {
  rxX: number;
  coherentPowerDbm: number;
  losPowerDbm: number;
  relativeFadeDb: number;
  phaseDeg: number;
}

export interface FadingDistributionPoint {
  amplitude: number;
  rayleighPdf: number;
  ricianPdf: number;
}

export interface FadingSimulationResult {
  sweep: FadingSweepPoint[];
  distribution: FadingDistributionPoint[];
  rayleighEnvelope: Float64Array;
  ricianEnvelope: Float64Array;
  rayleighDepthDb: number;
  ricianDepthDb: number;
  ricianKLinear: number;
  rmsDelaySpreadNs: number;
  currentMultipath: Multipath2DResult;
}

export interface PropagationSignalConfig {
  // Common link params
  txPowerDbm?: number;
  txGainDbi?: number;
  rxGainDbi?: number;
  carrierFreqMHz?: number;
  distanceKm?: number;
  atmosphericLossDb?: number;
  noiseEnabled?: boolean;
  snrDb?: number;
  noiseSeed?: number;
  // Specific sub-model configs
  ionospheric?: Partial<IonosphericParams>;
  multipath2D?: Partial<Multipath2DParams>;
  rayleighDopplerHz?: number;
  ricianKFactorDb?: number;
  multipathTapCount?: number;
  multipathSpreadNs?: number;
}

export interface PropagationSignalOutput {
  model: PropagationChannelModel;
  samples: Float64Array;
  attenuated: Float64Array;
  noise: Float64Array;
  displayGain: number;
  receivedPowerDbm: number;
  totalLossDb: number;
  fadingDepthDb: number;
  rmsDelaySpreadNs: number;
  effectiveSnrDb: number;
  paths: PropagationPathResult[];
  ionospheric?: IonosphericResult;
  multipath2D?: Multipath2DResult;
  envelope?: Float64Array;
  summary: string;
}

// ---------- Defaults ----------

export const DEFAULT_IONOSPHERIC_PARAMS: IonosphericParams = {
  carrierFreqMHz: 7.2,
  txHeightM: 25,
  rxDistanceKm: 950,
  layerHeightKm: 280,
  virtualHeightKm: 310,
  absorptionDb: 2.5,
  txPowerDbm: 40, // 10 W HF transmitter
  txGainDbi: 4,
  rxGainDbi: 4,
  condition: 'moderate',
  timeOfDay: 'day',
};

export const DEFAULT_OBSTACLES: Obstacle2D[] = [
  {
    id: 'obs-1',
    label: 'Library Tower',
    x: 215,
    y: 0,
    width: 62,
    height: 46,
    reflectionCoeff: 0.78,
    material: 'concrete',
  },
  {
    id: 'obs-2',
    label: 'Engineering Hall',
    x: 528,
    y: 0,
    width: 56,
    height: 128,
    reflectionCoeff: 0.85,
    material: 'glass',
  },
];

export const DEFAULT_MULTIPATH_2D_PARAMS: Multipath2DParams = {
  worldWidthM: 600,
  worldHeightM: 220,
  tx: { x: 65, y: 88 },
  rx: { x: 490, y: 74 },
  txPowerDbm: 20,
  txGainDbi: 2,
  rxGainDbi: 2,
  carrierFreqMHz: 900,
  groundReflectionCoeff: 0.72,
  groundMaterial: 'soil',
  maxReflections: 2,
  environmentalAttenuationDbPer100m: 0.4,
  obstacles: DEFAULT_OBSTACLES,
};

// ---------- Helpers ----------

export function createSeededRng(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateGaussian(length: number, seed: number): Float64Array {
  const rng = createSeededRng(seed);
  const out = new Float64Array(length);
  for (let i = 0; i < length; i += 2) {
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    const r = Math.sqrt(-2 * Math.log(u1));
    out[i] = r * Math.cos(2 * Math.PI * u2);
    if (i + 1 < length) out[i + 1] = r * Math.sin(2 * Math.PI * u2);
  }
  return out;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Modified Bessel function of the first kind, order 0 (for Rician PDF). */
export function besselI0(x: number): number {
  const ax = Math.abs(x);
  if (ax < 3.75) {
    const y = (x / 3.75) ** 2;
    return (
      1.0 +
      y *
        (3.5156229 +
          y *
            (3.0899424 +
              y * (1.2067492 + y * (0.2659732 + y * (0.0360768 + y * 0.0045813)))))
    );
  }
  const y = 3.75 / ax;
  return (
    (Math.exp(ax) / Math.sqrt(ax)) *
    (0.39894228 +
      y *
        (0.01328592 +
          y *
            (0.00225319 +
              y *
                (-0.00157565 +
                  y *
                    (0.00916281 +
                      y *
                        (-0.02057706 +
                          y * (0.02635537 + y * (-0.01647633 + y * 0.00392377))))))))
  );
}

// ---------- 1. Friis Free-Space Path Loss ----------

export function computeFriisPathLoss(
  ptDbm: number,
  gtDbi: number,
  grDbi: number,
  freqHz: number,
  distanceM: number,
  miscLossDb = 0
): FriisResult {
  const safeFreq = Math.max(1e3, freqHz);
  const safeDist = Math.max(0.1, distanceM);
  const wavelengthM = SPEED_OF_LIGHT_MPS / safeFreq;
  const fsplDb = 20 * Math.log10((4 * Math.PI * safeDist) / wavelengthM);
  const receivedPowerDbm = ptDbm + gtDbi + grDbi - fsplDb - Math.max(0, miscLossDb);
  const receivedPowerW = Math.pow(10, (receivedPowerDbm - 30) / 10);
  const linearVoltageRatio = wavelengthM / (4 * Math.PI * safeDist);

  return {
    distanceM: safeDist,
    freqHz: safeFreq,
    wavelengthM,
    fsplDb,
    receivedPowerDbm,
    receivedPowerW,
    linearVoltageRatio,
  };
}

export function buildFsplDistanceCurve(
  ptDbm: number,
  gtDbi: number,
  grDbi: number,
  freqHz: number,
  minDistanceM: number,
  maxDistanceM: number,
  points = 60,
  miscLossDb = 0
): FriisResult[] {
  const lo = Math.max(1, minDistanceM);
  const hi = Math.max(lo + 1, maxDistanceM);
  const out: FriisResult[] = [];
  const logLo = Math.log10(lo);
  const logHi = Math.log10(hi);
  for (let i = 0; i < points; i++) {
    const frac = points === 1 ? 0 : i / (points - 1);
    const d = Math.pow(10, logLo + frac * (logHi - logLo));
    out.push(computeFriisPathLoss(ptDbm, gtDbi, grDbi, freqHz, d, miscLossDb));
  }
  return out;
}

// ---------- 2. Simplified Ionospheric Skywave Model ----------

const IONOSPHERE_FOF2_MHZ: Record<IonosphericCondition, Record<IonosphericTimeOfDay, number>> = {
  quiet: { day: 8.2, night: 4.5 },
  moderate: { day: 6.4, night: 3.4 },
  disturbed: { day: 4.6, night: 2.5 },
};

const IONOSPHERE_D_LAYER_BASE: Record<IonosphericCondition, Record<IonosphericTimeOfDay, number>> = {
  quiet: { day: 180, night: 18 },
  moderate: { day: 340, night: 38 },
  disturbed: { day: 720, night: 95 },
};

/**
 * Simplified single-hop curved-Earth virtual-height ionospheric refraction model.
 * Uses secant law MUF = foF2 * sec(theta_i), slant-range Friis FSPL, and 1/f^2 D-layer absorption.
 * This is an instructional approximation — not full 3D magneto-ionic ray tracing.
 */
export function computeIonosphericPropagation(
  partial: Partial<IonosphericParams> = {}
): IonosphericResult {
  const params: IonosphericParams = { ...DEFAULT_IONOSPHERIC_PARAMS, ...partial };
  const fMHz = clamp(params.carrierFreqMHz, 1.5, 45);
  const hTxKm = clamp(params.txHeightM, 1, 500) / 1000;
  const dArcKm = clamp(params.rxDistanceKm, 50, 3800);
  const hVirtualKm = clamp(params.virtualHeightKm, 90, 520);

  const foF2MHz = IONOSPHERE_FOF2_MHZ[params.condition][params.timeOfDay];
  const baseAbs = IONOSPHERE_D_LAYER_BASE[params.condition][params.timeOfDay];

  // Half-hop central angle on Earth sphere
  const psi = dArcKm / (2 * EARTH_RADIUS_KM);
  const rTx = EARTH_RADIUS_KM + hTxKm;
  const rRx = EARTH_RADIUS_KM;
  const rI = EARTH_RADIUS_KM + hVirtualKm;

  // Law of cosines for both half-hops
  const leg1 = Math.sqrt(Math.max(1e-6, rTx * rTx + rI * rI - 2 * rTx * rI * Math.cos(psi)));
  const leg2 = Math.sqrt(Math.max(1e-6, rRx * rRx + rI * rI - 2 * rRx * rI * Math.cos(psi)));
  const slantDistanceKm = leg1 + leg2;
  const delayMs = (slantDistanceKm * 1000) / SPEED_OF_LIGHT_MPS * 1000;

  // Angle of incidence at virtual reflection point (from local zenith)
  const cosThetaI = clamp((rI * rI + leg1 * leg1 - rTx * rTx) / (2 * rI * leg1), 0.05, 1);
  const thetaIRad = Math.acos(cosThetaI);
  const incidenceAngleDeg = (thetaIRad * 180) / Math.PI;
  const elevationAngleDeg = Math.max(0, 90 - incidenceAngleDeg - (psi * 180) / Math.PI);
  const secThetaI = 1 / Math.max(0.18, cosThetaI);

  // Secant law Maximum Usable Frequency
  const mufMHz = foF2MHz * secThetaI;
  const penetrates = fMHz > mufMHz;
  const skipZoneActive = penetrates;

  // Skywave FSPL on slant path
  const friisSky = computeFriisPathLoss(
    params.txPowerDbm,
    params.txGainDbi,
    params.rxGainDbi,
    fMHz * 1e6,
    slantDistanceKm * 1000
  );

  // D-layer frequency-dependent absorption (~ 1 / f^2)
  const dLayerAbsorptionDb = clamp(
    (baseAbs * Math.min(secThetaI, 4.5)) / (fMHz * fMHz) + Math.max(0, params.absorptionDb),
    0.3,
    45
  );

  // Smoothly rising penetration loss when operating above MUF
  const penetrationLossDb = penetrates
    ? clamp(18 + 38 * ((fMHz - mufMHz) / Math.max(0.5, mufMHz)), 18, 52)
    : 0;

  const totalSkywaveLossDb = friisSky.fsplDb + dLayerAbsorptionDb + penetrationLossDb;
  const receivedPowerDbm = params.txPowerDbm + params.txGainDbi + params.rxGainDbi - totalSkywaveLossDb;

  // Direct ground-wave comparison (surface-wave attenuation grows steeply with distance & freq)
  const friisGround = computeFriisPathLoss(
    params.txPowerDbm,
    params.txGainDbi,
    params.rxGainDbi,
    fMHz * 1e6,
    dArcKm * 1000
  );
  const groundExcessDb = clamp(0.055 * dArcKm * Math.sqrt(fMHz), 0, 95);
  const groundWaveLossDb = friisGround.fsplDb + groundExcessDb;
  const groundWaveRxDbm = params.txPowerDbm + params.txGainDbi + params.rxGainDbi - groundWaveLossDb;

  // Idealized zero-absorption reflection
  const idealReflectionLossDb = friisSky.fsplDb;
  const idealReflectionRxDbm = friisSky.receivedPowerDbm;

  // Approximate maximum ground-wave range & skip distance
  const maxGroundWaveRangeKm = clamp(240 / Math.sqrt(fMHz), 25, 220);
  const skipDistanceKm =
    fMHz <= foF2MHz
      ? 0
      : clamp(
          2 *
            hVirtualKm *
            Math.sqrt(Math.max(0, (fMHz / foF2MHz) ** 2 - 1)),
          0,
          3800
        );

  const summary = penetrates
    ? `f = ${fMHz.toFixed(1)} MHz exceeds MUF (${mufMHz.toFixed(1)} MHz) — wave penetrates ionosphere (skip zone).`
    : `Reflected at ${hVirtualKm.toFixed(0)} km virtual height (MUF = ${mufMHz.toFixed(1)} MHz, delay = ${delayMs.toFixed(2)} ms).`;

  return {
    params,
    foF2MHz,
    mufMHz,
    penetrates,
    skipZoneActive,
    incidenceAngleDeg,
    elevationAngleDeg,
    halfHopAngleDeg: (psi * 180) / Math.PI,
    slantDistanceKm,
    delayMs,
    fsplDb: friisSky.fsplDb,
    dLayerAbsorptionDb,
    penetrationLossDb,
    totalSkywaveLossDb,
    receivedPowerDbm,
    groundWaveLossDb,
    groundWaveRxDbm,
    idealReflectionLossDb,
    idealReflectionRxDbm,
    maxGroundWaveRangeKm,
    skipDistanceKm,
    summary,
  };
}

// ---------- 3. 2D Geometric Multipath Reflection Engine ----------

function segmentIntersectsAABB(p1: Point2D, p2: Point2D, obs: Obstacle2D): boolean {
  const xMin = obs.x;
  const xMax = obs.x + obs.width;
  const yMin = obs.y;
  const yMax = obs.y + obs.height;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  let t0 = 0.001;
  let t1 = 0.999;

  const checks: Array<[number, number]> = [
    [-dx, p1.x - xMin],
    [dx, xMax - p1.x],
    [-dy, p1.y - yMin],
    [dy, yMax - p1.y],
  ];

  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function isSegmentBlocked(p1: Point2D, p2: Point2D, obstacles: Obstacle2D[], ignoreId?: string): boolean {
  for (const obs of obstacles) {
    if (obs.id === ignoreId) continue;
    if (segmentIntersectsAABB(p1, p2, obs)) return true;
  }
  return false;
}

function intersectVerticalLine(p1: Point2D, p2: Point2D, xLine: number): Point2D | null {
  const dx = p2.x - p1.x;
  if (Math.abs(dx) < 1e-6) return null;
  const t = (xLine - p1.x) / dx;
  if (t <= 0.01 || t >= 0.99) return null;
  return { x: xLine, y: p1.y + t * (p2.y - p1.y) };
}

function intersectHorizontalLine(p1: Point2D, p2: Point2D, yLine: number): Point2D | null {
  const dy = p2.y - p1.y;
  if (Math.abs(dy) < 1e-6) return null;
  const t = (yLine - p1.y) / dy;
  if (t <= 0.01 || t >= 0.99) return null;
  return { x: p1.x + t * (p2.x - p1.x), y: yLine };
}

function buildPathEntry(
  id: string,
  label: string,
  kind: PropagationPathResult['kind'],
  points: Point2D[],
  carrierFreqHz: number,
  envAttenDbPer100m: number,
  reflectionCoeff: number,
  reflectionPhaseRad: number,
  obstructed = false
): PropagationPathResult {
  let distanceM = 0;
  for (let i = 1; i < points.length; i++) {
    distanceM += dist2D(points[i - 1], points[i]);
  }
  distanceM = Math.max(0.5, distanceM);

  const wavelengthM = SPEED_OF_LIGHT_MPS / Math.max(1e3, carrierFreqHz);
  const delaySec = distanceM / SPEED_OF_LIGHT_MPS;
  const fsplDb = 20 * Math.log10((4 * Math.PI * distanceM) / wavelengthM);
  const envLossDb = (distanceM / 100) * Math.max(0, envAttenDbPer100m);
  const reflLossDb = reflectionCoeff > 1e-5 ? -20 * Math.log10(reflectionCoeff) : 60;
  const obstrLossDb = obstructed ? 16 : 0;
  const pathLossDb = fsplDb + envLossDb + reflLossDb + obstrLossDb;

  const envLinear = Math.pow(10, -envLossDb / 20);
  const obstrLinear = obstructed ? Math.pow(10, -16 / 20) : 1;
  const attenuationLinear = (wavelengthM / (4 * Math.PI * distanceM)) * envLinear * obstrLinear;
  const effectiveAmp = attenuationLinear * reflectionCoeff;

  // Exact RF phase: -2*pi*f_c*tau + phase(Gamma)
  const rawPhase = -2 * Math.PI * carrierFreqHz * delaySec + reflectionPhaseRad;
  const phaseRad = Math.atan2(Math.sin(rawPhase), Math.cos(rawPhase));

  return {
    id,
    label,
    kind,
    points,
    distanceM,
    delaySec,
    pathLossDb,
    attenuationLinear,
    reflectionCoeff,
    phaseRad,
    obstructed,
    contributionComplex: {
      re: effectiveAmp * Math.cos(phaseRad),
      im: effectiveAmp * Math.sin(phaseRad),
    },
  };
}

export function computeMultipath2D(
  partial: Partial<Multipath2DParams> = {}
): Multipath2DResult {
  const params: Multipath2DParams = {
    ...DEFAULT_MULTIPATH_2D_PARAMS,
    ...partial,
    obstacles: partial.obstacles ?? DEFAULT_MULTIPATH_2D_PARAMS.obstacles,
  };
  const tx = params.tx;
  const rx = params.rx;
  const carrierFreqHz = Math.max(1e6, params.carrierFreqMHz * 1e6);
  const wavelengthM = SPEED_OF_LIGHT_MPS / carrierFreqHz;
  const envLoss = Math.max(0, params.environmentalAttenuationDbPer100m);
  const paths: PropagationPathResult[] = [];

  // 1. Direct Line-of-Sight path
  const losBlocked = isSegmentBlocked(tx, rx, params.obstacles);
  paths.push(
    buildPathEntry(
      'path-direct',
      losBlocked ? 'Direct (Obstructed)' : 'Direct LOS',
      'direct',
      [tx, rx],
      carrierFreqHz,
      envLoss,
      1.0,
      0,
      losBlocked
    )
  );

  // 2. Ground specular reflection (image of RX across y = 0)
  if (params.maxReflections >= 1 && tx.y > 0.5 && rx.y > 0.5) {
    const rxImg = { x: rx.x, y: -rx.y };
    const bounce = intersectHorizontalLine(tx, rxImg, 0);
    if (bounce && bounce.x >= 0 && bounce.x <= params.worldWidthM) {
      const groundBlocked =
        isSegmentBlocked(tx, bounce, params.obstacles) ||
        isSegmentBlocked(bounce, rx, params.obstacles);
      if (!groundBlocked || params.obstacles.length > 0) {
        paths.push(
          buildPathEntry(
            'path-ground',
            'Ground Reflection',
            'ground',
            [tx, bounce, rx],
            carrierFreqHz,
            envLoss,
            clamp(params.groundReflectionCoeff, 0.05, 1),
            SURFACE_MATERIALS[params.groundMaterial]?.phaseShiftRad ?? Math.PI,
            groundBlocked
          )
        );
      }
    }
  }

  // 3. Obstacle specular reflections (1st-order from top/left/right faces)
  if (params.maxReflections >= 1) {
    for (const obs of params.obstacles) {
      const gamma = clamp(obs.reflectionCoeff, 0.05, 1);
      const phaseShift = SURFACE_MATERIALS[obs.material]?.phaseShiftRad ?? Math.PI;
      const topY = obs.y + obs.height;
      const leftX = obs.x;
      const rightX = obs.x + obs.width;

      // Top roof reflection (TX and RX both above roof top, or grazing)
      if (tx.y > topY + 0.5 && rx.y > topY + 0.5) {
        const rxImgTop = { x: rx.x, y: 2 * topY - rx.y };
        const hit = intersectHorizontalLine(tx, rxImgTop, topY);
        if (hit && hit.x >= leftX && hit.x <= rightX) {
          const blocked =
            isSegmentBlocked(tx, hit, params.obstacles, obs.id) ||
            isSegmentBlocked(hit, rx, params.obstacles, obs.id);
          paths.push(
            buildPathEntry(
              `path-obs-top-${obs.id}`,
              `${obs.label} (Roof)`,
              'obstacle',
              [tx, hit, rx],
              carrierFreqHz,
              envLoss,
              gamma,
              phaseShift,
              blocked
            )
          );
        }
      }

      // Left wall specular reflection (both TX & RX strictly left of wall)
      if (tx.x < leftX - 1 && rx.x < leftX - 1) {
        const rxImgLeft = { x: 2 * leftX - rx.x, y: rx.y };
        const hit = intersectVerticalLine(tx, rxImgLeft, leftX);
        if (hit && hit.y >= obs.y && hit.y <= topY) {
          const blocked =
            isSegmentBlocked(tx, hit, params.obstacles, obs.id) ||
            isSegmentBlocked(hit, rx, params.obstacles, obs.id);
          paths.push(
            buildPathEntry(
              `path-obs-left-${obs.id}`,
              `${obs.label} (Left Wall)`,
              'obstacle',
              [tx, hit, rx],
              carrierFreqHz,
              envLoss,
              gamma,
              phaseShift,
              blocked
            )
          );
        }
      }

      // Right wall specular reflection (both TX & RX strictly right of wall)
      if (tx.x > rightX + 1 && rx.x > rightX + 1) {
        const rxImgRight = { x: 2 * rightX - rx.x, y: rx.y };
        const hit = intersectVerticalLine(tx, rxImgRight, rightX);
        if (hit && hit.y >= obs.y && hit.y <= topY) {
          const blocked =
            isSegmentBlocked(tx, hit, params.obstacles, obs.id) ||
            isSegmentBlocked(hit, rx, params.obstacles, obs.id);
          paths.push(
            buildPathEntry(
              `path-obs-right-${obs.id}`,
              `${obs.label} (Right Wall)`,
              'obstacle',
              [tx, hit, rx],
              carrierFreqHz,
              envLoss,
              gamma,
              phaseShift,
              blocked
            )
          );
        }
      }

      // Elevated facade bounce for obstacles situated between TX & RX (realistic urban diffuse-specular scatter off roof corner/edge)
      if (
        (tx.x < leftX && rx.x > rightX) ||
        (rx.x < leftX && tx.x > rightX)
      ) {
        const roofCenter = { x: obs.x + obs.width * 0.5, y: topY };
        const blocked =
          isSegmentBlocked(tx, roofCenter, params.obstacles, obs.id) ||
          isSegmentBlocked(roofCenter, rx, params.obstacles, obs.id);
        // Only add edge-diffracted/roof-scatter path when not already specularly hit
        if (!paths.some((p) => p.id === `path-obs-top-${obs.id}`)) {
          paths.push(
            buildPathEntry(
              `path-obs-edge-${obs.id}`,
              `${obs.label} (Roof Edge)`,
              'obstacle',
              [tx, roofCenter, rx],
              carrierFreqHz,
              envLoss,
              gamma * 0.72,
              phaseShift * 0.5,
              blocked
            )
          );
        }
      }
    }
  }

  // 4. Optional 2nd-order bounce (Ground -> Roof Edge -> RX)
  if (params.maxReflections >= 2 && params.obstacles.length > 0) {
    const obs = params.obstacles[0];
    const roofPt = { x: obs.x + obs.width * 0.5, y: obs.y + obs.height };
    const groundMid = {
      x: tx.x + (roofPt.x - tx.x) * (tx.y / Math.max(1, tx.y + roofPt.y)),
      y: 0,
    };
    const gamma2 = clamp(params.groundReflectionCoeff * obs.reflectionCoeff * 0.65, 0.05, 0.85);
    paths.push(
      buildPathEntry(
        `path-2nd-${obs.id}`,
        `2nd-Order (Ground → ${obs.label})`,
        'obstacle-2nd',
        [tx, groundMid, roofPt, rx],
        carrierFreqHz,
        envLoss,
        gamma2,
        0, // double PI phase reversal ~ 2*PI = 0
        false
      )
    );
  }

  // Coherent & non-coherent summation
  let sumRe = 0;
  let sumIm = 0;
  let nonCohPower = 0;
  let weightedDelayNum = 0;

  for (const p of paths) {
    sumRe += p.contributionComplex.re;
    sumIm += p.contributionComplex.im;
    const pwr =
      p.contributionComplex.re * p.contributionComplex.re +
      p.contributionComplex.im * p.contributionComplex.im;
    nonCohPower += pwr;
    weightedDelayNum += pwr * p.delaySec;
  }

  const combinedMag = Math.hypot(sumRe, sumIm);
  const combinedPhaseDeg = (Math.atan2(sumIm, sumRe) * 180) / Math.PI;
  const meanDelaySec = nonCohPower > 0 ? weightedDelayNum / nonCohPower : 0;

  let delayVarNum = 0;
  for (const p of paths) {
    const pwr =
      p.contributionComplex.re * p.contributionComplex.re +
      p.contributionComplex.im * p.contributionComplex.im;
    delayVarNum += pwr * (p.delaySec - meanDelaySec) ** 2;
  }
  const rmsDelaySpreadNs = nonCohPower > 0 ? Math.sqrt(delayVarNum / nonCohPower) * 1e9 : 0;

  const antSum = params.txPowerDbm + params.txGainDbi + params.rxGainDbi;
  const losPath = paths[0];
  const losMag = Math.max(1e-12, Math.hypot(losPath.contributionComplex.re, losPath.contributionComplex.im));
  const losPowerDbm = antSum + 20 * Math.log10(losMag);
  const coherentPowerDbm = antSum + 20 * Math.log10(Math.max(1e-12, combinedMag));
  const nonCoherentPowerDbm = antSum + 10 * Math.log10(Math.max(1e-24, nonCohPower));
  const coherentGainDb = coherentPowerDbm - losPowerDbm;

  let interferenceState: Multipath2DResult['interferenceState'] = 'neutral';
  if (coherentGainDb > 1.0) interferenceState = 'constructive';
  else if (coherentGainDb < -1.0) interferenceState = 'destructive';

  return {
    paths,
    losDistanceM: losPath.distanceM,
    losPowerDbm,
    coherentPowerDbm,
    nonCoherentPowerDbm,
    coherentGainDb,
    fadingDepthDb: coherentGainDb,
    rmsDelaySpreadNs,
    meanDelayNs: meanDelaySec * 1e9,
    wavelengthM,
    combinedPhasor: {
      re: sumRe,
      im: sumIm,
      mag: combinedMag,
      phaseDeg: combinedPhaseDeg,
    },
    interferenceState,
    losBlocked,
  };
}

// ---------- 4. Statistical Rayleigh & Rician Fading Models ----------

export function computeRayleighPdf(r: number, sigma: number): number {
  if (r < 0 || sigma <= 0) return 0;
  const s2 = sigma * sigma;
  return (r / s2) * Math.exp(-(r * r) / (2 * s2));
}

export function computeRicianPdf(r: number, kLinear: number, totalPower = 1): number {
  if (r < 0) return 0;
  const v = Math.sqrt((kLinear / (kLinear + 1)) * totalPower);
  const s2 = totalPower / (2 * (kLinear + 1));
  if (s2 <= 1e-12) return 0;
  return (r / s2) * Math.exp(-((r * r + v * v) / (2 * s2))) * besselI0((r * v) / s2);
}

/**
 * Generates a smooth, realistic fading envelope using a seeded sum-of-sinusoids (Jakes-inspired)
 * complex Gaussian process. For Rayleigh, K = 0 (NLOS). For Rician, adds a dominant LOS component.
 */
export function generateFadingEnvelope(
  length: number,
  fs: number,
  mode: 'rayleigh' | 'rician',
  kFactorDb: number,
  dopplerHz: number,
  seed: number
): Float64Array {
  const rng = createSeededRng(seed);
  const numSinusoids = 16;
  const fd = Math.max(0.5, dopplerHz);
  const phasesI = new Float64Array(numSinusoids);
  const phasesQ = new Float64Array(numSinusoids);
  const freqs = new Float64Array(numSinusoids);

  for (let m = 0; m < numSinusoids; m++) {
    const theta = (2 * Math.PI * (m + 0.5)) / numSinusoids;
    freqs[m] = fd * Math.cos(theta);
    phasesI[m] = rng() * 2 * Math.PI;
    phasesQ[m] = rng() * 2 * Math.PI;
  }

  const kLinear = mode === 'rayleigh' ? 0 : Math.pow(10, clamp(kFactorDb, -20, 30) / 10);
  const losAmp = Math.sqrt(kLinear / (kLinear + 1));
  const scatterScale = Math.sqrt(1 / (2 * (kLinear + 1) * numSinusoids)) * Math.sqrt(2);

  const env = new Float64Array(length);
  for (let n = 0; n < length; n++) {
    const t = n / Math.max(1, fs);
    let x = 0;
    let y = 0;
    for (let m = 0; m < numSinusoids; m++) {
      const arg = 2 * Math.PI * freqs[m] * t;
      x += Math.cos(arg + phasesI[m]);
      y += Math.sin(arg + phasesQ[m]);
    }
    const iComp = losAmp + scatterScale * x;
    const qComp = scatterScale * y;
    env[n] = Math.hypot(iComp, qComp);
  }

  // Normalize RMS envelope power to 1.0 for clean comparison
  let meanSq = 0;
  for (let n = 0; n < length; n++) meanSq += env[n] * env[n];
  meanSq /= Math.max(1, length);
  const norm = 1 / Math.max(1e-6, Math.sqrt(meanSq));
  for (let n = 0; n < length; n++) env[n] *= norm;

  return env;
}

export function computeEnvelopeFadeDepthDb(env: Float64Array): number {
  let minV = Infinity;
  let maxV = 0;
  for (let i = 0; i < env.length; i++) {
    if (env[i] < minV) minV = env[i];
    if (env[i] > maxV) maxV = env[i];
  }
  return 20 * Math.log10(Math.max(1e-4, minV) / Math.max(1e-4, maxV));
}

export function computeMultipathFading(
  mpParams: Partial<Multipath2DParams>,
  kFactorDb = 6,
  dopplerHz = 12,
  sweepSpanM = 2.0,
  seed = 77
): FadingSimulationResult {
  const base: Multipath2DParams = { ...DEFAULT_MULTIPATH_2D_PARAMS, ...mpParams };
  const currentMultipath = computeMultipath2D(base);
  const kLinear = Math.pow(10, clamp(kFactorDb, -20, 30) / 10);

  // Spatial sweep across RX position to reveal sub-wavelength constructive/destructive peaks & nulls
  const sweepPoints = 80;
  const sweep: FadingSweepPoint[] = [];
  const startX = clamp(base.rx.x - sweepSpanM * 0.5, 20, base.worldWidthM - 20);
  for (let i = 0; i < sweepPoints; i++) {
    const frac = i / (sweepPoints - 1);
    const rxX = startX + frac * sweepSpanM;
    const res = computeMultipath2D({
      ...base,
      rx: { x: rxX, y: base.rx.y },
    });
    sweep.push({
      rxX,
      coherentPowerDbm: res.coherentPowerDbm,
      losPowerDbm: res.losPowerDbm,
      relativeFadeDb: res.coherentGainDb,
      phaseDeg: res.combinedPhasor.phaseDeg,
    });
  }

  // Statistical PDFs normalized to E[r^2] = 1
  const sigmaRay = Math.SQRT1_2; // E[r^2] = 2*sigma^2 = 1
  const distribution: FadingDistributionPoint[] = [];
  for (let i = 0; i <= 60; i++) {
    const r = (i / 60) * 3.0;
    distribution.push({
      amplitude: r,
      rayleighPdf: computeRayleighPdf(r, sigmaRay),
      ricianPdf: computeRicianPdf(r, kLinear, 1.0),
    });
  }

  const rayleighEnvelope = generateFadingEnvelope(256, 512, 'rayleigh', 0, dopplerHz, seed);
  const ricianEnvelope = generateFadingEnvelope(256, 512, 'rician', kFactorDb, dopplerHz, seed + 17);

  return {
    sweep,
    distribution,
    rayleighEnvelope,
    ricianEnvelope,
    rayleighDepthDb: computeEnvelopeFadeDepthDb(rayleighEnvelope),
    ricianDepthDb: computeEnvelopeFadeDepthDb(ricianEnvelope),
    ricianKLinear: kLinear,
    rmsDelaySpreadNs: currentMultipath.rmsDelaySpreadNs,
    currentMultipath,
  };
}

// ---------- 5. Apply Propagation Model to Actual DSP Signal ----------

export function applyPropagationModelToSignal(
  txSignal: SignalData,
  model: PropagationChannelModel,
  config: PropagationSignalConfig = {}
): PropagationSignalOutput {
  const n = txSignal.samples.length;
  const fs = txSignal.fs;
  const txPowerDbm = config.txPowerDbm ?? 20;
  const txGainDbi = config.txGainDbi ?? 2;
  const rxGainDbi = config.rxGainDbi ?? 2;
  const carrierFreqMHz = config.carrierFreqMHz ?? 900;
  const distanceKm = config.distanceKm ?? 2;
  const atmosphericLossDb = config.atmosphericLossDb ?? 0;
  const noiseEnabled = config.noiseEnabled ?? true;
  const targetSnrDb = config.snrDb ?? 18;
  const seed = config.noiseSeed ?? 42;

  const attenuated = new Float64Array(n);
  const noise = new Float64Array(n);
  const samples = new Float64Array(n);

  let displayGain = 1;
  let receivedPowerDbm = txPowerDbm;
  let totalLossDb = 0;
  let fadingDepthDb = 0;
  let rmsDelaySpreadNs = 0;
  let paths: PropagationPathResult[] = [];
  let ionospheric: IonosphericResult | undefined;
  let multipath2D: Multipath2DResult | undefined;
  let envelope: Float64Array | undefined;
  let summary = '';

  if (model === 'ideal') {
    attenuated.set(txSignal.samples);
    samples.set(txSignal.samples);
    summary = 'Ideal Channel: lossless, distortion-free, noise-free bypass r(t) = s_TX(t).';
    return {
      model,
      samples,
      attenuated,
      noise,
      displayGain: 1,
      receivedPowerDbm: txPowerDbm,
      totalLossDb: 0,
      fadingDepthDb: 0,
      rmsDelaySpreadNs: 0,
      effectiveSnrDb: 100,
      paths,
      summary,
    };
  }

  if (model === 'awgn') {
    attenuated.set(txSignal.samples);
    summary = `AWGN Channel: additive Gaussian noise at SNR = ${targetSnrDb.toFixed(1)} dB.`;
  } else if (model === 'fspl') {
    const friis = computeFriisPathLoss(
      txPowerDbm,
      txGainDbi,
      rxGainDbi,
      carrierFreqMHz * 1e6,
      distanceKm * 1000,
      atmosphericLossDb
    );
    totalLossDb = friis.fsplDb + atmosphericLossDb;
    receivedPowerDbm = friis.receivedPowerDbm;
    // Normalized relative to 60 dB reference link so waveforms respond smoothly to distance/frequency
    const relLossDb = clamp(totalLossDb - (txGainDbi + rxGainDbi) - 60, 0, 50);
    displayGain = clamp(Math.pow(10, -relLossDb / 35), 0.08, 1);
    for (let i = 0; i < n; i++) attenuated[i] = txSignal.samples[i] * displayGain;
    summary = `Free-Space Path Loss: FSPL = ${friis.fsplDb.toFixed(1)} dB, Pr = ${receivedPowerDbm.toFixed(1)} dBm at ${distanceKm.toFixed(1)} km.`;
  } else if (model === 'ionospheric') {
    ionospheric = computeIonosphericPropagation({
      carrierFreqMHz: config.ionospheric?.carrierFreqMHz ?? carrierFreqMHz,
      txPowerDbm: config.ionospheric?.txPowerDbm ?? txPowerDbm,
      txGainDbi: config.ionospheric?.txGainDbi ?? txGainDbi,
      rxGainDbi: config.ionospheric?.rxGainDbi ?? rxGainDbi,
      rxDistanceKm: config.ionospheric?.rxDistanceKm ?? Math.max(150, distanceKm * 80),
      ...config.ionospheric,
    });
    totalLossDb = ionospheric.totalSkywaveLossDb;
    receivedPowerDbm = ionospheric.receivedPowerDbm;
    const relLossDb = clamp(totalLossDb - 95, 0, 52);
    displayGain = ionospheric.penetrates
      ? clamp(Math.pow(10, -(relLossDb + 18) / 36), 0.04, 0.25)
      : clamp(Math.pow(10, -relLossDb / 42), 0.12, 1.0);
    // Visible propagation delay mapped cleanly into signal window
    const delaySamples = Math.min(Math.floor(n * 0.18), Math.max(1, Math.round(ionospheric.delayMs * (fs / 1000))));
    for (let i = 0; i < n; i++) {
      const src = i >= delaySamples ? txSignal.samples[i - delaySamples] : 0;
      attenuated[i] = src * displayGain;
    }
    summary = ionospheric.summary;
  } else if (model === 'multipath-2d') {
    multipath2D = computeMultipath2D({
      txPowerDbm,
      txGainDbi,
      rxGainDbi,
      carrierFreqMHz,
      ...config.multipath2D,
    });
    paths = multipath2D.paths;
    receivedPowerDbm = multipath2D.coherentPowerDbm;
    totalLossDb = txPowerDbm + txGainDbi + rxGainDbi - receivedPowerDbm;
    fadingDepthDb = multipath2D.fadingDepthDb;
    rmsDelaySpreadNs = multipath2D.rmsDelaySpreadNs;

    // Coherent sum amplitude relative to LOS drives real carrier scaling;
    // relative path delays drive subtle time-domain echo dispersion
    const losPath = paths[0];
    const losMag = Math.max(1e-12, Math.hypot(losPath.contributionComplex.re, losPath.contributionComplex.im));
    const coherentScale = clamp(multipath2D.combinedPhasor.mag / losMag, 0.12, 2.2);
    displayGain = coherentScale;

    const minDelay = losPath.delaySec;
    const maxSampleOffset = Math.min(Math.floor(n * 0.12), 48);
    // Apply coherent phase-weighted superposition with normalized energy scaling
    let rawWeightSum = 0;
    const tapMeta = paths.map((p) => {
      const mag = Math.hypot(p.contributionComplex.re, p.contributionComplex.im) / losMag;
      // Exact phase relative to LOS
      const relPhase = p.phaseRad - losPath.phaseRad;
      const weight = mag * Math.cos(relPhase);
      // Scale physical nanosecond delay into visible sample shift for ISI intuition
      const relDelayNs = Math.max(0, (p.delaySec - minDelay) * 1e9);
      const tapOffset = Math.min(maxSampleOffset, Math.round((relDelayNs / 120) * (fs / 1000)));
      rawWeightSum += weight;
      return { weight, tapOffset };
    });

    // Blend coherent narrowband gain with delayed tap echo to honor both carrier interference & waveform spread
    for (let i = 0; i < n; i++) {
      let val = 0;
      for (const tap of tapMeta) {
        const idx = i - tap.tapOffset;
        if (idx >= 0) val += tap.weight * txSignal.samples[idx];
      }
      attenuated[i] = val;
    }

    // Calibrate overall RMS to match exact coherent phasor ratio when taps partially cancel/dephase
    let inPow = 0;
    let outPow = 0;
    for (let i = 0; i < n; i++) {
      inPow += txSignal.samples[i] * txSignal.samples[i];
      outPow += attenuated[i] * attenuated[i];
    }
    if (inPow > 1e-12 && outPow > 1e-12 && Math.abs(rawWeightSum) > 0.05) {
      const targetRms = Math.sqrt(inPow / n) * coherentScale;
      const currentRms = Math.sqrt(outPow / n);
      const blendScale = targetRms / currentRms;
      const finalScale = 0.65 * blendScale + 0.35;
      for (let i = 0; i < n; i++) attenuated[i] *= finalScale;
    }

    summary = `2D Multipath (${paths.length} rays): ${multipath2D.interferenceState.toUpperCase()} (${fadingDepthDb >= 0 ? '+' : ''}${fadingDepthDb.toFixed(1)} dB vs LOS), τ_rms = ${rmsDelaySpreadNs.toFixed(1)} ns.`;
  } else if (model === 'rayleigh' || model === 'rician') {
    const dopplerHz = config.rayleighDopplerHz ?? Math.max(2, fs / 120);
    const kFactorDb = config.ricianKFactorDb ?? 6;
    envelope = generateFadingEnvelope(n, fs, model, kFactorDb, dopplerHz, seed);
    fadingDepthDb = computeEnvelopeFadeDepthDb(envelope);
    rmsDelaySpreadNs = config.multipathSpreadNs ?? (model === 'rayleigh' ? 85 : 32);

    const friisRef = computeFriisPathLoss(
      txPowerDbm,
      txGainDbi,
      rxGainDbi,
      carrierFreqMHz * 1e6,
      distanceKm * 1000,
      atmosphericLossDb
    );
    totalLossDb = friisRef.fsplDb + Math.max(0, -fadingDepthDb * 0.25);
    receivedPowerDbm = txPowerDbm + txGainDbi + rxGainDbi - totalLossDb;
    displayGain = 1;

    for (let i = 0; i < n; i++) {
      attenuated[i] = txSignal.samples[i] * envelope[i];
    }
    summary =
      model === 'rayleigh'
        ? `Rayleigh Fading (NLOS): fade depth ${fadingDepthDb.toFixed(1)} dB, τ_rms ≈ ${rmsDelaySpreadNs.toFixed(0)} ns.`
        : `Rician Fading (LOS + K = ${kFactorDb.toFixed(1)} dB): fade depth ${fadingDepthDb.toFixed(1)} dB, τ_rms ≈ ${rmsDelaySpreadNs.toFixed(0)} ns.`;
  }

  // Add calibrated AWGN if enabled
  let sigPower = 0;
  for (let i = 0; i < n; i++) sigPower += attenuated[i] * attenuated[i];
  sigPower /= Math.max(1, n);

  let effectiveSnrDb = targetSnrDb;
  if (noiseEnabled && sigPower > 1e-12) {
    const unit = generateGaussian(n, seed);
    let unitPow = 0;
    for (let i = 0; i < n; i++) unitPow += unit[i] * unit[i];
    unitPow /= Math.max(1, n);

    const snrLin = Math.pow(10, targetSnrDb / 10);
    const noisePow = sigPower / Math.max(1e-6, snrLin);
    const scale = Math.sqrt(noisePow / Math.max(1e-12, unitPow));
    for (let i = 0; i < n; i++) {
      noise[i] = unit[i] * scale;
      samples[i] = attenuated[i] + noise[i];
    }
  } else {
    samples.set(attenuated);
    effectiveSnrDb = 100;
  }

  return {
    model,
    samples,
    attenuated,
    noise,
    displayGain,
    receivedPowerDbm,
    totalLossDb,
    fadingDepthDb,
    rmsDelaySpreadNs,
    effectiveSnrDb,
    paths,
    ionospheric,
    multipath2D,
    envelope,
    summary,
  };
}
