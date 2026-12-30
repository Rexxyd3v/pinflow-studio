// FC-37 on a 5 V Uno. AO goes to A0 and active-low DO goes to D2.
// Open Environment in PinFlow to wet the plate or dry it again.
const byte rainPin = 2;

void setup() {
  pinMode(rainPin, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(115200);
}

void loop() {
  int raw = analogRead(A0);
  bool wet = digitalRead(rainPin) == LOW;
  digitalWrite(LED_BUILTIN, wet ? HIGH : LOW);
  Serial.print(wet ? F("Rain detected") : F("Below threshold"));
  Serial.print(F("  |  A0 = "));
  Serial.print(raw);
  Serial.print(F("  |  DO = "));
  Serial.println(wet ? F("LOW") : F("HIGH"));
  delay(300);
}
