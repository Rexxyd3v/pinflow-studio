// Select Simulated Uno and New line. Send ON, OFF or STATUS.
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Ready. Send ON, OFF or STATUS.");
}

void loop() {
  if (!Serial.available()) return;
  String command = Serial.readStringUntil('\n');
  command.trim();
  command.toUpperCase();
  if (command == "ON") {
    digitalWrite(LED_BUILTIN, HIGH);
  } else if (command == "OFF") {
    digitalWrite(LED_BUILTIN, LOW);
  } else if (command != "STATUS") {
    Serial.println("Use ON, OFF or STATUS.");
    return;
  }
  Serial.println(digitalRead(LED_BUILTIN) ? "D13 ON" : "D13 OFF");
}
