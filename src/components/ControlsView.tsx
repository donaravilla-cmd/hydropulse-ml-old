import React, { useEffect, useState } from 'react';
import { Droplets, Fan, Lightbulb, Power, Waves } from 'lucide-react';
import { CROP_PROFILES } from '../lib/hydroponics.ts';
import type { LiveSensorResponse } from '../lib/useHydroponics.ts';
import type {
  ControlLogEntry,
  CropId,
  DeviceId,
  DeviceState,
} from '../lib/types.ts';
import { StatusText, Surface } from './ui/Surface.tsx';

interface ControlsViewProps {
  crop: CropId;
  sensor: LiveSensorResponse | null;
  devices: DeviceState[];
  activeCount: number;
  logs: ControlLogEntry[];
  busyDevice: DeviceId | null;
  onToggleDevice: (id: DeviceId, status: 'on' | 'off') => Promise<void>;
  onManualSubmit: (payload: {
    temperature: number;
    humidity: number;
    ph: number;
    tds: number;
    waterLevel: number;
  }) => Promise<LiveSensorResponse>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

function DeviceIcon({ id }: { id: DeviceId }) {
  if (id === 'refill-motor') return <Droplets className="h-4 w-4" />;
  if (id === 'circulation-pump') return <Waves className="h-4 w-4" />;
  if (id === 'air-pump') return <Fan className="h-4 w-4" />;
  return <Lightbulb className="h-4 w-4" />;
}

export function ControlsView({
  crop,
  sensor,
  devices,
  activeCount,
  logs,
  busyDevice,
  onToggleDevice,
  onManualSubmit,
  onNotify,
}: ControlsViewProps) {
  const profile = CROP_PROFILES[crop];
  const [form, setForm] = useState({
    temperature: sensor?.temperature ?? profile.temperature.ideal,
    humidity: sensor?.humidity ?? profile.humidity.ideal,
    ph: sensor?.ph ?? profile.ph.ideal,
    tds: sensor?.tds ?? profile.tds.ideal,
    waterLevel: sensor?.waterLevel ?? 75,
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setForm({
      temperature: sensor?.temperature ?? profile.temperature.ideal,
      humidity: sensor?.humidity ?? profile.humidity.ideal,
      ph: sensor?.ph ?? profile.ph.ideal,
      tds: sensor?.tds ?? profile.tds.ideal,
      waterLevel: sensor?.waterLevel ?? 75,
    });
  }, [crop, profile.humidity.ideal, profile.ph.ideal, profile.tds.ideal, profile.temperature.ideal]);

  const handleToggle = async (dev: DeviceState) => {
    const next = dev.status === 'on' ? 'off' : 'on';
    try {
      await onToggleDevice(dev.id, next);
      onNotify(`${dev.name} turned ${next.toUpperCase()}.`, 'success');
    } catch {
      onNotify(`Could not toggle ${dev.name}.`, 'error');
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const updated = await onManualSubmit(form);
      onNotify(
        `Manual reading recorded · Consensus: ${updated.mlPrediction.consensusClass} (${updated.mlPrediction.consensusScore.toFixed(0)}/100).`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Manual update failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const totalWatts = devices
    .filter((d) => d.status === 'on')
    .reduce((acc, d) => acc + d.powerWatts, 0);

  return (
    <div className="space-y-6 panel-enter">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Remote Hardware Controls
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage pumps, aeration, and LED lighting with instant telemetry feedback and manual sensor calibration.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <span>
            Active: <strong className="text-slate-900 dark:text-white">{activeCount}/{devices.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Load: <strong className="text-slate-900 dark:text-white">{totalWatts} W</strong>
          </span>
        </div>
      </div>

      {/* 4 Device Control Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {devices.map((dev) => {
          const isOn = dev.status === 'on';
          const busy = busyDevice === dev.id;
          return (
            <Surface key={dev.id} className="p-5 flex flex-col justify-between gap-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 rounded-lg p-2.5 ${
                      isOn
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <DeviceIcon id={dev.id} />
                  </div>
                  <div>
                    <div className="text-base font-semibold text-slate-900 dark:text-slate-50">
                      {dev.name}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {dev.description}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>{isOn ? '● Running' : '○ Standby'}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{dev.powerWatts} W</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{dev.runtimeMinutes}m logged</span>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggle(dev)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isOn
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  } ${busy ? 'opacity-60' : ''}`}
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{isOn ? 'Turn Off' : 'Turn On'}</span>
                </button>
              </div>
            </Surface>
          );
        })}
      </div>

      {/* Split: Manual Sensor Data Entry + Safety & Best Practices */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Surface className="lg:col-span-7 p-6">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Manual Sensor Entry
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Inject calibrated probe readings to test nutrient alerts and instant SVM, ANN, and ELM re-classification (held for 45 seconds).
            </p>
          </div>

          <form onSubmit={handleManualSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">Temperature (°C)</span>
                <input
                  type="number"
                  step="0.1"
                  min="5"
                  max="45"
                  value={form.temperature}
                  onChange={(e) => setForm({ ...form, temperature: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">Humidity (%)</span>
                <input
                  type="number"
                  step="0.5"
                  min="10"
                  max="100"
                  value={form.humidity}
                  onChange={(e) => setForm({ ...form, humidity: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">pH Level</span>
                <input
                  type="number"
                  step="0.05"
                  min="3"
                  max="10"
                  value={form.ph}
                  onChange={(e) => setForm({ ...form, ph: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">TDS (ppm)</span>
                <input
                  type="number"
                  step="10"
                  min="100"
                  max="3500"
                  value={form.tds}
                  onChange={(e) => setForm({ ...form, tds: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">Water Level (%)</span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={form.waterLevel}
                  onChange={(e) => setForm({ ...form, waterLevel: Number(e.target.value) })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      temperature: profile.temperature.max + 5,
                      humidity: profile.humidity.min - 18,
                      ph: Number((profile.ph.max + 0.9).toFixed(2)),
                      tds: profile.tds.max + 420,
                      waterLevel: 18,
                    })
                  }
                  className="text-xs text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap"
                >
                  Simulate stress spike
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      temperature: profile.temperature.ideal,
                      humidity: profile.humidity.ideal,
                      ph: profile.ph.ideal,
                      tds: profile.tds.ideal,
                      waterLevel: 82,
                    })
                  }
                  className="text-xs text-slate-500 dark:text-slate-400 hover:underline whitespace-nowrap"
                >
                  Load {profile.name} ideal
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
              >
                {submitting ? 'Applying...' : 'Apply Reading'}
              </button>
            </div>
          </form>

          {sensor && (
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Latest classification ({sensor.source}):
              </span>
              <div className="flex items-center gap-4">
                <span>
                  Rule: <strong className="font-mono tabular-nums">{sensor.healthScore}</strong>
                </span>
                <StatusText status={sensor.mlPrediction.consensusClass} labelOverride={`ML ${sensor.mlPrediction.consensusClass}`} />
              </div>
            </div>
          )}
        </Surface>

        {/* Safety Warnings & Best Practices */}
        <Surface className="lg:col-span-5 p-6 space-y-4">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Safety Guidelines
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Recommended checks before operating physical relays or dosing acid/base buffers.
            </p>
          </div>
          <ul className="space-y-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong className="text-slate-900 dark:text-slate-100">Prevent pump dry-run.</strong> Never engage the circulation pump when reservoir fill drops below 25%; trigger the refill motor first.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">Dose incrementally.</strong> Allow at least 15 minutes of active circulation and aeration between pH UP/DOWN adjustments before re-reading probes.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">Maintain dissolved oxygen.</strong> Keep the air pump running continuously when solution temperature rises above 24 °C.
            </li>
            <li>
              <strong className="text-slate-900 dark:text-slate-100">Lighting photoperiod.</strong> Leafy greens thrive on 14–16 hours of LED exposure with a dark respiration window.
            </li>
          </ul>
        </Surface>
      </div>

      {/* Audit Log Table */}
      <Surface className="p-6">
        <div className="pb-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Control Audit Log
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Recent actuator transitions recorded by the backend API.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {logs.length} event{logs.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Device</th>
                <th className="py-2.5 px-4 font-medium">Action</th>
                <th className="py-2.5 pl-4 font-medium text-right">Origin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-500">
                    No hardware events logged yet.
                  </td>
                </tr>
              ) : (
                logs.slice(0, 14).map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(entry.timestamp).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                        hour12: false,
                      })}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {entry.deviceName}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`font-mono font-semibold ${
                          entry.status === 'on'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {entry.status === 'on' ? 'Switched ON' : 'Switched OFF'}
                      </span>
                    </td>
                    <td className="py-2.5 pl-4 text-right text-slate-500 dark:text-slate-400 capitalize">
                      {entry.source}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );
}
