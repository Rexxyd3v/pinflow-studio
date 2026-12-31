import {PinCapture} from '../../electronics/scope.ts';
import {openCard} from '../../storage/sdSpi.ts';
import type {PlayerLink,PlayerEvent} from '../../audio/dfSerial.ts';
import type {SpiCommand,SpiPort} from '../../simulation/spi.ts';
import type {AvrWire} from './avrWire.ts';
import type {WireCommand} from '../../simulation/i2c.ts';
import { createUno, runUsbSlice, type UnoSerial } from './uno.ts';

import { brownoutGuard, emptyDigitalWiring, type DigitalWiring } from '../../electronics/digital.ts';
import {LcdNetwork,type LcdBus} from '../../electronics/lcd.ts';

const network=new LcdNetwork();
const serial:UnoSerial={incoming:[],outgoing:[],listening:false};
const aux:UnoSerial[]=Array.from({length:3},()=>({outgoing:[],incoming:[],listening:false}));
const usb:number[]=[];
const decoder=new TextDecoder();
const wire:AvrWire={targets:[],send:event=>self.postMessage({wire:event})};
const spi:SpiPort={send:event=>self.postMessage({spi:event})};
const capture=new PinCapture();
const inputs={scope:undefined as PinCapture|undefined,mega:false,aux,players:[] as PlayerLink[],player:(player:PlayerEvent)=>self.postMessage({player}),
  finish:undefined as ((key:string,index:number,cmd?:number)=>void)|undefined,wiring:emptyDigitalWiring,serial,wire,spi};
// Only keep images while their physical card is present. A late IndexedDB
// read must never replace the next card inserted at the same CS pin.
const slots=new Map<number,{id:string;ready:Promise<void>}>();
const media:NonNullable<SpiPort['cards']>=new Map();
spi.cards=media;
async function updateCards(cards:[number,string][]){
  const selected=new Map(cards);
  for(const [pin,slot] of slots)if(selected.get(pin)!==slot.id){
    slots.delete(pin);media.delete(pin);
  }
  await Promise.all(cards.map(([pin,id])=>{
    const current=slots.get(pin);
    if(current?.id===id)return current.ready;
    const slot={id,ready:Promise.resolve()};
    slots.set(pin,slot);
    slot.ready=openCard(id,save=>self.postMessage({save})).then(image=>{
      if(slots.get(pin)===slot)media.set(pin,image);
    }).catch(error=>{
      if(slots.get(pin)!==slot)return;
      slots.delete(pin);throw error;
    });
    return slot.ready;
  }));
}
let clocked=false,rate=1,last=0;
let advance:((stepMs?:number)=>void)|undefined;
self.onmessage = async ({data}:MessageEvent<{frameMs?:number;rate?:number;stepMs?:number;scope?:{pin:number;port:MessagePort};mega?:boolean;port?:number;cards?:[number,string][];players?:PlayerLink[];ended?:{key:string;index:number;cmd?:number};spi?:SpiCommand;wire?:WireCommand;targets?:number[];hex?:string;bus?:LcdBus;wiring?:DigitalWiring;bytes?:Uint8Array;usb?:Uint8Array;command?:string}>)=>{
  if(data.rate!==undefined){
    const pausing=!!rate&&!data.rate&&!clocked&&!data.hex;
    rate=data.rate;
    last=performance.now();
    // Publish the precise pause time, even if no pins have changed since
    // the last periodic sample. The first manual step then reads as 20 ms.
    if(pausing)advance?.(0);
    if(!data.hex)return;
  }
  if(data.stepMs!==undefined)clocked=data.stepMs>0;
  if(data.scope)capture.watch(data.scope.port,data.scope.pin);
  if(data.players)inputs.players=data.players;
  if(data.ended)inputs.finish?.(data.ended.key,data.ended.index,data.ended.cmd);
  if(data.spi)spi.receive?.(data.spi);
  if(data.targets)wire.targets=data.targets;
  if(data.wire)wire.receive?.(data.wire);
  if(data.usb && serial.listening && usb.length+data.usb.length<=4096) usb.push(...data.usb);
  const receiver=data.port?aux[data.port-1]:serial;
  if(data.bytes&&receiver?.listening&&receiver.incoming.length+data.bytes.length<=4096)receiver.incoming.push(...data.bytes);
  if(data.bus) network.update(data.bus);
  if(data.wiring) inputs.wiring=data.wiring;
  if(data.cards){
    try{await updateCards(data.cards);}
    catch(error){self.postMessage({error:'Unable to mount microSD. '+String(error)});return;}
  }
  // A command sent together with a hot-swap must observe the replacement.
  if(data.command && serial.listening)serial.incoming.push(...new TextEncoder().encode(data.command));
  if(!data.hex){
    // Only a fresh physics frame advances a clocked board. USB, I²C and
    // scope messages can arrive independently between frames.
    if(data.stepMs)advance?.(data.stepMs);
    else if(data.frameMs&&!rate&&!clocked)advance?.(data.frameMs);
    return;
  }
  const pins={rises:{} as Record<number,number>,extended:undefined as number[]|undefined,levels:undefined as number[]|undefined,driven:0,pullups:0,tones:{},servoPulseUs:{} as Record<number,number>,pwm:{} as Record<number,number>};
  inputs.mega=!!data.mega;
  const hex=data.hex;
  let runFor = createUno(hex,pins,network,inputs);
  const holdReset=brownoutGuard();
  let reset=false;
  last = performance.now();
  let previous = -1;
  let previousExtended: number[] | undefined;
  let ms = 0;
  let lastSent = 0;
  // Cap catch-up work after suspension, and keep CPU emulation off the editor thread.
  advance = (stepMs) => {
    const now = performance.now();
    const delta = stepMs ?? Math.min(now - last, 32)*rate;
    if(holdReset(inputs.wiring,delta)) {
      if(!reset) {
        for(const card of media.values())card.reset?.();
        spi.receive=undefined;spi.send({target:null});
        wire.receive=undefined;wire.send({address:0});
        usb.length=serial.incoming.length=serial.outgoing.length=0;
        serial.listening=false;
        for(const port of aux){port.listening=false;port.incoming.length=port.outgoing.length=0;}
      }
      if(!reset||stepMs)self.postMessage({outputs:0,driven:0,pullups:0,pwm:{},servoPulseUs:{},tones:{},ms:0,text:'',lcd:network.frames()});
      reset=true;
      last=now;
      return;
    }
    if(reset) {
      runFor=createUno(hex,pins,network,inputs);
      reset=false;ms=lastSent=0;previous=-1;
    }
    ms += delta;
    const before=serial.incoming.length+usb.length;
    inputs.scope=capture.probes.size?capture:undefined;
    const outputs=usb.length?runUsbSlice(runFor,delta,serial,usb):runFor(delta);
    inputs.scope?.flush(outputs,pins.extended);
    const rx=before>serial.incoming.length+usb.length;
    last = now;
    const animated=Object.keys(pins.tones).length || Object.keys(pins.servoPulseUs).length || Object.keys(pins.pwm).length;
    const extendedChanged=pins.extended?.some((state,i)=>state!==previousExtended?.[i]);
    if (stepMs!==undefined || outputs !== previous || extendedChanged || rx || (inputs.mega&&aux.some(p=>p.outgoing.length)) || ms - lastSent >= (animated?32:100)) {
      const bytes=Uint8Array.from(serial.outgoing);
      const text=bytes.length?decoder.decode(bytes,{stream:true}):'';
      serial.outgoing.length=0;
      const extra=inputs.mega?{
        aux:aux.map(({listening,baud})=>({listening,baud})),
        auxBytes:aux.map(port=>Uint8Array.from(port.outgoing.splice(0)))
      }:{};
      self.postMessage({ ...extra,outputs,rises:pins.rises,extended:pins.extended,levels:pins.levels, ms,tx:!!text,rx, driven:pins.driven,pullups:pins.pullups,servoPulseUs:pins.servoPulseUs,pwm:pins.pwm,tones:pins.tones,lcd:network.frames(),
        text,bytes,baud:serial.baud,listening:serial.listening,queued:serial.incoming.length+usb.length });
      lastSent = ms;
      previous = outputs;
      previousExtended = pins.extended;
    }
  };
  if(data.stepMs)advance(data.stepMs);
  setInterval(()=>{if(rate&&!clocked)advance?.();},12);
};
