import type {DigitalWiring} from '../electronics/digital.ts';
import type {EspDrive} from './esp/espDrive.ts';
import {avrName,avrPin} from './boardSignals.ts';

// Simulation transport only. Never pass the ESP pin numbers to the 5 V solver
// or to an actual Renesas compile. Leave the console UART and flash alone.
export const r4Pins=[4,5,2,0,12,14,16,17,27,26,25,23,19,18,32,33,15,13,21,22];
export function r4SimulationSource(code:string){
  const source=code.replace(/^[ \t]*#[ \t]*include\s*[<"](?:Arduino_LED_Matrix|WiFiS3)\.h[>"]/gm,'');
  return '#define PINFLOW_R4_PINS '+r4Pins.join(',')+'\n#include "PinFlowR4.h"\n'+source;
}
export function r4Signals(gpio:EspDrive['gpio']){
  let driven=0,outputs=0,pullups=0;
  r4Pins.forEach((pin,n)=>{
    const mode=gpio[pin];
    if(mode==='high'||mode==='low')driven|=1<<n;
    if(mode==='high')outputs|=1<<n;
    if(mode==='up')pullups|=1<<n;
  });
  return {driven,outputs,pullups};
}
export function r4Channels<T>(values:Record<number,T>){
  const out:Record<number,T>={};
  r4Pins.forEach((pin,n)=>{if(values[pin]!==undefined)out[n]=values[pin];});
  return out;
}
export function r4Inputs(key:string,digital:DigitalWiring){
  return r4Pins.map((gpio,n)=>{
    const id=avrPin(key,avrName(key,n));
    const level=digital.nets.find(net=>net.pins.includes(n))?.level;
    const v=n>=14?digital.analog?.[n-14]:undefined;
    return {gpio,id,flash:false,logic:level===undefined?'':level?'HIGH':'LOW',adc:n>=14,
      v:3.3*(v??(level?5:0))/5,issue:''};
  });
}
export function matrixPacket(line:string){
  // r4led| + 24 ASCII hex digits sent on the internal peripheral channel.
  if(!/^radio 72346c65647c(?:3[0-9]|6[1-6]){24}$/.test(line))return;
  return line.slice(18).replace(/../g,p=>String.fromCharCode(parseInt(p,16)));
}
