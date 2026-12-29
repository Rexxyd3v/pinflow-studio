import type { solveDC } from './dc.ts';

type Circuit=ReturnType<typeof solveDC>;
export type Tones=Record<number,{hz:number;duty:number}>;

// Nominal MB1295-23S5P indicator and EMH1046 transducer. The coil
// resistance models DC loading. AC response and loudness are approximate.
export function buzzerStates(result:Circuit,running:boolean,tones:Tones,phase:(pin:number,high:boolean)=>Circuit) {
  return result.buzzers.map((device,index)=>{
    const {key,speaker,active,bypassed,pins}=device;
    const changing=pins.filter(pin=>tones[pin]);
    const pin=changing[0];
    let volts=running?device.volts:0;
    let ma=running?device.ma:0;
    let issue='',hz=0,level=0;
    if(!running) issue='Off';
    else if(result.solverFault) issue='Supply fault';
    else if(device.rms)issue=''; // Audio comes from the decoded media.
    else if(bypassed) issue='Both leads on the same net';
    else if(changing.length>1) issue='Multiple changing signals';
    else if(pin!==undefined) {
      const hi=phase(pin,true),lo=phase(pin,false);
      const a=hi.buzzers[index],b=lo.buzzers[index];
      volts=Math.abs(a.volts-b.volts);
      ma=Math.max(a.ma,b.ma);
      if(hi.solverFault || lo.solverFault) issue='Supply fault';
      else if(volts<.01) issue='No signal across leads';
      else if(active) issue='Use steady DC';
      else if(speaker){
        const wave=tones[pin];
        hz=wave.hz;
        level=Math.min(1,volts/.35)*Math.sin(Math.PI*wave.duty);
        if(hz<20||hz>20000){level=0;issue='Outside audible range';}
        else if(pins.length&&ma>20)issue='High load - limit drive current';
      }
      else {
        const wave=tones[pin];
        hz=wave.hz;
        // The square wave fundamental peaks at 50% duty. Use a broad
        // resonance around 2048 Hz without changing the requested pitch.
        level=Math.min(1,volts/1.5)*Math.sin(Math.PI*wave.duty)*
          (.35+.65/(1+((hz-2048)/800)**2));
        if(volts>2.5) issue='Above 2.5 Vpp · Reduce drive';
        else if(volts<1.25) issue='Weak drive';
      }
    } else if(Math.abs(volts)<.01) issue='No voltage across leads';
    else if(!active) issue='Steady DC · Use tone()';
    else if(volts<0) issue='Reversed polarity';
    else if(volts<4) issue='Low supply · Needs 4–7 V';
    else if(volts>7) issue='Overvoltage';
    else {hz=2300;level=Math.min(1,volts/5);}
    return {rms:device.rms,watts:device.watts,impedance:device.impedance,key,speaker,active,volts,ma,issue,hz,level,ac:pin!==undefined,overload:pins.length>0 && ma>20.01};
  });
}
