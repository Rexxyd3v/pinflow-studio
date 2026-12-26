import {useEffect,useMemo,useRef,useState} from 'react';
import {Activity,ArrowRightLeft,Gauge,Pause,Play,X} from 'lucide-react';
import type {solveDC} from '../electronics/dc';
import {waveform,type PointSample} from '../electronics/instruments';
import type {Socket} from './bench';
import './instruments.css';

export type Lead='a'|'b'|'com';
export type Leads=Record<Lead,string>;
export type Tool='Multimeter'|'Oscilloscope';
type Readings=ReturnType<ReturnType<typeof solveDC>['instruments']>;
const format=(value:number|null,unit:string)=>value===null?'—':value===Infinity?'OL':
  (Math.abs(value)<.0005?0:value).toFixed(3)+' '+unit;

function Scope({meter,leads}:{meter:Readings;leads:Leads}){
  const [paused,pause]=useState(false);
  const [span,setSpan]=useState(4000);
  const [scale,changeScale]=useState(2);
  const latest=useRef(meter);
  latest.current=meter;
  const [points,plot]=useState<PointSample[]>([]);
  const [pulses,setPulses]=useState<Partial<Record<'a'|'b',ReturnType<Readings['pulse']>>>>({});
  const trace=useRef<PointSample[]>([]);
  useEffect(()=>{
    if(paused)return;
    const record=()=>{
      const read=latest.current;
      const ms=performance.now();
      const data=trace.current;
      data.push({ms,a:read.voltage(leads.a,leads.com),b:read.voltage(leads.b,leads.com)});
      while(data.length>320||data[0].ms<ms-8100)data.shift();
      plot(data.slice());
      setPulses({a:read.pulse(leads.a,leads.com),b:read.pulse(leads.b,leads.com)});
    };
    record();
    const timer=window.setInterval(record,33);
    return ()=>clearInterval(timer);
  },[paused,leads]);
  const end=points.at(-1)?.ms??0;
  const visible=points.filter(p=>p.ms>=end-span);
  const channels=['a','b'] as const;
  const path=(ch:'a'|'b')=>{
    let move=true,d='';
    for(const p of visible){
      const v=p[ch];
      if(v===null){move=true;continue;}
      const x=(300*(1+(p.ms-end)/span)).toFixed(1),y=(90-20*v/scale).toFixed(2);
      d+=move?'M'+x+' '+y:'H'+x+'V'+y;move=false;
    }
    return d;
  };
  return <>
    <div className="scope-actions">
      <select aria-label="Time per division" value={span} onChange={e=>setSpan(+e.target.value)}>
        {[500,1000,2000,4000,8000].map(n=><option value={n} key={n}>{n/10} ms/div</option>)}
      </select>
      <select aria-label="Volts per division" value={scale} onChange={e=>changeScale(+e.target.value)}>
        {[.2,.5,1,2,5,10].map(n=><option key={n} value={n}>{n} V/div</option>)}
      </select>
      <button aria-label={paused?'Resume scope':'Hold scope'} onClick={()=>pause(!paused)}>{paused?<Play/>:<Pause/>}</button>
    </div>
    <svg className="scope-screen" viewBox="0 0 300 120" aria-label="Voltage history" role="img">
      <path d={Array.from({length:11},(_,i)=>'M'+i*30+' 0v120').join('')+Array.from({length:6},(_,i)=>'M0 '+(i*20+10)+'h300').join('')} stroke="#28434a"/>
      <path d="M0 90H300" stroke="#78959c" strokeDasharray="4 4"/>
      {channels.map(ch=><path key={ch} d={path(ch)} fill="none" stroke={ch==='a'?'#ffcf64':'#56ddfc'} strokeWidth="1.8"/>)}
      <text x="3" y="87" fontSize="9" fill="#cde0df">0 V</text>
    </svg>
    {channels.map(ch=>{
      const stats=waveform(points,ch,span);
      const {hz,duty}=pulses[ch]??stats;
      return <div className="scope-stat" key={ch}>
        <b>{ch.toUpperCase()}</b>
        <span>{format(points.at(-1)?.[ch]??null,'V')}</span>
        <span>{format(stats.pp,'Vpp')}</span>
        <span>{hz?hz.toFixed(1)+' Hz · '+((duty??0)*100).toFixed(1)+'%':'—'}</span>
      </div>;
    })}
    <small>Sampled at ~30 Hz. Fast signals may alias. {pulses.a||pulses.b?'PWM frequency and duty use board data.':''}</small>
  </>;
}

export function Instruments({result,sockets,tool,switchTo,close,leads,picking,pick,change}:{
  result:ReturnType<typeof solveDC>;sockets:Socket[];tool:Tool;switchTo:(t:Tool)=>void;close:()=>void;
  leads:Leads;picking?:Lead;pick:(lead?:Lead)=>void;change:(leads:Leads)=>void;
}){
  const meter=useMemo(()=>result.instruments(),[result]);
  const [mode,select]=useState('V');
  const [branch,choose]=useState('');
  const scope=tool==='Oscilloscope';
  const options=useMemo(()=>sockets.map(s=><option value={s.id} key={s.id}>{s.id}</option>),[sockets]);
  const current=meter.branchCurrents.find(c=>c.id===branch);
  const amps=mode==='mA'&&!scope;
  const voltage=meter.voltage(leads.a,leads.com);
  const r=!amps&&!scope&&mode!=='V'?meter.ohms(leads.a,leads.com):null;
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
      {meter.branchCurrents.map(c=><option key={c.id} value={c.id}>{c.id} · {c.a} → {c.b}</option>)}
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
    {scope?<Scope key={JSON.stringify(leads)} meter={meter} leads={leads}/>:<output aria-label="Meter reading">
      {result.fault?'—':amps?format(current?.ma??null,'mA'):mode==='V'?format(voltage,'V'):format(r,'Ω')}
    </output>}
    <small>{hint}</small>
  </section>;
}
