import {openCard} from './sdSpi.ts';
import type {PlayerLink,PlayerEvent} from './dfSerial.ts';
import type {SpiCommand,SpiPort} from './spi.ts';
import type {AvrWire} from './avrWire.ts';
import type {WireCommand} from './i2c.ts';
import { createUno, type UnoSerial } from './uno.ts';

import { emptyDigitalWiring, type DigitalWiring } from './digital.ts';
import {LcdNetwork,type LcdBus} from './lcd.ts';

const network=new LcdNetwork();
const serial:UnoSerial={incoming:[],outgoing:[],listening:false};
const usb:number[]=[];
const decoder=new TextDecoder();
const wire:AvrWire={targets:[],send:event=>self.postMessage({wire:event})};
const spi:SpiPort={send:event=>self.postMessage({spi:event})};
const inputs={players:[] as PlayerLink[],player:(player:PlayerEvent)=>self.postMessage({player}),
  finish:undefined as ((key:string,index:number)=>void)|undefined,wiring:emptyDigitalWiring,serial,wire,spi};
let mounted: [number,string][]=[];
const volumes=new Map<number,string>();
let media: SpiPort['cards'];
function updateCards(){
  if(media)spi.cards=new Map([...media].filter(([cs])=>mounted.some(([n,id])=>cs===n&&volumes.get(n)===id)));
}
self.onmessage = async ({data}:MessageEvent<{cards?:[number,string][];players?:PlayerLink[];ended?:{key:string;index:number};spi?:SpiCommand;wire?:WireCommand;targets?:number[];hex?:string;bus?:LcdBus;wiring?:DigitalWiring;bytes?:Uint8Array;usb?:Uint8Array;command?:string}>)=>{
  if(data.players)inputs.players=data.players;
  if(data.ended)inputs.finish?.(data.ended.key,data.ended.index);
  if(data.spi)spi.receive?.(data.spi);
  if(data.targets)wire.targets=data.targets;
  if(data.wire)wire.receive?.(data.wire);
  if(data.usb && serial.listening && usb.length+data.usb.length<=4096) usb.push(...data.usb);
  if(data.bytes && serial.listening && serial.incoming.length+data.bytes.length<=4096) serial.incoming.push(...data.bytes);
  if(data.command && serial.listening) serial.incoming.push(...new TextEncoder().encode(data.command));
  if(data.bus) network.update(data.bus);
  if(data.wiring) inputs.wiring=data.wiring;
  if(data.cards){
    mounted=data.cards;
    updateCards();
  }
  if(!data.hex) return;
  if(data.cards?.length){
    try{
      for(const [cs,id] of data.cards)volumes.set(cs,id);
      media=new Map(await Promise.all(data.cards.map(async ([cs,id])=>[cs,await openCard(id,save=>self.postMessage({save}))] as const)));
      updateCards();
    }catch{throw Error('Unable to mount the microSD image. Check local card storage.');}
  }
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
        spi.receive=undefined;spi.send({target:null});
        wire.receive=undefined;wire.send({address:0});
        usb.length=serial.incoming.length=serial.outgoing.length=0;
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
    // The webview batches multiple writes into one poll. Feed USB in small
    // packets so the 64-byte AVR receive buffer can drain between bursts.
    // Board-to-board UART traffic still runs at the full configured baud.
    if(usb.length && !serial.incoming.length)serial.incoming.push(...usb.splice(0,32));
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
        text,bytes,baud:serial.baud,listening:serial.listening,queued:serial.incoming.length+usb.length });
      lastSent = ms;
      previous = outputs;
    }
  }, 12);
};
