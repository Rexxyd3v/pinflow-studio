#include <esp_camera.h>
#include <SD_MMC.h>

bool cardReady = false;
bool automatic = true;
unsigned int pendingPhotos = 0;
unsigned long lastFrame = 0;
bool haveFrame = false;

unsigned int photoNumber = 0;

// AI Thinker ESP32-CAM with OV2640. The white flash uses GPIO 4.
void setup() {
  Serial.begin(115200);
  pinMode(4, OUTPUT);
  digitalWrite(4, LOW);
  camera_config_t c = {};
  c.pin_pwdn = 32;
  c.pin_reset = -1;
  c.pin_xclk = 0;
  c.pin_sccb_sda = 26;
  c.pin_sccb_scl = 27;
  c.pin_d0 = 5;  c.pin_d1 = 18; c.pin_d2 = 19; c.pin_d3 = 21;
  c.pin_d4 = 36; c.pin_d5 = 39; c.pin_d6 = 34; c.pin_d7 = 35;
  c.pin_vsync = 25;
  c.pin_href = 23;
  c.pin_pclk = 22;
  c.xclk_freq_hz = 20000000;
  c.ledc_timer = LEDC_TIMER_0;
  c.ledc_channel = LEDC_CHANNEL_0;
  c.pixel_format = PIXFORMAT_JPEG;
  c.frame_size = FRAMESIZE_QVGA;
  c.jpeg_quality = 12;
  c.fb_count = 1;
  c.fb_location = CAMERA_FB_IN_DRAM;
  while (esp_camera_init(&c) != ESP_OK) {
    Serial.println("Check camera connection and power");
    delay(2000);
  }
  Serial.println("Camera ready");
  // Use 1-bit mode so the card does not share D1 with the flash on GPIO 4.
  cardReady = SD_MMC.begin("/sdcard", true);
  Serial.println("Auto capture ON. Send c for a photo, s to pause, a for auto.");
  Serial.println(cardReady ? "microSD ready" : "No microSD, preview only");
}

void loop() {
  while (Serial.available()) {
    int command = Serial.read();
    if ((command == 'c' || command == 'C') && pendingPhotos < 65535) ++pendingPhotos;
    if (command == 's' || command == 'S') {
      automatic = false;
      Serial.println("Auto capture OFF");
    }
    if (command == 'a' || command == 'A') {
      automatic = true;
      Serial.println("Auto capture ON");
    }
  }
  unsigned long elapsed = millis() - lastFrame;
  if (!pendingPhotos && (!automatic || (haveFrame && elapsed < 2000))) {
    delay(10);
    return;
  }

  camera_fb_t *frame = esp_camera_fb_get();
  if (!frame) {
    delay(300);
    return;
  }
  if (pendingPhotos) --pendingPhotos;
  Serial.printf("JPEG %ux%u, %u bytes\n", frame->width, frame->height, frame->len);
  if (cardReady) {
    // One unique file per capture, including after a restart.
    char path[32];
    do {
      if (photoNumber == 0) strcpy(path, "/capture.jpg");
      else snprintf(path, sizeof(path), "/capture-%u.jpg", photoNumber);
      ++photoNumber;
    } while (SD_MMC.exists(path));
    File photo = SD_MMC.open(path, FILE_WRITE);
    bool saved = photo && photo.write(frame->buf, frame->len) == frame->len;
    photo.close();
    if (saved) Serial.printf("Saved %s\n", path);
    else {
      Serial.println("Write failed");
      Serial.println("Auto capture OFF");
      automatic = false;
    }
  }
  esp_camera_fb_return(frame);
  haveFrame = true;
  lastFrame = millis();
}
