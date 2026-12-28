import type {ImuLink,SensorLine} from './digital.ts';

export function dhtFrame(s:SensorLine){
  const [temp,rh]=s.values;
  const t=Math.round(Math.abs(temp)*10),h=Math.round(rh*10);
  const data=s.kind==='dhtBlue'?[rh,0,temp,0]:[h>>8,h&255,(t>>8)|(temp<0?128:0),t&255];
  return [...data,data.reduce((a,b)=>a+b,0)&255];
}

function romCrc(data:number[]){
  let crc=0;
  for(const byte of data){
    crc^=byte;
    for(let n=0;n<8;n++)crc=(crc>>1)^(crc&1?140:0);
  }
  return [...data,crc];
}

// A powered DS18B20 on its own bus. Slots are measured on the actual AVR pin.
export class DallasProbe{
  rom:number[];
  raw=85*16;
  config=[75,70,127];
  phase='rom';
  input=0;bits=0;output:number[]=[];index=0;
  constructor(key:string){
    this.rom=romCrc([40,Number(key.slice('dallas'.length))||1,0,0,0,0,1]);
  }
  reset(){this.phase='rom';this.bits=this.index=this.input=0;this.output=[];}
  slot(bit:number,temp:number){
    if(this.phase==='search'){
      const id=this.rom[this.index>>3]>>(this.index%8)&1;
      if(this.bits++<2)return this.bits===1?id:1-id;
      if(bit!==id)this.phase='idle';
      else if(++this.index===64)this.phase='command';
      this.bits=0;return 1;
    }
    if(this.output.length)return this.output.shift()!;
    if(this.phase==='idle')return 1;
    this.input|=bit<<this.bits;
    if(++this.bits<8)return 1;
    const value=this.input;
    this.bits=this.input=0;
    const stream=(bytes:number[])=>{
      this.output=bytes.flatMap(b=>Array.from({length:8},(_,i)=>b>>i&1));
      this.phase='idle';
    };
    if(this.phase==='rom'){
      if(value===0x33)stream(this.rom);
      else if(value===0xf0)this.phase='search';
      else this.phase=value===0xcc?'command':value===0x55?'match':'idle';
    }else if(this.phase==='match'){
      if(this.rom[this.index++]!==value)this.phase='idle';
      else if(this.index===8)this.phase='command';
    }else if(this.phase==='config'){
      this.config[this.index++]=value;
      if(this.index===3)this.phase='idle';
    }else if(value===0xbe)stream(romCrc([this.raw&255,this.raw>>8&255,...this.config,255,12,16]));
    else if(value===0x4e){this.index=0;this.phase='config';}
    else {
      if(value===0x44)this.raw=Math.round(temp*16)&(-1<<(3-(this.config[2]>>5&3)));
      this.phase='idle';
    }
    return 1;
  }
}

type Port={line:SensorLine;low?:number;level:boolean;other:boolean;probe?:DallasProbe;end:number};
export function timedSensors(now:()=>number,schedule:(us:number,fn:()=>void)=>void,refresh:()=>void){
  const ports=new Map<number,Port>();
  function set(p:Port,us:number,level:boolean,other=true){
    schedule(us,()=>{
      if(ports.get(p.line.pin)!==p)return;
      p.level=level;p.other=other;refresh();
    });
  }
  function update(lines:SensorLine[]){
    for(const [pin,p] of ports)if(!lines.some(l=>l.pin===pin&&l.key===p.line.key&&l.second===p.line.second))ports.delete(pin);
    for(const line of lines){
      const {pin,kind,values:[a,b]}=line;
      const p=ports.get(pin);
      if(!p){ports.set(pin,{line,level:true,other:true,end:0,probe:kind==='dallas'?new DallasProbe(line.key):undefined});continue;}
      if(kind==='infrared'&&line.press>p.line.press){
        let t=Math.max(1,p.end-now());
        set(p,t,false);set(p,t+=9000,true);t+=4500;
        for(const v of [a,255-a,b,255-b])for(let i=0;i<8;i++){
          set(p,t,false);set(p,t+=562,true);t+=v&(1<<i)?1688:563;
        }
        set(p,t,false);set(p,t+562,true);p.end=now()+t+45000;
      }
      if(kind==='rotary'&&a!==p.line.values[0]){
        let t=Math.max(1,p.end-now());
        const delta=a-p.line.values[0];
        for(let i=0;i<Math.abs(delta);i++){
          set(p,t,delta<0,delta>0);set(p,t+=1000,false,false);
          set(p,t+=1000,delta>0,delta<0);set(p,t+=1000,true,true);t+=1000;
        }
        p.end=now()+t;
      }
      p.line=line;
    }
  }
  function edge(pin:number,low:boolean){
    const p=ports.get(pin);
    if(!p)return;
    if(low){p.low??=now();return;}
    if(p.low===undefined)return;
    const width=now()-p.low;p.low=undefined;
    if(p.probe){
      if(width>=450){p.probe.reset();set(p,24,false);set(p,150,true);}
      else if(!p.probe.slot(Number(width<20),p.line.values[0])){set(p,1,false);set(p,44,true);}
    }else if((p.line.kind==='dhtBlue'||p.line.kind==='dhtWhite')&&width>=(p.line.kind==='dhtBlue'?17000:800)){
      let t=28;
      set(p,t,false);set(p,t+=80,true);t+=80;
      for(const v of dhtFrame(p.line))for(let i=7;i>=0;i--){
        set(p,t,false);set(p,t+=50,true);t+=v&(1<<i)?70:27;
      }
      set(p,t,false);set(p,t+50,true);
    }
  }
  function levels(input:boolean[]){
    for(const [pin,p] of ports){
      input[pin]=p.level;
      if(p.line.second!==undefined)input[p.line.second]=p.other;
    }
  }
  return {edge,levels,update,get connected(){return ports.size>0;}};
}

export class MotionChip{
  config=new Uint8Array(128);
  data=new Uint8Array(14);
  pointer=0;
  first=true;
  link:ImuLink;
  constructor(link:ImuLink){this.link=link;this.reset();}
  reset(){this.config.fill(0);this.config[107]=64;this.config[117]=104;}
  connect(write:boolean){
    this.first=write;
    if(write)return;
    const [roll,pitch,x,y,z,t]=this.link.values;
    const ax=16384>>((this.config[28]>>3)&3),gx=131/(1<<((this.config[27]>>3)&3));
    const r=roll*Math.PI/180,p=pitch*Math.PI/180;
    const words=[-Math.sin(p)*ax,Math.cos(p)*Math.sin(r)*ax,Math.cos(p)*Math.cos(r)*ax,(t-36.53)*340,x*gx,y*gx,z*gx];
    for(const [i,v] of words.entries()){
      const raw=this.config[107]&64?0:Math.min(32767,Math.max(-32768,Math.round(v)));
      this.data[i*2]=raw>>8;this.data[i*2+1]=raw;
    }
  }
  write(v:number){
    if(this.first){this.pointer=v&127;this.first=false;return;}
    const n=this.pointer++&127;
    if(n===107&&(v&128))this.reset();
    else if(n!==117)this.config[n]=v;
  }
  read(){
    const n=this.pointer++&127;
    return n>=59&&n<73?this.data[n-59]:n===58?Number(!(this.config[107]&64)):this.config[n];
  }
}
