#include <SD.h>

// Run on an empty simulated card, interrupt at CUT, then remount and run again.
// For the full-card test the harness supplies a sparse FILL.BIN.
void setup() {
  Serial.begin(115200);
  if (!SD.begin(10)) {
    Serial.println("MOUNT ERROR");
    return;
  }
  if (SD.exists("FILL.BIN")) {
    File probe = SD.open("PROBE.TXT", FILE_WRITE);
    if (!probe) {
      Serial.println("OPEN ERROR");
      return;
    }
    bool full = probe.write('X') == 0 && probe.getWriteError();
    probe.close();
    Serial.println(full ? "FULL" : "UNEXPECTED WRITE");
    return;
  }
  if (SD.exists("SAFE.TXT")) {
    File data = SD.open("SAFE.TXT");
    while (data.available()) Serial.write(data.read());
    data.close();
    return;
  }
  File data = SD.open("SAFE.TXT", FILE_WRITE);
  data.println("SAFE");
  data.flush();
  // Push at least one whole sector through SPI, leaving the new length unsynced.
  for (int i = 0; i < 700; i++) {
    if (!data.write('X')) {
      Serial.println("WRITE ERROR");
      return;
    }
  }
  Serial.println("CUT");
  while (true) {}  // No close or second flush before simulated power loss.
}
void loop() {}
