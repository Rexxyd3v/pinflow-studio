import {kindOf,pin,sockets,type Layout} from './bench.ts';
import {perfKind,perfSpecs,padId,padName} from './perfboard.ts';

type Lead={index:number,pad:string,terminal:string};
type Mount={key:string,name:string,leads:Lead[],color:string};
const accents=['#ffc658','#70dfff','#fa9dc9','#bcf092','#ccb4ff','#ffa489'];

// The mount routine stores contacts in the header/lead template's order.
// Use those IDs, never screen order, even on rotated or duplicated boards.
export function solderGuide(layout:Layout,board:string){
  const spec=perfSpecs[perfKind(board)!];
  const pads=new Map(Array.from({length:spec.rows*spec.columns},(_,i)=>[padId(board,i),i]));
  const mounts:Mount[]=[];
  const at=new Map<number,{mount:Mount,lead:Lead}>();
  function add(key:string,name:string,leads:Lead[],color=accents[mounts.length%accents.length]){
    const mount={key,name,leads,color};
    mounts.push(mount);
    for(const lead of leads)at.set(lead.index,{mount,lead});
  }
  for(const [key,p] of Object.entries(layout.parts)){
    if(p.hidden||!p.holes||!pads.has(p.holes[0]))continue;
    const contacts=sockets.filter(s=>s.part===kindOf(key));
    const name=pin(key,contacts[0].id).split(' ')[0];
    add(key,name,p.holes.map((id,i)=>{
      const index=pads.get(id)!;
      return {index,pad:padName(spec,index),terminal:contacts[i].id.split(' ').slice(1).join(' ')};
    }));
  }
  layout.wires.forEach(({a,b},i)=>{
    for(const [id,to] of [[a,b],[b,a]]){
      const index=pads.get(id);
      if(index!==undefined)add('wire-'+i+'-'+index,'J'+(i+1),[{index,pad:padName(spec,index),terminal:to}]);
    }
  });
  return {mounts,at};
}
