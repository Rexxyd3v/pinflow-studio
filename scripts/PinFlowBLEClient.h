#pragma once
class BLEUUID {
  String value;
public:
  BLEUUID()=default;
  BLEUUID(const char *s):value(s){}
  BLEUUID(String s):value(s){}
  BLEUUID(uint16_t n){char text[5];snprintf(text,sizeof(text),"%04x",n);value=text;}
  String toString() const{return value;}
  bool equals(BLEUUID other) const{return value.equalsIgnoreCase(other.value);}
};
class BLEAddress {
  String value;
public:
  BLEAddress()=default;
  BLEAddress(String s):value(s){value.replace(":","");value.toLowerCase();}
  String raw() const{return value;}
  String toString() const{String out;for(unsigned i=0;i<value.length();i+=2){if(i)out+=":";out+=value.substring(i,i+2);}return out;}
};
class BLEAdvertisedDevice {
  String name,services;BLEAddress address;
public:
  BLEAdvertisedDevice()=default;
  BLEAdvertisedDevice(String n,String a,String s):name(n),services(s),address(a){}
  String getName(){return name;}
  bool haveName(){return name.length();}
  BLEAddress getAddress(){return address;}
  bool haveServiceUUID(){return services.length();}
  bool isAdvertisingService(BLEUUID uuid){String all=","+services+",";return all.indexOf(","+uuid.toString()+",")>=0;}
};
class BLEScanResults {
public:
  std::vector<BLEAdvertisedDevice> devices;
  int getCount(){return devices.size();}
  BLEAdvertisedDevice getDevice(uint32_t i){return i<devices.size()?devices[i]:BLEAdvertisedDevice();}
};
class BLEAdvertisedDeviceCallbacks {public:virtual ~BLEAdvertisedDeviceCallbacks()=default;virtual void onResult(BLEAdvertisedDevice){};};
class BLEClient;
class BLERemoteCharacteristic;
class BLEClientCallbacks {public:virtual ~BLEClientCallbacks()=default;virtual void onConnect(BLEClient*){};virtual void onDisconnect(BLEClient*){};};
namespace pf {
inline BLEScanResults scanResults;inline bool bleScanReady=false,bleReady=false,bleConnected=false,bleSuccess=false;
inline String bleValue;inline int bleRequest=0;inline BLEClient *bleClient=nullptr;inline BLEClientCallbacks *bleCallbacks=nullptr;
struct Remote {String service,uuid;int flags;};
inline std::map<String,Remote> remotes;
inline std::map<String,std::pair<BLERemoteCharacteristic*,std::function<void(BLERemoteCharacteristic*,uint8_t*,size_t,bool)>>> subscriptions;
inline bool centralEvent(String op,String line){
  if(op=="bleScanItem"){
    String address=field(line),name=unhex(field(line));if(scanResults.devices.size()<24)scanResults.devices.push_back(BLEAdvertisedDevice(name,address,line));return true;
  }
  if(op=="bleScanDone"){bleScanReady=true;return true;}
  if(op=="bleRemote"){
    if(field(line).toInt()!=bleRequest)return true;String id=field(line),service=field(line),uuid=field(line);remotes[id]={service,uuid,int(line.toInt())};return true;
  }
  if(op=="bleCentralConnected"){
    if(field(line).toInt()==bleRequest){bleConnected=line=="1";bleReady=true;}return true;
  }
  if(op=="bleCentralDisconnected"){
    bleConnected=false;subscriptions.clear();if(bleCallbacks&&bleClient)bleCallbacks->onDisconnect(bleClient);return true;
  }
  if(op=="bleResult"){
    if(field(line).toInt()==bleRequest){bleSuccess=field(line)=="1";bleValue=unhex(line);bleReady=true;}return true;
  }
  if(op=="bleNotify"){
    String id=field(line),data=unhex(line);auto it=subscriptions.find(id);
    if(bleConnected&&it!=subscriptions.end()&&it->second.second)it->second.second(it->second.first,(uint8_t*)data.c_str(),data.length(),true);return true;
  }
  return false;
}
}
class BLEScan {
  BLEAdvertisedDeviceCallbacks *callbacks=nullptr;
public:
  void setAdvertisedDeviceCallbacks(BLEAdvertisedDeviceCallbacks *value,bool=false){callbacks=value;}
  void setActiveScan(bool){} // Both scan modes see the same simulated advertisements.
  BLEScanResults *start(uint32_t,bool=false){
    pf::scanResults.devices.clear();pf::bleScanReady=false;
    if(pf::tx("bleScan"))pf::wait([]{return pf::bleScanReady;});
    if(callbacks)for(auto &device:pf::scanResults.devices)callbacks->onResult(device);return &pf::scanResults;
  }
  BLEScanResults *getResults(){return &pf::scanResults;}
  void clearResults(){pf::scanResults.devices.clear();}
  void stop(){pf::bleScanReady=true;}
};
class BLERemoteCharacteristic {
  String id;
public:
  explicit BLERemoteCharacteristic(String key):id(key){}
  bool canRead(){return pf::remotes[id].flags&1;}
  bool canWrite(){return pf::remotes[id].flags&2;}
  bool canWriteNoResponse(){return pf::remotes[id].flags&8;}
  bool canNotify(){return pf::remotes[id].flags&4;}
  String readValue(){
    if(!pf::bleConnected||!canRead())return "";pf::bleReady=false;pf::bleSuccess=false;
    if(!pf::tx("bleRead|"+String(++pf::bleRequest)+"|"+id+"|")||!pf::wait([]{return pf::bleReady;})||!pf::bleSuccess)return "";return pf::bleValue;
  }
  bool writeValue(uint8_t *data,size_t n,bool=false){
    if(!pf::bleConnected||!(canWrite()||canWriteNoResponse())||n>512)return false;pf::bleReady=false;pf::bleSuccess=false;
    return pf::tx("bleWrite|"+String(++pf::bleRequest)+"|"+id+"|"+pf::hex(data,n))&&pf::wait([]{return pf::bleReady;})&&pf::bleSuccess;
  }
  bool writeValue(String value,bool response=false){return writeValue((uint8_t*)value.c_str(),value.length(),response);}
  bool writeValue(uint8_t value,bool response=false){return writeValue(&value,1,response);}
  void registerForNotify(std::function<void(BLERemoteCharacteristic*,uint8_t*,size_t,bool)> callback,bool notifications=true,bool=true){
    if(!canNotify())return;pf::subscriptions[id]={this,callback};pf::tx("bleSubscribe|"+id+"|"+String(int(notifications)));
  }
};
class BLERemoteService {
  String uuid;std::map<String,std::unique_ptr<BLERemoteCharacteristic>> characteristics;
public:
  explicit BLERemoteService(String s):uuid(s){}
  BLERemoteCharacteristic *getCharacteristic(BLEUUID id){
    for(auto &remote:pf::remotes)if(remote.second.service.equalsIgnoreCase(uuid)&&remote.second.uuid.equalsIgnoreCase(id.toString())){
      auto &value=characteristics[remote.first];if(!value)value.reset(new BLERemoteCharacteristic(remote.first));return value.get();
    }return nullptr;
  }
  BLERemoteCharacteristic *getCharacteristic(const char *id){return getCharacteristic(BLEUUID(id));}
};
class BLEClient {
  std::map<String,std::unique_ptr<BLERemoteService>> services;
public:
  void setClientCallbacks(BLEClientCallbacks *callbacks,bool=true){pf::bleCallbacks=callbacks;pf::bleClient=this;}
  bool connect(BLEAddress address,uint8_t=0xff,uint32_t=4000){
    if(pf::bleConnected)return false;pf::bleReady=false;pf::remotes.clear();services.clear();pf::bleClient=this;
    bool ok=pf::tx("bleConnect|"+String(++pf::bleRequest)+"|"+address.raw())&&pf::wait([]{return pf::bleReady;})&&pf::bleConnected;
    if(ok&&pf::bleCallbacks)pf::bleCallbacks->onConnect(this);return ok;
  }
  bool connect(BLEAdvertisedDevice *device){return device&&connect(device->getAddress());}
  int disconnect(uint8_t=0){pf::tx("bleDisconnect");pf::bleConnected=false;pf::subscriptions.clear();if(pf::bleCallbacks)pf::bleCallbacks->onDisconnect(this);return 0;}
  bool isConnected(){pf_air_poll();return pf::bleConnected;}
  BLERemoteService *getService(BLEUUID uuid){
    if(!pf::bleConnected)return nullptr;
    for(auto &remote:pf::remotes)if(remote.second.service.equalsIgnoreCase(uuid.toString())){
      auto &service=services[remote.second.service];if(!service)service.reset(new BLERemoteService(remote.second.service));return service.get();
    }return nullptr;
  }
  BLERemoteService *getService(const char *uuid){return getService(BLEUUID(uuid));}
};
inline BLEScan pfBleScan;
inline BLEScan *BLEDevice::getScan(){return &pfBleScan;}
inline BLEClient *BLEDevice::createClient(){return new BLEClient();}
