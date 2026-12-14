// Common cathode RGB LED, viewed from the front in PinFlow
// R to D3, G to D5 and B to D6 through one 220 ohm resistor each.
// Connect the second lead to GND. Choose New line in Serial monitor.
void setColor(int red, int green, int blue) {
  analogWrite(3, red);
  analogWrite(5, green);
  analogWrite(6, blue);
  Serial.print("RGB ");
  Serial.print(red);
  Serial.print(" ");
  Serial.print(green);
  Serial.print(" ");
  Serial.println(blue);
}

void setup() {
  Serial.begin(9600);
  Serial.println("Send R G B from 0 to 255. Try 255 80 0 or 80 0 255.");
  setColor(255, 0, 128);
}

void loop() {
  if (!Serial.available()) return;
  String line = Serial.readStringUntil('\n');
  line.trim();
  unsigned int r, g, b;
  char extra;
  if (sscanf(line.c_str(), "%3u %3u %3u %c", &r, &g, &b, &extra) == 3 &&
      r <= 255 && g <= 255 && b <= 255) {
    setColor(r, g, b);
  } else {
    Serial.println("Use three values from 0 to 255.");
  }
}
