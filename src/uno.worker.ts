import { createUno, type UnoSerial } from './uno.ts';

import { emptyDigitalWiring, type DigitalWiring } from './digital.ts';
import {LcdNetwork,type LcdBus} from './lcd.ts';

const network=new LcdNetwork();
const serial:UnoSerial={incoming:[],outgoing:[],listening:false};
const decoder=new TextDecoder();
const inputs={wiring:emptyDigitalWiring,serial};
self.onmessage = ({data}:MessageEvent<{hex?:string;bus?:LcdBus;wiring?:DigitalWiring;bytes?:Uint8Array;command?:string}>)=>{
  if(data.bytes && serial.listening && serial.incoming.length+data.bytes.length<=4096) serial.incoming.push(...data.bytes);
  if(data.command && serial.listening) serial.incoming.push(...new TextEncoder().encode(data.command));
  if(data.bus) network.update(data.bus);
  if(data.wiring) inputs.wiring=data.wiring;
  if(!data.hex) return;
  const pins={driven:0,pullups:0,tones:{},servoPulseUs:{} as Record<number,number>,pwm:{} as Record<number,number>};
  const hex=data.hex;
  let runFor = createUno(hex,pins,network,inputs);
  let reset=false;
  let last = performance.now();
  let previous = -1;
  let ms = 0;
  let lastSent = 0;
  // Cap catch-up work after suspension, and keep CPU emulation off the editor thread.
  setInterval(() => {
    const now = performance.now();
    const delta = Math.min(now - last, 32);
    if(inputs.wiring.reset) {
      if(!reset) {
        serial.incoming.length=serial.outgoing.length=0;
        serial.listening=false;
        self.postMessage({outputs:0,driven:0,pullups:0,ms:0,text:'',lcd:network.frames()});
      }
      reset=true;
      last=now;
      return;
    }
    if(reset) {
      runFor=createUno(hex,pins,network,inputs);
      reset=false;ms=lastSent=0;previous=-1;
    }
    ms += delta;
    const before=serial.incoming.length;
    const outputs = runFor(delta);
    const rx=before>serial.incoming.length;
    last = now;
    const animated=Object.keys(pins.tones).length || Object.keys(pins.servoPulseUs).length || Object.keys(pins.pwm).length;
    if (outputs !== previous || rx || ms - lastSent >= (animated?32:100)) {
      const bytes=Uint8Array.from(serial.outgoing);
      const text=bytes.length?decoder.decode(bytes,{stream:true}):'';
      serial.outgoing.length=0;
      self.postMessage({ outputs, ms,tx:!!text,rx, driven:pins.driven,pullups:pins.pullups,servoPulseUs:pins.servoPulseUs,pwm:pins.pwm,tones:pins.tones,lcd:network.frames(),
        text,bytes,baud:serial.baud,listening:serial.listening,queued:serial.incoming.length });
      lastSent = ms;
      previous = outputs;
    }
  }, 12);
};
