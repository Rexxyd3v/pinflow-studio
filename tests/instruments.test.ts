import test from 'node:test';
import assert from 'node:assert/strict';
import {powerExample,type Layout} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {resistance,waveform} from '../src/electronics/instruments.ts';
import {EdgeHistory,PinCapture,pwmWindow,type EdgePacket} from '../src/electronics/scope.ts';

test('differential meter respects direction, load, isolation and powered circuits',()=>{
  const circuit=powerExample();
  const solved=solveDC(circuit),meter=solved.instruments();
  assert.equal(meter.voltage('5V','GND'),5);
  assert.equal(meter.voltage('GND','5V'),-5);
  assert.equal(meter.voltage('3V3','GND'),3.3);
  assert.equal('instruments' in structuredClone(solved),false);
  assert.equal(meter.voltage('5V',''),null);
  assert.equal(meter.ohms('5V','GND'),null);
  const current=meter.branchCurrents.find(c=>c.id==='resistor');
  assert.ok(current&&Math.abs(Math.abs(current.ma)-solved.readings[0].ma)<.0001);
  assert.equal(solveDC(circuit).readings[0].ma,solved.readings[0].ma);
});
test('scope follows board timing and never assumes a ground shared with another board',()=>{
  const layout:Layout={parts:{uno:{x:0,z:0},nano:{x:90,z:0}},wires:[]};
  const drive={key:'uno',outputs:512,driven:512,tones:{9:{hz:537,duty:.3}}};
  const meter=solveDC(layout,0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,[drive]).instruments();
  assert.deepEqual(meter.pulse('D9','GND'),drive.tones[9]);
  assert.equal(meter.voltage('5V','NANO GND1'),null);
  assert.equal(meter.pulse('D9','NANO GND1'),undefined);
});
test('passive meter measures resistance, shorts and open circuits',()=>{
  const layout:Layout={parts:{resistor:{x:0,z:0},resistor2:{x:10,z:10}},wires:[]};
  const meter=solveDC(layout).instruments();
  assert.equal(meter.ohms('R1 A','R1 B'),220);
  assert.equal(meter.ohms('R1 A','R1 A'),0);
  assert.equal(meter.ohms('R1 A','R2 A'),Infinity);
  assert.equal(meter.voltage('R1 A','R2 A'),null);
  const pair=[{a:'x',b:'y',ohms:220},{a:'y',b:'z',ohms:220}];
  assert.equal(resistance(pair,'x','z'),440);
  assert.equal(resistance([...pair,{a:'x',b:'z',ohms:440}],'x','z'),220);
});
test('scope detects complete cycles only, resets across gaps and separates channels',()=>{
  const trace=Array.from({length:12},(_,i)=>({ms:i*50,a:i%4===1?5:0,b:3.3}));
  const a=waveform(trace,'a',1000);
  assert.equal(a.pp,5);assert.equal(a.hz,5);assert.equal(a.duty,.25);
  assert.equal(waveform(trace,'b',1000).pp,0);
  assert.equal(waveform(trace,'a',100).hz,undefined);
  assert.equal(waveform([...trace,{ms:600,a:null,b:0}],'a',1000).hz,undefined);
});
test('scope captures actual sub-millisecond pin edges even when every UI sample is low',async()=>{
  const channel=new MessageChannel();
  const capture=new PinCapture();
  try{
    capture.watch(channel.port2,43);
    const packet=new Promise<EdgePacket>(resolve=>channel.port1.onmessage=e=>resolve(e.data));
    for(let cycle=0;cycle<12;cycle++){
      capture.edge(11,true,cycle*1000+50);
      capture.edge(43,true,cycle*1000+100);
      capture.edge(43,false,cycle*1000+350);
    }
    capture.us=12000;
    capture.flush(1<<11,[]);
    const history=new EdgeHistory();
    history.append(await packet);
    const wave=history.window(5).map(e=>({ms:e.ms,a:e.high?5:0,b:null}));
    assert.equal(wave[0].ms,7);
    assert.equal(wave.at(-1)?.a,0);
    assert.equal(waveform(wave,'a',5).hz,1000);
    assert.equal(waveform(wave,'a',5).duty,.25);
    history.append({end:1,edges:[],high:true,overflow:false});
    assert.equal(history.data.length,1,'reset clears history');
    history.append({end:2,edges:[],high:true,overflow:true});
    assert.deepEqual(history.window(10),[]);
  }finally{channel.port1.close();channel.port2.close();}
});
test('overflow retains the latest 100 kHz edges in order',async()=>{
  const channel=new MessageChannel(),capture=new PinCapture();
  try{
    capture.watch(channel.port2,3);
    const packet=new Promise<EdgePacket>(resolve=>channel.port1.onmessage=e=>resolve(e.data));
    for(let n=0;n<3001;n++){
      capture.edge(3,true,n*10);
      capture.edge(3,false,n*10+2);
    }
    capture.us=30010;
    capture.flush(0);
    const history=new EdgeHistory();
    history.append(await packet);
    assert.ok(history.overflow);
    const wave=waveform(history.window(.1).map(e=>({ms:e.ms,a:e.high?5:0,b:null})),'a',.1);
    assert.ok(Math.abs(wave.hz!-100000)<.001);
    assert.ok(Math.abs(wave.duty!-.2)<1e-6);
  }finally{channel.port1.close();channel.port2.close();}
});
test('short PWM windows show the actual duty and bound high frequency rendering',()=>{
  const timing={hz:2000,duty:.2};
  const samples=pwmWindow(timing,2);
  assert.equal(samples[1].ms,.1);
  assert.equal(samples.at(-1)?.ms,2);
  assert.deepEqual(pwmWindow(timing,4000),[]);
  assert.deepEqual(pwmWindow({...timing,hz:Infinity},2),[]);
});
