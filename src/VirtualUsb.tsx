import {useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import type {Simulation} from './useSimulation';

type Props={url:string;sim:Simulation;board:string};
type Reply={id:string;request:boolean;granted:boolean;open:boolean;baud:number;bytes:number[]};
function valid(r:Reply){
  return r && typeof r.id==='string' && /^[a-f0-9-]{36}$/.test(r.id) &&
    Array.isArray(r.bytes) && r.bytes.length<=4096 &&
    r.bytes.every(n=>Number.isInteger(n)&&n>=0&&n<=255);
}

export function VirtualUsb({url,sim,board}:Props){
  const live=useRef(sim);
  live.current=sim;
  const [asking,ask]=useState(false);
  const [physical,physicalMode]=useState(false);
  const [notice,show]=useState('');
  const answer=useRef('');
  const origin=new URL(url).origin;
  const available=sim.running && sim.activeKey && sim.latest?.listening && !!sim.latest.baud;
  const hint=!sim.activeKey?'Place '+board+' in Circuit':!sim.running?'Run simulation on '+board:
    sim.latest?.loader?'Exit download mode':'Waiting for Serial.begin()';
  useEffect(()=>{
    let id='',owner='',disposed=false,busy=false,last=0,out:number[]=[];
    const release=()=>{
      owner='';out=[];
      live.current.serialSink.current=null;
      live.current.setWebOwnsPort(false);
    };
    const receive=(bytes:Uint8Array)=>{
      if(out.length+bytes.length>16384){answer.current='detach';return}
      out.push(...bytes);
    };
    const rate=()=>{
      const s=live.current;
      return s.running && s.activeKey && s.latest?.listening ? s.latest.baud||0 : 0;
    };
    const stop=listen<[string,string]>('usb-result',({payload:[source,json]})=>{
      if(disposed||source!==origin)return;
      busy=false;
      let r:Reply;
      try{r=JSON.parse(json)}catch{return}
      if(!valid(r))return;
      if(id!==r.id){release();id=r.id;answer.current='';ask(false)}
      // A poll sent before the user clicked can still report a pending chooser.
      ask(!physical && r.request===true && !owner && !answer.current);
      if(!owner)return;
      if(!r.granted || !rate() || owner!==id){release();return}
      if(r.open && Number.isInteger(r.baud) && Math.abs(rate()-r.baud)<=r.baud*.04 && r.bytes.length){
        live.current.writeBytes(Uint8Array.from(r.bytes));
      }
    });
    function poll(){
      const now=performance.now();
      if(busy && now-last<1500)return;
      if(busy && owner){release();show('USB connection timed out')}
      busy=true;last=now;
      const action=answer.current;
      answer.current='';
      const speed=rate();
      if(action==='allow' && speed && id && !physical){
        owner=id;
        live.current.serialSink.current=receive;
        live.current.setWebOwnsPort(true);
        show('');
      }
      if(owner && (!speed || action==='detach'||live.current.serialSink.current!==receive))release();
      const packet={origin,id,physical,answer:action,rate:speed,detach:!owner,
        bytes:out.splice(0,4096),capacity:Math.max(0,4096-(live.current.latest?.queued??0))};
      void invoke('usb_exchange',{packet}).catch(()=>{busy=false});
    }
    const timer=setInterval(poll,physical?300:50);
    return ()=>{
      disposed=true;clearInterval(timer);void stop.then(off=>off());
      release();ask(false);answer.current='';
    };
  },[origin,url,physical]);
  return <div className="usb-bar">
    {asking?<div role="dialog" aria-label="Select serial port">
      <strong>{origin}</strong> requests serial access
      <div>{available?<button onClick={()=>{answer.current='allow';ask(false)}}>Connect {board} · Virtual USB</button>
        :<span>{hint}</span>}
        <button onClick={()=>{answer.current='deny';ask(false)}}>Cancel</button></div>
    </div>:<>
      <select aria-label="USB source" value={physical?'physical':'virtual'} disabled={sim.webOwnsPort}
        onChange={e=>{physicalMode(e.target.value==='physical');show('')}}>
        <option value="virtual">Virtual USB</option><option value="physical">Physical USB</option>
      </select>
      <span>{physical?'Use the browser port picker':notice || (available?board+(sim.webOwnsPort?' · Connected':' · Ready'):hint)}</span>
      {sim.webOwnsPort&&<button onClick={()=>answer.current='detach'}>Disconnect</button>}
    </>}
  </div>
}
