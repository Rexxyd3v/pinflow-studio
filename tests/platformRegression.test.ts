import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {allParts,isDiodePreset,diodePresets} from '../src/circuit/componentCatalog.ts';
import {getSockets,lcdExample,emptyBench,parseBench,place,pin,powerExample,type Layout} from '../src/circuit/bench.ts';
import {parseProject} from '../src/app/projects.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {debugCircuit} from '../src/circuit/debugCircuit.ts';
import {advanceWater,irrigationExample} from '../src/circuit/irrigation.ts';
import {initialCapacity,cellResistance} from '../src/electronics/electronics.ts';
import {compilerLocation} from '../src/editor/sourceTools.ts';
import {blankProject} from '../src/app/session.ts';
import {versionDiff} from '../src/app/versionDiff.ts';
import {Group,LineCurve3,TubeGeometry,Vector3} from 'three';
import {jumperTether} from '../src/circuit/scene/tether.ts';

test('a jumper follows two moving decks without accumulating drift or replacing geometry',()=>{
  const a=new Group(),b=new Group();
  const path=new LineCurve3(new Vector3(),new Vector3(60,0,0));
  const tube=new TubeGeometry(path,60,.75,8);
  const positions=tube.getAttribute('position');
  const cable=jumperTether(tube,a,b);
  for(let i=1;i<=120;i++){
    a.position.z=i;
    b.position.x=i/3;
    b.rotation.y=i/100;
    cable.update();
    assert.equal(cable.points[0].z,i);
    assert.ok(cable.points.at(-1)!.distanceTo(new Vector3(60,0,0).applyMatrix4(b.matrixWorld))<1e-5);
    assert.equal(tube.getAttribute('position'),positions);
  }
  a.position.z=b.position.x=b.rotation.y=0;
  cable.update();
  assert.ok(cable.points[30].distanceTo(new Vector3(30,0,0))<1e-6);
  assert.ok(positions.array.every(Number.isFinite));
  tube.dispose();
});

function exercise(layout:Layout){
  const l=parseBench(JSON.parse(JSON.stringify(layout)));
  getSockets(l);
  let state=solveDC(l);
  for(let i=0;i<3;i++){
    state=solveDC(l,0,0,undefined,{},undefined,{},state.charges,.02);
    assert.ok(Object.values(state.charges).every(Number.isFinite));
  }
  return debugCircuit(l,state);
}
test('catalog placement, save, reopen and electrical solve',()=>{
  for(const item of allParts){
    const preset=isDiodePreset(item);
    const l=item==='wire'?powerExample():item==='lineTrack'?{...emptyBench(),physics:{lineTrack:true}}:
      place(emptyBench(),preset?'diode':item,{x:0,z:0});
    assert.ok(l,item);
    if(preset)l.parts.diode.diode=diodePresets[item];
    assert.doesNotThrow(()=>exercise(l),item);
  }
});
test('all JSON examples load and settle without wiring faults',()=>{
  for(const file of readdirSync('examples').filter(name=>name.endsWith('.pinflow.json'))){
    const p=parseProject(readFileSync('examples/'+file,'utf8'));
    assert.ok(p.circuit,file);
    assert.deepEqual(exercise(p.circuit),[],file);
  }
});
test('independent addresses clear shared I2C warnings',()=>{
  const l=lcdExample();
  l.parts.lcd2={x:55,z:60};
  l.wires.push(...l.wires.map(w=>({...w,b:pin('lcd2',w.b)})));
  assert.ok(debugCircuit(l,solveDC(l)).some(d=>d.reason==='Shared I²C address 0x27'));
  l.parts.lcd2.lcdAddress=63;
  assert.deepEqual(debugCircuit(l,solveDC(l)),[]);
});
test('MPU6050 bus conflicts follow the actual AD0 voltage',()=>{
  const l=emptyBench();
  l.parts.uno={x:-100,z:0};
  for(const [i,key] of ['motionImu','motionImu2'].entries()){
    l.parts[key]={x:i*50,z:0};
    for(const [a,name] of [['5V','VCC'],['GND 1','GND'],['SDA','SDA'],['SCL','SCL']]){
      l.wires.push({a,b:pin(key,'MPU6050 '+name),color:'#231123'});
    }
  }
  assert.ok(debugCircuit(l,solveDC(l)).some(d=>d.reason==='Shared I²C address 0x68'));
  l.wires.push({a:'3V3',b:pin('motionImu2','MPU6050 AD0'),color:'#231123'});
  assert.deepEqual(debugCircuit(l,solveDC(l)),[]);
});
test('hose loss and battery aging survive reload and conserve water',()=>{
  const l=irrigationExample();
  l.parts.waterHose.leakPercent=25;
  const cell=l.parts.batteryPair,full=initialCapacity(cell);
  cell.healthPercent=70;
  const copy=parseBench(JSON.parse(JSON.stringify(l)));
  assert.equal(initialCapacity(copy.parts.batteryPair),full*.7);
  assert.ok(cellResistance(cell,.6)>cellResistance({x:0,z:0},.6));
  let spilled=0,layout=copy;
  const readings=solveDC(copy).devices,carry=new Map<string,number>();
  for(let i=0;i<60;i++)layout=advanceWater(layout,readings,.02,carry,(_,ml)=>spilled+=ml);
  assert.equal(spilled,10);
  assert.equal(layout.parts.basil.soilMoisture,45);
  assert.equal(layout.parts.waterTank.waterMl,295);
});
test('include diagnostics and project comparison retain exact paths and lines',()=>{
  const folder={name:'Lamp',main:'Lamp.ino',files:{'src/led.h':'a\nb'}};
  assert.deepEqual(compilerLocation('In file included from ./src/led.h:2:3:',folder.main,folder),{path:'src/led.h',line:2,column:3});
  const p={...blankProject(),folder};
  const d=versionDiff(p,{...p,folder:{...folder,files:{'src/led.h':'a\nc'}},circuit:lcdExample()});
  assert.equal(d.edits[0].line,2);assert.equal(d.edits[0].after,'c');
  assert.ok(d.wiring&&d.changes.includes('Added lcd'));
});
