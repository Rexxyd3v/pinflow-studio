// Included only in a simulation build. File payloads never enter the compiler.
#include <Arduino.h>
#include "PinFlowRadio.h"
#define PF_BLOCK 1024

#define FILE_READ 0
class PFCardTransport {
public:
  uint8_t cs=255, data[PF_BLOCK+1];
  bool mounted=false;
  int request(char op, unsigned long offset, const String &path){
    String q=String(cs)+"|"+op+"|"+String(offset)+"|"+path;
    if(q.length()>300)return -1;
    if(!pf::tx("sdreq|"+q))return -1;
    unsigned long start=millis();
    while(millis()-start<8000){
      size_t n=pf_mailbox[1469];
      if(n){
        volatile uint8_t *p=(volatile uint8_t*)&pf_mailbox[2496];
        if(n>=4 && p[0]=='S'&&p[1]=='D'&&p[2]=='!'){
          int len=(p[3]&&n<=PF_BLOCK+4)?int(n)-4:-1;
          for(int i=0;i<len;i++)data[i]=p[4+i];
          pf_mailbox[1469]=0;
          return len;
        }
        pf_air_poll();
      }
      delay(1);
    }
    return -1;
  }
};
static PFCardTransport pfCard;
class File : public Stream {
  String pathName;
  unsigned long total=0,cursor=0;
  uint8_t cache[PF_BLOCK];
  int used=0,at=0;
public:
  File(){}
  File(String name):pathName(name){
    if(name!="/"&&pfCard.request('S',0,name)==4)memcpy(&total,pfCard.data,4);
    else if(name!="/")close();
  }
  operator bool() const{return pfCard.mounted&&pathName.length();}
  const char* name() const{return pathName.c_str();}
  bool isDirectory() const{return pathName=="/";}
  void close(){pathName="";total=cursor=0;used=at=0;}
  unsigned long size() const{return total;}
  unsigned long position() const{return cursor;}
  bool seek(unsigned long n){if(n>total)return false;cursor=n;used=at=0;return true;}
  int available() override{return *this?int(min(32767UL,total-cursor)):0;}
  int peek() override{
    if(!available())return -1;
    if(at>=used){
      used=pfCard.request('R',cursor,pathName);at=0;
      if(used<=0){close();return -1;}
      memcpy(cache,pfCard.data,used);
    }
    return cache[at];
  }
  int read() override{int c=peek();if(c>=0){cursor++;at++;}return c;}
  int read(void *dest,size_t len){
    size_t i=0;
    while(i<len){int c=read();if(c<0)break;((uint8_t*)dest)[i++]=c;}
    return i;
  }
  void flush() override{}
  size_t write(uint8_t) override{return 0;}
  void rewindDirectory(){cursor=0;}
  File openNextFile(){
    if(!isDirectory())return File();
    int n=pfCard.request('L',cursor++,"");
    if(n<=0)return File();
    pfCard.data[n]=0;
    return File(String((char*)pfCard.data));
  }
};
class PFStorage {
public:
  bool begin(uint8_t pin=5){
    pfCard.cs=pin;
    pfCard.mounted=pfCard.request('B',0,"")>=0;
    return pfCard.mounted;
  }
  void end(){pfCard.mounted=false;}
  File open(String name,int mode=FILE_READ){
    if(!pfCard.mounted||mode!=FILE_READ)return File();
    if(name.length()>1&&name[0]=='/')name.remove(0,1);
    return File(name);
  }
  bool exists(String path){return bool(open(path));}
};
static PFStorage SD;
