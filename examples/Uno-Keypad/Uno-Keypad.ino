// 4x4 membrane keypad, face up and ribbon at the bottom.
// Connector from left to right: R1 R2 R3 R4 C1 C2 C3 C4. No power pins.
#if defined(ARDUINO_ARCH_ESP32)
// ESP32 DevKit V1 or NodeMCU ESP-32S
const byte rows[] = {23, 22, 21, 19};
const byte cols[] = {18, 25, 32, 33};
#else
const byte rows[] = {9, 8, 7, 6};
const byte cols[] = {5, 4, 3, 2};
#endif
const char keys[4][4] = {
  {'1', '2', '3', 'A'},
  {'4', '5', '6', 'B'},
  {'7', '8', '9', 'C'},
  {'*', '0', '#', 'D'}
};

void setup() {
  Serial.begin(115200);
  for (byte i = 0; i < 4; i++) {
    pinMode(rows[i], INPUT_PULLUP);
    pinMode(cols[i], INPUT);
  }
  Serial.println(F("Keypad ready"));
}

void loop() {
  static uint16_t lastScan = 0, stable = 0;
  static unsigned long changed = 0;
  uint16_t scan = 0;
  for (byte c = 0; c < 4; c++) {
    // Sink one column at a time. Leave the other columns high impedance.
    digitalWrite(cols[c], LOW);
    pinMode(cols[c], OUTPUT);
    delayMicroseconds(5);
    for (byte r = 0; r < 4; r++) {
      if (digitalRead(rows[r]) == LOW) bitSet(scan, r * 4 + c);
    }
    pinMode(cols[c], INPUT);
  }
  if (scan != lastScan) {
    lastScan = scan;
    changed = millis();
  }
  if (millis() - changed >= 15 && stable != scan) {
    for (byte i = 0; i < 16; i++) {
      if (bitRead(scan, i) && !bitRead(stable, i)) Serial.println(keys[i / 4][i % 4]);
    }
    stable = scan;
  }
  delay(3);
}
