#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <BLEDevice.h>
#include <esp_now.h>
#include <Preferences.h>
#include <SPIFFS.h>

bool serverRole=false,started=false,notified=false;
const uint8_t bytes[]={0,124,255,10,65};
uint8_t broadcast[]={255,255,255,255,255,255};
bool sharedWiFiState();
void receiveNow(const esp_now_recv_info_t *info,const uint8_t *data,int n){
  if(n!=5||memcmp(data,bytes,5))return;
  Serial.println(serverRole?"NOW SERVER PASS":"NOW CLIENT PASS");
  if(serverRole){
    esp_now_peer_info_t peer={};memcpy(peer.peer_addr,info->src_addr,6);
    if(!esp_now_is_peer_exist(peer.peer_addr))esp_now_add_peer(&peer);
    esp_now_send(peer.peer_addr,bytes,5);
  }
}
class Echo : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    if(c->getLength()==5&&!memcmp(c->getData(),bytes,5))Serial.println("BLE WRITE PASS");
    c->notify();
  }
};
void setup(){Serial.begin(115200);Serial.println("ROLE?");}
void loop(){
  if(started){delay(10);return;}
  if(!Serial.available()){delay(10);return;}
  serverRole=Serial.read()=='s';
  if(!serverRole){
    Preferences preferences;
    if(preferences.begin("pinflow-test",false)){
      preferences.putUInt("value",4242);preferences.end();
      preferences.begin("pinflow-test",true);
      if(preferences.getUInt("value",0)==4242)Serial.println("NVS PASS");preferences.end();
    }
#ifdef PINFLOW_TEST_SPIFFS
    if(SPIFFS.begin(true)){
      auto file=SPIFFS.open("/pinflow-test.txt",FILE_WRITE);file.print("saved-by-firmware");file.close();
      file=SPIFFS.open("/pinflow-test.txt",FILE_READ);String value=file.readString();file.close();
      if(value=="saved-by-firmware")Serial.println("SPIFFS PASS");SPIFFS.remove("/pinflow-test.txt");
    }
#endif
  }
  WiFi.onEvent([](WiFiEvent_t event,WiFiEventInfo_t info){
    if(event==ARDUINO_EVENT_WIFI_STA_GOT_IP&&info.got_ip.ip_info.ip.addr)Serial.println("WIFI EVENT PASS");
  });
  WiFi.mode(serverRole?WIFI_AP_STA:WIFI_STA);
  if(serverRole){
    WiFi.begin("PinFlow","");
    WiFi.softAP("Extended Lab","12345678");
    BLEDevice::init("Extended BLE");
    auto service=BLEDevice::createServer()->createService("ffe0");
    auto characteristic=service->createCharacteristic("ffe1",BLECharacteristic::PROPERTY_READ|BLECharacteristic::PROPERTY_WRITE|BLECharacteristic::PROPERTY_NOTIFY);
    characteristic->setValue(bytes,5);characteristic->setCallbacks(new Echo());
    service->start();BLEDevice::startAdvertising();
  }else{
    bool configured=WiFi.config(IPAddress(192,168,4,42),IPAddress(192,168,4,1),IPAddress(255,255,255,0));
    WiFi.begin("Extended Lab","12345678");
    while(!WiFi.isConnected())delay(10);
    if(sharedWiFiState())Serial.println("LIBRARY STATE PASS");
    if(configured&&WiFi.localIP()==IPAddress(192,168,4,42))Serial.println("STATIC IP PASS");
  }
  if(esp_now_init()==ESP_OK){esp_now_register_recv_cb(receiveNow);Serial.println("NOW INIT PASS");}
  if(serverRole){Serial.println("SERVER READY");started=true;return;}
  esp_now_peer_info_t peer={};memcpy(peer.peer_addr,broadcast,6);esp_now_add_peer(&peer);esp_now_send(broadcast,bytes,5);
  auto results=BLEDevice::getScan()->start(1);
  auto ble=BLEDevice::createClient();
  for(int i=0;i<results->getCount();i++){
    auto device=results->getDevice(i);if(device.getName()!="Extended BLE")continue;
    if(!ble->connect(&device))continue;
    auto service=ble->getService("ffe0");auto characteristic=service?service->getCharacteristic("ffe1"):nullptr;
    if(!characteristic)break;
    String value=characteristic->readValue();
    if(value.length()==5&&!memcmp(value.c_str(),bytes,5))Serial.println("BLE READ PASS");
    characteristic->registerForNotify([](BLERemoteCharacteristic*,uint8_t *data,size_t n,bool){
      if(n==5&&!memcmp(data,bytes,5)){notified=true;Serial.println("BLE NOTIFY PASS");}
    });
    if(characteristic->writeValue((uint8_t*)bytes,5,true))Serial.println("BLE CLIENT WRITE PASS");
    break;
  }
  HTTPClient http;
  if(http.begin("https://example.com/")){
    int code=http.GET();String page=http.getString();
    if(code==200&&page.indexOf("Example Domain")>=0)Serial.println("HTTPS PASS");
    else Serial.printf("HTTPS FAIL %d %s\n",code,page.c_str());
    http.end();
  }
  WiFiClientSecure tls;tls.setTimeout(10000);
  if(tls.connect("example.com",443)){
    tls.print("GET / HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n");
    String first=tls.readStringUntil('\n');
    if(first.indexOf("200")>=0)Serial.println("TLS SOCKET PASS");else Serial.println("TLS SOCKET FAIL "+first);
    tls.stop();
  }else Serial.println("TLS SOCKET FAIL connect");
  Serial.println("CLIENT DONE");started=true;
}
