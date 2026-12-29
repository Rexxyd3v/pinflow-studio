// wraps: spiStartBus spiStopBus spiAttachSCK spiAttachMOSI spiAttachMISO spiAttachSS
// wraps: spiDetachSCK spiDetachMOSI spiDetachMISO spiDetachSS spiSSEnable spiSSDisable
// wraps: spiSetClockDiv spiGetClockDiv spiSetDataMode spiSetBitOrder spiTransaction spiEndTransaction
// wraps: spiSimpleTransaction spiTransferByte spiTransferByteNL spiTransferWord spiTransferShortNL spiTransferLong
// wraps: spiTransferLongNL spiWriteByte spiWriteByteNL spiWriteWord spiWriteShortNL spiWriteLong
// wraps: spiWriteLongNL spiTransferBytes spiTransferBytesNL spiWriteNL spi_slave_initialize spi_slave_free
// wraps: spi_slave_transmit spiTransferBits spiTransferBitsNL spiWritePixelsNL spiSSInvert
// wraps: _Z4loopv _Z5setupv pinMode digitalWrite digitalRead analogRead analogReadMilliVolts analogReadResolution pulseIn pulseInLong
// wraps: ledcAttach ledcAttachChannel ledcDetach ledcWrite ledcWriteChannel ledcWriteTone ledcChangeFrequency ledcReadFreq ledcRead analogWrite analogWriteFrequency analogWriteResolution
// wraps: i2cInit i2cIsInit i2cDeinit i2cWrite i2cRead i2cSetClock i2cGetClock
// wraps: i2cWriteReadNonStop i2cSlaveAttachCallbacks i2cSlaveInit i2cSlaveDeinit i2cSlaveWrite
// Linked only into the DIO simulation image. The application, Arduino libraries,
// FreeRTOS and normal UART0 still execute as Xtensa firmware.
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
#include "esp_timer.h"
#include "esp_err.h"
#include "esp32-hal-i2c-slave.h"
#include "esp32-hal-spi.h"
#include "driver/spi_slave.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

// Aligned DRAM mailbox. Offsets shared with picsimlab-esp32.py.
// Host owns 1, 3, 4, 7..127, 1348..1417 and 1471. Each transfer publishes its id last.
// SPI host publishes 1459..1460 and 1464..1465. Firmware owns the other SPI words.
volatile uint32_t pf_mailbox[3520];

// The adapter dispatches BLE and socket events on the sketch thread.
extern void __real__Z4loopv(void);
extern void pf_air_poll(void) __attribute__((weak));
void __wrap__Z4loopv(void) {
  if (pf_air_poll) pf_air_poll();
  __real__Z4loopv();
}
static bool writtenHigh[34];
#define IO pf_mailbox
#define MODE(p) IO[128+(p)]
#define HZ(p) IO[168+(p)]
#define DUTY(p) IO[208+(p)]
extern void __real__Z5setupv(void);
extern void __real_pinMode(uint8_t,uint8_t);
extern void __real_digitalWrite(uint8_t,uint8_t);
extern int __real_digitalRead(uint8_t);
extern unsigned long __real_pulseIn(uint8_t,uint8_t,unsigned long);

// Pause at the Arduino setup() boundary until the host supplies current inputs.
void __wrap__Z5setupv(void) {
  IO[0]=0x50464D31;
  while(!IO[1]) taskYIELD();
  __real__Z5setupv();
}

static bool out(int p) { return p>=0 && p<34 && (p<6 || p>11) && p!=20 && p!=24 && !(p>=28 && p<=31); }
static uint8_t bits[40], channel[40];
static uint32_t periodStart[40], trigger[40];
static bool raised[40];
// The write-only SSD1306 shares the LCD byte ring. Tag DC and reset at
// transfer time, before the GPIO lines can change again between host polls.
static uint32_t oledRoute(unsigned slot){return IO[slot?1471:7];}
static unsigned oledPin(uint32_t route,unsigned i){return (route>>(6*i))&63;}
static void oledByte(unsigned slot,unsigned mode,uint8_t data){
  uint32_t head=IO[2];
  for(int n=0;head-IO[3]>=1024;n++){if(n>=1000)return;vTaskDelay(1);}
  IO[256+(head&1023)]=data|((512+4*slot+mode)<<8);
  IO[2]=head+1;
}
static void oledEdge(uint8_t pin,bool high){
  static uint8_t shift[2],bits[2];
  for(unsigned i=0;i<2;i++){
    uint32_t route=oledRoute(i);
    if(!route)continue;
    unsigned res=oledPin(route,3),cs=oledPin(route,4);
    if(pin==res&&!high){bits[i]=0;oledByte(i,2,0);}
    if(pin==cs&&high)bits[i]=0;
    if(pin!=oledPin(route,1)||!high||writtenHigh[cs]||!writtenHigh[res])continue;
    shift[i]=(shift[i]<<1)|writtenHigh[oledPin(route,0)];
    if(++bits[i]==8){bits[i]=0;oledByte(i,writtenHigh[oledPin(route,2)],shift[i]);}
  }
}
void __wrap_pinMode(uint8_t p,uint8_t mode) {
  if(p>=40 || ((mode&2) && !out(p))) return;
  HZ(p)=0;
  MODE(p)=mode;
  __real_pinMode(p,mode);
}
void __wrap_digitalWrite(uint8_t p,uint8_t v) {
  if(!out(p)) return;
  __real_digitalWrite(p,v);
  if(p<34)writtenHigh[p]=!!v;
  if(!(MODE(p)&2))return;
  if(IO[7]||IO[1471])oledEdge(p,!!v);
  uint32_t now=esp_timer_get_time();
  if(v && !raised[p]) periodStart[p]=now;
  if(!v && raised[p] && now-periodStart[p]>=10) trigger[p]=now;
  raised[p]=!!v;
}
int __wrap_digitalRead(uint8_t p) {
  if(p>=40)return 0;
  uint32_t level=IO[48+p];
  if(!(MODE(p)&2)) {
    // A closed matrix contact follows its peer's instantaneous drive state.
    // The two low bits are the host level, upper bits skip GPIO 6 through 11.
    uint32_t peers=level>>2;
    if(peers){
      bool high=false, pulledUp=false;
      while(peers){
        unsigned bit=__builtin_ctz(peers);
        unsigned pin=bit<6?bit:bit+6;
        peers&=peers-1;
        if(pin>=34)continue;
        unsigned mode=MODE(pin);
        if(mode&2){
          if(!writtenHigh[pin])return 0;
          if(!(mode&16))high=true; // Released open-drain pins do not drive HIGH.
        }
        if(mode&4)pulledUp=true;
      }
      if(high||pulledUp||(p<34&&(MODE(p)&4)))return 1;
      if(p<34&&(MODE(p)&8))return 0;
      level&=3;
    }
    if(level) return level==2;
    if(p<34 && (MODE(p)&12)) return !!(MODE(p)&4);
  }
  return __real_digitalRead(p);
}

static uint8_t adcBits=12;
void __wrap_analogReadResolution(uint8_t b){ if(b && b<=16) adcBits=b; }
uint32_t __wrap_analogReadMilliVolts(uint8_t p){return p<40?IO[8+p]:0;}
uint16_t __wrap_analogRead(uint8_t p){
  return (__wrap_analogReadMilliVolts(p)*((1U<<adcBits)-1)+1650)/3300;
}
unsigned long __wrap_pulseIn(uint8_t p,uint8_t state,unsigned long timeout) {
  uint32_t sensor=p<40?IO[88+p]:0;
  if(!sensor)return __real_pulseIn(p,state,timeout);
  unsigned trig=sensor>>16, width=sensor&65535;
  if(trig>=34 || !state || !trigger[trig] || (uint32_t)esp_timer_get_time()-trigger[trig]>40000 || width+200>timeout) width=0;
  if(trig<34)trigger[trig]=0;
  uint32_t wait=width?width+200:timeout;
  if(wait>=1000)vTaskDelay(pdMS_TO_TICKS(wait/1000));
  return width;
}
unsigned long __wrap_pulseInLong(uint8_t p,uint8_t state,unsigned long timeout){return __wrap_pulseIn(p,state,timeout);}

bool __wrap_ledcAttachChannel(uint8_t p,uint32_t hz,uint8_t b,uint8_t ch) {
  if(!out(p)||!hz||!b||b>20||ch>=16)return false;
  bits[p]=b;channel[p]=ch;DUTY(p)=0;HZ(p)=hz;MODE(p)=3;
  return true;
}
bool __wrap_ledcAttach(uint8_t p,uint32_t hz,uint8_t b){
  uint32_t used=0;
  for(int i=0;i<34;i++)if(HZ(i))used|=1U<<channel[i];
  for(int i=0;i<16;i++)if(!(used&(1U<<i)))return __wrap_ledcAttachChannel(p,hz,b,i);
  return false;
}
bool __wrap_ledcDetach(uint8_t p){
  if(!out(p))return false;
  HZ(p)=DUTY(p)=MODE(p)=0;
  return true;
}
bool __wrap_ledcWrite(uint8_t p,uint32_t duty){
  if(!out(p)||!HZ(p))return false;
  unsigned full=1U<<bits[p];
  DUTY(p)=duty>=full-1?1048576:duty<<(20-bits[p]);
  return true;
}
bool __wrap_ledcWriteChannel(uint8_t ch,uint32_t duty){
  bool ok=false;
  for(int i=0;i<34;i++)if(HZ(i)&&channel[i]==ch)ok|=__wrap_ledcWrite(i,duty);
  return ok;
}
uint32_t __wrap_ledcRead(uint8_t p){return out(p)&&HZ(p)?DUTY(p)>>(20-bits[p]):0;}
uint32_t __wrap_ledcReadFreq(uint8_t p){return out(p)?HZ(p):0;}
uint32_t __wrap_ledcChangeFrequency(uint8_t p,uint32_t hz,uint8_t b){
  if(!out(p)||!HZ(p)||!b||b>20)return 0;
  bits[p]=b;HZ(p)=hz;return hz;
}
uint32_t __wrap_ledcWriteTone(uint8_t p,uint32_t hz){
  if(!out(p)||!HZ(p)) return 0;
  if(hz)HZ(p)=hz;
  DUTY(p)=hz?524288:0;
  return hz;
}
static uint32_t analogHz=1000;
static uint8_t analogBits=8;
void __wrap_analogWriteFrequency(uint8_t p,uint32_t hz){if(hz)analogHz=hz;if(out(p)&&HZ(p))HZ(p)=analogHz;}
void __wrap_analogWriteResolution(uint8_t p,uint8_t b){if(b&&b<=20)analogBits=b;if(out(p))bits[p]=analogBits;}
void __wrap_analogWrite(uint8_t p,int duty){
  if(!out(p))return;
  if(!HZ(p))__wrap_ledcAttach(p,analogHz,analogBits);
  __wrap_ledcWrite(p,duty<0?0:duty);
}

// PCF8574 transactions retain each enable transition between display frames.
static uint32_t clockHz;
static uint8_t latch[2]={255,255};
bool __wrap_i2cIsInit(uint8_t n){return !n && clockHz;}
int __wrap_i2cInit(uint8_t n,int8_t sda,int8_t scl,uint32_t hz){
  if(n||!out(sda)||!out(scl)||sda==scl)return ESP_ERR_INVALID_ARG;
  IO[5]=(sda<<8)|scl;
  clockHz=hz?hz:100000;
  return ESP_OK;
}
int __wrap_i2cDeinit(uint8_t n){clockHz=0;IO[5]=0;return ESP_OK;}
int __wrap_i2cSetClock(uint8_t n,uint32_t hz){clockHz=hz;return ESP_OK;}
int __wrap_i2cGetClock(uint8_t n,uint32_t *hz){*hz=clockHz;return ESP_OK;}
// A repeated START can read back registers before the host drains its
// event queue. Mirror just the register state for firmware-side reads.
typedef struct {
  uint8_t address, pointer, reg[256];
} PwmChip;
static PwmChip pwmChips[4];
static PwmChip *pwmChip(uint16_t address){
  if(address<64||address>127||!IO[1])return NULL;
  uint32_t routes=(IO[1]-1)>>4;
  for(int i=0;i<4;i++,routes>>=7){
    PwmChip *chip=&pwmChips[i];
    if((routes&127)!=address)continue;
    if(chip->address!=address){
      *chip=(PwmChip){.address=address,.reg={[0]=1,[1]=4,[5]=0xe0,[254]=30}};
    }
    return chip;
  }
  return NULL;
}
static void pwmRegister(PwmChip *chip,uint8_t byte){
  uint8_t pos=chip->pointer,*r=chip->reg;
  if(pos>=250&&pos<=253){
    for(int i=0;i<16;i++)r[6+4*i+pos-250]=byte;
  }
  if(pos!=254||(r[0]&16))r[pos]=pos==254&&byte<3?3:byte;
  if(r[0]&32)chip->pointer++;
}
static bool addressed(uint8_t n,uint16_t address){
  if(n||(address!=0x27&&address!=0x3f&&address!=60&&address!=61&&(address<64||address>127))||!clockHz)return false;
  for(int i=0;i<200&&IO[4]!=IO[5];i++)vTaskDelay(1);
  if(address>=64)return IO[4]==IO[5]&&pwmChip(address)!=NULL;
  return IO[4]==IO[5] && IO[1] && ((IO[1]-1)&(address==0x27?1:address==0x3f?2:address==60?4:8));
}
// The two mailboxes support up to 128 bytes in each direction. Writes
// precede reads in a combined transaction. No HAL hooks are used on hardware.
static void pack(unsigned base,const uint8_t *data,size_t len){
  for(size_t i=0;i<len;i++){
    if(!(i%4))IO[base+i/4]=0;
    IO[base+i/4]|=(uint32_t)data[i]<<(8*(i%4));
  }
}
static void unpack(unsigned base,uint8_t *data,size_t len){
  for(size_t i=0;i<len;i++)data[i]=IO[base+i/4]>>(8*(i%4));
}
static int transfer(uint8_t n,uint16_t address,const uint8_t *w,size_t nw,uint8_t *r,size_t nr,size_t *read){
  if(read)*read=0;
  if(n||!clockHz||address>127||nw>128||nr>128)return ESP_ERR_INVALID_ARG;
  // A host round trip spans multiple WebView frames. Bound the wait even if
  // the peer has been removed while this task was sleeping.
  uint32_t id=IO[1312]+1;
  if(!id)id=1;
  pack(1316,w,nw);
  IO[1313]=address;IO[1314]=nw;IO[1315]=nr;IO[1312]=id;
  for(int i=0;i<3000;i++){
    if(IO[1348]==id){
      uint32_t len=IO[1349];
      if(len>nr)return ESP_FAIL;
      unpack(1350,r,len);
      if(read)*read=len;
      return ESP_OK;
    }
    vTaskDelay(1);
  }
  return ESP_ERR_TIMEOUT;
}

static i2c_slave_request_cb_t requestCB;
static i2c_slave_receive_cb_t receiveCB;
static void *cbArg;
static TaskHandle_t targetTask;
static uint8_t response[128];
static size_t responseLen;
static void targetLoop(void *arg){
  uint8_t data[128];
  for(;;){
    uint32_t id=IO[1382];
    if(id && id!=IO[1418]){
      uint32_t nw=IO[1384],nr=IO[1385];
      if(IO[6]!=IO[1383]||!IO[6]||nw>128||nr>128)IO[1419]=UINT32_MAX;
      else{
        if(nw&&receiveCB){unpack(1386,data,nw);receiveCB(0,data,nw,!nr,cbArg);}
        if(nr&&requestCB)requestCB(0,cbArg);
        size_t len=nr<responseLen?nr:responseLen;
        pack(1420,response,len);
        IO[1419]=len;
        if(nr)responseLen=0;
      }
      IO[1418]=id;
    }
    vTaskDelay(1);
  }
}
int __wrap_i2cSlaveAttachCallbacks(uint8_t n,i2c_slave_request_cb_t req,i2c_slave_receive_cb_t recv,void *arg){
  if(n)return ESP_ERR_INVALID_ARG;
  requestCB=req;receiveCB=recv;cbArg=arg;return ESP_OK;
}
int __wrap_i2cSlaveInit(uint8_t n,int sda,int scl,uint16_t addr,uint32_t hz,size_t rx,size_t tx){
  if(n||!out(sda)||!out(scl)||sda==scl||!addr||addr>127)return ESP_ERR_INVALID_ARG;
  if(!targetTask&&xTaskCreate(targetLoop,"Wire target",4096,NULL,3,&targetTask)!=pdPASS)return ESP_ERR_NO_MEM;
  IO[5]=(sda<<8)|scl;IO[6]=addr;
  return ESP_OK;
}
int __wrap_i2cSlaveDeinit(uint8_t n){
  IO[6]=IO[5]=0;responseLen=0;
  if(targetTask){vTaskDelete(targetTask);targetTask=NULL;}
  return ESP_OK;
}
size_t __wrap_i2cSlaveWrite(uint8_t n,const uint8_t *buf,uint32_t len,uint32_t timeout){
  if(n||!IO[6])return 0;
  size_t count=len<128-responseLen?len:128-responseLen;
  for(size_t i=0;i<count;i++)response[responseLen++]=buf[i];
  return count;
}
int __wrap_i2cWrite(uint8_t n,uint16_t address,const uint8_t *buf,size_t count,uint32_t timeout){
  if(!addressed(n,address))return transfer(n,address,buf,count,NULL,0,NULL);
  PwmChip *chip=pwmChip(address);
  for(size_t i=0;i<count;i++){
    uint32_t head=IO[2];
    for(unsigned ms=0;head-IO[3]>=1024;ms++){
      if(ms>=timeout)return ESP_ERR_TIMEOUT;
      vTaskDelay(1);
    }
    bool framed=address==60||address==61||chip;
    if(chip){
      if(i==0)chip->pointer=buf[i];
      else pwmRegister(chip,buf[i]);
    }else if(!framed)latch[address==0x3f]=buf[i];
    IO[256+(head&1023)]=buf[i]|(address<<8)|((framed&&!i)?0x10000:0);
    IO[2]=head+1;
  }
  return ESP_OK;
}
int __wrap_i2cRead(uint8_t n,uint16_t address,uint8_t *buf,size_t count,uint32_t timeout,size_t *read){
  if(!addressed(n,address))return transfer(n,address,NULL,0,buf,count,read);
  if(address==60||address==61){*read=0;return ESP_FAIL;}
  PwmChip *chip=pwmChip(address);
  for(size_t i=0;i<count;i++){
    buf[i]=chip?chip->reg[chip->pointer]:latch[address==0x3f];
    if(chip&&(chip->reg[0]&32))chip->pointer++;
  }
  *read=count;
  return ESP_OK;
}
int __wrap_i2cWriteReadNonStop(uint8_t n,uint16_t address,const uint8_t *w,size_t nw,uint8_t *r,size_t nr,uint32_t timeout,size_t *read){
  if(!addressed(n,address))return transfer(n,address,w,nw,r,nr,read);
  int status=__wrap_i2cWrite(n,address,w,nw,timeout);
  return status==ESP_OK?__wrap_i2cRead(n,address,r,nr,timeout,read):status;
}

// SPI controller. The Arduino SPIClass still chooses pins, divider and
// transaction settings. Only the HAL byte exchange crosses into the bench.
struct spi_struct_t {
  uint32_t divider;
  uint8_t mode, order, mosi, miso, sck, ss;
  bool hw;
};
static spi_t buses[4];
static uint32_t spiPins(uint8_t mosi,uint8_t miso,uint8_t sck,uint8_t ss){
  return mosi | ((uint32_t)miso<<8) | ((uint32_t)sck<<16) | ((uint32_t)ss<<24);
}
spi_t *__wrap_spiStartBus(uint8_t n,uint32_t div,uint8_t mode,uint8_t order){
  if(n>=4)return NULL;
  buses[n]=(spi_t){div,mode,order,255,255,255,255,false};
  return &buses[n];
}
void __wrap_spiStopBus(spi_t *s){s->divider=0;}
bool __wrap_spiAttachSCK(spi_t *s,int8_t p){s->sck=p;return out(p);}
bool __wrap_spiAttachMOSI(spi_t *s,int8_t p){s->mosi=p;return out(p);}
bool __wrap_spiAttachMISO(spi_t *s,int8_t p){s->miso=p;return p>=0&&p<40;}
bool __wrap_spiAttachSS(spi_t *s,uint8_t index,int8_t p){s->ss=p;return out(p);}
bool __wrap_spiDetachSCK(spi_t *s){s->sck=255;return true;}
bool __wrap_spiDetachMOSI(spi_t *s){s->mosi=255;return true;}
bool __wrap_spiDetachMISO(spi_t *s){s->miso=255;return true;}
bool __wrap_spiDetachSS(spi_t *s){s->ss=255;return true;}
void __wrap_spiSSEnable(spi_t *s){s->hw=true;}
void __wrap_spiSSDisable(spi_t *s){s->hw=false;}
void __wrap_spiSetClockDiv(spi_t *s,uint32_t div){s->divider=div;}
uint32_t __wrap_spiGetClockDiv(spi_t *s){return s->divider;}
void __wrap_spiSetDataMode(spi_t *s,uint8_t mode){s->mode=mode;}
void __wrap_spiSetBitOrder(spi_t *s,uint8_t order){s->order=order;}
void __wrap_spiTransaction(spi_t *s,uint32_t div,uint8_t mode,uint8_t order){
  s->divider=div;s->mode=mode;s->order=order;
}
void __wrap_spiEndTransaction(spi_t *s){}
void __wrap_spiSimpleTransaction(spi_t *s){}

static uint8_t spiByte(spi_t *s,uint8_t value){
  bool selected=false;
  for(unsigned i=0;i<2;i++){
    uint32_t route=oledRoute(i);
    if(!route||s->mosi!=oledPin(route,0)||s->sck!=oledPin(route,1))continue;
    unsigned cs=oledPin(route,4);
    if(!((s->hw&&cs==s->ss)||((MODE(cs)&2)&&!writtenHigh[cs])))continue;
    selected=true;
    if(!s->mode&&s->order!=SPI_LSBFIRST&&writtenHigh[oledPin(route,3)])
      oledByte(i,writtenHigh[oledPin(route,2)],value);
  }
  if(selected)return 255;
  uint64_t low=0;
  for(unsigned p=0;p<34;p++)if((MODE(p)&2)&&!writtenHigh[p])low|=1ULL<<p;
  if(s->hw&&s->ss<34)low|=1ULL<<s->ss;
  uint32_t id=IO[1452]+1;
  if(!id)id=1;
  IO[1453]=value;
  IO[1454]=spiPins(s->mosi,s->miso,s->sck,s->ss);
  IO[1455]=(s->mode&3)|(s->order==SPI_LSBFIRST?4:0);
  IO[1456]=spiClockDivToFrequency(NULL,s->divider);
  IO[1457]=low;IO[1458]=low>>32;
  IO[1452]=id;
  for(int i=0;i<3000;i++){
    if(IO[1459]==id)return IO[1460];
    vTaskDelay(1);
  }
  return 255;
}
static uint32_t spiValue(spi_t *s,uint32_t v,int bytes){
  uint32_t answer=0;
  for(int i=0;i<bytes;i++){
    int shift=(s->order==SPI_LSBFIRST?i:bytes-1-i)*8;
    answer|=(uint32_t)spiByte(s,v>>shift)<<shift;
  }
  return answer;
}
uint8_t __wrap_spiTransferByte(spi_t *s,uint8_t v){return spiByte(s,v);}
uint8_t __wrap_spiTransferByteNL(spi_t *s,uint8_t v){return spiByte(s,v);}
uint16_t __wrap_spiTransferWord(spi_t *s,uint16_t v){return spiValue(s,v,2);}
uint16_t __wrap_spiTransferShortNL(spi_t *s,uint16_t v){return spiValue(s,v,2);}
uint32_t __wrap_spiTransferLong(spi_t *s,uint32_t v){return spiValue(s,v,4);}
uint32_t __wrap_spiTransferLongNL(spi_t *s,uint32_t v){return spiValue(s,v,4);}
void __wrap_spiWriteByte(spi_t *s,uint8_t v){spiByte(s,v);}
void __wrap_spiWriteByteNL(spi_t *s,uint8_t v){spiByte(s,v);}
void __wrap_spiWriteWord(spi_t *s,uint16_t v){spiValue(s,v,2);}
void __wrap_spiWriteShortNL(spi_t *s,uint16_t v){spiValue(s,v,2);}
void __wrap_spiWriteLong(spi_t *s,uint32_t v){spiValue(s,v,4);}
void __wrap_spiWriteLongNL(spi_t *s,uint32_t v){spiValue(s,v,4);}
void __wrap_spiTransferBytes(spi_t *s,const uint8_t *in,uint8_t *out,uint32_t len){
  for(uint32_t i=0;i<len;i++){
    uint8_t reply=spiByte(s,in?in[i]:255);
    if(out)out[i]=reply;
  }
}
void __wrap_spiTransferBytesNL(spi_t *s,const void *in,uint8_t *out,uint32_t len){
  __wrap_spiTransferBytes(s,in,out,len);
}
void __wrap_spiWriteNL(spi_t *s,const void *in,uint32_t len){
  __wrap_spiTransferBytes(s,in,NULL,len);
}

// ESP-IDF blocking target API. A descriptor contains whole bytes and its
// transmit buffer is prepared by the target sketch before the first clock.
static int targetHost=-1;
static spi_slave_interface_config_t targetConfig;
esp_err_t __wrap_spi_slave_initialize(spi_host_device_t h,const spi_bus_config_t *b,
    const spi_slave_interface_config_t *cfg,spi_dma_chan_t dma){
  if(!b||!cfg||cfg->mode>3||!out(b->miso_io_num)||b->mosi_io_num<0||b->mosi_io_num>=40||
      b->sclk_io_num<0||b->sclk_io_num>=40||cfg->spics_io_num<0||cfg->spics_io_num>=40)return ESP_ERR_INVALID_ARG;
  if(targetHost!=-1)return ESP_ERR_INVALID_STATE;
  if(dma!=SPI_DMA_DISABLED)return ESP_ERR_NOT_SUPPORTED;
  targetConfig=*cfg;targetHost=h;
  IO[1462]=cfg->mode|((cfg->flags&SPI_SLAVE_BIT_LSBFIRST)?4:0);
  IO[1461]=spiPins(b->mosi_io_num,b->miso_io_num,b->sclk_io_num,cfg->spics_io_num);
  return ESP_OK;
}
esp_err_t __wrap_spi_slave_free(spi_host_device_t h){
  if(targetHost!=h)return ESP_ERR_INVALID_STATE;
  targetHost=-1;IO[1461]=IO[1463]=0;
  return ESP_OK;
}
esp_err_t __wrap_spi_slave_transmit(spi_host_device_t h,spi_slave_transaction_t *t,TickType_t timeout){
  if(targetHost!=h)return ESP_ERR_INVALID_STATE;
  if(!t||!t->length||t->length%8)return ESP_ERR_INVALID_ARG;
  TickType_t start=xTaskGetTickCount();
  t->trans_len=0;
  if(targetConfig.post_setup_cb)targetConfig.post_setup_cb(t);
  IO[1463]=1;
  while(t->trans_len<t->length){
    uint32_t token=IO[1464];
    if(token&&token!=IO[1466]){
      size_t pos=t->trans_len/8;
      uint8_t reply=t->tx_buffer?((const uint8_t*)t->tx_buffer)[pos]:255;
      if(t->rx_buffer)((uint8_t*)t->rx_buffer)[pos]=IO[1465];
      t->trans_len+=8;
      IO[1467]=reply;IO[1466]=token;
    }else{
      if(timeout!=portMAX_DELAY&&xTaskGetTickCount()-start>=timeout){IO[1463]=0;return ESP_ERR_TIMEOUT;}
      vTaskDelay(1);
    }
  }
  IO[1463]=0;
  if(targetConfig.post_trans_cb)targetConfig.post_trans_cb(t);
  return ESP_OK;
}
void __wrap_spiTransferBits(spi_t *s,uint32_t v,uint32_t *out,uint8_t bits){
  uint32_t answer=(bits&&bits<=32&&bits%8==0)?spiValue(s,v,bits/8):UINT32_MAX;
  if(out)*out=answer;
}
void __wrap_spiTransferBitsNL(spi_t *s,uint32_t v,uint32_t *out,uint8_t bits){
  __wrap_spiTransferBits(s,v,out,bits);
}
void __wrap_spiWritePixelsNL(spi_t *s,const void *in,uint32_t len){
  const uint8_t *bytes=in;
  for(uint32_t i=0;i+1<len;i+=2){spiByte(s,bytes[i+1]);spiByte(s,bytes[i]);}
}
void __wrap_spiSSInvert(spi_t *s,bool invert){if(invert)s->hw=false;}
