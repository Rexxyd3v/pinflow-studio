import type {CPU} from 'avr8js';

export type PlayerLink={key:string;board:string;tx:number;rx:number;card:string;mediaMask?:number};
export type PlayerEvent={key:string;cmd:number;arg:number};
export function dfFrame(cmd:number,arg:number,ack=0){
  const packet=[126,255,6,cmd,ack,arg>>8,arg&255];
  const check=-packet.slice(1).reduce((a,b)=>a+b,0);
  return [...packet,(check>>8)&255,check&255,239];
}

// ATmega328P @ 16 MHz, asynchronous 9600 baud 8N1, idle high.
// Decode the actual TX pin edges and clock replies back into SoftwareSerial.
export function dfSerial(cpu:CPU,level:(pin:number)=>boolean,refresh:()=>void,emit:(event:PlayerEvent)=>void){
  const bit=16_000_000/9600;
  function device(route:PlayerLink){
    let reading=false,sending=false,high=true,live=true;
    const packet:number[]=[],queue:number[]=[];
    function later(bits:number,fn:()=>void){
      cpu.addClockEvent(()=>{if(live)fn()},Math.round(bits*bit));
    }
    function send(){
      if(!queue.length){sending=false;return;}
      sending=true;
      const b=queue.shift()!;
      high=false;refresh();
      for(let i=0;i<9;i++)later(i+1,()=>{high=i===8||!!(b&(1<<i));refresh()});
      later(11,send);
    }
    function reply(cmd:number,arg:number){
      queue.push(...dfFrame(cmd,arg));
      if(!sending){sending=true;later(24,send);}
    }
    function receive(byte:number){
      if(!packet.length&&byte!==126)return;
      packet.push(byte);
      if(packet.length<10)return;
      const frame=packet.splice(0);
      const cmd=frame[3],arg=frame[5]*256+frame[6];
      if(dfFrame(cmd,arg,frame[4]).some((n,i)=>n!==frame[i]))return;
      if(frame[4])reply(0x41,0);
      if(cmd===12||cmd===0x3f)reply(0x3f,route.mediaMask??2);
      emit({key:route.key,cmd,arg});
    }
    return {route,reply,close(){live=false},idle:()=>high,
      falling(){
        if(reading)return;
        reading=true;
        let value=0;
        for(let i=0;i<8;i++)later(i+1.5,()=>{if(level(route.tx))value|=1<<i;});
        later(9.5,()=>{reading=false;if(level(route.tx))receive(value);});
      }};
  }
  let devices:ReturnType<typeof device>[]=[];
  return {
    update(routes:PlayerLink[]){
      for(const d of devices)if(!routes.some(r=>same(r,d.route)))d.close();
      devices=routes.map(r=>devices.find(d=>same(r,d.route))??device(r));
    },
    levels(inputs:boolean[]){for(const d of devices)inputs[d.route.rx]=d.idle();},
    falling(pin:number){for(const d of devices)if(d.route.tx===pin)d.falling();},
    ended(key:string,index:number,cmd=0x3d){devices.find(d=>d.route.key===key)?.reply(cmd,index);}
  };
}
function same(a:PlayerLink,b:PlayerLink){
  return a.key===b.key&&a.card===b.card&&a.mediaMask===b.mediaMask&&a.tx===b.tx&&a.rx===b.rx;
}
