import {roomInput,type Room} from './room';
import {useRef} from 'react';
import {isProbeKit,scaleRatings,sensors,sensorValues,type SensorOptions,type SensorKind} from '../electronics/sensors';
import type {solveDC} from '../electronics/dc';

export function SensorMonitor({kind,point,reading,change,powered,onTrack,room}:{
  room?:Room;
  onTrack?:boolean;
  kind:SensorKind;point:SensorOptions & {holes?:string[]};reading?:ReturnType<typeof solveDC>['sensorReadings'][number];
  change:(patch:SensorOptions,remember?:boolean)=>void;powered:boolean;
}){
  const s=sensors[kind],values=sensorValues(kind,{...point,waterFilm:undefined}),editing=useRef(false);
  function update(index:number,value:number,remember=true){
    const sense=values.slice();sense[index]=value;change({sense},remember);
  }
  const protocol=kind==='dhtBlue'||kind==='dhtWhite'||kind==='dallas';
  const avrOnly=protocol||kind==='infrared'||kind==='motionImu'||kind==='rotary'||kind==='hxAmp';
  return <section className="lcd-monitor servo-monitor">
    <h2>{s.id}<small>{powered&&reading?reading.volts.toFixed(2)+' V':s.min+' V minimum'}</small></h2>
    <p>{s.pins.map((name,i)=>point.holes?.[i]?name+' → '+point.holes[i]:name).join(' · ')}</p>
    {kind==='loadCell'&&<>
      <label>Capacity <select aria-label="Load cell capacity" value={values[1]} onChange={e=>{
        const kg=Number(e.target.value);
        change({sense:[Math.min(values[0],kg*1000),kg]});
      }}>{scaleRatings.map(kg=><option key={kg} value={kg}>{kg} kg</option>)}</select></label>
      <p>Red E+ · Black E− · White S− · Green S+</p>
      <p>Connect S− and S+ to A− and A+ on the HX711. Rated output 1 mV/V.</p>
      <button onClick={()=>update(0,0)}>Remove weight</button>
    </>}
    {kind==='hxAmp'&&<p>DT → data · SCK → clock · 10 samples/s. Use the HX711 library. Channel A supports gain 128 or 64, B supports 32.</p>}
    {kind==='hxAmp'&&powered&&reading?.enabled&&reading.outputs.length===1&&<strong>Check excitation and the A or B signal pair.</strong>}
    {s.fields.map(({name,min,max,step,unit},i)=>{
      if(kind==='tcrt'&&i===0&&onTrack)return <p key={name}>Track reflectance · {reading?.values[0]??0}%</p>;
      if(kind==='soilProbe'&&point.soilSeat&&i===0)return null;
      if(kind==='rainPlate'&&point.waterFilm!==undefined&&i===0)return <div key={name}>
        <p>Wet surface · {sensorValues(kind,point,room)[0]}% · Simulated</p>
        <button onClick={()=>change({waterFilm:undefined,sense:[0,values[1]]})}>Wipe plate</button>
      </div>;
      const shared=roomInput(kind,i,room);
      if(shared!==undefined)return <p key={name}>{name} · {shared}{unit} · Environment</p>;
      const v=values[i];
      if(kind==='loadCell'){
        if(i===1)return null;
        max=values[1]*1200;
      }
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
    {kind==='rainPlate'&&<p>Adjust weather in Environment. DO goes LOW at the trip point.</p>}
    {kind==='joystick'&&<button onClick={()=>change({sense:[0,0,0]})}>Center stick</button>}
    {kind==='soilProbe'&&<p>AO drops as moisture rises. On Uno R3 and Nano, A0 reads 1023 when dry and 0 when saturated at 5 V.</p>}
    {kind==='soilProbe'&&!point.soilSeat&&<p>Drag the fork onto the soil in a potted basil plant to read its moisture.</p>}
    {isProbeKit(kind)&&<>
      <p>Drag either wire to bend the pair. Drag the probe to move it, or the blue board to move the whole kit.</p>
      <button disabled={!point.probeBends} onClick={()=>change({probeBends:undefined})}>Reset cable</button>
      <button disabled={!point.probeOffset&&!point.soilSeat} onClick={()=>change({probeOffset:undefined,probeBends:undefined})}>{point.soilSeat?'Remove from soil':'Reset probe position'}</button>
    </>}
    {kind==='infrared'&&<button disabled={!powered||!reading?.enabled} onClick={()=>change({remotePress:(point.remotePress??0)+1})}>Send NEC signal</button>}
    {kind==='motionImu'&&<p>I²C · 0x68 or 0x69 with AD0 high. Roll and pitch tilt the gravity vector.</p>}
    {kind==='dallas'&&<p>1-Wire · Probes can share a data pin. Use a 4.7 kΩ pull-up from DQ to VCC.</p>}
    {kind==='dhtBlue'&&!point.holes&&<p>Drop the module on three free breadboard columns to stand it upright.</p>}
    {kind==='dhtBlue'&&<p>DOUT has an onboard pull-up to VCC.</p>}
    {kind==='tcrt'&&<p>Dark surfaces raise AO. DO goes LOW when reflection reaches the trip point.</p>}
    {kind==='dhtWhite'&&<p>Use a pull-up from DATA to VCC. Leave NC open.</p>}
    {kind==='joystick'&&<p>Use INPUT_PULLUP for SW.</p>}
    {avrOnly&&<p>Timed signals and register reads use Arduino Uno, Nano or Mega.</p>}
    {powered&&reading&&(reading.issue?<strong>{reading.issue}</strong>:<>
      {reading.outputs.filter(o=>o.name!=='AD0').map(o=><p key={o.name}>{o.name} · {o.name.includes('Δ')?(o.volts*1000).toFixed(4)+' mV':o.volts.toFixed(2)+' V'}</p>)}
      {reading.detected&&<strong>Active</strong>}
    </>)}
  </section>;
}
