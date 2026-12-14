// PCF8574 address straps open (0x27). P0 RS, P1 R/W, P2 E,
// P3 backlight, P4..P7 HD44780 D4..D7.
export type LcdBus=Record<string,'power'|'ready'>;
export type LcdFrame={rows:string[];glyphs:number[][];backlight:boolean;initialized:boolean;writes:number};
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
    } else if(byte&8) this.display=!!(byte&4);
    else if(byte&4) this.inc=byte&2?1:-1;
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
    return {rows,glyphs,initialized:this.fourBit,backlight:!!(this.latch&8),writes:this.writes};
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
      if(state==='ready') this.listening.push(device);
    }
    this.addressed=this.addressed.filter(d=>this.listening.includes(d));
  }
  connect(address:number) {
    this.addressed=address===0x27?this.listening:[];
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
