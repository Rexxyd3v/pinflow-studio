// TI PDIP-14 and PDIP-16, top view. Pin numbers run counterclockwise from the notch.
// Pin maps from the manufacturer's terminal tables, linked in docs/logic-ics.md.
export type LogicOp='AND'|'OR'|'XOR'|'NAND'|'NOR'|'XNOR'|'NOT';
export type LogicLevel=0|1|'X'|'Z';
type Operation=LogicOp|'D flip-flop'|'Decade counter';
type Options={cd?:boolean;openDrain?:boolean;pinout?:string;schmitt?:boolean;converter?:boolean};
function chip(op:Operation,rows:number[][],options:Options={}){
  const {cd=false,openDrain=false,schmitt=false,converter=false}=options;
  const labels=options.pinout?.split(' ');
  const names=labels?['',...labels]:Array<string>(15).fill('NC');
  const count=names.length-1,ground=count/2,supply=converter?1:count;
  names[supply]=cd&&!converter?'VDD':'VCC';
  names[ground]=cd?'VSS':'GND';
  const gates=rows.map(([out,...inputs],i)=>{
    const prefix=rows.length===1?'':String(i+1);
    if(!labels){
      names[out]=cd?(inputs.length===1?'GHIJKL':'JKLM')[i]:prefix+'Y';
      inputs.forEach((pin,j)=>names[pin]=cd?'ABCDEFGHI'[i*inputs.length+j]:prefix+'ABCDEFGH'[j]);
    }
    return {inputs,out};
  });
  // Socket order starts at pin 1 and ends at the diagonally opposite leg.
  const leads=Array.from({length:count},(_,i)=>i<ground?i+1:count+ground-i);
  const inputs=[...new Set(gates.flatMap(g=>g.inputs))];
  const sequential=op==='D flip-flop'||op==='Decade counter';
  const description=sequential?(op==='D flip-flop'?'Dual '+op:op):
    (schmitt?'Schmitt ':'')+(gates[0].inputs.length>2?gates[0].inputs.length+'-input ':'')+op;
  return {names,op,gates,inputs,count,ground,supply,leads,openDrain,cd,schmitt,converter,sequential,description,
    min:cd?3:2,max:cd?18:6};
}

// Each row starts with Y followed by A, B, ... in the order on the datasheet.
const quad=[[3,1,2],[6,4,5],[8,9,10],[11,12,13]];
const triple=[[12,1,2,13],[6,3,4,5],[8,9,10,11]];
const dual=[[6,1,2,4,5],[8,9,10,12,13]];
const hcChips={
  sn74hc00n:chip('NAND',quad),
  sn74hc02n:chip('NOR',[[1,2,3],[4,5,6],[10,8,9],[13,11,12]]),
  sn74hc04n:chip('NOT',[[2,1],[4,3],[6,5],[8,9],[10,11],[12,13]]),
  sn74hc08n:chip('AND',quad),
  sn74hc10n:chip('NAND',triple),
  sn74hc11n:chip('AND',triple),
  sn74hc20n:chip('NAND',dual),
  sn74hc21n:chip('AND',dual),
  sn74hc27n:chip('NOR',triple),
  cd74hc30e:chip('NAND',[[8,1,2,3,4,5,6,11,12]]),
  sn74hc32n:chip('OR',quad),
  sn74hc86n:chip('XOR',quad),
  sn74hc266n:chip('XNOR',[[3,1,2],[4,5,6],[10,8,9],[11,12,13]],{openDrain:true}),
};

// The CD4000 variants have a different pin arrangement from equivalent 74HCs.
const cd={cd:true};
const cdQuad=[[3,1,2],[4,5,6],[10,8,9],[11,12,13]];
const cdDual=[[1,2,3,4,5],[13,9,10,11,12]];
const decoded=[3,2,4,7,10,1,5,6,9,11];
const cdChips={
  cd4001be:chip('NOR',cdQuad,cd),
  cd4002be:chip('NOR',cdDual,cd),
  cd4011be:chip('NAND',cdQuad,cd),
  cd4012be:chip('NAND',cdDual,cd),
  cd4013be:chip('D flip-flop',[[1,3,4,5,6],[2,3,4,5,6],[13,11,10,9,8],[12,11,10,9,8]],
    {...cd,pinout:'Q1 /Q1 CLK1 RST1 D1 SET1 VSS SET2 D2 RST2 CLK2 /Q2 Q2 VDD'}),
  cd4017be:chip('Decade counter',[...decoded,12].map(out=>[out,14,13,15]),
    {...cd,pinout:'Q5 Q1 Q0 Q2 Q6 Q7 Q3 VSS Q8 Q4 Q9 CO INH CLK RST VDD'}),
  cd4030be:chip('XOR',cdQuad,cd),
  cd4049ube:chip('NOT',[[2,3],[4,5],[6,7],[10,9],[12,11],[15,14]],
    {...cd,converter:true,pinout:'VCC G A H B I C VSS D J E K NC F L NC'}),
  cd4069ube:chip('NOT',[[2,1],[4,3],[6,5],[8,9],[10,11],[12,13]],cd),
  cd4070be:chip('XOR',cdQuad,cd),
  cd4071be:chip('OR',cdQuad,cd),
  cd4072be:chip('OR',cdDual,cd),
  cd4073be:chip('AND',[[9,1,2,8],[6,3,4,5],[10,13,12,11]],cd),
  cd4081be:chip('AND',cdQuad,cd),
  cd4077be:chip('XNOR',cdQuad,cd),
  cd4093be:chip('NAND',cdQuad,{...cd,schmitt:true}),
};
export const logicChips={...hcChips,...cdChips};
export type LogicKind=keyof typeof logicChips;
export const hcKinds=Object.keys(hcChips) as (keyof typeof hcChips)[];
export const cdKinds=Object.keys(cdChips) as (keyof typeof cdChips)[];
export const logicKinds=[...hcKinds,...cdKinds];
export const isLogic=(kind:string):kind is LogicKind=>Object.hasOwn(logicChips,kind);
export function logicMap<T>(fn:(kind:LogicKind)=>T){
  return Object.fromEntries(logicKinds.map(k=>[k,fn(k)])) as Record<LogicKind,T>;
}
export const partNumber=(kind:LogicKind)=> (logicChips[kind].cd?kind.replace(/u?be$/,''):kind.slice(2,-1)).toUpperCase();
export const logicId=(kind:LogicKind,n:number)=>kind.toUpperCase()+' '+n+' '+logicChips[kind].names[n];
// PinFlow's E–F trench spans four pitches. Only the formed legs spread.
export function logicPattern(kind:LogicKind,perf:boolean){
  const {leads,ground:row}=logicChips[kind];
  return leads.map((_,i)=>[i%row,i<row?0:perf?-3:-4]);
}

// A controlling input dominates an indeterminate partner on AND/OR gates.
// Z means the open-drain transistor is off. The external network sets the voltage.
export function evaluateGate(kind:LogicKind,v:LogicLevel[]):LogicLevel{
  const {op,openDrain}=logicChips[kind];
  const unknown=v.some(x=>x!==0&&x!==1);
  let high:boolean;
  switch(op){
    case 'AND':case 'NAND':
      if(unknown&&!v.includes(0))return 'X';
      high=!v.includes(0);break;
    case 'OR':case 'NOR':
      if(unknown&&!v.includes(1))return 'X';
      high=v.includes(1);break;
    case 'Decade counter':case 'D flip-flop':throw Error('Sequential outputs require a clock sample');
    default:
      if(unknown)return 'X';
      high=v.filter(x=>x===1).length%2===1;
  }
  if(['NOT','NAND','NOR','XNOR'].includes(op))high=!high;
  return high?(openDrain?'Z':1):0;
}

type Memory=Readonly<Record<string,number>>;

// Nominal CD4093B thresholds for a switching input. Values in between retain
// the last valid level. A disconnected input is still indeterminate.
export function schmittInput(v:number,supply:number,last:number|undefined):LogicLevel{
  const rising=supply<=5 ? .58*supply : 2.9+(supply-5)*.59;
  const falling=supply<=5 ? .38*supply : 1.9+(supply-5)*.39;
  return v>=rising?1:v<=falling?0:last===0||last===1?last:'X';
}

// Drive from the previously latched state while the DC circuit settles. Propose
// updates separately, so feedback (e.g. /Q wired to D) is sampled only once.
export function clockedLogic(kind:LogicKind,key:string,pins:LogicLevel[],previous:Memory,next:Record<string,number>){
  const drive:LogicLevel[]=[];
  let changed=false;
  function rising(name:string,clock:LogicLevel){
    next[name]=typeof clock==='number'?clock:-1;
    return previous[name]===0&&clock===1;
  }
  if(kind==='cd4013be'){
    for(const [q,inv,clk,rst,d,set] of [[1,2,3,4,5,6],[13,12,11,10,9,8]]){
      const id=key+':Q'+q,old=previous[id]??0;
      // Both asynchronous controls high force Q and /Q high. Simultaneous
      // release has no defined final state until the next valid input.
      drive[q]=old===-1?'X':old===0?0:1;
      drive[inv]=old===-1?'X':old===1?0:1;
      const edge=rising(id+':clk',pins[clk]);
      const value=pins[set]==='X'||pins[rst]==='X'?-1:
        pins[set]===1?(pins[rst]===1?2:1):pins[rst]===1?0:
        edge?(pins[d]===1?1:pins[d]===0?0:-1):old===2?-1:old;
      next[id]=value;
      changed ||= old!==value;
    }
  }else if(kind==='cd4017be'){
    const id=key+':count',old=previous[id]??0;
    decoded.forEach((n,i)=>drive[n]=old<0?'X':old===i?1:0);
    drive[12]=old<0?'X':old<5?1:0;
    // A falling inhibit is also a clock edge while CLK is held high.
    const clock=pins[14]===0||pins[13]===1?0:pins[14]===1&&pins[13]===0?1:'X';
    const edge=rising(id+':clk',clock);
    const value=pins[15]===1?0:pins[15]!==0?-1:edge&&old>=0?(old+1)%10:old;
    next[id]=value;
    changed=old!==value;
  }
  return {drive,changed};
}
