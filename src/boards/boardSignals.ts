import type {AudioLoad} from '../electronics/speaker.ts';
import type {EspDrive} from './esp/espDrive.ts';
import {kindOf,pin} from '../circuit/bench.ts';
import {headerPins,isCarrier} from './esp/espPins.ts';

// First 32 digital pins use the original bitmasks. Additional Mega pins
// use a packed state per GPIO so D32 never aliases D0 in JS bitwise ops.
export type BoardDrive={
  matrix?:string;
  // Cumulative counts preserve narrow STEP pulses across display frames.
  rises?:Record<number,number>;
  extended?:number[];
  aux?:{baud?:number;listening:boolean}[];
  tones?:Record<number,{hz:number;duty:number}>;audioLoad?:Record<string,AudioLoad>;key:string; outputs:number; driven:number; pullups?:number; esp?:EspDrive;
  tx?:boolean; rx?:boolean;address?:number;
};
export const channelStride=80;
// Idle boards and DC-only circuits may have no UART sample. Always return a
// boolean so an absent TX/RX flag cannot turn into a NaN emissive intensity.
export function boardIndicatorOn(name:string|undefined,powered:boolean,d13:boolean,drive?:BoardDrive):boolean {
  if(!powered)return false;
  switch(name){
    case 'ON': return true;
    case 'L': return d13;
    case 'TX': return !!drive?.tx;
    case 'RX': return !!drive?.rx;
    default: return false;
  }
}
export const avrWidth=(key:string)=>kindOf(key)==='mega'?70:20;
export function avrName(key:string,n:number){
  const base=kindOf(key)==='mega'?54:14;
  return n<base?'D'+n:'A'+(n-base);
}
export function outputMode(n:number,driven:number,outputs:number,extended?:number[]){
  if(n<32)return driven&(1<<n)?outputs&(1<<n)?'high':'low':undefined;
  return extended?.[n-32]===2?'high':extended?.[n-32]===1?'low':undefined;
}
export function channelName(channel:number,boards?:readonly BoardDrive[]){
  const n=channel%channelStride;
  const owner=boards?.[Math.floor(channel/channelStride)];
  return owner&&boards!.length>1?owner.key+' D'+n:'D'+n;
}
export function avrPin(key:string,name:string) {
  if(kindOf(key)!=='nano') return pin(key,name);
  const aliases:Record<string,string>={'GND':'GND1','GND 1':'GND1','GND 2':'GND2',D0:'RX0',D1:'TX1',SDA:'A4',SCL:'A5'};
  return pin(key,'NANO '+(aliases[name]??name));
}

export function signals(board:BoardDrive,index:number){
  const {key,esp,driven,outputs}=board;
  const kind=kindOf(key);
  const pads=esp&&isCarrier(kind)
    ?headerPins(kind).flatMap(p=>p.gpio===undefined||p.flash?[]:[{id:pin(key,p.id),n:p.gpio,inputOnly:p.inputOnly}])
    :Array.from({length:avrWidth(key)},(_,n)=>({id:avrPin(key,avrName(key,n)),n,inputOnly:false}));
  const contacts=pads.map(({id,n,inputOnly})=>{
    const mode=esp?esp.gpio[n]:outputMode(n,driven,outputs,board.extended);
    return {id,n,inputOnly,mode,channel:index*channelStride+n,output:mode==='high'||mode==='low'};
  });
  const ground=esp&&isCarrier(kind)?pin(key,headerPins(kind).find(p=>p.name==='GND1')!.id):avrPin(key,'GND');
  return {key,esp,contacts,ground,aux:board.aux,address:board.address,rx:contacts.find(p=>p.n===(esp?3:0))!,tx:contacts.find(p=>p.n===1)!};
}

export type SerialRoute={from:string;to:string;issue:string;fromPort?:number;toPort?:number};
type Terminal=ReturnType<typeof signals>;
type Resistance={a:string;b:string;ohms:number};

// Follow only physical connections. Voltage sources in the DC matrix do not
// constitute a data link. A divider is evaluated at the sender's logic HIGH.
export function serialRoutes(boards:Terminal[],connected:(id:string)=>Set<string>,rails:Set<string>,resistors:Resistance[]){
  const routes:SerialRoute[]=[];
  const bridge=(a:Set<string>,b:Set<string>)=>resistors.reduce((g,r)=>
    g+((a.has(r.a)&&b.has(r.b))||(a.has(r.b)&&b.has(r.a))?1/r.ohms:0),0);
  const ports=boards.flatMap(b=>{
    const list=[{...b,port:0}];
    if(kindOf(b.key)==='mega')for(let i=1;i<=3;i++){
      const tx=b.contacts[20-2*i],rx=b.contacts[21-2*i];
      if(b.aux?.[i-1]?.listening)list.push({...b,port:i,tx,rx});
    }
    return list;
  });
  for(const from of ports){
    const tx=connected(from.tx.id);
    for(const to of ports){
      if(to===from)continue;
      const rx=connected(to.rx.id);
      const upper=bridge(tx,rx);
      if(!tx.has(to.rx.id)&&!upper)continue;
      const gnd=connected(to.ground);
      const high=(from.esp?3.3:5)*(tx.has(to.rx.id)?1:upper/(upper+bridge(rx,gnd)));
      const short=[...tx,...rx].some(id=>rails.has(id))||ports.some(b=>
        b!==from&&(tx.has(b.tx.id)||rx.has(b.tx.id))||
        b.contacts.some(p=>p.output&&p.id!==from.tx.id&&(tx.has(p.id)||rx.has(p.id))));
      const issue=!gnd.has(from.ground)?'connect common GND':short?'check crossed TX/RX and shorts':
        to.esp&&high>3.6?'ESP RX overvoltage, add divider':high<(to.esp?2.475:3)?'check divider':'';
      routes.push({from:from.key,to:to.key,issue,...(from.port?{fromPort:from.port}:{}),...(to.port?{toPort:to.port}:{})});
    }
  }
  for(const r of routes)if(routes.some(other=>other!==r&&other.to===r.to&&other.toPort===r.toPort))r.issue='multiple transmitters';
  return routes;
}
