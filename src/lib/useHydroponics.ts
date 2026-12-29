import { useCallback, useEffect, useRef, useState } from 'react';
import { CROP_PROFILES } from './hydroponics.ts';
import type {
  AppSettings,
  ControlLogEntry,
  CropId,
  DataMode,
  DeviceId,
  DeviceState,
  EnsemblePrediction,
  HardwareStatusResponse,
  HealthStatus,
  HistoryPoint,
  HyperparamsConfig,
  MLStatusResponse,
  SensorReading,
} from './types.ts';

export interface LiveSensorResponse extends SensorReading {
  healthScore: number;
  healthStatus: HealthStatus;
  mlPrediction: EnsemblePrediction;
  dataMode?: DataMode;
}

const SETTINGS_STORAGE_KEY = 'hydropulse_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  systemName: 'North Wing NFT Bay',
  location: 'Research Facility — Zone B',
  pollingIntervalMs: 3000,
  notificationsEnabled: true,
  autoLightingEnabled: true,
  lightOnTime: '06:00',
  lightOffTime: '22:00',
  theme: 'dark',
  language: 'en',
  mongoUriPlaceholder: '',
  externalApiPlaceholder: '',
  customThresholds: {
    lettuce: {
      tempMin: CROP_PROFILES.lettuce.temperature.min,
      tempMax: CROP_PROFILES.lettuce.temperature.max,
      humidityMin: CROP_PROFILES.lettuce.humidity.min,
      humidityMax: CROP_PROFILES.lettuce.humidity.max,
      phMin: CROP_PROFILES.lettuce.ph.min,
      phMax: CROP_PROFILES.lettuce.ph.max,
      tdsMin: CROP_PROFILES.lettuce.tds.min,
      tdsMax: CROP_PROFILES.lettuce.tds.max,
      waterMin: CROP_PROFILES.lettuce.waterLevel.min,
    },
    tomato: {
      tempMin: CROP_PROFILES.tomato.temperature.min,
      tempMax: CROP_PROFILES.tomato.temperature.max,
      humidityMin: CROP_PROFILES.tomato.humidity.min,
      humidityMax: CROP_PROFILES.tomato.humidity.max,
      phMin: CROP_PROFILES.tomato.ph.min,
      phMax: CROP_PROFILES.tomato.ph.max,
      tdsMin: CROP_PROFILES.tomato.tds.min,
      tdsMax: CROP_PROFILES.tomato.tds.max,
      waterMin: CROP_PROFILES.tomato.waterLevel.min,
    },
    spinach: {
      tempMin: CROP_PROFILES.spinach.temperature.min,
      tempMax: CROP_PROFILES.spinach.temperature.max,
      humidityMin: CROP_PROFILES.spinach.humidity.min,
      humidityMax: CROP_PROFILES.spinach.humidity.max,
      phMin: CROP_PROFILES.spinach.ph.min,
      phMax: CROP_PROFILES.spinach.ph.max,
      tdsMin: CROP_PROFILES.spinach.tds.min,
      tdsMax: CROP_PROFILES.spinach.tds.max,
      waterMin: CROP_PROFILES.spinach.waterLevel.min,
    },
  },
};

export function useSettings() {
  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AppSettings>;
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          customThresholds: {
            ...DEFAULT_SETTINGS.customThresholds,
            ...(parsed.customThresholds ?? {}),
          },
        };
      }
    } catch {
      // Ignore corrupt storage
    }
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    const root = document.documentElement;
    const isDark = settings.theme === 'dark';
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
  }, [settings.theme]);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota issues
    }
  }, []);

  return { settings, updateSettings };
}

export function useSensorData(crop: CropId, pollingIntervalMs: number) {
  const [data, setData] = useState<LiveSensorResponse | null>(null);
  const [recentBuffer, setRecentBuffer] = useState<SensorReading[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const failCountRef = useRef(0);
  const reqIdRef = useRef(0);
  const hasDataRef = useRef(false);

  const fetchSensorOnce = useCallback(async (targetCrop: CropId): Promise<LiveSensorResponse> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(`/api/sensors?crop=${encodeURIComponent(targetCrop)}`, {
        cache: 'no-store',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok) {
        const body = contentType.includes('application/json')
          ? await res.json().catch(() => ({}))
          : {};
        throw new Error(
          typeof body.error === 'string'
            ? body.error
            : `Live sensor server returned HTTP ${res.status}.`
        );
      }
      if (!contentType.includes('application/json')) {
        throw new Error('Live sensor server returned non-JSON response.');
      }
      return (await res.json()) as LiveSensorResponse;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, []);

  const fetchSensor = useCallback(async () => {
    const myReqId = ++reqIdRef.current;
    try {
      let json: LiveSensorResponse;
      try {
        json = await fetchSensorOnce(crop);
      } catch {
        // Brief automatic retry to smooth over transient server/proxy hiccups
        await new Promise((resolve) => window.setTimeout(resolve, 450));
        if (myReqId !== reqIdRef.current) return;
        json = await fetchSensorOnce(crop);
      }

      if (myReqId !== reqIdRef.current) return;
      failCountRef.current = 0;
      hasDataRef.current = true;
      setData(json);
      setRecentBuffer((prev) => [...prev.slice(-19), json]);
      setError(null);
    } catch (err) {
      if (myReqId !== reqIdRef.current) return;
      failCountRef.current += 1;
      // Only surface error after repeated failures or when no reading has ever loaded
      if (failCountRef.current >= 2 || !hasDataRef.current) {
        setError(
          err instanceof Error
            ? `Reconnecting to live sensor feed — ${err.message}`
            : 'Reconnecting to live sensor feed...'
        );
      }
    } finally {
      if (myReqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [crop, fetchSensorOnce]);

  useEffect(() => {
    setRecentBuffer([]);
    setLoading(true);
    fetchSensor();
    if (pollingIntervalMs <= 0) return;
    const id = window.setInterval(fetchSensor, pollingIntervalMs);
    return () => window.clearInterval(id);
  }, [fetchSensor, pollingIntervalMs]);

  const submitManualReading = useCallback(
    async (payload: {
      temperature: number;
      humidity: number;
      ph: number;
      tds: number;
      waterLevel: number;
    }) => {
      const res = await fetch('/api/sensors/manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, crop }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? 'Failed to apply manual sensor values.');
      }
      const json = (await res.json()) as {
        reading: SensorReading;
        healthScore: number;
        healthStatus: HealthStatus;
        mlPrediction: EnsemblePrediction;
      };
      const merged: LiveSensorResponse = {
        ...json.reading,
        healthScore: json.healthScore,
        healthStatus: json.healthStatus,
        mlPrediction: json.mlPrediction,
      };
      setData(merged);
      setRecentBuffer((prev) => [...prev.slice(-19), json.reading]);
      return merged;
    },
    [crop]
  );

  return { data, recentBuffer, loading, error, refresh: fetchSensor, submitManualReading };
}

export function useHistoricalData(crop: CropId, hours = 24) {
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/history?crop=${encodeURIComponent(crop)}&hours=${hours}`);
      if (!res.ok) throw new Error('Unable to load historical data.');
      const json = (await res.json()) as HistoryPoint[];
      setHistory(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error loading history');
    } finally {
      setLoading(false);
    }
  }, [crop, hours]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  return { history, loading, error, refresh: fetchHistory };
}

export function useControls() {
  const [devices, setDevices] = useState<DeviceState[]>([]);
  const [logs, setLogs] = useState<ControlLogEntry[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyDevice, setBusyDevice] = useState<DeviceId | null>(null);

  const fetchControls = useCallback(async () => {
    try {
      const res = await fetch('/api/controls');
      if (!res.ok) return;
      const json = (await res.json()) as {
        devices: DeviceState[];
        activeCount: number;
        logs: ControlLogEntry[];
      };
      setDevices(json.devices);
      setActiveCount(json.activeCount);
      setLogs(json.logs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchControls();
  }, [fetchControls]);

  const toggleDevice = useCallback(async (device: DeviceId, status: 'on' | 'off') => {
    setBusyDevice(device);
    try {
      const res = await fetch('/api/controls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device, status, source: 'user' }),
      });
      if (!res.ok) throw new Error('Failed to toggle hardware device.');
      const json = (await res.json()) as {
        devices: DeviceState[];
        activeCount: number;
        logs: ControlLogEntry[];
      };
      setDevices(json.devices);
      setActiveCount(json.activeCount);
      setLogs(json.logs);
    } finally {
      setBusyDevice(null);
    }
  }, []);

  return { devices, activeCount, logs, loading, busyDevice, toggleDevice, refresh: fetchControls };
}

export function useMLModels(crop: CropId) {
  const [status, setStatus] = useState<MLStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/ml/status?crop=${encodeURIComponent(crop)}`);
      if (!res.ok) throw new Error('Failed to fetch ML model status.');
      const json = (await res.json()) as MLStatusResponse;
      setStatus(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach ML pipeline');
    } finally {
      setLoading(false);
    }
  }, [crop]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const trainModels = useCallback(
    async (hyperparams: HyperparamsConfig) => {
      setTraining(true);
      setError(null);
      try {
        const res = await fetch('/api/ml/train', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ crop, hyperparams }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? 'Model training failed.');
        }
        const json = (await res.json()) as MLStatusResponse;
        setStatus(json);
        return json;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Model training failed.';
        setError(msg);
        throw err;
      } finally {
        setTraining(false);
      }
    },
    [crop]
  );

  const trainFromCsv = useCallback(
    async (csvText: string, hyperparams: HyperparamsConfig) => {
      setTraining(true);
      setError(null);
      try {
        const res = await fetch('/api/ml/train/csv', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ crop, csvText, hyperparams }),
        });
        if (!res.ok) {
          if (res.status === 413) {
            throw new Error('CSV file is too large (max 15 MB).');
          }
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? `CSV training failed (HTTP ${res.status}).`);
        }
        const json = (await res.json()) as MLStatusResponse;
        setStatus(json);
        return json;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'CSV training failed.';
        setError(msg);
        throw err;
      } finally {
        setTraining(false);
      }
    },
    [crop]
  );

  const predictWhatIf = useCallback(
    async (input: {
      temperature: number;
      humidity: number;
      ph: number;
      tds: number;
      waterLevel: number;
    }) => {
      const res = await fetch('/api/ml/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ crop, ...input }),
      });
      if (!res.ok) throw new Error('Prediction failed.');
      return (await res.json()) as EnsemblePrediction;
    },
    [crop]
  );

  return { status, loading, training, error, trainModels, trainFromCsv, predictWhatIf, refresh: fetchStatus };
}

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface NavigatorSerial {
  requestPort(): Promise<SerialPortLike>;
}

const RELAY_SERIAL_PREFIX: Record<DeviceId, string> = {
  'refill-motor': 'REFILL',
  'circulation-pump': 'CIRC',
  'air-pump': 'AIR',
  'grow-lights': 'LIGHTS',
};

export function useHardwareBridge(
  crop: CropId,
  onIngested?: () => void,
  onNotify?: (msg: string, tone?: 'success' | 'error') => void
) {
  const [hwStatus, setHwStatus] = useState<HardwareStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [serialSupported] = useState<boolean>(
    () => typeof navigator !== 'undefined' && 'serial' in navigator
  );
  const [serialConnected, setSerialConnected] = useState(false);
  const [baudRate, setBaudRate] = useState<number>(9600);
  const [serialLog, setSerialLog] = useState<string[]>([]);
  const [serialError, setSerialError] = useState<string | null>(null);

  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const keepReadingRef = useRef(false);
  const cropRef = useRef<CropId>(crop);
  const onIngestedRef = useRef(onIngested);

  useEffect(() => {
    cropRef.current = crop;
  }, [crop]);

  useEffect(() => {
    onIngestedRef.current = onIngested;
  }, [onIngested]);

  const appendSerialLog = useCallback((line: string) => {
    const stamp = new Date().toLocaleTimeString('en-US', { hour12: false });
    setSerialLog((prev) => [`[${stamp}] ${line}`, ...prev].slice(0, 20));
  }, []);

  const fetchHardwareStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/hardware/status');
      if (!res.ok) return;
      const json = (await res.json()) as HardwareStatusResponse;
      setHwStatus(json);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHardwareStatus();
    const id = window.setInterval(fetchHardwareStatus, 3000);
    return () => window.clearInterval(id);
  }, [fetchHardwareStatus]);

  const setMode = useCallback(async (mode: DataMode) => {
    const res = await fetch('/api/hardware/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    });
    if (!res.ok) throw new Error('Failed to switch monitoring mode.');
    const json = (await res.json()) as HardwareStatusResponse;
    setHwStatus(json);
    onIngestedRef.current?.();
    return json;
  }, []);

  const rotateToken = useCallback(async () => {
    const res = await fetch('/api/hardware/token/rotate', { method: 'POST' });
    if (!res.ok) throw new Error('Failed to rotate pairing token.');
    const json = (await res.json()) as HardwareStatusResponse;
    setHwStatus(json);
    return json;
  }, []);

  const sendTestPacket = useCallback(async () => {
    const profile = CROP_PROFILES[cropRef.current];
    const payload = {
      deviceId: 'bench-test-01',
      crop: cropRef.current,
      transport: 'test-packet',
      temperature: Number((profile.temperature.ideal + (Math.random() - 0.5) * 2.4).toFixed(1)),
      humidity: Number((profile.humidity.ideal + (Math.random() - 0.5) * 6).toFixed(1)),
      ph: Number((profile.ph.ideal + (Math.random() - 0.5) * 0.3).toFixed(2)),
      tds: Math.round(profile.tds.ideal + (Math.random() - 0.5) * 140),
      waterLevel: Number((70 + Math.random() * 20).toFixed(1)),
    };
    const res = await fetch('/api/hardware/ingest', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-HydroPulse-Bridge': 'test-packet',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('Test packet rejected by server.');
    const json = (await res.json()) as { hardwareStatus: HardwareStatusResponse };
    setHwStatus(json.hardwareStatus);
    onIngestedRef.current?.();
    return payload;
  }, []);

  const ingestSerialLine = useCallback(
    async (raw: string) => {
      const line = raw.trim();
      if (!line) return;
      appendSerialLog(line);

      if (!line.startsWith('{')) return;
      try {
        const parsed = JSON.parse(line) as Record<string, unknown>;
        const temperature = Number(parsed.temperature ?? parsed.temp);
        const humidity = Number(parsed.humidity ?? parsed.hum);
        const ph = Number(parsed.ph);
        const tds = Number(parsed.tds);
        const waterLevel = Number(parsed.waterLevel ?? parsed.water ?? parsed.level);

        if ([temperature, humidity, ph, tds, waterLevel].some((v) => !Number.isFinite(v))) {
          return;
        }

        const res = await fetch('/api/hardware/ingest', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-HydroPulse-Bridge': 'web-serial',
          },
          body: JSON.stringify({
            deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : 'arduino-usb',
            crop: cropRef.current,
            transport: 'usb-serial',
            temperature,
            humidity,
            ph,
            tds,
            waterLevel,
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as { hardwareStatus: HardwareStatusResponse };
          setHwStatus(json.hardwareStatus);
          onIngestedRef.current?.();
        }
      } catch {
        // Ignore non-JSON debug text printed by Arduino firmware
      }
    },
    [appendSerialLog]
  );

  const disconnectSerial = useCallback(async () => {
    keepReadingRef.current = false;
    try {
      await readerRef.current?.cancel();
    } catch {
      // Ignore cancel race
    }
    readerRef.current = null;
    try {
      await portRef.current?.close();
    } catch {
      // Ignore close race
    }
    portRef.current = null;
    setSerialConnected(false);
    appendSerialLog('USB Serial disconnected.');
  }, [appendSerialLog]);

  const connectSerial = useCallback(async () => {
    if (!serialSupported) {
      setSerialError('Web Serial API requires Chrome or Edge on desktop.');
      return;
    }
    setSerialError(null);
    try {
      const nav = navigator as unknown as { serial: NavigatorSerial };
      const port = await nav.serial.requestPort();
      await port.open({ baudRate });
      portRef.current = port;
      keepReadingRef.current = true;
      setSerialConnected(true);
      appendSerialLog(`Connected USB Serial @ ${baudRate} baud.`);
      onNotify?.(`Arduino USB Serial connected at ${baudRate} baud.`, 'success');

      if (!port.readable) return;
      const reader = port.readable.getReader();
      readerRef.current = reader;
      const decoder = new TextDecoder();
      let buffer = '';

      while (keepReadingRef.current) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            await ingestSerialLine(line);
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open USB Serial port.';
      if (!msg.toLowerCase().includes('no port selected')) {
        setSerialError(msg);
      }
      await disconnectSerial();
    }
  }, [appendSerialLog, baudRate, disconnectSerial, ingestSerialLine, onNotify, serialSupported]);

  const sendSerialRelayCommand = useCallback(
    async (device: DeviceId, status: 'on' | 'off') => {
      const port = portRef.current;
      if (!port || !port.writable || !serialConnected) return false;
      const cmd = `${RELAY_SERIAL_PREFIX[device]}:${status.toUpperCase()}\n`;
      try {
        const writer = port.writable.getWriter();
        await writer.write(new TextEncoder().encode(cmd));
        writer.releaseLock();
        appendSerialLog(`TX → ${cmd.trim()}`);
        return true;
      } catch {
        appendSerialLog(`TX failed for ${cmd.trim()}`);
        return false;
      }
    },
    [appendSerialLog, serialConnected]
  );

  useEffect(() => {
    return () => {
      keepReadingRef.current = false;
      readerRef.current?.cancel().catch(() => {});
      portRef.current?.close().catch(() => {});
    };
  }, []);

  return {
    hwStatus,
    loading,
    serialSupported,
    serialConnected,
    baudRate,
    setBaudRate,
    serialLog,
    serialError,
    connectSerial,
    disconnectSerial,
    sendSerialRelayCommand,
    setMode,
    rotateToken,
    sendTestPacket,
    refresh: fetchHardwareStatus,
  };
}

