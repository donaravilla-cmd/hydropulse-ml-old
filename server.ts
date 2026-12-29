import crypto from 'node:crypto';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  CROP_PROFILES,
  DEFAULT_HYPERPARAMS,
  evaluateHealth,
} from './src/lib/hydroponics.ts';
import type {
  ControlLogEntry,
  CropId,
  DataMode,
  DeviceId,
  DeviceState,
  HardwarePacketLog,
  HardwareStatusResponse,
  HardwareTransport,
  HistoryPoint,
  HyperparamsConfig,
  SensorReading,
} from './src/lib/types.ts';
import { mlPipeline, parseCsvDataset } from './server/ml/pipeline.ts';
import { generatePresentationBuffer } from './server/presentation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_CROPS: CropId[] = ['lettuce', 'tomato', 'spinach'];
const VALID_DEVICES: DeviceId[] = ['refill-motor', 'circulation-pump', 'air-pump', 'grow-lights'];

function isCropId(val: unknown): val is CropId {
  return typeof val === 'string' && VALID_CROPS.includes(val as CropId);
}

function isDeviceId(val: unknown): val is DeviceId {
  return typeof val === 'string' && VALID_DEVICES.includes(val as DeviceId);
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function formatClock(d: Date): string {
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function createInitialDevices(): Record<DeviceId, DeviceState> {
  const now = new Date().toISOString();
  return {
    'refill-motor': {
      id: 'refill-motor',
      name: 'Refill Motor',
      description: 'Solenoid reservoir top-up pump feeding balanced RO water when tank reserve drops.',
      category: 'Hydration',
      status: 'off',
      powerWatts: 48,
      lastToggled: now,
      runtimeMinutes: 14,
    },
    'circulation-pump': {
      id: 'circulation-pump',
      name: 'Circulation Pump',
      description: 'Inline NFT nutrient film recirculation loop homogenizing EC/TDS and pH across channels.',
      category: 'Nutrients',
      status: 'on',
      powerWatts: 36,
      lastToggled: now,
      runtimeMinutes: 186,
    },
    'air-pump': {
      id: 'air-pump',
      name: 'Air Pump',
      description: 'Dual-stone aeration blower sustaining dissolved oxygen for healthy root respiration.',
      category: 'Oxygenation',
      status: 'on',
      powerWatts: 22,
      lastToggled: now,
      runtimeMinutes: 240,
    },
    'grow-lights': {
      id: 'grow-lights',
      name: 'Grow Lights',
      description: 'Full-spectrum horticultural LED array driving photosynthesis on automated photoperiod.',
      category: 'Lighting',
      status: 'on',
      powerWatts: 180,
      lastToggled: now,
      runtimeMinutes: 312,
    },
  };
}

function seedHistoryForCrop(crop: CropId, hours = 48): HistoryPoint[] {
  const profile = CROP_PROFILES[crop];
  const points: HistoryPoint[] = [];
  const stepMinutes = 30;
  const totalPoints = Math.floor((hours * 60) / stepMinutes);
  const now = Date.now();

  for (let i = totalPoints; i >= 0; i--) {
    const t = new Date(now - i * stepMinutes * 60 * 1000);
    const hourOfDay = t.getHours() + t.getMinutes() / 60;
    // Realistic diurnal sinusoidal variation + gentle sensor micro-ripple
    const diurnal = Math.sin(((hourOfDay - 8) / 24) * Math.PI * 2);
    const wave = Math.sin(i * 0.42);
    const drift = Math.cos(i * 0.19);

    const temperature = Number(
      clamp(profile.temperature.ideal + diurnal * 1.9 + wave * 0.45, 12, 34).toFixed(1)
    );
    const humidity = Number(
      clamp(profile.humidity.ideal - diurnal * 5.2 + drift * 2.1, 35, 92).toFixed(1)
    );
    const ph = Number(
      clamp(profile.ph.ideal + drift * 0.22 + wave * 0.08, 4.8, 7.6).toFixed(2)
    );
    const tds = Math.round(
      clamp(profile.tds.ideal + wave * 75 + drift * 55, 500, 2200)
    );
    const waterLevel = Number(
      clamp(78 - ((totalPoints - i) % 36) * 0.65 + (i % 36 === 0 ? 12 : 0), 32, 96).toFixed(1)
    );

    const evalRes = evaluateHealth({ temperature, humidity, ph, tds, waterLevel }, crop);
    points.push({
      time: formatClock(t),
      temperature,
      humidity,
      ph,
      tds,
      waterLevel,
      healthScore: evalRes.score,
      timestamp: t.toISOString(),
    });
  }
  return points;
}

function initialReadingForCrop(crop: CropId): SensorReading {
  const profile = CROP_PROFILES[crop];
  return {
    temperature: Number((profile.temperature.ideal + 0.4).toFixed(1)),
    humidity: Number((profile.humidity.ideal + 1.8).toFixed(1)),
    ph: Number((profile.ph.ideal + 0.08).toFixed(2)),
    tds: Math.round(profile.tds.ideal + 35),
    waterLevel: 76.5,
    crop,
    source: 'simulated',
    timestamp: new Date().toISOString(),
  };
}

// In-memory runtime state
let activeCrop: CropId = 'lettuce';
let manualHoldUntil = 0;
let dataMode: DataMode = 'simulated';
let deviceToken: string =
  process.env.HARDWARE_DEVICE_TOKEN && process.env.HARDWARE_DEVICE_TOKEN.trim().length >= 8
    ? process.env.HARDWARE_DEVICE_TOKEN.trim()
    : crypto.randomBytes(12).toString('hex');
let lastHardwarePacketAt: string | null = null;
let lastHardwareDeviceId: string | null = null;
let lastHardwareTransport: HardwareTransport | null = null;
let hardwarePacketCount = 0;
let hardwarePackets: HardwarePacketLog[] = [];
let pendingCommandCount = 0;
let lastHistoryPushByCrop: Record<CropId, number> = {
  lettuce: 0,
  tomato: 0,
  spinach: 0,
};

function tokensMatch(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getRelayStateMap(): Record<DeviceId, 'on' | 'off'> {
  return {
    'refill-motor': devices['refill-motor'].status,
    'circulation-pump': devices['circulation-pump'].status,
    'air-pump': devices['air-pump'].status,
    'grow-lights': devices['grow-lights'].status,
  };
}

function buildHardwareStatus(): HardwareStatusResponse {
  let connectionState: HardwareStatusResponse['connectionState'] = 'simulated';
  if (dataMode === 'hardware') {
    if (!lastHardwarePacketAt) {
      connectionState = 'waiting';
    } else {
      const ageMs = Date.now() - new Date(lastHardwarePacketAt).getTime();
      connectionState = ageMs <= 15000 ? 'connected' : 'stale';
    }
  } else if (lastHardwarePacketAt) {
    const ageMs = Date.now() - new Date(lastHardwarePacketAt).getTime();
    if (ageMs <= 15000) connectionState = 'connected';
  }

  return {
    dataMode,
    connectionState,
    lastPacketAt: lastHardwarePacketAt,
    lastDeviceId: lastHardwareDeviceId,
    lastTransport: lastHardwareTransport,
    packetCount: hardwarePacketCount,
    recentPackets: hardwarePackets.slice(0, 18),
    pairingToken: deviceToken,
    tokenEnforced: true,
    relayStates: getRelayStateMap(),
    pendingCommands: pendingCommandCount,
  };
}

const cropSensors: Record<CropId, SensorReading> = {
  lettuce: initialReadingForCrop('lettuce'),
  tomato: initialReadingForCrop('tomato'),
  spinach: initialReadingForCrop('spinach'),
};

const cropHistories: Record<CropId, HistoryPoint[]> = {
  lettuce: seedHistoryForCrop('lettuce', 48),
  tomato: seedHistoryForCrop('tomato', 48),
  spinach: seedHistoryForCrop('spinach', 48),
};

let devices: Record<DeviceId, DeviceState> = createInitialDevices();

let controlLogs: ControlLogEntry[] = [
  {
    id: 'init-1',
    device: 'circulation-pump',
    deviceName: 'Circulation Pump',
    status: 'on',
    source: 'schedule',
    timestamp: new Date(Date.now() - 1000 * 60 * 185).toISOString(),
  },
  {
    id: 'init-2',
    device: 'air-pump',
    deviceName: 'Air Pump',
    status: 'on',
    source: 'schedule',
    timestamp: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
  },
  {
    id: 'init-3',
    device: 'grow-lights',
    deviceName: 'Grow Lights',
    status: 'on',
    source: 'schedule',
    timestamp: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
  },
];

function stepSensorSimulation(crop: CropId): SensorReading {
  const current = cropSensors[crop];
  if (Date.now() < manualHoldUntil && current.source === 'manual') {
    return current;
  }
  const profile = CROP_PROFILES[crop];
  const lightsOn = devices['grow-lights'].status === 'on';
  const refillOn = devices['refill-motor'].status === 'on';
  const circOn = devices['circulation-pump'].status === 'on';
  const airOn = devices['air-pump'].status === 'on';

  const tempTarget = profile.temperature.ideal + (lightsOn ? 0.6 : -0.7);
  const nextTemp =
    current.temperature + (tempTarget - current.temperature) * 0.08 + (Math.random() - 0.5) * 0.25;

  const humTarget = profile.humidity.ideal + (lightsOn ? -1.5 : 2.2);
  const nextHum =
    current.humidity + (humTarget - current.humidity) * 0.08 + (Math.random() - 0.5) * 0.8;

  const phStabilize = circOn && airOn ? 0.12 : 0.02;
  const phDrift = circOn ? 0 : 0.025;
  const nextPh =
    current.ph + (profile.ph.ideal - current.ph) * phStabilize + phDrift + (Math.random() - 0.5) * 0.05;

  const tdsDrift = refillOn ? -8 : 1.5;
  const nextTds =
    current.tds + (profile.tds.ideal - current.tds) * 0.06 + tdsDrift + (Math.random() - 0.5) * 14;

  const waterDelta = refillOn ? 1.8 : -0.18;
  const nextWater = current.waterLevel + waterDelta + (Math.random() - 0.5) * 0.15;

  const updated: SensorReading = {
    temperature: Number(clamp(nextTemp, 10, 36).toFixed(1)),
    humidity: Number(clamp(nextHum, 25, 96).toFixed(1)),
    ph: Number(clamp(nextPh, 4.4, 8.2).toFixed(2)),
    tds: Math.round(clamp(nextTds, 400, 2400)),
    waterLevel: Number(clamp(nextWater, 8, 100).toFixed(1)),
    crop,
    source: 'simulated',
    timestamp: new Date().toISOString(),
  };

  cropSensors[crop] = updated;
  return updated;
}

// Pre-train all three crop ML models at startup so crop switching is instantaneous
for (const crop of VALID_CROPS) {
  mlPipeline.ensureTrained(crop);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Clean JSON responses for malformed JSON or oversized payload errors
  app.use(
    (
      err: { status?: number; type?: string; message?: string },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
        res.status(err.status ?? 400).json({
          error:
            err.type === 'entity.too.large'
              ? 'Request payload too large (max 15 MB).'
              : 'Invalid JSON request body.',
        });
        return;
      }
      next(err);
    }
  );

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, activeCrop, dataMode, timestamp: new Date().toISOString() });
  });

  // GET /api/sensors?crop=lettuce|tomato|spinach
  app.get('/api/sensors', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const requestedCrop = isCropId(req.query.crop) ? req.query.crop : activeCrop;
      activeCrop = requestedCrop;

      // When in hardware mode, return real sensor reading instead of drifting
      const reading =
        dataMode === 'hardware' && cropSensors[requestedCrop].source === 'hardware'
          ? cropSensors[requestedCrop]
          : stepSensorSimulation(requestedCrop);

      const evaluation = evaluateHealth(reading, requestedCrop);
      const mlPrediction = mlPipeline.predict(requestedCrop, {
        temperature: reading.temperature,
        humidity: reading.humidity,
        ph: reading.ph,
        tds: reading.tds,
        waterLevel: reading.waterLevel,
      });

      // Append to recent history lightly (keep bounded)
      const hist = cropHistories[requestedCrop];
      const last = hist[hist.length - 1];
      if (!last || Date.now() - new Date(last.timestamp).getTime() >= 60 * 1000 * 5) {
        hist.push({
          time: formatClock(new Date(reading.timestamp)),
          temperature: reading.temperature,
          humidity: reading.humidity,
          ph: reading.ph,
          tds: reading.tds,
          waterLevel: reading.waterLevel,
          healthScore: evaluation.score,
          timestamp: reading.timestamp,
        });
        if (hist.length > 160) hist.shift();
      }

      res.json({
        ...reading,
        healthScore: evaluation.score,
        healthStatus: evaluation.status,
        mlPrediction,
        dataMode,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to compute live sensor reading.',
      });
    }
  });

  // GET /api/hardware/status — Live connection & packet telemetry for Arduino/ESP32 bridge
  app.get('/api/hardware/status', (_req, res) => {
    res.json(buildHardwareStatus());
  });

  // POST /api/hardware/mode — Toggle simulated vs live hardware monitoring
  app.post('/api/hardware/mode', (req, res) => {
    const mode = req.body?.mode;
    if (mode !== 'simulated' && mode !== 'hardware') {
      res.status(400).json({ error: 'Mode must be "simulated" or "hardware".' });
      return;
    }
    dataMode = mode;
    if (mode === 'simulated') {
      manualHoldUntil = 0;
    }
    res.json(buildHardwareStatus());
  });

  // POST /api/hardware/token/rotate — Regenerate device pairing token
  app.post('/api/hardware/token/rotate', (_req, res) => {
    deviceToken = crypto.randomBytes(12).toString('hex');
    res.json(buildHardwareStatus());
  });

  // GET /api/hardware/commands — Polled by Wi-Fi ESP32/Arduino boards to sync relays
  app.get('/api/hardware/commands', (req, res) => {
    const headerToken = String(req.headers['x-device-token'] ?? '').trim();
    const isBridge = req.headers['x-hydropulse-bridge'] === 'web-serial';
    if (!isBridge && (!headerToken || !tokensMatch(deviceToken, headerToken))) {
      res.status(401).json({ error: 'Missing or invalid X-Device-Token header.' });
      return;
    }
    pendingCommandCount = 0;
    res.json({
      relays: getRelayStateMap(),
      activeCrop,
      timestamp: new Date().toISOString(),
    });
  });

  // POST /api/hardware/ingest — Real-time sensor ingestion from Arduino USB Serial or ESP32 Wi-Fi
  app.post('/api/hardware/ingest', (req, res) => {
    const headerToken = String(req.headers['x-device-token'] ?? '').trim();
    const bridgeHeader = String(req.headers['x-hydropulse-bridge'] ?? '');
    const isInternalBridge = bridgeHeader === 'web-serial' || bridgeHeader === 'test-packet';

    if (!isInternalBridge) {
      if (!headerToken || !tokensMatch(deviceToken, headerToken)) {
        res.status(401).json({ error: 'Missing or invalid X-Device-Token header.' });
        return;
      }
    }

    const body = req.body ?? {};
    const crop: CropId = isCropId(body.crop) ? body.crop : activeCrop;
    const temperature = Number(body.temperature);
    const humidity = Number(body.humidity);
    const ph = Number(body.ph);
    const tds = Number(body.tds);
    const waterLevel = Number(body.waterLevel);

    if ([temperature, humidity, ph, tds, waterLevel].some((v) => !Number.isFinite(v))) {
      res.status(400).json({
        error: 'Payload must contain finite numbers for temperature, humidity, ph, tds, and waterLevel.',
      });
      return;
    }

    const rawTransport = String(body.transport ?? '');
    const transport: HardwareTransport =
      rawTransport === 'usb-serial' || rawTransport === 'wifi-http' || rawTransport === 'test-packet'
        ? rawTransport
        : isInternalBridge
          ? bridgeHeader === 'test-packet'
            ? 'test-packet'
            : 'usb-serial'
          : 'wifi-http';

    const deviceId =
      typeof body.deviceId === 'string' && body.deviceId.trim().length > 0
        ? body.deviceId.trim().slice(0, 48)
        : transport === 'usb-serial'
          ? 'arduino-usb'
          : transport === 'test-packet'
            ? 'bench-test'
            : 'esp32-wifi';

    const nowIso = new Date().toISOString();
    const reading: SensorReading = {
      temperature: Number(clamp(temperature, -5, 60).toFixed(1)),
      humidity: Number(clamp(humidity, 0, 100).toFixed(1)),
      ph: Number(clamp(ph, 0, 14).toFixed(2)),
      tds: Math.round(clamp(tds, 0, 5000)),
      waterLevel: Number(clamp(waterLevel, 0, 100).toFixed(1)),
      crop,
      source: 'hardware',
      transport,
      timestamp: nowIso,
    };

    cropSensors[crop] = reading;
    activeCrop = crop;
    dataMode = 'hardware';
    lastHardwarePacketAt = nowIso;
    lastHardwareDeviceId = deviceId;
    lastHardwareTransport = transport;
    hardwarePacketCount += 1;

    const evaluation = evaluateHealth(reading, crop);
    const mlPrediction = mlPipeline.predict(crop, {
      temperature: reading.temperature,
      humidity: reading.humidity,
      ph: reading.ph,
      tds: reading.tds,
      waterLevel: reading.waterLevel,
    });

    const packetLog: HardwarePacketLog = {
      id: `pkt-${Date.now()}-${hardwarePacketCount}`,
      deviceId,
      transport,
      crop,
      temperature: reading.temperature,
      humidity: reading.humidity,
      ph: reading.ph,
      tds: reading.tds,
      waterLevel: reading.waterLevel,
      healthScore: evaluation.score,
      consensusClass: mlPrediction.consensusClass,
      timestamp: nowIso,
    };
    hardwarePackets.unshift(packetLog);
    if (hardwarePackets.length > 30) hardwarePackets.pop();

    // Push into historical chart series at most once every 5s so charts stay smooth and readable
    if (Date.now() - lastHistoryPushByCrop[crop] >= 5000) {
      lastHistoryPushByCrop[crop] = Date.now();
      cropHistories[crop].push({
        time: formatClock(new Date(nowIso)),
        temperature: reading.temperature,
        humidity: reading.humidity,
        ph: reading.ph,
        tds: reading.tds,
        waterLevel: reading.waterLevel,
        healthScore: evaluation.score,
        timestamp: nowIso,
      });
      if (cropHistories[crop].length > 160) cropHistories[crop].shift();
    }

    pendingCommandCount = 0;
    res.json({
      ok: true,
      reading,
      healthScore: evaluation.score,
      healthStatus: evaluation.status,
      mlPrediction,
      relays: getRelayStateMap(),
      hardwareStatus: buildHardwareStatus(),
    });
  });

  // POST /api/sensors/manual — Manual sensor override
  app.post('/api/sensors/manual', (req, res) => {
    const body = req.body ?? {};
    const crop: CropId = isCropId(body.crop) ? body.crop : activeCrop;
    activeCrop = crop;

    const temperature = Number(body.temperature);
    const humidity = Number(body.humidity);
    const ph = Number(body.ph);
    const tds = Number(body.tds);
    const waterLevel = Number(body.waterLevel);

    if ([temperature, humidity, ph, tds, waterLevel].some((v) => !Number.isFinite(v))) {
      res.status(400).json({ error: 'All sensor values must be valid finite numbers.' });
      return;
    }

    const reading: SensorReading = {
      temperature: Number(clamp(temperature, 5, 45).toFixed(1)),
      humidity: Number(clamp(humidity, 10, 100).toFixed(1)),
      ph: Number(clamp(ph, 3.0, 10.0).toFixed(2)),
      tds: Math.round(clamp(tds, 100, 3500)),
      waterLevel: Number(clamp(waterLevel, 0, 100).toFixed(1)),
      crop,
      source: 'manual',
      timestamp: new Date().toISOString(),
    };

    cropSensors[crop] = reading;
    // Hold manual reading for 45 seconds before resuming gentle drift
    manualHoldUntil = Date.now() + 45 * 1000;

    const evaluation = evaluateHealth(reading, crop);
    cropHistories[crop].push({
      time: formatClock(new Date(reading.timestamp)),
      temperature: reading.temperature,
      humidity: reading.humidity,
      ph: reading.ph,
      tds: reading.tds,
      waterLevel: reading.waterLevel,
      healthScore: evaluation.score,
      timestamp: reading.timestamp,
    });
    if (cropHistories[crop].length > 160) cropHistories[crop].shift();

    const mlPrediction = mlPipeline.predict(crop, {
      temperature: reading.temperature,
      humidity: reading.humidity,
      ph: reading.ph,
      tds: reading.tds,
      waterLevel: reading.waterLevel,
    });

    res.json({
      reading,
      healthScore: evaluation.score,
      healthStatus: evaluation.status,
      mlPrediction,
    });
  });

  // GET /api/history?hours=24&crop=lettuce
  app.get('/api/history', (req, res) => {
    const crop: CropId = isCropId(req.query.crop) ? req.query.crop : activeCrop;
    const rawHours = Number(req.query.hours ?? 24);
    const hours = Number.isFinite(rawHours) ? clamp(rawHours, 1, 48) : 24;
    const cutoff = Date.now() - hours * 60 * 60 * 1000;
    const filtered = cropHistories[crop].filter(
      (pt) => new Date(pt.timestamp).getTime() >= cutoff
    );
    res.json(filtered);
  });

  // GET /api/controls
  app.get('/api/controls', (_req, res) => {
    const list = Object.values(devices);
    res.json({
      devices: list,
      activeCount: list.filter((d) => d.status === 'on').length,
      logs: controlLogs.slice(0, 40),
    });
  });

  // POST /api/controls
  app.post('/api/controls', (req, res) => {
    const { device, status, source } = req.body ?? {};
    if (!isDeviceId(device) || (status !== 'on' && status !== 'off')) {
      res.status(400).json({ error: 'Invalid device ID or status (must be "on" or "off").' });
      return;
    }

    const current = devices[device];
    const now = new Date().toISOString();
    current.status = status;
    current.lastToggled = now;

    const entry: ControlLogEntry = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      device,
      deviceName: current.name,
      status,
      source: source === 'schedule' || source === 'manual-override' ? source : 'user',
      timestamp: now,
    };
    controlLogs.unshift(entry);
    if (controlLogs.length > 100) controlLogs.pop();
    pendingCommandCount += 1;

    const list = Object.values(devices);
    res.json({
      device: current,
      devices: list,
      activeCount: list.filter((d) => d.status === 'on').length,
      log: entry,
      logs: controlLogs.slice(0, 40),
      relays: getRelayStateMap(),
    });
  });

  // GET /api/ml/status?crop=lettuce
  app.get('/api/ml/status', (req, res) => {
    const crop: CropId = isCropId(req.query.crop) ? req.query.crop : activeCrop;
    res.json(mlPipeline.getStatus(crop));
  });

  // POST /api/ml/train
  app.post('/api/ml/train', (req, res) => {
    try {
      const body = req.body ?? {};
      const crop: CropId = isCropId(body.crop) ? body.crop : activeCrop;
      const incoming = body.hyperparams ?? {};

      const hyperparams: HyperparamsConfig = {
        sampleCount: clamp(Number(incoming.sampleCount ?? DEFAULT_HYPERPARAMS.sampleCount), 180, 1200),
        testSplit: clamp(Number(incoming.testSplit ?? DEFAULT_HYPERPARAMS.testSplit), 0.15, 0.4),
        noiseLevel: clamp(Number(incoming.noiseLevel ?? DEFAULT_HYPERPARAMS.noiseLevel), 0, 0.28),
        svm: {
          kernel: incoming.svm?.kernel === 'linear' ? 'linear' : 'rbf',
          C: clamp(Number(incoming.svm?.C ?? DEFAULT_HYPERPARAMS.svm.C), 0.2, 20),
          gamma: clamp(Number(incoming.svm?.gamma ?? DEFAULT_HYPERPARAMS.svm.gamma), 0.05, 2.0),
        },
        ann: {
          hiddenUnits: Math.round(
            clamp(Number(incoming.ann?.hiddenUnits ?? DEFAULT_HYPERPARAMS.ann.hiddenUnits), 8, 48)
          ),
          epochs: Math.round(
            clamp(Number(incoming.ann?.epochs ?? DEFAULT_HYPERPARAMS.ann.epochs), 20, 160)
          ),
          learningRate: clamp(
            Number(incoming.ann?.learningRate ?? DEFAULT_HYPERPARAMS.ann.learningRate),
            0.002,
            0.08
          ),
          activation: incoming.ann?.activation === 'relu' ? 'relu' : 'tanh',
        },
        elm: {
          hiddenNeurons: Math.round(
            clamp(
              Number(incoming.elm?.hiddenNeurons ?? DEFAULT_HYPERPARAMS.elm.hiddenNeurons),
              16,
              120
            )
          ),
          activation:
            incoming.elm?.activation === 'tanh' || incoming.elm?.activation === 'relu'
              ? incoming.elm.activation
              : 'sigmoid',
          regularization: clamp(
            Number(incoming.elm?.regularization ?? DEFAULT_HYPERPARAMS.elm.regularization),
            0.001,
            5.0
          ),
        },
      };

      const artifact = mlPipeline.train(crop, hyperparams);
      res.json(artifact.status);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to train SVM, ANN, and ELM models.',
      });
    }
  });

  // POST /api/ml/train/csv — Train SVM, ANN, ELM on uploaded CSV data
  app.post('/api/ml/train/csv', (req, res) => {
    try {
      const { crop: rawCrop, csvText, hyperparams: incoming } = req.body ?? {};
      const crop: CropId = isCropId(rawCrop) ? rawCrop : activeCrop;
      if (typeof csvText !== 'string' || csvText.trim().length === 0) {
        res.status(400).json({ error: 'Please provide non-empty CSV text.' });
        return;
      }

      const rows = parseCsvDataset(csvText, crop);
      const hp: HyperparamsConfig = {
        ...DEFAULT_HYPERPARAMS,
        ...(incoming ?? {}),
        sampleCount: rows.length,
        svm: { ...DEFAULT_HYPERPARAMS.svm, ...(incoming?.svm ?? {}) },
        ann: { ...DEFAULT_HYPERPARAMS.ann, ...(incoming?.ann ?? {}) },
        elm: { ...DEFAULT_HYPERPARAMS.elm, ...(incoming?.elm ?? {}) },
      };
      const artifact = mlPipeline.train(crop, hp, rows);
      res.json(artifact.status);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to parse CSV dataset.',
      });
    }
  });

  // POST /api/ml/predict
  app.post('/api/ml/predict', (req, res) => {
    const body = req.body ?? {};
    const crop: CropId = isCropId(body.crop) ? body.crop : activeCrop;
    const temperature = Number(body.temperature);
    const humidity = Number(body.humidity);
    const ph = Number(body.ph);
    const tds = Number(body.tds);
    const waterLevel = Number(body.waterLevel);

    if ([temperature, humidity, ph, tds, waterLevel].some((v) => !Number.isFinite(v))) {
      res.status(400).json({ error: 'All five numeric sensor inputs are required.' });
      return;
    }

    const pred = mlPipeline.predict(crop, { temperature, humidity, ph, tds, waterLevel });
    res.json(pred);
  });

  // GET /api/ml/dataset?crop=lettuce — Download current training CSV
  app.get('/api/ml/dataset', (req, res) => {
    const crop: CropId = isCropId(req.query.crop) ? req.query.crop : activeCrop;
    const csv = mlPipeline.getDatasetCsv(crop);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="hydropulse-${crop}-dataset.csv"`);
    res.send(csv);
  });

  // GET /api/presentation/pptx?crop=lettuce — Generate & download editable 14-slide PowerPoint deck
  app.get('/api/presentation/pptx', async (req, res) => {
    try {
      const crop: CropId = isCropId(req.query.crop) ? req.query.crop : activeCrop;
      const buffer = await generatePresentationBuffer(crop);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      );
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="HydroPulse-ML-Presentation-${crop}.pptx"`
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate PowerPoint presentation.',
      });
    }
  });

  // GET /api/export — Full system snapshot JSON
  app.get('/api/export', (req, res) => {
    const crop: CropId = isCropId(req.query.crop) ? req.query.crop : activeCrop;
    res.json({
      exportedAt: new Date().toISOString(),
      activeCrop: crop,
      sensors: cropSensors,
      history: cropHistories[crop],
      devices: Object.values(devices),
      controlLogs,
      mlStatus: mlPipeline.getStatus(crop),
    });
  });

  // POST /api/reset — Reset simulation state
  app.post('/api/reset', (_req, res) => {
    manualHoldUntil = 0;
    dataMode = 'simulated';
    lastHardwarePacketAt = null;
    lastHardwareDeviceId = null;
    lastHardwareTransport = null;
    hardwarePacketCount = 0;
    hardwarePackets = [];
    pendingCommandCount = 0;
    cropSensors.lettuce = initialReadingForCrop('lettuce');
    cropSensors.tomato = initialReadingForCrop('tomato');
    cropSensors.spinach = initialReadingForCrop('spinach');
    cropHistories.lettuce = seedHistoryForCrop('lettuce', 48);
    cropHistories.tomato = seedHistoryForCrop('tomato', 48);
    cropHistories.spinach = seedHistoryForCrop('spinach', 48);
    devices = createInitialDevices();
    controlLogs = [];
    mlPipeline.train('lettuce', DEFAULT_HYPERPARAMS);
    res.json({ ok: true });
  });

  // Vite dev middleware vs static production build
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT ?? 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HydroPulse ML server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
