// PinFlow simulation: D8 through 100 ohms to PBZ +, PBZ - to GND.
// The simulated 40 ohm coil sees about 1.43 Vpp.
void setup() {}

void loop() {
  tone(8, 440);
  delay(400);
  tone(8, 880);
  delay(400);
  noTone(8);
  delay(400);
}
