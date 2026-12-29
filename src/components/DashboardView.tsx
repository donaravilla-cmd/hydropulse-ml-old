import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Pause, Play, RefreshCw } from 'lucide-react';
import { CROP_LIST, CROP_PROFILES, evaluateHealth } from '../lib/hydroponics.ts';
import type { TranslationStrings } from '../lib/i18n.ts';
import type { LiveSensorResponse } from '../lib/useHydroponics.ts';
import type {
  CropId,
  DeviceId,
  DeviceState,
  HealthStatus,
  SensorReading,
  TabId,
} from '../lib/types.ts';
import { SafeCropImage, StatusText, Surface } from './ui/Surface.tsx';

interface DashboardViewProps {
  crop: CropId;
  onSelectCrop: (crop: CropId) => void;
  sensor: LiveSensorResponse | null;
  recentBuffer: SensorReading[];
  loading: boolean;
  error: string | null;
  isPollingPaused: boolean;
  pollingIntervalMs: number;
  onTogglePolling: () => void;
  onRefresh: () => void;
  devices: DeviceState[];
  busyDevice: DeviceId | null;
  onToggleDevice: (id: DeviceId, status: 'on' | 'off') => void;
  onNavigate: (tab: TabId) => void;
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

function getStatusBarColor(status: HealthStatus): string {
  if (status === 'Ideal') return 'bg-emerald-500';
  if (status === 'Moderate') return 'bg-amber-500';
  return 'bg-rose-500';
}

function statusLabel(status: HealthStatus, t: TranslationStrings): string {
  if (status === 'Ideal') return t.statusIdeal;
  if (status === 'Moderate') return t.statusModerate;
  return t.statusCritical;
}

export function DashboardView({
  crop,
  onSelectCrop,
  sensor,
  recentBuffer,
  loading,
  error,
  isPollingPaused,
  pollingIntervalMs,
  onTogglePolling,
  onRefresh,
  devices,
  busyDevice,
  onToggleDevice,
  onNavigate,
  customThreshold,
  t,
}: DashboardViewProps) {
  const profile = CROP_PROFILES[crop];
  const evaluation = sensor ? evaluateHealth(sensor, crop, customThreshold) : null;

  const sparkData = recentBuffer.map((r, i) => ({
    idx: i,
    time: new Date(r.timestamp).toLocaleTimeString('en-US', {
      hour12: false,
      minute: '2-digit',
      second: '2-digit',
    }),
    temp: r.temperature,
    ph: r.ph,
    tds: r.tds,
  }));

  const metricLabelMap: Record<string, string> = {
    temperature: t.temperature,
    humidity: t.humidity,
    ph: t.phLevel,
    tds: t.tds,
    waterLevel: t.waterLevel,
  };

  return (
    <div className="space-y-6 panel-enter">
      {/* Top Crop Hero & Live Health Anchor */}
      <Surface className="overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left: Primary Info & Crop Selector */}
          <div className="lg:col-span-7 p-6 lg:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{t.cropLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{profile.scientificName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{profile.cycleDays}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onTogglePolling}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    {isPollingPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    <span>
                      {isPollingPaused ? t.paused : `${t.livePolling} (${pollingIntervalMs / 1000}s)`}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onRefresh}
                    aria-label="Refresh sensor readings"
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                    {profile.name} Monitoring Bay
                  </h1>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-xl">
                    {profile.description}
                  </p>
                </div>
              </div>

              {/* Segmented Crop Selector */}
              <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200/80 dark:border-slate-800">
                {CROP_LIST.map((item) => {
                  const active = item.id === crop;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectCrop(item.id)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {item.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Bottom Summary Metrics Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.healthScore}</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {evaluation ? evaluation.score : '--'}
                  </span>
                  <span className="font-mono text-xs text-slate-400">/ 100</span>
                </div>
                {evaluation && (
                  <StatusText
                    status={evaluation.status}
                    labelOverride={statusLabel(evaluation.status, t)}
                    className="mt-0.5"
                  />
                )}
              </div>

              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">ML Consensus</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {sensor ? sensor.mlPrediction.consensusScore.toFixed(0) : '--'}
                  </span>
                  <span className="font-mono text-xs text-slate-400">/ 100</span>
                </div>
                {sensor && (
                  <StatusText
                    status={sensor.mlPrediction.consensusClass}
                    labelOverride={`${statusLabel(sensor.mlPrediction.consensusClass, t)} · ${sensor.mlPrediction.agreementPercent}%`}
                    className="mt-0.5"
                  />
                )}
              </div>

              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.activeDevices}</div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
                    {devices.filter((d) => d.status === 'on').length}
                  </span>
                  <span className="font-mono text-xs text-slate-400">/ {devices.length}</span>
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {devices
                    .filter((d) => d.status === 'on')
                    .reduce((acc, d) => acc + d.powerWatts, 0)}{' '}
                  W draw
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('hardware')}
                className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-md"
              >
                <div className="text-xs text-slate-500 dark:text-slate-400 group-hover:text-emerald-500 transition-colors">
                  Input Source →
                </div>
                <div
                  className={`mt-1 text-base font-semibold capitalize ${
                    sensor?.source === 'hardware'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {sensor
                    ? sensor.source === 'hardware'
                      ? sensor.transport === 'usb-serial'
                        ? 'Arduino USB'
                        : sensor.transport === 'wifi-http'
                          ? 'ESP32 Wi-Fi'
                          : 'Hardware test'
                      : sensor.source
                    : '—'}
                </div>
                <div className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  {sensor
                    ? new Date(sensor.timestamp).toLocaleTimeString('en-US', {
                        hour12: false,
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })
                    : 'Waiting...'}
                </div>
              </button>
            </div>
          </div>

          {/* Right: Crisp Crop Photography */}
          <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-slate-900">
            <SafeCropImage
              src={profile.imageUrl}
              alt={`${profile.name} hydroponic channel`}
              className="h-full w-full object-cover lg:absolute lg:inset-0"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
            <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between text-white">
              <div>
                <div className="text-xs text-slate-200/90">{profile.stageLabel}</div>
                <div className="text-sm font-medium">
                  Ideal {profile.temperature.ideal}°C · {profile.ph.ideal.toFixed(1)} pH · {profile.tds.ideal} ppm
                </div>
              </div>
            </div>
          </div>
        </div>
      </Surface>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* 5 Live Sensor Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {loading && !evaluation
          ? Array.from({ length: 5 }).map((_, i) => (
              <Surface key={i} className="p-5 h-[168px] animate-pulse">
                <div className="h-3 w-20 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-4 h-8 w-24 rounded bg-slate-200 dark:bg-slate-800" />
                <div className="mt-6 h-2 w-full rounded bg-slate-200 dark:bg-slate-800" />
              </Surface>
            ))
          : evaluation?.breakdown.map((item) => {
              // Compute gauge position within expanded display window
              const span = item.key === 'waterLevel' ? 100 : Math.max(1, (item.max - item.min) * 1.8);
              const lowerBound = item.key === 'waterLevel' ? 0 : item.ideal - span / 2;
              const pct = Math.max(4, Math.min(96, ((item.value - lowerBound) / span) * 100));
              const idealMinPct = Math.max(0, Math.min(100, ((item.min - lowerBound) / span) * 100));
              const idealMaxPct = Math.max(0, Math.min(100, ((item.max - lowerBound) / span) * 100));

              return (
                <Surface key={item.key} className="p-5 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {metricLabelMap[item.key] ?? item.label}
                    </span>
                    <StatusText
                      status={item.status}
                      labelOverride={statusLabel(item.status, t)}
                    />
                  </div>

                  <div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-2xl font-semibold tabular-nums tracking-tight text-slate-900 dark:text-slate-50">
                        {item.key === 'ph'
                          ? item.value.toFixed(2)
                          : item.key === 'tds'
                            ? Math.round(item.value)
                            : item.value.toFixed(1)}
                      </span>
                      <span className="font-mono text-xs text-slate-400">{item.unit}</span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {t.idealRange}:{' '}
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {item.min}–{item.max}
                        {item.key === 'ph' ? '' : item.unit}
                      </span>
                    </div>
                  </div>

                  {/* Range Envelope Indicator */}
                  <div className="space-y-1.5">
                    <div className="relative h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="absolute top-0 bottom-0 bg-emerald-500/25 dark:bg-emerald-400/20"
                        style={{
                          left: `${idealMinPct}%`,
                          width: `${Math.max(4, idealMaxPct - idealMinPct)}%`,
                        }}
                      />
                      <div
                        className={`absolute top-0 bottom-0 w-2 -ml-1 rounded-full transition-all duration-300 ${getStatusBarColor(item.status)}`}
                        style={{ left: `${pct}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                      {item.deviationText}
                    </div>
                  </div>
                </Surface>
              );
            })}
      </div>

      {/* Bottom Split: ML Model Consensus (SVM / ANN / ELM) + Live Stream & Quick Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Live SVM / ANN / ELM Comparison */}
        <Surface className="lg:col-span-7 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Real-Time ML Predictions
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live inference across Support Vector Machine, Artificial Neural Network, and Extreme Learning Machine.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('models')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              <span>Open ML Studio</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 pr-3 font-medium">Model</th>
                  <th className="py-3 px-3 font-medium">Classification</th>
                  <th className="py-3 px-3 font-medium text-right">Score</th>
                  <th className="py-3 px-3 font-medium text-right">Confidence</th>
                  <th className="py-3 pl-3 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                {sensor
                  ? (['svm', 'ann', 'elm'] as const).map((id) => {
                      const m = sensor.mlPrediction.models[id];
                      return (
                        <tr key={id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                          <td className="py-3.5 pr-3">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {id.toUpperCase()}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {m.modelName}
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            <StatusText
                              status={m.predictedClass}
                              labelOverride={statusLabel(m.predictedClass, t)}
                            />
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                            {m.predictedScore.toFixed(1)}
                          </td>
                          <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {m.confidence.toFixed(1)}%
                          </td>
                          <td className="py-3.5 pl-3 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                            {m.latencyMs.toFixed(2)} ms
                          </td>
                        </tr>
                      );
                    })
                  : null}
              </tbody>
            </table>
          </div>

          {/* Rolling Live TDS / Temp Spark */}
          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
              <span>Live session temperature drift (°C)</span>
              <span className="font-mono tabular-nums">{sparkData.length} samples buffered</span>
            </div>
            <div className="h-[110px] w-full">
              {sparkData.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={sparkData} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <defs>
                      <linearGradient id="liveTempFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="time" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} />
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
                      dataKey="temp"
                      name="Temp (°C)"
                      stroke="#10b981"
                      strokeWidth={2}
                      fill="url(#liveTempFill)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-500">
                  Collecting initial live samples...
                </div>
              )}
            </div>
          </div>
        </Surface>

        {/* Quick Hardware Controls Panel */}
        <Surface className="lg:col-span-5 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  Hardware Actuators
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Toggles directly influence the live sensor simulation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('controls')}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
              >
                <span>All controls</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {devices.map((dev) => {
                const isOn = dev.status === 'on';
                const busy = busyDevice === dev.id;
                return (
                  <div key={dev.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {dev.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {dev.category} · {dev.powerWatts}W
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onToggleDevice(dev.id, isOn ? 'off' : 'on')}
                      className={`min-w-[68px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        isOn
                          ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                      } ${busy ? 'opacity-60' : ''}`}
                    >
                      {isOn ? 'ON' : 'OFF'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className="mt-4 w-full py-2.5 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            View Nutrient Analysis & 24h Charts
          </button>
        </Surface>
      </div>
    </div>
  );
}
