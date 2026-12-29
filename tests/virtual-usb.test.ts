import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {runUsbSlice,type UnoSerial} from '../src/boards/avr/uno.ts';
import {robotCircuit} from '../src/robotics/robotArm.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {parseBench} from '../src/circuit/bench.ts';

for(const nano of [false,true])test((nano?'Nano':'Uno')+' robot arm maps four separately powered signals',()=>{
  const layout=parseBench(robotCircuit(nano));
  assert.deepEqual(solveDC(layout).servos.map(s=>s.pin),[6,7,8,9]);
  layout.wires=layout.wires.filter(w=>!w.a.endsWith('D7'));
  assert.deepEqual(solveDC(layout).servos.map(s=>s.pin),[6,undefined,8,9]);
});

function setup(){
  const window:any={};
  const navigator:any={userActivation:{isActive:true}};
  const location={origin:'https://example.org',protocol:'https:'};
  runInNewContext(readFileSync('src-tauri/src/web-serial.js','utf8'),{
    window,top:window,isSecureContext:true,location,crypto:webcrypto,navigator,EventTarget,
    setTimeout,clearTimeout,addEventListener(){},Event,ReadableStream,WritableStream,DOMException,Uint8Array,ArrayBuffer
  });
  const poll=window.__pinflowUsb;
  const packet={id:poll({}).id,origin:location.origin,rate:117647,bytes:[],capacity:4096};
  const exchange=(p:typeof packet&{answer?:string;detach?:boolean})=>{
    const r=poll({...p,answer:p.answer==='allow'?'uno':p.answer,ports:p.detach?[]:[{token:'uno',rate:p.rate,bytes:p.bytes,capacity:p.capacity}]});
    return {granted:r.ports.length>0,bytes:r.ports[0]?.bytes};
  };
  return {serial:navigator.serial,exchange,packet,poll};
}

test('Virtual USB requires approval and honors baud, raw bytes, disconnect and bounded writes',async()=>{
  const {serial,exchange,packet}=setup();
  const pending=serial.requestPort();
  assert.equal(exchange({...packet,origin:'https://other.test',answer:'allow'}).granted,false);
  assert.equal(exchange({...packet,answer:'allow'}).granted,true);
  const port=await pending;
  await assert.rejects(port.open({baudRate:9600}));
  await port.open({baudRate:115200});
  const reader=port.readable.getReader(),writer=port.writable.getWriter();
  await writer.write(Uint8Array.of(0,255,10));
  assert.deepEqual([...exchange({...packet,bytes:[128,0]}).bytes],[0,255,10]);
  assert.deepEqual([...(await reader.read()).value],[128,0]);
  await assert.rejects(writer.write(new Uint8Array(4097)));
  exchange({...packet,detach:true});
  assert.equal((await reader.read()).done,true);
  assert.equal((await serial.getPorts()).length,0);
});

test('100 virtual USB detach and reconnect cycles discard stale writes',async()=>{
  const {serial,exchange,packet}=setup();
  for(let i=0;i<100;i++){
    const pending=serial.requestPort();
    assert.deepEqual([...exchange({...packet,answer:'allow'}).bytes],[]);
    const port=await pending;
    await port.open({baudRate:115200});
    const writer=port.writable.getWriter();
    await writer.write(Uint8Array.of(i));
    assert.deepEqual([...exchange(packet).bytes],[i]);
    writer.releaseLock();
    exchange({...packet,detach:true});
    assert.equal((await serial.getPorts()).length,0);
  }
});

test('Virtual close drains all chunks, retains permission and rejects stale writers',async()=>{
  const {serial,exchange,packet}=setup();
  const pending=serial.requestPort();
  exchange({...packet,answer:'allow'});
  const port=await pending;
  await port.open({baudRate:115200});
  const stale=port.writable;
  const writer=stale.getWriter();
  await writer.write(Uint8Array.of(88,10));
  writer.releaseLock();
  const closed=port.close();
  assert.deepEqual([...exchange({...packet,capacity:0}).bytes],[]);
  assert.deepEqual([...exchange({...packet,capacity:1}).bytes],[88]);
  assert.deepEqual([...exchange(packet).bytes],[10]);
  exchange(packet);
  await closed;
  await port.open({baudRate:115200});
  await assert.rejects(stale.getWriter().write(Uint8Array.of(0)));
  const next=port.writable.getWriter();
  await next.write(Uint8Array.of(7));next.releaseLock();
  const interrupted=port.close();
  exchange({...packet,detach:true});
  await assert.rejects(interrupted,/disconnected/);
});

test('Denying a website leaves the port closed',async()=>{
  const {serial,exchange,packet}=setup();
  const request=serial.requestPort();
  exchange({...packet,answer:'deny'});
  await assert.rejects(request);
  assert.equal((await serial.getPorts()).length,0);
});

import {espRobot} from '../src/boards/esp/espRobot.ts';
import {espSketch,withDrive} from '../src/boards/esp/espSketch.ts';
import {servoTarget} from '../src/electronics/servo.ts';

for(const board of ['esp32','nodemcu','wroom32u'] as const){
  test(board+' virtual web port exchanges robot arm commands and drives four wired servos',async()=>{
    const {circuit,code,key,pins}=espRobot(board);
    const layout=parseBench(circuit);
    const program=espSketch(code,key);
    let sample=program.tick(0,layout,new Set());
    assert.equal(sample.baud,115200);
    assert.equal(sample.listening,true);
    const {serial,packet,exchange}=setup();
    packet.rate=sample.baud;
    const request=serial.requestPort();
    exchange({...packet,answer:'allow'});
    const port=await request;
    await port.open({baudRate:115200});
    const reader=port.readable.getReader(),writer=port.writable.getWriter();
    await writer.write(new TextEncoder().encode('?\n60,80,90,120\n'));
    program.writeBytes(Uint8Array.from(exchange(packet).bytes));
    let reply='';
    for(let ms=25;ms<=150;ms+=25){
      sample=program.tick(ms,layout,new Set());
      if(!sample.bytes.length)continue;
      exchange({...packet,bytes:[...sample.bytes]});
      reply+=new TextDecoder().decode((await reader.read()).value);
    }
    assert.equal(reply,'ANGLES:90,90,90,90\r\nANGLES:60,80,90,120\r\n');
    const drive=sample.esp;
    const result=solveDC(withDrive(layout,drive),0,0,undefined,{},new Set(),{},{},undefined,drive);
    assert.deepEqual(result.servos.map(s=>s.pin),pins);
    assert.deepEqual(pins.map(pin=>servoTarget(sample.servoPulseUs[pin])),[60,80,90,120]);
    const reset=program.tick(180,layout,new Set([key+':Reset']));
    assert.equal(reset.listening,false);
    exchange({...packet,rate:reset.baud});
    assert.equal((await reader.read()).done,true);
  });
  test(board+' UART preserves binary bytes and waits for Serial.begin',()=>{
    const {circuit,key}=espRobot(board);
    const program=espSketch('void setup(){delay(10);Serial.begin(9600);}void loop(){while(Serial.available()){Serial.write(Serial.read());}}',key);
    assert.equal(program.tick(0,circuit,new Set()).listening,false);
    program.writeBytes(Uint8Array.of(99));
    assert.equal(program.tick(25,circuit,new Set()).baud,9600);
    program.writeBytes(Uint8Array.of(0,255,128,10));
    assert.deepEqual([...program.tick(50,circuit,new Set()).bytes],[0,255,128,10]);
  });
}

test('one web document can own two independent ports with separate permissions, rates and disconnects',async()=>{
  const {serial,packet,poll}=setup();
  const a={token:'a',rate:9600,capacity:4096,bytes:[]};
  const b={token:'b',rate:115200,capacity:4096,bytes:[]};
  const first=serial.requestPort();
  poll({...packet,ports:[a],answer:'a'});
  const uno=await first;
  await uno.open({baudRate:9600});
  const second=serial.requestPort();
  assert.equal((await serial.getPorts()).length,1);
  poll({...packet,ports:[a,b],answer:'b'});
  const esp=await second;
  assert.equal((await serial.getPorts()).length,2);
  await assert.rejects(esp.open({baudRate:9600}));
  await esp.open({baudRate:115200});
  const aw=uno.writable.getWriter(),bw=esp.writable.getWriter();
  const ar=uno.readable.getReader(),br=esp.readable.getReader();
  await aw.write(Uint8Array.of(1,2));
  await bw.write(Uint8Array.of(8,9));
  const r=poll({...packet,ports:[{...b,bytes:[99]},{...a,bytes:[44]}]});
  assert.deepEqual([...r.ports.find((p:any)=>p.token==='b').bytes],[8,9]);
  assert.deepEqual([...r.ports.find((p:any)=>p.token==='a').bytes],[1,2]);
  assert.deepEqual([...(await ar.read()).value],[44]);
  assert.deepEqual([...(await br.read()).value],[99]);
  poll({...packet,ports:[b]});
  assert.equal((await ar.read()).done,true);
  await assert.rejects(aw.write(Uint8Array.of(3)));
  assert.equal((await serial.getPorts())[0],esp);
  await bw.write(Uint8Array.of(5));
  assert.deepEqual([...poll({...packet,ports:[b]}).ports[0].bytes],[5]);
  bw.releaseLock();br.releaseLock();
  const closed=esp.close();
  poll({...packet,ports:[b]});
  await closed;
  assert.equal((await serial.getPorts())[0],esp);
  await esp.forget();
  assert.equal((await serial.getPorts()).length,0);
});

test('canceling an extra port request leaves existing grants active',async()=>{
  const {serial,exchange,packet}=setup();
  const request=serial.requestPort();
  exchange({...packet,answer:'allow'});
  const existing=await request;
  const extra=serial.requestPort();
  exchange({...packet,answer:'deny'});
  await assert.rejects(extra);
  assert.equal((await serial.getPorts())[0],existing);
});

test('virtual AVR USB advances queued writes within a slow frame without advancing extra simulated time',()=>{
  for(const baud of [9600,115200]){
    const serial:UnoSerial={incoming:[],outgoing:[],listening:true,baud};
    const payload=Array.from({length:256},(_,i)=>i),usb=payload.slice();
    const received:number[]=[];
    let elapsed=0;
    const final=runUsbSlice(dt=>{
      elapsed+=dt;
      assert.ok(serial.incoming.length<=32);
      received.push(...serial.incoming.splice(0));
      return received.length;
    },32,serial,usb);
    assert.ok(Math.abs(elapsed-32)<1e-6);
    assert.equal(final,received.length);
    assert.equal(baud===9600,received.length===32);
    assert.deepEqual([...received,...usb],payload);
  }
});
