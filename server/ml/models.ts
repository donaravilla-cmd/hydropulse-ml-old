import type { EpochMetric, HyperparamsConfig } from '../../src/lib/types.ts';
import {
  activate,
  activateDerivFromOutput,
  createRng,
  dot,
  probsToExpectedScore,
  randNormal,
  softmax,
  solveLinearSystem,
  squaredDist,
} from './math.ts';

export interface PredictionOutput {
  classIndex: number;
  probabilities: number[];
  score: number;
}

/* ==========================================================================
   1. SUPPORT VECTOR MACHINE (Multiclass One-vs-Rest Kernel SVM via Dual Ascent)
   ========================================================================== */
interface BinarySVM {
  alphas: number[];
  bias: number;
  supportIndices: number[];
  yBin: number[];
}

export class MulticlassSVM {
  private kernel: 'rbf' | 'linear';
  private C: number;
  private gamma: number;
  private trainX: number[][] = [];
  private classifiers: BinarySVM[] = [];
  public supportVectorCount = 0;

  constructor(config: HyperparamsConfig['svm']) {
    this.kernel = config.kernel;
    this.C = config.C;
    this.gamma = config.gamma;
  }

  private kernelVal(a: number[], b: number[]): number {
    if (this.kernel === 'linear') {
      return dot(a, b);
    }
    return Math.exp(-this.gamma * squaredDist(a, b));
  }

  fit(X: number[][], y: number[], seed = 42): void {
    const rng = createRng(seed);
    // Keep up to 360 representative samples for responsive interactive kernel training
    const maxSvmSamples = 360;
    let indices = X.map((_, i) => i);
    if (indices.length > maxSvmSamples) {
      // Deterministic Fisher-Yates shuffle
      for (let i = indices.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = indices[i];
        indices[i] = indices[j];
        indices[j] = tmp;
      }
      indices = indices.slice(0, maxSvmSamples);
    }

    this.trainX = indices.map((idx) => X[idx]);
    const subY = indices.map((idx) => y[idx]);
    const n = this.trainX.length;

    // Precompute Gram matrix K (symmetric)
    const K: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    for (let i = 0; i < n; i++) {
      K[i][i] = this.kernel === 'linear' ? dot(this.trainX[i], this.trainX[i]) : 1.0;
      for (let j = i + 1; j < n; j++) {
        const kv = this.kernelVal(this.trainX[i], this.trainX[j]);
        K[i][j] = kv;
        K[j][i] = kv;
      }
    }

    const svSet = new Set<number>();
    this.classifiers = [];

    // One-vs-Rest binary SVM for each class [0: Ideal, 1: Moderate, 2: Critical]
    for (let c = 0; c < 3; c++) {
      const yBin = subY.map((label) => (label === c ? 1 : -1));
      const alphas = new Array<number>(n).fill(0);
      const grads = new Array<number>(n).fill(-1); // gradient of dual objective wrt alpha
      let bias = 0;

      // Simplified SMO with paired coordinate ascent (fast & deterministic)
      const passes = 18;
      const tol = 1e-3;
      for (let p = 0; p < passes; p++) {
        let changed = 0;
        for (let i = 0; i < n; i++) {
          let fI = bias;
          for (let k = 0; k < n; k++) {
            if (alphas[k] > 0) {
              fI += alphas[k] * yBin[k] * K[k][i];
            }
          }
          const eI = fI - yBin[i];

          if ((yBin[i] * eI < -tol && alphas[i] < this.C) || (yBin[i] * eI > tol && alphas[i] > 0)) {
            const j = (i + 1 + Math.floor(rng() * (n - 1))) % n;
            let fJ = bias;
            for (let k = 0; k < n; k++) {
              if (alphas[k] > 0) {
                fJ += alphas[k] * yBin[k] * K[k][j];
              }
            }
            const eJ = fJ - yBin[j];

            const aIOld = alphas[i];
            const aJOld = alphas[j];

            let L: number;
            let H: number;
            if (yBin[i] !== yBin[j]) {
              L = Math.max(0, aJOld - aIOld);
              H = Math.min(this.C, this.C + aJOld - aIOld);
            } else {
              L = Math.max(0, aIOld + aJOld - this.C);
              H = Math.min(this.C, aIOld + aJOld);
            }
            if (Math.abs(L - H) < 1e-6) continue;

            const eta = 2 * K[i][j] - K[i][i] - K[j][j];
            if (eta >= -1e-6) continue;

            let aJNew = aJOld - (yBin[j] * (eI - eJ)) / eta;
            if (aJNew > H) aJNew = H;
            else if (aJNew < L) aJNew = L;

            if (Math.abs(aJNew - aJOld) < 1e-5) continue;

            const aINew = aIOld + yBin[i] * yBin[j] * (aJOld - aJNew);
            alphas[i] = aINew;
            alphas[j] = aJNew;

            const dI = aINew - aIOld;
            const dJ = aJNew - aJOld;
            const b1 = bias - eI - yBin[i] * dI * K[i][i] - yBin[j] * dJ * K[i][j];
            const b2 = bias - eJ - yBin[i] * dI * K[i][j] - yBin[j] * dJ * K[j][j];

            if (aINew > 0 && aINew < this.C) bias = b1;
            else if (aJNew > 0 && aJNew < this.C) bias = b2;
            else bias = (b1 + b2) * 0.5;

            grads[i] = eI;
            grads[j] = eJ;
            changed += 1;
          }
        }
        if (changed === 0) break;
      }

      const supportIndices: number[] = [];
      for (let i = 0; i < n; i++) {
        if (alphas[i] > 1e-4) {
          supportIndices.push(i);
          svSet.add(i);
        }
      }

      this.classifiers.push({ alphas, bias, supportIndices, yBin });
    }

    this.supportVectorCount = svSet.size;
  }

  predictOne(x: number[]): PredictionOutput {
    const margins = this.classifiers.map((clf) => {
      let score = clf.bias;
      for (let idx = 0; idx < clf.supportIndices.length; idx++) {
        const svIdx = clf.supportIndices[idx];
        score += clf.alphas[svIdx] * clf.yBin[svIdx] * this.kernelVal(this.trainX[svIdx], x);
      }
      return score;
    });

    // Temperature-scaled softmax for calibrated class probabilities from SVM margins
    const temp = this.kernel === 'rbf' ? 1.8 : 1.4;
    const probs = softmax(margins.map((m) => m * temp));
    let bestClass = 0;
    if (probs[1] > probs[bestClass]) bestClass = 1;
    if (probs[2] > probs[bestClass]) bestClass = 2;

    return {
      classIndex: bestClass,
      probabilities: probs,
      score: probsToExpectedScore(probs),
    };
  }
}

/* ==========================================================================
   2. ARTIFICIAL NEURAL NETWORK (MLP with Backpropagation + Adam Optimizer)
   ========================================================================== */
export class NeuralNetworkMLP {
  private inputDim: number;
  private h1: number;
  private h2: number;
  private outputDim = 3;
  private activation: 'relu' | 'tanh';
  private epochs: number;
  private lr: number;

  private W1: number[][] = [];
  private b1: number[] = [];
  private W2: number[][] = [];
  private b2: number[] = [];
  private W3: number[][] = [];
  private b3: number[] = [];
  private WScore: number[] = [];
  private bScore = 0;

  public history: EpochMetric[] = [];
  public totalParams = 0;

  constructor(inputDim: number, config: HyperparamsConfig['ann']) {
    this.inputDim = inputDim;
    this.h1 = Math.max(6, Math.min(64, config.hiddenUnits));
    this.h2 = Math.max(6, Math.round(this.h1 * 0.6));
    this.activation = config.activation;
    this.epochs = Math.max(15, Math.min(200, config.epochs));
    this.lr = Math.max(0.001, Math.min(0.1, config.learningRate));
    this.totalParams =
      this.inputDim * this.h1 +
      this.h1 +
      this.h1 * this.h2 +
      this.h2 +
      this.h2 * this.outputDim +
      this.outputDim +
      this.h2 +
      1;
  }

  private initMatrix(rows: number, cols: number, scale: number, rng: () => number): number[][] {
    return Array.from({ length: rows }, () =>
      Array.from({ length: cols }, () => randNormal(rng) * scale)
    );
  }

  private forward(x: number[]) {
    const a1 = new Array<number>(this.h1);
    for (let j = 0; j < this.h1; j++) {
      let s = this.b1[j];
      for (let i = 0; i < this.inputDim; i++) s += x[i] * this.W1[i][j];
      a1[j] = activate(s, this.activation);
    }

    const a2 = new Array<number>(this.h2);
    for (let j = 0; j < this.h2; j++) {
      let s = this.b2[j];
      for (let i = 0; i < this.h1; i++) s += a1[i] * this.W2[i][j];
      a2[j] = activate(s, this.activation);
    }

    const logits = new Array<number>(this.outputDim);
    for (let k = 0; k < this.outputDim; k++) {
      let s = this.b3[k];
      for (let j = 0; j < this.h2; j++) s += a2[j] * this.W3[j][k];
      logits[k] = s;
    }

    const probs = softmax(logits);
    let scoreOut = this.bScore;
    for (let j = 0; j < this.h2; j++) scoreOut += a2[j] * this.WScore[j];
    const score = Math.max(0, Math.min(100, scoreOut * 100));

    return { a1, a2, probs, scoreOut, score };
  }

  fit(
    trainX: number[][],
    trainY: number[],
    trainScores: number[],
    valX: number[][],
    valY: number[],
    seed = 1337
  ): void {
    const rng = createRng(seed);
    const scale1 = Math.sqrt(2 / (this.inputDim + this.h1));
    const scale2 = Math.sqrt(2 / (this.h1 + this.h2));
    const scale3 = Math.sqrt(2 / (this.h2 + this.outputDim));

    this.W1 = this.initMatrix(this.inputDim, this.h1, scale1, rng);
    this.b1 = new Array<number>(this.h1).fill(0);
    this.W2 = this.initMatrix(this.h1, this.h2, scale2, rng);
    this.b2 = new Array<number>(this.h2).fill(0);
    this.W3 = this.initMatrix(this.h2, this.outputDim, scale3, rng);
    this.b3 = new Array<number>(this.outputDim).fill(0);
    this.WScore = Array.from({ length: this.h2 }, () => randNormal(rng) * 0.1);
    this.bScore = 0.6;

    // Adam moment buffers
    const zeroMat = (r: number, c: number) => Array.from({ length: r }, () => new Array<number>(c).fill(0));
    const mW1 = zeroMat(this.inputDim, this.h1), vW1 = zeroMat(this.inputDim, this.h1);
    const mb1 = new Array<number>(this.h1).fill(0), vb1 = new Array<number>(this.h1).fill(0);
    const mW2 = zeroMat(this.h1, this.h2), vW2 = zeroMat(this.h1, this.h2);
    const mb2 = new Array<number>(this.h2).fill(0), vb2 = new Array<number>(this.h2).fill(0);
    const mW3 = zeroMat(this.h2, this.outputDim), vW3 = zeroMat(this.h2, this.outputDim);
    const mb3 = new Array<number>(this.outputDim).fill(0), vb3 = new Array<number>(this.outputDim).fill(0);
    const mWS = new Array<number>(this.h2).fill(0), vWS = new Array<number>(this.h2).fill(0);
    let mbS = 0, vbS = 0;

    const beta1 = 0.9;
    const beta2 = 0.999;
    const eps = 1e-8;
    const l2 = 1e-4;
    let step = 0;
    const batchSize = 32;
    const order = trainX.map((_, i) => i);
    this.history = [];

    const evalSplit = (X: number[][], Y: number[]) => {
      let loss = 0;
      let correct = 0;
      for (let i = 0; i < X.length; i++) {
        const out = this.forward(X[i]);
        loss -= Math.log(Math.max(1e-7, out.probs[Y[i]]));
        let pred = 0;
        if (out.probs[1] > out.probs[pred]) pred = 1;
        if (out.probs[2] > out.probs[pred]) pred = 2;
        if (pred === Y[i]) correct += 1;
      }
      const denom = Math.max(1, X.length);
      return {
        loss: Number((loss / denom).toFixed(4)),
        acc: Number(((correct / denom) * 100).toFixed(2)),
      };
    };

    for (let ep = 1; ep <= this.epochs; ep++) {
      // Shuffle indices
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = order[i];
        order[i] = order[j];
        order[j] = tmp;
      }

      for (let start = 0; start < order.length; start += batchSize) {
        const end = Math.min(order.length, start + batchSize);
        const bs = end - start;
        step += 1;

        const gW1 = zeroMat(this.inputDim, this.h1);
        const gb1 = new Array<number>(this.h1).fill(0);
        const gW2 = zeroMat(this.h1, this.h2);
        const gb2 = new Array<number>(this.h2).fill(0);
        const gW3 = zeroMat(this.h2, this.outputDim);
        const gb3 = new Array<number>(this.outputDim).fill(0);
        const gWS = new Array<number>(this.h2).fill(0);
        let gbS = 0;

        for (let idxPos = start; idxPos < end; idxPos++) {
          const idx = order[idxPos];
          const x = trainX[idx];
          const y = trainY[idx];
          const yScoreNorm = trainScores[idx] / 100;

          const { a1, a2, probs, scoreOut } = this.forward(x);

          // Cross-entropy gradient wrt logits
          const dLogit = [probs[0], probs[1], probs[2]];
          dLogit[y] -= 1;

          // Regression head MSE gradient (scaled gently)
          const dScore = (scoreOut - yScoreNorm) * 0.35;
          gbS += dScore;
          for (let j = 0; j < this.h2; j++) {
            gWS[j] += dScore * a2[j];
          }

          // Output layer gradients
          const dA2 = new Array<number>(this.h2).fill(0);
          for (let k = 0; k < this.outputDim; k++) {
            gb3[k] += dLogit[k];
            for (let j = 0; j < this.h2; j++) {
              gW3[j][k] += a2[j] * dLogit[k];
              dA2[j] += dLogit[k] * this.W3[j][k];
            }
          }
          for (let j = 0; j < this.h2; j++) {
            dA2[j] += dScore * this.WScore[j];
          }

          // Layer 2 backprop
          const dZ2 = new Array<number>(this.h2);
          for (let j = 0; j < this.h2; j++) {
            dZ2[j] = dA2[j] * activateDerivFromOutput(a2[j], this.activation);
            gb2[j] += dZ2[j];
          }

          const dA1 = new Array<number>(this.h1).fill(0);
          for (let i = 0; i < this.h1; i++) {
            for (let j = 0; j < this.h2; j++) {
              gW2[i][j] += a1[i] * dZ2[j];
              dA1[i] += dZ2[j] * this.W2[i][j];
            }
          }

          // Layer 1 backprop
          for (let j = 0; j < this.h1; j++) {
            const dZ1 = dA1[j] * activateDerivFromOutput(a1[j], this.activation);
            gb1[j] += dZ1;
            for (let i = 0; i < this.inputDim; i++) {
              gW1[i][j] += x[i] * dZ1;
            }
          }
        }

        const bc1 = 1 - Math.pow(beta1, step);
        const bc2 = 1 - Math.pow(beta2, step);
        const invBs = 1 / bs;

        const updateMat = (W: number[][], G: number[][], M: number[][], V: number[][]) => {
          for (let i = 0; i < W.length; i++) {
            for (let j = 0; j < W[0].length; j++) {
              const g = G[i][j] * invBs + l2 * W[i][j];
              M[i][j] = beta1 * M[i][j] + (1 - beta1) * g;
              V[i][j] = beta2 * V[i][j] + (1 - beta2) * g * g;
              const mHat = M[i][j] / bc1;
              const vHat = V[i][j] / bc2;
              W[i][j] -= (this.lr * mHat) / (Math.sqrt(vHat) + eps);
            }
          }
        };

        const updateVec = (b: number[], gVec: number[], mVec: number[], vVec: number[]) => {
          for (let i = 0; i < b.length; i++) {
            const g = gVec[i] * invBs;
            mVec[i] = beta1 * mVec[i] + (1 - beta1) * g;
            vVec[i] = beta2 * vVec[i] + (1 - beta2) * g * g;
            const mHat = mVec[i] / bc1;
            const vHat = vVec[i] / bc2;
            b[i] -= (this.lr * mHat) / (Math.sqrt(vHat) + eps);
          }
        };

        updateMat(this.W1, gW1, mW1, vW1);
        updateVec(this.b1, gb1, mb1, vb1);
        updateMat(this.W2, gW2, mW2, vW2);
        updateVec(this.b2, gb2, mb2, vb2);
        updateMat(this.W3, gW3, mW3, vW3);
        updateVec(this.b3, gb3, mb3, vb3);
        updateVec(this.WScore, gWS, mWS, vWS);

        const gbs = gbS * invBs;
        mbS = beta1 * mbS + (1 - beta1) * gbs;
        vbS = beta2 * vbS + (1 - beta2) * gbs * gbs;
        this.bScore -= (this.lr * (mbS / bc1)) / (Math.sqrt(vbS / bc2) + eps);
      }

      // Record curve points (every epoch when <=60, else every 2 epochs + final)
      const stride = this.epochs <= 50 ? 1 : 2;
      if (ep === 1 || ep % stride === 0 || ep === this.epochs) {
        const tr = evalSplit(trainX, trainY);
        const va = evalSplit(valX, valY);
        this.history.push({
          epoch: ep,
          trainLoss: tr.loss,
          valLoss: va.loss,
          trainAcc: tr.acc,
          valAcc: va.acc,
        });
      }
    }
  }

  predictOne(x: number[]): PredictionOutput {
    const { probs, score } = this.forward(x);
    let bestClass = 0;
    if (probs[1] > probs[bestClass]) bestClass = 1;
    if (probs[2] > probs[bestClass]) bestClass = 2;

    return {
      classIndex: bestClass,
      probabilities: probs,
      score: Number(score.toFixed(1)),
    };
  }
}

/* ==========================================================================
   3. EXTREME LEARNING MACHINE (SLFN + Closed-Form Ridge Pseudoinverse β)
   ========================================================================== */
export class ExtremeLearningMachine {
  private inputDim: number;
  private hiddenNeurons: number;
  private activation: 'sigmoid' | 'tanh' | 'relu';
  private lambda: number;

  private inputWeights: number[][] = []; // L x d
  private biases: number[] = []; // L
  private beta: number[][] = []; // L x 4 (3 class logits + 1 continuous score target)

  constructor(inputDim: number, config: HyperparamsConfig['elm']) {
    this.inputDim = inputDim;
    this.hiddenNeurons = Math.max(12, Math.min(140, config.hiddenNeurons));
    this.activation = config.activation;
    this.lambda = Math.max(1e-4, Math.min(10, config.regularization));
  }

  private hiddenRow(x: number[]): number[] {
    const h = new Array<number>(this.hiddenNeurons);
    for (let j = 0; j < this.hiddenNeurons; j++) {
      let s = this.biases[j];
      const w = this.inputWeights[j];
      for (let i = 0; i < this.inputDim; i++) {
        s += w[i] * x[i];
      }
      h[j] = activate(s, this.activation);
    }
    return h;
  }

  fit(trainX: number[][], trainY: number[], trainScores: number[], seed = 2026): void {
    const rng = createRng(seed);
    const L = this.hiddenNeurons;
    const N = trainX.length;

    // 1. Randomly assign input weights & hidden biases (never updated by backprop!)
    this.inputWeights = Array.from({ length: L }, () =>
      Array.from({ length: this.inputDim }, () => (rng() * 2 - 1) * 1.15)
    );
    this.biases = Array.from({ length: L }, () => (rng() * 2 - 1) * 0.9);

    // 2. Compute hidden layer output matrix H (N x L)
    const H: number[][] = new Array(N);
    for (let i = 0; i < N; i++) {
      H[i] = this.hiddenRow(trainX[i]);
    }

    // 3. Build target matrix T (N x 4): 3 one-hot class columns + 1 scaled score [0..1]
    const T: number[][] = Array.from({ length: N }, (_, i) => {
      const row = [0, 0, 0, trainScores[i] / 100];
      row[trainY[i]] = 1;
      return row;
    });

    // 4. Form Ridge-regularized normal equations: (H^T H + λI) * β = H^T T
    const HtH: number[][] = Array.from({ length: L }, () => new Array<number>(L).fill(0));
    const HtT: number[][] = Array.from({ length: L }, () => new Array<number>(4).fill(0));

    for (let n = 0; n < N; n++) {
      const hn = H[n];
      const tn = T[n];
      for (let i = 0; i < L; i++) {
        const hi = hn[i];
        HtT[i][0] += hi * tn[0];
        HtT[i][1] += hi * tn[1];
        HtT[i][2] += hi * tn[2];
        HtT[i][3] += hi * tn[3];
        for (let j = i; j < L; j++) {
          HtH[i][j] += hi * hn[j];
        }
      }
    }

    for (let i = 0; i < L; i++) {
      HtH[i][i] += this.lambda;
      for (let j = i + 1; j < L; j++) {
        HtH[j][i] = HtH[i][j];
      }
    }

    // 5. Solve closed-form analytical output weights β
    this.beta = solveLinearSystem(HtH, HtT);
  }

  predictOne(x: number[]): PredictionOutput {
    const h = this.hiddenRow(x);
    const out = [0, 0, 0, 0];
    for (let j = 0; j < this.hiddenNeurons; j++) {
      const hj = h[j];
      const bj = this.beta[j];
      out[0] += hj * bj[0];
      out[1] += hj * bj[1];
      out[2] += hj * bj[2];
      out[3] += hj * bj[3];
    }

    // Convert linear ridge outputs into crisp calibrated probabilities
    const probs = softmax([out[0] * 3.4, out[1] * 3.4, out[2] * 3.4]);
    let bestClass = 0;
    if (probs[1] > probs[bestClass]) bestClass = 1;
    if (probs[2] > probs[bestClass]) bestClass = 2;

    const regScore = Math.max(0, Math.min(100, out[3] * 100));

    return {
      classIndex: bestClass,
      probabilities: probs,
      score: Number(regScore.toFixed(1)),
    };
  }
}
