import test from 'node:test';
import assert from 'node:assert/strict';
import {Group} from 'three';
import {emptyBench,place,parseBench,getSockets,worldPoint,pin} from '../src/circuit/bench.ts';
import {selectionSet,transformSelection,removeSelection,duplicateSelection} from '../src/circuit/selection.ts';
import {cableRoute} from '../src/circuit/scene/deviceCable.ts';
import {solveDC} from '../src/electronics/dc.ts';
import {armConnector,jointIndex,mountedServos} from '../src/robotics/armMount.ts';
import {makeArm} from '../src/robotics/armRig.ts';
import {armPose} from '../src/robotics/robotArm.ts';

test('the arm kit adds four new SG90s without claiming an existing servo or rewiring the board',()=>{
  const original=place(place(emptyBench(),'uno',{x:-172,z:-56})!,'servo',{x:-164,z:56})!;
  original.parts.halfboard={x:0,z:160};
  original.wires.push({a:'5V',b:'BBH T+1',color:'#ea2222'},{a:'SERVO VCC',b:'BBH T+2',color:'#ea2222'},{a:'D3',b:'SERVO SIG',color:'#ea6827'},
    {a:'GND 1',b:'BBH T-1',color:'#222222'},{a:'SERVO GND',b:'BBH T-2',color:'#222222'});
  const snapshot=structuredClone(original);
  const layout=place(original,'armBase',{x:50,z:-20})!;
  assert.deepEqual(original,snapshot);
  assert.deepEqual(layout.wires,snapshot.wires);
  const ids=mountedServos(layout);
  assert.deepEqual(ids,['servo2','servo3','servo4','servo5']);
  assert.equal(jointIndex(layout,'servo'),-1);
  assert.equal(getSockets(layout).filter(s=>ids.includes(s.part)).length,12);
  ids.forEach((key,i)=>layout.wires.push({a:'D'+[5,6,9,10][i],b:pin(key,'SERVO SIG'),color:'#ea6827'}));
  ids.forEach((key,i)=>layout.wires.push({a:'BBH T-'+(3+i),b:pin(key,'SERVO GND'),color:'#222222'}));
  ids.forEach((key,i)=>layout.wires.push({a:'BBH T+'+(3+i),b:pin(key,'SERVO VCC'),color:'#ea2222'}));
  const loaded=parseBench(JSON.parse(JSON.stringify(layout)));
  assert.deepEqual(mountedServos(loaded),ids);
  const channels=solveDC(loaded).servos;
  assert.deepEqual(['servo',...ids].map(key=>channels.find(s=>s.key===key)?.pin),[3,5,6,9,10]);
  const remaining=removeSelection(loaded,['armBase']);
  assert.ok(!remaining.arm);
  assert.deepEqual(remaining.parts.servo,snapshot.parts.servo);
  assert.deepEqual(remaining.wires,snapshot.wires);
  assert.ok(place(parseBench(remaining),'armBase',{x:50,z:-20}));
});

test('four servo connectors and three-wire leads move with the rotating pedestal',()=>{
  let layout=place(emptyBench(),'armBase',{x:-20,z:10})!;
  assert.equal(selectionSet(layout,['armBase']).size,5);
  for(let turn=1;turn<=4;turn++){
    layout=transformSelection(layout,['armBase'],15,-5,1)!;
    const mount=layout.parts.armBase;
    assert.deepEqual([mount.x,mount.z,mount.turn],[-20+turn*15,10-turn*5,turn%4]);
    for(const [i,id] of mountedServos(layout).entries()){
      const p=layout.parts[id],expected=worldPoint(mount,armConnector(i));
      assert.ok(Math.hypot(p.x-expected.x,p.z-expected.z)<1e-6);
      const lead=worldPoint(p,cableRoute(layout,id).paths[1][0]);
      const exit=worldPoint(mount,{x:13-i*10,z:54});
      assert.ok(Math.hypot(lead.x-exit.x,lead.z-exit.z)<1e-6);
    }
    assert.deepEqual(parseBench(layout),layout);
  }
});

test('the kit cannot leave orphan joints or duplicate the single simulated rig',()=>{
  const l=place(emptyBench(),'armBase',{x:0,z:0})!;
  assert.ok(!place(l,'armBase',{x:150,z:0}));
  assert.ok(!duplicateSelection(l,['armBase']));
  assert.ok(!duplicateSelection(l,['servo2']));
  const bad=structuredClone(l);
  bad.parts.servo4.armJoint=0;
  assert.throws(()=>parseBench(bad));
  delete bad.parts.servo4.armJoint;
  assert.throws(()=>parseBench(bad));
  const occupied=place(emptyBench(),'parcel',armConnector(0))!;
  assert.ok(!place(occupied,'armBase',{x:0,z:0}));
  assert.ok(!occupied.arm&&!occupied.parts.armBase);
});

test('the gripper picks up a box in world coordinates after moving and rotating the arm',()=>{
  const l=place(emptyBench(),'armBase',{x:110,z:50},1)!;
  const {cx}=armPose([90,90,0,0]);
  l.parts.parcel=worldPoint(l.parts.armBase,{x:cx-72,z:0});
  const groups={parcel:new Group()};
  const template=new Group(),horn=new Group();
  horn.name='ServoHorn';
  template.add(horn);
  const rig=makeArm(template);
  const move=(e:number,g:number)=>{for(let i=0;i<30;i++)rig.update([90,90,e,g],l,16,groups)};
  move(0,0);move(0,90);move(135,90);
  assert.ok(groups.parcel.position.y>54);
  assert.ok(Math.abs(groups.parcel.position.x-110)<1e-6);
  move(135,0);move(135,0);
  assert.equal(groups.parcel.position.y,0);
});
