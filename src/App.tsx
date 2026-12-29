import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  Cpu,
  Download,
  Menu,
  Moon,
  Settings,
  Sliders,
  Sun,
  X,
} from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { ControlsView } from './components/ControlsView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { HardwareView } from './components/HardwareView.tsx';
import { MLModelsView } from './components/MLModelsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SafeCropImage } from './components/ui/Surface.tsx';
import { FACILITY_BANNER_URL } from './lib/hydroponics.ts';
import { TRANSLATIONS } from './lib/i18n.ts';
import type { CropId, DeviceId, TabId } from './lib/types.ts';
import {
  useControls,
  useHardwareBridge,
  useMLModels,
  useSensorData,
  useSettings,
} from './lib/useHydroponics.ts';

interface ToastState {
  message: string;
  tone: 'success' | 'error';
}

const NAV_ITEMS: Array<{ id: TabId; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', icon: Activity },
  { id: 'analytics', icon: BarChart3 },
  { id: 'models', icon: BrainCircuit },
  { id: 'controls', icon: Sliders },
  { id: 'hardware', icon: Cpu },
  { id: 'settings', icon: Settings },
];

export default function App() {
  const [tab, setTab] = useState<TabId>('dashboard');
  const [crop, setCrop] = useState<CropId>('lettuce');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pollingPaused, setPollingPaused] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const { settings, updateSettings } = useSettings();
  const effectiveInterval = pollingPaused ? 0 : settings.pollingIntervalMs;
  const t = TRANSLATIONS[settings.language];

  const {
    data: sensor,
    recentBuffer,
    loading: sensorLoading,
    error: sensorError,
    refresh: refreshSensors,
    submitManualReading,
  } = useSensorData(crop, effectiveInterval);

  const {
    devices,
    activeCount,
    logs,
    busyDevice,
    toggleDevice,
    refresh: refreshControls,
  } = useControls();

  const {
    status: mlStatus,
    loading: mlLoading,
    training: mlTraining,
    error: mlError,
    trainModels,
    trainFromCsv,
    predictWhatIf,
    refresh: refreshML,
  } = useMLModels(crop);

  const notify = useCallback((message: string, tone: 'success' | 'error' = 'success') => {
    setToast({ message, tone });
  }, []);

  const hardware = useHardwareBridge(crop, refreshSensors, notify);

  const handleToggleDevice = useCallback(
    async (device: DeviceId, status: 'on' | 'off') => {
      await toggleDevice(device, status);
      if (hardware.serialConnected) {
        await hardware.sendSerialRelayCommand(device, status);
      }
    },
    [hardware, toggleDevice]
  );

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const handleResetSystem = async () => {
    const res = await fetch('/api/reset', { method: 'POST' });
    if (!res.ok) throw new Error('Reset failed');
    await Promise.all([refreshSensors(), refreshControls(), refreshML(), hardware.refresh()]);
  };

  const navigate = (next: TabId) => {
    setTab(next);
    setMobileMenuOpen(false);
  };

  const activeNavLabel = t.nav[tab];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B0F12] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0E1317]">
        <div className="h-16 px-6 flex items-center border-b border-slate-200 dark:border-slate-800/80">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            HydroPulse ML
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map(({ id, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t.nav[id]}</span>
              </button>
            );
          })}
        </nav>

        {/* Subtle Facility Visual Footer in Sidebar */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800/80 space-y-3">
          <div className="relative h-24 rounded-lg overflow-hidden bg-slate-900">
            <SafeCropImage
              src={FACILITY_BANNER_URL}
              alt="Indoor hydroponic research facility"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
            <div className="absolute bottom-2 left-2.5 right-2.5 text-white">
              <div className="text-[11px] font-semibold truncate">{settings.systemName}</div>
              <div className="text-[10px] text-slate-300 truncate">{settings.location}</div>
            </div>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between px-0.5">
            <span>SVM · ANN · ELM</span>
            <span className="font-mono tabular-nums capitalize">{crop}</span>
          </div>
          <a
            href={`/api/presentation/pptx?crop=${encodeURIComponent(crop)}`}
            download={`HydroPulse-ML-Presentation-${crop}.pptx`}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
            <span>Download PPT (.pptx)</span>
          </a>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-[#0E1317] h-full flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-display text-lg font-bold tracking-tight">HydroPulse ML</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {NAV_ITEMS.map(({ id, icon: Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-600/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{t.nav[id]}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#0B0F12]/90 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="lg:hidden font-display font-bold text-slate-900 dark:text-white whitespace-nowrap">
                HydroPulse ML
              </span>
              <span className="hidden lg:inline text-slate-400 whitespace-nowrap">
                {settings.systemName}
              </span>
              <span className="text-slate-400" aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              aria-label="Toggle color theme"
              onClick={() =>
                updateSettings({
                  ...settings,
                  theme: settings.theme === 'dark' ? 'light' : 'dark',
                })
              }
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {settings.theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('models')}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.trainModels}
            </button>
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {tab === 'dashboard' && (
            <DashboardView
              crop={crop}
              onSelectCrop={setCrop}
              sensor={sensor}
              recentBuffer={recentBuffer}
              loading={sensorLoading}
              error={sensorError}
              isPollingPaused={pollingPaused || settings.pollingIntervalMs === 0}
              pollingIntervalMs={settings.pollingIntervalMs || 3000}
              onTogglePolling={() => setPollingPaused((p) => !p)}
              onRefresh={refreshSensors}
              devices={devices}
              busyDevice={busyDevice}
              onToggleDevice={handleToggleDevice}
              onNavigate={navigate}
              customThreshold={settings.customThresholds[crop]}
              t={t}
            />
          )}

          {tab === 'analytics' && (
            <AnalyticsView
              crop={crop}
              sensor={sensor}
              customThreshold={settings.customThresholds[crop]}
              t={t}
            />
          )}

          {tab === 'models' && (
            <MLModelsView
              crop={crop}
              sensor={sensor}
              status={mlStatus}
              loading={mlLoading}
              training={mlTraining}
              error={mlError}
              onTrain={trainModels}
              onTrainCsv={trainFromCsv}
              onPredictWhatIf={predictWhatIf}
              onNotify={notify}
            />
          )}

          {tab === 'controls' && (
            <ControlsView
              crop={crop}
              sensor={sensor}
              devices={devices}
              activeCount={activeCount}
              logs={logs}
              busyDevice={busyDevice}
              onToggleDevice={handleToggleDevice}
              onManualSubmit={submitManualReading}
              onNotify={notify}
            />
          )}

          {tab === 'hardware' && (
            <HardwareView
              crop={crop}
              hwStatus={hardware.hwStatus}
              serialSupported={hardware.serialSupported}
              serialConnected={hardware.serialConnected}
              baudRate={hardware.baudRate}
              onChangeBaudRate={hardware.setBaudRate}
              serialLog={hardware.serialLog}
              serialError={hardware.serialError}
              onConnectSerial={hardware.connectSerial}
              onDisconnectSerial={hardware.disconnectSerial}
              onSetMode={hardware.setMode}
              onRotateToken={hardware.rotateToken}
              onSendTestPacket={hardware.sendTestPacket}
              onNotify={notify}
            />
          )}

          {tab === 'settings' && (
            <SettingsView
              crop={crop}
              settings={settings}
              onSave={updateSettings}
              onResetSystem={handleResetSystem}
              onNotify={notify}
              t={t}
            />
          )}
        </main>
      </div>

      {/* Transient In-App Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border px-4 py-3 text-xs font-medium shadow-lg transition-all bg-white dark:bg-[#11171B] border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100">
          <span
            className={`mr-2 ${
              toast.tone === 'error' ? 'text-rose-500' : 'text-emerald-500'
            }`}
            aria-hidden="true"
          >
            {toast.tone === 'error' ? '✕' : '●'}
          </span>
          {toast.message}
        </div>
      )}
    </div>
  );
}
