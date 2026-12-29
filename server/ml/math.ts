import type { HealthStatus } from '../../src/lib/types.ts';

export const CLASS_LABELS: HealthStatus[] = ['Ideal', 'Moderate', 'Critical'];

export function classToIndex(label: HealthStatus): number {
  if (label === 'Ideal') return 0;
  if (label === 'Moderate') return 1;
  return 2;
}

export function indexToClass(idx: number): HealthStatus {
  if (idx === 0) return 'Ideal';
  if (idx === 1) return 'Moderate';
  return 'Critical';
}

/** Deterministic PRNG (Mulberry32) for reproducible training splits & ELM weights */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box-Muller standard normal sample */
export function randNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

export interface StandardScaler {
  means: number[];
  stds: number[];
}

export function fitScaler(X: number[][]): StandardScaler {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const means = new Array<number>(d).fill(0);
  const stds = new Array<number>(d).fill(1);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < d; j++) {
      means[j] += X[i][j];
    }
  }
  for (let j = 0; j < d; j++) {
    means[j] /= Math.max(1, n);
  }

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < d; j++) {
      const diff = X[i][j] - means[j];
      stds[j] += diff * diff;
    }
  }
  for (let j = 0; j < d; j++) {
    const v = Math.sqrt(stds[j] / Math.max(1, n));
    stds[j] = v < 1e-6 ? 1 : v;
  }

  return { means, stds };
}

export function transformMatrix(X: number[][], scaler: StandardScaler): number[][] {
  return X.map((row) => transformVector(row, scaler));
}

export function transformVector(x: number[], scaler: StandardScaler): number[] {
  return x.map((v, j) => (v - scaler.means[j]) / scaler.stds[j]);
}

export function softmax(logits: number[]): number[] {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    if (logits[i] > max) max = logits[i];
  }
  const exps = logits.map((v) => Math.exp(Math.max(-40, Math.min(40, v - max))));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => e / sum);
}

export function activate(x: number, kind: 'relu' | 'tanh' | 'sigmoid'): number {
  if (kind === 'relu') return x > 0 ? x : 0;
  if (kind === 'tanh') return Math.tanh(x);
  const clamped = Math.max(-35, Math.min(35, x));
  return 1 / (1 + Math.exp(-clamped));
}

export function activateDerivFromOutput(out: number, kind: 'relu' | 'tanh'): number {
  if (kind === 'relu') return out > 0 ? 1 : 0;
  return 1 - out * out;
}

export function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i] * b[i];
  }
  return s;
}

export function squaredDist(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return s;
}

/**
 * Solves linear system A * X = B where A is n x n symmetric positive-definite (ridge-regularized)
 * and B is n x k, using Gaussian elimination with partial pivoting.
 */
export function solveLinearSystem(A: number[][], B: number[][]): number[][] {
  const n = A.length;
  const k = B[0]?.length ?? 0;

  // Augmented matrix [A | B]
  const M: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    M[i] = new Array<number>(n + k);
    for (let j = 0; j < n; j++) M[i][j] = A[i][j];
    for (let j = 0; j < k; j++) M[i][n + j] = B[i][j];
  }

  for (let col = 0; col < n; col++) {
    // Partial pivoting
    let pivotRow = col;
    let pivotVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const cand = Math.abs(M[r][col]);
      if (cand > pivotVal) {
        pivotVal = cand;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const diag = Math.abs(M[col][col]) < 1e-10 ? 1e-10 : M[col][col];
    for (let j = col; j < n + k; j++) {
      M[col][j] /= diag;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j < n + k; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }

  const X: number[][] = new Array(n);
  for (let i = 0; i < n; i++) {
    X[i] = M[i].slice(n, n + k);
  }
  return X;
}

export interface ClassificationEvaluation {
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  rmse: number;
  mae: number;
  confusionMatrix: number[][];
}

export function evaluatePredictions(
  actualClasses: number[],
  actualScores: number[],
  predClasses: number[],
  predScores: number[]
): ClassificationEvaluation {
  const n = actualClasses.length;
  const cm: number[][] = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];

  let correct = 0;
  let sqErr = 0;
  let absErr = 0;

  for (let i = 0; i < n; i++) {
    const a = actualClasses[i];
    const p = predClasses[i];
    cm[a][p] += 1;
    if (a === p) correct += 1;
    const err = predScores[i] - actualScores[i];
    sqErr += err * err;
    absErr += Math.abs(err);
  }

  let macroPrecision = 0;
  let macroRecall = 0;
  let macroF1 = 0;
  let activeClasses = 0;

  for (let c = 0; c < 3; c++) {
    const tp = cm[c][c];
    const fp = cm[0][c] + cm[1][c] + cm[2][c] - tp;
    const fn = cm[c][0] + cm[c][1] + cm[c][2] - tp;
    if (tp + fn === 0 && tp + fp === 0) continue;
    activeClasses += 1;
    const prec = tp + fp > 0 ? tp / (tp + fp) : 0;
    const rec = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = prec + rec > 0 ? (2 * prec * rec) / (prec + rec) : 0;
    macroPrecision += prec;
    macroRecall += rec;
    macroF1 += f1;
  }

  const denom = Math.max(1, activeClasses);
  const safeN = Math.max(1, n);

  return {
    accuracy: Number(((correct / safeN) * 100).toFixed(2)),
    precision: Number(((macroPrecision / denom) * 100).toFixed(2)),
    recall: Number(((macroRecall / denom) * 100).toFixed(2)),
    f1Score: Number(((macroF1 / denom) * 100).toFixed(2)),
    rmse: Number(Math.sqrt(sqErr / safeN).toFixed(2)),
    mae: Number((absErr / safeN).toFixed(2)),
    confusionMatrix: cm,
  };
}

/**
 * Expected health score calibrated from class probabilities:
 * Ideal center ~87, Moderate center ~55, Critical center ~22
 */
export function probsToExpectedScore(probs: number[]): number {
  const raw = probs[0] * 88 + probs[1] * 55 + probs[2] * 22;
  return Math.max(0, Math.min(100, Number(raw.toFixed(1))));
}
