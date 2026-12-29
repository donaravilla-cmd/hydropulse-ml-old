import type {
  CropId,
  CropProfile,
  HealthEvaluation,
  HealthStatus,
  HyperparamsConfig,
  NutrientRecommendation,
  ParameterBreakdown,
  SensorReading,
} from './types.ts';

export const CROP_PROFILES: Record<CropId, CropProfile> = {
  lettuce: {
    id: 'lettuce',
    name: 'Lettuce',
    scientificName: 'Lactuca sativa',
    stageLabel: 'Vegetative growth',
    cycleDays: 'Day 21 of 35',
    imageUrl: '/src/assets/images/crop_lettuce_1798465827322.jpg',
    description: 'Cool-season butterhead variety thriving in oxygenated NFT channels with mild EC.',
    temperature: { min: 18, max: 25, ideal: 21, unit: '°C' },
    humidity: { min: 50, max: 70, ideal: 60, unit: '%' },
    ph: { min: 5.5, max: 6.5, ideal: 6.0, unit: 'pH' },
    tds: { min: 800, max: 1200, ideal: 1000, unit: 'ppm' },
    waterLevel: { min: 40, max: 100, ideal: 80, unit: '%' },
  },
  tomato: {
    id: 'tomato',
    name: 'Tomato',
    scientificName: 'Solanum lycopersicum',
    stageLabel: 'Fruiting & bloom',
    cycleDays: 'Day 48 of 90',
    imageUrl: '/src/assets/images/crop_tomato_1798465824875.jpg',
    description: 'Warm-season vine crop requiring higher nutrient concentration and consistent aeration.',
    temperature: { min: 20, max: 28, ideal: 24, unit: '°C' },
    humidity: { min: 60, max: 80, ideal: 70, unit: '%' },
    ph: { min: 6.0, max: 6.8, ideal: 6.4, unit: 'pH' },
    tds: { min: 1200, max: 1800, ideal: 1500, unit: 'ppm' },
    waterLevel: { min: 45, max: 100, ideal: 82, unit: '%' },
  },
  spinach: {
    id: 'spinach',
    name: 'Spinach',
    scientificName: 'Spinacia oleracea',
    stageLabel: 'Leaf expansion',
    cycleDays: 'Day 18 of 32',
    imageUrl: '/src/assets/images/crop_spinach_1798465826304.jpg',
    description: 'Fast-growing cool-climate leafy green sensitive to heat spikes and low water levels.',
    temperature: { min: 15, max: 22, ideal: 18, unit: '°C' },
    humidity: { min: 55, max: 75, ideal: 65, unit: '%' },
    ph: { min: 5.5, max: 6.8, ideal: 6.2, unit: 'pH' },
    tds: { min: 900, max: 1300, ideal: 1100, unit: 'ppm' },
    waterLevel: { min: 40, max: 100, ideal: 78, unit: '%' },
  },
};

export const FACILITY_BANNER_URL = '/src/assets/images/hydro_facility_banner_1798465828033.jpg';

export const CROP_LIST: CropProfile[] = [
  CROP_PROFILES.lettuce,
  CROP_PROFILES.tomato,
  CROP_PROFILES.spinach,
];

export const DEFAULT_HYPERPARAMS: HyperparamsConfig = {
  sampleCount: 600,
  testSplit: 0.25,
  noiseLevel: 0.08,
  svm: {
    kernel: 'rbf',
    C: 2.5,
    gamma: 0.35,
  },
  ann: {
    hiddenUnits: 20,
    epochs: 85,
    learningRate: 0.025,
    activation: 'tanh',
  },
  elm: {
    hiddenNeurons: 48,
    activation: 'sigmoid',
    regularization: 0.05,
  },
};

export function classifyHealthScore(score: number): HealthStatus {
  if (score < 40) return 'Critical';
  if (score <= 70) return 'Moderate';
  return 'Ideal';
}

export function evaluateHealth(
  reading: Pick<SensorReading, 'temperature' | 'humidity' | 'ph' | 'tds' | 'waterLevel'>,
  cropId: CropId,
  override?: {
    tempMin?: number;
    tempMax?: number;
    humidityMin?: number;
    humidityMax?: number;
    phMin?: number;
    phMax?: number;
    tdsMin?: number;
    tdsMax?: number;
    waterMin?: number;
  }
): HealthEvaluation {
  const profile = CROP_PROFILES[cropId];
  const tMin = override?.tempMin ?? profile.temperature.min;
  const tMax = override?.tempMax ?? profile.temperature.max;
  const hMin = override?.humidityMin ?? profile.humidity.min;
  const hMax = override?.humidityMax ?? profile.humidity.max;
  const pMin = override?.phMin ?? profile.ph.min;
  const pMax = override?.phMax ?? profile.ph.max;
  const dMin = override?.tdsMin ?? profile.tds.min;
  const dMax = override?.tdsMax ?? profile.tds.max;
  const wMin = override?.waterMin ?? profile.waterLevel.min;

  const tIdeal = profile.temperature.ideal;
  const hIdeal = profile.humidity.ideal;
  const pIdeal = profile.ph.ideal;
  const dIdeal = profile.tds.ideal;
  const wIdeal = profile.waterLevel.ideal;

  const tempOut = reading.temperature < tMin || reading.temperature > tMax;
  const tempDiff = reading.temperature - tIdeal;
  const tempDeduction = tempOut ? 25 : Math.abs(tempDiff) > 3 ? 10 : 0;

  const humOut = reading.humidity < hMin || reading.humidity > hMax;
  const humDiff = reading.humidity - hIdeal;
  const humDeduction = humOut ? 25 : Math.abs(humDiff) > 10 ? 10 : 0;

  const phOut = reading.ph < pMin || reading.ph > pMax;
  const phDiff = reading.ph - pIdeal;
  const phDeduction = phOut ? 25 : Math.abs(phDiff) > 0.3 ? 10 : 0;

  const tdsOut = reading.tds < dMin || reading.tds > dMax;
  const tdsDiff = reading.tds - dIdeal;
  const tdsDeduction = tdsOut ? 25 : Math.abs(tdsDiff) > 100 ? 10 : 0;

  const waterDeduction = reading.waterLevel < 20 ? 15 : reading.waterLevel < wMin ? 5 : 0;

  const score = Math.max(
    0,
    Math.min(100, 100 - tempDeduction - humDeduction - phDeduction - tdsDeduction - waterDeduction)
  );

  const fmtSign = (val: number, digits: number) => `${val >= 0 ? '+' : ''}${val.toFixed(digits)}`;

  const toParamStatus = (deduction: number): HealthStatus =>
    deduction >= 25 ? 'Critical' : deduction >= 10 || deduction === 5 ? 'Moderate' : 'Ideal';

  const breakdown: ParameterBreakdown[] = [
    {
      key: 'temperature',
      label: 'Temperature',
      value: reading.temperature,
      unit: '°C',
      ideal: tIdeal,
      min: tMin,
      max: tMax,
      deduction: tempDeduction,
      status: toParamStatus(tempDeduction),
      deviationText: `${fmtSign(tempDiff, 1)} °C from ideal`,
    },
    {
      key: 'humidity',
      label: 'Humidity',
      value: reading.humidity,
      unit: '%',
      ideal: hIdeal,
      min: hMin,
      max: hMax,
      deduction: humDeduction,
      status: toParamStatus(humDeduction),
      deviationText: `${fmtSign(humDiff, 1)} % from ideal`,
    },
    {
      key: 'ph',
      label: 'pH Level',
      value: reading.ph,
      unit: 'pH',
      ideal: pIdeal,
      min: pMin,
      max: pMax,
      deduction: phDeduction,
      status: toParamStatus(phDeduction),
      deviationText: `${fmtSign(phDiff, 2)} pH from ideal`,
    },
    {
      key: 'tds',
      label: 'TDS',
      value: reading.tds,
      unit: 'ppm',
      ideal: dIdeal,
      min: dMin,
      max: dMax,
      deduction: tdsDeduction,
      status: toParamStatus(tdsDeduction),
      deviationText: `${fmtSign(tdsDiff, 0)} ppm from ideal`,
    },
    {
      key: 'waterLevel',
      label: 'Water Level',
      value: reading.waterLevel,
      unit: '%',
      ideal: wIdeal,
      min: wMin,
      max: 100,
      deduction: waterDeduction,
      status: reading.waterLevel < 20 ? 'Critical' : reading.waterLevel < wMin ? 'Moderate' : 'Ideal',
      deviationText:
        reading.waterLevel < wMin
          ? `${(wMin - reading.waterLevel).toFixed(0)} % below min reserve`
          : 'Adequate reservoir reserve',
    },
  ];

  return {
    score,
    status: classifyHealthScore(score),
    breakdown,
  };
}

export function generateRecommendations(
  reading: Pick<SensorReading, 'temperature' | 'humidity' | 'ph' | 'tds' | 'waterLevel'>,
  cropId: CropId
): NutrientRecommendation[] {
  const profile = CROP_PROFILES[cropId];
  const recs: NutrientRecommendation[] = [];

  // pH checks
  if (reading.ph < profile.ph.min) {
    const gap = profile.ph.min - reading.ph;
    recs.push({
      id: 'ph-low',
      parameter: 'ph',
      priority: gap > 0.5 ? 'High' : 'Medium',
      action: 'Add pH UP solution',
      detail: `Current pH (${reading.ph.toFixed(2)}) is below the ${profile.name} minimum. Dose potassium hydroxide buffer gradually and circulate for 15 minutes before re-testing.`,
      targetText: `${profile.ph.min.toFixed(1)} – ${profile.ph.max.toFixed(1)} pH`,
    });
  } else if (reading.ph > profile.ph.max) {
    const gap = reading.ph - profile.ph.max;
    recs.push({
      id: 'ph-high',
      parameter: 'ph',
      priority: gap > 0.5 ? 'High' : 'Medium',
      action: 'Add pH DOWN solution',
      detail: `Current pH (${reading.ph.toFixed(2)}) exceeds the ${profile.name} range, risking micronutrient lockout. Apply dilute phosphoric acid slowly.`,
      targetText: `${profile.ph.min.toFixed(1)} – ${profile.ph.max.toFixed(1)} pH`,
    });
  } else if (Math.abs(reading.ph - profile.ph.ideal) > 0.3) {
    recs.push({
      id: 'ph-drift',
      parameter: 'ph',
      priority: 'Low',
      action: reading.ph < profile.ph.ideal ? 'Monitor slight acidic drift' : 'Monitor slight alkaline drift',
      detail: `pH is inside the safe window but drifting ${(reading.ph - profile.ph.ideal).toFixed(2)} units from the ${profile.ph.ideal.toFixed(1)} optimum.`,
      targetText: `Ideal ${profile.ph.ideal.toFixed(1)} pH`,
    });
  }

  // TDS checks
  if (reading.tds < profile.tds.min) {
    const gap = profile.tds.min - reading.tds;
    recs.push({
      id: 'tds-low',
      parameter: 'tds',
      priority: gap > 220 ? 'High' : 'Medium',
      action: 'Increase nutrient concentration',
      detail: `TDS (${Math.round(reading.tds)} ppm) is under target. Add balanced Part A + B hydroponic concentrate in equal ratio.`,
      targetText: `${profile.tds.min} – ${profile.tds.max} ppm`,
    });
  } else if (reading.tds > profile.tds.max) {
    const gap = reading.tds - profile.tds.max;
    recs.push({
      id: 'tds-high',
      parameter: 'tds',
      priority: gap > 220 ? 'High' : 'Medium',
      action: 'Dilute nutrient solution',
      detail: `TDS (${Math.round(reading.tds)} ppm) is elevated and may cause root tip burn. Top up reservoir with RO or filtered water.`,
      targetText: `${profile.tds.min} – ${profile.tds.max} ppm`,
    });
  } else if (Math.abs(reading.tds - profile.tds.ideal) > 100) {
    recs.push({
      id: 'tds-drift',
      parameter: 'tds',
      priority: 'Low',
      action: reading.tds < profile.tds.ideal ? 'Schedule light nutrient top-off' : 'Top up with fresh water soon',
      detail: `Nutrient strength is within tolerance but ${Math.abs(Math.round(reading.tds - profile.tds.ideal))} ppm away from ideal.`,
      targetText: `Ideal ${profile.tds.ideal} ppm`,
    });
  }

  // Water level check
  if (reading.waterLevel < 25) {
    recs.push({
      id: 'water-crit',
      parameter: 'waterLevel',
      priority: 'High',
      action: 'Activate refill motor immediately',
      detail: `Tank fill is critically low (${Math.round(reading.waterLevel)}%). Submersible pump cavitation and root drying are imminent.`,
      targetText: `> ${profile.waterLevel.min}%`,
    });
  } else if (reading.waterLevel < profile.waterLevel.min) {
    recs.push({
      id: 'water-low',
      parameter: 'waterLevel',
      priority: 'Medium',
      action: 'Refill nutrient reservoir',
      detail: `Water level (${Math.round(reading.waterLevel)}%) dropped below reserve buffer. Run the refill motor until ~${profile.waterLevel.ideal}%.`,
      targetText: `Ideal ${profile.waterLevel.ideal}%`,
    });
  }

  // Temperature check
  if (reading.temperature > profile.temperature.max) {
    recs.push({
      id: 'temp-high',
      parameter: 'temperature',
      priority: reading.temperature - profile.temperature.max > 3 ? 'High' : 'Medium',
      action: 'Reduce canopy heat',
      detail: `Temperature (${reading.temperature.toFixed(1)} °C) is above optimal. Increase ventilation, dim grow lights, or chill reservoir solution.`,
      targetText: `${profile.temperature.min} – ${profile.temperature.max} °C`,
    });
  } else if (reading.temperature < profile.temperature.min) {
    recs.push({
      id: 'temp-low',
      parameter: 'temperature',
      priority: profile.temperature.min - reading.temperature > 3 ? 'High' : 'Medium',
      action: 'Warm growing zone',
      detail: `Temperature (${reading.temperature.toFixed(1)} °C) slows nutrient uptake. Reduce exhaust flow or run LEDs slightly longer.`,
      targetText: `${profile.temperature.min} – ${profile.temperature.max} °C`,
    });
  }

  // Humidity check
  if (reading.humidity > profile.humidity.max) {
    recs.push({
      id: 'hum-high',
      parameter: 'humidity',
      priority: reading.humidity - profile.humidity.max > 10 ? 'High' : 'Medium',
      action: 'Lower ambient humidity',
      detail: `Humidity (${reading.humidity.toFixed(1)}%) raises fungal risk. Increase airflow across the canopy.`,
      targetText: `${profile.humidity.min} – ${profile.humidity.max}%`,
    });
  } else if (reading.humidity < profile.humidity.min) {
    recs.push({
      id: 'hum-low',
      parameter: 'humidity',
      priority: profile.humidity.min - reading.humidity > 10 ? 'High' : 'Medium',
      action: 'Raise relative humidity',
      detail: `Dry air (${reading.humidity.toFixed(1)}%) accelerates transpiration and TDS spikes. Engage misting or lower intake dry air.`,
      targetText: `${profile.humidity.min} – ${profile.humidity.max}%`,
    });
  }

  if (recs.length === 0) {
    recs.push({
      id: 'all-nominal',
      parameter: 'ph',
      priority: 'Low',
      action: 'Maintain current dosing schedule',
      detail: `All five environmental channels are well within the ${profile.name} optimal envelope. Continue routine monitoring and 3-second telemetry capture.`,
      targetText: 'All parameters balanced',
    });
  }

  const order: Record<'High' | 'Medium' | 'Low', number> = { High: 0, Medium: 1, Low: 2 };
  return recs.sort((a, b) => order[a.priority] - order[b.priority]);
}
