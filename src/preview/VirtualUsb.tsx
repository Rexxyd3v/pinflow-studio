import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import {tabLabel} from '../editor/sketchTabs.ts';
import type {Simulation} from '../simulation/useSimulation';

type Props={url:string;sim:Simulation;board:string;hidden?:boolean};
type Grant={key:string;id:number;rate:number;out:number[];channel?:NonNullable<ReturnType<Simulation['claim']>>};
type Reply={id:string;seq:number;request:boolean;ports:{token:string;open:boolean;baud:number;bytes:number[]}[]};
let sequence=0;

export function VirtualUsb({url,sim,board,hidden=false}:Props){
  const live=useRef(sim);
  live.current=sim;
  const background=useRef(hidden);
  background.current=hidden;
  const [asking,ask]=useState(false);
  const [physical,physicalMode]=useState(false);
  const [notice,show]=useState('');
  const answer=useRef<{key:string;id?:number}|null>(null);
  const disconnect=useRef<(key:string)=>void>(()=>{});
  const origin=new URL(url).origin;
  const owned=sim.keys.filter(key=>sim.portFor(key).owned);
  const free=sim.keys.filter(key=>{
    const p=sim.portFor(key);
    return p.mounted&&p.baud&&!p.owned;
  });
  useEffect(()=>{
    let id='',disposed=false,busy=0,deadline=0,backgroundWait=false;
    const grants=new Map<string,Grant>();
    function release(token:string){
      grants.get(token)?.channel?.close();
      grants.delete(token);
    }
    function attach(token:string,g:Grant){
      return live.current.claim(g.key,g.id,bytes=>{
        if(g.out.length+bytes.length>16384){release(token);show(tabLabel(g.key)+' buffer full');return;}
        g.out.push(...bytes);
      });
    }
    function reset(){
      for(const token of grants.keys())release(token);
      answer.current=null;
      ask(false);
    }
    disconnect.current=key=>{
      for(const [token,g] of grants)if(g.key===key)release(token);
    };
    const stop=listen<[string,string]>('usb-result',({payload:[source,json]})=>{
      if(disposed||source!==origin)return;
      let r:Reply;
      try{r=JSON.parse(json)}catch{return;}
      if(!r||r.seq!==busy||!busy||typeof r.id!=='string'||!/^[a-f0-9-]{36}$/.test(r.id)||!Array.isArray(r.ports))return;
      busy=0;
      if(id!==r.id){reset();id=r.id;}
      ask(!physical&&r.request===true&&!answer.current);
      const seen=new Set<string>();
      for(const p of r.ports){
        const g=grants.get(p?.token);
        if(!g||seen.has(p.token))continue;
        if(!Array.isArray(p.bytes)||p.bytes.length>4096||!p.bytes.every(n=>Number.isInteger(n)&&n>=0&&n<=255))continue;
        if(p.open===true){
          if(!Number.isInteger(p.baud)||p.baud<=0||Math.abs(g.rate-p.baud)>p.baud*.04)continue;
          g.channel??=attach(p.token,g);
          if(!g.channel?.active()||(p.bytes.length&&!g.channel.send(Uint8Array.from(p.bytes))))continue;
        }else{
          g.channel?.close();
          g.channel=undefined;
          g.out.length=0;
        }
        seen.add(p.token);
      }
      for(const token of grants.keys())if(!seen.has(token))release(token);
    });
    function poll(){
      const now=performance.now();
      // WebView2 may delay a callback while a child view is hidden. Keep
      // its sequence number and wait rather than sending a second packet.
      if(busy&&(background.current||document.hidden)&&!backgroundWait){
        deadline+=8500;
        backgroundWait=true;
      }
      if(busy&&now<deadline)return;
      if(busy&&grants.size){reset();show('USB connection timed out');}
      const seq=busy=++sequence;
      backgroundWait=background.current||document.hidden;
      deadline=now+(backgroundWait?10000:1500);
      const choice=answer.current;
      answer.current=null;
      let action=choice?'deny':'';
      if(choice?.key&&id&&!physical){
        const {key}=choice;
        const info=live.current.portFor(key);
        if(info.mounted&&info.baud&&info.id===choice.id){
          const prior=[...grants].find(([,g])=>g.key===key&&g.id===info.id);
          const token=prior?.[0]??crypto.randomUUID();
          if(!prior)grants.set(token,{key,id:info.id!,rate:info.baud,out:[]});
          action=token;
          show('');
        }
      }
      const ports=[];
      for(const [token,g] of grants){
        const info=live.current.portFor(g.key);
        if((g.channel&&!g.channel.active())||info.id!==g.id||info.baud!==g.rate||!info.mounted){release(token);continue;}
        ports.push({token,rate:g.rate,bytes:g.out.splice(0,4096),capacity:Math.max(0,4096-info.queued)});
      }
      void invoke('usb_exchange',{packet:{origin,id,seq,physical,answer:action,ports}})
        .catch(()=>{if(!disposed&&busy===seq){busy=0;reset();}});
    }
    const timer=setInterval(poll,physical?300:50);
    return ()=>{disposed=true;clearInterval(timer);void stop.then(off=>off());reset();};
  },[origin,physical]);

  const choose=(key:string)=>{answer.current={key,id:sim.portFor(key).id};ask(false);};
  const hint=!sim.keys.length?'Run simulation on '+board:owned.length===sim.keys.length?'All virtual ports connected':'Waiting for Serial.begin()';
  return <div className="usb-bar">
    {asking?<div role="dialog" aria-label="Select serial port">
      <strong>{origin}</strong> requests serial access
      <div>{free.map(key=><button key={key} onClick={()=>choose(key)}>Connect {tabLabel(key)} · Virtual USB</button>)}
        {!free.length&&<span>{hint}</span>}
        <button onClick={()=>choose('')}>Cancel</button></div>
    </div>:<>
      <select aria-label="USB source" value={physical?'physical':'virtual'} disabled={!!owned.length}
        onChange={e=>{physicalMode(e.target.value==='physical');show('');}}>
        <option value="virtual">Virtual USB</option><option value="physical">Physical USB</option>
      </select>
      {physical?<span>Use the browser port picker</span>:<>
        {owned.map(key=><button key={key} title={'Disconnect '+tabLabel(key)} onClick={()=>disconnect.current(key)}>
          {tabLabel(key)} · Disconnect</button>)}
        {notice?<span>{notice}</span>:free.length?<span>{free.length===1?tabLabel(free[0]):free.length+' ports'} · Ready</span>:!owned.length&&<span>{hint}</span>}
      </>}
    </>}
  </div>;
}
