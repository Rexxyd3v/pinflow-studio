// PCF8574 address straps open (0x27). P0 RS, P1 R/W, P2 E,
// P3 backlight, P4..P7 HD44780 D4..D7.
export type LcdBus=Record<string,'power'|'ready'|63>;
export type LcdFrame={cursor?:number;blink?:boolean;underline?:boolean;rows:string[];glyphs:number[][];backlight:boolean;initialized:boolean;writes:number};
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

export class LcdNetwork {
  private devices=new Map<string,Lcd1602>();
  private listening:Lcd1602[]=[];
  private addressed:Lcd1602[]=[];
  update(bus:LcdBus) {
    for(const key of this.devices.keys()) if(!bus[key]) this.devices.delete(key);
    this.listening=[];
    for(const [key,state] of Object.entries(bus)) {
      const device=this.devices.get(key)??new Lcd1602();
      this.devices.set(key,device);
      device.busAddress=typeof state==='number'?state:0x27;
      if(state!=='power') this.listening.push(device);
    }
    this.addressed=this.addressed.filter(d=>this.listening.includes(d));
  }
  connect(address:number) {
    this.addressed=this.listening.filter(device=>device.busAddress===address);
    return !!this.addressed.length;
  }
  write(value:number) {
    for(const device of this.addressed) device.write(value);
    return !!this.addressed.length;
  }
  read() {return this.addressed.reduce((v,d)=>v&d.latch,255);}
  stop() {this.addressed=[];}
  frames():LcdFrames {return Object.fromEntries([...this.devices].map(([k,d])=>[k,d.frame()]));}
}

// Shared with the block generator so only this exact helper is substituted
// by the ESP preview. The generated hardware sketch still uses Wire.
export const lcdHelper=`// HD44780 via PCF8574 (0x27), 16 columns and two rows.
uint8_t pfLight = 8;
void pfPort(uint8_t value) {
  Wire.beginTransmission(0x27);
  Wire.write(value | pfLight);
  Wire.endTransmission();
}
void pfNibble(uint8_t data) {
  pfPort(data);
  pfPort(data | 4);
  pfPort(data);
  delayMicroseconds(50);
}
void pfSend(uint8_t value, uint8_t rs) {
  pfNibble((value & 0xF0) | rs);
  pfNibble((value << 4) | rs);
  if (!rs && value <= 2) delay(2);
}
void pfLcdBegin() {
  Wire.begin();
  Wire.setClock(100000);
  delay(50);
  pfNibble(0x30); delay(5);
  pfNibble(0x30); delay(1);
  pfNibble(0x30);
  pfNibble(0x20);
  pfSend(0x28, 0);
  pfSend(0x08, 0);
  pfSend(1, 0);
  pfSend(6, 0);
  pfSend(12, 0);
}
void pfLcdPrint(uint8_t row, uint8_t col, const String &text) {
  pfSend(0x80 | (row ? 0x40 : 0) | col, 0);
  for (uint8_t i = 0; col + i < 16 && i < text.length(); ++i) {
    pfSend(text[i], 1);
  }
}
`;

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
