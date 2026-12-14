import { createUno, type UnoSerial } from './uno.ts';

import { emptyDigitalWiring, type DigitalWiring } from './digital.ts';
import {LcdNetwork,type LcdBus} from './lcd.ts';

const network=new LcdNetwork();
const serial:UnoSerial={incoming:[],outgoing:[],listening:false};
const decoder=new TextDecoder();
const inputs={wiring:emptyDigitalWiring,serial};
self.onmessage = ({data}:MessageEvent<{hex?:string;bus?:LcdBus;wiring?:DigitalWiring;command?:string}>)=>{
  if(data.command && serial.listening) serial.incoming.push(...new TextEncoder().encode(data.command));
  if(data.bus) network.update(data.bus);
  if(data.wiring) inputs.wiring=data.wiring;
  if(!data.hex) return;
  const pins={driven:0,tones:{},servoPulseUs:{} as Record<number,number>,pwm:{} as Record<number,number>};
  const runFor = createUno(data.hex,pins,network,inputs);
  let last = performance.now();
  let previous = -1;
  let ms = 0;
  let lastSent = 0;
  // Cap catch-up work after suspension, and keep CPU emulation off the editor thread.
  setInterval(() => {
    const now = performance.now();
    const delta = Math.min(now - last, 32);
    ms += delta;
    const outputs = runFor(delta);
    last = now;
    const animated=Object.keys(pins.tones).length || Object.keys(pins.servoPulseUs).length || Object.keys(pins.pwm).length;
    if (outputs !== previous || ms - lastSent >= (animated?32:100)) {
      const text=serial.outgoing.length?decoder.decode(Uint8Array.from(serial.outgoing),{stream:true}):'';
      serial.outgoing.length=0;
      self.postMessage({ outputs, ms, driven:pins.driven,servoPulseUs:pins.servoPulseUs,pwm:pins.pwm,tones:pins.tones,lcd:network.frames(),
        text,listening:serial.listening,queued:serial.incoming.length });
      lastSent = ms;
      previous = outputs;
    }
  }, 12);
};
