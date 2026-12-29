#include <SPI.h>
#include <SD.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ST7735.h>

// Uno R3: SD CS D10, MOSI D11, MISO D12, SCK D13.
// TFT CS D9, DC D8, RES D7, SDA/MOSI D11, SCK D13.
// Use a 5 V compatible breakout or level shifters on physical hardware.
const byte SD_CS = 10;
Adafruit_ST7735 tft(9, 8, 7);

void setup() {
  Serial.begin(115200);
  pinMode(SD_CS, OUTPUT);
  digitalWrite(SD_CS, HIGH);
  pinMode(9, OUTPUT);
  digitalWrite(9, HIGH);
  tft.initR(INITR_BLACKTAB);
  tft.setRotation(1);
  tft.fillScreen(ST77XX_BLACK);
  if (!SD.begin(SD_CS)) {
    tft.setCursor(4, 4);
    tft.setTextColor(ST77XX_RED);
    tft.print(F("SD error"));
    return;
  }
  File image = SD.open("IMAGE.BMP", FILE_READ);
  if (!image) {
    tft.setCursor(4, 4);
    tft.print(F("No IMAGE.BMP"));
    return;
  }
  // Uncompressed, 24-bit BMP with a 40-byte DIB header.
  byte header[54];
  if (image.read(header, sizeof(header)) != sizeof(header) ||
      header[0] != 'B' || header[1] != 'M' ||
      header[26] != 1 || header[27] != 0 ||
      header[28] != 24 || header[29] != 0 ||
      header[30] || header[31] || header[32] || header[33]) {
    image.close();
    tft.print(F("Use 24-bit BMP"));
    return;
  }
  uint32_t offset = (uint32_t)header[10] | (uint32_t)header[11] << 8 |
                    (uint32_t)header[12] << 16 | (uint32_t)header[13] << 24;
  uint32_t w = (uint32_t)header[18] | (uint32_t)header[19] << 8 |
               (uint32_t)header[20] << 16 | (uint32_t)header[21] << 24;
  uint32_t h = (uint32_t)header[22] | (uint32_t)header[23] << 8 |
               (uint32_t)header[24] << 16 | (uint32_t)header[25] << 24;
  // This example accepts bottom-up images up to 160 x 128.
  if (!w || !h || w > 160 || h > 128) {
    image.close();
    tft.print(F("Image too large"));
    return;
  }
  uint16_t pixels[16];
  byte bytes[48];
  uint32_t stride = (w * 3 + 3) & ~3UL;
  int x0 = (160 - w) / 2, y0 = (128 - h) / 2;
  for (uint16_t y = 0; y < h; ++y) {
    if (!image.seek(offset + (h - 1 - y) * stride)) break;
    for (uint16_t x = 0; x < w; x += 16) {
      byte n = (w - x < 16) ? w - x : 16;
      if (image.read(bytes, n * 3) != n * 3) {
        image.close();
        return;
      }
      for (byte i = 0; i < n; ++i) {
        byte b = bytes[i * 3], g = bytes[i * 3 + 1], r = bytes[i * 3 + 2];
        pixels[i] = tft.color565(r, g, b);
      }
      tft.drawRGBBitmap(x0 + x, y0 + y, pixels, n, 1);
    }
  }
  image.close();
  Serial.println(F("Image displayed"));
}

void loop() {}
