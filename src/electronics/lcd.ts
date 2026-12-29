import {Pca9685,St7735} from './controllerChips.ts';
import {MotionChip} from './sensorSignals.ts';
import type {ImuLink} from './digital.ts';
import {Ssd1306,type OledImage,type OledSpi} from './ssd1306.ts';
// PCF8574 address straps open (0x27). P0 RS, P1 R/W, P2 E,
// P3 backlight, P4..P7 HD44780 D4..D7.
export type LcdBus=Record<string,'power'|'ready'|number|OledSpi>;
export type LcdFrame={pca?:{widths:number[];period:number};tft?:{pixels:Uint16Array;inverse:boolean};oled?:OledImage;cursor?:number;blink?:boolean;underline?:boolean;rows:string[];glyphs:number[][];backlight:boolean;initialized:boolean;writes:number};
export type LcdFrames=Record<string,LcdFrame>;

export class Lcd1602 {
  latch=0xff;
  private fourBit=false;
  private high=-1;
  private address=0;
  private selectedMemory:'display'|'characters'='display';
  private shift=0;
  private inc=1;
  private display=false;
  private underline=false;
  private blink=false;
  private scroll=false;
  busAddress=0x27;
  private memory=new Uint8Array(128).fill(32);
  private characters=new Uint8Array(64);
  private writes=0;

  private advanceAddress(step:number) {
    const mask=this.selectedMemory==='characters'?0x3f:0x7f;
    this.address=(this.address+step)&mask;
  }

  write(value:number) {
    const falling=(this.latch&4) && !(value&4);
    this.latch=value;
    this.writes++;
    if(!falling || value&2) return;
    const nibble=value>>4;
    if(!this.fourBit) {
      if(!(value&1) && nibble===2) this.fourBit=true;
      return;
    }
    if(this.high<0) {this.high=nibble;return;}
    const byte=(this.high<<4)|nibble;
    this.high=-1;
    if(value&1) {
      if(this.selectedMemory==='characters') this.characters[this.address]=byte&0x1f;
      else this.memory[this.address]=byte;
      if(this.scroll&&this.selectedMemory==='display')this.shift=(40+this.shift+this.inc)%40;
      this.advanceAddress(this.inc);
    } else if(byte&128) {
      this.selectedMemory='display';
      this.address=byte&0x7f;
    } else if(byte&64) {
      this.selectedMemory='characters';
      this.address=byte&0x3f;
    } else if(byte&32) this.fourBit=!(byte&16);
    else if(byte&16) {
      const step=byte&4?1:-1;
      if(byte&8) this.shift=(this.shift+40-step)%40;
      else this.advanceAddress(step);
    } else if(byte&8) {this.display=!!(byte&4);this.underline=!!(byte&2);this.blink=!!(byte&1);}
    else if(byte&4) {this.inc=byte&2?1:-1;this.scroll=!!(byte&1);}
    else if(byte) {
      this.selectedMemory='display';
      this.address=this.shift=0;
      if(byte===1) {this.memory.fill(32);this.inc=1;}
    }
  }
  frame():LcdFrame {
    const rows=[0,64].map(base=>Array.from({length:16},(_,i)=>
      this.display?String.fromCharCode(this.memory[base+(this.shift+i)%40]):' ').join(''));
    const glyphs=Array.from({length:8},(_,slot)=>Array.from(this.characters.subarray(slot*8,slot*8+8)));
    const col=((this.address&63)+40-this.shift)%40;
    const active=this.display&&this.selectedMemory==='display'&&col<16&&(this.underline||this.blink);
    return {...(active?{cursor:(this.address>=64?16:0)+col,blink:this.blink,underline:this.underline}:{}),rows,glyphs,initialized:this.fourBit,backlight:!!(this.latch&8),writes:this.writes};
  }
}

type SerialPanel=Ssd1306|St7735;
type Display=Lcd1602|SerialPanel|Pca9685;
export class LcdNetwork {
  private devices=new Map<string,Display>();
  private motion:MotionChip[]=[];
  private selectedMotion:MotionChip[]=[];
  setMotion(links:ImuLink[]){
    this.motion=links.map(link=>{
      const chip=this.motion.find(c=>c.link.key===link.key)??new MotionChip(link);
      chip.link=link;return chip;
    });
    this.selectedMotion=this.selectedMotion.filter(d=>this.motion.includes(d));
  }
  private listening:Display[]=[];
  private addressed:Display[]=[];
  private serial:SerialPanel[]=[];
  private active:(Ssd1306|Pca9685)[]=[];
  private bitState=new Map<SerialPanel,{value:number;bits:number}>();
  update(bus:LcdBus) {
    for(const key of this.devices.keys()) if(!bus[key]) this.devices.delete(key);
    this.listening=[];
    this.serial=[];
    for(const [key,state] of Object.entries(bus)) {
      const oled=key.startsWith('oled');
      const device=this.devices.get(key)??(key.startsWith('pcaPwm')?new Pca9685():key.startsWith('tft')?new St7735():oled?new Ssd1306():new Lcd1602());
      this.devices.set(key,device);
      device.busAddress=typeof state==='number'?state:0x27;
      if(typeof state==='object'&&(device instanceof Ssd1306||device instanceof St7735)){
        // Re-solving the circuit in the middle of a software SPI byte must
        // preserve pending bits unless the physical route actually changed.
        const p=device.spi;
        if(!p||p.mosi!==state.mosi||p.sck!==state.sck||p.cs!==state.cs||
            p.dc!==state.dc||p.reset!==state.reset)this.bitState.delete(device);
        device.spi=state;this.serial.push(device);
      }else if(state!=='power')this.listening.push(device);
    }
    for(const device of this.bitState.keys())if(!this.serial.includes(device))this.bitState.delete(device);
    this.active=this.active.filter(d=>this.listening.includes(d));
    this.addressed=this.addressed.filter(d=>this.listening.includes(d));
  }
  // Individual ESP mailbox chunks need not coincide with an I²C START.
  i2cChunk(address:number,start:boolean,bytes:number[]){
    if(start){
      this.active=this.listening.filter((d):d is Ssd1306|Pca9685=>(d instanceof Ssd1306||d instanceof Pca9685)&&d.busAddress===address);
      for(const d of this.active)d.start();
    }
    for(const d of this.active)if(d.busAddress===address)for(const b of bytes)d.write(b);
  }
  spiChunk(mode:number,bytes:number[],slot=0){
    const d=this.serial[slot];
    if(!d)return;
    if(mode===2)d.reset();
    else for(const b of bytes)d.byte(b,mode===1);
  }
  spiByte(value:number,low:number[],mosi:number,sck:number,valid:boolean){
    let matched=false;
    for(const d of this.serial){
      const p=d.spi!;
      if(p.mosi!==mosi||p.sck!==sck||!low.includes(p.cs))continue;
      matched=true;
      if(valid&&!low.includes(p.reset))d.byte(value,!low.includes(p.dc));
    }
    return matched;
  }
  edge(pin:number,high:boolean,read:(n:number)=>boolean){
    for(const d of this.serial){
      const p=d.spi!;
      if(pin===p.reset&&!high){d.reset();this.bitState.delete(d);}
      if(pin===p.cs&&high)this.bitState.delete(d);
      if(pin!==p.sck||!high||!read(p.reset)||read(p.cs))continue;
      const b=this.bitState.get(d)??{value:0,bits:0};
      b.value=(b.value<<1)|Number(read(p.mosi));
      if(++b.bits===8){d.byte(b.value,read(p.dc));this.bitState.delete(d);}
      else this.bitState.set(d,b);
    }
  }
  connect(address:number,write=true) {
    this.selectedMotion=this.motion.filter(d=>d.link.address===address);
    for(const chip of this.selectedMotion)chip.connect(write);
    this.addressed=this.listening.filter(device=>!(device instanceof St7735)&&device.busAddress===address&&(write||!(device instanceof Ssd1306)));
    for(const d of this.addressed)if(d instanceof Ssd1306||d instanceof Pca9685&&write)d.start();
    if(this.selectedMotion.length)return true;
    return !!this.addressed.length;
  }
  write(value:number) {
    for(const device of this.addressed) if(!(device instanceof St7735))device.write(value);
    for(const chip of this.selectedMotion)chip.write(value);
    if(this.selectedMotion.length)return true;
    return !!this.addressed.length;
  }
  read() {return this.selectedMotion.reduce((v,d)=>v&d.read(),this.addressed.reduce((v,d)=>v&(d instanceof St7735?255:d.latch),255));}
  stop() {this.addressed=[];this.selectedMotion=[];}
  frames():LcdFrames {return Object.fromEntries([...this.devices].map(([k,d])=>[k,d.frame()]));}
}

export type EspI2c={key:string;sda:number;scl:number};
export class EspLcd {
  network=new LcdNetwork();
  light=8;
  address=0x27;
  private nibble(value:number) {
    const data=value|this.light;
    this.network.write(data);
    this.network.write(data|4);
    this.network.write(data);
  }
  send(byte:number,rs=0) {
    if(!this.network.connect(this.address)) return;
    this.nibble((byte&240)|rs);
    this.nibble(((byte<<4)&240)|rs);
    this.network.stop();
  }
  init(address:number) {
    this.address=address;
    this.light=8;
    if(!this.network.connect(address)) return;
    for(const n of [48,48,48,32]) this.nibble(n);
    this.network.stop();
    for(const byte of [40,8,1,6,12]) this.send(byte);
  }
  backlight(on:boolean) {
    this.light=on?8:0;
    if(this.network.connect(this.address)) this.network.write(this.light);
    this.network.stop();
  }
  cursor(col:number,row:number) {this.send(128|(row?64:0)|col);}
  print(text:string) {
    for(const ch of text.slice(0,80)) this.send(ch.charCodeAt(0),1);
  }
}
