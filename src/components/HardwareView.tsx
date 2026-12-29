import { useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Download,
  RefreshCw,
  Send,
  Usb,
  Wifi,
} from 'lucide-react';
import {
  HARDWARE_WIRING,
  generateEsp32WifiSketch,
  generateUnoSerialSketch,
} from '../lib/arduinoTemplates.ts';
import type { CropId, DataMode, HardwareStatusResponse } from '../lib/types.ts';
import { Surface } from './ui/Surface.tsx';

interface HardwareViewProps {
  crop: CropId;
  hwStatus: HardwareStatusResponse | null;
  serialSupported: boolean;
  serialConnected: boolean;
  baudRate: number;
  onChangeBaudRate: (baud: number) => void;
  serialLog: string[];
  serialError: string | null;
  onConnectSerial: () => Promise<void>;
  onDisconnectSerial: () => Promise<void>;
  onSetMode: (mode: DataMode) => Promise<HardwareStatusResponse>;
  onRotateToken: () => Promise<HardwareStatusResponse>;
  onSendTestPacket: () => Promise<unknown>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

export function HardwareView({
  crop,
  hwStatus,
  serialSupported,
  serialConnected,
  baudRate,
  onChangeBaudRate,
  serialLog,
  serialError,
  onConnectSerial,
  onDisconnectSerial,
  onSetMode,
  onRotateToken,
  onSendTestPacket,
  onNotify,
}: HardwareViewProps) {
  const [boardTab, setBoardTab] = useState<'uno' | 'esp32'>('uno');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [sendingTest, setSendingTest] = useState(false);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-app-url.run.app';
  const pairingToken = hwStatus?.pairingToken ?? 'GENERATE_FROM_SERVER';

  const sketchCode =
    boardTab === 'uno'
      ? generateUnoSerialSketch(crop)
      : generateEsp32WifiSketch(origin, crop, pairingToken);

  const copyText = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onNotify(`${label} copied to clipboard.`, 'success');
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('Clipboard copy unavailable in this browser context.', 'error');
    }
  };

  const downloadSketch = () => {
    const filename =
      boardTab === 'uno' ? `hydropulse_uno_${crop}.ino` : `hydropulse_esp32_${crop}.ino`;
    const blob = new Blob([sketchCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded ${filename}.`, 'success');
  };

  const handleModeToggle = async (mode: DataMode) => {
    try {
      await onSetMode(mode);
      onNotify(
        mode === 'hardware'
          ? 'Switched to real-time hardware ingestion mode.'
          : 'Switched back to simulated sensor feed.',
        'success'
      );
    } catch {
      onNotify('Unable to update monitoring mode.', 'error');
    }
  };

  const handleTestPacket = async () => {
    setSendingTest(true);
    try {
      await onSendTestPacket();
      onNotify('Test sensor packet ingested and classified by SVM, ANN, and ELM.', 'success');
    } catch {
      onNotify('Failed to send test packet.', 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const handleRotate = async () => {
    try {
      await onRotateToken();
      onNotify('Device pairing token rotated. Reflash ESP32 sketches to match.', 'success');
    } catch {
      onNotify('Failed to rotate pairing token.', 'error');
    }
  };

  const connState = hwStatus?.connectionState ?? 'simulated';
  const connLabel =
    connState === 'connected'
      ? '● Receiving live packets'
      : connState === 'stale'
        ? '▲ Stale (>15s since packet)'
        : connState === 'waiting'
          ? '○ Waiting for hardware'
          : '○ Simulation active';
  const connTone =
    connState === 'connected'
      ? 'text-emerald-600 dark:text-emerald-400'
      : connState === 'stale'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-slate-500 dark:text-slate-400';

  return (
    <div className="space-y-6 panel-enter">
      {/* Header & Mode Switch */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Arduino & Real-Time Hardware
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Connect physical probes via USB Serial or ESP32 Wi-Fi to stream live readings into the dashboard and SVM, ANN, and ELM models.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => handleModeToggle('simulated')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                hwStatus?.dataMode !== 'hardware'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Simulated
            </button>
            <button
              type="button"
              onClick={() => handleModeToggle('hardware')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                hwStatus?.dataMode === 'hardware'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Hardware Live
            </button>
          </div>
          <button
            type="button"
            disabled={sendingTest}
            onClick={handleTestPacket}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#11171B] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sendingTest ? 'Sending...' : 'Send Test Packet'}</span>
          </button>
        </div>
      </div>

      {/* Live Status Strip */}
      <Surface className="p-5 grid grid-cols-2 lg:grid-cols-4 gap-5">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Connection state</div>
          <div className={`mt-1.5 text-sm font-semibold ${connTone}`}>{connLabel}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Packets ingested</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {hwStatus?.packetCount ?? 0}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Last transport</div>
          <div className="mt-1.5 text-sm font-medium text-slate-900 dark:text-slate-100">
            {hwStatus?.lastTransport === 'usb-serial'
              ? 'USB Serial'
              : hwStatus?.lastTransport === 'wifi-http'
                ? 'ESP32 Wi-Fi HTTP'
                : hwStatus?.lastTransport === 'test-packet'
                  ? 'Bench test packet'
                  : '—'}
          </div>
          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {hwStatus?.lastDeviceId ?? 'No board detected'}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Last packet received</div>
          <div className="mt-1.5 font-mono text-sm font-medium tabular-nums text-slate-900 dark:text-slate-100">
            {hwStatus?.lastPacketAt
              ? new Date(hwStatus.lastPacketAt).toLocaleTimeString('en-US', {
                  hour12: false,
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : 'Never'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Target crop: <span className="capitalize">{crop}</span>
          </div>
        </div>
      </Surface>

      {/* Two Integration Paths: USB Serial vs Wi-Fi HTTP */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Path A: Direct USB Serial Bridge */}
        <Surface className="lg:col-span-6 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-emerald-500/12 p-2 text-emerald-600 dark:text-emerald-400">
                  <Usb className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    Option 1 · USB Serial (Uno / Nano / Mega)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Direct browser-to-Arduino connection via Web Serial API. No Wi-Fi module required.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>Baud</span>
                <select
                  value={baudRate}
                  disabled={serialConnected}
                  onChange={(e) => onChangeBaudRate(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50"
                >
                  <option value={9600}>9600</option>
                  <option value={115200}>115200</option>
                </select>
              </label>

              {serialConnected ? (
                <button
                  type="button"
                  onClick={onDisconnectSerial}
                  className="rounded-lg border border-rose-500/40 px-4 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors whitespace-nowrap"
                >
                  Disconnect USB
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!serialSupported}
                  onClick={onConnectSerial}
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap"
                >
                  Connect USB Arduino
                </button>
              )}
            </div>

            {!serialSupported && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Direct USB Serial is supported on desktop Chrome and Edge. Use Option 2 (ESP32 Wi-Fi HTTP) on Safari, Firefox, or mobile devices.
              </p>
            )}

            {serialError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{serialError}</p>
            )}

            {/* Live Serial Monitor */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Serial monitor ({serialConnected ? 'streaming' : 'idle'})
              </div>
              <div className="h-36 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-emerald-300">
                {serialLog.length === 0 ? (
                  <span className="text-slate-500">
                    Waiting for USB serial lines. Flash the Arduino Uno sketch below and click Connect USB Arduino.
                  </span>
                ) : (
                  serialLog.map((line, idx) => (
                    <div key={idx} className="truncate">
                      {line}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Relay switches in the Controls tab automatically transmit commands like <code className="font-mono">REFILL:ON</code> or <code className="font-mono">LIGHTS:OFF</code> back over USB when connected.
          </p>
        </Surface>

        {/* Path B: Wi-Fi HTTP Ingestion (ESP32 / Uno R4 WiFi) */}
        <Surface className="lg:col-span-6 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="rounded-lg bg-sky-500/12 p-2 text-sky-600 dark:text-sky-400">
                <Wifi className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  Option 2 · Wi-Fi HTTP (ESP32 / ESP8266)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Stream sensor readings over Wi-Fi directly to this server and receive relay states in the response.
                </p>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Telemetry ingest endpoint (POST)</span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-900 dark:text-slate-100">
                    {origin}/api/hardware/ingest
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(`${origin}/api/hardware/ingest`, 'ingest', 'Ingest URL')}
                    aria-label="Copy ingest URL"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    {copiedKey === 'ingest' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">Device pairing header (X-Device-Token)</span>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-900 dark:text-slate-100">
                    {pairingToken}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(pairingToken, 'token', 'Device pairing token')}
                    aria-label="Copy pairing token"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    {copiedKey === 'token' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleRotate}
                    aria-label="Rotate pairing token"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-slate-500 dark:text-slate-400">JSON payload contract</span>
                <pre className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-200 overflow-x-auto">
{`{
  "deviceId": "esp32-hydro-01",
  "crop": "${crop}",
  "temperature": 21.4,
  "humidity": 61.2,
  "ph": 6.05,
  "tds": 1020,
  "waterLevel": 78.5
}`}
                </pre>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Note: In the preview environment, remote boards must target the deployed HTTPS URL or a local server on the same LAN.
          </p>
        </Surface>
      </div>

      {/* Ready-to-Flash Firmware Sketch Generator */}
      <Surface className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-4 w-4 text-emerald-500" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                Ready-to-Flash Firmware Sketch (.ino)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pre-configured for <span className="capitalize">{crop}</span> with sensor calibration formulas and 4-channel relay handlers.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setBoardTab('uno')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  boardTab === 'uno'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Arduino Uno (USB)
              </button>
              <button
                type="button"
                onClick={() => setBoardTab('esp32')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  boardTab === 'esp32'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                ESP32 (Wi-Fi)
              </button>
            </div>

            <button
              type="button"
              onClick={() => copyText(sketchCode, 'sketch', 'Arduino sketch')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedKey === 'sketch' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              <span>Copy</span>
            </button>

            <button
              type="button"
              onClick={downloadSketch}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download .ino</span>
            </button>
          </div>
        </div>

        <pre className="max-h-[380px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
          {sketchCode}
        </pre>
      </Surface>

      {/* Wiring & Pinout Reference Table */}
      <Surface className="p-6">
        <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
            Sensor & Relay Wiring Reference
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Standard pin mappings matching the firmware sketches above. Always isolate mains AC pumps using optocoupled relays.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Component</th>
                <th className="py-2.5 px-4 font-medium">Role</th>
                <th className="py-2.5 px-4 font-medium">Arduino Uno Pin</th>
                <th className="py-2.5 px-4 font-medium">ESP32 Pin</th>
                <th className="py-2.5 px-4 font-medium">Power</th>
                <th className="py-2.5 pl-4 font-medium">Calibration Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {HARDWARE_WIRING.map((row) => (
                <tr key={row.component} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {row.component}
                  </td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-300">{row.role}</td>
                  <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {row.unoPin}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {row.esp32Pin}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {row.voltage}
                  </td>
                  <td className="py-3 pl-4 text-slate-500 dark:text-slate-400">{row.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Surface>

      {/* Recent Ingested Packets Log */}
      <Surface className="p-6">
        <div className="pb-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              Recent Hardware Packets
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every packet received via USB Serial, ESP32 Wi-Fi, or bench test immediately updates the dashboard and ML predictions.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {hwStatus?.recentPackets.length ?? 0} logged
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Time</th>
                <th className="py-2.5 px-3 font-medium">Device</th>
                <th className="py-2.5 px-3 font-medium">Transport</th>
                <th className="py-2.5 px-3 font-medium text-right">Temp</th>
                <th className="py-2.5 px-3 font-medium text-right">Hum</th>
                <th className="py-2.5 px-3 font-medium text-right">pH</th>
                <th className="py-2.5 px-3 font-medium text-right">TDS</th>
                <th className="py-2.5 px-3 font-medium text-right">Water</th>
                <th className="py-2.5 pl-3 font-medium text-right">ML Class</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs font-mono tabular-nums">
              {!hwStatus || hwStatus.recentPackets.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-6 text-center font-sans text-slate-500">
                    No hardware packets received yet. Connect an Arduino/ESP32 or click Send Test Packet above.
                  </td>
                </tr>
              ) : (
                hwStatus.recentPackets.map((pkt) => (
                  <tr key={pkt.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {new Date(pkt.timestamp).toLocaleTimeString('en-US', { hour12: false })}
                    </td>
                    <td className="py-2.5 px-3 font-sans text-slate-900 dark:text-slate-100">
                      {pkt.deviceId}
                    </td>
                    <td className="py-2.5 px-3 font-sans text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {pkt.transport === 'usb-serial'
                        ? 'USB Serial'
                        : pkt.transport === 'wifi-http'
                          ? 'Wi-Fi HTTP'
                          : 'Test packet'}
                    </td>
                    <td className="py-2.5 px-3 text-right">{pkt.temperature.toFixed(1)}°C</td>
                    <td className="py-2.5 px-3 text-right">{pkt.humidity.toFixed(1)}%</td>
                    <td className="py-2.5 px-3 text-right">{pkt.ph.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right">{pkt.tds}</td>
                    <td className="py-2.5 px-3 text-right">{pkt.waterLevel.toFixed(1)}%</td>
                    <td className="py-2.5 pl-3 text-right font-sans font-medium">
                      <span
                        className={
                          pkt.consensusClass === 'Ideal'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : pkt.consensusClass === 'Moderate'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }
                      >
                        {pkt.consensusClass}
                      </span>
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
