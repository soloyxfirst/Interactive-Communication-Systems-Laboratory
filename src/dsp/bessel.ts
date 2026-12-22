/**
 * Bessel function of the first kind J_n(x) computed via Miller's downward recurrence
 * for positive integer orders n >= 0 and real arguments x >= 0.
 */
export function besselJ(n: number, x: number): number {
  const order = Math.abs(Math.trunc(n));
  const absX = Math.abs(x);

  if (absX < 1e-12) {
    return order === 0 ? 1 : 0;
  }

  // Miller's downward recurrence starting well above max(order, absX)
  const m = Math.max(order, Math.ceil(absX)) + 40;
  let jNext = 0;
  let jCurr = 1e-30;
  let norm = 0;
  let target = 0;

  for (let k = m; k >= 1; k--) {
    const jPrev = (2 * k / absX) * jCurr - jNext;
    jNext = jCurr;
    jCurr = jPrev;

    if (k === 1) {
      // At k=1, jCurr holds J_0(absX) up to normalization
      norm += jCurr;
    } else if ((k - 1) % 2 === 0) {
      norm += 2 * jCurr;
    }

    if (k - 1 === order) {
      target = jCurr;
    }

    // Rescale to prevent floating-point overflow
    if (Math.abs(jCurr) > 1e10) {
      jCurr *= 1e-10;
      jNext *= 1e-10;
      norm *= 1e-10;
      target *= 1e-10;
    }
  }

  const val = target / norm;
  // Symmetry: J_{-n}(x) = (-1)^n J_n(x), J_n(-x) = (-1)^n J_n(x)
  let sign = 1;
  if (n < 0 && order % 2 === 1) sign *= -1;
  if (x < 0 && order % 2 === 1) sign *= -1;
  return sign * val;
}

export interface BesselSideband {
  order: number;
  frequencyHz: number;
  amplitude: number;
  relativePowerPct: number;
}

export function computeFmBesselSpectrum(
  beta: number,
  fcHz: number,
  fmHz: number,
  ac: number,
  maxOrder = 10
): BesselSideband[] {
  const effectiveMax = Math.max(maxOrder, Math.ceil(beta) + 4);
  const bands: BesselSideband[] = [];
  for (let n = 0; n <= effectiveMax; n++) {
    const jn = Math.abs(besselJ(n, beta));
    const amp = ac * jn;
    const powerPct = (n === 0 ? jn * jn : 2 * jn * jn) * 100;
    bands.push({
      order: n,
      frequencyHz: fcHz + n * fmHz,
      amplitude: amp,
      relativePowerPct: powerPct,
    });
  }
  return bands;
}
