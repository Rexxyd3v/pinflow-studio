// Arduino Uno, two downward-facing TCRT5000 modules and an L9110S.
// Left AO -> A0, right AO -> A1. Dark tape gives the higher reading.
// DO on D2 (left) and D8 (right) is available for threshold experiments.
// Use a separate regulated 5 V motor supply and a common ground.
const byte leftEye = A0, rightEye = A1;
const byte rightPWM = 3, rightReverse = 4;
const byte leftPWM = 5, leftReverse = 7;
const int cruise = 104;
int filteredError = 0;
int lastTurn = 0;
unsigned long lastSeen = 0;
unsigned long lastSample = 0;
int speedPWM = 0;

void setup() {
  pinMode(rightPWM, OUTPUT);
  pinMode(leftPWM, OUTPUT);
  pinMode(rightReverse, OUTPUT);
  pinMode(leftReverse, OUTPUT);
  digitalWrite(rightReverse, LOW);
  digitalWrite(leftReverse, LOW);
  Serial.begin(115200);
}

void loop() {
  unsigned long now = millis();
  if (now - lastSample < 5) return;
  lastSample = now;
  int left = analogRead(leftEye);
  int right = analogRead(rightEye);
  int error = right - left;
  // Both eyes can see dark tape at an angle. Only reject a uniform
  // mat reading or two white shoulders, never a dark outside edge.
  bool white = max(left, right) < 220;
  bool mat = abs(error) < 35 && left > 595 && left < 655;
  bool onLine = !white && !mat;
  bool searching = false;
  int correction = 0;
  if (onLine) {
    if (now - lastSeen > 30) filteredError = error;
    lastSeen = now;
    // Steer into the bend and unwind as soon as the error starts falling.
    int lead = error - filteredError;
    filteredError += lead / 10;
    correction = constrain(error / 36 + lead / 28, -32, 32);
    if (abs(error) > 110) lastTurn = error > 0 ? 1 : -1;
    // Brake promptly, then ease back up to speed without stalling the inside wheel.
    int target = cruise - min(12, abs(correction) / 2);
    speedPWM = min(target, speedPWM + 2);
    analogWrite(leftPWM, speedPWM + correction);
    analogWrite(rightPWM, speedPWM - correction);
  } else {
    // Sweep towards the last edge, then back across it. Stop on timeout.
    unsigned long gap = now - lastSeen;
    searching = white && lastTurn != 0 && gap < 1800;
    int direction = lastTurn;
    if (gap > 480 && gap < 1380) direction = -direction;
    if (gap >= 1800) lastTurn = 0;
    speedPWM = 0;
    analogWrite(leftPWM, searching && direction > 0 ? 94 : 0);
    analogWrite(rightPWM, searching && direction < 0 ? 94 : 0);
  }
  static unsigned long lastReport = 0;
  if (millis() - lastReport >= 250) {
    lastReport = millis();
    Serial.print(F("Left "));
    Serial.print(left);
    Serial.print(F("  Right "));
    Serial.print(right);
    if (searching) Serial.println(F("  Searching"));
    else if (!onLine) Serial.println(F("  Line lost"));
    else if (correction > 0) Serial.println(F("  Right"));
    else if (correction < 0) Serial.println(F("  Left"));
    else Serial.println(F("  Straight"));
  }
}
