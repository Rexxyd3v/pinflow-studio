#include <WiFi.h>
#include <WebServer.h>
#if !__has_include("PinFlowRadio.h")
#include <LittleFS.h>
#endif

WebServer server(80);
const int servoPin = 18;
int angle = 90;

void moveServo(int degrees) {
  angle = degrees;
  ledcWrite(servoPin, map(angle, 0, 180, 1783, 7864));
  Serial.print("Angle ");
  Serial.println(angle);
}

void statusReply() {
  server.send(200, "application/json", "{\"angle\":" + String(angle) + "}");
}

void setAngle() {
  String value = server.arg("angle");
  bool valid = value.length() > 0 && value.length() <= 3;
  for (unsigned i = 0; i < value.length(); i++) {
    if (!isDigit(value[i])) valid = false;
  }
  if (!valid || value.toInt() > 180) {
    server.send(400, "text/plain", "Angle must be an integer from 0 to 180");
    return;
  }
  moveServo(value.toInt());
  statusReply();
}

void home() {
#if !__has_include("PinFlowRadio.h")
  File page = LittleFS.open("/index.html", "r");
  if (page) {
    server.streamFile(page, "text/html; charset=utf-8");
    page.close();
    return;
  }
#endif
  server.send(200, "text/plain", "Open data/index.html with Open HTML in PinFlow, or install it on LittleFS for hardware.");
}

void setup() {
  Serial.begin(115200);
  if (!ledcAttach(servoPin, 50, 16)) {
    Serial.println("PWM failed");
    return;
  }
  moveServo(90);
#if !__has_include("PinFlowRadio.h")
  LittleFS.begin(false);
#endif
  if (!WiFi.softAP("ESP32-Servo", "ServoLab18")) {
    Serial.println("Access point failed");
    return;
  }
  Serial.println(WiFi.softAPIP());
  server.on("/", home);
  server.on("/status", HTTP_GET, statusReply);
  server.on("/servo", setAngle);
  server.begin();
}

void loop() {
  server.handleClient();
  delay(2);
}
