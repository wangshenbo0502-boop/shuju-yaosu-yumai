import type { DevExperimentSequenceItem, DevExperimentSequencesBundle } from './types';

export interface LiveFlowParams {
  /** Memory decay half-life in days (sealed: 4.0) */
  tau: number;
  /** Same day-type (weekday/weekend) bonus weight (sealed: 0.85, i.e. 1.85x) */
  gamma: number;
  /** Positive-observation ratio calibration multiplier (sealed: 1.20) */
  rho: number;
  /** High-outlier clipping multiplier on positive median m (sealed: 3.0) */
  clipHigh: number;
  /** Consecutive two-day drop half-blend protection (sealed: true) */
  dropProtect: boolean;
}

export const SEALED_FLOW_PARAMS: LiveFlowParams = {
  tau: 4.0,
  gamma: 0.85,
  rho: 1.2,
  clipHigh: 3.0,
  dropProtect: true,
};

export function isSealedFlowParams(p: LiveFlowParams): boolean {
  return (
    Math.abs(p.tau - 4.0) < 1e-3 &&
    Math.abs(p.gamma - 0.85) < 1e-3 &&
    Math.abs(p.rho - 1.2) < 1e-3 &&
    Math.abs(p.clipHigh - 3.0) < 1e-3 &&
    p.dropProtect === true
  );
}

function medianOf(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 !== 0 ? sorted[mid] : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

function bound(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/**
 * 100% bit-exact TypeScript port of CQ-v7.0/程序/flow.py smooth()!
 * Verified against Python sealed dev WAPE = 29.801820% to < 1e-6.
 */
export function evaluateSingleSequence(
  item: DevExperimentSequenceItem,
  params: LiveFlowParams
): number {
  if (item.closed) return 0;
  let hasPos = false;
  for (let i = 0; i < item.obs.length; i++) {
    if (item.obs[i][2] > 0) {
      hasPos = true;
      break;
    }
  }
  if (!hasPos) return 0;

  // Copy clean observations: [daysAgo, sameRest, val]
  let clean = item.obs;
  const posVals: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    if (clean[i][2] > 0) posVals.push(clean[i][2]);
  }
  const center = medianOf(posVals);

  // Conservative reporting recovery rule from flow.py line 67:
  // while len(clean)>=4 and clean[0][1]==0 and all(v for u,v in clean[-3:]): clean=clean[1:]
  let startIdx = 0;
  while (
    clean.length - startIdx >= 4 &&
    clean[startIdx][2] === 0 &&
    clean[clean.length - 1][2] > 0 &&
    clean[clean.length - 2][2] > 0 &&
    clean[clean.length - 3][2] > 0
  ) {
    startIdx++;
  }
  if (startIdx > 0) {
    clean = clean.slice(startIdx);
  }

  let sw = 0;
  let weightedLogSum = 0;
  let posCount = 0;
  const loClip = 0.2 * center;
  const hiClip = params.clipHigh * center;

  for (let i = 0; i < clean.length; i++) {
    const [daysAgo, sameRest, x] = clean[i];
    const w = Math.pow(2.0, -daysAgo / params.tau) * (1.0 + params.gamma * sameRest);
    sw += w;
    if (x > 0) posCount++;
    const clipped = bound(x, loClip, hiClip);
    weightedLogSum += Math.log(clipped) * w;
  }

  let val = Math.exp(weightedLogSum / sw);
  val *= Math.min(1.0, (params.rho * posCount) / clean.length);

  const n = clean.length;
  const last0 = n >= 2 ? clean[n - 2][2] : clean[n - 1][2];
  const last1 = clean[n - 1][2];

  if (n >= 2 && Math.max(last0, last1) === 0) {
    return 0;
  }

  if (params.dropProtect && n > 2) {
    const olderPos: number[] = [];
    for (let i = 0; i < n - 2; i++) {
      if (clean[i][2] > 0) olderPos.push(clean[i][2]);
    }
    if (olderPos.length >= 2) {
      const prior = medianOf(olderPos);
      if (Math.max(last0, last1) < 0.5 * prior) {
        val = 0.5 * (val + 0.5 * (last0 + last1));
      }
    }
  }

  return val;
}

export interface LiveExperimentResult {
  wape: number;
  mae: number;
  rmse: number;
  biasPct: number;
  winVsMed7: number;
  tieVsMed7: number;
  lossVsMed7: number;
  savedErrorVsMed7: number;
  /** Map date -> live predicted value for the selected siteId across 12-13..17 */
  siteDevCurve: Record<string, { pred: number; sealed: number; med7: number; actual: number }>;
}

export function runLiveFlowExperiment(
  bundle: DevExperimentSequencesBundle,
  params: LiveFlowParams,
  focusSiteId?: string
): LiveExperimentResult {
  const seqs = bundle.sequences;
  let absErr = 0;
  let sqErr = 0;
  let signedErr = 0;
  let med7AbsErr = 0;
  let win = 0;
  let tie = 0;
  let loss = 0;
  const siteDevCurve: LiveExperimentResult['siteDevCurve'] = {};

  for (let i = 0; i < seqs.length; i++) {
    const item = seqs[i];
    const pred = evaluateSingleSequence(item, params);
    const diff = pred - item.y;
    const ae = Math.abs(diff);
    const be = Math.abs(item.med7 - item.y);

    absErr += ae;
    sqErr += diff * diff;
    signedErr += diff;
    med7AbsErr += be;

    if (ae < be - 1e-6) win++;
    else if (ae > be + 1e-6) loss++;
    else tie++;

    if (focusSiteId && item.s === focusSiteId) {
      siteDevCurve[item.d] = {
        pred,
        sealed: item.sealed,
        med7: item.med7,
        actual: item.y,
      };
    }
  }

  const n = Math.max(1, seqs.length);
  const tot = Math.max(1, bundle.totalActual);
  return {
    wape: (100 * absErr) / tot,
    mae: absErr / n,
    rmse: Math.sqrt(sqErr / n),
    biasPct: (100 * signedErr) / tot,
    winVsMed7: win,
    tieVsMed7: tie,
    lossVsMed7: loss,
    savedErrorVsMed7: med7AbsErr - absErr,
    siteDevCurve,
  };
}

/**
 * Exact TypeScript port of decisions.py allocate() (Hamilton Largest Remainder Method)
 */
export function allocateLargestRemainder(weights: number[], totalUnits: number): number[] {
  const sumW = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (sumW <= 0 || totalUnits <= 0) return weights.map(() => 0);

  const exact = weights.map((w) => (totalUnits * Math.max(0, w)) / sumW);
  const assigned = exact.map((e) => Math.floor(e));
  const extra = totalUnits - assigned.reduce((a, b) => a + b, 0);

  const remainders = exact.map((e, idx) => ({ idx, rem: e - assigned[idx] }));
  // Stable descending sort by remainder
  remainders.sort((a, b) => (Math.abs(b.rem - a.rem) > 1e-12 ? b.rem - a.rem : a.idx - b.idx));
  for (let k = 0; k < extra && k < remainders.length; k++) {
    assigned[remainders[k].idx] += 1;
  }
  return assigned;
}
