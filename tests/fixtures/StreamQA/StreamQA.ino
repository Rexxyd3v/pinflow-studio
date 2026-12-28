#include <WiFi.h>
#include <WebServer.h>
#include <optional>

WebServer server(80);
void serveFrames() {
  WiFiClient client = server.client();
  client.print("HTTP/1.1 200 OK\r\nContent-Type: multipart/x-mixed-replace; boundary=test\r\nX-Sequence: start\r\n\r\n");
  uint8_t index = 0;
  while (client.connected()) {
    // The transport test uses JPEG markers and a local counter as a byte fixture.
    uint8_t data[] = {0xff,0xd8,0,++index,0xff,0xd9};
    client.print("--test\r\nContent-Type: image/jpeg\r\n");
    if(index % 2) client.print("content-length: 6\r\n");
    client.print("\r\n");
    client.write(data, sizeof(data));
    client.print("\r\n");
    delay(4);
  }
}
void setup() {
  WiFi.softAP("StreamQA","12345678");
  server.on("/live", serveFrames);
  server.on("/status", [](){server.sendHeader("ETag","test");server.send(200,"text/plain","ok");});
  server.begin();
}
void loop() {server.handleClient();}
