import {pwmRipple} from './physicalEffects.ts';

// Evaluate a known periodic RC response between solver ticks. No interpolation
// of unknown analog sources. Limit detail to what fits the scope's viewport.
export function rcWindow(wave:{sign:number;mean:number;hz:number;tau:number;duty:number;supply:number},span:number){
  const {sign,mean,supply,hz,tau,duty}=wave;
  if(span*hz>50000)return [];
  const points=Array.from({length:301},(_,n)=>span*n/300);
  for(let n=0;n*1000/hz<span;n++){
    points.push(n*1000/hz);
    if((n+duty)*1000/hz<span)points.push((n+duty)*1000/hz);
  }
  return points.sort((a,b)=>a-b).map(ms=>({ms,v:mean+sign*pwmRipple(supply,duty,hz,tau,ms/1000).offset}));
}

// Pin edges are timestamped by the AVR clock, independently of WebView paints.
// Each active probe has a bounded packet and a bounded, rolling display history.
export type EdgePacket={end:number;edges:number[];high:boolean;overflow:boolean};
export class PinCapture {
  us=0;
  probes=new Map<MessagePort,{pin:number;edges:number[];overflow:boolean;cursor:number}>();
  watch(port:MessagePort,pin:number){
    this.probes.set(port,{pin,edges:[],overflow:false,cursor:0});
    port.onmessage=()=>{this.probes.delete(port);port.close();};
  }
  edge(pin:number,high:boolean,us:number){
    for(const probe of this.probes.values()){
      if(probe.pin!==pin)continue;
      if(probe.edges.length>=4096){
        probe.overflow=true;
        probe.edges[probe.cursor++]=us/1000;
        probe.edges[probe.cursor++]=Number(high);
        probe.cursor%=4096;
        continue;
      }
      probe.edges.push(us/1000,Number(high));
    }
  }
  flush(outputs:number,extended?:number[]){
    for(const [port,p] of this.probes){
      const high=p.pin<32?!!(outputs&(1<<p.pin)):extended?.[p.pin-32]===2;
      // Retain the newest complete edge pairs. Never infer transitions
      // across the missing interval before the start of this packet.
      const edges=p.cursor?p.edges.slice(p.cursor).concat(p.edges.slice(0,p.cursor)):p.edges;
      port.postMessage({end:this.us/1000,edges,overflow:p.overflow,high} satisfies EdgePacket);
      p.edges.length=p.cursor=0;
      p.overflow=false;
    }
  }
}

type Edge={ms:number;high:boolean};
export class EdgeHistory {
  data:Edge[]=[];
  end=0;
  overflow=false;
  append({end,edges,overflow,high}:EdgePacket){
    if(end<this.end||overflow)this.data=[];
    this.end=end;
    this.overflow=overflow;
    if(overflow&&!edges.length)return;
    for(let i=0;i<edges.length;i+=2)this.data.push({ms:edges[i],high:!!edges[i+1]});
    if(this.data.at(-1)?.high!==high)this.data.push({ms:end,high});
    let start=Math.max(0,this.data.length-8192);
    while(this.data[start+1]?.ms<end-8000)start++;
    if(start)this.data=this.data.slice(start);
  }
  window(span:number){
    const from=this.end-span;
    let i=this.data.length;
    while(i>0&&this.data[i-1].ms>from)i--;
    const samples=this.data.slice(Math.max(0,i-1));
    if(!samples.length)return samples;
    if(samples[0].ms<from)samples[0]={...samples[0],ms:from};
    samples.push({ms:this.end,high:samples.at(-1)!.high});
    return samples;
  }
}

// LEDC reports period and duty, not absolute phase. Trigger on a rising edge.
export function pwmWindow({hz,duty}:{hz:number;duty:number},span:number){
  const period=1000/hz;
  if(!Number.isFinite(period)||period<=0||!(duty>0&&duty<1)||span/period>100)return [];
  const edges:Edge[]=[];
  for(let n=0;n*period<span;n++){
    edges.push({ms:n*period,high:true});
    if((n+duty)*period<span)edges.push({ms:(n+duty)*period,high:false});
  }
  if(edges.length)edges.push({ms:span,high:edges.at(-1)!.high});
  return edges;
}
