// Included only in a simulation build. File payloads never enter the compiler.
#include <Arduino.h>
// The simulator handles the mailbox in C. SD-only builds do not need
// the Wi-Fi, TCP, Bluetooth and BLE headers or global dispatch tables.
extern "C" int pf_sd_exchange(const char *, size_t, uint8_t *, size_t, bool);
#define PF_BLOCK 1024

#define FILE_READ "r"
#define FILE_WRITE "w"
#define FILE_APPEND "a"
class PFCardTransport {
public:
  uint8_t cs=255, data[PF_BLOCK+1];
  bool mounted=false;
  unsigned generation=0;
  int request(char op, unsigned long offset, const String &path){
    String q="sdreq|"+String(cs)+"|"+op+"|"+String(offset)+"|"+path;
    return pf_sd_exchange(q.c_str(),q.length(),data,PF_BLOCK,op=='B');
  }
};
static PFCardTransport pfCard;
class File : public Stream {
  String pathName;
  bool directory=false;
  unsigned generation=pfCard.generation;
  char access='r';
  unsigned long total=0,cursor=0;
  uint8_t cache[PF_BLOCK];
  int used=0,at=0;
public:
  File(){}
  File(String name,char mode='r'):pathName(name),access(mode){
    if(name=="/"){if(mode!='r')close();else directory=true;return;}
    if(name.length() && name[0]!='/')pathName="/"+name;
    char op=mode=='w'?'C':mode=='a'?'A':'S';
    int response=pfCard.request(op,0,pathName);
    if(mode=='r' && response==5 && pfCard.data[4]==1){directory=true;return;}
    if(response!=4){close();return;}
    memcpy(&total,pfCard.data,4);
    if(mode=='a')cursor=total;
  }
  operator bool() const{return pfCard.mounted&&generation==pfCard.generation&&pathName.length();}
  const char* name() const{return pathName.length()>1?pathName.c_str()+pathName.lastIndexOf('/')+1:pathName.c_str();}
  const char* path() const{return pathName.c_str();}
  bool isDirectory() const{return *this && directory;}
  void close(){pathName="";directory=false;total=cursor=0;used=at=0;}
  unsigned long size() const{return total;}
  unsigned long position() const{return cursor;}
  bool seek(unsigned long n){if(n>total)return false;cursor=n;used=at=0;return true;}
  int available() override{return *this&&access=='r'&&cursor<total?int(min(32767UL,total-cursor)):0;}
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
  // Each acknowledged block has already committed to card storage.
  void flush() override{}
  using Print::write;
  size_t write(uint8_t byte) override{return write(&byte,1);}
  size_t write(const uint8_t *bytes,size_t len) override{
    if(!*this||access=='r'||!bytes)return 0;
    const char *hex="0123456789abcdef";
    size_t done=0;
    while(done<len){
      size_t count=min(size_t(PF_BLOCK),len-done);
      String payload;
      if(!payload.reserve(count*2+1+pathName.length()))break;
      for(size_t i=0;i<count;i++){
        uint8_t b=bytes[done+i];payload+=hex[b>>4];payload+=hex[b&15];
      }
      payload+='|';payload+=pathName;
      if(pfCard.request(access=='a'?'P':'W',cursor,payload)!=4)break;
      memcpy(&total,pfCard.data,4);
      cursor=access=='a'?total:cursor+count;
      done+=count;
    }
    if(done!=len)setWriteError();
    return done;
  }
  void rewindDirectory(){cursor=0;}
  File openNextFile(){
    if(!isDirectory())return File();
    int n=pfCard.request('L',cursor++,pathName);
    if(n<=0)return File();
    pfCard.data[n]=0;
    return File(String((char*)pfCard.data));
  }
};
class PFStorage {
public:
  bool begin(uint8_t pin=5){
    ++pfCard.generation;
    pfCard.cs=pin;
    pfCard.mounted=pfCard.request('B',0,"")>=0;
    return pfCard.mounted;
  }
  void end(){pfCard.mounted=false;}
  File open(String name,const char *mode=FILE_READ){
    if(!pfCard.mounted||!mode||!mode[0]||mode[1]||!strchr("rwa",mode[0]))return File();
    while(name.length()>1&&name.endsWith("/"))name.remove(name.length()-1);
    return File(name,mode[0]);
  }
  bool exists(String path){return bool(open(path));}
  bool mkdir(const String &path){return pfCard.mounted && pfCard.request('M',0,path)>=0;}
  bool remove(const String &path){return pfCard.mounted && pfCard.request('D',0,path)>=0;}
  bool rmdir(const String &path){return pfCard.mounted && pfCard.request('X',0,path)>=0;}
  bool rename(const String &from,const String &to){
    return pfCard.mounted && pfCard.request('N',0,from+"|"+to)>=0;
  }
};
static PFStorage SD;
