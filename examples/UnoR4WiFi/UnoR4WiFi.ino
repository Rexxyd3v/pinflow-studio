// Arduino UNO R4 WiFi. No additional components required.
#include <Arduino_LED_Matrix.h>
#include <WiFiS3.h>

ArduinoLEDMatrix matrix;
uint8_t heart[8][12] = {
  {0,0,1,1,1,0,0,1,1,1,0,0},
  {0,1,1,1,1,1,1,1,1,1,1,0},
  {0,1,1,1,1,1,1,1,1,1,1,0},
  {0,1,1,1,1,1,1,1,1,1,1,0},
  {0,0,1,1,1,1,1,1,1,1,0,0},
  {0,0,0,1,1,1,1,1,1,0,0,0},
  {0,0,0,0,1,1,1,1,0,0,0,0},
  {0,0,0,0,0,1,1,0,0,0,0,0}
};

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  matrix.begin();
  matrix.renderBitmap(heart, 8, 12);
  int status = WiFi.beginAP("PinFlow-R4", "matrix123");
  if (status == WL_AP_LISTENING) {
    Serial.print("PinFlow-R4 ready at ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("Access point failed");
  }
}

void loop() {
  matrix.renderBitmap(heart, 8, 12);
  digitalWrite(LED_BUILTIN, HIGH);
  delay(750);
  matrix.clear();
  digitalWrite(LED_BUILTIN, LOW);
  delay(250);
}
