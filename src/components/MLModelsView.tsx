import React, { useEffect, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Loader2, Play, Upload } from 'lucide-react';
import { CROP_PROFILES, DEFAULT_HYPERPARAMS } from '../lib/hydroponics.ts';
import type { LiveSensorResponse } from '../lib/useHydroponics.ts';
import type {
  CropId,
  EnsemblePrediction,
  HyperparamsConfig,
  MLStatusResponse,
  ModelId,
} from '../lib/types.ts';
import { StatusText, Surface } from './ui/Surface.tsx';

interface MLModelsViewProps {
  crop: CropId;
  sensor: LiveSensorResponse | null;
  status: MLStatusResponse | null;
  loading: boolean;
  training: boolean;
  error: string | null;
  onTrain: (hp: HyperparamsConfig) => Promise<MLStatusResponse>;
  onTrainCsv: (csvText: string, hp: HyperparamsConfig) => Promise<MLStatusResponse>;
  onPredictWhatIf: (input: {
    temperature: number;
    humidity: number;
    ph: number;
    tds: number;
    waterLevel: number;
  }) => Promise<EnsemblePrediction>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const MODEL_ORDER: ModelId[] = ['svm', 'ann', 'elm'];

function ConfusionMatrix({
  title,
  matrix,
  labels,
}: {
  title: string;
  matrix: number[][];
  labels: string[];
}) {
  const maxVal = Math.max(1, ...matrix.flat());
  return (
    <div className="space-y-2.5">
      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</div>
      <div className="grid grid-cols-4 gap-1 text-[11px]">
        <div className="flex items-end justify-end pr-1.5 text-slate-400">Actual \ Pred</div>
        {labels.map((l) => (
          <div key={l} className="text-center font-medium text-slate-500 dark:text-slate-400 pb-1">
            {l}
          </div>
        ))}
        {matrix.map((row, rIdx) => (
          <React.Fragment key={rIdx}>
            <div className="flex items-center justify-end pr-2 font-medium text-slate-500 dark:text-slate-400">
              {labels[rIdx]}
            </div>
            {row.map((val, cIdx) => {
              const intensity = val / maxVal;
              const isDiag = rIdx === cIdx;
              const bgStyle = isDiag
                ? `rgba(16, 185, 129, ${0.14 + intensity * 0.62})`
                : val > 0
                  ? `rgba(244, 63, 94, ${0.12 + intensity * 0.45})`
                  : 'rgba(148, 163, 184, 0.08)';
              return (
                <div
                  key={`${rIdx}-${cIdx}`}
                  className="h-11 rounded-md flex items-center justify-center font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100"
                  style={{ backgroundColor: bgStyle }}
                >
                  {val}
                </div>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

export function MLModelsView({
  crop,
  sensor,
  status,
  loading,
  training,
  error,
  onTrain,
  onTrainCsv,
  onPredictWhatIf,
  onNotify,
}: MLModelsViewProps) {
  const profile = CROP_PROFILES[crop];
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [hp, setHp] = useState<HyperparamsConfig>(DEFAULT_HYPERPARAMS);
  const [simInput, setSimInput] = useState({
    temperature: profile.temperature.ideal,
    humidity: profile.humidity.ideal,
    ph: profile.ph.ideal,
    tds: profile.tds.ideal,
    waterLevel: 76,
  });
  const [simResult, setSimResult] = useState<EnsemblePrediction | null>(null);
  const [simLoading, setSimLoading] = useState(false);

  // Sync simulator baseline when crop changes
  useEffect(() => {
    setSimInput({
      temperature: sensor?.temperature ?? profile.temperature.ideal,
      humidity: sensor?.humidity ?? profile.humidity.ideal,
      ph: sensor?.ph ?? profile.ph.ideal,
      tds: sensor?.tds ?? profile.tds.ideal,
      waterLevel: sensor?.waterLevel ?? 76,
    });
    setSimResult(null);
  }, [crop, profile.humidity.ideal, profile.ph.ideal, profile.tds.ideal, profile.temperature.ideal]);

  // Debounced live What-If probe across SVM, ANN, and ELM
  useEffect(() => {
    const timer = window.setTimeout(async () => {
      try {
        setSimLoading(true);
        const res = await onPredictWhatIf(simInput);
        setSimResult(res);
      } catch {
        // Ignore transient errors while dragging sliders rapidly
      } finally {
        setSimLoading(false);
      }
    }, 160);
    return () => window.clearTimeout(timer);
  }, [simInput, onPredictWhatIf]);

  const handleTrain = async () => {
    try {
      const updated = await onTrain(hp);
      onNotify(
        `Retrained SVM (${updated.models.svm.accuracy}%), ANN (${updated.models.ann.accuracy}%), and ELM (${updated.models.elm.accuracy}%) for ${profile.name}.`,
        'success'
      );
      const res = await onPredictWhatIf(simInput);
      setSimResult(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Training failed.', 'error');
    }
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const updated = await onTrainCsv(text, hp);
      onNotify(
        `Trained SVM, ANN, and ELM on ${updated.totalSamples} custom CSV rows.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'CSV import failed.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const comparisonChartData = status
    ? [
        {
          metric: 'Accuracy',
          SVM: status.models.svm.accuracy,
          ANN: status.models.ann.accuracy,
          ELM: status.models.elm.accuracy,
        },
        {
          metric: 'Precision',
          SVM: status.models.svm.precision,
          ANN: status.models.ann.precision,
          ELM: status.models.elm.precision,
        },
        {
          metric: 'Recall',
          SVM: status.models.svm.recall,
          ANN: status.models.ann.recall,
          ELM: status.models.elm.recall,
        },
        {
          metric: 'Macro F1',
          SVM: status.models.svm.f1Score,
          ANN: status.models.ann.f1Score,
          ELM: status.models.elm.f1Score,
        },
      ]
    : [];

  return (
    <div className="space-y-6 panel-enter">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            SVM · ANN · ELM Model Studio
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Live training, hyperparameter tuning, confusion matrices, and decision-boundary probing for {profile.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt,text/csv,text/plain,application/vnd.ms-excel"
            className="hidden"
            onChange={handleCsvUpload}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={training}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11171B] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload CSV</span>
          </button>
          <a
            href={`/api/ml/dataset?crop=${encodeURIComponent(crop)}`}
            download
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11171B] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Dataset CSV</span>
          </a>
          <button
            type="button"
            onClick={handleTrain}
            disabled={training}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
          >
            {training ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            <span>{training ? 'Training...' : 'Train All Models'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* 3 Model Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {loading && !status
          ? Array.from({ length: 3 }).map((_, i) => (
              <Surface key={i} className="p-5 h-52 animate-pulse flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="h-4 w-40 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                </div>
                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="h-8 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-8 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-8 rounded bg-slate-200 dark:bg-slate-800" />
                </div>
              </Surface>
            ))
          : status &&
            MODEL_ORDER.map((id) => {
              const m = status.models[id];
              const isBest = status.bestModelId === id;
              return (
                <Surface key={id} className="p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-semibold text-slate-900 dark:text-slate-50">
                        {m.shortName} · {m.modelName}
                      </span>
                      {isBest && (
                        <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          ● Top F1
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {m.algorithmSummary}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Accuracy</div>
                      <div className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                        {m.accuracy.toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Macro F1</div>
                      <div className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                        {m.f1Score.toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Train Time</div>
                      <div className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white">
                        {m.trainingTimeMs.toFixed(1)}
                        <span className="text-[11px] font-normal text-slate-400 ml-0.5">ms</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <span>RMSE {m.rmse.toFixed(2)} · MAE {m.mae.toFixed(2)}</span>
                    <span>{m.extraStats[0]?.label}: {m.extraStats[0]?.value}</span>
                  </div>
                </Surface>
              );
            })}
      </div>

      {/* Recommended Model for Deployment / Final Project */}
      {status && (() => {
        const best = status.models[status.bestModelId];
        const fastest = MODEL_ORDER.reduce((a, b) =>
          status.models[a].trainingTimeMs <= status.models[b].trainingTimeMs ? a : b
        );
        const reasons: Record<ModelId, string> = {
          ann: 'Highest classification balance across Ideal, Moderate, and Critical states with strong continuous health-score accuracy (low RMSE). Best primary choice for final deployment.',
          svm: 'Top margin separation on this dataset with reliable generalization and low variance across small-to-medium sample sizes. Strong choice when compute is limited.',
          elm: 'Fastest closed-form training via Moore-Penrose pseudoinverse with competitive accuracy—ideal for rapid retraining or edge/embedded experimentation.',
        };
        return (
          <Surface className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 max-w-3xl">
              <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                ● Recommended primary model for {profile.name}
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {best.shortName} — {best.modelName}
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {reasons[status.bestModelId]}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-5 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-200 dark:border-slate-800 text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400">Accuracy</div>
                <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                  {best.accuracy.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Macro F1</div>
                <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                  {best.f1Score.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400">Fastest train</div>
                <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                  {fastest.toUpperCase()} ({status.models[fastest].trainingTimeMs.toFixed(0)}ms)
                </div>
              </div>
            </div>
          </Surface>
        );
      })()}

      {/* Interactive Hyperparameters + What-If Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Hyperparameter Controls */}
        <Surface className="lg:col-span-5 p-6 space-y-5">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Training Pipeline Configuration
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {status
                ? `${status.totalSamples} rows (${status.trainSamples} train / ${status.testSamples} test) · Source: ${status.datasetSource}`
                : 'Configure dataset and model hyperparameters.'}
            </p>
          </div>

          {/* Dataset settings */}
          <div className="grid grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400">Samples</span>
              <select
                value={hp.sampleCount}
                onChange={(e) => setHp({ ...hp, sampleCount: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              >
                {[300, 600, 900, 1200].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400">Test split</span>
              <select
                value={hp.testSplit}
                onChange={(e) => setHp({ ...hp, testSplit: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              >
                {[0.2, 0.25, 0.3, 0.35].map((v) => (
                  <option key={v} value={v}>
                    {Math.round(v * 100)}%
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 dark:text-slate-400">Noise</span>
              <select
                value={hp.noiseLevel}
                onChange={(e) => setHp({ ...hp, noiseLevel: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              >
                {[0.03, 0.08, 0.14, 0.2].map((v) => (
                  <option key={v} value={v}>
                    {Math.round(v * 100)}%
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* SVM params */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              SVM Hyperparameters
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Kernel</span>
                <select
                  value={hp.svm.kernel}
                  onChange={(e) =>
                    setHp({ ...hp, svm: { ...hp.svm, kernel: e.target.value as 'rbf' | 'linear' } })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs"
                >
                  <option value="rbf">RBF</option>
                  <option value="linear">Linear</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Box C</span>
                <input
                  type="number"
                  step="0.5"
                  min="0.2"
                  max="20"
                  value={hp.svm.C}
                  onChange={(e) => setHp({ ...hp, svm: { ...hp.svm, C: Number(e.target.value) } })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Gamma</span>
                <input
                  type="number"
                  step="0.05"
                  min="0.05"
                  max="2"
                  disabled={hp.svm.kernel === 'linear'}
                  value={hp.svm.gamma}
                  onChange={(e) =>
                    setHp({ ...hp, svm: { ...hp.svm, gamma: Number(e.target.value) } })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs tabular-nums disabled:opacity-40"
                />
              </label>
            </div>
          </div>

          {/* ANN params */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              ANN (MLP) Hyperparameters
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Units</span>
                <input
                  type="number"
                  min="8"
                  max="48"
                  step="4"
                  value={hp.ann.hiddenUnits}
                  onChange={(e) =>
                    setHp({ ...hp, ann: { ...hp.ann, hiddenUnits: Number(e.target.value) } })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Epochs</span>
                <input
                  type="number"
                  min="20"
                  max="160"
                  step="5"
                  value={hp.ann.epochs}
                  onChange={(e) =>
                    setHp({ ...hp, ann: { ...hp.ann, epochs: Number(e.target.value) } })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">LR</span>
                <input
                  type="number"
                  min="0.002"
                  max="0.08"
                  step="0.005"
                  value={hp.ann.learningRate}
                  onChange={(e) =>
                    setHp({ ...hp, ann: { ...hp.ann, learningRate: Number(e.target.value) } })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Act.</span>
                <select
                  value={hp.ann.activation}
                  onChange={(e) =>
                    setHp({
                      ...hp,
                      ann: { ...hp.ann, activation: e.target.value as 'relu' | 'tanh' },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs"
                >
                  <option value="tanh">Tanh</option>
                  <option value="relu">ReLU</option>
                </select>
              </label>
            </div>
          </div>

          {/* ELM params */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              ELM Hyperparameters
            </div>
            <div className="grid grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Neurons L</span>
                <input
                  type="number"
                  min="16"
                  max="120"
                  step="8"
                  value={hp.elm.hiddenNeurons}
                  onChange={(e) =>
                    setHp({ ...hp, elm: { ...hp.elm, hiddenNeurons: Number(e.target.value) } })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Activation</span>
                <select
                  value={hp.elm.activation}
                  onChange={(e) =>
                    setHp({
                      ...hp,
                      elm: {
                        ...hp.elm,
                        activation: e.target.value as 'sigmoid' | 'tanh' | 'relu',
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs"
                >
                  <option value="sigmoid">Sigmoid</option>
                  <option value="tanh">Tanh</option>
                  <option value="relu">ReLU</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Ridge λ</span>
                <input
                  type="number"
                  min="0.001"
                  max="5"
                  step="0.01"
                  value={hp.elm.regularization}
                  onChange={(e) =>
                    setHp({ ...hp, elm: { ...hp.elm, regularization: Number(e.target.value) } })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-2 font-mono text-xs tabular-nums"
                />
              </label>
            </div>
          </div>
        </Surface>

        {/* Interactive What-If Decision Boundary Simulator */}
        <Surface className="lg:col-span-7 p-6 space-y-5">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                What-If Prediction Simulator
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Drag environmental sliders to probe how SVM, ANN, and ELM respond simultaneously.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setSimInput({
                  temperature: profile.temperature.ideal,
                  humidity: profile.humidity.ideal,
                  ph: profile.ph.ideal,
                  tds: profile.tds.ideal,
                  waterLevel: 80,
                })
              }
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              Reset to ideal
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
            {[
              { key: 'temperature', label: 'Temperature', min: 10, max: 35, step: 0.5, unit: '°C' },
              { key: 'humidity', label: 'Humidity', min: 25, max: 95, step: 1, unit: '%' },
              { key: 'ph', label: 'pH Level', min: 4.2, max: 8.4, step: 0.05, unit: 'pH' },
              { key: 'tds', label: 'TDS Nutrients', min: 400, max: 2400, step: 25, unit: 'ppm' },
              { key: 'waterLevel', label: 'Water Level', min: 5, max: 100, step: 1, unit: '%' },
            ].map((ctrl) => {
              const val = simInput[ctrl.key as keyof typeof simInput];
              return (
                <label key={ctrl.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      {ctrl.label}
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {ctrl.key === 'ph' ? val.toFixed(2) : val} {ctrl.unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    value={val}
                    onChange={(e) =>
                      setSimInput((prev) => ({
                        ...prev,
                        [ctrl.key]: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </label>
              );
            })}
          </div>

          {/* Live Probability Breakdown */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Predicted class probabilities {simLoading ? '(updating...)' : ''}
              </span>
              {simResult && (
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Rule score: {simResult.ruleBasedScore} · Consensus: {simResult.consensusClass}
                </span>
              )}
            </div>

            {simResult && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {MODEL_ORDER.map((id) => {
                  const pred = simResult.models[id];
                  return (
                    <div
                      key={id}
                      className="rounded-lg bg-slate-50 dark:bg-slate-900/70 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          {id.toUpperCase()}
                        </span>
                        <StatusText status={pred.predictedClass} />
                      </div>
                      <div className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white">
                        {pred.predictedScore.toFixed(1)}
                        <span className="text-xs font-normal text-slate-400 ml-1">/100</span>
                      </div>
                      <div className="space-y-1.5 text-[11px]">
                        {(['Ideal', 'Moderate', 'Critical'] as const).map((cls) => (
                          <div key={cls} className="space-y-0.5">
                            <div className="flex justify-between font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              <span>{cls}</span>
                              <span>{pred.probabilities[cls].toFixed(0)}%</span>
                            </div>
                            <div className="h-1 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  cls === 'Ideal'
                                    ? 'bg-emerald-500'
                                    : cls === 'Moderate'
                                      ? 'bg-amber-500'
                                      : 'bg-rose-500'
                                }`}
                                style={{ width: `${pred.probabilities[cls]}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Surface>
      </div>

      {/* Benchmark Bar Chart + ANN Convergence Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Surface className="p-6">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Classification Metrics Comparison (%)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Hold-out test set evaluation across SVM, ANN, and ELM.
            </p>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                <XAxis dataKey="metric" tick={{ fontSize: 12, fill: '#94a3b8' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--chart-tooltip-bg)',
                    borderColor: 'var(--chart-tooltip-border)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: 'var(--chart-tooltip-fg)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="SVM" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ANN" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ELM" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface className="p-6">
          <div className="mb-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              ANN Training & Validation Loss
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cross-entropy loss convergence per epoch using Adam optimizer.
            </p>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={status?.annHistory ?? []} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                <XAxis dataKey="epoch" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--chart-tooltip-bg)',
                    borderColor: 'var(--chart-tooltip-border)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: 'var(--chart-tooltip-fg)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line type="monotone" dataKey="trainLoss" name="Train Loss" stroke="#10b981" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="valLoss" name="Val Loss" stroke="#38bdf8" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Surface>
      </div>

      {/* Confusion Matrices */}
      {status && (
        <Surface className="p-6">
          <div className="mb-5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Hold-Out Test Set Confusion Matrices
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Diagonal emerald cells indicate correct predictions across {status.testSamples} unseen samples.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {MODEL_ORDER.map((id) => (
              <ConfusionMatrix
                key={id}
                title={`${id.toUpperCase()} (${status.models[id].accuracy.toFixed(1)}%)`}
                matrix={status.models[id].confusionMatrix}
                labels={status.models[id].classLabels}
              />
            ))}
          </div>
        </Surface>
      )}
    </div>
  );
}
