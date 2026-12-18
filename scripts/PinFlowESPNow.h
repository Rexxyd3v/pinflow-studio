#pragma once
#include <esp_now.h>
namespace pf {
inline bool nowReady=false,nowEnabled=false;
inline String mac;
inline uint8_t channel=1;
inline std::map<String,esp_now_peer_info_t> peers;
inline std::function<void(const uint8_t*,const uint8_t*,int)> nowReceive;
inline std::function<void(const uint8_t*,esp_now_send_status_t)> nowSent;
inline String macHex(const uint8_t *value){return hex(value,6);}
inline bool nowEvent(String op,String line){
  if(op=="radioInfo"){
    mac=field(line);channel=line.toInt();nowReady=true;return true;
  }
  if(op=="nowRecv"){
    String source=unhex(field(line)),data=unhex(line);
    if(nowEnabled&&source.length()==6&&nowReceive)nowReceive((const uint8_t*)source.c_str(),(const uint8_t*)data.c_str(),data.length());return true;
  }
  if(op=="nowSent"){
    String address=unhex(field(line));
    if(address.length()==6&&nowSent)nowSent((const uint8_t*)address.c_str(),line=="1"?ESP_NOW_SEND_SUCCESS:ESP_NOW_SEND_FAIL);return true;
  }
  return false;
}
inline bool radioInfo(){nowReady=false;return tx("radioInfo")&&wait([]{return nowReady;});}
}
inline esp_err_t pf_now_init(){
  if(WiFi.getMode()==WIFI_OFF)return ESP_FAIL;
  if(!pf::radioInfo()||!pf::tx("nowEnable|1"))return ESP_FAIL;
  pf::nowEnabled=true;return ESP_OK;
}
inline esp_err_t pf_now_deinit(){pf::nowEnabled=false;pf::peers.clear();pf::nowReceive=nullptr;pf::nowSent=nullptr;pf::tx("nowEnable|0");return ESP_OK;}
inline esp_err_t pf_now_register_recv_cb(esp_now_recv_cb_t cb){
  pf::nowReceive=[cb](const uint8_t *src,const uint8_t *data,int n){
    String destination=pf::unhex(pf::mac);wifi_pkt_rx_ctrl_t rx={};rx.channel=pf::channel;
    esp_now_recv_info_t info={(uint8_t*)src,(uint8_t*)destination.c_str(),&rx};if(cb)cb(&info,data,n);
  };return ESP_OK;
}
inline esp_err_t pf_now_register_recv_cb(void(*cb)(const uint8_t*,const uint8_t*,int)){pf::nowReceive=cb;return ESP_OK;}
inline esp_err_t pf_now_register_send_cb(esp_now_send_cb_t cb){
  pf::nowSent=[cb](const uint8_t *dest,esp_now_send_status_t status){
    String source=pf::unhex(pf::mac);esp_now_send_info_t info={};info.src_addr=(uint8_t*)source.c_str();info.des_addr=(uint8_t*)dest;if(cb)cb(&info,status);
  };return ESP_OK;
}
inline esp_err_t pf_now_register_send_cb(void(*cb)(const uint8_t*,esp_now_send_status_t)){pf::nowSent=cb;return ESP_OK;}
inline esp_err_t pf_now_unregister_recv_cb(){pf::nowReceive=nullptr;return ESP_OK;}
inline esp_err_t pf_now_unregister_send_cb(){pf::nowSent=nullptr;return ESP_OK;}
inline esp_err_t pf_now_add_peer(const esp_now_peer_info_t *peer){
  if(!pf::nowEnabled)return ESP_ERR_ESPNOW_NOT_INIT;if(!peer||peer->channel>14)return ESP_ERR_ESPNOW_ARG;
  if(peer->encrypt)return ESP_ERR_NOT_SUPPORTED;
  String key=pf::macHex(peer->peer_addr);if(pf::peers.count(key))return ESP_ERR_ESPNOW_EXIST;
  if(pf::peers.size()>=20)return ESP_ERR_ESPNOW_FULL;pf::peers[key]=*peer;return ESP_OK;
}
inline esp_err_t pf_now_del_peer(const uint8_t *peer){return peer&&pf::peers.erase(pf::macHex(peer))?ESP_OK:ESP_ERR_ESPNOW_NOT_FOUND;}
inline bool pf_now_is_peer_exist(const uint8_t *peer){return peer&&pf::peers.count(pf::macHex(peer));}
inline esp_err_t pf_now_get_peer(const uint8_t *peer,esp_now_peer_info_t *info){
  if(!peer||!info)return ESP_ERR_ESPNOW_ARG;auto it=pf::peers.find(pf::macHex(peer));if(it==pf::peers.end())return ESP_ERR_ESPNOW_NOT_FOUND;*info=it->second;return ESP_OK;
}
inline esp_err_t pf_now_get_peer_num(esp_now_peer_num_t *info){if(!info)return ESP_ERR_ESPNOW_ARG;info->total_num=pf::peers.size();info->encrypt_num=0;return ESP_OK;}
inline esp_err_t pf_now_send(const uint8_t *peer,const uint8_t *data,size_t n){
  if(!pf::nowEnabled)return ESP_ERR_ESPNOW_NOT_INIT;if(!data||n>1470)return ESP_ERR_ESPNOW_ARG;
  if(!peer){for(auto &p:pf::peers){auto result=pf_now_send(p.second.peer_addr,data,n);if(result!=ESP_OK)return result;}return ESP_OK;}
  auto it=pf::peers.find(pf::macHex(peer));if(it==pf::peers.end())return ESP_ERR_ESPNOW_NOT_FOUND;
  if(it->second.channel&&it->second.channel!=pf::channel)return ESP_ERR_ESPNOW_CHAN;
  return pf::tx("nowSend|"+it->first+"|"+pf::hex(data,n))?ESP_OK:ESP_FAIL;
}
#define esp_now_init pf_now_init
#define esp_now_deinit pf_now_deinit
#define esp_now_register_recv_cb pf_now_register_recv_cb
#define esp_now_register_send_cb pf_now_register_send_cb
#define esp_now_unregister_recv_cb pf_now_unregister_recv_cb
#define esp_now_unregister_send_cb pf_now_unregister_send_cb
#define esp_now_add_peer pf_now_add_peer
#define esp_now_del_peer pf_now_del_peer
#define esp_now_is_peer_exist pf_now_is_peer_exist
#define esp_now_get_peer pf_now_get_peer
#define esp_now_get_peer_num pf_now_get_peer_num
#define esp_now_send pf_now_send
