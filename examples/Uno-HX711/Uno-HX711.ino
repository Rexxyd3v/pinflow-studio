#include <HX711.h>

// Library Manager: HX711 Arduino Library by Bogdan Necula.
// On hardware, calibrate with a known mass before use.
// Uno, Nano, Mega: DT = D2, SCK = D3. Use the 5 kg bar (1 mV/V).
HX711 scale;

void setup() {
  Serial.begin(115200);
  scale.begin(2, 3);
  scale.set_scale(429.49673f);
  Serial.println(F("Scale ready. Send t to tare."));
}

void loop() {
  if (!scale.wait_ready_timeout(1200)) {
    Serial.println(F("Check HX711 power and DT/SCK"));
    return;
  }
  if (Serial.available() && Serial.read() == 't') {
    scale.tare(3);
    Serial.println(F("Tared"));
  }
  Serial.print(scale.get_units(2), 1);
  Serial.println(F(" g"));
}
