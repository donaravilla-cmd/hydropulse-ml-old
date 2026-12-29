import { useEffect, useState } from 'react';
import { Download, RotateCcw, Save } from 'lucide-react';
import { CROP_LIST } from '../lib/hydroponics.ts';
import { LANGUAGE_OPTIONS, type TranslationStrings } from '../lib/i18n.ts';
import type { AppSettings, CropId, LanguageCode } from '../lib/types.ts';
import { Surface } from './ui/Surface.tsx';

interface SettingsViewProps {
  crop: CropId;
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onResetSystem: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  t: TranslationStrings;
}

export function SettingsView({
  crop,
  settings,
  onSave,
  onResetSystem,
  onNotify,
  t,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [thresholdCrop, setThresholdCrop] = useState<CropId>(crop);
  const [confirmReset, setConfirmReset] = useState(false);

  // Keep local appearance selection synced if toggled from the top header bar
  useEffect(() => {
    setDraft((prev) => (prev.theme === settings.theme ? prev : { ...prev, theme: settings.theme }));
  }, [settings.theme]);

  const applyThemeImmediately = (nextTheme: 'dark' | 'light') => {
    setDraft((prev) => ({ ...prev, theme: nextTheme }));
    onSave({ ...settings, theme: nextTheme });
  };

  const th = draft.customThresholds[thresholdCrop];

  const updateTh = (key: keyof typeof th, val: number) => {
    setDraft((prev) => ({
      ...prev,
      customThresholds: {
        ...prev.customThresholds,
        [thresholdCrop]: {
          ...prev.customThresholds[thresholdCrop],
          [key]: val,
        },
      },
    }));
  };

  const handleSave = () => {
    onSave(draft);
    onNotify('System settings saved locally.', 'success');
  };

  const handleExportJson = async () => {
    try {
      const res = await fetch(`/api/export?crop=${encodeURIComponent(crop)}`);
      if (!res.ok) throw new Error('Export request failed.');
      const payload = await res.json();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hydropulse-snapshot-${crop}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Exported full system snapshot JSON.', 'success');
    } catch {
      onNotify('Could not export system snapshot.', 'error');
    }
  };

  const handleConfirmReset = async () => {
    try {
      await onResetSystem();
      setConfirmReset(false);
      onNotify('Simulation sensors, logs, and default models reset.', 'success');
    } catch {
      onNotify('Failed to reset simulation state.', 'error');
    }
  };

  return (
    <div className="space-y-6 panel-enter">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            System Settings
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Configure facility metadata, polling cadence, crop thresholds, theme, language, and data exports.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{t.saveSettings}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* General & Polling */}
        <Surface className="lg:col-span-6 p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50 pb-3 border-b border-slate-200 dark:border-slate-800">
            General Configuration
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-300">System name</span>
              <input
                type="text"
                value={draft.systemName}
                onChange={(e) => setDraft({ ...draft, systemName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-300">Facility location</span>
              <input
                type="text"
                value={draft.location}
                onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-300">Sensor polling interval</span>
              <select
                value={draft.pollingIntervalMs}
                onChange={(e) => setDraft({ ...draft, pollingIntervalMs: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              >
                <option value={1000}>1 second (fast)</option>
                <option value={3000}>3 seconds (recommended)</option>
                <option value={5000}>5 seconds</option>
                <option value={10000}>10 seconds</option>
                <option value={0}>Paused</option>
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-300">{t.languageLabel}</span>
              <select
                value={draft.language}
                onChange={(e) => setDraft({ ...draft, language: e.target.value as LanguageCode })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-slate-800 dark:text-slate-200">Appearance</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Switch between obsidian dark theme and daylight view.
              </div>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => applyThemeImmediately('dark')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  settings.theme === 'dark'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {t.darkTheme}
              </button>
              <button
                type="button"
                onClick={() => applyThemeImmediately('light')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  settings.theme === 'light'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                {t.lightTheme}
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-800 dark:text-slate-200">In-app critical alerts</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Notify when health score falls below 40 or reservoir empties.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, notificationsEnabled: !draft.notificationsEnabled })}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                draft.notificationsEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {draft.notificationsEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>
        </Surface>

        {/* Auto-Lighting Schedule */}
        <Surface className="lg:col-span-6 p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Auto-Lighting Schedule
            </h2>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, autoLightingEnabled: !draft.autoLightingEnabled })}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                draft.autoLightingEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {draft.autoLightingEnabled ? 'Active' : 'Off'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-300">Lights ON time</span>
              <input
                type="time"
                value={draft.lightOnTime}
                onChange={(e) => setDraft({ ...draft, lightOnTime: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="space-y-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-300">Lights OFF time</span>
              <input
                type="time"
                value={draft.lightOffTime}
                onChange={(e) => setDraft({ ...draft, lightOffTime: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Future Integration Placeholders
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Store reference connection strings for external deployments. Telemetry and SVM/ANN/ELM training currently run directly on this app server.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-300">MongoDB connection string (optional)</span>
              <input
                type="text"
                placeholder="mongodb+srv://cluster.example.net/hydropulse"
                value={draft.mongoUriPlaceholder}
                onChange={(e) => setDraft({ ...draft, mongoUriPlaceholder: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-600 dark:text-slate-300">External telemetry webhook URL (optional)</span>
              <input
                type="text"
                placeholder="https://api.example.com/v1/hydroponics"
                value={draft.externalApiPlaceholder}
                onChange={(e) => setDraft({ ...draft, externalApiPlaceholder: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </label>
          </div>
        </Surface>
      </div>

      {/* Alert Threshold Customization */}
      <Surface className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Custom Alert Thresholds
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Override health-score evaluation bands for each crop profile.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
            {CROP_LIST.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setThresholdCrop(c.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  thresholdCrop === c.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 text-xs">
          {[
            { minKey: 'tempMin' as const, maxKey: 'tempMax' as const, label: 'Temperature (°C)', step: 0.5 },
            { minKey: 'humidityMin' as const, maxKey: 'humidityMax' as const, label: 'Humidity (%)', step: 1 },
            { minKey: 'phMin' as const, maxKey: 'phMax' as const, label: 'pH Range', step: 0.1 },
            { minKey: 'tdsMin' as const, maxKey: 'tdsMax' as const, label: 'TDS (ppm)', step: 50 },
          ].map((item) => (
            <div key={item.label} className="space-y-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-300">{item.label}</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step={item.step}
                  value={th[item.minKey]}
                  onChange={(e) => updateTh(item.minKey, Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 font-mono text-xs tabular-nums"
                />
                <span className="text-slate-400">–</span>
                <input
                  type="number"
                  step={item.step}
                  value={th[item.maxKey]}
                  onChange={(e) => updateTh(item.maxKey, Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 font-mono text-xs tabular-nums"
                />
              </div>
            </div>
          ))}
          <div className="space-y-1.5">
            <span className="font-medium text-slate-600 dark:text-slate-300">Min Water (%)</span>
            <input
              type="number"
              min="10"
              max="90"
              value={th.waterMin}
              onChange={(e) => updateTh('waterMin', Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 font-mono text-xs tabular-nums"
            />
          </div>
        </div>
      </Surface>

      {/* Data Export & Reset */}
      <Surface className="p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            {t.exportData} & Maintenance
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Download complete sensor history, actuator logs, and trained SVM/ANN/ELM evaluation snapshots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>
          <a
            href={`/api/ml/dataset?crop=${encodeURIComponent(crop)}`}
            download
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Dataset CSV</span>
          </a>

          {confirmReset ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleConfirmReset}
                className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
              >
                Confirm reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Simulation</span>
            </button>
          )}
        </div>
      </Surface>
    </div>
  );
}
