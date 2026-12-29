import type { CropId } from './types.ts';

export interface WiringSpec {
  component: string;
  role: string;
  unoPin: string;
  esp32Pin: string;
  voltage: string;
  notes: string;
}

export const HARDWARE_WIRING: WiringSpec[] = [
  {
    component: 'DHT22 / AM2302',
    role: 'Air temperature & humidity',
    unoPin: 'D2 (with 10kΩ pull-up)',
    esp32Pin: 'GPIO 4',
    voltage: '3.3V – 5V',
    notes: 'Mount above canopy away from direct LED heat sink.',
  },
  {
    component: 'Analog pH Probe Module (e.g. PH-4502C)',
    role: 'Nutrient solution acidity',
    unoPin: 'A0',
    esp32Pin: 'GPIO 34 (ADC1)',
    voltage: '5V supply (3.3V safe divider on ESP32)',
    notes: 'Calibrate with pH 4.0 and 7.0 buffer solutions before first run.',
  },
  {
    component: 'Gravity Analog TDS Meter',
    role: 'Nutrient concentration (ppm)',
    unoPin: 'A1',
    esp32Pin: 'GPIO 35 (ADC1)',
    voltage: '3.3V – 5V',
    notes: 'Apply temperature compensation relative to 25 °C.',
  },
  {
    component: 'HC-SR04 Ultrasonic Sensor',
    role: 'Reservoir water fill (%)',
    unoPin: 'TRIG D9 · ECHO D10',
    esp32Pin: 'TRIG GPIO 18 · ECHO GPIO 19*',
    voltage: '5V (*1kΩ/2kΩ divider on ECHO for ESP32)',
    notes: 'Measure empty tank height vs. full level to compute %.',
  },
  {
    component: '4-Channel Optocoupled Relay',
    role: 'Refill · Circ · Air · Lights',
    unoPin: 'D4, D5, D6, D7',
    esp32Pin: 'GPIO 23, 22, 21, 17',
    voltage: '5V external coil supply',
    notes: 'Most relay boards are active-LOW; verify isolation before AC loads.',
  },
];

export function generateUnoSerialSketch(crop: CropId): string {
  return `/*
 * HydroPulse ML — Arduino Uno / Nano / Mega (USB Serial Bridge)
 * Reads DHT22, Analog pH, Analog TDS, HC-SR04 Ultrasonic Level,
 * streams JSON telemetry every 3s over USB Serial (9600 baud),
 * and executes live relay commands sent from the dashboard.
 *
 * Required Library: "DHT sensor library" by Adafruit
 */

#include <DHT.h>

#define DHTPIN 2
#define DHTTYPE DHT22
#define PH_PIN A0
#define TDS_PIN A1
#define TRIG_PIN 9
#define ECHO_PIN 10

// 4-Channel Relay Pins (adjust if your module is active-HIGH)
#define RELAY_REFILL 4
#define RELAY_CIRC   5
#define RELAY_AIR    6
#define RELAY_LIGHTS 7
#define RELAY_ON     LOW
#define RELAY_OFF    HIGH

// Reservoir geometry (cm from ultrasonic sensor to surface)
const float TANK_EMPTY_CM = 42.0;
const float TANK_FULL_CM  = 8.0;

// Calibration constants — tune using buffer solutions
const float PH_SLOPE = -5.70;
const float PH_OFFSET = 21.34;
const float VREF = 5.0;
const float ADC_MAX = 1024.0;

DHT dht(DHTPIN, DHTTYPE);
unsigned long lastSendMs = 0;
String cmdBuffer = "";

float readUltrasonicPercent() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  if (duration == 0) return 0.0;
  float distCm = duration * 0.0343 / 2.0;
  float pct = ((TANK_EMPTY_CM - distCm) / (TANK_EMPTY_CM - TANK_FULL_CM)) * 100.0;
  return constrain(pct, 0.0, 100.0);
}

float readPhValue() {
  long sum = 0;
  for (int i = 0; i < 10; i++) {
    sum += analogRead(PH_PIN);
    delay(10);
  }
  float voltage = (sum / 10.0) * (VREF / ADC_MAX);
  return constrain(PH_SLOPE * voltage + PH_OFFSET, 3.0, 10.0);
}

int readTdsPpm(float waterTempC) {
  long sum = 0;
  for (int i = 0; i < 10; i++) {
    sum += analogRead(TDS_PIN);
    delay(10);
  }
  float voltage = (sum / 10.0) * (VREF / ADC_MAX);
  float compCoeff = 1.0 + 0.02 * (waterTempC - 25.0);
  float compVolt = voltage / compCoeff;
  float tds = (133.42 * compVolt * compVolt * compVolt
              - 255.86 * compVolt * compVolt
              + 857.39 * compVolt) * 0.5;
  return (int)constrain(tds, 0, 3500);
}

void applyRelay(int pin, bool turnOn) {
  digitalWrite(pin, turnOn ? RELAY_ON : RELAY_OFF);
}

void handleCommand(String line) {
  line.trim();
  if (line.length() == 0) return;
  if (line == "REFILL:ON")  applyRelay(RELAY_REFILL, true);
  if (line == "REFILL:OFF") applyRelay(RELAY_REFILL, false);
  if (line == "CIRC:ON")    applyRelay(RELAY_CIRC, true);
  if (line == "CIRC:OFF")   applyRelay(RELAY_CIRC, false);
  if (line == "AIR:ON")     applyRelay(RELAY_AIR, true);
  if (line == "AIR:OFF")    applyRelay(RELAY_AIR, false);
  if (line == "LIGHTS:ON")  applyRelay(RELAY_LIGHTS, true);
  if (line == "LIGHTS:OFF") applyRelay(RELAY_LIGHTS, false);
}

void setup() {
  Serial.begin(9600);
  dht.begin();
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(RELAY_REFILL, OUTPUT);
  pinMode(RELAY_CIRC, OUTPUT);
  pinMode(RELAY_AIR, OUTPUT);
  pinMode(RELAY_LIGHTS, OUTPUT);

  // Safe initial relay defaults
  applyRelay(RELAY_REFILL, false);
  applyRelay(RELAY_CIRC, true);
  applyRelay(RELAY_AIR, true);
  applyRelay(RELAY_LIGHTS, true);
}

void loop() {
  // Listen for live relay commands from the HydroPulse ML dashboard
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\\n') {
      handleCommand(cmdBuffer);
      cmdBuffer = "";
    } else {
      cmdBuffer += c;
    }
  }

  // Push real sensor JSON packet every 3 seconds
  if (millis() - lastSendMs >= 3000) {
    lastSendMs = millis();
    float temp = dht.readTemperature();
    float hum = dht.readHumidity();
    if (isnan(temp)) temp = 21.0;
    if (isnan(hum)) hum = 60.0;

    float ph = readPhValue();
    int tds = readTdsPpm(temp);
    float water = readUltrasonicPercent();

    Serial.print("{\\"deviceId\\":\\"arduino-uno-01\\",\\"crop\\":\\"${crop}\\",");
    Serial.print("\\"temperature\\":"); Serial.print(temp, 1); Serial.print(",");
    Serial.print("\\"humidity\\":"); Serial.print(hum, 1); Serial.print(",");
    Serial.print("\\"ph\\":"); Serial.print(ph, 2); Serial.print(",");
    Serial.print("\\"tds\\":"); Serial.print(tds); Serial.print(",");
    Serial.print("\\"waterLevel\\":"); Serial.print(water, 1);
    Serial.println("}");
  }
}
`;
}

export function generateEsp32WifiSketch(
  baseUrl: string,
  crop: CropId,
  pairingToken: string
): string {
  const cleanUrl = baseUrl.replace(/\/$/, '');
  return `/*
 * HydroPulse ML — ESP32 Wi-Fi Direct Telemetry & Relay Control
 * Posts live sensor readings to POST /api/hardware/ingest every 3s
 * and applies returned relay states from the dashboard automatically.
 *
 * Required Libraries:
 *  - "DHT sensor library" by Adafruit
 *  - "ArduinoJson" by Benoit Blanchon (v6 or v7)
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <ArduinoJson.h>

const char* WIFI_SSID     = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

const char* INGEST_URL   = "${cleanUrl}/api/hardware/ingest";
const char* DEVICE_TOKEN = "${pairingToken}";
const char* DEVICE_ID    = "esp32-hydro-01";
const char* CROP_NAME    = "${crop}";

#define DHTPIN 4
#define DHTTYPE DHT22
#define PH_PIN 34
#define TDS_PIN 35
#define TRIG_PIN 18
#define ECHO_PIN 19

#define RELAY_REFILL 23
#define RELAY_CIRC   22
#define RELAY_AIR    21
#define RELAY_LIGHTS 17
#define RELAY_ON     LOW
#define RELAY_OFF    HIGH

const float TANK_EMPTY_CM = 42.0;
const float TANK_FULL_CM  = 8.0;

DHT dht(DHTPIN, DHTTYPE);
unsigned long lastPostMs = 0;

float readUltrasonicPercent() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  if (duration == 0) return 0.0;
  float distCm = duration * 0.0343 / 2.0;
  return constrain(((TANK_EMPTY_CM - distCm) / (TANK_EMPTY_CM - TANK_FULL_CM)) * 100.0, 0.0, 100.0);
}

void setRelay(int pin, const char* state) {
  if (!state) return;
  bool on = (strcmp(state, "on") == 0);
  digitalWrite(pin, on ? RELAY_ON : RELAY_OFF);
}

void setup() {
  Serial.begin(115200);
  dht.begin();
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(RELAY_REFILL, OUTPUT);
  pinMode(RELAY_CIRC, OUTPUT);
  pinMode(RELAY_AIR, OUTPUT);
  pinMode(RELAY_LIGHTS, OUTPUT);

  // Safe boot defaults (prevent accidental relay trigger on reset)
  digitalWrite(RELAY_REFILL, RELAY_OFF);
  digitalWrite(RELAY_CIRC, RELAY_ON);
  digitalWrite(RELAY_AIR, RELAY_ON);
  digitalWrite(RELAY_LIGHTS, RELAY_ON);

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print(".");
  }
  Serial.println("\\nConnected: " + WiFi.localIP().toString());
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    delay(1000);
    return;
  }

  if (millis() - lastPostMs >= 3000) {
    lastPostMs = millis();

    float temp = dht.readTemperature();
    float hum = dht.readHumidity();
    if (isnan(temp)) temp = 21.0;
    if (isnan(hum)) hum = 60.0;

    float phVolt = analogRead(PH_PIN) * (3.3 / 4095.0);
    float ph = constrain(-5.70 * phVolt + 21.34, 3.0, 10.0);

    float tdsVolt = analogRead(TDS_PIN) * (3.3 / 4095.0);
    float comp = tdsVolt / (1.0 + 0.02 * (temp - 25.0));
    int tds = (int)constrain((133.42 * comp * comp * comp - 255.86 * comp * comp + 857.39 * comp) * 0.5, 0, 3500);
    float water = readUltrasonicPercent();

    String payload = "{\\"deviceId\\":\\"" + String(DEVICE_ID) +
                     "\\",\\"crop\\":\\"" + String(CROP_NAME) +
                     "\\",\\"transport\\":\\"wifi-http\\"";
    payload += ",\\"temperature\\":" + String(temp, 1);
    payload += ",\\"humidity\\":" + String(hum, 1);
    payload += ",\\"ph\\":" + String(ph, 2);
    payload += ",\\"tds\\":" + String(tds);
    payload += ",\\"waterLevel\\":" + String(water, 1) + "}";

    HTTPClient http;
    WiFiClientSecure secureClient;
    WiFiClient plainClient;
    if (String(INGEST_URL).startsWith("https://")) {
      secureClient.setInsecure(); // Works cleanly with Cloud Run HTTPS without managing root CA rotation
      http.begin(secureClient, INGEST_URL);
    } else {
      http.begin(plainClient, INGEST_URL);
    }
    http.setTimeout(8000);
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-Token", DEVICE_TOKEN);
    int code = http.POST(payload);

    if (code == 200) {
      String body = http.getString();
      JsonDocument doc;
      if (deserializeJson(doc, body) == DeserializationError::Ok) {
        JsonObject relays = doc["relays"];
        setRelay(RELAY_REFILL, relays["refill-motor"]);
        setRelay(RELAY_CIRC, relays["circulation-pump"]);
        setRelay(RELAY_AIR, relays["air-pump"]);
        setRelay(RELAY_LIGHTS, relays["grow-lights"]);
      }
      Serial.println("OK 200 · Sent telemetry & synced relays");
    } else {
      Serial.printf("HTTP error: %d\\n", code);
    }
    http.end();
  }
}
`;
}
