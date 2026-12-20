import type {signals} from '../boards/boardSignals.ts';

type Pins={mosi:number;miso:number;sck:number;mode:number;lsb:boolean};
export type SpiTarget=Pins & {cs:number};
export type SpiCall=Pins & {id:number;byte:number;low:number[];hz:number};
export type SpiByte={id:number;byte:number};
export type SpiEvent={target:SpiTarget|null}|{call:SpiCall}|{reply:SpiByte};
export type SpiCommand={shift:SpiByte}|{result:SpiByte};
export type SpiPort={cards?:Map<number,((byte:number)=>number)&{deselect?:()=>void;reset?:()=>void}>;send:(event:SpiEvent)=>void;receive?:(command:SpiCommand)=>void};
type Terminal=ReturnType<typeof signals>;
type Resistor={a:string;b:string;ohms:number};
type Route={issue:string;to?:string;reverse?:boolean;noReturn?:boolean};
type Targets=ReadonlyMap<string,SpiTarget>;

export function reverseByte(value:number){
  let result=0;
  for(let i=0;i<8;i++)result=(result<<1)|((value>>i)&1);
  return result;
}

// Use CS at the instant SPDR is written, even for pulses between UI frames.
// Never trace through the board's internal supplies or GPIO driver impedance.
type Snapshot={boards:Terminal[];links:Map<string,Set<string>>;rails:Set<string>;resistors:Resistor[]};
export function spiBus(snapshot?:Snapshot){
  if(!snapshot)return (_key:string,_call:SpiCall,_targets:Targets):Route=>({issue:'waiting for powered boards'});
  const {boards,links,rails,resistors}=snapshot;
  function trace(id:string){
    const group=new Set([id]);
    for(const node of group)for(const peer of links.get(node)??[])group.add(peer);
    return group;
  }
  const bridge=(a:Set<string>,b:Set<string>)=>resistors.reduce((g,r)=>
    g+((a.has(r.a)&&b.has(r.b))||(a.has(r.b)&&b.has(r.a))?1/r.ohms:0),0);
  const pad=(b:Terminal,n:number)=>b.contacts.find(c=>c.n===n);
  return (key:string,call:SpiCall,targets:Targets):Route=>{
    const source=boards.find(b=>b.key===key);
    if(!source)return {issue:'controller unavailable or circuit fault'};
    const ground=trace(source.ground);
    const clock=pad(source,call.sck),out=pad(source,call.mosi),input=pad(source,call.miso);
    if(!clock||clock.inputOnly||!out||out.inputOnly||new Set([call.mosi,call.miso,call.sck]).size!==3)
      return {issue:'check SPI pins'};
    const reserved=new Set([call.mosi,call.miso,call.sck]);
    const selects=source.contacts.filter(c=>!reserved.has(c.n)&&call.low.includes(c.n)&&!c.inputOnly);
    const matches:Route[]=[];
    let reason='no selected target';
    for(const [to,t] of targets){
      const b=boards.find(board=>board.key===to);
      if(!b||b===source)continue;
      const cs=pad(b,t.cs),sck=pad(b,t.sck),mosi=pad(b,t.mosi),miso=pad(b,t.miso);
      if(!cs||!sck||!mosi)continue;
      const select=trace(cs.id);
      const driver=selects.find(c=>select.has(c.id)||bridge(trace(c.id),select)>0);
      if(!driver&&!select.has(b.ground))continue;
      const pinCheck=(a:string,z:string,fromEsp:boolean,toEsp:boolean,line:string)=>{
        const start=trace(a),end=trace(z);
        const direct=start.has(z),upper=bridge(start,end);
        if(!direct&&!upper)return 'check '+line;
        if([...start,...end].some(id=>rails.has(id)))return line+' tied to a supply';
        const high=(fromEsp?3.3:5)*(direct?1:upper/(upper+bridge(end,ground)));
        if(toEsp&&high>3.6)return line+' overvoltage at ESP32';
        if(high<(toEsp?2.475:3))return line+' signal too low';
        return '';
      };
      const nets=[sck.id,mosi.id,cs.id,...(miso?[miso.id]:[])];
      const crossed=nets.some((id,i)=>nets.slice(i+1).some(n=>trace(id).has(n)));
      const missing=!miso||!input||(!trace(miso.id).has(input.id)&&!bridge(trace(miso.id),trace(input.id)));
      const issue=!ground.has(b.ground)?'connect common GND':
        crossed?'short between SPI signals':
        cs.output||sck.output||mosi.output||input?.output?'check pin directions':
        driver&&pinCheck(driver.id,cs.id,!!source.esp,!!b.esp,'CS')||
        pinCheck(clock.id,sck.id,!!source.esp,!!b.esp,'SCK')||
        pinCheck(out.id,mosi.id,!!source.esp,!!b.esp,'MOSI')||
        (!missing&&pinCheck(miso!.id,input!.id,!!b.esp,!!source.esp,'MISO'))||
        (call.mode!==t.mode?'SPI mode mismatch':
        !b.esp&&call.hz>4000000?'clock too fast for AVR':'');
      if(issue){reason=issue;continue;}
      matches.push({to,reverse:call.lsb!==t.lsb,noReturn:missing,issue:missing?'check MISO':''});
    }
    if(matches.length>1)return {issue:'multiple targets selected'};
    return matches[0]??{issue:reason};
  };
}

export class SpiHub {
  targets=new Map<string,SpiTarget>();
  private next=0;
  private pending=new Map<number,{from:string;to:string;id:number;reverse:boolean;noReturn:boolean;until:number}>();
  private send:(key:string,msg:SpiCommand)=>void;
  constructor(send:(key:string,msg:SpiCommand)=>void){this.send=send;}
  private finish(token:number,value?:number){
    const job=this.pending.get(token);
    if(!job)return;
    this.pending.delete(token);
    const byte=value===undefined||job.noReturn?255:job.reverse?reverseByte(value):value;
    this.send(job.from,{result:{id:job.id,byte}});
  }
  expire(now=performance.now()){
    for(const [id,j] of this.pending)if(j.until<now)this.finish(id);
  }
  remove(key:string){
    this.targets.delete(key);
    for(const [id,j] of this.pending){
      if(j.from===key)this.pending.delete(id);
      else if(j.to===key)this.finish(id);
    }
  }
  receive(key:string,event:SpiEvent,bus:ReturnType<typeof spiBus>){
    if('target' in event){
      if(event.target)this.targets.set(key,event.target);
      else this.targets.delete(key);
      return;
    }
    if('reply' in event){
      const {id,byte}=event.reply;
      if(this.pending.get(id)?.to===key)this.finish(id,byte);
      return;
    }
    const call=event.call;
    const {to,reverse=false,noReturn=false,issue}=bus(key,call,this.targets);
    if(!to||[...this.pending.values()].some(j=>j.to===to||j.from===key)){
      this.send(key,{result:{id:call.id,byte:255}});
      return issue||'bus busy';
    }
    const token=this.next=this.next%0x7fffffff+1;
    this.pending.set(token,{from:key,to,id:call.id,reverse,noReturn,until:performance.now()+15000});
    this.send(to,{shift:{id:token,byte:reverse?reverseByte(call.byte):call.byte}});
    return issue||(reverse?'bit order differs':'mode '+call.mode+' · '+(call.lsb?'LSB':'MSB')+' first · '+call.hz+' Hz');
  }
}

export function spiCommand(cmd:SpiCommand){
  const {id,byte}='shift' in cmd?cmd.shift:cmd.result;
  return ('shift' in cmd?'spi-shift ':'spi-result ')+id+' '+byte+'\n';
}
export function spiEvent(line:string):SpiEvent|undefined{
  const [op,...values]=line.split(' ');
  if(!values.every(v=>/^\d+$/.test(v)&&Number(v)<=0xffffffff))return;
  const [id,byte,pins,flags,hz,low,upper]=values.map(Number);
  if(op==='spi-reply'&&values.length===2&&byte<=255)return {reply:{id,byte}};
  if(op==='spi-target'&&values.length===1&&id===0)return {target:null};
  const config={mosi:pins&255,miso:(pins>>>8)&255,sck:(pins>>>16)&255,mode:flags&3,lsb:!!(flags&4)};
  if(op==='spi-target'&&values.length===4)return {target:{...config,cs:pins>>>24}};
  if(op==='spi-call'&&values.length===7&&id&&byte<=255&&hz){
    const selected=Array.from({length:34},(_,i)=>i).filter(n=>(n<32?low:upper)&(1<<(n%32)));
    return {call:{...config,id,byte,hz,low:selected}};
  }
}
