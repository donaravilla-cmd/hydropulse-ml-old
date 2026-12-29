import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PptxGenJS from 'pptxgenjs';
import { CROP_PROFILES } from '../src/lib/hydroponics.ts';
import type { CropId, MLStatusResponse } from '../src/lib/types.ts';
import { HARDWARE_WIRING } from '../src/lib/arduinoTemplates.ts';
import { mlPipeline } from './ml/pipeline.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Obsidian + Emerald palette (matching the HydroPulse ML dashboard)
const C = {
  bg: '0B0F12',
  bgAlt: '0E1317',
  card: '131A20',
  cardHi: '18222A',
  border: '24323D',
  emerald: '10B981',
  emeraldDark: '064E3B',
  emeraldSoft: '34D399',
  sky: '38BDF8',
  amber: 'F59E0B',
  rose: 'F43F5E',
  text: 'F1F5F9',
  textMuted: '94A3B8',
  textDim: '64748B',
  white: 'FFFFFF',
};

const FONT = 'Calibri';
const FONT_MONO = 'Consolas';

function loadImageBase64(relativePath: string): string | null {
  try {
    const abs = path.resolve(ROOT_DIR, relativePath);
    if (!fs.existsSync(abs)) return null;
    const ext = path.extname(abs).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : 'image/jpeg';
    const b64 = fs.readFileSync(abs).toString('base64');
    return `data:${mime};base64,${b64}`;
  } catch {
    return null;
  }
}

function addChrome(
  slide: PptxGenJS.Slide,
  sectionLabel: string,
  title: string,
  subtitle: string,
  pageNum: number,
  totalPages: number
) {
  slide.background = { color: C.bg };

  // Subtle top accent line
  slide.addShape('rect', {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.05,
    fill: { color: C.emerald },
    line: { color: C.emerald, width: 0 },
  });

  // Eyebrow / section tag
  slide.addText(sectionLabel.toUpperCase(), {
    x: 0.65,
    y: 0.34,
    w: 6,
    h: 0.28,
    fontFace: FONT,
    fontSize: 10,
    bold: true,
    color: C.emeraldSoft,
    charSpacing: 1.5,
    margin: 0,
  });

  // Main slide title
  slide.addText(title, {
    x: 0.65,
    y: 0.6,
    w: 11.8,
    h: 0.5,
    fontFace: FONT,
    fontSize: 25,
    bold: true,
    color: C.text,
    margin: 0,
  });

  // Subtitle
  slide.addText(subtitle, {
    x: 0.65,
    y: 1.09,
    w: 11.8,
    h: 0.32,
    fontFace: FONT,
    fontSize: 12.5,
    color: C.textMuted,
    margin: 0,
  });

  // Thin divider under header
  slide.addShape('line', {
    x: 0.65,
    y: 1.48,
    w: 12.03,
    h: 0,
    line: { color: C.border, width: 1 },
  });

  // Footer
  slide.addShape('line', {
    x: 0.65,
    y: 7.03,
    w: 12.03,
    h: 0,
    line: { color: C.border, width: 0.75 },
  });
  slide.addText('HydroPulse ML  ·  Smart Hydroponics & Multi-Model ML Platform', {
    x: 0.65,
    y: 7.1,
    w: 8,
    h: 0.26,
    fontFace: FONT,
    fontSize: 9,
    color: C.textDim,
    margin: 0,
  });
  slide.addText(`${pageNum} / ${totalPages}`, {
    x: 11.2,
    y: 7.1,
    w: 1.48,
    h: 0.26,
    fontFace: FONT_MONO,
    fontSize: 9,
    color: C.textMuted,
    align: 'right',
    margin: 0,
  });
}

function addCard(
  slide: PptxGenJS.Slide,
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { fill?: string; border?: string; radius?: number }
) {
  slide.addShape('roundRect', {
    x,
    y,
    w,
    h,
    rectRadius: opts?.radius ?? 0.08,
    fill: { color: opts?.fill ?? C.card },
    line: { color: opts?.border ?? C.border, width: 1 },
  });
}

function pct(val: number): string {
  return `${val.toFixed(1)}%`;
}

function weightedScore(acc: number, f1: number): number {
  return Number((f1 * 0.6 + acc * 0.4).toFixed(2));
}

export async function generatePresentationBuffer(activeCrop: CropId = 'lettuce'): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  pptx.author = 'HydroPulse ML';
  pptx.company = 'HydroPulse ML';
  pptx.title = 'HydroPulse ML — Final Project Presentation';
  pptx.subject = 'Smart Hydroponics Monitoring, SVM/ANN/ELM Machine Learning, and Arduino/ESP32 Integration';

  const TOTAL = 14;

  const crops: CropId[] = ['lettuce', 'tomato', 'spinach'];
  const statuses: Record<CropId, MLStatusResponse> = {
    lettuce: mlPipeline.getStatus('lettuce'),
    tomato: mlPipeline.getStatus('tomato'),
    spinach: mlPipeline.getStatus('spinach'),
  };
  const focusStatus = statuses[activeCrop];
  const focusCropName = CROP_PROFILES[activeCrop].name;

  const facilityImg = loadImageBase64('src/assets/images/hydro_facility_banner_1798465828033.jpg');
  const lettuceImg = loadImageBase64('src/assets/images/crop_lettuce_1798465827322.jpg');
  const tomatoImg = loadImageBase64('src/assets/images/crop_tomato_1798465824875.jpg');
  const spinachImg = loadImageBase64('src/assets/images/crop_spinach_1798465826304.jpg');
  const prototypeImg = loadImageBase64('src/assets/images/hardware_prototype_rig_1798536236455.jpg');

  // ---------------------------------------------------------------------------
  // SLIDE 1 — Title Slide
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    s.background = { color: C.bg };

    if (facilityImg) {
      s.addImage({
        data: facilityImg,
        x: 7.45,
        y: 0,
        w: 5.883,
        h: 7.5,
        sizing: { type: 'cover', w: 5.883, h: 7.5 },
      });
      // Gradient-like dark overlay for seamless blend
      s.addShape('rect', {
        x: 7.45,
        y: 0,
        w: 5.883,
        h: 7.5,
        fill: { color: C.bg, transparency: 48 },
        line: { color: C.bg, width: 0 },
      });
      s.addShape('rect', {
        x: 7.45,
        y: 0,
        w: 1.4,
        h: 7.5,
        fill: { color: C.bg, transparency: 22 },
        line: { color: C.bg, width: 0 },
      });
    }

    // Left emerald accent strip
    s.addShape('rect', {
      x: 0,
      y: 0,
      w: 0.14,
      h: 7.5,
      fill: { color: C.emerald },
      line: { color: C.emerald, width: 0 },
    });

    s.addText('FINAL YEAR PROJECT PRESENTATION', {
      x: 0.78,
      y: 1.65,
      w: 6.4,
      h: 0.34,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.emeraldSoft,
      charSpacing: 2,
      margin: 0,
    });

    s.addText('HydroPulse ML', {
      x: 0.78,
      y: 2.08,
      w: 6.8,
      h: 0.95,
      fontFace: FONT,
      fontSize: 48,
      bold: true,
      color: C.white,
      margin: 0,
    });

    s.addText(
      'Smart Hydroponics Monitoring, Multi-Model Machine Learning & Real-Time Hardware Integration',
      {
        x: 0.78,
        y: 3.08,
        w: 6.5,
        h: 1.05,
        fontFace: FONT,
        fontSize: 18,
        color: C.textMuted,
        lineSpacingMultiple: 1.25,
        margin: 0,
      }
    );

    s.addShape('line', {
      x: 0.78,
      y: 4.35,
      w: 2.2,
      h: 0,
      line: { color: C.emerald, width: 2.5 },
    });

    // Stack chips (plain subtle bordered boxes)
    const tags = ['React 19 + Vite', 'Express + TypeScript', 'SVM · ANN · ELM', 'Arduino / ESP32'];
    let tx = 0.78;
    for (const tag of tags) {
      const tw = tag.length > 16 ? 1.85 : 1.48;
      s.addShape('roundRect', {
        x: tx,
        y: 4.72,
        w: tw,
        h: 0.4,
        rectRadius: 0.05,
        fill: { color: C.cardHi },
        line: { color: C.border, width: 1 },
      });
      s.addText(tag, {
        x: tx,
        y: 4.72,
        w: tw,
        h: 0.4,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        color: C.text,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });
      tx += tw + 0.14;
    }

    s.addText('Crops: Lettuce · Tomato · Spinach   |   5 Live Sensors   |   4 Hardware Actuators', {
      x: 0.78,
      y: 6.25,
      w: 6.8,
      h: 0.35,
      fontFace: FONT,
      fontSize: 11,
      color: C.textDim,
      margin: 0,
    });

    s.addNotes(
      'Good morning/afternoon everyone. Today I am presenting HydroPulse ML — a full-stack smart hydroponics monitoring, machine learning, and real-time hardware control platform. It monitors five critical parameters (temperature, humidity, pH, TDS, and water level) for Lettuce, Tomato, and Spinach, compares three custom-built ML models (SVM, ANN, and ELM) side-by-side, and connects directly to Arduino Uno or ESP32 sensors and relays.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 2 — Problem Statement & Project Objectives
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '01 · Introduction',
      'Problem Statement & Engineering Objectives',
      'Why soil-less farming demands continuous telemetry, multi-model inference, and fast hardware actuation.',
      2,
      TOTAL
    );

    // Left: Problem card
    addCard(s, 0.65, 1.82, 5.75, 4.82, { fill: C.card });
    s.addText('THE PROBLEM', {
      x: 1.0,
      y: 2.12,
      w: 4.5,
      h: 0.28,
      fontFace: FONT,
      fontSize: 10,
      bold: true,
      color: C.rose,
      charSpacing: 1.4,
      margin: 0,
    });
    s.addText('Hydroponic crops have zero soil buffer', {
      x: 1.0,
      y: 2.42,
      w: 5.0,
      h: 0.42,
      fontFace: FONT,
      fontSize: 18,
      bold: true,
      color: C.text,
      margin: 0,
    });

    const problems = [
      ['Rapid Drift', 'pH, EC/TDS, and water level can shift out of safe ranges within hours, causing nutrient lockout or root stress.'],
      ['Manual Checking Error', 'Periodic hand-testing misses nocturnal heat spikes, pump failures, and empty reservoir conditions.'],
      ['Single-Model Blind Spot', 'Hard-coded thresholds alone cannot quantify confidence or learn non-linear multi-sensor interactions.'],
      ['Software-Hardware Gap', 'Many student dashboards show simulated numbers only, with no authenticated bridge to real Arduino/ESP32 rigs.'],
    ];
    let py = 3.05;
    for (const [head, body] of problems) {
      s.addShape('rect', {
        x: 1.0,
        y: py + 0.08,
        w: 0.08,
        h: 0.54,
        fill: { color: C.rose },
        line: { color: C.rose, width: 0 },
      });
      s.addText(head, {
        x: 1.24,
        y: py,
        w: 4.8,
        h: 0.26,
        fontFace: FONT,
        fontSize: 12.5,
        bold: true,
        color: C.text,
        margin: 0,
      });
      s.addText(body, {
        x: 1.24,
        y: py + 0.27,
        w: 4.85,
        h: 0.48,
        fontFace: FONT,
        fontSize: 10.5,
        color: C.textMuted,
        margin: 0,
      });
      py += 0.87;
    }

    // Right: Objectives card
    addCard(s, 6.75, 1.82, 5.93, 4.82, { fill: C.card });
    s.addText('OUR OBJECTIVES', {
      x: 7.1,
      y: 2.12,
      w: 4.5,
      h: 0.28,
      fontFace: FONT,
      fontSize: 10,
      bold: true,
      color: C.emeraldSoft,
      charSpacing: 1.4,
      margin: 0,
    });
    s.addText('End-to-end closed-loop precision agriculture', {
      x: 7.1,
      y: 2.42,
      w: 5.2,
      h: 0.42,
      fontFace: FONT,
      fontSize: 18,
      bold: true,
      color: C.text,
      margin: 0,
    });

    const objectives = [
      ['01', 'Real-Time 5-Sensor Monitoring', 'Live 3-second polling for Temperature, Humidity, pH, TDS, and Water Level with crop-specific ideal ranges.'],
      ['02', 'Transparent Health Scoring & Advice', 'Deterministic 0–100 score (>70 Ideal, 40–70 Moderate, <40 Critical) paired with prioritized corrective actions.'],
      ['03', 'From-Scratch ML Benchmark', 'Implement, train, tune, and compare SVM, ANN (MLP), and ELM on balanced synthetic or uploaded CSV datasets.'],
      ['04', 'Dual-Transport Hardware Control', 'Stream real Arduino/ESP32 data via USB Serial or Wi-Fi HTTPS and toggle 4 physical relays remotely.'],
    ];
    let oy = 3.05;
    for (const [num, head, body] of objectives) {
      s.addShape('roundRect', {
        x: 7.1,
        y: oy + 0.04,
        w: 0.48,
        h: 0.48,
        rectRadius: 0.06,
        fill: { color: C.emeraldDark },
        line: { color: C.emerald, width: 1 },
      });
      s.addText(num, {
        x: 7.1,
        y: oy + 0.04,
        w: 0.48,
        h: 0.48,
        fontFace: FONT_MONO,
        fontSize: 11,
        bold: true,
        color: C.emeraldSoft,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });
      s.addText(head, {
        x: 7.72,
        y: oy,
        w: 4.6,
        h: 0.26,
        fontFace: FONT,
        fontSize: 12.5,
        bold: true,
        color: C.text,
        margin: 0,
      });
      s.addText(body, {
        x: 7.72,
        y: oy + 0.27,
        w: 4.6,
        h: 0.48,
        fontFace: FONT,
        fontSize: 10.5,
        color: C.textMuted,
        margin: 0,
      });
      oy += 0.87;
    }

    s.addNotes(
      'Explain why hydroponics is unforgiving: unlike soil, plants sit directly in water. A small pH drift or pump outage can harm roots within hours. Our project solves four gaps: continuous 5-sensor monitoring, explainable health scoring, an authentic comparison of three classical ML algorithms (no black-box wrappers), and direct hardware integration with Arduino and ESP32.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 3 — System Architecture
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '02 · Architecture',
      'Three-Layer End-to-End System Architecture',
      'Seamless data flow from physical sensors through the Express + ML backend to the interactive React dashboard.',
      3,
      TOTAL
    );

    const layers = [
      {
        x: 0.65,
        w: 3.65,
        tag: 'LAYER 1 · HARDWARE',
        title: 'Sensors & Actuators',
        accent: C.sky,
        items: [
          ['DHT22 / AM2302', 'Air Temp & Humidity (D2 / GPIO 4)'],
          ['pH Probe PH-4502C', 'Acidity Voltage (A0 / GPIO 34)'],
          ['Analog TDS Meter', 'Nutrients ppm (A1 / GPIO 35)'],
          ['HC-SR04 Ultrasonic', 'Tank Water % (D9–D10 / 18–19)'],
          ['4-Ch Opto Relay', 'Refill · Circ · Air · Grow Lights'],
        ],
      },
      {
        x: 4.84,
        w: 3.65,
        tag: 'LAYER 2 · BACKEND & ML',
        title: 'Express + TS ML Engine',
        accent: C.emerald,
        items: [
          ['Hardware Bridge API', 'POST /ingest & GET /commands'],
          ['Token Security', 'Timing-safe X-Device-Token auth'],
          ['Health Engine', 'Crop-aware rule scoring (0–100)'],
          ['ML Pipeline (from scratch)', 'SVM · ANN (MLP) · ELM trainers'],
          ['CSV & Telemetry Store', '48h history, logs & exports'],
        ],
      },
      {
        x: 9.03,
        w: 3.65,
        tag: 'LAYER 3 · FRONTEND',
        title: 'React 19 Dashboard',
        accent: C.amber,
        items: [
          ['Live Monitoring', '3s auto-poll + race-safe fetch'],
          ['Analytics & History', '6h–48h Recharts & recommendations'],
          ['ML Studio', 'Tune, CSV upload & What-If sim'],
          ['Web Serial USB Bridge', 'Direct Chrome/Edge Arduino link'],
          ['Settings & i18n', '6 languages, dark/light theme'],
        ],
      },
    ];

    for (const layer of layers) {
      addCard(s, layer.x, 1.85, layer.w, 4.1, { fill: C.card });
      s.addShape('rect', {
        x: layer.x,
        y: 1.85,
        w: layer.w,
        h: 0.08,
        fill: { color: layer.accent },
        line: { color: layer.accent, width: 0 },
      });
      s.addText(layer.tag, {
        x: layer.x + 0.25,
        y: 2.08,
        w: layer.w - 0.5,
        h: 0.24,
        fontFace: FONT,
        fontSize: 9.5,
        bold: true,
        color: layer.accent,
        charSpacing: 1.3,
        margin: 0,
      });
      s.addText(layer.title, {
        x: layer.x + 0.25,
        y: 2.34,
        w: layer.w - 0.5,
        h: 0.36,
        fontFace: FONT,
        fontSize: 16,
        bold: true,
        color: C.text,
        margin: 0,
      });

      let iy = 2.86;
      for (const [k, v] of layer.items) {
        s.addShape('roundRect', {
          x: layer.x + 0.22,
          y: iy,
          w: layer.w - 0.44,
          h: 0.52,
          rectRadius: 0.05,
          fill: { color: C.bgAlt },
          line: { color: C.border, width: 0.75 },
        });
        s.addText(k, {
          x: layer.x + 0.36,
          y: iy + 0.06,
          w: layer.w - 0.72,
          h: 0.22,
          fontFace: FONT,
          fontSize: 10.5,
          bold: true,
          color: C.text,
          margin: 0,
        });
        s.addText(v, {
          x: layer.x + 0.36,
          y: iy + 0.27,
          w: layer.w - 0.72,
          h: 0.2,
          fontFace: FONT,
          fontSize: 9,
          color: C.textMuted,
          margin: 0,
        });
        iy += 0.6;
      }
    }

    // Arrows between layers
    s.addText('→', {
      x: 4.3,
      y: 3.55,
      w: 0.54,
      h: 0.6,
      fontFace: FONT,
      fontSize: 28,
      bold: true,
      color: C.emeraldSoft,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });
    s.addText('←', {
      x: 4.3,
      y: 4.05,
      w: 0.54,
      h: 0.4,
      fontFace: FONT,
      fontSize: 20,
      color: C.sky,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });
    s.addText('⇄', {
      x: 8.49,
      y: 3.65,
      w: 0.54,
      h: 0.6,
      fontFace: FONT,
      fontSize: 26,
      bold: true,
      color: C.emeraldSoft,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });

    // Bottom data pipeline strip
    addCard(s, 0.65, 6.18, 12.03, 0.64, { fill: C.cardHi });
    s.addText(
      'END-TO-END FLOW:   Sensor Read (3s)   →   USB Serial / Wi-Fi HTTPS   →   StandardScaler   →   SVM · ANN · ELM Consensus   →   Health Score & Advice   →   Relay Control',
      {
        x: 0.85,
        y: 6.18,
        w: 11.63,
        h: 0.64,
        fontFace: FONT_MONO,
        fontSize: 9.8,
        color: C.emeraldSoft,
        align: 'center',
        valign: 'middle',
        margin: 0,
      }
    );

    s.addNotes(
      'Walk through the architecture left to right. Layer 1 holds our 4 sensors (producing 5 parameters) and 4-channel relay board. Layer 2 is our Node.js + Express backend in TypeScript: it authenticates device packets, runs rule-based scoring, trains SVM/ANN/ELM from scratch with zero Python dependency, and serves REST APIs. Layer 3 is our React 19 dashboard featuring live 3-second polling, Recharts visualizations, the ML training studio, and a built-in Web Serial USB bridge.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 4 — Supported Crops & Ideal Ranges
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '03 · Agronomy Profiles',
      'Supported Crops & Target Environmental Ranges',
      'Crop-specific setpoints drive both the deterministic health engine and ML dataset generation.',
      4,
      TOTAL
    );

    const cards: Array<{ id: CropId; img: string | null; x: number }> = [
      { id: 'lettuce', img: lettuceImg, x: 0.65 },
      { id: 'tomato', img: tomatoImg, x: 4.78 },
      { id: 'spinach', img: spinachImg, x: 8.91 },
    ];

    for (const c of cards) {
      const p = CROP_PROFILES[c.id];
      addCard(s, c.x, 1.78, 3.77, 2.45, { fill: C.card });
      if (c.img) {
        s.addImage({
          data: c.img,
          x: c.x + 0.08,
          y: 1.86,
          w: 3.61,
          h: 1.48,
          sizing: { type: 'cover', w: 3.61, h: 1.48 },
        });
      }
      s.addText(p.name, {
        x: c.x + 0.2,
        y: 3.44,
        w: 2.1,
        h: 0.3,
        fontFace: FONT,
        fontSize: 15,
        bold: true,
        color: C.text,
        margin: 0,
      });
      s.addText(p.cycleDays, {
        x: c.x + 2.1,
        y: 3.47,
        w: 1.48,
        h: 0.24,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        color: C.emeraldSoft,
        align: 'right',
        margin: 0,
      });
      s.addText(`${p.scientificName}  ·  ${p.stageLabel}`, {
        x: c.x + 0.2,
        y: 3.76,
        w: 3.38,
        h: 0.34,
        fontFace: FONT,
        fontSize: 9.5,
        italic: true,
        color: C.textMuted,
        margin: 0,
      });
    }

    // Threshold comparison table
    const headerRow: PptxGenJS.TableRow = [
      'Crop',
      'Temp (°C)',
      'Humidity (%)',
      'pH Range',
      'TDS (ppm)',
      'Min Water (%)',
    ].map((t) => ({
      text: t,
      options: {
        fill: { color: C.cardHi },
        color: C.emeraldSoft,
        bold: true,
        fontSize: 10.5,
        fontFace: FONT,
        align: 'center',
        valign: 'middle',
      },
    }));

    const rows: PptxGenJS.TableRow[] = crops.map((id, idx) => {
      const p = CROP_PROFILES[id];
      const bg = idx % 2 === 0 ? C.card : C.bgAlt;
      const cells = [
        p.name,
        `${p.temperature.min}–${p.temperature.max} (ideal ${p.temperature.ideal})`,
        `${p.humidity.min}–${p.humidity.max} (ideal ${p.humidity.ideal})`,
        `${p.ph.min}–${p.ph.max} (ideal ${p.ph.ideal})`,
        `${p.tds.min}–${p.tds.max} (ideal ${p.tds.ideal})`,
        `≥ ${p.waterLevel.min}% (ideal ${p.waterLevel.ideal}%)`,
      ];
      return cells.map((val, cIdx) => ({
        text: val,
        options: {
          fill: { color: bg },
          color: cIdx === 0 ? C.text : C.textMuted,
          bold: cIdx === 0,
          fontSize: 10.5,
          fontFace: cIdx === 0 ? FONT : FONT_MONO,
          align: cIdx === 0 ? 'left' : 'center',
          valign: 'middle',
        },
      }));
    });

    s.addTable([headerRow, ...rows], {
      x: 0.65,
      y: 4.55,
      w: 12.03,
      rowH: [0.46, 0.56, 0.56, 0.56],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      colW: [1.55, 2.25, 2.15, 2.05, 2.15, 1.88],
    });

    s.addText(
      'All thresholds can be customized per crop inside Settings → Custom Alert Thresholds, saved in browser storage.',
      {
        x: 0.65,
        y: 6.72,
        w: 12.0,
        h: 0.25,
        fontFace: FONT,
        fontSize: 9.5,
        color: C.textDim,
        margin: 0,
      }
    );

    s.addNotes(
      'HydroPulse ML supports three crops with distinct nutritional needs. Lettuce prefers cool water and mild TDS (800–1200 ppm). Tomato is a heavy feeder requiring warmer air and higher TDS (1200–1800 ppm). Spinach is sensitive to heat spikes above 22°C. Switching crops immediately updates live evaluation ranges and switches to that crop’s pre-trained SVM, ANN, and ELM models.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 5 — How Health Score & Classes Are Calculated
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '04 · Scoring Engine',
      'How Health Scores & Stress Classes Are Calculated',
      'Transparent penalty-based ground-truth scoring gives growers clear actions and labels our ML datasets.',
      5,
      TOTAL
    );

    // Formula box
    addCard(s, 0.65, 1.78, 12.03, 0.88, { fill: C.cardHi, border: C.emerald });
    s.addText('CORE HEALTH SCORE FORMULA (CLAMPED TO 0 – 100)', {
      x: 0.95,
      y: 1.9,
      w: 11.4,
      h: 0.22,
      fontFace: FONT,
      fontSize: 9.5,
      bold: true,
      color: C.emeraldSoft,
      charSpacing: 1.4,
      margin: 0,
    });
    s.addText(
      'HealthScore = clamp( 100 − d_Temp − d_Humidity − d_pH − d_TDS − d_WaterLevel ,  0 ,  100 )',
      {
        x: 0.95,
        y: 2.16,
        w: 11.4,
        h: 0.36,
        fontFace: FONT_MONO,
        fontSize: 15,
        bold: true,
        color: C.white,
        margin: 0,
      }
    );

    // Left: Penalty Table
    const pHead: PptxGenJS.TableRow = ['Parameter', 'Out of Range', 'Mild Drift', 'In Optimal Zone'].map(
      (t) => ({
        text: t,
        options: {
          fill: { color: C.cardHi },
          color: C.emeraldSoft,
          bold: true,
          fontSize: 10,
          fontFace: FONT,
          align: 'center',
          valign: 'middle',
        },
      })
    );
    const pRows: Array<[string, string, string, string]> = [
      ['Temperature', '−25  (<min or >max)', '−10  (|Δ| > 3.0 °C)', '0'],
      ['Humidity', '−25  (<min or >max)', '−10  (|Δ| > 10 %)', '0'],
      ['pH Level', '−25  (<min or >max)', '−10  (|Δ| > 0.30 pH)', '0'],
      ['TDS (ppm)', '−25  (<min or >max)', '−10  (|Δ| > 100 ppm)', '0'],
      ['Water Level', '−15  (< 20%)', '−5  (< crop min %)', '0'],
    ];
    s.addTable(
      [
        pHead,
        ...pRows.map((r, i) =>
          r.map((val, ci) => ({
            text: val,
            options: {
              fill: { color: i % 2 === 0 ? C.card : C.bgAlt },
              color: ci === 1 ? C.rose : ci === 2 ? C.amber : ci === 3 ? C.emeraldSoft : C.text,
              bold: ci === 0,
              fontSize: 10,
              fontFace: ci === 0 ? FONT : FONT_MONO,
              align: (ci === 0 ? 'left' : 'center') as 'left' | 'center',
              valign: 'middle' as const,
            },
          }))
        ),
      ],
      {
        x: 0.65,
        y: 2.94,
        w: 7.45,
        rowH: [0.44, 0.56, 0.56, 0.56, 0.56, 0.56],
        border: { type: 'solid', color: C.border, pt: 0.75 },
        colW: [1.65, 2.2, 2.2, 1.4],
      }
    );

    // Right: 3 Class Cards
    const bands = [
      {
        label: 'IDEAL',
        range: 'Score > 70',
        color: C.emerald,
        desc: 'Balanced environment. Maintain automated photoperiod and routine monitoring.',
        y: 2.94,
      },
      {
        label: 'MODERATE',
        range: 'Score 40 – 70',
        color: C.amber,
        desc: '1–2 parameters drifting. Triggers Medium priority nutrient/climate corrections.',
        y: 4.08,
      },
      {
        label: 'CRITICAL',
        range: 'Score < 40',
        color: C.rose,
        desc: 'Severe multi-factor stress. Triggers High priority alerts & immediate pump/dosing action.',
        y: 5.22,
      },
    ];
    for (const b of bands) {
      addCard(s, 8.38, b.y, 4.3, 0.96, { fill: C.card });
      s.addShape('rect', {
        x: 8.38,
        y: b.y,
        w: 0.1,
        h: 0.96,
        fill: { color: b.color },
        line: { color: b.color, width: 0 },
      });
      s.addText(`${b.label}   ·   ${b.range}`, {
        x: 8.66,
        y: b.y + 0.12,
        w: 3.8,
        h: 0.28,
        fontFace: FONT_MONO,
        fontSize: 11.5,
        bold: true,
        color: b.color,
        margin: 0,
      });
      s.addText(b.desc, {
        x: 8.66,
        y: b.y + 0.42,
        w: 3.82,
        h: 0.44,
        fontFace: FONT,
        fontSize: 10,
        color: C.textMuted,
        margin: 0,
      });
    }

    s.addText(
      'Note: ML models also predict continuous scores via expected probability value:  SVM/ELM/ANN softmax outputs + ANN dedicated regression head.',
      {
        x: 0.65,
        y: 6.46,
        w: 12.0,
        h: 0.34,
        fontFace: FONT,
        fontSize: 10,
        color: C.textMuted,
        margin: 0,
      }
    );

    s.addNotes(
      'Guides often ask: how exactly is the score calculated? We start at 100 and subtract penalties per parameter. Temperature, humidity, pH, and TDS each deduct 25 points if outside the crop’s safe range or 10 points for mild drift from the ideal value. Water level deducts 15 below 20% or 5 below the crop minimum. Scores above 70 are Ideal, 40 to 70 are Moderate, and below 40 are Critical.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 6 — Dataset & Preprocessing Pipeline
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '05 · Data Engineering',
      'Balanced Dataset Generation & Hardened CSV Pipeline',
      'Robust synthetic generation for instant boot plus forgiving real-world CSV ingestion for field logs.',
      6,
      TOTAL
    );

    // 4 KPI tiles at top
    const kpis = [
      { label: 'SAMPLES / CROP', val: `${focusStatus.totalSamples}`, note: 'Balanced 3-regime mix' },
      { label: 'TRAIN / TEST SPLIT', val: '75% / 25%', note: `${focusStatus.trainSamples} train · ${focusStatus.testSamples} hold-out` },
      { label: 'INPUT FEATURES', val: '5', note: 'Temp · Hum · pH · TDS · Water' },
      { label: 'NOISE INJECTION', val: 'σ = 0.08', note: 'Tests real generalization' },
    ];
    let kx = 0.65;
    for (const k of kpis) {
      addCard(s, kx, 1.8, 2.83, 1.18, { fill: C.card });
      s.addText(k.label, {
        x: kx + 0.22,
        y: 1.98,
        w: 2.4,
        h: 0.24,
        fontFace: FONT,
        fontSize: 9,
        bold: true,
        color: C.textDim,
        charSpacing: 1.2,
        margin: 0,
      });
      s.addText(k.val, {
        x: kx + 0.22,
        y: 2.22,
        w: 2.4,
        h: 0.42,
        fontFace: FONT_MONO,
        fontSize: 24,
        bold: true,
        color: C.emeraldSoft,
        margin: 0,
      });
      s.addText(k.note, {
        x: kx + 0.22,
        y: 2.66,
        w: 2.4,
        h: 0.22,
        fontFace: FONT,
        fontSize: 9.5,
        color: C.textMuted,
        margin: 0,
      });
      kx += 3.065;
    }

    // Left: Synthetic Generation & Scaling
    addCard(s, 0.65, 3.24, 5.85, 3.5, { fill: C.card });
    s.addText('1. Synthetic Training Data & Scaling', {
      x: 0.95,
      y: 3.48,
      w: 5.2,
      h: 0.34,
      fontFace: FONT,
      fontSize: 15,
      bold: true,
      color: C.text,
      margin: 0,
    });

    const leftBullets = [
      ['Regime 0 — Ideal Cluster', 'Gaussian sampling centered on crop optimal values with high water reserve (68–98%).'],
      ['Regime 1 — Moderate Drift', '1 primary parameter excursion plus 60% chance of secondary drift so the Moderate class stays well-represented.'],
      ['Regime 2 — Critical Stress', '3+ simultaneous parameter excursions with depleted tank levels (8–53%).'],
      ['Z-Score Standardization', 'StandardScaler fits ONLY on the training split (μ, σ) to prevent data leakage into the 25% test set.'],
    ];
    let by = 3.96;
    for (const [h, b] of leftBullets) {
      s.addText(`●  ${h}`, {
        x: 0.95,
        y: by,
        w: 5.2,
        h: 0.24,
        fontFace: FONT,
        fontSize: 11,
        bold: true,
        color: C.emeraldSoft,
        margin: 0,
      });
      s.addText(b, {
        x: 1.15,
        y: by + 0.24,
        w: 5.05,
        h: 0.4,
        fontFace: FONT,
        fontSize: 9.8,
        color: C.textMuted,
        margin: 0,
      });
      by += 0.67;
    }

    // Right: Hardened CSV Upload Pipeline
    addCard(s, 6.83, 3.24, 5.85, 3.5, { fill: C.card });
    s.addText('2. Custom CSV Upload Pipeline', {
      x: 7.13,
      y: 3.48,
      w: 5.2,
      h: 0.34,
      fontFace: FONT,
      fontSize: 15,
      bold: true,
      color: C.text,
      margin: 0,
    });

    const rightBullets = [
      ['Encoding & Delimiters', 'Auto-strips UTF-8 BOM and detects comma, semicolon, or tab delimiters with quoted-field support.'],
      ['Smart Column Mapping', 'Strips unit suffixes (°C, ppm, %), handles headerless CSVs, and avoids mapping "water_temp" to water level.'],
      ['EC-to-TDS Auto Conversion', 'Automatically converts mS/cm electrical conductivity values to ppm (× 500) and fills omitted columns with crop ideals.'],
      ['Scale & Diagnostics', 'Supports 15 MB uploads, min 12 rows, even downsampling above 2,000 rows, and clear detected-column error messages.'],
    ];
    by = 3.96;
    for (const [h, b] of rightBullets) {
      s.addText(`●  ${h}`, {
        x: 7.13,
        y: by,
        w: 5.2,
        h: 0.24,
        fontFace: FONT,
        fontSize: 11,
        bold: true,
        color: C.sky,
        margin: 0,
      });
      s.addText(b, {
        x: 7.33,
        y: by + 0.24,
        w: 5.05,
        h: 0.4,
        fontFace: FONT,
        fontSize: 9.8,
        color: C.textMuted,
        margin: 0,
      });
      by += 0.67;
    }

    s.addNotes(
      'Explain two key ML engineering details: first, why we used balanced 3-regime generation — without Regime 1 specifically targeting Moderate excursions, real datasets tend to starve the middle class. Second, StandardScaler is fit strictly on the 75% training split to avoid data leakage. We also built a resilient CSV parser so guides or students can upload real Excel/sensor CSV exports and retrain all 3 models live.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 7 — The 3 Machine Learning Models (Built From Scratch)
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '06 · Algorithms',
      'Three ML Models Implemented From Scratch in TypeScript',
      'No external black-box ML libraries — every optimizer, kernel, and matrix solver runs transparently on the server.',
      7,
      TOTAL
    );

    const modelCards = [
      {
        title: 'Support Vector Machine',
        short: 'SVM',
        accent: C.sky,
        arch: 'One-vs-Rest RBF Kernel (3 binary classifiers)',
        math: 'K(x, x\') = exp( −γ ‖x − x\'‖² )',
        solver: 'Simplified SMO dual coordinate ascent',
        params: 'C = 2.5  ·  γ = 0.35  ·  RBF / Linear toggle',
        pros: [
          'Strong maximum-margin boundaries',
          'Handles non-linear clusters via RBF kernel',
          'Deterministic support-vector representation',
        ],
        tradeoff: 'Higher RMSE on continuous score estimation (~15 pts) due to margin-based probabilities.',
        x: 0.65,
      },
      {
        title: 'Artificial Neural Network',
        short: 'ANN (MLP)',
        accent: C.emerald,
        arch: '5 → 20 → 12 → 3 softmax + score head',
        math: 'θ ← θ − lr · m̂ / (√v̂ + ε)   (Adam)',
        solver: 'Backpropagation + Adam + L2 (1e−4)',
        params: 'Tanh / ReLU  ·  85 epochs  ·  lr = 0.025',
        pros: [
          'Learns smooth 5-sensor feature interactions',
          'Dual head: class probabilities + 0–100 score',
          'Highest Macro F1 & Accuracy across all crops',
        ],
        tradeoff: 'Iterative training takes ~400–500 ms per crop (still under half a second).',
        x: 4.78,
        winner: true,
      },
      {
        title: 'Extreme Learning Machine',
        short: 'ELM',
        accent: C.amber,
        arch: 'SLFN · 48 random hidden neurons',
        math: 'β = (HᵀH + λI)⁻¹ HᵀY',
        solver: 'Closed-form Ridge pseudoinverse solver',
        params: 'Sigmoid / Tanh / ReLU  ·  λ = 0.05',
        pros: [
          'Zero iterative epochs — trains in ~3–24 ms',
          '20–185× faster than ANN/SVM retraining',
          'Ideal for edge/resource-limited hardware',
        ],
        tradeoff: 'Random fixed hidden weights yield slightly lower Macro F1 than tuned ANN.',
        x: 8.91,
      },
    ];

    for (const m of modelCards) {
      addCard(s, m.x, 1.82, 3.77, 4.92, {
        fill: C.card,
        border: m.winner ? C.emerald : C.border,
      });
      s.addShape('rect', {
        x: m.x,
        y: 1.82,
        w: 3.77,
        h: 0.09,
        fill: { color: m.accent },
        line: { color: m.accent, width: 0 },
      });

      s.addText(m.short + (m.winner ? '  ·  RECOMMENDED' : ''), {
        x: m.x + 0.24,
        y: 2.06,
        w: 3.3,
        h: 0.24,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: m.accent,
        margin: 0,
      });
      s.addText(m.title, {
        x: m.x + 0.24,
        y: 2.32,
        w: 3.3,
        h: 0.36,
        fontFace: FONT,
        fontSize: 15.5,
        bold: true,
        color: C.text,
        margin: 0,
      });

      // Math box
      s.addShape('roundRect', {
        x: m.x + 0.24,
        y: 2.8,
        w: 3.29,
        h: 0.56,
        rectRadius: 0.05,
        fill: { color: C.bgAlt },
        line: { color: C.border, width: 0.75 },
      });
      s.addText(m.math, {
        x: m.x + 0.28,
        y: 2.8,
        w: 3.21,
        h: 0.56,
        fontFace: FONT_MONO,
        fontSize: 10,
        color: C.white,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });

      const meta = [
        ['Architecture:', m.arch],
        ['Solver:', m.solver],
        ['Defaults:', m.params],
      ];
      let my = 3.52;
      for (const [label, val] of meta) {
        s.addText(label, {
          x: m.x + 0.24,
          y: my,
          w: 3.3,
          h: 0.2,
          fontFace: FONT,
          fontSize: 9,
          bold: true,
          color: C.textDim,
          margin: 0,
        });
        s.addText(val, {
          x: m.x + 0.24,
          y: my + 0.19,
          w: 3.3,
          h: 0.24,
          fontFace: FONT,
          fontSize: 10,
          color: C.text,
          margin: 0,
        });
        my += 0.48;
      }

      s.addText('STRENGTHS', {
        x: m.x + 0.24,
        y: 5.02,
        w: 3.3,
        h: 0.2,
        fontFace: FONT,
        fontSize: 8.5,
        bold: true,
        color: m.accent,
        charSpacing: 1.2,
        margin: 0,
      });
      let py = 5.24;
      for (const pro of m.pros) {
        s.addText(`✓  ${pro}`, {
          x: m.x + 0.24,
          y: py,
          w: 3.3,
          h: 0.25,
          fontFace: FONT,
          fontSize: 9.5,
          color: C.textMuted,
          margin: 0,
        });
        py += 0.25;
      }

      s.addText(`Trade-off: ${m.tradeoff}`, {
        x: m.x + 0.24,
        y: 6.1,
        w: 3.29,
        h: 0.5,
        fontFace: FONT,
        fontSize: 8.9,
        italic: true,
        color: C.textDim,
        margin: 0,
      });
    }

    s.addNotes(
      'Highlight that all three models are mathematically implemented from scratch in server/ml/models.ts — no scikit-learn or TensorFlow wrappers. SVM uses One-vs-Rest RBF kernel with simplified SMO. ANN is a 2-hidden-layer MLP with Adam optimization and a dedicated continuous score head. ELM solves output weights analytically in one shot using a Ridge Moore-Penrose pseudoinverse, making it blazingly fast.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 8 — Live Benchmark & Model Selection Formula
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '07 · Model Evaluation',
      'Benchmark Results & Best Model Selection',
      `Live hold-out metrics pulled directly from the trained pipeline (${focusStatus.testSamples} test samples/crop).`,
      8,
      TOTAL
    );

    // Selection formula strip
    addCard(s, 0.65, 1.72, 12.03, 0.62, { fill: C.cardHi, border: C.emerald });
    s.addText(
      'SELECTION FORMULA:   Weighted Score = 0.60 × Macro F1  +  0.40 × Accuracy     →     Macro F1 prioritizes balanced recall across Ideal, Moderate & Critical classes.',
      {
        x: 0.85,
        y: 1.72,
        w: 11.63,
        h: 0.62,
        fontFace: FONT_MONO,
        fontSize: 10.2,
        color: C.emeraldSoft,
        align: 'center',
        valign: 'middle',
        margin: 0,
      }
    );

    // Left: Native grouped bar chart for active crop (or average across crops)
    const chartData = [
      {
        name: 'Accuracy (%)',
        labels: ['SVM', 'ANN (MLP)', 'ELM'],
        values: [
          focusStatus.models.svm.accuracy,
          focusStatus.models.ann.accuracy,
          focusStatus.models.elm.accuracy,
        ],
      },
      {
        name: 'Macro F1 (%)',
        labels: ['SVM', 'ANN (MLP)', 'ELM'],
        values: [
          focusStatus.models.svm.f1Score,
          focusStatus.models.ann.f1Score,
          focusStatus.models.elm.f1Score,
        ],
      },
      {
        name: 'Weighted Score',
        labels: ['SVM', 'ANN (MLP)', 'ELM'],
        values: [
          weightedScore(focusStatus.models.svm.accuracy, focusStatus.models.svm.f1Score),
          weightedScore(focusStatus.models.ann.accuracy, focusStatus.models.ann.f1Score),
          weightedScore(focusStatus.models.elm.accuracy, focusStatus.models.elm.f1Score),
        ],
      },
    ];

    addCard(s, 0.65, 2.54, 5.75, 4.18, { fill: C.card });
    s.addText(`${focusCropName} Hold-Out Comparison`, {
      x: 0.9,
      y: 2.7,
      w: 5.2,
      h: 0.3,
      fontFace: FONT,
      fontSize: 13,
      bold: true,
      color: C.text,
      margin: 0,
    });
    s.addChart('bar', chartData, {
      x: 0.82,
      y: 3.04,
      w: 5.4,
      h: 3.5,
      barDir: 'col',
      barGrouping: 'clustered',
      chartColors: [C.sky, C.emerald, C.amber],
      valAxisMinVal: 60,
      valAxisMaxVal: 100,
      valAxisMajorUnit: 10,
      showLegend: true,
      legendPos: 'b',
      legendColor: C.textMuted,
      legendFontSize: 9,
      catAxisLabelColor: C.text,
      catAxisLabelFontSize: 10,
      valAxisLabelColor: C.textMuted,
      valAxisLabelFontSize: 9,
      valGridLine: { color: C.border, style: 'dash', size: 0.5 },
      catGridLine: { style: 'none' },
      showValue: true,
      dataLabelColor: C.white,
      dataLabelFontSize: 8.5,
      dataLabelFormatCode: '0.0',
    });

    // Right: Full 3-crop benchmark table
    addCard(s, 6.65, 2.54, 6.03, 2.95, { fill: C.card });
    s.addText('All-Crop Live Benchmark Summary', {
      x: 6.9,
      y: 2.7,
      w: 5.5,
      h: 0.3,
      fontFace: FONT,
      fontSize: 13,
      bold: true,
      color: C.text,
      margin: 0,
    });

    const tHead: PptxGenJS.TableRow = ['Crop', 'Model', 'Acc', 'F1', 'RMSE', 'Score'].map((h) => ({
      text: h,
      options: {
        fill: { color: C.cardHi },
        color: C.emeraldSoft,
        bold: true,
        fontSize: 9.2,
        fontFace: FONT,
        align: 'center',
        valign: 'middle',
      },
    }));

    const tRows: PptxGenJS.TableRow[] = [];
    let rowIdx = 0;
    for (const id of crops) {
      const st = statuses[id];
      for (const mid of ['svm', 'ann', 'elm'] as const) {
        const m = st.models[mid];
        const isBest = st.bestModelId === mid;
        const wScore = weightedScore(m.accuracy, m.f1Score);
        const bg = isBest ? C.emeraldDark : rowIdx % 2 === 0 ? C.bgAlt : C.card;
        tRows.push(
          [
            CROP_PROFILES[id].name,
            m.shortName + (isBest ? ' ★' : ''),
            pct(m.accuracy),
            pct(m.f1Score),
            m.rmse.toFixed(1),
            wScore.toFixed(1),
          ].map((val, ci) => ({
            text: val,
            options: {
              fill: { color: bg },
              color: isBest ? C.white : ci <= 1 ? C.text : C.textMuted,
              bold: isBest || ci <= 1,
              fontSize: 8.7,
              fontFace: ci === 0 ? FONT : FONT_MONO,
              align: ci === 0 ? 'left' : 'center',
              valign: 'middle',
            },
          }))
        );
        rowIdx++;
      }
    }

    s.addTable([tHead, ...tRows], {
      x: 6.85,
      y: 3.08,
      w: 5.63,
      rowH: [0.3, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22, 0.22],
      border: { type: 'solid', color: C.border, pt: 0.5 },
      colW: [1.08, 1.05, 0.88, 0.88, 0.86, 0.88],
    });

    // Winner takeaway card
    addCard(s, 6.65, 5.66, 6.03, 1.06, { fill: C.emeraldDark, border: C.emerald });
    const winnerName = focusStatus.models[focusStatus.bestModelId].modelName;
    s.addText(`RECOMMENDED PRIMARY MODEL: ${winnerName.toUpperCase()}`, {
      x: 6.9,
      y: 5.8,
      w: 5.55,
      h: 0.26,
      fontFace: FONT_MONO,
      fontSize: 10,
      bold: true,
      color: C.emeraldSoft,
      margin: 0,
    });
    s.addText(
      'Wins the weighted F1/Accuracy criterion across crops with smooth score regression (~10 pt RMSE). Keep ELM as the instant-retrain baseline and SVM for margin-based consensus voting.',
      {
        x: 6.9,
        y: 6.07,
        w: 5.55,
        h: 0.52,
        fontFace: FONT,
        fontSize: 9.8,
        color: C.white,
        margin: 0,
      }
    );

    s.addNotes(
      'This is the key slide for the guide’s question: "How did you choose the best ML model?" Rather than picking Accuracy alone—which hides errors on the minority Moderate class—we rank models using 0.6 × Macro F1 + 0.4 × Accuracy. As the live benchmark shows, ANN (MLP) consistently wins across Lettuce, Tomato, and Spinach while also cutting score RMSE significantly compared to SVM.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 9 — Training Dynamics, Speed & Confusion Matrix
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '08 · Diagnostics',
      'ANN Convergence, Training Speed & Confusion Matrix',
      `Live diagnostic curves and error distribution for ${focusCropName} (${focusStatus.testSamples} hold-out samples).`,
      9,
      TOTAL
    );

    // Top-left: ANN Loss Curve (line chart)
    addCard(s, 0.65, 1.78, 6.25, 3.05, { fill: C.card });
    s.addText('ANN Training vs. Validation Loss Curve', {
      x: 0.9,
      y: 1.94,
      w: 5.7,
      h: 0.28,
      fontFace: FONT,
      fontSize: 13,
      bold: true,
      color: C.text,
      margin: 0,
    });

    const hist = focusStatus.annHistory;
    const step = Math.max(1, Math.floor(hist.length / 12));
    const sampled = hist.filter((_, idx) => idx % step === 0 || idx === hist.length - 1);
    const lossData = [
      {
        name: 'Train Loss',
        labels: sampled.map((pt) => `E${pt.epoch}`),
        values: sampled.map((pt) => Number(pt.trainLoss.toFixed(3))),
      },
      {
        name: 'Val Loss',
        labels: sampled.map((pt) => `E${pt.epoch}`),
        values: sampled.map((pt) => Number(pt.valLoss.toFixed(3))),
      },
    ];
    s.addChart('line', lossData, {
      x: 0.85,
      y: 2.26,
      w: 5.85,
      h: 2.42,
      chartColors: [C.emerald, C.amber],
      lineSize: 2.2,
      showLegend: true,
      legendPos: 'b',
      legendColor: C.textMuted,
      legendFontSize: 8.5,
      catAxisLabelColor: C.textMuted,
      catAxisLabelFontSize: 8,
      valAxisLabelColor: C.textMuted,
      valAxisLabelFontSize: 8,
      valGridLine: { color: C.border, style: 'dash', size: 0.5 },
      catGridLine: { style: 'none' },
      lineDataSymbol: 'none',
    });

    // Bottom-left: Training Time bar chart
    addCard(s, 0.65, 5.0, 6.25, 1.78, { fill: C.card });
    s.addText('Training Time Comparison (ms — lower is faster)', {
      x: 0.9,
      y: 5.13,
      w: 5.7,
      h: 0.25,
      fontFace: FONT,
      fontSize: 11.5,
      bold: true,
      color: C.text,
      margin: 0,
    });
    const speedData = [
      {
        name: 'Train ms',
        labels: ['ELM', 'SVM', 'ANN (MLP)'],
        values: [
          focusStatus.models.elm.trainingTimeMs,
          focusStatus.models.svm.trainingTimeMs,
          focusStatus.models.ann.trainingTimeMs,
        ],
      },
    ];
    s.addChart('bar', speedData, {
      x: 0.85,
      y: 5.38,
      w: 5.85,
      h: 1.28,
      barDir: 'bar',
      chartColors: [C.emerald],
      showLegend: false,
      catAxisLabelColor: C.text,
      catAxisLabelFontSize: 9.5,
      valAxisLabelColor: C.textMuted,
      valAxisLabelFontSize: 8,
      valGridLine: { color: C.border, style: 'dash', size: 0.5 },
      catGridLine: { style: 'none' },
      showValue: true,
      dataLabelColor: C.white,
      dataLabelFontSize: 9,
      dataLabelFormatCode: '0.0" ms"',
    });

    // Right: ANN Confusion Matrix + Insights
    const bestModel = focusStatus.models[focusStatus.bestModelId];
    const cm = bestModel.confusionMatrix;
    addCard(s, 7.16, 1.78, 5.52, 5.0, { fill: C.card });
    s.addText(`${bestModel.shortName} 3×3 Confusion Matrix (${focusCropName})`, {
      x: 7.42,
      y: 1.96,
      w: 5.0,
      h: 0.3,
      fontFace: FONT,
      fontSize: 13.5,
      bold: true,
      color: C.text,
      margin: 0,
    });
    s.addText('Rows = Actual Ground Truth  ·  Columns = Predicted Class', {
      x: 7.42,
      y: 2.27,
      w: 5.0,
      h: 0.24,
      fontFace: FONT,
      fontSize: 9.5,
      color: C.textMuted,
      margin: 0,
    });

    const cmHead: PptxGenJS.TableRow = [
      'Actual \\ Pred',
      'Ideal',
      'Moderate',
      'Critical',
    ].map((t) => ({
      text: t,
      options: {
        fill: { color: C.cardHi },
        color: C.emeraldSoft,
        bold: true,
        fontSize: 10,
        fontFace: FONT,
        align: 'center',
        valign: 'middle',
      },
    }));

    const labels = ['Ideal', 'Moderate', 'Critical'];
    const cmRows: PptxGenJS.TableRow[] = cm.map((row, rIdx) => [
      {
        text: labels[rIdx],
        options: {
          fill: { color: C.cardHi },
          color: C.text,
          bold: true,
          fontSize: 10,
          fontFace: FONT,
          align: 'center',
          valign: 'middle',
        },
      },
      ...row.map((val, cIdx) => {
        const diag = rIdx === cIdx;
        return {
          text: String(val),
          options: {
            fill: { color: diag ? C.emeraldDark : val > 0 ? '2A1A22' : C.bgAlt },
            color: diag ? C.emeraldSoft : val > 0 ? C.rose : C.textDim,
            bold: diag || val > 0,
            fontSize: 15,
            fontFace: FONT_MONO,
            align: 'center' as const,
            valign: 'middle' as const,
          },
        };
      }),
    ]);

    s.addTable([cmHead, ...cmRows], {
      x: 7.42,
      y: 2.66,
      w: 5.0,
      rowH: [0.44, 0.72, 0.72, 0.72],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      colW: [1.4, 1.2, 1.2, 1.2],
    });

    // Key metric summary below CM
    const metricsList = [
      ['Precision', pct(bestModel.precision)],
      ['Recall', pct(bestModel.recall)],
      ['RMSE', `${bestModel.rmse.toFixed(2)} pts`],
      ['MAE', `${bestModel.mae.toFixed(2)} pts`],
    ];
    let mx = 7.42;
    for (const [ml, mv] of metricsList) {
      s.addShape('roundRect', {
        x: mx,
        y: 5.54,
        w: 1.15,
        h: 0.88,
        rectRadius: 0.05,
        fill: { color: C.bgAlt },
        line: { color: C.border, width: 0.75 },
      });
      s.addText(ml, {
        x: mx,
        y: 5.64,
        w: 1.15,
        h: 0.24,
        fontFace: FONT,
        fontSize: 8.5,
        color: C.textDim,
        align: 'center',
        margin: 0,
      });
      s.addText(mv, {
        x: mx,
        y: 5.9,
        w: 1.15,
        h: 0.36,
        fontFace: FONT_MONO,
        fontSize: 12,
        bold: true,
        color: C.emeraldSoft,
        align: 'center',
        margin: 0,
      });
      mx += 1.28;
    }

    s.addNotes(
      'On the left, the ANN loss curve shows smooth convergence of training and validation loss with minimal overfitting thanks to L2 regularization. Below it, ELM stands out for speed—finishing in just a few milliseconds via closed-form math. On the right, the confusion matrix proves that almost all predictions land cleanly on the diagonal (correct class), and any rare errors only cross adjacent boundaries (e.g., Moderate ↔ Ideal), never confusing Ideal with Critical.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 10 — Real-Time Hardware Integration
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '09 · IoT & Hardware',
      'Dual-Transport Arduino & ESP32 Hardware Integration',
      'Two production-ready ways to connect physical sensors and relays—with zero manual firmware boilerplate.',
      10,
      TOTAL
    );

    // Option A: USB Serial
    addCard(s, 0.65, 1.82, 5.75, 3.65, { fill: C.card });
    s.addShape('rect', {
      x: 0.65,
      y: 1.82,
      w: 5.75,
      h: 0.08,
      fill: { color: C.sky },
      line: { color: C.sky, width: 0 },
    });
    s.addText('OPTION A  ·  WIRED BENCH SETUP', {
      x: 0.95,
      y: 2.08,
      w: 5.1,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 9.5,
      bold: true,
      color: C.sky,
      margin: 0,
    });
    s.addText('Arduino Uno / Nano via USB Serial', {
      x: 0.95,
      y: 2.34,
      w: 5.1,
      h: 0.36,
      fontFace: FONT,
      fontSize: 16.5,
      bold: true,
      color: C.text,
      margin: 0,
    });
    const optA = [
      'Uses Web Serial API right inside Chrome / Edge (no extra driver apps).',
      'Streams JSON packets every 3s at 9600 baud from the flashed .ino sketch.',
      'Bidirectional: toggling a relay in the UI writes commands straight back over USB.',
      'Ideal for reliable classroom/lab live demonstrations with no Wi-Fi dropouts.',
    ];
    let ay = 2.86;
    for (const line of optA) {
      s.addText(`●  ${line}`, {
        x: 0.95,
        y: ay,
        w: 5.1,
        h: 0.48,
        fontFace: FONT,
        fontSize: 10.5,
        color: C.textMuted,
        margin: 0,
      });
      ay += 0.54;
    }

    // Option B: Wi-Fi HTTPS
    addCard(s, 6.93, 1.82, 5.75, 3.65, { fill: C.card, border: C.emerald });
    s.addShape('rect', {
      x: 6.93,
      y: 1.82,
      w: 5.75,
      h: 0.08,
      fill: { color: C.emerald },
      line: { color: C.emerald, width: 0 },
    });
    s.addText('OPTION B  ·  REMOTE GREENHOUSE', {
      x: 7.23,
      y: 2.08,
      w: 5.1,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 9.5,
      bold: true,
      color: C.emeraldSoft,
      margin: 0,
    });
    s.addText('ESP32 via Wi-Fi HTTPS REST API', {
      x: 7.23,
      y: 2.34,
      w: 5.1,
      h: 0.36,
      fontFace: FONT,
      fontSize: 16.5,
      bold: true,
      color: C.text,
      margin: 0,
    });
    const optB = [
      'Standalone ESP32 sketch uses WiFiClientSecure for HTTPS cloud endpoints.',
      'Posts JSON sensor readings to POST /api/hardware/ingest every 3 seconds.',
      'Protected by timing-safe X-Device-Token authentication (rotatable in UI).',
      'Response payload returns live relay states for instant 4-channel actuation.',
    ];
    ay = 2.86;
    for (const line of optB) {
      s.addText(`●  ${line}`, {
        x: 7.23,
        y: ay,
        w: 5.1,
        h: 0.48,
        fontFace: FONT,
        fontSize: 10.5,
        color: C.textMuted,
        margin: 0,
      });
      ay += 0.54;
    }

    // Bottom security & resilience bar
    addCard(s, 0.65, 5.68, 12.03, 1.08, { fill: C.cardHi });
    const features = [
      ['15s Stale Watchdog', 'Marks board stale if packets stop arriving so stale data is never mistaken for live.'],
      ['Built-In Firmware Generator', 'One-click copy/download of pre-configured Arduino Uno & ESP32 .ino sketches.'],
      ['Bench Test Mode', 'Simulate authenticated hardware packets without sensors wired to test UI flow.'],
    ];
    let fx = 0.92;
    for (const [ft, fd] of features) {
      s.addText(ft, {
        x: fx,
        y: 5.84,
        w: 3.65,
        h: 0.28,
        fontFace: FONT,
        fontSize: 11.5,
        bold: true,
        color: C.emeraldSoft,
        margin: 0,
      });
      s.addText(fd, {
        x: fx,
        y: 6.13,
        w: 3.65,
        h: 0.5,
        fontFace: FONT,
        fontSize: 9.8,
        color: C.textMuted,
        margin: 0,
      });
      fx += 3.92;
    }

    s.addNotes(
      'Explain that HydroPulse ML supports both wired and wireless hardware seamlessly. For a reliable lab demo, Option A connects an Arduino Uno directly to Chrome via USB Serial—zero Wi-Fi issues. For real greenhouse deployment, Option B uses an ESP32 over Wi-Fi HTTPS protected by a rotatable X-Device-Token checked with timing-safe comparison. Both paths immediately switch the app out of simulation mode into Hardware Live mode.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 11 — Hardware Wiring Pinout & Actuators
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '10 · Wiring & Safety',
      'Sensor & 4-Channel Relay Wiring Reference',
      'Exact pin mapping for both Arduino Uno (5V logic) and ESP32 (3.3V ADC1 safe pins).',
      11,
      TOTAL
    );

    const wHead: PptxGenJS.TableRow = [
      'Component',
      'Role',
      'Arduino Uno',
      'ESP32 Pin',
      'Voltage / Notes',
    ].map((t) => ({
      text: t,
      options: {
        fill: { color: C.cardHi },
        color: C.emeraldSoft,
        bold: true,
        fontSize: 10,
        fontFace: FONT,
        align: 'center',
        valign: 'middle',
      },
    }));

    const wRows: PptxGenJS.TableRow[] = HARDWARE_WIRING.map((w, idx) => {
      const bg = idx % 2 === 0 ? C.card : C.bgAlt;
      return [w.component, w.role, w.unoPin, w.esp32Pin, `${w.voltage}. ${w.notes}`].map((val, ci) => ({
        text: val,
        options: {
          fill: { color: bg },
          color: ci === 0 ? C.text : ci === 2 || ci === 3 ? C.emeraldSoft : C.textMuted,
          bold: ci === 0,
          fontSize: ci === 4 ? 8.8 : 9.5,
          fontFace: ci === 2 || ci === 3 ? FONT_MONO : FONT,
          align: ci === 2 || ci === 3 ? 'center' : 'left',
          valign: 'middle',
        },
      }));
    });

    s.addTable([wHead, ...wRows], {
      x: 0.65,
      y: 1.82,
      w: 12.03,
      rowH: [0.46, 0.72, 0.72, 0.72, 0.72, 0.72],
      border: { type: 'solid', color: C.border, pt: 0.75 },
      colW: [2.5, 2.0, 1.85, 1.95, 3.73],
    });

    // Bottom 4-relay actuator strip
    const relays = [
      ['Refill Motor', '48W · Hydration', 'Solenoid top-up pump when tank drops below min %'],
      ['Circulation Pump', '36W · Nutrients', 'Recirculates NFT solution to keep EC/pH uniform'],
      ['Air Pump', '22W · Oxygenation', 'Dual air-stones sustain dissolved O₂ for roots'],
      ['Grow Lights', '180W · Lighting', 'Full-spectrum LED photoperiod array'],
    ];
    let rx = 0.65;
    for (const [rn, rm, rd] of relays) {
      addCard(s, rx, 6.02, 2.83, 0.88, { fill: C.cardHi });
      s.addText(rn, {
        x: rx + 0.16,
        y: 6.13,
        w: 2.5,
        h: 0.24,
        fontFace: FONT,
        fontSize: 10.5,
        bold: true,
        color: C.text,
        margin: 0,
      });
      s.addText(rm, {
        x: rx + 0.16,
        y: 6.35,
        w: 2.5,
        h: 0.18,
        fontFace: FONT_MONO,
        fontSize: 8.2,
        color: C.emeraldSoft,
        margin: 0,
      });
      s.addText(rd, {
        x: rx + 0.16,
        y: 6.53,
        w: 2.5,
        h: 0.3,
        fontFace: FONT,
        fontSize: 7.8,
        color: C.textMuted,
        margin: 0,
      });
      rx += 3.065;
    }

    s.addNotes(
      'Emphasize electrical safety for the guide: use ADC1 pins (GPIO 34/35) on ESP32 because ADC2 conflicts with Wi-Fi. Add a 1kΩ/2kΩ voltage divider on the HC-SR04 ECHO pin for 3.3V ESP32 safety. Power the 4-channel optocoupled relay coils from an external 5V supply and note that most relay boards are active-LOW (our firmware initializes all relays safely OFF on boot).'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 12 — Hardware Prototype (Physical Bench Setup)
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '11 · Hardware Prototype',
      'Physical Hydroponics Bench Prototype',
      'Complete sensor-to-relay NFT test rig ready for USB Serial (Arduino Uno) or Wi-Fi HTTPS (ESP32).',
      12,
      TOTAL
    );

    // Left: Framed prototype photo (4:3 ratio preserved)
    const px = 0.65;
    const py = 1.78;
    const pw = 6.72;
    const ph = 5.04;
    addCard(s, px - 0.04, py - 0.04, pw + 0.08, ph + 0.08, { fill: C.card, border: C.emerald });
    if (prototypeImg) {
      s.addImage({
        data: prototypeImg,
        x: px,
        y: py,
        w: pw,
        h: ph,
        sizing: { type: 'cover', w: pw, h: ph },
      });
    }

    // Crisp numbered callout pins overlaid at actual component locations (relative % of photo)
    const pins: Array<{ num: string; rx: number; ry: number; color: string }> = [
      { num: '1', rx: 0.42, ry: 0.11, color: C.amber },   // LED grow light bar
      { num: '2', rx: 0.63, ry: 0.39, color: C.sky },     // DHT22
      { num: '3', rx: 0.38, ry: 0.51, color: C.sky },     // HC-SR04 Ultrasonic
      { num: '4', rx: 0.51, ry: 0.63, color: C.emerald }, // pH & TDS probes
      { num: '5', rx: 0.56, ry: 0.78, color: C.amber },   // Submersible pump
      { num: '6', rx: 0.80, ry: 0.76, color: C.rose },    // ESP32 + 4-ch relay
    ];
    for (const pin of pins) {
      const cx = px + pin.rx * pw - 0.16;
      const cy = py + pin.ry * ph - 0.16;
      s.addShape('ellipse', {
        x: cx,
        y: cy,
        w: 0.32,
        h: 0.32,
        fill: { color: C.bg, transparency: 8 },
        line: { color: pin.color, width: 1.75 },
      });
      s.addText(pin.num, {
        x: cx,
        y: cy,
        w: 0.32,
        h: 0.32,
        fontFace: FONT_MONO,
        fontSize: 9.5,
        bold: true,
        color: C.white,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });
    }

    // Right: Legend + Prototype Specs Card
    addCard(s, 7.66, 1.74, 5.02, 5.12, { fill: C.card });
    s.addText('LABELED PROTOTYPE COMPONENTS', {
      x: 7.92,
      y: 1.94,
      w: 4.5,
      h: 0.24,
      fontFace: FONT,
      fontSize: 9.5,
      bold: true,
      color: C.emeraldSoft,
      charSpacing: 1.2,
      margin: 0,
    });

    const legend: Array<{ num: string; title: string; desc: string; color: string }> = [
      { num: '1', title: 'Full-Spectrum LED Grow Bar', desc: 'Automated photoperiod lighting via Relay Ch. 4', color: C.amber },
      { num: '2', title: 'DHT22 Temp & Humidity', desc: 'Mounted at canopy level for microclimate reading', color: C.sky },
      { num: '3', title: 'HC-SR04 Ultrasonic Sensor', desc: 'Top-mounted distance check for tank fill (%)', color: C.sky },
      { num: '4', title: 'Analog pH & TDS Probes', desc: 'Submerged inside nutrient reservoir (25 °C comp.)', color: C.emerald },
      { num: '5', title: 'Submersible NFT Pump', desc: 'Recirculates oxygenated solution through channels', color: C.amber },
      { num: '6', title: 'ESP32 / Arduino + 4-Ch Relay', desc: '3s telemetry TX + isolated actuator switching', color: C.rose },
    ];
    let ly = 2.28;
    for (const item of legend) {
      s.addShape('ellipse', {
        x: 7.92,
        y: ly + 0.04,
        w: 0.3,
        h: 0.3,
        fill: { color: C.bgAlt },
        line: { color: item.color, width: 1.5 },
      });
      s.addText(item.num, {
        x: 7.92,
        y: ly + 0.04,
        w: 0.3,
        h: 0.3,
        fontFace: FONT_MONO,
        fontSize: 9,
        bold: true,
        color: item.color,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });
      s.addText(item.title, {
        x: 8.32,
        y: ly,
        w: 4.1,
        h: 0.22,
        fontFace: FONT,
        fontSize: 10.5,
        bold: true,
        color: C.text,
        margin: 0,
      });
      s.addText(item.desc, {
        x: 8.32,
        y: ly + 0.21,
        w: 4.1,
        h: 0.22,
        fontFace: FONT,
        fontSize: 8.8,
        color: C.textMuted,
        margin: 0,
      });
      ly += 0.56;
    }

    // Compact summary strip at bottom of right card
    s.addShape('roundRect', {
      x: 7.92,
      y: 5.74,
      w: 4.5,
      h: 0.9,
      rectRadius: 0.06,
      fill: { color: C.bgAlt },
      line: { color: C.border, width: 0.75 },
    });
    s.addText('BENCH SPECIFICATIONS', {
      x: 8.08,
      y: 5.84,
      w: 4.2,
      h: 0.2,
      fontFace: FONT,
      fontSize: 8.2,
      bold: true,
      color: C.emeraldSoft,
      charSpacing: 1.1,
      margin: 0,
    });
    s.addText(
      '• Channel: White PVC NFT (4–6 lettuce pods)\n• Reservoir: Clear acrylic tank + RO nutrient water\n• Telemetry: 3s interval  ·  5V external relay supply',
      {
        x: 8.08,
        y: 6.06,
        w: 4.2,
        h: 0.52,
        fontFace: FONT_MONO,
        fontSize: 8.2,
        color: C.textMuted,
        margin: 0,
      }
    );

    s.addNotes(
      'Walk the guide through each numbered component on the prototype rig: (1) full-spectrum LED grow bar controlled by Relay Ch. 4, (2) DHT22 sensor reading canopy temperature and humidity, (3) HC-SR04 ultrasonic sensor mounted above the reservoir to calculate tank water percentage, (4) submerged analog pH and TDS probes monitoring nutrient balance, (5) submersible pump circulating water through the NFT channel, and (6) the ESP32 or Arduino Uno wired to an optocoupled 4-channel relay board.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 13 — Software Prototype (Live Dashboard UI Showcase)
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '12 · Software Prototype',
      'Working Web Dashboard UI Prototype',
      'Actual HydroPulse ML interface built with React 19, Tailwind CSS v4, and live Recharts telemetry.',
      13,
      TOTAL
    );

    // Browser window mockup frame (left 8.55 in wide)
    const wx = 0.65;
    const wy = 1.78;
    const ww = 8.45;
    const wh = 4.98;
    addCard(s, wx, wy, ww, wh, { fill: '0A0E11', border: C.border, radius: 0.08 });

    // Window top chrome bar
    s.addShape('rect', {
      x: wx + 0.02,
      y: wy + 0.02,
      w: ww - 0.04,
      h: 0.34,
      fill: { color: C.bgAlt },
      line: { color: C.border, width: 0 },
    });
    const dots: Array<[string, number]> = [[C.rose, 0], [C.amber, 0.2], [C.emerald, 0.4]];
    for (const [dc, dx] of dots) {
      s.addShape('ellipse', {
        x: wx + 0.16 + dx,
        y: wy + 0.13,
        w: 0.11,
        h: 0.11,
        fill: { color: dc },
        line: { color: dc, width: 0 },
      });
    }
    s.addText('HydroPulse ML  ·  Live Monitoring Console', {
      x: wx + 0.9,
      y: wy + 0.07,
      w: 5.0,
      h: 0.24,
      fontFace: FONT_MONO,
      fontSize: 8.5,
      color: C.textDim,
      margin: 0,
    });

    // Mockup Sidebar
    const sbW = 1.48;
    s.addShape('rect', {
      x: wx + 0.02,
      y: wy + 0.36,
      w: sbW,
      h: wh - 0.38,
      fill: { color: C.bgAlt },
      line: { color: C.border, width: 0.5 },
    });
    s.addText('HydroPulse ML', {
      x: wx + 0.14,
      y: wy + 0.52,
      w: 1.25,
      h: 0.26,
      fontFace: FONT,
      fontSize: 10,
      bold: true,
      color: C.white,
      margin: 0,
    });
    const navItems = ['Dashboard', 'Analytics', 'ML Models', 'Controls', 'Hardware', 'Settings'];
    let ny = wy + 0.92;
    navItems.forEach((lbl, idx) => {
      const act = idx === 0;
      if (act) {
        s.addShape('roundRect', {
          x: wx + 0.1,
          y: ny,
          w: sbW - 0.2,
          h: 0.3,
          rectRadius: 0.04,
          fill: { color: C.emeraldDark },
          line: { color: C.emerald, width: 0.6 },
        });
      }
      s.addText(lbl, {
        x: wx + 0.2,
        y: ny,
        w: 1.15,
        h: 0.3,
        fontFace: FONT,
        fontSize: 8.6,
        bold: act,
        color: act ? C.emeraldSoft : C.textMuted,
        valign: 'middle',
        margin: 0,
      });
      ny += 0.36;
    });
    s.addText('SVM · ANN · ELM', {
      x: wx + 0.14,
      y: wy + wh - 0.32,
      w: 1.25,
      h: 0.2,
      fontFace: FONT_MONO,
      fontSize: 7.2,
      color: C.textDim,
      margin: 0,
    });

    // Main content inside mockup
    const mx = wx + sbW + 0.18;
    const mw = ww - sbW - 0.34;

    // Crop Hero banner inside mockup
    const profile = CROP_PROFILES[activeCrop];
    const heroImg = activeCrop === 'tomato' ? tomatoImg : activeCrop === 'spinach' ? spinachImg : lettuceImg;
    s.addShape('roundRect', {
      x: mx,
      y: wy + 0.52,
      w: mw,
      h: 1.08,
      rectRadius: 0.06,
      fill: { color: C.card },
      line: { color: C.border, width: 0.75 },
    });
    if (heroImg) {
      s.addImage({
        data: heroImg,
        x: mx + 0.08,
        y: wy + 0.6,
        w: 1.72,
        h: 0.92,
        sizing: { type: 'cover', w: 1.72, h: 0.92 },
      });
    }
    s.addText(`${profile.name}  ·  ${profile.stageLabel}`, {
      x: mx + 1.94,
      y: wy + 0.68,
      w: 3.3,
      h: 0.28,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: C.white,
      margin: 0,
    });
    s.addText(`${profile.scientificName}  ·  ${profile.cycleDays}  ·  Poll: 3s`, {
      x: mx + 1.94,
      y: wy + 0.98,
      w: 3.4,
      h: 0.22,
      fontFace: FONT,
      fontSize: 8.2,
      color: C.textMuted,
      margin: 0,
    });
    s.addText('Source: Live Hardware / Simulation Toggle', {
      x: mx + 1.94,
      y: wy + 1.24,
      w: 3.2,
      h: 0.2,
      fontFace: FONT_MONO,
      fontSize: 7.4,
      color: C.sky,
      margin: 0,
    });
    // Health Score box
    s.addShape('roundRect', {
      x: mx + mw - 1.24,
      y: wy + 0.64,
      w: 1.12,
      h: 0.84,
      rectRadius: 0.05,
      fill: { color: C.emeraldDark },
      line: { color: C.emerald, width: 1 },
    });
    s.addText('HEALTH', {
      x: mx + mw - 1.24,
      y: wy + 0.72,
      w: 1.12,
      h: 0.16,
      fontFace: FONT,
      fontSize: 7,
      bold: true,
      color: C.emeraldSoft,
      align: 'center',
      margin: 0,
    });
    s.addText('95 / 100', {
      x: mx + mw - 1.24,
      y: wy + 0.88,
      w: 1.12,
      h: 0.3,
      fontFace: FONT_MONO,
      fontSize: 12,
      bold: true,
      color: C.white,
      align: 'center',
      margin: 0,
    });
    s.addText('● IDEAL', {
      x: mx + mw - 1.24,
      y: wy + 1.2,
      w: 1.12,
      h: 0.18,
      fontFace: FONT_MONO,
      fontSize: 7.5,
      bold: true,
      color: C.emeraldSoft,
      align: 'center',
      margin: 0,
    });

    // 5 Sensor KPI Cards inside mockup
    const sensorsMock = [
      ['Temp', `${(profile.temperature.ideal + 0.4).toFixed(1)} °C`, `${profile.temperature.min}–${profile.temperature.max}`, 0.56],
      ['Humidity', `${(profile.humidity.ideal + 1.8).toFixed(1)} %`, `${profile.humidity.min}–${profile.humidity.max}`, 0.60],
      ['pH Level', `${(profile.ph.ideal + 0.08).toFixed(2)}`, `${profile.ph.min}–${profile.ph.max}`, 0.58],
      ['TDS', `${profile.tds.ideal + 35}`, `${profile.tds.min}–${profile.tds.max}`, 0.59],
      ['Water', '76.5 %', `≥ ${profile.waterLevel.min}%`, 0.76],
    ] as const;
    const kw = (mw - 0.32) / 5;
    sensorsMock.forEach(([label, val, rng, fill], idx) => {
      const kx = mx + idx * (kw + 0.08);
      const ky = wy + 1.74;
      s.addShape('roundRect', {
        x: kx,
        y: ky,
        w: kw,
        h: 0.88,
        rectRadius: 0.05,
        fill: { color: C.card },
        line: { color: C.border, width: 0.6 },
      });
      s.addText(label, {
        x: kx + 0.09,
        y: ky + 0.08,
        w: kw - 0.18,
        h: 0.18,
        fontFace: FONT,
        fontSize: 7.5,
        color: C.textDim,
        margin: 0,
      });
      s.addText(val, {
        x: kx + 0.09,
        y: ky + 0.27,
        w: kw - 0.18,
        h: 0.26,
        fontFace: FONT_MONO,
        fontSize: 10.5,
        bold: true,
        color: C.white,
        margin: 0,
      });
      // Range bar track
      s.addShape('rect', {
        x: kx + 0.09,
        y: ky + 0.57,
        w: kw - 0.18,
        h: 0.06,
        fill: { color: C.bgAlt },
        line: { color: C.border, width: 0 },
      });
      s.addShape('rect', {
        x: kx + 0.09,
        y: ky + 0.57,
        w: (kw - 0.18) * fill,
        h: 0.06,
        fill: { color: C.emerald },
        line: { color: C.emerald, width: 0 },
      });
      s.addText(rng, {
        x: kx + 0.09,
        y: ky + 0.66,
        w: kw - 0.18,
        h: 0.15,
        fontFace: FONT_MONO,
        fontSize: 6.4,
        color: C.textMuted,
        margin: 0,
      });
    });

    // Bottom Left: Live ML Consensus Table
    const botY = wy + 2.78;
    const mlW = mw * 0.6;
    s.addShape('roundRect', {
      x: mx,
      y: botY,
      w: mlW,
      h: 1.98,
      rectRadius: 0.05,
      fill: { color: C.card },
      line: { color: C.border, width: 0.6 },
    });
    s.addText('Live ML Ensemble Inference (SVM · ANN · ELM)', {
      x: mx + 0.16,
      y: botY + 0.12,
      w: mlW - 0.3,
      h: 0.22,
      fontFace: FONT,
      fontSize: 9,
      bold: true,
      color: C.text,
      margin: 0,
    });
    const mModels: Array<[string, string, string, boolean]> = [
      ['SVM (RBF)', pct(focusStatus.models.svm.accuracy), pct(focusStatus.models.svm.f1Score), focusStatus.bestModelId === 'svm'],
      ['ANN (MLP)', pct(focusStatus.models.ann.accuracy), pct(focusStatus.models.ann.f1Score), focusStatus.bestModelId === 'ann'],
      ['ELM (Ridge)', pct(focusStatus.models.elm.accuracy), pct(focusStatus.models.elm.f1Score), focusStatus.bestModelId === 'elm'],
    ];
    let my = botY + 0.44;
    for (const [mName, acc, f1, best] of mModels) {
      s.addShape('roundRect', {
        x: mx + 0.14,
        y: my,
        w: mlW - 0.28,
        h: 0.42,
        rectRadius: 0.04,
        fill: { color: best ? C.emeraldDark : C.bgAlt },
        line: { color: best ? C.emerald : C.border, width: 0.6 },
      });
      s.addText(mName + (best ? '  ★ Best' : ''), {
        x: mx + 0.24,
        y: my,
        w: 1.7,
        h: 0.42,
        fontFace: FONT_MONO,
        fontSize: 8.2,
        bold: true,
        color: best ? C.white : C.text,
        valign: 'middle',
        margin: 0,
      });
      s.addText(`Acc ${acc}  ·  F1 ${f1}`, {
        x: mx + 1.85,
        y: my,
        w: 1.85,
        h: 0.42,
        fontFace: FONT_MONO,
        fontSize: 7.8,
        color: best ? C.emeraldSoft : C.textMuted,
        align: 'right',
        valign: 'middle',
        margin: 0,
      });
      my += 0.49;
    }

    // Bottom Right: Quick Relay Actuators
    const rlX = mx + mlW + 0.14;
    const rlW = mw - mlW - 0.14;
    s.addShape('roundRect', {
      x: rlX,
      y: botY,
      w: rlW,
      h: 1.98,
      rectRadius: 0.05,
      fill: { color: C.card },
      line: { color: C.border, width: 0.6 },
    });
    s.addText('Quick Actuators', {
      x: rlX + 0.14,
      y: botY + 0.12,
      w: rlW - 0.28,
      h: 0.22,
      fontFace: FONT,
      fontSize: 9,
      bold: true,
      color: C.text,
      margin: 0,
    });
    const rels: Array<[string, boolean]> = [
      ['Refill Motor', false],
      ['Circulation', true],
      ['Air Pump', true],
      ['Grow Lights', true],
    ];
    let ry = botY + 0.44;
    for (const [rLabel, isOn] of rels) {
      s.addText(rLabel, {
        x: rlX + 0.16,
        y: ry,
        w: rlW - 0.9,
        h: 0.28,
        fontFace: FONT,
        fontSize: 8.2,
        color: C.textMuted,
        valign: 'middle',
        margin: 0,
      });
      s.addShape('roundRect', {
        x: rlX + rlW - 0.68,
        y: ry + 0.04,
        w: 0.52,
        h: 0.22,
        rectRadius: 0.04,
        fill: { color: isOn ? C.emeraldDark : C.bgAlt },
        line: { color: isOn ? C.emerald : C.border, width: 0.6 },
      });
      s.addText(isOn ? 'ON' : 'OFF', {
        x: rlX + rlW - 0.68,
        y: ry + 0.04,
        w: 0.52,
        h: 0.22,
        fontFace: FONT_MONO,
        fontSize: 7.2,
        bold: true,
        color: isOn ? C.emeraldSoft : C.textDim,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });
      ry += 0.36;
    }

    // Right Column: 6 Implemented Modules overview
    addCard(s, 9.32, 1.78, 3.36, 4.98, { fill: C.card });
    s.addText('6 IMPLEMENTED APP MODULES', {
      x: 9.56,
      y: 2.0,
      w: 2.9,
      h: 0.24,
      fontFace: FONT,
      fontSize: 9.5,
      bold: true,
      color: C.emeraldSoft,
      charSpacing: 1.1,
      margin: 0,
    });
    const modules = [
      ['Dashboard', 'Live 5-sensor telemetry, range bars & consensus'],
      ['Analytics', '6h–48h Recharts trends & nutrient actions'],
      ['ML Models', 'Hyperparams, CSV upload, What-If & matrices'],
      ['Controls', '4 relays, manual override & audit log'],
      ['Hardware', 'USB Serial, Wi-Fi token & .ino sketches'],
      ['Settings', '6 languages, theme, thresholds & PPT export'],
    ];
    let modY = 2.38;
    for (const [mt, md] of modules) {
      s.addShape('rect', {
        x: 9.56,
        y: modY + 0.05,
        w: 0.06,
        h: 0.44,
        fill: { color: C.emerald },
        line: { color: C.emerald, width: 0 },
      });
      s.addText(mt, {
        x: 9.74,
        y: modY,
        w: 2.75,
        h: 0.22,
        fontFace: FONT,
        fontSize: 10.5,
        bold: true,
        color: C.text,
        margin: 0,
      });
      s.addText(md, {
        x: 9.74,
        y: modY + 0.22,
        w: 2.75,
        h: 0.36,
        fontFace: FONT,
        fontSize: 8.6,
        color: C.textMuted,
        margin: 0,
      });
      modY += 0.68;
    }

    s.addNotes(
      'This slide previews the working HydroPulse ML web console before switching to the live browser demo. Point out the 6 navigation modules on the left, the live health score and 5 sensor cards with crop-specific range bars, the live SVM/ANN/ELM comparison showing real accuracy and Macro F1 metrics, and the 4 remote actuator toggles on the right.'
    );
  }

  // ---------------------------------------------------------------------------
  // SLIDE 14 — Demo Flow, Roadmap & Thank You
  // ---------------------------------------------------------------------------
  {
    const s = pptx.addSlide();
    addChrome(
      s,
      '13 · Demo & Roadmap',
      'Live Demo Walkthrough & Future Scope',
      '5-minute project demonstration sequence followed by production enhancements.',
      14,
      TOTAL
    );

    // Left: 5-min demo steps
    addCard(s, 0.65, 1.82, 6.25, 4.3, { fill: C.card });
    s.addText('5-MINUTE LIVE DEMO SEQUENCE', {
      x: 0.95,
      y: 2.06,
      w: 5.5,
      h: 0.24,
      fontFace: FONT,
      fontSize: 10,
      bold: true,
      color: C.emeraldSoft,
      charSpacing: 1.3,
      margin: 0,
    });

    const steps = [
      ['1', 'Dashboard Tour', 'Switch Lettuce → Tomato → Spinach; show 5 live sensors & health score.'],
      ['2', 'Analytics & Advice', 'Show 6h–48h Recharts trends, deduction breakdown & nutrient actions.'],
      ['3', 'ML Studio & CSV', 'Compare SVM / ANN / ELM, point out ANN winner, run What-If stress test.'],
      ['4', 'Controls & Override', 'Inject a stress reading (e.g. pH 4.9), watch consensus drop to Critical.'],
      ['5', 'Hardware Bridge', 'Show Arduino/ESP32 sketches, pinout, pairing token & live packet ingest.'],
      ['6', 'Settings & Export', 'Toggle dark/light theme, 6 languages, JSON/CSV snapshot & PPT download.'],
    ];
    let sy = 2.42;
    for (const [n, st, sd] of steps) {
      s.addShape('roundRect', {
        x: 0.95,
        y: sy,
        w: 0.36,
        h: 0.36,
        rectRadius: 0.05,
        fill: { color: C.emeraldDark },
        line: { color: C.emerald, width: 1 },
      });
      s.addText(n, {
        x: 0.95,
        y: sy,
        w: 0.36,
        h: 0.36,
        fontFace: FONT_MONO,
        fontSize: 10.5,
        bold: true,
        color: C.emeraldSoft,
        align: 'center',
        valign: 'middle',
        margin: 0,
      });
      s.addText(st, {
        x: 1.44,
        y: sy - 0.02,
        w: 5.1,
        h: 0.22,
        fontFace: FONT,
        fontSize: 11,
        bold: true,
        color: C.text,
        margin: 0,
      });
      s.addText(sd, {
        x: 1.44,
        y: sy + 0.2,
        w: 5.1,
        h: 0.24,
        fontFace: FONT,
        fontSize: 9.4,
        color: C.textMuted,
        margin: 0,
      });
      sy += 0.58;
    }

    // Right: Future Scope
    addCard(s, 7.16, 1.82, 5.52, 4.3, { fill: C.card });
    s.addText('FUTURE ENHANCEMENTS', {
      x: 7.46,
      y: 2.06,
      w: 5.0,
      h: 0.24,
      fontFace: FONT,
      fontSize: 10,
      bold: true,
      color: C.sky,
      charSpacing: 1.3,
      margin: 0,
    });

    const future = [
      ['Persistent Time-Series DB', 'Connect PostgreSQL / MongoDB to persist months of multi-crop telemetry across restarts.'],
      ['Closed-Loop Auto-Dosing', 'Automatic server-side relay rules (e.g. auto-refill <25%, pH-up/down peristaltic dosing).'],
      ['MQTT & OTA Firmware', 'Switch high-frequency field rigs to MQTT brokers with over-the-air ESP32 updates.'],
      ['Production Deployment', 'Deploy Node.js backend to Cloud Run / Render with persistent env token & custom domain.'],
    ];
    let fy = 2.48;
    for (const [ft, fd] of future) {
      s.addShape('rect', {
        x: 7.46,
        y: fy + 0.06,
        w: 0.07,
        h: 0.54,
        fill: { color: C.sky },
        line: { color: C.sky, width: 0 },
      });
      s.addText(ft, {
        x: 7.68,
        y: fy,
        w: 4.7,
        h: 0.26,
        fontFace: FONT,
        fontSize: 11.5,
        bold: true,
        color: C.text,
        margin: 0,
      });
      s.addText(fd, {
        x: 7.68,
        y: fy + 0.26,
        w: 4.7,
        h: 0.44,
        fontFace: FONT,
        fontSize: 9.8,
        color: C.textMuted,
        margin: 0,
      });
      fy += 0.88;
    }

    // Closing Thank You banner
    addCard(s, 0.65, 6.26, 12.03, 0.64, { fill: C.emeraldDark, border: C.emerald });
    s.addText('Thank You!   ·   Questions & Live Demonstration', {
      x: 0.85,
      y: 6.26,
      w: 11.63,
      h: 0.64,
      fontFace: FONT,
      fontSize: 16,
      bold: true,
      color: C.white,
      align: 'center',
      valign: 'middle',
      margin: 0,
    });

    s.addNotes(
      'Wrap up by running the live 5-minute demo right inside the browser: start on the Dashboard switching crops, visit Analytics for historical charts, open ML Models to show live ANN/SVM/ELM comparison and What-If stress simulation, test Manual Override in Controls, then show the ready-to-flash Arduino/ESP32 code in Hardware. Thank the guide and invite questions!'
    );
  }

  const output = await pptx.write({ outputType: 'nodebuffer' });
  return Buffer.isBuffer(output) ? output : Buffer.from(output as Uint8Array);
}
