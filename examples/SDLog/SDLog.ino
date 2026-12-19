// Uno / classic Nano, SD SPI reader. CS D10, MOSI D11, MISO D12, SCK D13.
#include <SPI.h>
#include <SD.h>

void setup() {
  Serial.begin(115200);
  if (!SD.begin(10)) {
    Serial.println("Card unavailable");
    return;
  }
  for (byte i = 0; i < 2; ++i) {
    File log = SD.open("LOG.TXT", FILE_WRITE);
    if (!log) {
      Serial.println("Open failed");
      return;
    }
    log.println(i == 0 ? "Start" : "Sample");
    log.close();
  }
  File log = SD.open("LOG.TXT", FILE_READ);
  while (log && log.available()) Serial.write(log.read());
  log.close();
}

void loop() {}

