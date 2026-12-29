// ESP32 DevKit V1. Connect Web Preview to the same simulated router.
#include <WiFi.h>
#include <WebServer.h>

const char* ssid = "PinFlow Lab";
const char* password = "pinflow123";
const int ledPin = 2;
WebServer server(80);
bool lit = false;

void page() {
  String html = F("<!doctype html><meta name='viewport' content='width=device-width, initial-scale=1'>"
                  "<title>PinFlow Lab</title><style>body{font:18px system-ui;margin:10%;color:#133a36}"
                  "a{display:inline-block;padding:12px 24px;background:#076950;color:white;"
                  "border-radius:7px;text-decoration:none}</style><small>PinFlow Lab &middot; ESP32</small>"
                  "<h1>Onboard LED</h1><p>GPIO 2 is ");
  html += lit ? "on" : "off";
  html += F("</p><a href='/on'>Turn on</a> <a href='/off'>Turn off</a>");
  server.send(200, "text/html", html);
}

void setup() {
  Serial.begin(115200);
  pinMode(ledPin, OUTPUT);
  digitalWrite(ledPin, LOW);
  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  Serial.println("Joining PinFlow Lab...");
  server.on("/", page);
  server.on("/on", []() { lit = true; digitalWrite(ledPin, HIGH); page(); });
  server.on("/off", []() { lit = false; digitalWrite(ledPin, LOW); page(); });
}

void loop() {
  static bool connected = false;
  if (WiFi.status() != WL_CONNECTED) {
    if (connected) Serial.println("Wi-Fi disconnected");
    connected = false;
    delay(250);
    return;
  }
  if (!connected) {
    connected = true;
    server.begin();
    Serial.print("Open http://");
    Serial.println(WiFi.localIP());
  }
  server.handleClient();
  delay(2);
}
