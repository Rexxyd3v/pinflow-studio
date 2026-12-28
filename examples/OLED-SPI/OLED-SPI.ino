// SSD1306 128x64. Install Adafruit SSD1306, Adafruit GFX and Adafruit BusIO.
// SCL = SCK, SDA = MOSI, RES = D8, DC = D9, CS = D10 on Uno.
#include <Wire.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#ifdef ARDUINO_ARCH_ESP32
Adafruit_SSD1306 screen(128, 64, &SPI, 16, 17, 5);
#else
Adafruit_SSD1306 screen(128, 64, &SPI, 9, 8, 10);
#endif

void setup() {
  Serial.begin(115200);
  if (!screen.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println(F("OLED allocation failed"));
    while (true) delay(100);
  }
  screen.setTextColor(SSD1306_WHITE);
  Serial.println(F("OLED ready"));
}

void loop() {
  unsigned long tick = millis() / 50;
  screen.clearDisplay();
  screen.setTextSize(1);
  screen.setCursor(1, 3);
  screen.print(F("PINFLOW     SPI"));
  screen.drawRect(108, 3, 17, 8, SSD1306_WHITE);
  screen.fillRect(110, 5, 11, 4, SSD1306_WHITE);
  screen.fillRect(125, 5, 2, 4, SSD1306_WHITE);
  screen.drawFastHLine(0, 14, 128, SSD1306_WHITE);
  for (int x = 0; x < 21; ++x) {
    int height = 1 + int(3 * (1 + sin((x + tick) * 0.42)));
    for (int y = 0; y < height; ++y)
      screen.fillRect(x * 6 + 2, 43 - y * 4, 4, 3, SSD1306_WHITE);
  }
  screen.setCursor(1, 55);
  screen.print(F("128x64"));
  screen.setCursor(77, 55);
  screen.print(millis() / 1000);
  screen.print(F(" sec"));
  screen.display();
  delay(40);
}
