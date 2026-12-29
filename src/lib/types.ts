export type CropId = 'lettuce' | 'tomato' | 'spinach';

export type GrowthStage = 'seedling' | 'vegetative' | 'fruiting' | 'harvest';

export type HealthStatus = 'Ideal' | 'Moderate' | 'Critical';

export type DeviceId = 'refill-motor' | 'circulation-pump' | 'air-pump' | 'grow-lights';

export type ModelId = 'svm' | 'ann' | 'elm';

export type LanguageCode = 'en' | 'es' | 'fr' | 'de' | 'ja' | 'zh';

export type TabId = 'dashboard' | 'analytics' | 'models' | 'controls' | 'hardware' | 'settings';

export type DataMode = 'simulated' | 'hardware';

export type HardwareTransport = 'usb-serial' | 'wifi-http' | 'test-packet';

export interface ParameterRange {
  min: number;
  max: number;
  ideal: number;
  unit: string;
}

export interface CropProfile {
  id: CropId;
  name: string;
  scientificName: string;
  stageLabel: string;
  cycleDays: string;
  imageUrl: string;
  description: string;
  temperature: ParameterRange;
  humidity: ParameterRange;
  ph: ParameterRange;
  tds: ParameterRange;
  waterLevel: ParameterRange;
}

export interface SensorReading {
  temperature: number;
  humidity: number;
  ph: number;
  tds: number;
  waterLevel: number;
  crop: CropId;
  source: 'simulated' | 'manual' | 'hardware';
  transport?: HardwareTransport;
  timestamp: string;
}

export interface HistoryPoint {
  time: string;
  temperature: number;
  humidity: number;
  ph: number;
  tds: number;
  waterLevel: number;
  healthScore: number;
  timestamp: string;
}

export interface DeviceState {
  id: DeviceId;
  name: string;
  description: string;
  category: string;
  status: 'on' | 'off';
  powerWatts: number;
  lastToggled: string;
  runtimeMinutes: number;
}

export interface ControlLogEntry {
  id: string;
  device: DeviceId;
  deviceName: string;
  status: 'on' | 'off';
  source: 'user' | 'schedule' | 'manual-override' | 'hardware';
  timestamp: string;
}

export interface HardwarePacketLog {
  id: string;
  deviceId: string;
  transport: HardwareTransport;
  crop: CropId;
  temperature: number;
  humidity: number;
  ph: number;
  tds: number;
  waterLevel: number;
  healthScore: number;
  consensusClass: HealthStatus;
  timestamp: string;
}

export interface HardwareStatusResponse {
  dataMode: DataMode;
  connectionState: 'simulated' | 'connected' | 'stale' | 'waiting';
  lastPacketAt: string | null;
  lastDeviceId: string | null;
  lastTransport: HardwareTransport | null;
  packetCount: number;
  recentPackets: HardwarePacketLog[];
  pairingToken: string;
  tokenEnforced: boolean;
  relayStates: Record<DeviceId, 'on' | 'off'>;
  pendingCommands: number;
}

export interface ParameterBreakdown {
  key: 'temperature' | 'humidity' | 'ph' | 'tds' | 'waterLevel';
  label: string;
  value: number;
  unit: string;
  ideal: number;
  min: number;
  max: number;
  deduction: number;
  status: HealthStatus;
  deviationText: string;
}

export interface HealthEvaluation {
  score: number;
  status: HealthStatus;
  breakdown: ParameterBreakdown[];
}

export interface NutrientRecommendation {
  id: string;
  parameter: 'ph' | 'tds' | 'waterLevel' | 'temperature' | 'humidity';
  priority: 'High' | 'Medium' | 'Low';
  action: string;
  detail: string;
  targetText: string;
}

export interface ModelClassProbabilities {
  Ideal: number;
  Moderate: number;
  Critical: number;
}

export interface SingleModelPrediction {
  modelId: ModelId;
  modelName: string;
  predictedClass: HealthStatus;
  predictedScore: number;
  confidence: number;
  probabilities: ModelClassProbabilities;
  latencyMs: number;
}

export interface EnsemblePrediction {
  crop: CropId;
  timestamp: string;
  input: {
    temperature: number;
    humidity: number;
    ph: number;
    tds: number;
    waterLevel: number;
  };
  ruleBasedScore: number;
  ruleBasedStatus: HealthStatus;
  models: {
    svm: SingleModelPrediction;
    ann: SingleModelPrediction;
    elm: SingleModelPrediction;
  };
  consensusClass: HealthStatus;
  consensusScore: number;
  agreementPercent: number;
  featureInfluences: Array<{
    feature: string;
    normalizedDeviation: number;
    impact: 'Positive' | 'Moderate' | 'Severe';
    note: string;
  }>;
}

export interface HyperparamsConfig {
  sampleCount: number;
  testSplit: number;
  noiseLevel: number;
  svm: {
    kernel: 'rbf' | 'linear';
    C: number;
    gamma: number;
  };
  ann: {
    hiddenUnits: number;
    epochs: number;
    learningRate: number;
    activation: 'relu' | 'tanh';
  };
  elm: {
    hiddenNeurons: number;
    activation: 'sigmoid' | 'tanh' | 'relu';
    regularization: number;
  };
}

export interface EpochMetric {
  epoch: number;
  trainLoss: number;
  valLoss: number;
  trainAcc: number;
  valAcc: number;
}

export interface ModelMetrics {
  modelId: ModelId;
  modelName: string;
  shortName: string;
  algorithmSummary: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  rmse: number;
  mae: number;
  trainingTimeMs: number;
  confusionMatrix: number[][]; // rows = actual [Ideal, Moderate, Critical], cols = predicted
  classLabels: HealthStatus[];
  hyperparamsLabel: string;
  extraStats: Array<{ label: string; value: string }>;
}

export interface MLStatusResponse {
  crop: CropId;
  trainedAt: string;
  datasetSource: 'synthetic' | 'custom-csv';
  totalSamples: number;
  trainSamples: number;
  testSamples: number;
  classDistribution: {
    Ideal: number;
    Moderate: number;
    Critical: number;
  };
  hyperparams: HyperparamsConfig;
  models: {
    svm: ModelMetrics;
    ann: ModelMetrics;
    elm: ModelMetrics;
  };
  annHistory: EpochMetric[];
  bestModelId: ModelId;
}

export interface AppSettings {
  systemName: string;
  location: string;
  pollingIntervalMs: number;
  notificationsEnabled: boolean;
  autoLightingEnabled: boolean;
  lightOnTime: string;
  lightOffTime: string;
  theme: 'dark' | 'light';
  language: LanguageCode;
  mongoUriPlaceholder: string;
  externalApiPlaceholder: string;
  customThresholds: Record<
    CropId,
    {
      tempMin: number;
      tempMax: number;
      humidityMin: number;
      humidityMax: number;
      phMin: number;
      phMax: number;
      tdsMin: number;
      tdsMax: number;
      waterMin: number;
    }
  >;
}
