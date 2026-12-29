import type {LcdFrame} from './lcd.ts';
import type {OledSpi} from './ssd1306.ts';

const blank={rows:[],glyphs:[],backlight:false};
export class Pca9685{
  busAddress=64;
  private registers=new Uint8Array(256);
  private pointer=0;
  private first=true;
  private writes=0;
  constructor(){
    this.registers[0]=1;
    this.registers[1]=4;
    this.registers[254]=30;
    this.registers[5]=0xe0;
  }
  start(){this.first=true;}
  private advance(){
    if(this.registers[0]&32)this.pointer=(this.pointer+1)&255;
  }
  get latch(){const value=this.registers[this.pointer];this.advance();return value;}
  write(value:number){
    if(this.first){this.pointer=value;this.first=false;return;}
    const n=this.pointer,r=this.registers;
    if(n>=250&&n<=253){
      for(let i=0;i<16;i++)r[6+4*i+n-250]=value;
    }
    if(n!==254||(r[0]&16))r[n]=n===254?Math.max(value,3):value;
    this.writes++;
    this.advance();
  }
  frame():LcdFrame{
    const r=this.registers,tick=(r[254]+1)/25;
    const widths=Array.from({length:16},(_,i)=>{
      const n=6+4*i;
      const on=r[n]+256*r[n+1],off=r[n+2]+256*r[n+3];
      if(r[0]&16)return 0;
      const steps=off&4096?0:on&4096?4096:(off-on)&4095;
      return (r[1]&16?4096-steps:steps)*tick;
    });
    return {...blank,initialized:this.writes>0,writes:this.writes,pca:{widths,period:4096*tick}};
  }
}

export class St7735{
  busAddress=0;
  spi?:OledSpi;
  private ram=new Uint16Array(128*160);
  private command=0;
  private args:number[]=[];
  private x=0;private y=0;
  private x0=0;private y0=0;private x1=127;private y1=159;
  private mx=0;private my=0;
  private mad=0xc0;
  private format=5;
  private sleeping=true;
  private enabled=false;
  private inverse=false;
  private writes=0;
  reset(){
    this.ram.fill(0);this.mad=0xc0;this.format=5;
    this.enabled=this.inverse=false;this.sleeping=true;
    this.command=this.mx=this.my=this.x0=this.y0=0;
    this.x1=127;this.y1=159;this.args.length=0;this.writes++;
  }
  byte(b:number,data:boolean){
    if(!data){
      this.command=b;this.args.length=0;this.writes++;
      if(b===1)this.reset();
      if(b===16||b===17)this.sleeping=b===16;
      if(b===32||b===33)this.inverse=b===33;
      if(b===40||b===41)this.enabled=b===41;
      if(b===44){this.x=this.x0;this.y=this.y0;}
      return;
    }
    const c=this.command,a=this.args;
    if(c===54){this.mad=b;return;}
    if(c===58){this.format=b&7;return;}
    const swap=!!(this.mad&32);
    if(c===42||c===43){
      if(a.length<4)a.push(b);
      if(a.length!==4)return;
      const start=a[0]*256+a[1],end=a[2]*256+a[3];
      if(c===42){
        this.x0=start;this.x1=end;
        if(end-start===(swap?159:127))this.mx=start;
      }else{
        this.y0=start;this.y1=end;
        if(end-start===(swap?127:159))this.my=start;
      }
      return;
    }
    if(c!==44&&c!==60)return;
    a.push(b);
    if(a.length<(this.format===6?3:2))return;
    let pixel=this.format===6?((a[0]&248)<<8)|((a[1]&252)<<3)|(a[2]>>3):a[0]*256+a[1];
    a.length=0;
    if(this.mad&8)pixel=((pixel&31)<<11)|(pixel&2016)|(pixel>>11);
    let x=this.x-this.mx,y=this.y-this.my;
    if(swap)[x,y]=[y,x];
    if(!(this.mad&64))x=127-x;
    if(!(this.mad&128))y=159-y;
    if(x>=0&&x<128&&y>=0&&y<160)this.ram[y*128+x]=pixel;
    if(++this.x>this.x1){this.x=this.x0;if(++this.y>this.y1)this.y=this.y0;}
    this.writes++;
  }
  frame():LcdFrame{
    const active=this.enabled&&!this.sleeping;
    return {...blank,initialized:this.writes>0,writes:this.writes,backlight:active,
      tft:active?{pixels:this.ram.slice(),inverse:this.inverse}:undefined};
  }
}
