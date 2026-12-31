import type {Project} from './projects.ts';

export function versionDiff(saved:Project,current:Project){
  function files(p:Project){
    const result=new Map<string,string>();
    function add(key:string,s:Pick<Project,'code'|'folder'>){
      result.set(key+'/'+(s.folder?.main??'sketch.ino'),s.code??'');
      for(const [path,body] of Object.entries(s.folder?.files??{}))result.set(key+'/'+path,body);
    }
    for(const [k,s] of Object.entries(p.sketches??{}))add(k,s);
    add(p.activePart??p.board,p);
    return result;
  }
  const a=files(saved),b=files(current);
  const edits=[...new Set([...a.keys(),...b.keys()])].flatMap(path=>{
    if(a.get(path)===b.get(path))return [];
    const left=(a.get(path)??'').split('\n'),right=(b.get(path)??'').split('\n');
    let i=0;
    while(i<left.length&&left[i]===right[i])i++;
    return [{path,line:i+1,before:left.slice(i,i+3).join('\n'),after:right.slice(i,i+3).join('\n')}];
  });
  const parts=(p:Project)=>Object.entries(p.circuit?.parts??{}).filter(([,v])=>!v.hidden);
  const left=new Map(parts(saved)),right=new Map(parts(current));
  const changes=[...new Set([...left.keys(),...right.keys()])].flatMap(key=>{
    if(JSON.stringify(left.get(key))===JSON.stringify(right.get(key)))return [];
    return [(left.has(key)?right.has(key)?'Changed ':'Removed ':'Added ')+key];
  });
  const counts=(p:Project)=>[parts(p).length,p.circuit?.wires.length??0,files(p).size];
  const old=counts(saved),now=counts(current);
  return {edits,changes,counts:['Parts','Wires','Files'].map((name,i)=>({name,old:old[i],now:now[i]})),
    wiring:JSON.stringify(saved.circuit?.wires)!==JSON.stringify(current.circuit?.wires),
    blocks:JSON.stringify(saved.workspace)!==JSON.stringify(current.workspace)};
}
