// Run after compiling armSketch as .verification/ArmQA-{uno,nano}/ArmQA.ino.hex.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {createUno,runUsbSlice,type UnoSerial} from '../src/boards/avr/uno.ts';
import {servoTarget} from '../src/electronics/servo.ts';
import {robotCircuit} from '../src/robotics/robotArm.ts';
import {solveDC} from '../src/electronics/dc.ts';

function setup(token:string){
  const window:any={};
  const navigator:any={userActivation:{isActive:true}};
  const location={origin:'https://example.org',protocol:'https:'};
  runInNewContext(readFileSync('src-tauri/src/web-serial.js','utf8'),{
    window,top:window,isSecureContext:true,location,crypto:webcrypto,navigator,EventTarget,
    addEventListener(){},Event,ReadableStream,WritableStream,DOMException,Uint8Array,ArrayBuffer
  });
  const poll=window.__pinflowUsb;
  const packet={id:poll({}).id,origin:location.origin,rate:117647,bytes:[],capacity:4096};
  const exchange=(p:typeof packet&{answer?:string;detach?:boolean})=>{
    const r=poll({...p,answer:p.answer==='allow'?token:p.answer,ports:p.detach?[]:[{token:token,rate:p.rate,bytes:p.bytes,capacity:p.capacity}]});
    return {granted:r.ports.length>0,bytes:r.ports[0]?.bytes};
  };
  return {serial:navigator.serial,exchange,packet,poll};
}


for(const key of ['uno','nano']){
  const {serial,exchange,packet}=setup(key);
  const hex=readFileSync('.verification/ArmQA-'+key+'/ArmQA.ino.hex','utf8');
  const uart:UnoSerial={incoming:[],outgoing:[],listening:false};
  const layout=robotCircuit(key==='nano',[3,5,6,9]);
  const pins={driven:0,servoPulseUs:{} as Record<number,number>};
  const run=createUno(hex,pins,undefined,{wiring:solveDC(layout).digital,serial:uart});
  function angles(outputs:number){
    const result=solveDC(layout,outputs,pins.driven,undefined,{},undefined,{}, {},undefined,undefined,undefined,
      [{key,driven:pins.driven,outputs}]);
    return result.servos.map(s=>servoTarget(pins.servoPulseUs[s.pin!]));
  }
  const home=[90,90,90,90];
  assert.deepEqual(angles(run(150)),home);
  assert.deepEqual(angles(run(250)),home);
  assert.ok(uart.listening);
  packet.rate=uart.baud!;
  uart.outgoing.length=0;
  for(const pass of [0,1]){
    const request=serial.requestPort();
    exchange({...packet,answer:'allow'});
    const port=await request;
    await port.open({baudRate:115200});
    const writer=port.writable.getWriter(),reader=port.readable.getReader();
    for(const n of pass?[0]:[0,1,2,3]){
      const target=home.slice();
      target[n]=pass?45:130;
      await writer.write(new TextEncoder().encode(target.join(',')+'\r\n'));
      uart.incoming.push(...exchange(packet).bytes);
      const actual=angles(run(150));
      assert.deepEqual(actual,target);
      const bytes=uart.outgoing.splice(0);
      assert.ok(bytes.length);
      exchange({...packet,bytes});
      const text=new TextDecoder().decode((await reader.read()).value);
      assert.ok(text.includes('ANGLES:'+target.join(',')),text);
    }
    // A rapid drag delivered in one batched poll must keep every command
    // in order and converge before the controller reads its next heartbeat.
    const drag=Array.from({length:40},(_,n)=>[40+n,120-n,90+n,60]);
    await writer.write(new TextEncoder().encode(drag.map(v=>v.join(',')+'\n').join('')));
    const usb=Array.from(exchange(packet).bytes) as number[];
    assert.ok(usb.length>400);
    for(let tick=0;tick<4;tick++)runUsbSlice(run,32,uart,usb);
    assert.equal(usb.length,0);
    assert.deepEqual(angles(run(50)),drag.at(-1));
    const replies=new TextDecoder().decode(Uint8Array.from(uart.outgoing.splice(0)));
    assert.deepEqual(replies.trim().split(/\r?\n/),drag.map(v=>'ANGLES:'+v.join(',')));
    writer.releaseLock();
    exchange({...packet,detach:true});
    assert.ok((await reader.read()).done);
    reader.releaseLock();
  }
  console.log(key+' idle, Web Serial, four measured servo pulses, 40-command burst and reconnect passed');
}
