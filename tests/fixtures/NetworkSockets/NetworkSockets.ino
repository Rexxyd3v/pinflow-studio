#include <WiFi.h>
#include <WiFiUdp.h>
#include <WiFiMulti.h>
#include <WebServer.h>
WebServer web(80);
WiFiUDP udp;
WiFiServer server(9000);
WiFiClient client;
NetworkUDP aliasUdp;
WiFiMulti multi;
bool isServer=false,started=false;
bool held=false;
void sendButtonRequest(){
   WiFiClient http;
   if(!http.connect("192.168.4.2",80)){Serial.println("HTTP FAIL");return;}
   http.println("GET /on HTTP/1.1");
   http.println("Host: 192.168.4.2");
   http.println("Connection: close");
   http.println();
   http.stop();
   Serial.println("HTTP SENT");
}
const uint8_t payload[] = {0,124,255,10,65};
void setup(){
 Serial.begin(115200);
 Serial.println("ROLE?");
}
void loop(){
 if(!started){
  if(!Serial.available()) {delay(10);return;}
  isServer=Serial.read()=='s';
  if(isServer){
   pinMode(18,INPUT_PULLUP);
   WiFi.setHostname("socket-server");
   WiFi.softAP("Socket Lab","12345678");
   udp.begin(8888);server.begin();
   web.begin();
   Serial.println("SERVER READY");
  }else{
   WiFi.begin("Socket Lab","12345678");
   while(!WiFi.isConnected())delay(10);
   pinMode(23,OUTPUT);
   web.on("/on",[](){
     digitalWrite(23,HIGH);
     web.send(200,"text/plain","LED IS ON");
     Serial.println(digitalRead(23)?"LED PASS":"LED FAIL");
   });
   web.begin();
   int n=WiFi.scanNetworks();
   Serial.printf("SCAN=%d\n",n);
   IPAddress address;
   Serial.printf("DNS=%d\n",WiFi.hostByName("socket-server.local",address));
   udp.begin(8889);
   udp.beginPacket(address,8888);udp.write(payload,sizeof(payload));
   Serial.printf("UDP SENT=%d\n",udp.endPacket());
   Serial.printf("TCP CONNECT=%d\n",client.connect(address,9000));
   Serial.printf("TCP WRITE=%d\n",int(client.write(payload,sizeof(payload))));
  }
  started=true;
 }
 web.handleClient();
 if(isServer){
  bool pressed=digitalRead(18)==LOW;
  if(pressed && !held)sendButtonRequest();
  held=pressed;
 }else if(Serial.available() && Serial.read()=='r'){
  digitalWrite(23,LOW);
  WiFi.disconnect();
  delay(250);
  WiFi.begin("Socket Lab","12345678");
  while(!WiFi.isConnected())delay(10);
  Serial.println("REJOINED");
 }
 if(isServer&&!client)client=server.available();
 if(client.available()>=5){
  uint8_t data[5];client.read(data,5);
  bool ok=memcmp(data,payload,5)==0;
  Serial.printf("TCP %s\n",ok?"PASS":"FAIL");
  if(isServer)client.write(data,5);
 }
 if(udp.parsePacket()==5){
  uint8_t data[5];udp.read(data,5);
  Serial.printf("UDP %s\n",memcmp(data,payload,5)==0?"PASS":"FAIL");
  if(isServer){udp.beginPacket(udp.remoteIP(),udp.remotePort());udp.write(data,5);udp.endPacket();}
 }
 delay(10);
}

