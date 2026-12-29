import { performance } from 'node:perf_hooks';
import {
  CROP_PROFILES,
  DEFAULT_HYPERPARAMS,
  evaluateHealth,
} from '../../src/lib/hydroponics.ts';
import type {
  CropId,
  EnsemblePrediction,
  HealthStatus,
  HyperparamsConfig,
  MLStatusResponse,
  ModelId,
  ModelMetrics,
  SingleModelPrediction,
} from '../../src/lib/types.ts';
import {
  CLASS_LABELS,
  classToIndex,
  createRng,
  evaluatePredictions,
  fitScaler,
  indexToClass,
  randNormal,
  type StandardScaler,
  transformMatrix,
  transformVector,
} from './math.ts';
import { ExtremeLearningMachine, MulticlassSVM, NeuralNetworkMLP } from './models.ts';

export interface DatasetRow {
  features: number[]; // [temperature, humidity, ph, tds, waterLevel]
  label: number; // 0: Ideal, 1: Moderate, 2: Critical
  score: number; // 0..100
}

interface TrainedCropArtifact {
  status: MLStatusResponse;
  scaler: StandardScaler;
  svm: MulticlassSVM;
  ann: NeuralNetworkMLP;
  elm: ExtremeLearningMachine;
  dataset: DatasetRow[];
}

const FEATURE_NAMES = ['Temperature', 'Humidity', 'pH Level', 'TDS', 'Water Level'];

export function generateCropDataset(
  cropId: CropId,
  count: number,
  noiseLevel: number,
  seed = 101
): DatasetRow[] {
  const profile = CROP_PROFILES[cropId];
  const rng = createRng(seed + cropId.length * 17);
  const rows: DatasetRow[] = [];

  for (let i = 0; i < count; i++) {
    // Mix balanced regimes so Ideal, Moderate, and Critical are all well-represented
    const regime = i % 3;
    let temp: number;
    let hum: number;
    let ph: number;
    let tds: number;
    let water: number;

    if (regime === 0) {
      // Ideal-centered cluster (0-2 minor drifts, score > 70)
      temp = profile.temperature.ideal + randNormal(rng) * 1.3;
      hum = profile.humidity.ideal + randNormal(rng) * 4.2;
      ph = profile.ph.ideal + randNormal(rng) * 0.14;
      tds = profile.tds.ideal + randNormal(rng) * 55;
      water = 68 + rng() * 30;
    } else if (regime === 1) {
      // Moderate drift: 1-2 parameters out of range or drifting beyond mild threshold (score 40-70)
      temp = profile.temperature.ideal + randNormal(rng) * 1.8;
      hum = profile.humidity.ideal + randNormal(rng) * 5.0;
      ph = profile.ph.ideal + randNormal(rng) * 0.18;
      tds = profile.tds.ideal + randNormal(rng) * 70;
      water = 48 + rng() * 44;

      // Pick 1 primary parameter excursion (-25) + optional secondary drift (-10/-25)
      const stressedParam = Math.floor(rng() * 4);
      const sign = rng() > 0.5 ? 1 : -1;
      if (stressedParam === 0) {
        temp = (sign > 0 ? profile.temperature.max : profile.temperature.min) + sign * (0.6 + rng() * 2.5);
      } else if (stressedParam === 1) {
        hum = (sign > 0 ? profile.humidity.max : profile.humidity.min) + sign * (2 + rng() * 8);
      } else if (stressedParam === 2) {
        ph = (sign > 0 ? profile.ph.max : profile.ph.min) + sign * (0.12 + rng() * 0.45);
      } else {
        tds = (sign > 0 ? profile.tds.max : profile.tds.min) + sign * (40 + rng() * 190);
      }

      if (rng() > 0.4) {
        const secondary = (stressedParam + 1 + Math.floor(rng() * 3)) % 4;
        const s2 = rng() > 0.5 ? 1 : -1;
        if (secondary === 0) temp = profile.temperature.ideal + s2 * (3.2 + rng() * 0.6);
        else if (secondary === 1) hum = profile.humidity.ideal + s2 * (10.5 + rng() * 2);
        else if (secondary === 2) ph = profile.ph.ideal + s2 * (0.34 + rng() * 0.1);
        else tds = profile.tds.ideal + s2 * (115 + rng() * 65);
      }
    } else {
      // Critical stress (3+ parameters out of range, score < 40)
      temp = (rng() > 0.5 ? profile.temperature.max + 1.5 + rng() * 4.5 : profile.temperature.min - 1.5 - rng() * 4.5);
      hum = (rng() > 0.5 ? profile.humidity.max + 4 + rng() * 14 : profile.humidity.min - 4 - rng() * 14);
      ph = (rng() > 0.5 ? profile.ph.max + 0.25 + rng() * 0.9 : profile.ph.min - 0.25 - rng() * 0.9);
      tds = (rng() > 0.5 ? profile.tds.max + 100 + rng() * 350 : profile.tds.min - 100 - rng() * 350);
      water = 8 + rng() * 45;
    }

    // Clamp physical bounds
    temp = Math.max(8, Math.min(38, Number(temp.toFixed(2))));
    hum = Math.max(20, Math.min(98, Number(hum.toFixed(2))));
    ph = Math.max(3.8, Math.min(8.8, Number(ph.toFixed(2))));
    tds = Math.max(300, Math.min(2600, Math.round(tds)));
    water = Math.max(5, Math.min(100, Number(water.toFixed(1))));

    const evalRes = evaluateHealth(
      { temperature: temp, humidity: hum, ph, tds, waterLevel: water },
      cropId
    );

    // Inject mild measurement/biological noise to test real generalization
    const noisyScore = Math.max(
      0,
      Math.min(100, evalRes.score + randNormal(rng) * noiseLevel * 65)
    );
    const labelStatus: HealthStatus =
      noisyScore < 40 ? 'Critical' : noisyScore <= 70 ? 'Moderate' : 'Ideal';

    rows.push({
      features: [temp, hum, ph, tds, water],
      label: classToIndex(labelStatus),
      score: Number(noisyScore.toFixed(1)),
    });
  }

  return rows;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseNumericCell(raw: string | undefined): number {
  if (!raw) return Number.NaN;
  const cleaned = raw
    .replace(/^["']|["']$/g, '')
    .replace(/(°c|°f|ppm|mg\/l|ms\/cm|ph|%|\s)/gi, '')
    .trim();
  if (!cleaned) return Number.NaN;
  return Number(cleaned);
}

function detectDelimiter(headerLine: string): string {
  const counts = [
    { d: ',', c: (headerLine.match(/,/g) ?? []).length },
    { d: ';', c: (headerLine.match(/;/g) ?? []).length },
    { d: '\t', c: (headerLine.match(/\t/g) ?? []).length },
  ].sort((a, b) => b.c - a.c);
  return counts[0].c > 0 ? counts[0].d : ',';
}

export function parseCsvDataset(csvText: string, cropId: CropId): DatasetRow[] {
  const profile = CROP_PROFILES[cropId];
  const normalizedText = csvText.replace(/^\uFEFF/, '');
  const lines = normalizedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 12) {
    throw new Error(
      `CSV only has ${lines.length} non-empty lines. Please include at least 12 sensor rows.`
    );
  }

  const delimiter = detectDelimiter(lines[0]);
  const firstCols = splitCsvLine(lines[0], delimiter);
  const numericInFirstRow = firstCols.filter((c) => Number.isFinite(parseNumericCell(c))).length;
  const hasHeader = numericInFirstRow < Math.max(2, Math.ceil(firstCols.length * 0.5));

  const header = hasHeader
    ? firstCols.map((h) => h.replace(/^["']|["']$/g, '').toLowerCase().trim())
    : [];

  const findHeader = (predicate: (h: string) => boolean): number =>
    hasHeader ? header.findIndex(predicate) : -1;

  // Careful matchers so "water_temp" maps to temperature, not waterLevel
  let iTemp = findHeader(
    (h) => (h.includes('temp') && !h.includes('room') && !h.includes('amb')) || h === 't'
  );
  if (iTemp < 0) iTemp = findHeader((h) => h.includes('temp') || h.includes('°c'));
  let iHum = findHeader((h) => h.includes('hum') || h === 'rh' || h.includes('moist'));
  let iPh = findHeader((h) => h === 'ph' || h.includes('ph_') || h.includes('_ph') || h.includes('ph ') || h.includes('acidity'));
  let iTds = findHeader((h) => h.includes('tds') || h.includes('ppm') || h.includes('nutrient') || h.includes('solids'));
  let iEc = findHeader((h) => h === 'ec' || h.includes('ec_') || h.includes('_ec') || h.includes('cond'));
  let iWater = findHeader(
    (h) =>
      (h.includes('water') && !h.includes('temp') && !h.includes('ph')) ||
      h.includes('level') ||
      h.includes('tank') ||
      h.includes('reservoir')
  );
  const iLabel = findHeader(
    (h) => h.includes('status') || h.includes('label') || h.includes('class') || h.includes('health_state') || h.includes('condition')
  );
  const iScore = findHeader((h) => h.includes('score') || h === 'health');

  // If headerless CSV (or none of the columns matched known names), fall back positionally
  const anyMatched = iTemp >= 0 || iHum >= 0 || iPh >= 0 || iTds >= 0 || iEc >= 0 || iWater >= 0;
  if (!anyMatched) {
    iTemp = 0;
    iHum = firstCols.length > 1 ? 1 : -1;
    iPh = firstCols.length > 2 ? 2 : -1;
    iTds = firstCols.length > 3 ? 3 : -1;
    iWater = firstCols.length > 4 ? 4 : -1;
  }

  // If TDS column is absent but EC column exists, use EC and convert mS/cm -> ppm
  const usingEcColumn = iTds < 0 && iEc >= 0;
  if (usingEcColumn) iTds = iEc;

  const startIdx = hasHeader ? 1 : 0;
  const rows: DatasetRow[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    if (cols.length < 2) continue;

    const rawTemp = iTemp >= 0 ? parseNumericCell(cols[iTemp]) : Number.NaN;
    const rawHum = iHum >= 0 ? parseNumericCell(cols[iHum]) : Number.NaN;
    const rawPh = iPh >= 0 ? parseNumericCell(cols[iPh]) : Number.NaN;
    const rawTds = iTds >= 0 ? parseNumericCell(cols[iTds]) : Number.NaN;
    const rawWater = iWater >= 0 ? parseNumericCell(cols[iWater]) : Number.NaN;

    // Require at least 2 valid numeric sensor fields per row; fill omitted optional columns with crop ideal
    const validCount = [rawTemp, rawHum, rawPh, rawTds, rawWater].filter((v) =>
      Number.isFinite(v)
    ).length;
    if (validCount < 2) continue;

    const temp = Number.isFinite(rawTemp) ? rawTemp : profile.temperature.ideal;
    const hum = Number.isFinite(rawHum) ? rawHum : profile.humidity.ideal;
    const ph = Number.isFinite(rawPh) ? rawPh : profile.ph.ideal;
    let tds = Number.isFinite(rawTds) ? rawTds : profile.tds.ideal;
    if (usingEcColumn || (Number.isFinite(rawTds) && rawTds > 0 && rawTds <= 12)) {
      tds = tds * 500;
    }
    const water = Number.isFinite(rawWater) ? rawWater : profile.waterLevel.ideal;

    let label: number;
    let score: number;

    const parsedScore = iScore >= 0 ? parseNumericCell(cols[iScore]) : Number.NaN;
    if (Number.isFinite(parsedScore)) {
      score = Math.max(0, Math.min(100, parsedScore));
      label = score < 40 ? 2 : score <= 70 ? 1 : 0;
    } else {
      const evalRes = evaluateHealth(
        { temperature: temp, humidity: hum, ph, tds, waterLevel: water },
        cropId
      );
      score = evalRes.score;
      label = classToIndex(evalRes.status);
    }

    if (iLabel >= 0 && cols[iLabel]) {
      const raw = cols[iLabel].replace(/^["']|["']$/g, '').toLowerCase().trim();
      if (raw.includes('ideal') || raw.includes('good') || raw.includes('healthy') || raw === '0') {
        label = 0;
      } else if (raw.includes('mod') || raw.includes('warn') || raw.includes('medium') || raw === '1') {
        label = 1;
      } else if (raw.includes('crit') || raw.includes('bad') || raw.includes('stress') || raw.includes('poor') || raw === '2') {
        label = 2;
      }
    }

    rows.push({
      features: [
        Math.max(-5, Math.min(60, temp)),
        Math.max(0, Math.min(100, hum)),
        Math.max(0, Math.min(14, ph)),
        Math.max(0, Math.min(5000, Math.round(tds))),
        Math.max(0, Math.min(100, water)),
      ],
      label,
      score,
    });
  }

  if (rows.length < 12) {
    const detected = hasHeader ? header.join(', ') : '(no header row detected)';
    throw new Error(
      `Only ${rows.length} valid rows found. Detected columns: ${detected}. Expected numeric columns like temperature, humidity, ph, tds, waterLevel.`
    );
  }

  // Evenly downsample huge CSV files (>2000 rows) so interactive SVM/ANN/ELM training stays fast
  const MAX_ROWS = 2000;
  if (rows.length > MAX_ROWS) {
    const step = rows.length / MAX_ROWS;
    const sampled: DatasetRow[] = [];
    for (let i = 0; i < MAX_ROWS; i++) {
      sampled.push(rows[Math.floor(i * step)]);
    }
    return sampled;
  }

  return rows;
}

class HydroMLPipeline {
  private artifacts: Partial<Record<CropId, TrainedCropArtifact>> = {};

  ensureTrained(crop: CropId): TrainedCropArtifact {
    const existing = this.artifacts[crop];
    if (existing) return existing;
    return this.train(crop, DEFAULT_HYPERPARAMS);
  }

  getStatus(crop: CropId): MLStatusResponse {
    return this.ensureTrained(crop).status;
  }

  getDatasetCsv(crop: CropId): string {
    const artifact = this.ensureTrained(crop);
    const header = 'temperature,humidity,ph,tds,waterLevel,healthScore,status';
    const body = artifact.dataset.map((row) => {
      const [t, h, p, d, w] = row.features;
      return `${t},${h},${p},${d},${w},${row.score},${indexToClass(row.label)}`;
    });
    return [header, ...body].join('\n');
  }

  train(
    crop: CropId,
    hyperparams: HyperparamsConfig,
    customRows?: DatasetRow[]
  ): TrainedCropArtifact {
    const datasetSource: 'synthetic' | 'custom-csv' = customRows ? 'custom-csv' : 'synthetic';
    const dataset =
      customRows ??
      generateCropDataset(crop, hyperparams.sampleCount, hyperparams.noiseLevel, Date.now() % 10000);

    // Deterministic stratified shuffle
    const rng = createRng(4242);
    const shuffled = [...dataset];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }

    const minTest = Math.min(4, Math.max(2, Math.floor(shuffled.length * 0.2)));
    const splitIdx = Math.max(
      minTest,
      Math.min(shuffled.length - minTest, Math.round(shuffled.length * (1 - hyperparams.testSplit)))
    );
    const trainRows = shuffled.slice(0, splitIdx);
    const testRows = shuffled.slice(splitIdx);

    const rawTrainX = trainRows.map((r) => r.features);
    const trainY = trainRows.map((r) => r.label);
    const trainScores = trainRows.map((r) => r.score);

    const rawTestX = testRows.map((r) => r.features);
    const testY = testRows.map((r) => r.label);
    const testScores = testRows.map((r) => r.score);

    const scaler = fitScaler(rawTrainX);
    const trainX = transformMatrix(rawTrainX, scaler);
    const testX = transformMatrix(rawTestX, scaler);

    const classDistribution = { Ideal: 0, Moderate: 0, Critical: 0 };
    for (const row of shuffled) {
      classDistribution[indexToClass(row.label)] += 1;
    }

    // 1. Train SVM
    const tSvm0 = performance.now();
    const svm = new MulticlassSVM(hyperparams.svm);
    svm.fit(trainX, trainY, 101);
    const svmTime = Math.max(0.4, Number((performance.now() - tSvm0).toFixed(2)));
    const svmPreds = testX.map((x) => svm.predictOne(x));
    const svmEval = evaluatePredictions(
      testY,
      testScores,
      svmPreds.map((p) => p.classIndex),
      svmPreds.map((p) => p.score)
    );

    // 2. Train ANN (MLP)
    const tAnn0 = performance.now();
    const ann = new NeuralNetworkMLP(5, hyperparams.ann);
    ann.fit(trainX, trainY, trainScores, testX, testY, 202);
    const annTime = Math.max(0.5, Number((performance.now() - tAnn0).toFixed(2)));
    const annPreds = testX.map((x) => ann.predictOne(x));
    const annEval = evaluatePredictions(
      testY,
      testScores,
      annPreds.map((p) => p.classIndex),
      annPreds.map((p) => p.score)
    );

    // 3. Train ELM
    const tElm0 = performance.now();
    const elm = new ExtremeLearningMachine(5, hyperparams.elm);
    elm.fit(trainX, trainY, trainScores, 303);
    const elmTime = Math.max(0.2, Number((performance.now() - tElm0).toFixed(2)));
    const elmPreds = testX.map((x) => elm.predictOne(x));
    const elmEval = evaluatePredictions(
      testY,
      testScores,
      elmPreds.map((p) => p.classIndex),
      elmPreds.map((p) => p.score)
    );

    const svmMetrics: ModelMetrics = {
      modelId: 'svm',
      modelName: 'Support Vector Machine',
      shortName: 'SVM',
      algorithmSummary: `One-vs-Rest ${hyperparams.svm.kernel.toUpperCase()} kernel SVM optimized via simplified SMO dual coordinate ascent with box constraint C=${hyperparams.svm.C}.`,
      ...svmEval,
      trainingTimeMs: svmTime,
      classLabels: CLASS_LABELS,
      hyperparamsLabel:
        hyperparams.svm.kernel === 'rbf'
          ? `RBF · C=${hyperparams.svm.C} · γ=${hyperparams.svm.gamma}`
          : `Linear · C=${hyperparams.svm.C}`,
      extraStats: [
        { label: 'Support vectors', value: `${svm.supportVectorCount}` },
        { label: 'Kernel', value: hyperparams.svm.kernel.toUpperCase() },
        { label: 'Decision scheme', value: 'One-vs-Rest (3)' },
      ],
    };

    const annMetrics: ModelMetrics = {
      modelId: 'ann',
      modelName: 'Artificial Neural Network',
      shortName: 'ANN',
      algorithmSummary: `2-hidden-layer MLP (${hyperparams.ann.hiddenUnits} → ${Math.max(6, Math.round(hyperparams.ann.hiddenUnits * 0.6))} units, ${hyperparams.ann.activation.toUpperCase()}) trained with backpropagation and Adam optimizer over ${hyperparams.ann.epochs} epochs.`,
      ...annEval,
      trainingTimeMs: annTime,
      classLabels: CLASS_LABELS,
      hyperparamsLabel: `MLP · ${hyperparams.ann.hiddenUnits}h · ${hyperparams.ann.epochs} ep · lr=${hyperparams.ann.learningRate}`,
      extraStats: [
        { label: 'Trainable weights', value: `${ann.totalParams}` },
        { label: 'Optimizer', value: 'Adam (L2=1e-4)' },
        { label: 'Activation', value: hyperparams.ann.activation.toUpperCase() },
      ],
    };

    const elmMetrics: ModelMetrics = {
      modelId: 'elm',
      modelName: 'Extreme Learning Machine',
      shortName: 'ELM',
      algorithmSummary: `Single-hidden-layer feedforward net (${hyperparams.elm.hiddenNeurons} random ${hyperparams.elm.activation} neurons) solved analytically via Ridge Moore-Penrose pseudoinverse (λ=${hyperparams.elm.regularization}).`,
      ...elmEval,
      trainingTimeMs: elmTime,
      classLabels: CLASS_LABELS,
      hyperparamsLabel: `SLFN · L=${hyperparams.elm.hiddenNeurons} · ${hyperparams.elm.activation} · λ=${hyperparams.elm.regularization}`,
      extraStats: [
        { label: 'Hidden neurons', value: `${hyperparams.elm.hiddenNeurons}` },
        { label: 'Solver', value: 'Ridge Pseudoinverse' },
        { label: 'Activation', value: hyperparams.elm.activation.toUpperCase() },
      ],
    };

    const ranked: Array<{ id: ModelId; score: number }> = (
      [
        { id: 'svm' as const, score: svmMetrics.f1Score * 0.6 + svmMetrics.accuracy * 0.4 },
        { id: 'ann' as const, score: annMetrics.f1Score * 0.6 + annMetrics.accuracy * 0.4 },
        { id: 'elm' as const, score: elmMetrics.f1Score * 0.6 + elmMetrics.accuracy * 0.4 },
      ]
    ).sort((a, b) => b.score - a.score);

    const status: MLStatusResponse = {
      crop,
      trainedAt: new Date().toISOString(),
      datasetSource,
      totalSamples: shuffled.length,
      trainSamples: trainRows.length,
      testSamples: testRows.length,
      classDistribution,
      hyperparams,
      models: {
        svm: svmMetrics,
        ann: annMetrics,
        elm: elmMetrics,
      },
      annHistory: ann.history,
      bestModelId: ranked[0].id,
    };

    const artifact: TrainedCropArtifact = {
      status,
      scaler,
      svm,
      ann,
      elm,
      dataset: shuffled,
    };
    this.artifacts[crop] = artifact;
    return artifact;
  }

  predict(
    crop: CropId,
    input: {
      temperature: number;
      humidity: number;
      ph: number;
      tds: number;
      waterLevel: number;
    }
  ): EnsemblePrediction {
    const artifact = this.ensureTrained(crop);
    const rawVec = [input.temperature, input.humidity, input.ph, input.tds, input.waterLevel];
    const scaled = transformVector(rawVec, artifact.scaler);

    const run = (
      id: ModelId,
      name: string,
      fn: (v: number[]) => { classIndex: number; probabilities: number[]; score: number }
    ): SingleModelPrediction => {
      const t0 = performance.now();
      const res = fn(scaled);
      const latencyMs = Number(Math.max(0.02, performance.now() - t0).toFixed(3));
      const probs = {
        Ideal: Number((res.probabilities[0] * 100).toFixed(1)),
        Moderate: Number((res.probabilities[1] * 100).toFixed(1)),
        Critical: Number((res.probabilities[2] * 100).toFixed(1)),
      };
      return {
        modelId: id,
        modelName: name,
        predictedClass: indexToClass(res.classIndex),
        predictedScore: res.score,
        confidence: Number((Math.max(...res.probabilities) * 100).toFixed(1)),
        probabilities: probs,
        latencyMs,
      };
    };

    const svmPred = run('svm', 'Support Vector Machine', (v) => artifact.svm.predictOne(v));
    const annPred = run('ann', 'Artificial Neural Network', (v) => artifact.ann.predictOne(v));
    const elmPred = run('elm', 'Extreme Learning Machine', (v) => artifact.elm.predictOne(v));

    const ruleEval = evaluateHealth(input, crop);

    // Majority consensus class (tie-broken by bestModelId)
    const votes: Record<HealthStatus, number> = { Ideal: 0, Moderate: 0, Critical: 0 };
    votes[svmPred.predictedClass] += 1;
    votes[annPred.predictedClass] += 1;
    votes[elmPred.predictedClass] += 1;

    const allPreds = { svm: svmPred, ann: annPred, elm: elmPred };
    let consensusClass: HealthStatus = allPreds[artifact.status.bestModelId].predictedClass;
    let maxVotes = votes[consensusClass];
    for (const label of CLASS_LABELS) {
      if (votes[label] > maxVotes) {
        maxVotes = votes[label];
        consensusClass = label;
      }
    }

    const consensusScore = Number(
      ((svmPred.predictedScore + annPred.predictedScore + elmPred.predictedScore) / 3).toFixed(1)
    );
    const agreementPercent = Math.round((maxVotes / 3) * 100);

    // Feature deviation influence explanation
    const profile = CROP_PROFILES[crop];
    const spans = [
      (profile.temperature.max - profile.temperature.min) / 2,
      (profile.humidity.max - profile.humidity.min) / 2,
      (profile.ph.max - profile.ph.min) / 2,
      (profile.tds.max - profile.tds.min) / 2,
      profile.waterLevel.ideal - profile.waterLevel.min,
    ];
    const ideals = [
      profile.temperature.ideal,
      profile.humidity.ideal,
      profile.ph.ideal,
      profile.tds.ideal,
      profile.waterLevel.ideal,
    ];
    const units = ['°C', '%', 'pH', 'ppm', '%'];

    const featureInfluences = FEATURE_NAMES.map((feature, idx) => {
      const diff = rawVec[idx] - ideals[idx];
      // For water level, only negative deviation below ideal is harmful
      const effectiveDiff = idx === 4 ? Math.min(0, diff) : diff;
      const norm = Number(Math.min(2.5, Math.abs(effectiveDiff) / Math.max(0.1, spans[idx])).toFixed(2));
      const impact: 'Positive' | 'Moderate' | 'Severe' =
        norm >= 1.05 ? 'Severe' : norm >= 0.55 ? 'Moderate' : 'Positive';
      const note =
        idx === 4 && diff >= 0
          ? 'Reserve tank level healthy'
          : `${diff >= 0 ? '+' : ''}${diff.toFixed(idx === 2 ? 2 : idx === 3 ? 0 : 1)} ${units[idx]} vs ideal (${ideals[idx]})`;
      return { feature, normalizedDeviation: norm, impact, note };
    });

    return {
      crop,
      timestamp: new Date().toISOString(),
      input,
      ruleBasedScore: ruleEval.score,
      ruleBasedStatus: ruleEval.status,
      models: allPreds,
      consensusClass,
      consensusScore,
      agreementPercent,
      featureInfluences,
    };
  }
}

export const mlPipeline = new HydroMLPipeline();
