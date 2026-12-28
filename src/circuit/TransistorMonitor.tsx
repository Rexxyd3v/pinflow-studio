import {useRef} from 'react';
import {transistorTypes,type TransistorKind,type TransistorSettings} from '../electronics/transistors';
import type {solveDC} from '../electronics/dc';

export function TransistorMonitor({kind,point,change,reading:r}:{
  kind:TransistorKind;point:TransistorSettings;change:(patch:TransistorSettings,remember?:boolean)=>void;
  reading?:ReturnType<typeof solveDC>['transistors'][number];
}){
  const spec=transistorTypes[kind],fet=spec.type==='MOSFET';
  const editing=useRef(false);
  function setting(key:keyof TransistorSettings,label:string,value:number,range:readonly number[],step:number,unit:string){
    return <label>{label}<output>{value}{unit}</output>
      <input aria-label={spec.name+' '+label} type="range" min={range[0]} max={range[1]} step={step} value={value}
        onPointerDown={e=>{editing.current=false;e.currentTarget.setPointerCapture(e.pointerId)}}
        onLostPointerCapture={()=>{editing.current=false}}
        onChange={e=>{
          change({[key]:e.currentTarget.valueAsNumber},!editing.current);
          editing.current=e.currentTarget.matches(':active');
        }}/>
    </label>;
  }
  return <section className="lcd-monitor servo-monitor">
    <h2>{spec.package}<small>{spec.volts} V · {spec.amps} A</small></h2>
    <p>{spec.package==='TO-18'?'Tab at emitter':'Marked face, pins down'} · {spec.pins.join(' · ')}</p>
    {fet?<>{setting('threshold','Gate threshold',point.threshold??spec.threshold,spec.thresholdRange,.05,' V')}
      {setting('onResistance','RDS(on) at 10 V',point.onResistance??spec.ohms,spec.ohmRange,spec.ohms<1?.0005:.05,' Ω')}
      <p>At threshold the channel only begins to conduct.</p></>
      :setting('gain','Current gain (hFE)',point.gain??spec.gain,spec.gainRange,1,'')}
    <button onClick={()=>change({gain:undefined,threshold:undefined,onResistance:undefined})}>Restore nominal values</button>
    {r&&<>
      <p>{r.state} · {r.ma.toFixed(2)} mA<br/>
      {fet?'VGS':spec.type==='PNP'?'VEB':'VBE'} {r.drive.toFixed(2)} V · {fet?'VDS':spec.type==='PNP'?'VEC':'VCE'} {r.volts.toFixed(3)} V<br/>
      {(r.watts*1000).toFixed(1)} mW · {r.temperature.toFixed(1)} °C</p>
      {r.issue&&<strong>{r.issue}</strong>}
    </>}
  </section>;
}
