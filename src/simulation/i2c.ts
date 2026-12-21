import type {signals} from '../boards/boardSignals.ts';

export type WireCall={id:number;address:number;read:number;data:number[]};
export type WireReply={id:number;data:number[]|null};
export type WireEvent={address:number}|{call:WireCall}|{reply:WireReply};
export type WireCommand={serve:WireCall}|{result:WireReply};
export type WireRoute={from:string;to:string;address:number;issue:string};

// Only physical nets conduct I²C. A voltage source is not a data connection.
export function wireRoutes(boards:ReturnType<typeof signals>[],trace:(id:string)=>Set<string>,rails:Set<string>,voltage:(id:string)=>number){
  const routes:WireRoute[]=[];
  const lines=boards.map(b=>{
    const pins=(b.key.startsWith('mega')?[20,21]:[b.esp?.sda??18,b.esp?.scl??19]).map(n=>b.contacts.find(c=>c.n===n&&!c.inputOnly)?.id);
    return {...b,sda:pins[0],scl:pins[1]};
  });
  for(const a of lines){
    if(!a.sda||!a.scl)continue;
    const data=trace(a.sda),clock=trace(a.scl);
    for(const b of lines){
      if(a===b||!b.address||!b.sda||!b.scl)continue;
      const any=(id:string)=>data.has(id)||clock.has(id);
      if(!any(b.sda)&&!any(b.scl))continue;
      const overvoltage=(a.esp||b.esp)&&[a.sda,a.scl].some(id=>voltage(id)-voltage(a.ground)>3.6);
      const issue=!trace(a.ground).has(b.ground)?'connect common GND':
        data.has(a.scl)||[...data,...clock].some(id=>rails.has(id))?'short on SDA or SCL':
        boards.some(board=>board.contacts.some(c=>c.output&&any(c.id)))?'GPIO driving bus':
        data.has(b.scl)&&clock.has(b.sda)?'SDA and SCL swapped':
        !data.has(b.sda)||!clock.has(b.scl)?'check SDA and SCL':overvoltage?'ESP overvoltage, check pull-ups':'';
      routes.push({from:a.key,to:b.key,address:b.address,issue});
    }
  }
  const valid=routes.filter(r=>!r.issue);
  for(const r of valid)if(valid.some(t=>t!==r&&t.from===r.from&&t.address===r.address))r.issue='duplicate address';
  return routes;
}

// The controller's sequence belongs only to that firmware run. Translate to
// a unique transaction id before forwarding to another CPU.
export class WireHub {
  private next=0;
  private pending=new Map<number,{route:WireRoute;id:number;until:number;read:number}>();
  routes:WireRoute[]=[];
  private send:(key:string,command:WireCommand)=>void;
  constructor(send:(key:string,command:WireCommand)=>void){this.send=send;}
  private finish(token:number,data:number[]|null){
    const job=this.pending.get(token);
    if(!job)return;
    this.pending.delete(token);
    this.send(job.route.from,{result:{id:job.id,data:data?.slice(0,job.read)??null}});
  }
  remove(key:string){
    this.routes=this.routes.filter(r=>r.from!==key&&r.to!==key);
    for(const [token,{route}] of this.pending){
      if(route.from===key)this.pending.delete(token);
      else if(route.to===key)this.finish(token,null);
    }
  }
  update(routes:WireRoute[],now=performance.now()){
    this.routes=routes;
    for(const [token,{route,until}] of this.pending){
      if(now>=until||!routes.some(r=>!r.issue&&r.from===route.from&&r.to===route.to&&r.address===route.address))this.finish(token,null);
    }
  }
  receive(key:string,event:Exclude<WireEvent,{address:number}>){
    if('reply' in event){
      const {id,data}=event.reply;
      if(this.pending.get(id)?.route.to===key)this.finish(id,data);
      return;
    }
    const {id,address,read,data}=event.call;
    const route=this.routes.find(r=>r.from===key&&r.address===address&&!r.issue);
    if(!route||read>128||data.length>128||[...this.pending.values()].some(p=>p.route.to===route.to||p.route.from===key)){
      this.send(key,{result:{id,data:null}});
      return;
    }
    this.next=this.next%0x7fffffff+1;
    // This watchdog measures host scheduling, not SCL cycles. A cold
    // QEMU target may take seconds to schedule its first FreeRTOS callback.
    this.pending.set(this.next,{route,id,until:performance.now()+15000,read});
    this.send(route.to,{serve:{...event.call,id:this.next}});
  }
}

function encode(data:number[]|null){
  if(data===null)return 'nack';
  return data.map(n=>n.toString(16).padStart(2,'0')).join('')||'-';
}
export function wireCommand(command:WireCommand){
  if('result' in command)return 'wire-result '+command.result.id+' '+encode(command.result.data)+'\n';
  const {id,address,read,data}=command.serve;
  return 'wire-serve '+id+' '+address+' '+read+' '+encode(data)+'\n';
}

export function wireEvent(line:string):WireEvent|undefined{
  const [name,id,addr,count,payload]=line.split(' ');
  const decode=(v:string)=>v==='-'?[]:v.match(/../g)!.map(x=>parseInt(x,16));
  const valid=(v:string)=>/^(?:-|(?:[a-f0-9]{2}){1,128})$/i.test(v);
  if(!/^\d+$/.test(id))return;
  if(name==='wire-address'&&+id<128)return {address:+id};
  if(name==='wire-reply'&&(addr==='nack'||valid(addr)))return {reply:{id:+id,data:addr==='nack'?null:decode(addr)}};
  if(name==='wire-call'&&+addr>=0&&+addr<128&&+count>=0&&+count<=128&&valid(payload))
    return {call:{id:+id,address:+addr,read:+count,data:decode(payload)}};
}
