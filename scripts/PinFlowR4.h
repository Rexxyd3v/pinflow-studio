#pragma once
// QEMU transport for the standard Arduino sketch API. Hardware builds use
// ArduinoCore-renesas, WiFiS3 and Arduino_LED_Matrix directly.
#include <Arduino.h>
#include "PinFlowRadio.h"

namespace pf_r4 {
constexpr uint8_t pins[]={PINFLOW_R4_PINS};
inline uint8_t channel(int n){return n>=0 && n<20 ? pins[n] : 255;}
inline int resolution=10;
inline void adc(int bits){if(bits>0 && bits<=14)resolution=bits;}
inline int sample(int n){
  if(n>=0 && n<6)n+=14;
  return (analogReadMilliVolts(channel(n))*((1u<<resolution)-1)+1650)/3300;
}
}
class ArduinoLEDMatrix {
  const uint32_t (*frames)[4]=nullptr;
  size_t count=0;
public:
  int begin(){return 1;}
  void loadFrame(const uint32_t data[3]){
    char message[31];
    snprintf(message,sizeof(message),"r4led|%08lx%08lx%08lx",(unsigned long)data[0],(unsigned long)data[1],(unsigned long)data[2]);
    pf::tx(message);
  }
  void clear(){const uint32_t blank[3]={};loadFrame(blank);}
  void loadPixels(const uint8_t* pixels,size_t size){
    uint32_t words[3]={};
    for(size_t i=0;i<96 && i<size;++i)if(pixels[i])words[i/32]|=1UL<<(31-i%32);
    loadFrame(words);
  }
  template<size_t N> void loadSequence(const uint32_t (&sequence)[N][4]){frames=sequence;count=N;}
  void renderFrame(uint8_t n){if(count)loadFrame(frames[n%count]);}
};
#define renderBitmap(bitmap,rows,columns) loadPixels(&(bitmap)[0][0],(rows)*(columns))

// Arduino WiFiS3 uses beginAP() and localIP() for access points.
enum {WL_NO_MODULE=255,WL_AP_LISTENING=7,WL_AP_CONNECTED=8,WL_AP_FAILED=9};
struct R4Wireless : WiFiClass {
  bool apMode=false;
  int beginAP(const char *ssid,const char *pass="",uint8_t=1){
    apMode=softAP(ssid,pass);
    return apMode?WL_AP_LISTENING:WL_AP_FAILED;
  }
  int beginAP(const char *ssid,uint8_t channel){return beginAP(ssid,"",channel);}
  int begin(const char *ssid,const char *pass=""){
    apMode=false;
    WiFiClass::begin(ssid,pass);
    pf::wait([]{return pf::station.length()!=0;});
    return status();
  }
  int status(){if(apMode)return WL_AP_LISTENING;return WiFiClass::status();}
  IPAddress localIP(){return apMode?softAPIP():WiFiClass::localIP();}
  void end(){if(apMode)softAPdisconnect();else disconnect();apMode=false;}
};
static R4Wireless pf_r4_wifi;
#define WiFi pf_r4_wifi
#undef LED_BUILTIN
#define LED_BUILTIN 13
#define A0 14
#define A1 15
#define A2 16
#define A3 17
#define A4 18
#define A5 19
#define SDA A4
#define SCL A5
#define MOSI 11
#define MISO 12
#define SCK 13
#define SS 10
#define pinMode(n,m) pinMode(pf_r4::channel(n),m)
#define digitalWrite(n,v) digitalWrite(pf_r4::channel(n),v)
#define digitalRead(n) digitalRead(pf_r4::channel(n))
#define analogWrite(n,v) analogWrite(pf_r4::channel(n),v)
#define analogRead(n) pf_r4::sample(n)
#define analogReadResolution(bits) pf_r4::adc(bits)
#define pulseIn(n,...) pulseIn(pf_r4::channel(n),__VA_ARGS__)
