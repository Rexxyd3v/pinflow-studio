import {useState} from 'react';
import {Droplets,RotateCcw} from 'lucide-react';
import {bottleCapacity,kindOf,type Layout} from './bench';
import {waterLeft,waterTargets,wetness,pourWater} from './water';
import './water.css';

export function waterLabel(id:string){
  const kind=kindOf(id);
  const label=kind==='waterTank'?'Tank':kind==='waterPump'?'Pump':kind==='waterHose'?'Hose':kind==='basil'?'Potted basil':kind==='rainPlate'?'FC-37 plate':'FC-28 fork';
  return label+(kind===id?'':' #'+id.slice(kind.length));
}

export function WaterControls({layout,source,dose,setDose,refill,pour}:{
  layout:Layout;source:string;dose:number;setDose:(n:number)=>void;
  refill:()=>void;pour:(id:string)=>void;
}){
  const [chosen,choose]=useState('');
  const targets=[...waterTargets(layout),'mat'];
  const target=targets.includes(chosen)?chosen:targets[0];
  const ml=waterLeft(layout.parts[source]);
  const preview=pourWater(layout,source,target,dose);
  const drained=preview&&kindOf(target)==='basil'?
    (preview.next.parts[target].saucerMl??0)-(layout.parts[target].saucerMl??0):0;
  return <section className="water-controls">
    <div className="water-heading"><strong>Water</strong><output>{ml} / {bottleCapacity} mL</output></div>
    <meter min={0} max={bottleCapacity} value={ml} aria-label="Water remaining"/>
    <label>Pour amount
      <select value={dose} onChange={e=>setDose(Number(e.target.value))}>
        {[1,5,10,25,50,100].map(n=><option value={n} key={n}>{n} mL</option>)}
      </select>
    </label>
    {target&&<label>Target
      <select value={target} onChange={e=>choose(e.target.value)}>
        {targets.map(id=><option key={id} value={id}>{id==='mat'?'Mat under nozzle':waterLabel(id)+' · '+wetness(layout,id)+'%'}</option>)}
      </select>
    </label>}
    <div className="water-actions">
      <button disabled={!preview} onClick={()=>pour(target)}><Droplets/>
        {preview?'Pour '+preview.ml+' mL':!ml?'Empty':'Pour'}
      </button>
      <button disabled={ml===bottleCapacity} onClick={refill}><RotateCcw/>Refill</button>
    </div>
    <p>{drained>0&&drained+' mL will collect in the saucer. '}
      {preview?.spill?preview.spill+' mL will spill onto the mat.':!drained&&'Drag the bottle onto a tank, soil, fork or rain plate.'}</p>
  </section>;
}
