export type StripKind='maleHeader'|'femaleHeader';
export const isStrip=(kind:string):kind is StripKind=>kind==='maleHeader'||kind==='femaleHeader';
export const pitch=2.54;
export const stripPattern=Array.from({length:40},(_,i)=>[i,0]);
export const stripPin=(kind:StripKind,index:number)=>(kind==='maleHeader'?'HDR-M ':'HDR-F ')+(index+1);
export const stripX=(index:number,count=40)=>(index-(count-1)/2)*pitch;
export const stripBase=(mounted:boolean)=>mounted?8:3;
export const stripTop=(kind:StripKind)=>kind==='maleHeader'?8.54:8.5;
