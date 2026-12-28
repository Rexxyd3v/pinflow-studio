import type {LcdFrame} from './lcd.ts';

export type OledSpi={mosi:number;sck:number;dc:number;reset:number;cs:number};
export type OledImage={pixels:Uint8Array;contrast:number;lit:number};
const sizes:Record<number,number>={
  0x20:1,0x21:2,0x22:2,0x26:6,0x27:6,0x29:5,0x2a:5,0xa3:2,
  0x81:1,0x8d:1,0xa8:1,0xd3:1,0xd5:1,0xd9:1,0xda:1,0xdb:1,0xfd:1
};
const intervals=[5,64,128,256,3,4,25,2];

// Controller RAM in page order, one byte per vertical strip of eight pixels.
// The physical panel is bonded for the conventional A1/C8 orientation.
export class Ssd1306{
  busAddress=60;
  latch=255;
  spi?:OledSpi;
  private ram=new Uint8Array(1024);
  private x=0;private page=0;private mode=2;
  private left=0;private right=127;private top=0;private bottom=7;
  private remap=false;private reverse=false;private inverse=false;
  private all=false;private on=false;private contrast=127;
  private line=0;private offset=0;private mux=64;
  private control=-1;private command=-1;private params:number[]=[];
  private writes=0;
  private scroll?:{direction:number;first:number;last:number;interval:number;dy:number};
  private since?:number;
  private fixed=0;private area=64;
  private cached?:LcdFrame;private lastStep=0;
  start(){this.control=-1;}
  write(byte:number){
    if(this.control<0){this.control=byte;return;}
    this.byte(byte,!!(this.control&64));
    if(this.control&128)this.control=-1;
  }
  reset(){
    const ram=this.ram;
    Object.assign(this,new Ssd1306(),{ram,spi:this.spi,busAddress:this.busAddress});
  }
  byte(value:number,data:boolean){
    const b=value&255;
    this.writes++;
    if(data){
      this.ram[this.page*128+this.x]=b;
      if(this.mode===2)this.x=(this.x+1)&127;
      else if(this.mode===1){
        if(++this.page>this.bottom){this.page=this.top;if(++this.x>this.right)this.x=this.left;}
      }else if(++this.x>this.right){
        this.x=this.left;if(++this.page>this.bottom)this.page=this.top;
      }
      return;
    }
    if(this.command<0){this.command=b;this.params=[];}
    else this.params.push(b);
    const op=this.command;
    if(this.params.length<(sizes[op]??0))return;
    this.command=-1;
    const [a,c,d,e,f]=this.params;
    if(op<16)this.x=(this.x&112)|op;
    else if(op<32)this.x=(this.x&15)|((op&7)<<4);
    else if(op>=64&&op<128)this.line=op&63;
    else if((op&248)===0xb0)this.page=op&7;
    else switch(op){
      case 0x20:this.mode=a&3;break;
      case 0x21:this.x=this.left=a&127;this.right=c&127;break;
      case 0x22:this.page=this.top=a&7;this.bottom=c&7;break;
      case 0x81:this.contrast=a;break;
      case 0xa0:case 0xa1:this.remap=!!(op&1);break;
      case 0xc0:case 0xc8:this.reverse=!!(op&8);break;
      case 0xa4:case 0xa5:this.all=!!(op&1);break;
      case 0xa6:case 0xa7:this.inverse=!!(op&1);break;
      case 0xae:case 0xaf:this.on=!!(op&1);break;
      case 0xa8:if(a>=15&&a<64)this.mux=a+1;break;
      case 0xd3:this.offset=a&63;break;
      case 0xa3:this.fixed=a&63;this.area=Math.max(1,Math.min(64-this.fixed,c));break;
      case 0x26:case 0x27:case 0x29:case 0x2a:
        this.scroll={direction:op===0x26||op===0x29?1:-1,first:c&7,last:e&7,interval:intervals[d&7],dy:op>=0x29?f&63:0};break;
      case 0x2e:this.since=undefined;break;
      case 0x2f:this.since=performance.now();break;
    }
  }
  frame():LcdFrame{
    const s=this.scroll;
    const step=s&&this.since!==undefined?Math.floor((performance.now()-this.since)*.1/s.interval):0;
    if(this.cached?.writes===this.writes&&this.lastStep===step)return this.cached;
    this.lastStep=step;
    const pixels=new Uint8Array(1024);
    let lit=0;
    if(this.on)for(let y=0;y<this.mux;y++){
      let row=((this.reverse?y:this.mux-1-y)+this.line-this.offset)&63;
      if(s?.dy&&row>=this.fixed&&row<this.fixed+this.area)
        row=this.fixed+(row-this.fixed+step*s.dy)%this.area;
      const shift=s&&row>=8*s.first&&row<8*(s.last+1)?step*s.direction:0;
      for(let x=0;x<128;x++){
        const col=((this.remap?x:127-x)-shift)&127;
        const bit=!!(this.ram[(row>>3)*128+col]&(1<<(row&7)));
        if(this.all||bit!==this.inverse){pixels[(y>>3)*128+x]|=1<<(y&7);lit++;}
      }
    }
    return this.cached={rows:[],glyphs:[],backlight:this.on,initialized:this.writes>0,writes:this.writes,
      oled:{pixels,contrast:this.contrast,lit}};
  }
}
