// Nominal low-frequency models. Limits are per device, with free-air thermal
// estimates. Gain, threshold and on resistance vary between individual parts.
export type TransistorSettings={gain?:number;threshold?:number;onResistance?:number};
const bc={package:'TO-92',pins:['C','B','E'],gain:290,gainRange:[110,800],vbe:.64,rb:18,sat:.08,
  ohms:1.5,volts:45,amps:.1,thermal:250,tau:9} as const;
export const transistorTypes={
  bc547npn:{...bc,name:'BC547',type:'NPN'},
  bc557pnp:{...bc,name:'BC557',type:'PNP'},
  t2222can:{name:'2N2222',type:'NPN',package:'TO-18',pins:['E','B','C'],gain:120,gainRange:[35,300],
    vbe:.65,rb:9,sat:.085,ohms:.6,volts:30,amps:.8,thermal:250,tau:11},
  tip120npn:{name:'TIP120',type:'Darlington',package:'TO-220',pins:['B','C','E'],gain:1500,gainRange:[500,5000],
    vbe:1.23,rb:40,sat:.78,ohms:.32,volts:60,amps:5,thermal:62.5,tau:32},
  irfz44n:{name:'IRFZ44N',type:'MOSFET',package:'TO-220',pins:['G','D','S'],
    threshold:3,thresholdRange:[2,4],ohms:.0175,ohmRange:[.01,.05],volts:55,amps:49,thermal:62,tau:32},
  t7000fet:{name:'2N7000',type:'MOSFET',package:'TO-92',pins:['S','G','D'],
    threshold:2.1,thresholdRange:[.8,3],ohms:5,ohmRange:[1,7.5],volts:60,amps:.2,thermal:350,tau:8},
} as const;
export type TransistorKind=keyof typeof transistorTypes;
export type TransistorSpec=typeof transistorTypes[TransistorKind];
export const transistorKinds=Object.keys(transistorTypes) as TransistorKind[];
export const isTransistor=(k:string):k is TransistorKind=>Object.hasOwn(transistorTypes,k);
export function transistorMap<T>(make:(s:TransistorSpec,k:TransistorKind)=>T){
  return Object.fromEntries(transistorKinds.map(k=>[k,make(transistorTypes[k],k)])) as Record<TransistorKind,T>;
}
export function validTransistorSettings(kind:string,p:TransistorSettings){
  if(p.gain===undefined&&p.threshold===undefined&&p.onResistance===undefined)return true;
  if(!isTransistor(kind))return false;
  const spec=transistorTypes[kind];
  const inRange=(n:number|undefined,[low,high]:readonly number[])=>n===undefined||Number.isFinite(n)&&n>=low&&n<=high;
  return spec.type==='MOSFET'
    ? p.gain===undefined&&inRange(p.threshold,spec.thresholdRange)&&inRange(p.onResistance,spec.ohmRange)
    : p.threshold===undefined&&p.onResistance===undefined&&inRange(p.gain,spec.gainRange);
}

// Local linearization of Iout = g * Vout + gm * Vdrive + offset.
// For a BJT, solve the base junction and the dependent current source
// together before testing whether the collector has reached saturation.
export type Region={g:number;gm:number;offset:number;state:'Active'|'Saturated'|'On'};
export function channel(spec:TransistorSpec,p:TransistorSettings,drive:number,v:number,previous?:Region):Region|undefined{
  if(spec.type!=='MOSFET'){
    const gm=(p.gain??spec.gain)/spec.rb;
    // Ignore the solver's weak reference current into unconnected pins.
    if(drive<=spec.vbe+1e-8*spec.rb&&previous?.state!=='Saturated')return;
    if(!previous&&v<=spec.sat+1e-7)return;
    const available=gm*(drive-spec.vbe),demand=(v-spec.sat)/spec.ohms;
    if(previous&&demand<=available+1e-9&&available>0){
      if(previous.state==='Saturated'&&demand< -1e-8)return;
      return {g:1/spec.ohms,gm:0,offset:-spec.sat/spec.ohms,state:'Saturated'};
    }
    return {g:0,gm,offset:-gm*spec.vbe,state:'Active'};
  }
  // Square-law approximation, calibrated to RDS(on) at VGS = 10 V.
  // Source feedback matters: a fixed current source oscillates on followers.
  const threshold=p.threshold??spec.threshold;
  const over=drive-threshold;
  if(over<=0)return;
  const beta=1/((p.onResistance??spec.ohms)*(10-threshold));
  const d=Math.min(over,Math.max(v,0));
  const g=beta*(over-d),gm=beta*d;
  return {g,gm,offset:beta*d*(over-d/2)-gm*drive-g*d,state:'On'};
}
