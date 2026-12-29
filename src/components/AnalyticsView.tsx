import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import {
  CROP_PROFILES,
  evaluateHealth,
  generateRecommendations,
} from '../lib/hydroponics.ts';
import type { TranslationStrings } from '../lib/i18n.ts';
import { useHistoricalData, type LiveSensorResponse } from '../lib/useHydroponics.ts';
import type { CropId } from '../lib/types.ts';
import { PriorityText, StatusText, Surface } from './ui/Surface.tsx';

interface AnalyticsViewProps {
  crop: CropId;
  sensor: LiveSensorResponse | null;
  customThreshold: {
    tempMin: number;
    tempMax: number;
    humidityMin: number;
    humidityMax: number;
    phMin: number;
    phMax: number;
    tdsMin: number;
    tdsMax: number;
    waterMin: number;
  };
  t: TranslationStrings;
}

const HOUR_OPTIONS = [6, 12, 24, 48] as const;

export function AnalyticsView({ crop, sensor, customThreshold, t }: AnalyticsViewProps) {
  const [hours, setHours] = useState<number>(24);
  const { history, loading, error } = useHistoricalData(crop, hours);
  const profile = CROP_PROFILES[crop];

  const evaluation = sensor ? evaluateHealth(sensor, crop, customThreshold) : null;
  const recommendations = sensor ? generateRecommendations(sensor, crop) : [];

  const handleDownloadCsv = () => {
    if (history.length === 0) return;
    const header = 'timestamp,time,temperature_c,humidity_pct,ph,tds_ppm,water_level_pct,health_score';
    const rows = history.map(
      (h) => `${h.timestamp},${h.time},${h.temperature},${h.humidity},${h.ph},${h.tds},${h.waterLevel},${h.healthScore}`
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hydropulse-${crop}-${hours}h-history.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 panel-enter">
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {profile.name} Nutrient & Historical Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Actionable dosing guidance, rule-based health deductions, and multi-horizon sensor trends.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
            {HOUR_OPTIONS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setHours(h)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  hours === h
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {h}h
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={history.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11171B] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Top Split: Recommendations + Health Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Smart Nutrient Management Engine */}
        <Surface className="lg:col-span-7 p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {t.recommendations}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Evaluates live pH, TDS, reservoir fill, and climate against {profile.name} targets.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {recommendations.length} action{recommendations.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {recommendations.map((rec) => (
              <div key={rec.id} className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {rec.action}
                    </span>
                    <PriorityText priority={rec.priority} />
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {rec.detail}
                  </p>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0 sm:text-right">
                  Target: {rec.targetText}
                </div>
              </div>
            ))}
          </div>
        </Surface>

        {/* Growth Health Breakdown + ML Score Comparison */}
        <Surface className="lg:col-span-5 p-6">
          <div className="flex items-start justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Health Score Breakdown
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Base 100 minus range (−25) and drift (−10) penalties.
              </p>
            </div>
            {evaluation && (
              <div className="text-right">
                <div className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                  {evaluation.score}
                </div>
                <StatusText status={evaluation.status} />
              </div>
            )}
          </div>

          <div className="mt-4 space-y-3">
            {evaluation?.breakdown.map((b) => (
              <div key={b.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-200">{b.label}</span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {b.deduction > 0 ? `−${b.deduction} pts` : '0 pts'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      b.status === 'Ideal'
                        ? 'bg-emerald-500'
                        : b.status === 'Moderate'
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                    }`}
                    style={{ width: `${Math.max(12, 100 - b.deduction * 3.5)}%` }}
                  />
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {b.value} {b.unit} · {b.deviationText}
                </div>
              </div>
            ))}
          </div>

          {/* Model Comparison Footer */}
          {sensor && (
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-2 text-center">
              {(['svm', 'ann', 'elm'] as const).map((id) => (
                <div key={id} className="py-2 rounded-lg bg-slate-50 dark:bg-slate-900/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                    {id.toUpperCase()} Score
                  </div>
                  <div className="font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-white">
                    {sensor.mlPrediction.models[id].predictedScore.toFixed(0)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {/* Charts */}
      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Temperature & Humidity Composite */}
        <Surface className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Temperature & Humidity
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Past {hours} hours · Shaded band shows {profile.name} temp ideal ({profile.temperature.min}–{profile.temperature.max}°C)
              </p>
            </div>
          </div>

          <div className="h-[290px] w-full">
            {loading ? (
              <div className="h-full rounded-lg bg-slate-100 dark:bg-slate-900 animate-pulse" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} minTickGap={28} />
                  <YAxis yAxisId="temp" domain={[12, 34]} tick={{ fontSize: 11, fill: '#10b981' }} unit="°C" />
                  <YAxis yAxisId="hum" orientation="right" domain={[30, 95]} tick={{ fontSize: 11, fill: '#38bdf8' }} unit="%" />
                  <ReferenceArea
                    yAxisId="temp"
                    y1={profile.temperature.min}
                    y2={profile.temperature.max}
                    fill="#10b981"
                    fillOpacity={0.07}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--chart-tooltip-bg)',
                      borderColor: 'var(--chart-tooltip-border)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: 'var(--chart-tooltip-fg)',
                    }}
                  />
                  <Line
                    yAxisId="temp"
                    type="monotone"
                    dataKey="temperature"
                    name="Temperature (°C)"
                    stroke="#10b981"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    yAxisId="hum"
                    type="monotone"
                    dataKey="humidity"
                    name="Humidity (%)"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Surface>

        {/* pH & TDS Nutrient Levels */}
        <Surface className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                pH & TDS Nutrient Solution
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Past {hours} hours · Optimal pH {profile.ph.min}–{profile.ph.max} · TDS {profile.tds.min}–{profile.tds.max} ppm
              </p>
            </div>
          </div>

          <div className="h-[290px] w-full">
            {loading ? (
              <div className="h-full rounded-lg bg-slate-100 dark:bg-slate-900 animate-pulse" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} minTickGap={28} />
                  <YAxis yAxisId="ph" domain={[4.5, 8.0]} tick={{ fontSize: 11, fill: '#f59e0b' }} />
                  <YAxis yAxisId="tds" orientation="right" domain={[500, 2200]} tick={{ fontSize: 11, fill: '#14b8a6' }} />
                  <ReferenceArea
                    yAxisId="ph"
                    y1={profile.ph.min}
                    y2={profile.ph.max}
                    fill="#f59e0b"
                    fillOpacity={0.07}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--chart-tooltip-bg)',
                      borderColor: 'var(--chart-tooltip-border)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: 'var(--chart-tooltip-fg)',
                    }}
                  />
                  <Line
                    yAxisId="ph"
                    type="monotone"
                    dataKey="ph"
                    name="pH Level"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    yAxisId="tds"
                    type="monotone"
                    dataKey="tds"
                    name="TDS (ppm)"
                    stroke="#14b8a6"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </Surface>
      </div>

      {/* Health Score Trajectory */}
      <Surface className="p-6">
        <div className="mb-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Composite Health Score Trajectory
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tracked over the past {hours} hours across all sensor thresholds (Ideal &gt; 70, Moderate 40–70, Critical &lt; 40).
          </p>
        </div>
        <div className="h-[220px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="healthGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
              <XAxis dataKey="time" tick={{ fontSize: 11, fill: '#94a3b8' }} minTickGap={28} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--chart-tooltip-bg)',
                  borderColor: 'var(--chart-tooltip-border)',
                  borderRadius: '8px',
                  fontSize: '12px',
                  color: 'var(--chart-tooltip-fg)',
                }}
              />
              <Area
                type="monotone"
                dataKey="healthScore"
                name="Health Score"
                stroke="#10b981"
                strokeWidth={2}
                fill="url(#healthGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Surface>
    </div>
  );
}
