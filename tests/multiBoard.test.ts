import test from 'node:test';
import assert from 'node:assert/strict';
import {colors,emptyBench,parseBench} from '../src/circuit/bench.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {boardFrame,stableBoardFrame,type FrameSource} from '../src/simulation/simulationFrame.ts';
import {espFirmware} from '../src/boards/esp/espFirmware.ts';

test('serial time alone reuses fleet inputs while PWM and digital changes propagate',()=>{
  const sample=stableBoardFrame();
  const boards:FrameSource[]=['uno','uno2'].map(key=>({key,state:{ms:1,outputs:0,driven:8,pwm:{3:.4}}}));
  const first=sample(boards);
  boards[1].state.ms++;
  assert.equal(sample(boards),first);
  boards[1].state.pwm={3:.8};
  const faster=sample(boards);
  assert.notEqual(faster,first);
  boards[0].state.outputs=8;
  assert.notEqual(sample(boards),faster);
});

function setup(keys:string[]){
  const l=emptyBench();
  const boards:FrameSource[]=keys.map((key,i)=>{
    l.parts[key]={x:100*i,z:0};
    const esp=key.startsWith('esp')||key.startsWith('node');
    const state=esp?espFirmware(key).receive([]):{driven:0,outputs:0};
    return {key,state:{...state,ms:0}};
  });
  const wire=(a:string,b:string)=>l.wires.push({a,b,color:colors.Red});
  const run=()=>solveDC(parseBench(l),0,0,undefined,{},undefined,{}, {},undefined,undefined,undefined,boardFrame(boards).drives);
  return {l,boards,wire,run};
}

test('two Unos drive independent D9 servos and a third Nano reads the connected digital net',()=>{
  const {l,boards,wire,run}=setup(['uno','uno2','nano']);
  for(const [i,b] of boards.slice(0,2).entries()){
    const u=i?'U2 ':'',s=i?'SERVO2':'SERVO';
    l.parts[i?'servo2':'servo']={x:i*80,z:80};
    wire(u+'D9',s+' SIG');wire(u+'GND',s+' GND');wire(u+'5V',s+' VCC');
    b.state.servoPulseUs={9:i?2400:544};
    b.state.driven=1<<5;
  }
  boards[1].state.outputs=1<<5;
  wire('U2 D5','NANO D4');
  const level=()=>run().ports.get('nano')!.digital.nets.find(n=>n.pins.includes(4))?.level;
  assert.equal(level(),undefined);
  wire('U2 GND 1','NANO GND1');
  assert.equal(level(),true);
  boards[1].state.outputs=0;
  assert.equal(level(),false);
  const angles=()=>{
    const frame=boardFrame(boards);
    return run().servos.map(s=>frame.servoPulseUs[s.pin!]);
  };
  assert.deepEqual(angles(),[544,2400]);
  boards.shift();
  assert.deepEqual(angles(),[undefined,2400]);
});

test('same-model UART0 is isolated and requires wired returns',()=>{
  for(const [a,b,tx,rx,g1,g2] of [
    ['uno','uno2','D1','U2 D0','GND','U2 GND'],
    ['espDev','espDev2','ESP TX0','ESP2 RX0','ESP GND1','ESP2 GND1'],
    ['uno','nano','D1','NANO RX0','GND','NANO GND1']
  ]){
    const {wire,run}=setup([a,b]);
    wire(tx,rx);
    assert.match(run().routes[0].issue,/common GND/);
    wire(g1,g2);
    assert.deepEqual(run().routes,[{from:a,to:b,issue:''}]);
  }
});

test('three boards keep rapid independent pin changes synchronized through repeated transitions',()=>{
  const {wire,run,boards}=setup(['uno','espDev','espDev2']);
  wire('ESP D23','D4');wire('ESP2 D23','D5');
  wire('ESP GND1','GND');wire('ESP2 GND1','GND 1');
  for(let i=0;i<1000;i++){
    boards[1].state.esp!.gpio[23]=i&1?'high':'low';
    boards[2].state.esp!.gpio[23]=i&2?'high':'low';
    const pins=run().ports.get('uno')!.digital.nets;
    assert.equal(pins.find(n=>n.pins.includes(4))?.level,!!(i&1));
    assert.equal(pins.find(n=>n.pins.includes(5))?.level,!!(i&2));
  }
});
test('an Uno and two ESP32s share voltage and keep identical GPIO numbers independent',()=>{
  const {wire,run,boards}=setup(['uno','espDev','espDev2']);
  wire('ESP D23','D4');wire('ESP2 D23','D5');
  wire('ESP GND1','GND');wire('ESP2 GND1','GND 1');
  boards[1].state.esp!.gpio[23]='high';
  boards[2].state.esp!.gpio[23]='low';
  const result=run();
  const nets=result.ports.get('uno')!.digital.nets;
  assert.equal(nets.find(n=>n.pins.includes(4))?.level,true);
  assert.equal(nets.find(n=>n.pins.includes(5))?.level,false);
  wire('D1','ESP2 RX0');
  assert.match(run().routes[0].issue,/overvoltage/);
});

test('two Arduino outputs driven against each other report an electrical fault',()=>{
  const {wire,boards,run}=setup(['uno','uno2']);
  wire('D3','U2 D3');wire('GND','U2 GND');
  boards[0].state.driven=boards[1].state.driven=8;
  boards[0].state.outputs=8;
  const loaded=run();
  assert.ok(loaded.uno.every(board=>board.issue.includes('overload')));
  assert.ok(loaded.uno.every(board=>board.contacts.find(c=>c.pin===3)!.ma>90));
});

test('ESP32 digital input and LCD bus stay associated with their own board',()=>{
  const {l,boards,wire,run}=setup(['espDev','espDev2']);
  wire('ESP D23','ESP2 D23');wire('ESP GND1','ESP2 GND1');
  boards[0].state.esp!.gpio[23]='high';
  l.parts.lcd={x:0,z:-90};
  wire('ESP2 VIN','LCD VCC');wire('ESP2 GND2','LCD GND');
  wire('ESP2 D21','LCD SDA');wire('ESP2 D22','LCD SCL');
  const result=run();
  assert.equal(result.ports.get('espDev')!.bus.lcd,'power');
  assert.equal(result.ports.get('espDev2')!.bus.lcd,'ready');
  assert.ok(espFirmware('espDev2').exchange(result).levels.includes(23));
});
