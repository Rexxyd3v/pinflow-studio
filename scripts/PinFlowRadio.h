#pragma once
// Arduino-ESP32 simulation facade. Only the DIO simulation sketch includes this file.
// Protocol fields use | separators, with an unrestricted final text payload.
#include <Arduino.h>
#include <IPAddress.h>
#include <functional>
#include <vector>
extern "C" volatile uint32_t pf_mailbox[];
extern "C" void pf_air_poll();

namespace pf {
inline bool tx(const String &text) {
  if (!text.length() || text.length()>4096) return false;
  uint32_t start=pf_mailbox[1470];
  while (pf_mailbox[1468]) {
    if (pf_mailbox[1470]-start>2000) return false;
    delay(1);
  }
  auto bytes=reinterpret_cast<volatile uint8_t*>(&pf_mailbox[1472]);
  for (size_t i=0;i<text.length();i++) bytes[i]=text[i];
  pf_mailbox[1468]=text.length();
  return true;
}
inline String field(String &line) {
  int i=line.indexOf('|');
  if(i<0){String tail=line;line="";return tail;}
  String first=line.substring(0,i);
  line.remove(0,i+1);
  return first;
}
inline String escape(String text) {
  text.replace("%","%25");text.replace("|","%7C");return text;
}
inline String decode(const String &s) {
  String out;
  for(unsigned i=0;i<s.length();++i){
    if(s[i]=='%' && i+2<s.length() && isHexadecimalDigit(s[i+1]) && isHexadecimalDigit(s[i+2])){
      out+=char(strtol(s.substring(i+1,i+3).c_str(),nullptr,16));i+=2;
    }else out+=(s[i]=='+'?' ':s[i]);
  }
  return out;
}
static String station,ap,classic,reply;
static bool paired=false,joining=false;
static int clientId=0;
static std::vector<String> incoming;
inline IPAddress ip(String address){IPAddress n(0,0,0,0);n.fromString(address);return n;}
template<class F> bool wait(F ready, unsigned timeout=4000) {
  const uint32_t start=pf_mailbox[1470];
  while(!ready()){
    pf_air_poll();
    if(ready())return true;
    if(pf_mailbox[1470]-start>=timeout)return false;
    delay(1);
  }
  return true;
}
}

enum wl_status_t {WL_IDLE_STATUS,WL_NO_SSID_AVAIL,WL_SCAN_COMPLETED,WL_CONNECTED,WL_CONNECT_FAILED,WL_CONNECTION_LOST,WL_DISCONNECTED};
enum wifi_mode_t {WIFI_OFF,WIFI_STA,WIFI_AP,WIFI_AP_STA};
class WiFiClass {
  String name;
public:
  bool mode(wifi_mode_t m) {
    if(m==WIFI_OFF||m==WIFI_AP)disconnect();
    if(m==WIFI_OFF||m==WIFI_STA)softAPdisconnect();
    return true;
  }
  wl_status_t begin(String ssid,String pass="") {
    name=ssid;pf::station="";
    pf::tx("join|"+pf::escape(ssid)+"|"+pass);
    return WL_IDLE_STATUS;
  }
  bool softAP(String ssid,String pass=""){
    pf::ap="";
    return pf::tx("ap|"+pf::escape(ssid)+"|"+pass) &&
      pf::wait([]{return pf::ap.length();}) && pf::ap!="0";
  }
  bool softAPdisconnect(bool=false){pf::ap="";return pf::tx("apOff");}
  bool disconnect(bool=false,bool=false){name="";pf::station="";return pf::tx("leave");}
  wl_status_t status(){
    pf_air_poll();
    if(pf::station=="0")return WL_CONNECT_FAILED;
    return pf::station.length()?WL_CONNECTED:WL_DISCONNECTED;
  }
  bool isConnected(){return status()==WL_CONNECTED;}
  String SSID(){return name;}
  IPAddress localIP(){pf_air_poll();return pf::ip(pf::station);}
  IPAddress softAPIP(){return pf::ip(pf::ap);}
};
static WiFiClass WiFi;

enum HTTPMethod {HTTP_ANY,HTTP_GET,HTTP_POST};
class WebServer {
  using Handler=std::function<void(void)>;
  struct Route {String path;HTTPMethod verb;Handler fn;};
  std::vector<Route> routes;
  std::vector<std::pair<String,String>> params;
  Handler missing;
  int port;
  String path,id,body;
  HTTPMethod verb=HTTP_ANY;
  void parse(String data){
    while(data.length()){
      int end=data.indexOf('&');
      String item=end<0?data:data.substring(0,end);
      int eq=item.indexOf('=');
      params.push_back({pf::decode(eq<0?item:item.substring(0,eq)),eq<0?String(""):pf::decode(item.substring(eq+1))});
      if(end<0)break;
      data.remove(0,end+1);
    }
  }
public:
  explicit WebServer(int p=80):port(p){}
  void begin(){pf::tx("listen|"+String(port));}
  void stop(){pf::tx("close|"+String(port));}
  void on(String p,HTTPMethod m,Handler fn){routes.push_back({p,m,fn});}
  void on(String p,Handler fn){on(p,HTTP_ANY,fn);}
  void onNotFound(Handler fn){missing=fn;}
  String uri(){return path;}
  HTTPMethod method(){return verb;}
  int args(){return params.size();}
  String argName(int i){return i>=0 && i<args()?params[i].first:String("");}
  String arg(int i){return i>=0 && i<args()?params[i].second:String("");}
  bool hasArg(String key){for(auto &p:params)if(p.first==key)return true;return false;}
  String arg(String key){for(auto &p:params)if(p.first==key)return p.second;return "";}
  void send(int code,String type="text/plain",const String &content=""){
    if(!id.length())return;
    const String requestId=id;
    id="";
    const String prefix="reply|"+requestId+"|";
    const String meta=String(code)+"|"+type+"|";
    const size_t total=content.length();
    if(total>128*1024 || type.length()>255 || type.indexOf('|')>=0){
      pf::tx(prefix+"507|text/plain|Simulation supports up to 128 KiB per HTTP response");
      return;
    }
    if(prefix.length()+meta.length()+total<=4096){
      pf::tx(prefix+meta+content);
      return;
    }
    // The shared mailbox is 4096 bytes. Keep each frame independently UTF-8 decodable.
    for(size_t offset=0;offset<total;){
      size_t end=offset+3750;
      if(end>=total)end=total;
      else while(end>offset && (uint8_t(content[end])&0xc0)==0x80)--end;
      const String header="chunk|"+requestId+"|"+String(offset)+"|"+String(total)+"|"+meta;
      if(end==offset || !pf::tx(header+content.substring(offset,end))){
        pf::tx(prefix+"503|text/plain|Simulation response interrupted");
        return;
      }
      offset=end;
    }
  }
  void handleClient(){
    pf_air_poll();
    for(auto it=pf::incoming.begin();it!=pf::incoming.end();++it){
      String line=*it;
      if(pf::field(line).toInt()!=port)continue;
      pf::incoming.erase(it);
      id=pf::field(line);
      verb=pf::field(line)=="POST"?HTTP_POST:HTTP_GET;
      path=pf::field(line);
      body=line;
      params.clear();
      int q=path.indexOf('?');
      if(q>=0){parse(path.substring(q+1));path.remove(q);}
      if(verb==HTTP_POST){
        if(body.indexOf('=')>=0)parse(body);
        params.push_back({"plain",body});
      }
      for(auto &route:routes)if(route.path==path && (route.verb==HTTP_ANY||route.verb==verb)){
        route.fn();return;
      }
      if(missing)missing();else send(404,"text/plain","Not found");
      return;
    }
  }
};
class HTTPClient {
  String url,data;
public:
  bool begin(String address){url=address;return url.startsWith("http://");}
  void addHeader(String,String){} // Body is available as plain text and form fields.
  int request(String method,String body){
    data="";pf::reply="";
    if(!WiFi.isConnected() && !pf::ap.length())return -1;
    if(!pf::tx("fetch|"+String(++pf::clientId)+"|"+method+"|"+url+"|"+body))return -1;
    if(!pf::wait([]{return pf::reply.length();},8000))return -11;
    int code=pf::field(pf::reply).toInt();data=pf::reply;return code;
  }
  int GET(){return request("GET","");}
  int POST(String value){return request("POST",value);}
  String getString(){return data;}
  void end(){url="";data="";}
};

class BluetoothSerial : public Stream {
public:
  bool begin(String name="ESP32",bool master=false){
    return pf::tx(String("spp|")+(master?"1|":"0|")+name);
  }
  bool connect(String name){
    pf::joining=true;
    return pf::tx("connect|"+name) && pf::wait([]{return !pf::joining;}) && pf::paired;
  }
  bool connected(unsigned timeout=0){
    pf_air_poll();
    if(timeout && !pf::paired)pf::wait([]{return pf::paired;},timeout);
    return pf::paired;
  }
  bool hasClient(){return connected();}
  bool disconnect(){pf::paired=false;pf::classic="";return pf::tx("unlink");}
  void end(){disconnect();pf::tx("sppOff");}
  int available() override{pf_air_poll();return pf::classic.length();}
  int peek() override{return available()?uint8_t(pf::classic[0]):-1;}
  int read() override{int ch=peek();if(ch>=0)pf::classic.remove(0,1);return ch;}
  void flush() override{}
  using Print::write;
  size_t write(uint8_t c) override{return write(&c,1);}
  size_t write(const uint8_t *data,size_t n) override{
    if(!connected() || !n)return 0;
    return pf::tx("data|"+String((const char*)data,n))?n:0;
  }
};

class BLECharacteristic;
class BLECharacteristicCallbacks {
public:
  virtual ~BLECharacteristicCallbacks()=default;
  virtual void onWrite(BLECharacteristic*){}
  virtual void onRead(BLECharacteristic*){}
};
class BLE2902 {};
class BLECharacteristic {
  String value,uuid,service;
  BLECharacteristicCallbacks *cb=nullptr;
  int flags,index;
public:
  static constexpr int PROPERTY_READ=1,PROPERTY_WRITE=2,PROPERTY_NOTIFY=4,PROPERTY_WRITE_NR=8;
  BLECharacteristic(String s,String u,int f,int i):uuid(u),service(s),flags(f),index(i){}
  void publish(){pf::tx("char|"+String(index)+"|"+service+"|"+uuid+"|"+String(flags)+"|"+value);}
  void setCallbacks(BLECharacteristicCallbacks *c){cb=c;}
  void addDescriptor(BLE2902*){}
  void setValue(String text){value=text;}
  void setValue(uint8_t *data,size_t n){value=String((const char*)data,n);}
  String getValue(){return value;}
  void notify(){if(flags&PROPERTY_NOTIFY)pf::tx("notify|"+String(index)+"|"+value);}
  void access(bool write,String text){
    if(write && (flags&(PROPERTY_WRITE|PROPERTY_WRITE_NR))){
      value=text;if(cb)cb->onWrite(this);
    }else if(!write && (flags&PROPERTY_READ)){
      if(cb)cb->onRead(this);
      pf::tx("value|"+String(index)+"|"+value);
    }
  }
};
static std::vector<BLECharacteristic*> pfChars;
class BLEService {
  String id;
  std::vector<BLECharacteristic*> chars;
public:
  BLEService(String uuid):id(uuid){}
  BLECharacteristic* createCharacteristic(String uuid,int flags){
    auto *ch=new BLECharacteristic(id,uuid,flags,pfChars.size());
    pfChars.push_back(ch);chars.push_back(ch);return ch;
  }
  void start(){for(auto *ch:chars)ch->publish();}
};
class BLEAdvertising {
public:
  void addServiceUUID(String){}
  void start(){pf::tx("advertise");}
  void stop(){pf::tx("hide");}
};
static BLEAdvertising pfAd;
class BLEServer;
class BLEServerCallbacks {
public:
  virtual ~BLEServerCallbacks()=default;
  virtual void onConnect(BLEServer*){}
  virtual void onDisconnect(BLEServer*){}
};
class BLEServer {
public:
  BLEServerCallbacks *callbacks=nullptr;
  void setCallbacks(BLEServerCallbacks *c){callbacks=c;}
  BLEService *createService(String uuid){return new BLEService(uuid);}
  BLEAdvertising *getAdvertising(){return &pfAd;}
  void startAdvertising(){pfAd.start();}
};
static BLEServer pfServer;
class BLEDevice {
public:
  static void init(String name){pf::tx("ble|"+name);}
  static BLEServer *createServer(){return &pfServer;}
  static BLEAdvertising *getAdvertising(){return &pfAd;}
  static void startAdvertising(){pfAd.start();}
};
extern "C" void pf_air_poll(){
  size_t n=pf_mailbox[1469];
  if(!n || n>4096)return;
  auto bytes=reinterpret_cast<volatile uint8_t*>(&pf_mailbox[2496]);
  String line;line.reserve(n);
  for(size_t i=0;i<n;i++)line+=char(bytes[i]);
  pf_mailbox[1469]=0;
  String op=pf::field(line);
  if(op=="station")pf::station=line;
  else if(op=="ap")pf::ap=line;
  else if(op=="http" && pf::incoming.size()<16)pf::incoming.push_back(line);
  else if(op=="result"){
    if(pf::field(line).toInt()==pf::clientId)pf::reply=line;
  }else if(op=="link"){
    pf::paired=line=="1";pf::joining=false;pf::classic="";
  }else if(op=="data" && pf::paired && pf::classic.length()+line.length()<=8192)pf::classic+=line;
  else if(op=="bleLink"){
    if(pfServer.callbacks){
      if(line=="1")pfServer.callbacks->onConnect(&pfServer);
      else pfServer.callbacks->onDisconnect(&pfServer);
    }
  }else if(op=="write"||op=="read"){
    unsigned i=pf::field(line).toInt();
    if(i<pfChars.size())pfChars[i]->access(op=="write",line);
  }
}
