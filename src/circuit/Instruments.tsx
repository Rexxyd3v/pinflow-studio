import {useEffect,useMemo,useRef,useState} from 'react';
import {Activity,ArrowRightLeft,Gauge,Pause,Play,X} from 'lucide-react';
import type {solveDC} from '../electronics/dc';
import {waveform,type PointSample} from '../electronics/instruments';
import {EdgeHistory,pwmWindow,rcWindow,type EdgePacket} from '../electronics/scope';
import type {Socket} from './bench';
import './instruments.css';

export type Lead='a'|'b'|'com';
export type Leads=Record<Lead,string>;
export type Tool='Multimeter'|'Oscilloscope';
type Readings=ReturnType<ReturnType<typeof solveDC>['instruments']>;
const format=(value:number|null,unit:string)=>value===null?'—':value===Infinity?'OL':
  (Math.abs(value)<.0005?0:value).toFixed(3)+' '+unit;

type WorkerFor=(key:string)=>Worker|undefined;
type Signal=ReturnType<Readings['signal']>;

function useEdges(signal:Signal,workerFor:WorkerFor,paused:boolean){
  const worker=signal&&!signal.esp?workerFor(signal.key):undefined;
  const pin=signal?.pin;
  const history=useMemo(()=>new EdgeHistory(),[worker,pin]);
  useEffect(()=>{
    if(!worker||pin===undefined||paused)return;
    const {port1,port2}=new MessageChannel();
    history.data=[];
    port1.onmessage=({data}:MessageEvent<EdgePacket>)=>history.append(data);
    worker.postMessage({scope:{pin,port:port2}},[port2]);
    return ()=>{port1.postMessage('stop');port1.close();};
  },[worker,pin,paused,history]);
  return worker?history:undefined;
}

function Scope({meter,leads,workerFor}:{meter:Readings;leads:Leads;workerFor:WorkerFor}){
  const [paused,pause]=useState(false);
  const [span,setSpan]=useState(4000);
  const [scale,changeScale]=useState(2);
  const latest=useRef(meter);
  latest.current=meter;
  const [points,plot]=useState<PointSample[]>([]);
  const [signals,setSignals]=useState<Partial<Record<'a'|'b',Signal>>>({});
  const histories={a:useEdges(signals.a,workerFor,paused),b:useEdges(signals.b,workerFor,paused)};
  const trace=useRef<PointSample[]>([]);
  const filtered=useRef<Partial<Record<'a'|'b',ReturnType<Readings['filtered']>>>>({});
  useEffect(()=>{
    if(paused)return;
    const record=()=>{
      const read=latest.current;
      filtered.current={a:read.filtered(leads.a,leads.com),b:read.filtered(leads.b,leads.com)};
      const ms=performance.now();
      const data=trace.current;
      data.push({ms,a:read.voltage(leads.a,leads.com),b:read.voltage(leads.b,leads.com)});
      while(data.length>320||data[0].ms<ms-8100)data.shift();
      plot(data.slice());
      setSignals({a:read.signal(leads.a,leads.com),b:read.signal(leads.b,leads.com)});
    };
    trace.current=[];
    record();
    const timer=window.setInterval(record,33);
    return ()=>clearInterval(timer);
  },[paused,leads]);
  const end=points.at(-1)?.ms??0;
  const channels=['a','b'] as const;
  const traces=channels.map(ch=>{
    const signal=signals[ch],history=histories[ch];
    const rc=!signal?filtered.current[ch]:undefined;
    const analog=rc?rcWindow(rc,span):[];
    const timing=signal?.timing;
    const edges=history?.window(span)??(timing?pwmWindow(timing,span):[]);
    const dense=edges.length>300||(!history&&timing&&edges.length===0&&timing.duty>0&&timing.duty<1);
    const measured=points.at(-1)?.[ch]??null;
    const samples:PointSample[]=analog.length?analog.map(p=>({ms:p.ms,a:null,b:null,[ch]:p.v})):edges.length&&signal
      ?edges.map(p=>({ms:p.ms,a:null,b:null,[ch]:p.high?signal.high:0}))
      :history?.overflow?[]:points;
    const stats=waveform(samples,ch,span);
    const {hz,duty}=rc??(history&&stats.hz?stats:timing??stats);
    const pp=rc?.pp??(dense&&signal?signal.high:stats.pp);
    const last=samples.at(-1)?.ms??end;
    let move=true,d='';
    if(!dense&&(!rc||analog.length))for(const p of samples){
      if(p.ms<last-span)continue;
      const v=p[ch];
      if(v===null){move=true;continue;}
      const x=(300*(1+(p.ms-last)/span)).toFixed(2),y=(90-20*v/scale).toFixed(2);
      d+=move?'M'+x+' '+y:rc?'L'+x+' '+y:'H'+x+'V'+y;move=false;
    }
    const mode=rc?(analog.length?'RC estimate · input PWM':'RC estimate · zoom in'):history?.overflow?(edges.length?'Recent edges · buffer full':'Capture overflow'):dense?'Zoom in for edges':
      history?'AVR edges':timing?'PWM · triggered':measured===null?'':span<100?'Use ≥10 ms/div':'DC samples';
    return {ch,d,mode,hz,duty,pp,measured,dense};
  });
  return <>
    <div className="scope-actions">
      <select aria-label="Time per division" value={span} onChange={e=>setSpan(+e.target.value)}>
        {[.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100,200,500,1000,2000,4000,8000].map(n=><option value={n} key={n}>{n<1?Math.round(n*100)+' µs':n/10+' ms'}/div</option>)}
      </select>
      <select aria-label="Volts per division" value={scale} onChange={e=>changeScale(+e.target.value)}>
        {[.2,.5,1,2,5,10].map(n=><option key={n} value={n}>{n} V/div</option>)}
      </select>
      <button aria-label={paused?'Resume scope':'Hold scope'} onClick={()=>pause(!paused)}>{paused?<Play/>:<Pause/>}</button>
    </div>
    <svg className="scope-screen" viewBox="0 0 300 120" aria-label="Voltage history" role="img">
      <path d={Array.from({length:11},(_,i)=>'M'+i*30+' 0v120').join('')+Array.from({length:6},(_,i)=>'M0 '+(i*20+10)+'h300').join('')} stroke="#28434a"/>
      <path d="M0 90H300" stroke="#78959c" strokeDasharray="4 4"/>
      {traces.map(({ch,d,dense,pp})=>{
        const color=ch==='a'?'#ffcf64':'#56ddfc';
        const height=20*(pp??0)/scale;
        return dense?<rect key={ch} x="0" y={90-height} width="300" height={height} fill={color} opacity=".28"/>:
          <path key={ch} d={d} fill="none" stroke={color} strokeWidth="1.8"/>;
      })}
      <text x="3" y="87" fontSize="9" fill="#cde0df">0 V</text>
    </svg>
    {traces.map(({ch,hz,duty,pp,measured})=>{
      return <div className="scope-stat" key={ch}>
        <b>{ch.toUpperCase()}</b>
        <span>{format(measured,'V')}</span>
        <span>{format(pp,'Vpp')}</span>
        <span>{hz?hz.toFixed(1)+' Hz · '+((duty??0)*100).toFixed(1)+'%':'—'}</span>
      </div>;
    })}
    <small>{traces.filter(t=>t.mode).map(t=>t.ch.toUpperCase()+' · '+t.mode).join(' / ')}
      {traces.some(t=>t.mode==='DC samples')?' · ~30 Hz, fast signals may alias.':''}
      {signals.a||signals.b?' Digital traces use rail levels.':''}</small>
  </>;
}

export function Instruments({result,sockets,tool,switchTo,close,leads,picking,pick,change,starting,running,workerFor}:{
  starting:boolean;running:boolean;workerFor:WorkerFor;
  result:ReturnType<typeof solveDC>;sockets:Socket[];tool:Tool;switchTo:(t:Tool)=>void;close:()=>void;
  leads:Leads;picking?:Lead;pick:(lead?:Lead)=>void;change:(leads:Leads)=>void;
}){
  const meter=useMemo(()=>starting?null:result.instruments(),[result,starting]);
  const [mode,select]=useState('V');
  const [branch,choose]=useState('');
  const scope=tool==='Oscilloscope';
  const options=useMemo(()=>sockets.map(s=><option value={s.id} key={s.id}>{s.id}</option>),[sockets]);
  const current=meter?.branchCurrents.find(c=>c.id===branch);
  const amps=mode==='mA'&&!scope;
  const voltage=meter?.voltage(leads.a,leads.com)??null;
  const r=meter&&!amps&&!scope&&mode!=='V'?meter.ohms(leads.a,leads.com):null;
  const hint=result.fault||(!sockets.length?'Add a component first.':picking?'Pick a socket on the circuit. Esc cancels.':
    amps?'Signed branch current, from the first terminal to the second.':
    !leads.com||!leads.a?'Choose A and COM or click a probe to pick a socket.':
    mode==='V'||scope?voltage===null?'Floating or disconnected probes.':'DC model · relative to COM':
    r===null?'Isolate a passive resistor network before measuring.':
    mode==='Continuity'?r<30?'Closed · below 30 Ω':'Open · 30 Ω or above':'Equivalent resistance');
  return <section className="instruments" aria-label="Test instruments">
    <header>
      <button aria-pressed={!scope} onClick={()=>switchTo('Multimeter')}><Gauge/>Multimeter</button>
      <button aria-pressed={scope} onClick={()=>switchTo('Oscilloscope')}><Activity/>Oscilloscope</button>
      <button aria-label="Close instruments" onClick={close}><X/></button>
    </header>
    {!scope&&<div className="meter-modes">
      {['V','mA','Ω','Continuity'].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>{pick();select(m)}}>{m}</button>)}
    </div>}
    {amps?<select aria-label="Current branch" value={branch} onChange={e=>choose(e.target.value)}>
      <option value="">Select a circuit branch</option>
      {meter?.branchCurrents.map(c=><option key={c.id} value={c.id}>{c.id} · {c.a} → {c.b}</option>)}
    </select>:<div className="probe-row">
      {(['a','b','com'] as const).map(k=>k==='b'&&!scope?null:<div key={k}>
        <button data-lead={k} title={'Pick '+k.toUpperCase()+' on circuit'} aria-pressed={picking===k}
          onClick={()=>pick(picking===k?undefined:k)}>{k.toUpperCase()}</button>
        <select aria-label={'Probe '+k.toUpperCase()} value={leads[k]} onChange={e=>{pick();change({...leads,[k]:e.target.value})}}>
          <option value="">Select</option>{options}
        </select>
      </div>)}
      {!scope&&<button aria-label="Swap probes" onClick={()=>change({...leads,a:leads.com,com:leads.a})}><ArrowRightLeft/></button>}
    </div>}
    {!meter?<span role="status">Waiting for simulation to start…</span>:
    scope?<Scope key={JSON.stringify([leads,running])} workerFor={workerFor} meter={meter} leads={leads}/>:<output aria-label="Meter reading">
      {result.solverFault?'—':amps?format(current?.ma??null,'mA'):mode==='V'?format(voltage,'V'):format(r,'Ω')}
    </output>}
    {meter&&<small>{hint}</small>}
  </section>;
}
