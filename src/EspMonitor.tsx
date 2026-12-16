import {useState} from 'react';
import {espBoards,type GpioMode} from './espPins';
import type {EspReading} from './espCircuit';
import type {Point} from './bench';

export function EspMonitor({reading:r,point,powered,change,flip,program}:{
  reading:EspReading;point:Point;powered:boolean;change:(patch:Partial<Point>)=>void;flip:()=>void;program:boolean;
}) {
  const [index,select]=useState(()=>r.contacts.findIndex(c=>c.gpio===2));
  const c=r.contacts[index];
  const gpio=c.gpio;
  const mode=gpio===undefined?'':point.gpio?.[gpio]??'';
  const title=espBoards[r.kind].name;
  const status=!powered?'Power off':r.issue || (r.bootLow?'BOOT held':r.volts.toFixed(2)+' V · Enabled');
  return <section className="lcd-monitor servo-monitor esp-monitor" data-device={r.key}>
    <h2>{title} <small>{r.contacts.length} pins</small></h2>
    <strong>{status}</strong>
    <div>
      <button aria-pressed={point.usb!==false} onClick={()=>change({usb:point.usb===false})}>USB {point.usb===false?'off':'on'}</button>
      {!point.holes && <button onClick={flip}>{point.flipped?'Front':'Flip board'}</button>}
    </div>
    <label>Pin
      <select aria-label={r.key+' pin'} value={index} onChange={e=>select(Number(e.target.value))}>
        {r.contacts.map(({id,name,gpio,hole},i)=><option key={id} value={i}>
          {name}{gpio!==undefined?' · GPIO'+gpio:''}{hole?' · '+hole:''}
        </option>)}
      </select>
    </label>
    {gpio!==undefined && !c.inputOnly && !program && <label>Mode
      <select aria-label={r.key+' GPIO mode'} value={mode} onChange={e=>{
        const gpioMap={...point.gpio};
        if(e.target.value) gpioMap[gpio]=e.target.value as GpioMode;
        else delete gpioMap[gpio];
        change({gpio:gpioMap});
      }}>
        <option value="">Input</option><option value="up">Input pull-up</option><option value="down">Input pull-down</option>
        <option value="high">Output HIGH</option><option value="low">Output LOW</option>
      </select>
    </label>}
    {c.flash?<p>Reserved for flash</p>:<>
      {c.inputOnly && <p>Input only · no internal pulls</p>}
      {powered && <p>{c.v===undefined?'Floating':c.v.toFixed(2)+' V'}
        {c.v!==undefined && gpio!==undefined && ' · '+c.logic}
        {c.ma>.01 && ' · '+c.ma.toFixed(1)+' mA'}</p>}
    </>}
    <p>{program?'GPIO sketch': 'Manual GPIO'} · 3.3 V logic</p>
    {c.hole && <p>{c.name} → {c.hole}</p>}
    {c.adc && <p>ADC input</p>}
  </section>;
}
