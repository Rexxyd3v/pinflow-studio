import {useEffect,useRef} from 'react';
import {CloudRain, RotateCcw, Sun, SunMoon, X} from 'lucide-react';
import type {solveDC} from '../electronics/dc';
import {daylight,lightPresets,illuminance,type Room,type Lighting} from './room';
import './room.css';

type Props={
  open:boolean;toggle:(value:boolean)=>void;
  room?:Room;change:(value?:Room,dry?:boolean)=>void;legacyLux?:number;
  sensors:ReturnType<typeof solveDC>['sensorReadings'];powered:boolean;
};
function Dial({name,value,min=0,max=150,step=1,unit='%',update}:{
  name:string;value:number;min?:number;max?:number;step?:number;unit?:string;update:(v:number)=>void;
}){
  return <label className="room-dial" title={unit===' K'?'Warm at 2500 K · Cool at 9000 K':undefined}>
    <span>{name}</span>
    <input type="range" aria-label={name} min={min} max={max} step={step} value={value}
      aria-valuetext={value+unit} onChange={e=>update(e.currentTarget.valueAsNumber)}/>
    <output>{value}{unit}</output>
  </label>;
}
export function RoomControls({open,toggle,room={},change,sensors,powered,legacyLux}:Props){
  const box=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const panel=box.current;
    const parent=panel?.closest<HTMLElement>('.bench-main');
    if(!panel||!parent)return;
    const size=()=>{
      if(box.current!==panel)return;
      panel.style.setProperty('--room-height',Math.max(90,parent.clientHeight-88)+'px');
      panel.style.setProperty('--room-width',Math.max(210,parent.clientWidth-32)+'px');
      panel.dataset.narrow=String(parent.clientWidth<755);
    };
    const observer=new ResizeObserver(size);observer.observe(parent);size();
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if(!open)return;
    const outside=(e:PointerEvent)=>{if(!box.current?.contains(e.target as Node))toggle(false)};
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[open,toggle]);
  const light=room.lighting??daylight;
  const adjust=(v:Partial<Lighting>)=>change({...room,lighting:{...light,...v}});
  const plates=sensors.filter(s=>s.kind==='rainPlate');
  const wet=room.rain??0;
  const setRain=(rain:number)=>change({...room,rain},rain===0);
  function close(){toggle(false);trigger.current?.focus()}
  return <div className="room-tool" ref={box} onKeyDown={e=>{
    if(open&&e.key==='Escape'){e.stopPropagation();close()}
  }} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))toggle(false)}}>
    <button ref={trigger} title="Environment · temperature, rain and lighting" aria-label="Environment"
      aria-expanded={open} onClick={()=>toggle(!open)}>
      {room.rain?<CloudRain/>:<SunMoon/>}<span>Environment</span>
    </button>
    {open&&<section className="room-panel" aria-label="Simulated environment">
      <header><strong>Environment</strong><small>Simulated</small>
        <button title="Restore daylight and local sensor settings" aria-label="Reset environment" onClick={()=>change(undefined,true)}><RotateCcw/>Reset</button>
        <button aria-label="Close environment" onClick={close}><X/></button>
      </header>
      <div className="room-group">
        <Dial name="Room temperature" unit=" °C" value={room.temperature??23} max={50} update={temperature=>change({...room,temperature})}/>
        <div className="room-line"><span>Weather</span>
          <button aria-pressed={!wet} onClick={()=>setRain(0)}><Sun/>Dry</button>
          <button aria-pressed={wet>0} onClick={()=>setRain(85)}><CloudRain/>Rain</button>
        </div>
        <Dial name="Wet surface" value={wet} max={100} update={setRain}/>
        {plates.length>0&&<div className="plate-live">
          {plates.map((p,i)=>{
            const analog=p.outputs.find(o=>o.name==='AO')?.volts;
            const digital=p.outputs.find(o=>o.name==='DO')?.volts;
            const level=digital===undefined?'—':digital<p.volts*.3?'LOW':digital>p.volts*.6?'HIGH':'?';
            return <div key={p.key}>
            <span>FC-37{plates.length>1?' #'+(i+1):''} · {p.values[0]}%</span>
            {!powered?<><span>Trip {p.values[1]}%</span><span>Power off</span></>:!p.enabled?p.issue||'Check power':
              <><span>AO {analog?.toFixed(2)??'—'} V</span>
              <strong data-active={level==='LOW'}>DO {level}</strong></>}
          </div>})}
        </div>}
      </div>
      <div className="room-group">
        <strong>Lighting</strong>
        <div className="room-presets" role="group" aria-label="Lighting presets">
          {Object.entries(lightPresets).map(([name,preset])=>
            <button key={name} data-light={name}
              aria-pressed={light.window===preset.window&&light.direction===preset.direction&&
                Object.entries(preset).every(([k,v])=>light[k as keyof Lighting]===v)}
              onClick={()=>change({...room,lighting:{...preset}})}>
              <span aria-hidden="true" />{name}
            </button>)}
        </div>
        <Dial name="Intensity" min={10} value={light.intensity} update={intensity=>adjust({intensity})}/>
        <Dial name="Ambient" value={light.ambient} update={ambient=>adjust({ambient})}/>
        <Dial name="Direct" value={light.direct} update={direct=>adjust({direct})}/>
        <Dial name="Direction" max={360} unit="°" value={light.direction??41} update={direction=>adjust({direction})}/>
        <Dial name="Light warmth" min={2500} max={9000} step={100} unit=" K" value={light.kelvin} update={kelvin=>adjust({kelvin})}/>
        <div className="room-line">
          <label>Light tint <input type="color" aria-label="Light tint" value={light.tint} onChange={e=>adjust({tint:e.target.value})}/></label>
          <small>{room.lighting?'≈ '+illuminance(light)+' lx':legacyLux===undefined?'LDRs use local settings':legacyLux+' lx · Physics'}</small>
        </div>
      </div>
    </section>}
  </div>;
}
