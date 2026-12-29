# HydroPulse ML

**Smart Hydroponics Monitoring, Multi-Model Machine Learning & Real-Time Hardware Integration**

HydroPulse ML is a full-stack web platform for monitoring hydroponic crops (**Lettuce**, **Tomato**, and **Spinach**) in real time, evaluating crop health with a transparent scoring engine, training and comparing three machine learning models implemented from scratch in TypeScript (**SVM**, **ANN**, and **ELM**), and bridging live **Arduino Uno** or **ESP32** sensor/relay hardware.

## Live Demo & Links

- **Live App:** [https://hydropulse-ml.ai.studio](https://hydropulse-ml.ai.studio)
- **GitHub Repository:** [https://github.com/donaravilla-cmd/hydropulse-ml](https://github.com/donaravilla-cmd/hydropulse-ml)

---

## Key Features

- **Live Environmental Monitoring:** Tracks **Temperature (°C)**, **Humidity (%)**, **pH**, **TDS (ppm)**, and **Water Level (%)** with configurable 1s–10s polling, crop-specific range bars, and instant crop switching.
- **Deterministic Health Score & Recommendations:** Scores every reading from `0–100` (`Ideal > 70`, `Moderate 40–70`, `Critical < 40`) and generates prioritized corrective actions (`High` / `Medium` / `Low`).
- **Historical Analytics:** Interactive 6h / 12h / 24h / 48h Recharts time-series trends with CSV dataset export.
- **From-Scratch ML Studio (`server/ml/`):** Trains and evaluates **Support Vector Machine (SVM)**, **Artificial Neural Network (ANN / MLP)**, and **Extreme Learning Machine (ELM)** with zero Python or external ML library dependencies.
  - Tune hyperparameters interactively (`C`, `γ`, kernel, hidden units, epochs, learning rate, regularization).
  - Upload custom CSV datasets (supports UTF-8 BOM, `,`/`;`/`\t` delimiters, quoted fields, unit suffixes, headerless files, and automatic EC `mS/cm → ppm × 500` conversion).
  - Inspect accuracy, precision, recall, Macro F1, RMSE, MAE, training time, ANN loss curve, 3×3 confusion matrices, and run live **What-If** stress simulations.
- **Dual-Transport Hardware Integration:**
  - **Option A — USB Serial (Arduino Uno / Nano / Mega):** Connect directly from Chrome or Edge using the **Web Serial API** (9600 baud) with bidirectional relay commands.
  - **Option B — Wi-Fi HTTPS (ESP32):** Standalone REST telemetry (`POST /api/hardware/ingest` and `GET /api/hardware/commands`) protected by timing-safe `X-Device-Token` authentication and a 15-second stale packet watchdog.
  - Includes a built-in `.ino` firmware generator (copy/download), wiring pinout guide, and bench test packet simulator.
- **Remote Actuator Controls & Audit Log:** Toggle 4 physical relays (`Refill Motor`, `Circulation Pump`, `Air Pump`, `Grow Lights`), inject manual sensor overrides (45-second hold), and review control audit history.
- **Editable PowerPoint Export:** Download a 14-slide `.pptx` presentation (`GET /api/presentation/pptx`) embedded with live trained model metrics, native editable charts, hardware & software prototype visuals, crop photos, wiring tables, and presenter speaker notes.
- **Settings & Localization:** Dark/light theme, **6 languages** (`en`, `es`, `fr`, `de`, `ja`, `zh`), custom per-crop alert thresholds, auto-lighting schedule, JSON/CSV snapshots, and system reset.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, Vite, TypeScript, Tailwind CSS v4, Recharts, Lucide React |
| Backend | Node.js, Express, TypeScript (`tsx` in dev) |
| Machine Learning | Pure TypeScript (`StandardScaler`, One-vs-Rest RBF/Linear SVM, MLP + Adam, Ridge ELM) |
| Hardware | Arduino Uno/Nano (Web Serial API), ESP32 (`WiFiClientSecure` HTTPS), 4-ch Optocoupled Relay |
| Presentation Export | `pptxgenjs` (14-slide widescreen `.pptx` with prototypes, native charts & notes) |

---

## Supported Crops & Ideal Ranges

| Crop | Temperature (°C) | Humidity (%) | pH Range | TDS (ppm) | Min Water (%) |
| --- | :---: | :---: | :---: | :---: | :---: |
| **Lettuce** (*Lactuca sativa*) | 18–25 (ideal 21) | 50–70 (ideal 60) | 5.5–6.5 (ideal 6.0) | 800–1200 (ideal 1000) | ≥ 40% (ideal 80%) |
| **Tomato** (*Solanum lycopersicum*) | 20–28 (ideal 24) | 60–80 (ideal 70) | 6.0–6.8 (ideal 6.4) | 1200–1800 (ideal 1500) | ≥ 45% (ideal 82%) |
| **Spinach** (*Spinacia oleracea*) | 15–22 (ideal 18) | 55–75 (ideal 65) | 5.5–6.8 (ideal 6.2) | 900–1300 (ideal 1100) | ≥ 40% (ideal 78%) |

---

## Health Score Calculation

Every reading starts at **100** and subtracts parameter penalties (clamped to `0–100`):

```text
HealthScore = clamp(100 - d_Temp - d_Humidity - d_pH - d_TDS - d_WaterLevel, 0, 100)
```

| Parameter | Out of Range | Mild Drift | Optimal Zone |
| --- | :---: | :---: | :---: |
| Temperature | `−25` (`< min` or `> max`) | `−10` (`\|Δ\| > 3.0 °C`) | `0` |
| Humidity | `−25` (`< min` or `> max`) | `−10` (`\|Δ\| > 10 %`) | `0` |
| pH Level | `−25` (`< min` or `> max`) | `−10` (`\|Δ\| > 0.30 pH`) | `0` |
| TDS (ppm) | `−25` (`< min` or `> max`) | `−10` (`\|Δ\| > 100 ppm`) | `0` |
| Water Level | `−15` (`< 20%`) | `−5` (`< crop min %`) | `0` |

- **Ideal:** `score > 70`
- **Moderate:** `40 ≤ score ≤ 70`
- **Critical:** `score < 40`

---

## Machine Learning Pipeline

All three crops are pre-trained on server startup using **600 balanced samples per crop** across three regimes (Ideal, Moderate drift, Critical stress) with a **75% / 25% train/test split**. `StandardScaler` is fit strictly on the training split to prevent data leakage.

| Model | Implementation | Key Strength |
| --- | --- | --- |
| **SVM** | One-vs-Rest RBF/Linear kernel via simplified SMO dual coordinate ascent | Strong max-margin decision boundaries |
| **ANN (MLP)** | 2-hidden-layer network (`5 → 20 → 12 → 3` + score head), Adam optimizer, L2 = `1e-4` | Best overall Macro F1, Accuracy & continuous score RMSE |
| **ELM** | Single-hidden-layer feedforward network (`48` random neurons) solved via Ridge pseudoinverse | Ultra-fast one-shot training (~2–25 ms) |

### Best Model Selection Formula

Models are ranked with a balanced weighted score favoring recall across all three classes (`Ideal`, `Moderate`, `Critical`):

```text
WeightedScore = 0.60 × MacroF1 + 0.40 × Accuracy
```

Across default benchmarks, **ANN (MLP)** ranks as the recommended primary model on all three crops, while **ELM** serves as the rapid-retraining baseline and **SVM** contributes margin-based consensus voting.

---

## Hardware Wiring Pinout

| Component | Role | Arduino Uno | ESP32 Pin | Notes |
| --- | --- | :---: | :---: | --- |
| DHT22 / AM2302 | Air Temp & Humidity | `D2` | `GPIO 4` | Use 10 kΩ pull-up resistor |
| Analog pH Probe (PH-4502C) | Solution acidity | `A0` | `GPIO 34` (ADC1) | Calibrate with pH 4.0 & 7.0 buffers; use 3.3V divider on ESP32 |
| Analog TDS Meter | Nutrient ppm | `A1` | `GPIO 35` (ADC1) | Temperature-compensate relative to 25 °C |
| HC-SR04 Ultrasonic | Tank water level (%) | `TRIG D9 · ECHO D10` | `TRIG GPIO 18 · ECHO GPIO 19` | Use 1 kΩ / 2 kΩ voltage divider on ECHO for ESP32 |
| 4-Channel Opto Relay | Refill · Circ · Air · Lights | `D4, D5, D6, D7` | `GPIO 23, 22, 21, 17` | External 5V coil supply; typically active-LOW |

> **Safety Note:** Always isolate AC pump/light loads with an optocoupled relay board and keep all microcontroller electronics away from moisture. Never use ESP32 ADC2 pins while Wi-Fi is active.

---

## Project Structure

```text
├── server.ts                  # Express server, REST API, hardware auth, Vite dev middleware
├── server/
│   ├── presentation.ts        # Dynamic 14-slide PowerPoint (.pptx) generator
│   └── ml/
│       ├── math.ts            # PRNG, StandardScaler, activations, linear solver, metrics
│       ├── models.ts          # MulticlassSVM, NeuralNetworkMLP, ExtremeLearningMachine
│       └── pipeline.ts        # Balanced dataset generator, CSV parser, ensemble predictor
├── src/
│   ├── App.tsx                # Sidebar, navigation, theme, toast notifications
│   ├── index.css              # Tailwind v4 setup and theme tokens
│   ├── assets/images/         # Crop and facility imagery
│   ├── components/
│   │   ├── DashboardView.tsx  # Live 5-sensor cards, ML consensus, quick relays
│   │   ├── AnalyticsView.tsx  # Historical Recharts graphs & nutrient advice
│   │   ├── MLModelsView.tsx   # Training studio, CSV upload, confusion matrices, What-If
│   │   ├── ControlsView.tsx   # Relay toggles, manual override, audit log
│   │   ├── HardwareView.tsx   # USB Serial / Wi-Fi HTTPS bridge, .ino sketches, pinout
│   │   ├── SettingsView.tsx   # Config, thresholds, i18n, exports & PPT download
│   │   └── ui/Surface.tsx     # Shared layout & status primitives
│   └── lib/
│       ├── arduinoTemplates.ts # Arduino Uno & ESP32 firmware templates + pinout specs
│       ├── hydroponics.ts     # Crop profiles, health scoring & recommendations
│       ├── i18n.ts            # 6-language translation dictionary
│       ├── types.ts           # Shared TypeScript interfaces
│       └── useHydroponics.ts  # React hooks for sensors, controls, ML & hardware bridge
└── package.json
```

---

## Getting Started Locally

### Prerequisites
- **Node.js 22+** (recommended; supports running TypeScript directly via `node server.ts` and `tsx`)
- **npm**
- Chrome or Edge browser if using the **Web Serial API** for direct Arduino USB connection

### Installation & Development

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Express + Vite dev server on port `3000` |
| `npm run build` | Build the frontend production bundle into `dist/` |
| `npm start` | Start the production Express server (`node server.ts`) |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |

### Environment Variables

Configure these in your host environment (never commit real secrets):

| Variable | Description |
| --- | --- |
| `PORT` | Server port (defaults to `3000`) |
| `NODE_ENV` | Set to `production` to serve static `dist/` assets |
| `HARDWARE_DEVICE_TOKEN` | Optional fixed pairing token (min 8 chars) for ESP32 `X-Device-Token` auth. If omitted, a random token is generated at server startup. |

---

## Key REST API Endpoints

| Method & Endpoint | Description |
| --- | --- |
| `GET /api/health` | Server health probe |
| `GET /api/sensors?crop=lettuce` | Live sensor reading, health score & ML ensemble prediction |
| `POST /api/sensors/manual` | Inject manual sensor override (45s hold) |
| `GET /api/history?hours=24&crop=lettuce` | Historical time-series readings (1–48h) |
| `GET /api/controls` · `POST /api/controls` | Read or toggle the 4 hardware relays |
| `GET /api/ml/status?crop=lettuce` | Current model metrics, loss history & confusion matrices |
| `POST /api/ml/train` | Retrain SVM, ANN & ELM with custom hyperparameters |
| `POST /api/ml/train/csv` | Retrain all 3 models on an uploaded CSV dataset (up to 15 MB) |
| `POST /api/ml/predict` | Run What-If inference across SVM, ANN & ELM |
| `GET /api/ml/dataset?crop=lettuce` | Download current training dataset CSV |
| `GET /api/hardware/status` | Live bridge state, token & recent packet log |
| `POST /api/hardware/mode` | Switch between `simulated` and `hardware` mode |
| `POST /api/hardware/token/rotate` | Regenerate the ESP32 device pairing token |
| `POST /api/hardware/ingest` | Ingest real-time telemetry (`X-Device-Token` required for external devices) |
| `GET /api/hardware/commands` | Fetch current relay states (`X-Device-Token` required for external devices) |
| `GET /api/presentation/pptx?crop=lettuce` | Download editable 14-slide PowerPoint presentation |
| `GET /api/export?crop=lettuce` | Export full JSON system snapshot |
| `POST /api/reset` | Reset simulation sensors, logs, and default models |

---

## Deployment

Because HydroPulse ML uses an Express backend for real-time hardware ingestion, ML training, and `.pptx` generation, deploy it to a **Node.js host** (e.g., **Cloud Run**, **Render**, or **Railway**). Static-only hosts such as GitHub Pages will not run `/api/*` routes.

- **Build command:** `npm run build`
- **Start command:** `npm start`
- **Environment:** `NODE_ENV=production`, `HARDWARE_DEVICE_TOKEN=<your-secure-token>`

---

## Current Limitations & Future Scope

- Runtime state (sensor history, control logs, hardware packets, and trained models) is stored **in memory** and resets on server restart; user settings persist in browser `localStorage`.
- Planned upgrades include persistent time-series storage (PostgreSQL / MongoDB), server-side closed-loop auto-dosing rules, MQTT telemetry with OTA firmware updates, and multi-zone greenhouse support.
