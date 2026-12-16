import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
import {robotCircuit} from '../src/robotArm.ts';
import {solveDC} from '../src/dc.ts';
import {parseBench} from '../src/bench.ts';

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
    addEventListener(){},Event,ReadableStream,WritableStream,DOMException,Uint8Array,ArrayBuffer
  });
  const exchange=window.__pinflowUsb;
  const packet={id:exchange({}).id,origin:location.origin,rate:117647,bytes:[],capacity:4096};
  return {serial:navigator.serial,exchange,packet};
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

test('Denying a website leaves the port closed',async()=>{
  const {serial,exchange,packet}=setup();
  const request=serial.requestPort();
  exchange({...packet,answer:'deny'});
  await assert.rejects(request);
  assert.equal((await serial.getPorts()).length,0);
});

import {espRobot} from '../src/espRobot.ts';
import {espSketch,withDrive} from '../src/espSketch.ts';
import {servoTarget} from '../src/servo.ts';

for(const board of ['esp32','nodemcu','esp8266'] as const){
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
