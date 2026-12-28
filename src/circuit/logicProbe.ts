import {isLogic,logicChips,logicId} from '../electronics/logicIC.ts';
import {kindOf,net,pin,type Layout} from './bench.ts';

// Only show a compact live reading when the output can be identified
// unambiguously. The inspector still shows every pin on larger circuits.
export function singleGateProbe(layout:Layout,selected:string){
  const visible=Object.keys(layout.parts).filter(k=>!layout.parts[k].hidden);
  const chips=visible.filter(k=>isLogic(kindOf(k)));
  const key=chips.includes(selected)?selected:chips.length===1?chips[0]:undefined;
  if(!key)return;
  const kind=kindOf(key);
  if(!isLogic(kind))return;
  const chip=logicChips[kind];
  if(chip.sequential)return;
  const used=new Set(layout.wires.flatMap(w=>[net(w.a),net(w.b)]));
  for(const id of visible)if(id!==key){
    for(const hole of layout.parts[id].holes??[])used.add(net(hole));
  }
  const wired=chip.gates.filter(({out})=>{
    const hole=layout.parts[key].holes?.[chip.leads.indexOf(out)];
    return used.has(hole?net(hole):pin(key,logicId(kind,out)));
  });
  if(wired.length===1)return {key,chip,gate:wired[0]};
}
