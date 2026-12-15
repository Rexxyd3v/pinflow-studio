// P 103: 1 to GND, 2 (wiper) to A0, 3 to 5V.
// Optional: D9 through 330 ohms to LED anode, cathode to GND.
void setup() {
  Serial.begin(9600);
  pinMode(9, OUTPUT);
}

void loop() {
  int value = analogRead(A0);
  analogWrite(9, map(value, 0, 1023, 0, 255));
  Serial.println(value);
  delay(100);
}
