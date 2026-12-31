import {Droplets} from 'lucide-react';
import {kindOf,tankCapacity,type Layout} from './bench';
import type {PowerReading} from '../electronics/powerParts';
import {availablePumps,connectHose,pumpState,seatPump,waterParts} from './irrigation';
import {tankWater,waterTargets,wetness} from './water';
import {waterLabel} from './WaterControls';

export function IrrigationControls({layout,id,devices,commit}:{
  layout:Layout;id:string;devices:PowerReading[];commit:(next:Layout|undefined)=>void;
}){
  const p=layout.parts[id],kind=kindOf(id);
  const pumps=waterParts(layout,'waterPump');
  const pump=kind==='waterPump'?id:kind==='waterHose'?p.pumpId:pumps.find(k=>layout.parts[k].support===id);
  const state=pump&&pumpState(layout,pump,devices.find(d=>d.key===pump));
  const level=tankWater(p);
  const fill=(waterMl:number)=>commit({...layout,parts:{...layout.parts,[id]:{...p,waterMl}}});
  return <section className="water-controls">
    {kind==='waterTank'&&<>
      <div className="water-heading"><strong>Reservoir</strong><output>{level} / {tankCapacity} mL</output></div>
      <meter min={0} max={tankCapacity} value={level} aria-label="Tank water level"/>
      <div className="water-actions">
        <button disabled={level===tankCapacity} onClick={()=>fill(tankCapacity)}><Droplets/>Refill</button>
        <button disabled={!level} onClick={()=>fill(0)}>Drain</button>
      </div>
      <p>{pump?waterLabel(pump)+' inside':'Drop a 5–12 V pump into the tank. Use the water bottle to top it up.'}</p>
    </>}
    {kind==='waterPump'&&<>
      <label>Tank
        <select value={p.support&&kindOf(p.support)==='waterTank'?p.support:''}
          onChange={e=>commit(seatPump(layout,id,e.target.value||undefined))}>
          <option value="">Outside</option>
          {waterParts(layout,'waterTank').map(t=><option key={t} value={t}
            disabled={pumps.some(k=>k!==id&&layout.parts[k].support===t)}>
            {waterLabel(t)} · {tankWater(layout.parts[t])} mL</option>)}
        </select>
      </label>
      <p>5–12 V DC · Simulated flow 120–240 L/h. Connect red to + and black to −. Without a hose, water returns to the tank.</p>
    </>}
    {kind==='waterHose'&&<>
      <label>Inlet
        <select value={p.pumpId??''} onChange={e=>commit(connectHose(layout,id,e.target.value||undefined,p.outletId))}>
          <option value="">Free end</option>
          {availablePumps(layout,id).map(k=><option key={k} value={k}>{waterLabel(k)}</option>)}
        </select>
      </label>
      <label>Outlet
        <select value={p.outletId??''} onChange={e=>commit(connectHose(layout,id,p.pumpId,e.target.value||undefined))}>
          <option value="">Free end · Mat</option>
          {waterTargets(layout).map(k=><option key={k} value={k}>{waterLabel(k)} · {wetness(layout,k)}%</option>)}
        </select>
      </label>
      <label>Simulated leak · {p.leakPercent??0}%
        <input type="range" min="0" max="100" step="5" value={p.leakPercent??0} onChange={e=>commit({...layout,parts:{...layout.parts,[id]:{...p,leakPercent:e.target.valueAsNumber}}})}/>
      </label>
      <p>Leakage spills onto the mat. Excess water overflows the target.</p>
    </>}
    {state&&<>
      <div className="water-heading"><strong>Simulated flow</strong><output>{state.flow.toFixed(1)} L/h</output></div>
      {kind==='waterHose'&&!!p.leakPercent&&<p>Delivered · {(state.flow*(1-p.leakPercent/100)).toFixed(1)} L/h</p>}
      <p>{state.status}{state.target?' · '+waterLabel(state.target)+' '+wetness(layout,state.target)+'%':''}</p>
    </>}
  </section>;
}
