// RMS voltage, current and real power normalised to a 1 V bridge supply.
export type AudioLoad={dacDisabled?:boolean;dac?:{L:number;R:number};playing?:boolean;rms:number;amps:number;watts:number};
export const silence:AudioLoad={rms:0,amps:0,watts:0};

export function coilResistance(nominal:number,temp:number){
  return .9*nominal*(1+.00393*(temp-25));
}

// Representative 5 V bridge. Reference loads are normalized to one volt.
// Fold back current above 100 °C and keep the DC supply and cone model
// on the same power budget. Clipping is an RMS estimate.
export function bridgeLoad(signal:AudioLoad,temperature:number){
  const headroom=Math.max(0,Math.min(1,(150-temperature)/50));
  const gain=Math.min(1,.7/Math.max(signal.rms,1e-9),.16*headroom/Math.max(signal.amps,1e-9),
    Math.sqrt(.12/Math.max(signal.watts,1e-9)));
  return {...signal,rms:signal.rms*gain,amps:signal.amps*gain,watts:signal.watts*gain*gain};
}

// Representative miniature 8 Ω driver. Coil R + L in series with the
// electrical equivalent of a damped cone resonance. No measured part data.
export function speakerLoad(rms:number,spectrum:Float32Array,hzPerBin:number,temperature=25,nominalOhms=8):AudioLoad{
  if(!rms)return silence;
  let energy=0,voltage2=0,current2=0,power=0;
  const ratio=nominalOhms/8;
  const coil=coilResistance(nominalOhms,temperature);
  for(let i=1;i<spectrum.length;i++){
    const f=i*hzPerBin;
    if(f>20000)break;
    if(f<20||spectrum[i]<-100)continue;
    const weight=10**(spectrum[i]/10);
    const x=2.4*(f/300-300/f);
    const motional=18*ratio/(1+x*x);
    const re=coil+motional,im=2*Math.PI*f*.0001*ratio-motional*x;
    const current=weight/((re+.35)**2+im*im); // bridge output resistance
    energy+=weight;
    voltage2+=current*(re*re+im*im);
    current2+=current;
    power+=current*re;
  }
  if(!energy)return silence;
  const scale=Math.min(1,rms)**2/energy;
  return {rms:Math.sqrt(voltage2*scale),amps:Math.sqrt(current2*scale),watts:power*scale};
}
