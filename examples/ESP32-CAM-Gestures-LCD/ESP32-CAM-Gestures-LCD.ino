// AI Thinker ESP32-CAM. PinFlow or another host recognizes the hand.
// Select Use webcam, then Gestures and Serial. A thumbs-up lights the flash.
// A physical module needs a host sending the same lines via 3.3 V UART.
// LCD on SDA 13 / SCL 14. Leave the microSD slot unused (shared GPIO).
// Use 3.3 V compatible I2C levels on physical hardware.
#include <esp_camera.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);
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
  Wire.begin(13, 14);
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("ESP32-CAM");
  lcd.setCursor(0, 1);
  lcd.print("Show a gesture");
  Serial.setTimeout(100);
  Serial.println("Waiting for GESTURE lines");
}

unsigned long ledAt;
bool on=false;
void loop() {
  if (Serial.available()) {
    String line=Serial.readStringUntil('\n');
    line.trim();
    if (line.startsWith("GESTURE:")) {
      String name=line.substring(8);
      Serial.println("Hand: "+name);
      on=name=="Thumb_Up";
      name.replace('_', ' ');
      if (name == "None") name = "No gesture";
      lcd.setCursor(0, 1);
      lcd.print("                ");
      lcd.setCursor(0, 1);
      lcd.print(name.substring(0, 16));
      ledAt=millis();
      digitalWrite(4,on ? HIGH : LOW);
    }
  }
  if (on && millis()-ledAt>=500) {
    digitalWrite(4,LOW);
    on=false;
  }
  delay(5);
}
