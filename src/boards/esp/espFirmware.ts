import {r4Inputs,r4Pins} from '../unoWifi.ts';
import type {EspDrive} from './espDrive.ts';
import {withDrive} from './espDrive.ts';
import {connectedNet,solveDC,type AvrTarget} from '../../electronics/dc.ts';
import {LcdNetwork} from '../../electronics/lcd.ts';
import {echoDuration} from '../../electronics/digital.ts';
import type {Layout} from '../../circuit/bench.ts';

export type BenchFeedback={distances:Record<string,number|null>;charge:Readonly<Record<string,number>>;failed:ReadonlySet<string>};
function gpioOutput(esp:EspDrive,pin:number){return ['high','low'].includes(esp.gpio[pin]);}

// Only the board signals cross this boundary. Sketch execution belongs to QEMU.
export function espFirmware(key:string) {
  const outputs=new Set<number>(), high=new Set<number>();
  const rises:Record<number,number>={};
  const inputs=new Map<number,string>();
  const modes=new Map<number,{mode:number;hz:number;duty:number}>();
  const lcd=new LcdNetwork();
  let lastBus='',sda=21,scl=22,wireEnabled=false;
  const decoder=new TextDecoder();
  const pending:number[]=[];
  let baud=0, sent=false, tail='';
  let esp:EspDrive={key,sda:21,scl:22,gpio:{}};
  function writeBytes(bytes:Uint8Array) {
    if(pending.length+bytes.length>4096) throw new Error('ESP32 serial input buffer full.');
    pending.push(...bytes);
  }
  function receive(lines:string[]) {
    const serial:number[]=[];
    for(const line of lines) {
      const [op,value,bit,frequency,duty]=line.split(' ');
      if(op==='bus'){wireEnabled=true;sda=Number(value);scl=Number(bit);lastBus='';continue;}
      if(op==='lcd'){
        const tag=Number(bit);
        if(tag>=512||[60,61].includes(tag&255)||((tag&255)>=64&&(tag&255)<=127)){
          const bytes=value.match(/../g)?.map(b=>parseInt(b,16))??[];
          if(tag>=512)lcd.spiChunk(tag&3,bytes,(tag-512)>>2);
          else lcd.i2cChunk(tag&255,!!(tag&256),bytes);
          continue;
        }
        if(lcd.connect(bit==='63'?63:39)){
          for(let i=0;i<value.length;i+=2)lcd.write(parseInt(value.slice(i,i+2),16));
          lcd.stop();
        }
        continue;
      }
      if(op==='serial' && /^[a-f\d]{2}$/i.test(value)) serial.push(parseInt(value,16));
      if(op==='baud') baud=Number(value);
      const pin=Number(value);
      if(!Number.isInteger(pin)||pin<0||pin>=34||(pin>=6&&pin<=11)) continue;
      if(op==='mode') {
        modes.set(pin,{mode:Number(bit),hz:Number(frequency),duty:Number(duty)/1048576});
        inputs.delete(pin);
      }
      const set=op==='gpio'?high:op==='direction'?outputs:null;
      if(set) {
        if(set===high&&bit==='1'&&!high.has(pin)&&(outputs.has(pin)||((modes.get(pin)?.mode??0)&2)))
          rises[pin]=(rises[pin]??0)+1;
        if(bit==='1')set.add(pin);else set.delete(pin);
      }
    }
    const gpio:EspDrive['gpio']={};
    for(const pin of outputs) gpio[pin]=high.has(pin)?'high':'low';
    const pwm:Record<number,number>={},servoPulseUs:Record<number,number>={};
    const tones:Record<number,{hz:number;duty:number}>={};
    for(const [pin,{mode,hz,duty}] of modes) {
      if(hz>0){
        gpio[pin]=duty>0?'high':'low';
        pwm[pin]=duty;
        if(duty>0 && duty<1)tones[pin]={hz,duty};
        const width=duty*1e6/hz;
        if(hz>=34 && hz<=66 && width>=480 && width<=2520)servoPulseUs[pin]=width;
      }else if(mode&2) gpio[pin]=high.has(pin)?'high':'low';
      else if(mode&12)gpio[pin]=mode&4?'up':'down';
      else delete gpio[pin];
    }
    if(wireEnabled){gpio[sda]??='up';gpio[scl]??='up';}
    if(sda!==esp.sda||scl!==esp.scl||JSON.stringify(gpio)!==JSON.stringify(esp.gpio)) esp={key,sda,scl,gpio};
    const bytes=Uint8Array.from(serial);
    const text=decoder.decode(bytes,{stream:true});
    tail=(tail+text).slice(-4096);
    return {esp,rises:{...rises},pwm,servoPulseUs,tones,lcd:lcd.frames(),baud,bytes,text,tx:!!bytes.length,rx:sent,listening:baud>0,queued:pending.length,
      panic:/(?:^|[\r\n])Guru Meditation Error:\s*Core\s+\d+\s+panic'ed\s*\([^)]+\)[\s\S]{0,3072}?(?:Core\s+\d+ register dump:|Backtrace:\s*0x)/i.test(tail),outputs:0,driven:0};
  }
  function circuit(layout:Layout,buttons:ReadonlySet<string>,boot=false,feedback?:BenchFeedback,avr?:AvrTarget & {outputs:number;driven:number}) {
    const result=solveDC(withDrive(layout,esp),avr?.outputs,avr?.driven,feedback?.failed,lcd.frames(),buttons,feedback?.distances,feedback?.charge,undefined,esp,avr);
    return exchange(result,boot);
  }
  function exchange(result:ReturnType<typeof solveDC>,boot=false) {
    const {bus,digital}=result.ports.get(key)??result;
    const r4=key.startsWith('unoWifi');
    const board=r4?{enabled:result.uno.find(b=>b.key===key)?.enabled,bootLow:false,contacts:r4Inputs(key,digital)}:result.esp.find(b=>b.key===key);
    if(r4&&!board?.enabled)throw new Error('Check UNO R4 WiFi power and RESET.');
    if(!board?.enabled || (boot && board.bootLow)) throw new Error('Check ESP32 power, EN and BOOT before running firmware.');
    lcd.update(bus);
    const devices=Object.values(bus);
    // Four 7-bit PCA addresses fit above the existing four display bits.
    const pwmAddresses=[...new Set(devices.filter((a):a is number=>typeof a==='number'&&a>=64&&a<=127))];
    const pwmMask=pwmAddresses.slice(0,4).reduce((bits,address,i)=>bits|(address<<(4+7*i)),0)>>>0;
    const mask=pwmMask+Number(devices.includes('ready'))+2*Number(devices.includes(63))+
      4*Number(devices.includes(60))+8*Number(devices.includes(61));
    const oled=devices.flatMap(p=>typeof p==='object'?
      [p.mosi|(p.sck<<6)|(p.dc<<12)|(p.reset<<18)|(p.cs<<24)]:[]).slice(0,2);
    const route=['bus',sda*256+scl,mask,...oled].join(' ')+'\n';
    let input='';
    if(!boot && route!==lastBus){lastBus=route;input+=route;}
    // A matrix scan can finish between two host frames. Publish the actual
    // connected GPIOs so digitalRead can sample the current column in QEMU.
    // Bits 0..1 hold the ordinary level. Skip flash GPIOs 6..11 in the mask.
    const matrix=new Map<number,number>();
    for(const id of result.closedKeys){
      const net=connectedNet(result.links,id);
      const pins=board.contacts.flatMap(c=>c.gpio!==undefined&&!c.flash&&net.has(c.id)?[c.gpio]:[]);
      if(pins.length<2)continue;
      const bit=(pin:number)=>pin>=34?0:1<<((pin<6?pin:pin-6)+2);
      const mask=pins.reduce((value,pin)=>value|bit(pin),0);
      for(const pin of pins)matrix.set(pin,mask&~bit(pin));
    }
    const levels:number[]=[];
    for(const c of board.contacts) {
      const pin=c.gpio;
      if(pin===undefined||c.flash)continue;
      const n=r4?r4Pins.indexOf(pin):pin;
      if(c.logic==='HIGH') levels.push(n);
      if(gpioOutput(esp,pin)&&!matrix.has(pin)){
        inputs.delete(pin);
        continue;
      }
      const mv=c.adc && !c.issue ? Math.round(Math.min(3.3,Math.max(0,c.v??0))*1000):0;
      const level=c.logic==='HIGH'?2:c.logic==='LOW'?1:0;
      const sonar=digital.sonar.find(s=>s.echo===n);
      const echo=sonar?((r4?r4Pins[sonar.trig]:sonar.trig)<<16)+echoDuration(sonar.distance)/16:0;
      const packet='sensor '+pin+' '+mv+' '+(level|(matrix.get(pin)??0))+' '+echo+'\n';
      if(!boot && inputs.get(pin)!==packet) {
        input+=packet;
        if(level || inputs.has(pin))input+='pin '+pin+' '+Number(level===2)+'\n';
        inputs.set(pin,packet);
      }
    }
    const chunk=pending.splice(0,64);
    sent=!!chunk.length;
    if(sent) input+=chunk.map(n=>n.toString(16).padStart(2,'0')).join('')+'\n';
    return {input,levels,uart:result.uart,avrBus:result.avrBus,digital};
  }
  return {writeBytes,receive,circuit,exchange};
}
