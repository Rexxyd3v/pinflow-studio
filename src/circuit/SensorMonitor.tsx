import {useRef} from 'react';
import {isProbeKit,sensors,sensorValues,type SensorOptions,type SensorKind} from '../electronics/sensors';
import type {solveDC} from '../electronics/dc';

export function SensorMonitor({kind,point,reading,change,powered}:{
  kind:SensorKind;point:SensorOptions;reading?:ReturnType<typeof solveDC>['sensorReadings'][number];
  change:(patch:SensorOptions,remember?:boolean)=>void;powered:boolean;
}){
  const s=sensors[kind],values=sensorValues(kind,point),editing=useRef(false);
  function update(index:number,value:number,remember=true){
    const sense=values.slice();sense[index]=value;change({sense},remember);
  }
  const protocol=kind==='dhtBlue'||kind==='dhtWhite'||kind==='dallas';
  const avrOnly=protocol||kind==='infrared'||kind==='motionImu'||kind==='rotary';
  return <section className="lcd-monitor servo-monitor">
    <h2>{s.id}<small>{powered&&reading?reading.volts.toFixed(2)+' V':s.min+' V minimum'}</small></h2>
    <p>{s.pins.join(' · ')}</p>
    {s.fields.map(({name,min,max,step,unit},i)=>{
      const v=values[i];
      if(min===0&&max===1)return <button key={name} aria-pressed={!!v}
        onClick={()=>update(i,1-v)}>{name} · {v?'On':'Off'}</button>;
      if(kind==='rotary'&&i===0)return <div key={name}>
        <button disabled={v===min} aria-label="Turn left" onClick={()=>update(i,v-1)}>↶ Left</button>
        <output> {v} </output>
        <button disabled={v===max} aria-label="Turn right" onClick={()=>update(i,v+1)}>Right ↷</button>
      </div>;
      return <label key={name}>{name}<output>{v}{unit}</output>
        <input type="range" min={min} max={max} step={step} aria-label={s.id+' '+name} value={v}
          onPointerDown={e=>{editing.current=false;e.currentTarget.setPointerCapture(e.pointerId)}}
          onLostPointerCapture={()=>{editing.current=false}}
          onChange={e=>{update(i,e.currentTarget.valueAsNumber,!editing.current);editing.current=e.currentTarget.matches(':active')}}/>
      </label>;
    })}
    {kind==='joystick'&&<button onClick={()=>change({sense:[0,0,0]})}>Center stick</button>}
    {isProbeKit(kind)&&<>
      <p>Drag either wire to bend the pair. Drag the probe to move it, or the blue board to move the whole kit.</p>
      <button disabled={!point.probeBends} onClick={()=>change({probeBends:undefined})}>Reset cable</button>
      <button disabled={!point.probeOffset} onClick={()=>change({probeOffset:undefined,probeBends:undefined})}>Reset probe position</button>
    </>}
    {kind==='infrared'&&<button disabled={!powered||!reading?.enabled} onClick={()=>change({remotePress:(point.remotePress??0)+1})}>Send NEC signal</button>}
    {kind==='motionImu'&&<p>I²C · 0x68 or 0x69 with AD0 high. Roll and pitch tilt the gravity vector.</p>}
    {kind==='dallas'&&<p>1-Wire · one probe per data pin. Connect a 4.7 kΩ pull-up from DQ to VCC.</p>}
    {kind==='dhtBlue'&&<p>DOUT has an onboard pull-up to VCC.</p>}
    {kind==='dhtWhite'&&<p>Use a pull-up from DATA to VCC. Leave NC open.</p>}
    {kind==='joystick'&&<p>Use INPUT_PULLUP for SW.</p>}
    {avrOnly&&<p>Timed signals and register reads use Arduino Uno, Nano or Mega.</p>}
    {powered&&reading&&(reading.issue?<strong>{reading.issue}</strong>:<>
      {reading.outputs.filter(o=>o.name!=='AD0').map(o=><p key={o.name}>{o.name} · {o.volts.toFixed(2)} V</p>)}
      {reading.detected&&<strong>Active</strong>}
    </>)}
  </section>;
}
