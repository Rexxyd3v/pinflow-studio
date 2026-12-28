#pragma once
// Arduino-ESP32 simulation facade. Only the DIO simulation sketch includes this file.
// Protocol fields use | separators, with an unrestricted final text payload.
#include <Arduino.h>
#include <IPAddress.h>
#include <Client.h>
#include <Udp.h>
#include <NetworkEvents.h>
#include <functional>
#include <algorithm>
#include <map>
#include <memory>
#include <vector>
extern "C" volatile uint32_t pf_mailbox[];
extern "C" void pf_air_poll();

using WiFiEvent_t=arduino_event_id_t;
using WiFiEventInfo_t=arduino_event_info_t;
using wifi_event_id_t=size_t;
#ifndef WIFI_OFF
#define WIFI_OFF WIFI_MODE_NULL
#define WIFI_STA WIFI_MODE_STA
#define WIFI_AP WIFI_MODE_AP
#define WIFI_AP_STA WIFI_MODE_APSTA
#endif
namespace pf {
struct EventHandler {size_t id;arduino_event_id_t event;std::function<void(arduino_event_t*)> call;};
inline std::vector<EventHandler> eventHandlers;
inline std::vector<arduino_event_t> events;
inline size_t eventId=0;
inline void event(arduino_event_id_t id,arduino_event_info_t info={}){if(events.size()<32)events.push_back({id,info});}
inline void dispatch(){
  static bool active=false;if(active)return;active=true;
  while(!events.empty()){
    auto value=events.front();events.erase(events.begin());auto handlers=eventHandlers;
    for(auto &handler:handlers)if(handler.event==ARDUINO_EVENT_MAX||handler.event==value.event_id)handler.call(&value);
  }active=false;
}
}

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
inline String station,ap,classic,reply;
inline std::function<void(const uint8_t*,size_t)> sppCallback;
inline bool paired=false,joining=false;
inline int clientId=0;
inline String replyBody,replyStatus;
inline int replyExpected=0;
inline std::vector<String> incoming;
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
inline String hex(const uint8_t *data,size_t n){
  static const char digits[]="0123456789abcdef";String out;out.reserve(n*2);
  for(size_t i=0;i<n;i++){out+=digits[data[i]>>4];out+=digits[data[i]&15];}return out;
}
inline String unhex(const String &s){
  String out;out.reserve(s.length()/2);
  for(unsigned i=0;i+1<s.length();i+=2)out+=char(strtol(s.substring(i,i+2).c_str(),nullptr,16));return out;
}
inline int socketId=0,dnsId=0;
inline String dnsReply,hostname="esp32";
inline bool dnsReady=false,hostnameReady=false,scanReady=false;
inline int configured=-1;
inline std::vector<std::pair<String,bool>> scans;
inline int resolve(const char *host,IPAddress &out){
  if(!host)return 0;
  if(out.fromString(host))return 1;
  dnsReady=false;dnsReply="";dnsId=++socketId;
  if(!tx("dns|"+String(dnsId)+"|"+host)||!wait([]{return dnsReady;}))return 0;
  out=ip(dnsReply);return dnsReply!="0.0.0.0";
}
struct Datagram {String data,ip;uint16_t port=0;};
struct UdpState {int id=++socketId,bound=-1,sent=-1;std::vector<Datagram> queue;};
struct TcpState {
  int id;bool open=false,ready=false;int ack=-1;String rx,remote;uint16_t port=0,local=0;unsigned consumed=0;
  explicit TcpState(int n):id(n){}
};
struct ServerState {int id=++socketId;bool ready=false,listening=false;std::vector<std::shared_ptr<TcpState>> pending;};
inline std::map<int,UdpState*> datagrams;
inline std::map<int,std::weak_ptr<TcpState>> streams;
inline std::map<int,ServerState*> servers;
inline bool socketEvent(String op,String line){
  if(op=="dnsResult") {if(field(line).toInt()==dnsId){dnsReply=line;dnsReady=true;}return true;}
  if(op=="hostname"){hostname=line;hostnameReady=true;return true;}
  if(op=="scanItem"){String ssid=field(line);if(scans.size()<32)scans.push_back({decode(ssid),line=="1"});return true;}
  if(op=="scanDone"){scanReady=true;event(ARDUINO_EVENT_WIFI_SCAN_DONE);return true;}
  if(op=="ipConfig"){configured=line.toInt();return true;}
  if(op.startsWith("udp")){
    int id=field(line).toInt();auto found=datagrams.find(id);if(found==datagrams.end())return true;
    auto &s=*found->second;
    if(op=="udpBound")s.bound=line.toInt();
    else if(op=="udpSent")s.sent=line.toInt();
    else if(op=="udpData"&&s.queue.size()<8){String ip=field(line);int port=field(line).toInt();s.queue.push_back({unhex(line),ip,uint16_t(port)});}
    return true;
  }
  if(op=="tcpListening"){
    int id=field(line).toInt();auto it=servers.find(id);
    if(it!=servers.end()){it->second->listening=line=="1";it->second->ready=true;}return true;
  }
  if(op=="tcpAccept"){
    int id=field(line).toInt(),client=field(line).toInt();auto it=servers.find(id);
    if(it==servers.end()||it->second->pending.size()>=16){tx("tcpStop|"+String(client));return true;}
    auto s=std::make_shared<TcpState>(client);s->remote=field(line);s->port=field(line).toInt();s->local=line.toInt();s->open=s->ready=true;
    streams[client]=s;it->second->pending.push_back(s);return true;
  }
  if(op.startsWith("tcp")){
    int id=field(line).toInt();auto it=streams.find(id);if(it==streams.end())return true;
    auto s=it->second.lock();if(!s){streams.erase(it);return true;}
    if(op=="tcpConnected"){
      s->open=field(line)=="1";s->ready=true;
      if(s->open){s->remote=field(line);s->port=field(line).toInt();s->local=line.toInt();}
    }else if(op=="tcpClosed"){s->open=false;s->ready=true;}
    else if(op=="tcpAck")s->ack=line.toInt();
    else if(op=="tcpData"){
      String data=unhex(line);
      if(s->rx.length()+data.length()<=16384)s->rx+=data;
      else {s->open=false;tx("tcpStop|"+String(s->id));}
    }
    return true;
  }
  return false;
}
}

enum wl_status_t {WL_IDLE_STATUS,WL_NO_SSID_AVAIL,WL_SCAN_COMPLETED,WL_CONNECTED,WL_CONNECT_FAILED,WL_CONNECTION_LOST,WL_DISCONNECTED};
class WiFiClass {
  String name,password;wifi_mode_t currentMode=WIFI_MODE_NULL;bool reconnectEnabled=true;
public:
  bool mode(wifi_mode_t m) {
    currentMode=m;
    if(m==WIFI_OFF||m==WIFI_AP)disconnect();
    if(m==WIFI_OFF||m==WIFI_STA)softAPdisconnect();
    return true;
  }
  wl_status_t begin(String ssid,String pass="") {
    name=ssid;password=pass;pf::station="";if(currentMode==WIFI_MODE_NULL)currentMode=WIFI_MODE_STA;
    pf::event(ARDUINO_EVENT_WIFI_STA_START);
    pf::tx("join|"+pf::escape(ssid)+"|"+pass);
    return WL_IDLE_STATUS;
  }
  bool softAP(String ssid,String pass=""){
    if(currentMode==WIFI_MODE_NULL)currentMode=WIFI_MODE_AP;
    pf::ap="";
    return pf::tx("ap|"+pf::escape(ssid)+"|"+pass) &&
      pf::wait([]{return pf::ap.length();}) && pf::ap!="0";
  }
  bool softAPdisconnect(bool=false){if(pf::ap.length()&&pf::ap!="0")pf::event(ARDUINO_EVENT_WIFI_AP_STOP);pf::ap="";return pf::tx("apOff");}
  bool disconnect(bool=false,bool erase=false){if(erase){name="";password="";}return pf::tx("leave");}
  wifi_mode_t getMode(){return currentMode;}
  bool reconnect(){return name.length()&&begin(name,password)!=WL_CONNECT_FAILED;}
  bool setAutoReconnect(bool enabled){reconnectEnabled=enabled;return pf::tx("autoReconnect|"+String(int(enabled)));}
  bool getAutoReconnect(){return reconnectEnabled;}
  bool config(IPAddress local,IPAddress gateway,IPAddress subnet,IPAddress dns1=IPAddress(0,0,0,0),IPAddress=IPAddress(0,0,0,0)){
    pf::configured=-1;
    return pf::tx("ipConfig|"+local.toString()+"|"+gateway.toString()+"|"+subnet.toString()+"|"+dns1.toString())&&
      pf::wait([]{return pf::configured>=0;})&&pf::configured==1;
  }
  wifi_event_id_t onEvent(NetworkEventCb cb,arduino_event_id_t event=ARDUINO_EVENT_MAX){
    auto id=++pf::eventId;pf::eventHandlers.push_back({id,event,[cb](arduino_event_t *value){cb(value->event_id);}});return id;
  }
  wifi_event_id_t onEvent(NetworkEventFuncCb cb,arduino_event_id_t event=ARDUINO_EVENT_MAX){
    auto id=++pf::eventId;pf::eventHandlers.push_back({id,event,[cb](arduino_event_t *value){cb(value->event_id,value->event_info);}});return id;
  }
  wifi_event_id_t onEvent(NetworkEventSysCb cb,arduino_event_id_t event=ARDUINO_EVENT_MAX){
    auto id=++pf::eventId;pf::eventHandlers.push_back({id,event,cb});return id;
  }
  void removeEvent(wifi_event_id_t id){pf::eventHandlers.erase(std::remove_if(pf::eventHandlers.begin(),pf::eventHandlers.end(),[id](auto &h){return h.id==id;}),pf::eventHandlers.end());}
  wl_status_t status(){
    pf_air_poll();
    if(pf::station=="0")return WL_CONNECT_FAILED;
    return pf::station.length()?WL_CONNECTED:WL_DISCONNECTED;
  }
  bool isConnected(){return status()==WL_CONNECTED;}
  String SSID(){return name;}
  IPAddress localIP(){pf_air_poll();return pf::ip(pf::station);}
  IPAddress softAPIP(){return pf::ip(pf::ap);}
  int hostByName(const char *host,IPAddress &out,uint32_t=10000){return pf::resolve(host,out);}
  bool setHostname(const char *value){
    if(!value)return false;pf::hostnameReady=false;
    return pf::tx("hostname|"+String(value))&&pf::wait([]{return pf::hostnameReady;})&&pf::hostname==value;
  }
  const char *getHostname(){return pf::hostname.c_str();}
  int16_t scanNetworks(bool async=false,bool=false,bool=false,uint32_t=300,uint8_t=0){
    pf::scans.clear();pf::scanReady=false;
    if(!pf::tx("scan"))return -2;
    if(async)return -1;
    return pf::wait([]{return pf::scanReady;})?pf::scans.size():-2;
  }
  int16_t scanComplete(){pf_air_poll();return pf::scanReady?pf::scans.size():-1;}
  void scanDelete(){pf::scans.clear();pf::scanReady=false;}
  String SSID(uint8_t i){return i<pf::scans.size()?pf::scans[i].first:String("");}
  uint8_t encryptionType(uint8_t i){return i<pf::scans.size()&&pf::scans[i].second?3:0;}
  IPAddress broadcastIP(){auto value=localIP();if(value!=IPAddress(0,0,0,0))value[3]=255;return value;}
  IPAddress gatewayIP(){auto value=localIP();if(value!=IPAddress(0,0,0,0))value[3]=1;return value;}
  IPAddress subnetMask(){return isConnected()?IPAddress(255,255,255,0):IPAddress(0,0,0,0);}
  IPAddress softAPbroadcastIP(){auto value=softAPIP();if(value!=IPAddress(0,0,0,0))value[3]=255;return value;}
};
inline WiFiClass WiFi;
#include "PinFlowESPNow.h"

class WiFiUDP : public UDP {
  pf::UdpState state;String output,host,group;uint16_t port=0;pf::Datagram current;
  uint8_t bind(IPAddress local,uint16_t p,String multicast=""){
    state.bound=-1;pf::datagrams[state.id]=&state;
    bool ok=pf::tx("udpBind|"+String(state.id)+"|"+String(p)+"|"+local.toString()+"|"+multicast)&&
      pf::wait([this]{return state.bound>=0;})&&state.bound>0;
    if(ok)group=multicast;return ok;
  }
public:
  WiFiUDP(){pf::datagrams[state.id]=&state;}
  WiFiUDP(const WiFiUDP&)=delete;WiFiUDP& operator=(const WiFiUDP&)=delete;
  ~WiFiUDP(){stop();pf::datagrams.erase(state.id);}
  uint8_t begin(uint16_t p) override{return bind(IPAddress(0,0,0,0),p);}
  uint8_t begin(IPAddress local,uint16_t p){return bind(local,p);}
  uint8_t beginMulticast(IPAddress address,uint16_t p){return bind(IPAddress(0,0,0,0),p,address.toString());}
  void stop() override{if(state.bound>0)pf::tx("udpStop|"+String(state.id));state.bound=0;state.queue.clear();current.data="";output="";group="";}
  int beginPacket(IPAddress address,uint16_t p) override{return beginPacket(address.toString().c_str(),p);}
  int beginPacket(const char *address,uint16_t p) override{
    if(!address||!p||((state.bound<=0)&&!begin(0)))return 0;
    host=address;port=p;output="";return 1;
  }
  int beginPacket(){return beginPacket(current.ip.c_str(),current.port);}
  int beginMulticastPacket(){return group.length()?beginPacket(group.c_str(),state.bound):0;}
  int endPacket() override{
    if(!host.length()||!port||state.bound<=0)return 0;state.sent=-1;
    return pf::tx("udpSend|"+String(state.id)+"|"+host+"|"+String(port)+"|"+pf::hex((const uint8_t*)output.c_str(),output.length()))&&
      pf::wait([this]{return state.sent>=0;})&&state.sent==1;
  }
  using Print::write;
  size_t write(uint8_t c) override{return write(&c,1);}
  size_t write(const uint8_t *data,size_t n) override{
    if(!data||output.length()+n>1472)return 0;output.concat((const char*)data,n);return n;
  }
  int parsePacket() override{
    pf_air_poll();current.data="";
    if(state.queue.empty())return 0;
    current=state.queue.front();state.queue.erase(state.queue.begin());return current.data.length();
  }
  int available() override{return current.data.length();}
  int peek() override{return available()?uint8_t(current.data[0]):-1;}
  int read() override{int c=peek();if(c>=0)current.data.remove(0,1);return c;}
  int read(unsigned char *buffer,size_t len) override{
    len=std::min(len,size_t(current.data.length()));if(!buffer)return 0;
    memcpy(buffer,current.data.c_str(),len);current.data.remove(0,len);return len;
  }
  int read(char *buffer,size_t len){return read((unsigned char*)buffer,len);}
  void flush() override{clear();}
  void clear(){current.data="";}
  IPAddress remoteIP() override{return pf::ip(current.ip);}
  uint16_t remotePort() override{return current.port;}
  uint16_t localPort(){return state.bound>0?state.bound:0;}
};

class WiFiClient : public Client {
  std::shared_ptr<pf::TcpState> state;
  std::function<size_t(const uint8_t*,size_t)> virtualWrite;
  std::function<bool()> virtualOpen;
  void credit(unsigned count){
    if(!state||!count)return;state->consumed+=count;
    if(state->consumed>=512||!state->rx.length()){
      if(pf::tx("tcpConsumed|"+String(state->id)+"|"+String(state->consumed)))state->consumed=0;
    }
  }
protected:
  bool secure=false,verifyPeer=true;
  String rootCA;
public:
  WiFiClient()=default;
  explicit WiFiClient(std::shared_ptr<pf::TcpState> s):state(s){}
  WiFiClient(std::function<size_t(const uint8_t*,size_t)> write,std::function<bool()> open)
    :virtualWrite(write),virtualOpen(open){}
  ~WiFiClient(){if(state&&state.use_count()==1)stop();}
  int connect(IPAddress address,uint16_t port) override{return connect(address.toString().c_str(),port);}
  int connect(const char *host,uint16_t port) override{return connect(host,port,secure?15000:4000);}
  int connect(IPAddress address,uint16_t port,int32_t timeout){return connect(address.toString().c_str(),port,timeout);}
  int connect(const char *host,uint16_t port,int32_t timeout){
    stop();if(!host||!port)return 0;
    state=std::make_shared<pf::TcpState>(++pf::socketId);pf::streams[state->id]=state;
    bool ok=pf::tx("tcpConnect|"+String(state->id)+"|"+host+"|"+String(port)+"|"+String(int(secure))+"|"+
      String(int(verifyPeer))+"|"+pf::hex((const uint8_t*)rootCA.c_str(),rootCA.length()))&&
      pf::wait([this]{return state->ready;},timeout>0?timeout:4000)&&state->open;
    if(!ok)stop();return ok;
  }
  using Print::write;
  size_t write(uint8_t c) override{return write(&c,1);}
  size_t write(const uint8_t *data,size_t n) override{
    if(virtualWrite)return virtualOpen()?virtualWrite(data,n):0;
    if(!data||!state)return 0;size_t done=0;
    while(done<n&&state->open){
      size_t count=std::min(n-done,size_t(1024));state->ack=-1;
      if(!pf::tx("tcpSend|"+String(state->id)+"|"+pf::hex(data+done,count))||
        !pf::wait([this]{return state->ack>=0||!state->open;})||state->ack!=int(count))break;
      done+=count;
    }return done;
  }
  int available() override{pf_air_poll();return state?state->rx.length():0;}
  int peek() override{return available()?uint8_t(state->rx[0]):-1;}
  int read() override{int c=peek();if(c>=0){state->rx.remove(0,1);credit(1);}return c;}
  int read(uint8_t *buffer,size_t len) override{
    len=std::min(len,size_t(available()));if(!buffer||!len)return 0;
    memcpy(buffer,state->rx.c_str(),len);state->rx.remove(0,len);credit(len);return len;
  }
  int read(char *buffer,size_t len){return read((uint8_t*)buffer,len);}
  void flush() override{}
  void stop() override{if(virtualWrite){virtualWrite={};virtualOpen={};return;}if(state){pf::tx("tcpStop|"+String(state->id));state->open=false;state->rx="";}}
  uint8_t connected() override{if(virtualWrite)return virtualOpen();pf_air_poll();return state&&(state->open||state->rx.length());}
  operator bool() override{return connected();}
  IPAddress remoteIP(){return state?pf::ip(state->remote):IPAddress(0,0,0,0);}
  uint16_t remotePort(){return state?state->port:0;}
  uint16_t localPort(){return state?state->local:0;}
};
class WiFiClientSecure : public WiFiClient {
public:
  WiFiClientSecure(){secure=true;}
  void setCACert(const char *certificate){rootCA=certificate?certificate:"";verifyPeer=true;}
  void setInsecure(){verifyPeer=false;}
  String getRootCA() const{return rootCA;}
  bool verifiesPeer() const{return verifyPeer;}
};
using NetworkClientSecure=WiFiClientSecure;
class WiFiServer {
  pf::ServerState state;uint16_t port;uint8_t backlog;
public:
  explicit WiFiServer(uint16_t p=80,uint8_t maximum=4):port(p),backlog(maximum){pf::servers[state.id]=&state;}
  WiFiServer(const WiFiServer&)=delete;WiFiServer& operator=(const WiFiServer&)=delete;
  ~WiFiServer(){end();pf::servers.erase(state.id);}
  void begin(uint16_t p=0){
    if(p)port=p;state.ready=false;
    if(pf::tx("tcpListen|"+String(state.id)+"|"+String(port)+"|"+String(backlog)))pf::wait([this]{return state.ready;});
  }
  bool hasClient(){pf_air_poll();return !state.pending.empty();}
  WiFiClient accept(){
    pf_air_poll();if(state.pending.empty())return WiFiClient();
    auto client=state.pending.front();state.pending.erase(state.pending.begin());
    pf::tx("tcpAcceptAck|"+String(client->id));return WiFiClient(client);
  }
  WiFiClient available(){return accept();}
  void end(){
    if(state.listening)pf::tx("tcpStopServer|"+String(state.id));state.listening=false;
    for(auto &client:state.pending)pf::tx("tcpStop|"+String(client->id));state.pending.clear();
  }
  void stop(){end();}
  explicit operator bool() const{return state.listening;}
};
using NetworkClient=WiFiClient;
using NetworkServer=WiFiServer;
using NetworkUDP=WiFiUDP;

class WiFiMulti {
  std::vector<std::pair<String,String>> accessPoints;
public:
  bool addAP(const char *ssid,const char *password=nullptr){if(!ssid||!strlen(ssid))return false;accessPoints.push_back({ssid,password?password:""});return true;}
  uint8_t run(uint32_t timeout=5000){
    if(WiFi.isConnected())return WL_CONNECTED;
    for(auto &ap:accessPoints){WiFi.begin(ap.first,ap.second);if(pf::wait([]{return WiFi.isConnected();},timeout))return WL_CONNECTED;}
    return WiFi.status();
  }
};

enum HTTPMethod {HTTP_ANY,HTTP_GET,HTTP_POST};
class WebServer {
  using Handler=std::function<void(void)>;
  struct Route {String path;HTTPMethod verb;Handler fn;};
  std::vector<Route> routes;
  std::vector<std::pair<String,String>> params;
  Handler missing;
  int port;
  WiFiServer listener;
  WiFiClient peer;
  String pending;
  String responseHeaders,virtualBytes;
  String previousFrame;
  bool multipart=false;
  // Preserve the running sketch's local variables between preview frames.
  // The viewer grants one frame at a time. Release the synchronous handler
  // when another route arrives, the preview stops or the client goes away.
  bool previewConnected(){
    if(!virtualActive||!previousFrame.length())return virtualActive;
    if(!pf::wait([]{return !pf::incoming.empty();},750))return virtualActive=false;
    String next=pf::incoming.front();
    if(pf::field(next).toInt()!=port)return virtualActive=false;
    String nextId=pf::field(next);
    if(pf::field(next)!="NEXT:"+previousFrame)return virtualActive=false;
    pf::incoming.erase(pf::incoming.begin());
    id=nextId;previousFrame="";
    return true;
  }
  void sendPreviewHeaders(const String &requestId){
    if(!responseHeaders.length())return;
    if(responseHeaders.length()<=3800)pf::tx("headers|"+requestId+"|"+responseHeaders);
    responseHeaders="";
  }
  bool virtualActive=false;
  uint32_t receivedAt=0;
  void releasePeer(){
    peer.stop();
    peer=WiFiClient();
    pending="";
  }
  // Keep partial requests between loop() calls. A peer FIN may follow the
  // final CRLF before handleClient runs, so consume buffered bytes first.
  bool readHttp(){
    if(!peer){
      pending="";
      if(!listener.hasClient())return false;
      peer=listener.accept();
      receivedAt=millis();
    }
    if(uint32_t(millis()-receivedAt)>5000){releasePeer();return false;}
    uint8_t buf[512];
    int n=peer.read(buf,sizeof(buf));
    if(n>0){
      receivedAt=millis();
      if(pending.length()+n>8192||!pending.concat((const char*)buf,n)){releasePeer();return false;}
    }
    int split=pending.indexOf("\r\n\r\n");
    if(split<0)return false;
    int lineEnd=pending.indexOf("\r\n");
    String line=pending.substring(0,lineEnd);
    int space=line.indexOf(' '),last=line.lastIndexOf(' ');
    String method=line.substring(0,space);
    if(space<1||last<=space+1||!line.substring(last+1).startsWith("HTTP/1.")||
        (method!="GET"&&method!="POST")){releasePeer();return false;}
    unsigned length=0;
    for(int start=lineEnd+2;start<split;){
      int end=pending.indexOf("\r\n",start);
      String header=pending.substring(start,end);
      header.toLowerCase();
      if(header.startsWith("transfer-encoding:")){releasePeer();return false;}
      if(header.startsWith("content-length:")){
        String count=header.substring(15);count.trim();
        if(!count.length()||count.length()>4||count.toInt()>8192-split-4){releasePeer();return false;}
        length=count.toInt();
      }
      start=end+2;
    }
    if(pending.length()<split+4+length)return false;
    path=line.substring(space+1,last);
    body=pending.substring(split+4,split+4+length);
    verb=method=="POST"?HTTP_POST:HTTP_GET;
    id="tcp";
    return true;
  }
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
  explicit WebServer(int p=80):port(p),listener(p){}
  void begin(){listener.begin();pf::tx("listen|"+String(port));}
  void stop(){releasePeer();listener.end();pf::tx("close|"+String(port));}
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
  void sendHeader(String name,String value,bool first=false){
    if(name.indexOf('\r')>=0||name.indexOf('\n')>=0||value.indexOf('\r')>=0||value.indexOf('\n')>=0)return;
    String header=name+": "+value+"\r\n";
    if(first)responseHeaders=header+responseHeaders;else responseHeaders+=header;
  }
  void send_P(int code,const char *type,const char *content,size_t length){
    if(!id.length()||(!content&&length))return;
    if(id=="tcp"){
      id="";
      peer.print("HTTP/1.1 "+String(code)+" OK\r\nContent-Type: "+String(type?type:"text/plain")+
        "\r\nContent-Length: "+String(length)+"\r\n"+responseHeaders+"Connection: close\r\n\r\n");
      responseHeaders="";
      peer.write((const uint8_t*)content,length);
      return;
    }
    String requestId=id;id="";
    if(length>512*1024){pf::tx("reply|"+requestId+"|507|text/plain|Image exceeds simulation limit");return;}
    sendPreviewHeaders(requestId);
    if(!length){pf::tx("reply|"+requestId+"|"+String(code)+"|"+String(type?type:"text/plain")+"|");return;}
    for(size_t offset=0;offset<length;){
      size_t n=std::min(size_t(1500),length-offset);
      if(!pf::tx("binary|"+requestId+"|"+String(offset)+"|"+String(length)+"|"+String(code)+"|"+
          String(type?type:"application/octet-stream")+"|"+pf::hex((const uint8_t*)content+offset,n)))return;
      offset+=n;
    }
  }
  void send_P(int code,PGM_P type,PGM_P content){
    send_P(code,type,content,content?strlen_P(content):0);
  }
  WiFiClient client(){
    if(id=="tcp")return peer;
    virtualBytes="";previousFrame="";multipart=false;virtualActive=id.length()>0;
    return WiFiClient([this](const uint8_t *bytes,size_t n)->size_t{
      if(!bytes||virtualBytes.length()+n>512*1024+8192||!virtualBytes.concat((const char*)bytes,n)){
        virtualActive=false;return 0;
      }
      if(!multipart){
        int head=virtualBytes.indexOf("\r\n\r\n");
        if(head<0)return n;
        String headers=virtualBytes.substring(0,head);
        headers.toLowerCase();
        if(!headers.startsWith("http/1.") || headers.indexOf(" 200 ")<0 ||
           headers.indexOf("multipart/x-mixed-replace")<0){virtualActive=false;return 0;}
        responseHeaders+=virtualBytes.substring(0,head)+"\r\n";
        virtualBytes.remove(0,head+4);
        multipart=true;
      }
      int part=virtualBytes.indexOf("\r\n\r\n");
      if(part<0)return n;
      String fields=virtualBytes.substring(0,part);
      fields.toLowerCase();
      int len=fields.indexOf("content-length:");
      long size=0;
      if(len>=0)size=fields.substring(len+15).toInt();
      else {
        // Some camera sketches send delimited JPEGs without a length.
        for(size_t i=part+5;i<virtualBytes.length();i++)
          if(uint8_t(virtualBytes[i-1])==255&&uint8_t(virtualBytes[i])==217){size=i+1-(part+4);break;}
        if(!size)return n;
      }
      if(size<=0||size>512*1024){virtualActive=false;return 0;}
      if(virtualBytes.length()>=size_t(part+4+size)){
        pf::tx("multipart|"+id);
        previousFrame=id;
        send_P(200,"image/jpeg",virtualBytes.c_str()+part+4,size);
        virtualBytes.remove(0,part+4+size);
      }
      return n;
    },[this]{return previewConnected();});
  }
  void send(int code,String type="text/plain",const String &content=""){
    if(!id.length())return;
    if(id=="tcp"){
      id="";
      if(!peer)return;
      const char *reason=code==200?"OK":code==404?"Not Found":code==400?"Bad Request":"";
      type.replace("\r","");type.replace("\n","");
      peer.print("HTTP/1.1 "+String(code)+" "+reason+"\r\nContent-Type: "+type+
        "\r\nContent-Length: "+String(content.length())+"\r\n"+responseHeaders+"Connection: close\r\n\r\n");
      responseHeaders="";
      peer.print(content);
      return;
    }
    const String requestId=id;
    id="";
    const String prefix="reply|"+requestId+"|";
    const String meta=String(code)+"|"+type+"|";
    const size_t total=content.length();
    if(total>128*1024 || type.length()>255 || type.indexOf('|')>=0){
      pf::tx(prefix+"507|text/plain|Simulation supports up to 128 KiB per HTTP response");
      return;
    }
    sendPreviewHeaders(requestId);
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
    if(readHttp()){dispatch();releasePeer();id="";return;}
    for(auto it=pf::incoming.begin();it!=pf::incoming.end();++it){
      String line=*it;
      if(pf::field(line).toInt()!=port)continue;
      pf::incoming.erase(it);
      id=pf::field(line);
      verb=pf::field(line)=="POST"?HTTP_POST:HTTP_GET;
      path=pf::field(line);
      body=line;
      dispatch();return;
    }
  }
private:
  void dispatch(){
      responseHeaders="";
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
  }
};
class HTTPClient {
  String url,data;
  String ca;bool verify=true;
  std::map<String,String> headers;
public:
  bool begin(String address){url=address;return url.startsWith("http://")||url.startsWith("https://");}
  bool begin(Client&,String address){return begin(address);}
  bool begin(WiFiClientSecure &client,String address){ca=client.getRootCA();verify=client.verifiesPeer();return begin(address);}
  void addHeader(String name,String value,bool=false,bool replace=true){if(replace||!headers.count(name))headers[name]=value;}
  int request(String method,String body){
    data="";pf::reply="";
    if(!WiFi.isConnected() && !pf::ap.length())return -1;
    auto json=[](String s){s.replace("\\","\\\\");s.replace("\"","\\\"");s.replace("\n","\\n");s.replace("\r","\\r");return "\""+s+"\"";};
    String meta="{";for(auto &header:headers){if(meta.length()>1)meta+=",";meta+=json(header.first)+":"+json(header.second);}meta+="}";
    String security="{\"verify\":"+String(verify?"true":"false")+",\"ca\":"+json(ca)+"}";
    if(!pf::tx("fetch3|"+String(++pf::clientId)+"|"+method+"|"+url+"|"+
      pf::hex((const uint8_t*)meta.c_str(),meta.length())+"|"+pf::hex((const uint8_t*)security.c_str(),security.length())+"|"+pf::hex((const uint8_t*)body.c_str(),body.length())))return -1;
    if(!pf::wait([]{return pf::reply.length();},20000))return -11;
    int code=pf::field(pf::reply).toInt();data=pf::reply;return code;
  }
  int GET(){return request("GET","");}
  int POST(String value){return request("POST",value);}
  int PUT(String value){return request("PUT",value);}
  int PATCH(String value){return request("PATCH",value);}
  int DELETE(){return request("DELETE","");}
  int sendRequest(const char *method,String payload=""){return request(method,payload);}
  int getSize(){return data.length();}
  String getString(){return data;}
  void end(){url="";data="";headers.clear();ca="";verify=true;}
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
  void end(){disconnect();pf::sppCallback=nullptr;pf::tx("sppOff");}
  void onData(std::function<void(const uint8_t*,size_t)> callback){pf::sppCallback=callback;}
  int available() override{pf_air_poll();return pf::classic.length();}
  int peek() override{return available()?uint8_t(pf::classic[0]):-1;}
  int read() override{int ch=peek();if(ch>=0)pf::classic.remove(0,1);return ch;}
  void flush() override{}
  using Print::write;
  size_t write(uint8_t c) override{return write(&c,1);}
  size_t write(const uint8_t *data,size_t n) override{
    if(!data||!connected()||!n)return 0;
    size_t sent=0;
    while(sent<n){
      size_t count=std::min(size_t(1024),n-sent);
      if(!pf::tx("dataHex|"+pf::hex(data+sent,count)))break;
      sent+=count;
    }return sent;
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
  void setValue(const uint8_t *data,size_t n){value=String((const char*)data,n);}
  void setValue(uint16_t v){setValue((const uint8_t*)&v,sizeof(v));}
  void setValue(uint32_t v){setValue((const uint8_t*)&v,sizeof(v));}
  void setValue(int v){setValue((const uint8_t*)&v,sizeof(v));}
  void setValue(float v){setValue((const uint8_t*)&v,sizeof(v));}
  void setValue(double v){setValue((const uint8_t*)&v,sizeof(v));}
  String getValue() const{return value;}
  uint8_t *getData(){return (uint8_t*)value.c_str();}
  size_t getLength() const{return value.length();}
  void notify(){if(flags&PROPERTY_NOTIFY)pf::tx("notifyHex|"+String(index)+"|"+pf::hex((const uint8_t*)value.c_str(),value.length()));}
  void access(bool write,String text){
    if(write && (flags&(PROPERTY_WRITE|PROPERTY_WRITE_NR))){
      value=text;if(cb)cb->onWrite(this);
    }else if(!write && (flags&PROPERTY_READ)){
      if(cb)cb->onRead(this);
      pf::tx("valueHex|"+String(index)+"|"+pf::hex((const uint8_t*)value.c_str(),value.length()));
    }
  }
};
inline std::vector<BLECharacteristic*> pfChars;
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
inline BLEAdvertising pfAd;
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
inline BLEServer pfServer;
class BLEScan;
class BLEClient;
class BLEDevice {
public:
  static void init(String name){pf::tx("ble|"+name);}
  static BLEServer *createServer(){return &pfServer;}
  static BLEAdvertising *getAdvertising(){return &pfAd;}
  static void startAdvertising(){pfAd.start();}
  static BLEScan *getScan();
  static BLEClient *createClient();
};
#include "PinFlowBLEClient.h"
extern "C" inline __attribute__((used)) void pf_air_poll(){
  struct Dispatch {~Dispatch(){pf::dispatch();}} dispatch;
  size_t n=pf_mailbox[1469];
  if(!n || n>4096)return;
  auto bytes=reinterpret_cast<volatile uint8_t*>(&pf_mailbox[2496]);
  String line;line.reserve(n);
  for(size_t i=0;i<n;i++)line+=char(bytes[i]);
  pf_mailbox[1469]=0;
  String op=pf::field(line);
  if(pf::socketEvent(op,line))return;
  if(pf::nowEvent(op,line))return;
  if(pf::centralEvent(op,line))return;
  if(op=="station"){
    bool was=pf::station.length()&&pf::station!="0",connected=line.length()&&line!="0";
    pf::station=line;
    if(was&&!connected){pf::event(ARDUINO_EVENT_WIFI_STA_LOST_IP);pf::event(ARDUINO_EVENT_WIFI_STA_DISCONNECTED);}
    if(!was&&connected){
      pf::event(ARDUINO_EVENT_WIFI_STA_CONNECTED);arduino_event_info_t info={};
      info.got_ip.ip_info.ip.addr=uint32_t(pf::ip(line));pf::event(ARDUINO_EVENT_WIFI_STA_GOT_IP,info);
    }
  }
  else if(op=="ap"){bool was=pf::ap.length()&&pf::ap!="0";pf::ap=line;if(!was&&line!="0")pf::event(ARDUINO_EVENT_WIFI_AP_START);}
  else if(op=="http" && pf::incoming.size()<16)pf::incoming.push_back(line);
  else if(op=="result"){
    if(pf::field(line).toInt()==pf::clientId)pf::reply=line;
  }else if(op=="resultBegin"){
    if(pf::field(line).toInt()==pf::clientId){pf::replyStatus=pf::field(line);pf::replyExpected=line.toInt();pf::replyBody="";}
  }else if(op=="resultChunk"){
    if(pf::field(line).toInt()==pf::clientId){
      int offset=pf::field(line).toInt();String bytes=pf::unhex(line);
      if(offset==int(pf::replyBody.length())&&offset+bytes.length()<=128*1024)pf::replyBody+=bytes;
    }
  }else if(op=="resultEnd"){
    if(line.toInt()==pf::clientId&&pf::replyBody.length()==unsigned(pf::replyExpected))pf::reply=pf::replyStatus+"|"+pf::replyBody;
  }else if(op=="link"){
    pf::paired=line=="1";pf::joining=false;pf::classic="";
  }else if((op=="data"||op=="dataHex")&&pf::paired){
    String data=op=="dataHex"?pf::unhex(line):line;
    if(pf::sppCallback)pf::sppCallback((const uint8_t*)data.c_str(),data.length());
    else if(pf::classic.length()+data.length()<=8192)pf::classic+=data;
  }
  else if(op=="bleLink"){
    if(pfServer.callbacks){
      if(line=="1")pfServer.callbacks->onConnect(&pfServer);
      else pfServer.callbacks->onDisconnect(&pfServer);
    }
  }else if(op=="centralWrite"){
    String id=pf::field(line);unsigned i=pf::field(line).toInt();
    if(i<pfChars.size()){pfChars[i]->access(true,pf::unhex(line));pf::tx("bleWriteAck|"+id);}
  }else if(op=="write"||op=="read"){
    unsigned i=pf::field(line).toInt();
    if(i<pfChars.size())pfChars[i]->access(op=="write",line);
  }
}
