import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyBench,getSockets,isScrewTerminal,parseBench,socketOccupant,wirePair} from '../src/circuit/bench.ts';
import {wireEnd,flatRouter,jumperPath} from '../src/circuit/flatWires.ts';
import {solveDC} from '../src/electronics/dc.ts';

const lead=(a:string,b:string)=>({a,b,color:'#313131'});
function fixture(){
  const l=emptyBench();
  l.parts.relay={x:0,z:0};
  l.parts.lBridge={x:92,z:0};
  l.parts.uno={x:-115,z:0};
  l.parts.batteryPair={x:165,z:0};
  l.parts.ttMotor={x:90,z:85};
  l.parts.buck={x:0,z:85};
  getSockets(l);
  return l;
}

test('Extra conductors share only the selected screw cage, including rotated modules',()=>{
  const l=fixture();
  l.parts.relay.turn=1;
  l.wires=[lead('PAIR +','RELAY COM'),lead('RELAY COM','BUCK IN+'),lead('L298N VS','RELAY COM'),
    lead('RELAY VCC','5V')];
  const restored=parseBench(JSON.parse(JSON.stringify(l)));
  assert.equal(restored.wires.length,4);
  assert.equal(socketOccupant(restored.wires,'RELAY COM'),-1);
  assert.equal(socketOccupant(restored.wires,'RELAY VCC'),3);
  const route=flatRouter(restored);
  const tips=restored.wires.slice(0,3).map(w=>{
    const end=wireEnd(restored,w,'RELAY COM')!;
    assert.ok(end.bare);
    assert.ok(jumperPath(restored,w,route).points.every(p=>Number.isFinite(p.x+p.y+p.z)));
    return end.tip;
  });
  for(const [i,a] of tips.entries())for(const b of tips.slice(i+1))assert.ok(a.distanceTo(b)>1.5);
  const r=solveDC(restored);
  assert.ok(r.links.get('RELAY COM')?.has('BUCK IN+'));
  assert.ok(r.links.get('RELAY COM')?.has('L298N VS'));
  assert.ok(!r.links.get('RELAY COM')?.has('RELAY NO'));
  assert.equal(wirePair('RELAY COM','BUCK IN+'),wirePair('BUCK IN+','RELAY COM'));
  for(const extra of [lead('RELAY COM','RELAY COM'),lead('BUCK IN+','RELAY COM'),
      lead('RELAY COM','5V'),lead('RELAY VCC','D9')])
    assert.throws(()=>parseBench({...l,wires:[...l.wires,extra]}));
  restored.wires.splice(1,1);
  assert.equal(parseBench(restored).wires.length,3);
  assert.ok(!solveDC(restored).links.get('RELAY COM')?.has('BUCK IN+'));
});

test('L298N with external pack and Arduino return on the same GND screw drives a motor',()=>{
  const l=fixture();
  l.parts.lBridge.enableA=false;
  l.wires=[lead('PAIR +','L298N VS'),lead('PAIR −','L298N GND'),lead('L298N GND','GND 1'),
    lead('D5','L298N ENA'),lead('D6','L298N IN1'),lead('D7','L298N IN2'),
    lead('L298N OUT1','TT +'),lead('L298N OUT2','TT −')];
  const saved=parseBench(JSON.parse(JSON.stringify(l)));
  for(const [mask,sign] of [[0x70,1],[0xb0,-1]]){
    const r=solveDC(saved,mask,0xf0);
    assert.equal(r.fault,'');
    assert.ok(r.devices.find(d=>d.kind==='ttMotor')!.volts*sign>4);
  }
});

test('Only screw terminals allow branches, including on duplicate parts',()=>{
  const l=fixture();
  for(const k of ['driver','relay2','lBridge2','pcaPwm','tbBridge'])l.parts[k]={x:0,z:200};
  getSockets(l);
  for(const id of ['RELAY2 NO','L298N2 VS','BUCK OUT−','DRV A1','PCA EXT+'])assert.ok(isScrewTerminal(id),id);
  for(const id of ['RELAY IN','L298N ENA','DRV GND','PCA SDA','TB VCC','D9','BB A1'])assert.ok(!isScrewTerminal(id),id);
});