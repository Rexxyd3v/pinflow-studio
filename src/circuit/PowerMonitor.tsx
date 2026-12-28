import {useRef} from 'react';
import {diodeProfiles,capacitorRatings,type Diode} from '../electronics/componentValues';
import {installedCells,holderSlots,isHolder,terminals,type Point} from './bench';
import type {PowerReading} from '../electronics/powerParts';

type Options=Pick<Point,'loadPercent'|'chargePercent'|'capacityMah'|'uf'|'rating'|'coil'|'diode'|'lux'|'cells'|'setpoint'|'showInput'|'activeLow'>;
const volts=(v:number)=>v.toFixed(2)+' V';
export function PowerMonitor({reading:r,point:p,powered,change}:{
  reading:PowerReading;point:Point;powered:boolean;change:(patch:Options,remember?:boolean)=>void;
}) {
  const {kind,key}=r;
  const editing=useRef(false);
  function slider(name:string,display:string,value:number,min:number,max:number,step:number,patch:(v:number)=>Options) {
    return <label>{name}<output>{display}</output>
      <input type="range" aria-label={key+' '+name} min={min} max={max} step={step} value={value}
        onPointerDown={e=>{editing.current=false;e.currentTarget.setPointerCapture(e.pointerId)}}
        onLostPointerCapture={()=>{editing.current=false}}
        onChange={e=>{
          change(patch(e.currentTarget.valueAsNumber),!editing.current);
          editing.current=e.currentTarget.matches(':active');
        }}/>
    </label>;
  }
  const slots=isHolder(kind)?holderSlots[kind]:0;
  const cells=isHolder(kind)?installedCells(kind,p):0;
  const diode=diodeProfiles[p.diode??'1N5822'];
  const lux=p.lux??100;
  const set=p.setpoint??5;
  const title=kind==='ttMotor'?'TT motor':kind==='driver'?'L9110S':slots?'18650':kind==='buck'?'LM2596':kind==='relay'?'Relay':
    kind==='ldr'?'GL5528':kind==='capacitor'?'Capacitor':'Diode';
  const status=kind==='ttMotor'?(!r.rpm?'Stopped':r.rpm>0?'Forward':'Reverse'):
    kind==='driver'?(r.channels?.some(Boolean)?'Driving':'Brake'):kind==='relay'?(r.enabled?'Energized · COM → NO':'Idle · COM → NC'):
    kind==='buck'?'OUT '+volts(r.output??0):kind==='diode'?(r.enabled?'Conducting':r.volts<-.01?'Reverse biased':'Off'):
    kind==='capacitor'?(Math.abs(r.ma)<.0001?'Steady':r.ma>0?'Charging':'Discharging'):'';
  return <section data-device={key} className="lcd-monitor servo-monitor">
    <h2>{title} <small>{terminals[kind][0].split(' ')[0]}{key.match(/\d+$/)?.[0]??''}</small></h2>
    {powered&&r.ripple!==undefined&&<p>Ripple · {(r.ripple*1000).toFixed(2)} mVpp</p>}
    {powered&&r.leak!==undefined&&<p>Leakage · {(r.leak*1000).toFixed(2)} µA</p>}
    {powered&&!!r.arc&&<p>Contact arc · {(r.arc*1000).toFixed(2)} mJ est.</p>}
    {powered&&r.efficiency!==undefined&&<p>{(100*r.efficiency).toFixed(0)}% efficiency · {r.temperature?.toFixed(1)} °C</p>}
    {kind==='ttMotor' && <>
      {slider('Load',(p.loadPercent??0)+'%',p.loadPercent??0,0,100,1,loadPercent=>({loadPercent}))}
      <p>{powered?Math.round(Math.abs(r.rpm??0)):0} RPM · 3–6 V</p>
      {powered&&<p>{(r.torque??0).toFixed(3)} N·m · {(r.temperature??25).toFixed(1)} °C</p>}
      <p>{(p.wheel||p.rearWheel)?'65 mm wheel attached':'Drag a wheel onto either white shaft.'}</p>
    </>}
    {kind==='driver' && <>
      <p>VCC · GND · 800 mA per channel</p>
      {powered&&r.channels?.map((d,i)=><p key={i}>{i?'B':'A'} · {!r.power?'Off':!d?'Brake':(d>0?'Forward ':'Reverse ')+Math.round(100*Math.abs(d))+'%'}</p>)}
    </>}
    {slots>0 && <>
      {slider('Cells',cells+' / '+slots,cells,0,slots,1,cells=>({cells}))}
      {slider('Capacity',(p.capacityMah??2500)+' mAh',p.capacityMah??2500,100,5000,100,capacityMah=>({capacityMah}))}
      {slider('Initial charge',(p.chargePercent??60)+'%',p.chargePercent??60,0,100,1,chargePercent=>({chargePercent}))}
      {powered&&<p>{(r.soc??0).toFixed(1)}% · voltage sag {(r.sag??0).toFixed(3)} V</p>}
      <p>{slots}S · 3.7 V nominal per cell{powered?' · '+(r.remainingMah??0).toFixed(2)+' mAh left':''}</p>
    </>}
    {kind==='ldr' && <>
      {slider('Light',lux.toLocaleString()+' lx',Math.log10(1+lux),0,5,.01,x=>({lux:Math.round(10**x-1)}))}
      <p>{((r.ohms??0)/1000).toFixed(2)} kΩ · Use with a 10 kΩ divider on A0.</p>
    </>}
    {kind==='buck' && <>
      {slider('Set output',set.toFixed(1)+' V',set,1.2,37,.1,setpoint=>({setpoint}))}
      <button onClick={()=>change({showInput:!p.showInput})}>Meter · {p.showInput?'IN':'OUT'}</button>
      <p>Step-down · shared negative</p>
    </>}
    {kind==='relay' && <>
      <label>Coil <select value={p.coil??5} aria-label={key+' coil'} onChange={e=>change({coil:Number(e.target.value) as 5|12})}>
        <option value={5}>5 V · SRD</option><option value={12}>12 V · JQC3F</option>
      </select></label>
      <button onClick={()=>change({activeLow:!p.activeLow})}>Trigger · {p.activeLow?'LOW':'HIGH'}</button>
      <p>{powered?'IN '+volts(r.signal??0)+' · ':''}COM → {powered&&r.enabled?'NO':'NC'}</p>
    </>}
    {kind==='diode' && <>
      <label>Part <select value={p.diode??'1N5822'} aria-label={key+' model'}
        onChange={e=>change({diode:e.target.value as Diode})}>
        {Object.keys(diodeProfiles).map(id=><option key={id}>{id}</option>)}
      </select></label>
      <p>{p.diode==='1N4148'?'Fast signal':p.diode?.startsWith('1N4')?'Silicon rectifier':'Schottky'} · {diode.amps} A · {diode.reverse} V</p>
      <p>A → K · stripe at K</p>
    </>}
    {kind==='capacitor' && <>
      <label>Value (µF) <select value={p.uf??1} aria-label={key+' capacitance'}
        onChange={e=>change({uf:Number(e.target.value)})}>
        {[.1,.22,.47,1,2.2,3.3,4.7,10,22,33,47,68,100,220,330,470,680,1000,2200,3300,4700,6800,10000,22000,47000,100000]
          .concat(p.uf??1).filter((v,i,a)=>a.indexOf(v)===i).sort((a,b)=>a-b).map(v=><option key={v}>{v}</option>)}
      </select></label>
      <label>Rating (V) <select value={p.rating??160} aria-label={key+' voltage rating'}
        onChange={e=>change({rating:Number(e.target.value)})}>
        {capacitorRatings.map(v=><option key={v}>{v}</option>)}
      </select></label>
      <p>Negative stripe{powered?' · '+(r.volts*(p.uf??1)).toFixed(2)+' µC':''}</p>
    </>}
    {p.holes && <p>{p.holes.map((id,i)=>terminals[kind][i].split(' ')[1]+' = '+id).join(' · ')}</p>}
    {powered && <p>{kind==='buck'?'IN ':''}{volts(r.volts)} · {kind==='buck'?'OUT ':''}{r.ma.toFixed(2)} mA</p>}
    <strong>{!powered?'Power off':r.issue||status||(slots?'Connected':'Sensing')}</strong>
  </section>;
}
